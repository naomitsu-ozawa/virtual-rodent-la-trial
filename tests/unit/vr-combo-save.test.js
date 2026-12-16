import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { combineClassificationDistance } from '../../docs/distance-field.js';
import { createComboRebuild, captureComboSave, repairComboSave, comboBytesWritten } from '../../docs/vr-combo-rebuild.js';
import { packEntry, storeEntry, CHUNK } from '../../docs/vr-prep-cache.js';

// The combined texture's bytes are one array shared by the live texture, its in-place alpha rebuild and the device cache's lazy snapshot (one slice at a time, over many frames).
// A save of that array must store the whole of what the entry's mask says: never a slice of old alpha next to a slice of new alpha, never the alpha of a rebuild that finished after the key was made.
const rnd = seed => () => (seed = (seed * 1103515245 + 12345) >>> 0) >>> 24;
const LAYOUTS = [
  { name: 'two stored segments', C: 2, chan: [0, 1, -1, -1], four: false, m1: 0b11, m2: 0b01 },
  { name: 'three stored segments, slot 2 unused', C: 4, chan: [0, 1, -1, 2], four: false, m1: 0b1011, m2: 0b0010 },
  { name: 'four stored segments', C: 4, chan: [0, 1, 2, 3], four: true, m1: 0b1111, m2: 0b0101 },
];
const DIMS = [90, 64, 64]; // 1.5 MB of RGBA: two stored slices
const scenes = new Map();
const scene = L => {
  if (!scenes.has(L)) {
    const n = DIMS[0] * DIMS[1] * DIMS[2], r = rnd(11);
    scenes.set(L, { n, cls: { data: Uint8Array.from({ length: n * L.C }, r), C: L.C, chan: L.chan }, dist: { data: Uint8Array.from({ length: n * L.C }, r), C: L.C, chan: L.chan } });
  }
  return scenes.get(L);
};
// a cache that keeps the bytes of the one array of interest where they are written
const memoryCache = (packed, ai) => {
  const stored = new Uint8Array(packed.list[ai][1].byteLength), log = [];
  return { stored, log, begin: async () => ({ write: async (i, bytes) => { const e = packed.index[i]; log.push(i); if (e.ai === ai) stored.set(bytes, e.c * CHUNK); }, commit: async () => {}, abort: async () => {} }) };
};
const setup = L => {
  const { n, cls, dist } = scene(L);
  const combo = combineClassificationDistance(cls, dist, L.m1, null, { four: L.four });
  const oldBytes = combo.slice(), newBytes = combineClassificationDistance(cls, dist, L.m2, null, { four: L.four });
  const meta = { cls: { C: L.C, chan: L.chan }, dist: { C: L.C }, combo: { mask: L.m1 } };
  const arrays = [['clsData', cls.data], ['distData', dist.data], ['combo', combo]];
  const packed = packEntry(meta, arrays), ai = packed.list.findIndex(x => x[0] === 'combo');
  let clock = 0;
  const rb = createComboRebuild({ dist, chan: L.chan, dims: DIMS, data: combo, mask: L.m1, upload: () => {}, makeWorker: () => null, now: () => (clock += 1), budgetMs: 2, uploadBytes: DIMS[0] * DIMS[1] * 4 * 5 });
  return { n, combo, oldBytes, newBytes, meta, arrays, packed, ai, rb };
};
const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
// one save: `before` rebuild ticks happen before the first slice is taken, `per` ticks after every slice (the save is paced over frames, the rebuild runs in them)
const save = async (s, { before, per, repair }) => {
  s.rb.request(s.mask2);
  for (let k = 0; k < before && s.rb.busy; k++) s.rb.tick();
  const cache = memoryCache(s.packed, s.ai), target = repair ? repairComboSave(cache, s.packed, captureComboSave(s.arrays, s.meta)) : cache;
  await storeEntry(target, 'k', {}, s.packed, { budgetMs: 0, now: () => 1, pause: async () => { for (let k = 0; k < per && s.rb.busy; k++) s.rb.tick(); } });
  return cache.stored;
};

describe('a save of the shared combined bytes is never mixed', () => {
  for (const L of LAYOUTS) {
    const scenarios = [];
    for (const before of [0, 3, 9, 1000]) for (const per of [0, 2, 1000]) scenarios.push({ before, per });
    it('every moment of a rebuild, ' + L.name + ': the stored bytes are the whole of the entry\'s mask (' + scenarios.length + ' timings)', async () => {
      let mixedWithoutRepair = 0, sawNew = 0;
      for (const sc of scenarios) {
        for (const repair of [true, false]) {
          const s = setup(L); s.mask2 = L.m2;
          const stored = await save(s, { ...sc, repair });
          const isOld = same(stored, s.oldBytes), isNew = same(stored, s.newBytes);
          if (repair) expect(isOld, `repaired save, before=${sc.before} per=${sc.per}`).toBe(true);
          else {
            if (!isOld && !isNew) mixedWithoutRepair++;
            if (isNew) sawNew++;
          }
          // the live array ends as a complete rebuild for the new mask (a repair never touches it)
          while (s.rb.busy) s.rb.tick();
          expect(same(s.combo, s.newBytes)).toBe(true);
        }
      }
      // the same timings without the repair do store mixed bytes: the test would fail without the fix
      expect(mixedWithoutRepair).toBeGreaterThan(0);
      expect(sawNew).toBeGreaterThan(0);
    });
  }
  it('an array no rebuild ever wrote is stored as it is (no repair, nothing recomputed)', async () => {
    const s = setup(LAYOUTS[0]);
    expect(comboBytesWritten(s.combo)).toBe(false);
    const bad = captureComboSave(s.arrays, { ...s.meta, combo: { mask: 99 } }); // a snapshot that could not repair anything
    expect(bad.cs).toBe(null);
    const cache = memoryCache(s.packed, s.ai);
    await storeEntry(repairComboSave(cache, s.packed, bad), 'k', {}, s.packed, { budgetMs: 1e9 });
    expect(same(cache.stored, s.oldBytes)).toBe(true);
  });
  it('a written array that cannot be repaired is refused, never stored', async () => {
    const s = setup(LAYOUTS[0]);
    s.rb.request(LAYOUTS[0].m2); s.rb.tick(); while (s.rb.busy && !comboBytesWritten(s.combo)) s.rb.tick();
    expect(comboBytesWritten(s.combo)).toBe(true);
    const bad = captureComboSave(s.arrays, { ...s.meta, cls: { C: 2, chan: [0, 1, -1, -1], extra: 1 }, dist: { C: 3 } });
    expect(bad.cs).toBe(null);
    const cache = memoryCache(s.packed, s.ai);
    const ok = await storeEntry(repairComboSave(cache, s.packed, bad), 'k', {}, s.packed, { budgetMs: 1e9 });
    expect(ok).toBe(false);
  });
  it('captureComboSave: no combined array, or one that is not bytes, has nothing to repair', () => {
    expect(captureComboSave([['clsData', new Uint8Array(4)]], {})).toBe(null);
    expect(captureComboSave([['combo', null]], {})).toBe(null);
    const c = new Uint8Array(8);
    expect(repairComboSave({ tag: 'cache' }, packEntry({}, [['combo', c]]), null)).toEqual({ tag: 'cache' });
    expect(repairComboSave({ tag: 'cache' }, packEntry({}, [['other', c]]), { raw: new Uint8Array(8) })).toEqual({ tag: 'cache' });
  });
  it('the save in vr-view.js goes through the repair, for the derived entry only', () => {
    const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
    expect(src).toContain('captureComboSave(dTask.arrays,dTask.meta)');
    expect(src).toContain('const target=t===dTask?repairComboSave(vc.cache,packed,comboArchive):vc.cache;');
    expect(src).toContain('ok=await storeEntry(target,t.key,info,packed,');
  });
});

describe('stageSegCutUpload: the cut field texture of a still-queued result is reused', () => {
  const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
  const a = src.indexOf('  const stageSegCutUpload=(r,t,kids)=>{'), b = src.indexOf('\n  };\n', a) + 6;
  const make = new Function('deps', 'const {scS,uploadQueue,slicedTexture,disposeSegCutSkip,createSkipBuild,P,THREE,partLogEv}=deps;' + src.slice(a, b) + '\nreturn stageSegCutUpload;');
  const world = () => {
    const dims = [4, 3, 2], source = { dims }, calls = [], queued = new Set(), waits = new Map();
    const scS = { src: source, upTex: null, upKey: '', upSource: null, tex: null, seq: 0, want: 'w', t0: 0, skip: null, texKey: '' };
    const tex = () => ({ image: { width: 4, height: 3, depth: 2, data: null }, disposed: false, dispose() { this.disposed = true; } });
    const deps = {
      scS, THREE: { RedFormat: 1, UnsignedByteType: 2, LinearFilter: 3, ClampToEdgeWrapping: 4 }, P: { cls: { chan: [0, 1, -1, -1] } }, partLogEv: () => {}, createSkipBuild: () => ({}), disposeSegCutSkip: () => {},
      uploadQueue: { drop: pred => { for (const k of [...queued]) if (pred(k)) queued.delete(k); }, whenDone: k => new Promise(r => waits.set(k, r)) },
      slicedTexture: (k, bytes, d, bpv, f, t, flt, sink, reuse) => { const x = reuse || tex(); x.image.data = bytes; calls.push({ k, reuse }); queued.add(k); return x; },
    };
    const fn = make(deps);
    const r = () => ({ bytes: new Uint8Array(24), mask: 3, workerMs: 1, totalMs: 2 });
    return { fn, scS, calls, queued, waits, source, dims, r, tex };
  };
  it('first result allocates; the next one while that upload is still queued reuses the same texture', () => {
    const w = world(), t = { dims: w.dims, combo: null };
    w.fn(w.r(), t, true);
    const first = w.scS.upTex;
    expect(w.calls[0].reuse).toBe(null);
    w.fn(w.r(), t, true);
    expect(w.calls[1].reuse).toBe(first);
    expect(w.scS.upTex).toBe(first);
    expect(first.disposed).toBe(false);
    expect(w.scS.upKey).toBe('segCut2');
  });
  it('a published texture, another source or grid, or another size is never reused; the old one is freed unless it is the published one', () => {
    const w = world(), t = { dims: w.dims, combo: null };
    w.fn(w.r(), t, true); const first = w.scS.upTex;
    w.scS.src = { dims: w.dims }; // another source
    w.fn(w.r(), t, true);
    expect(w.calls[1].reuse).toBe(null); expect(first.disposed).toBe(true);
    const second = w.scS.upTex;
    w.queued.clear(); // its upload is no longer queued (it finished or was cut)
    w.fn(w.r(), t, true);
    expect(w.calls[2].reuse).toBe(null); expect(second.disposed).toBe(true);
    const third = w.scS.upTex;
    third.image.width = 5; // another size
    w.fn(w.r(), t, true);
    expect(w.calls[3].reuse).toBe(null);
    const fourth = w.scS.upTex; w.scS.tex = fourth; // published meanwhile: never reused, never freed here
    w.fn(w.r(), t, true);
    expect(w.calls[4].reuse).toBe(null); expect(fourth.disposed).toBe(false);
  });
  it('a stale answer of an older upload cannot publish the reused texture', async () => {
    const w = world(), t = { dims: w.dims, combo: null };
    w.fn(w.r(), t, true); const k1 = w.scS.upKey, first = w.scS.upTex;
    w.fn(w.r(), t, true); const k2 = w.scS.upKey;
    w.waits.get(k1)(false);
    await new Promise(r => setTimeout(r, 0));
    expect(w.scS.tex).toBe(null); expect(w.scS.upTex).toBe(first); // the dropped upload's answer published nothing
    w.waits.get(k2)(true);
    await new Promise(r => setTimeout(r, 0));
    expect(w.scS.tex).toBe(first); expect(w.scS.upTex).toBe(null); expect(first.disposed).toBe(false); expect(w.scS.upKey).toBe('');
  });
});
