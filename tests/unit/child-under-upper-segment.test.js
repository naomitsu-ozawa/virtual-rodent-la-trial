// The voxels of a child segment belong to the child alone: neither its parent nor any segment BELOW its parent may hold them, or cutting the child out (or hiding it) shows the lower segment in its place instead of a hollow.
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { installDomStub, importApp } from '../helpers/dom-stub.js';
installDomStub();
let S, C, R;
beforeAll(async () => { S = await importApp('segments'); C = await importApp('child-segments'); R = await importApp('segment-runs'); });

const w = 12, h = 12, d = 6;
const organ = (x, y, z) => x >= 4 && x < 8 && y >= 4 && y < 8 && z >= 1 && z < 5, half = (x, y, z) => organ(x, y, z) && x < 6;
const runs = f => Array.from({ length: d }, (_, z) => { const r = []; for (let y = 0; y < h; y++) { let a = -1; for (let x = 0; x <= w; x++) { const on = x < w && f(x, y, z); if (on && a < 0) a = x; if (!on && a >= 0) { r.push(y, a, x - 1); a = -1; } } } return new Uint32Array(r); });
const count = (r, f = () => true) => { let n = 0; r.forEach((a, z) => { for (let i = 0; i < a.length; i += 3) for (let x = a[i + 1]; x <= a[i + 2]; x++) if (f(x, a[i], z)) n++; }); return n; };
const vol = () => ({ columns: w, rows: h, slices: d, spacing: [1, 1, 1], data: new Float32Array(w * h * d), min: -100, max: 100 });
const child = (parentKey, f = organ) => C.addChildSegment({ name: 'o', parentKey, runsBySlice: runs(f), color: '#ff0000' });

beforeEach(() => {
  C.clearChildSegments();
  for (const k of S.SEGMENT_PRESET_ORDER) {
    Object.assign(S.segmentState[k], { active: false, enabled: false, opening: 0, closing: 0, minComponent: 0, holeFill: false, surfaceMm: 0, thicknessMm: 0, _maskCache: null, min: -50, max: 50, userMin: -50, userMax: 50 });
    Object.assign(S.segmentEditState[k], { baseRuns: null, baseSignature: '', keepRuns: null, excludeRuns: null, cutRuns: null, finalRuns: null }); S.segmentEditGen[k]++;
  }
  S.segmentExclusive.order = ['contrast', 'bone', 'soft', 'fat', 'lung']; S.segmentExclusive.mode = 'priority';
  for (const k of ['contrast', 'soft']) Object.assign(S.segmentState[k], { active: true, enabled: true });
  S.segmentEditState.contrast.keepRuns = runs(organ);
  S.applyExclusiveRanges();
});

describe('a child of an upper segment is not in the segments below', () => {
  it('the lower segment is hollow where the child is, and holds everything else', async () => {
    const c = child('contrast'), v = vol();
    expect(S.segmentSourcesOf('soft')).toEqual(['contrast', c.key]);
    const soft = await R.getFinalSegmentRuns('soft', v);
    expect(count(soft, organ)).toBe(0); expect(count(soft)).toBe(w * h * d - count(runs(organ)));
    expect(count(await R.getFinalSegmentRuns('contrast', v))).toBe(0);
  });
  it('a child that covers a part of its parent: the parent keeps the rest, the lower segment has neither', async () => {
    child('contrast', half); const v = vol();
    expect(count(await R.getFinalSegmentRuns('contrast', v))).toBe(count(runs(organ)) - count(runs(half)));
    expect(count(await R.getFinalSegmentRuns('soft', v), organ)).toBe(0);
  });
  it('a hidden child or a hidden parent still holds its voxels', async () => {
    const c = child('contrast'); c.visible = false; S.segmentState.contrast.enabled = false; S.applyExclusiveRanges();
    expect(count(await R.getFinalSegmentRuns('soft', vol()), organ)).toBe(0);
  });
  it('a child added or removed is seen by the segment below (its signature follows)', async () => {
    const v = vol(), before = S.segmentSourceSignature('soft'), c = child('contrast'), withChild = S.segmentSourceSignature('soft');
    expect(withChild).not.toBe(before); expect(withChild).toContain('child:' + c.hash); expect(S.dependentsOf('contrast')).toContain('soft');
    expect(count(await R.getFinalSegmentRuns('soft', v), organ)).toBe(0);
    C.clearChildSegments(); expect(S.segmentSourceSignature('soft')).toBe(before);
  });
  it('the child of a LOWER segment is not taken from an upper one', () => {
    const c = child('soft'); expect(S.segmentSourcesOf('contrast')).not.toContain(c.key); expect(S.segmentSourcesOf('soft')).toEqual(['contrast', c.key]);
  });
  it('priority off: every segment keeps its own voxels', () => {
    child('contrast'); S.segmentExclusive.mode = 'off'; S.applyExclusiveRanges(); expect(S.segmentSourcesOf('soft')).toEqual([]);
  });
  it('a voxel of the child outside its parent\'s range is not drawn as the child, so it stays with the segment below', async () => {
    const v = vol(); for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v.data[(z * h + y) * w + x] = organ(x, y, z) && !half(x, y, z) ? 200 : 20;
    Object.assign(S.segmentState.contrast, { userMin: 100, userMax: 400 }); Object.assign(S.segmentState.soft, { userMin: 0, userMax: 99 }); S.segmentEditState.contrast.keepRuns = null;
    child('contrast'); S.applyExclusiveRanges();
    const soft = await R.getFinalSegmentRuns('soft', v); expect(count(soft, half)).toBe(count(runs(half))); expect(count(soft, organ)).toBe(count(runs(half)));
  });
  it('a change of children rebuilds the parents and the segments below, each once; the views are handed over once', () => {
    Object.assign(S.segmentState.fat, { active: true, enabled: true, userMin: -90, userMax: 50 }); S.segmentState.contrast.userMin = -100; child('contrast'); child('soft'); S.applyExclusiveRanges();
    const keys = S.segmentsFollowingChildrenOf(['contrast', 'soft']);
    expect([...keys].sort()).toEqual(['contrast', 'fat', 'soft']); expect(S.segmentsFollowingChildrenOf(['fat'])).toEqual(['fat']);
    const app = readFileSync(new URL('../../docs/app.js', import.meta.url), 'utf8'), at = app.indexOf('segmentExclusive.invalidateParent='), body = app.slice(at, app.indexOf('\n};', at));
    expect(body.match(/renderAll\(\)/g)).toHaveLength(1); expect(body.match(/syncGpuVolumeEdits\(/g)).toHaveLength(1);
    expect(body.indexOf('dropSegmentVoxels(k)')).toBeLessThan(body.indexOf('rebuildSegmentVoxels(k)'));
  });
});

// The parent's range overlaps the range of the segment below (an edited or processed parent does not cut the range below it): the part of the child outside the parent's range is not drawn as the child, so the segment below keeps it.
// Both ways the voxels are computed are checked: from the values in memory, and from a series read slice by slice (as a DICOM series is).
describe('a child partly outside the range of a parent whose range overlaps the segment below', () => {
  const val = (x, y, z) => organ(x, y, z) && !half(x, y, z) ? 200 : 20;
  const memVol = () => { const v = vol(); for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v.data[(z * h + y) * w + x] = val(x, y, z); return v; };
  const seriesVol = () => ({ columns: w, rows: h, slices: d, spacing: [1, 1, 1], sourceBacked: true, min: 20, max: 200, series: { id: 'x', columns: w, rows: h, slices: Array.from({ length: d }, (_, z) => { const a = new Int16Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = val(x, y, z);
    return { ts: '1.2.840.10008.1.2.1', bits: 16, bitsStored: 16, highBit: 15, signed: true, rows: h, columns: w, slope: 1, intercept: 0, pixelOffset: 0, file: new Blob([a.buffer]) }; }) } });
  const all = () => count(runs(organ)), inside = () => count(runs(organ)) - count(runs(half)); // the organ's right half (200) is inside the parent's range 100..400, its left half (20) is not
  const setup = (parent = {}, soft = {}) => {
    Object.assign(S.segmentState.contrast, { userMin: 100, userMax: 400 }, parent); Object.assign(S.segmentState.soft, { userMin: 0, userMax: 300 }, soft); child('contrast'); S.applyExclusiveRanges();
    expect(S.segmentSourcesOf('soft')).toHaveLength(2);
  };
  for (const [name, make] of [['from memory', memVol], ['from the series', seriesVol]]) {
    it(name + ': the part inside the parent\'s range is hollow, the part outside stays', async () => {
      setup(); const soft = await R.getFinalSegmentRuns('soft', make());
      expect(count(soft, organ)).toBe(all() - inside()); expect(count(soft, half)).toBe(count(runs(half))); expect(count(soft)).toBe(w * h * d - inside());
    });
    it(name + ': a parent that adds voxels is drawn by its mask alone: the whole child is hollow', async () => {
      setup({ closing: 1 }); expect(count(await R.getFinalSegmentRuns('soft', make()), organ)).toBe(0);
    });
    it(name + ': a lower segment that adds voxels does not close the hollow, and keeps the part outside', async () => {
      setup({}, { holeFill: true }); const soft = await R.getFinalSegmentRuns('soft', make());
      expect(count(soft, organ)).toBe(all() - inside()); expect(count(soft, half)).toBe(count(runs(half)));
    });
    it(name + ': the segments of two levels below the parent both follow the parent\'s range', async () => {
      Object.assign(S.segmentState.fat, { active: true, enabled: true, userMin: 0, userMax: 300 }); S.segmentEditState.soft.keepRuns = runs((x, y, z) => y < 5); setup();
      const v = make(), [soft, fat] = await Promise.all([R.getFinalSegmentRuns('soft', v), R.getFinalSegmentRuns('fat', v)]);
      expect(count(soft, organ) + count(fat, organ)).toBe(all() - inside()); expect(count(soft, organ)).toBe(count(runs(half), (x, y) => y < 5)); expect(count(fat, half)).toBe(count(runs(half), (x, y) => y >= 5));
    });
  }
  it('the segments below ask for the parent\'s range at the same time: it is read once', async () => {
    Object.assign(S.segmentState.fat, { active: true, enabled: true, userMin: 0, userMax: 302 }); S.segmentEditState.soft.keepRuns = runs(() => true); setup({ userMin: 101, userMax: 401 }, { userMin: 0, userMax: 301 }); // ranges of its own: the voxels of a range are remembered
    const v = seriesVol(); let reads = 0; for (const m of v.series.slices) { const f = m.file; m.file = { slice: (p, q) => { reads++; return f.slice(p, q); } }; }
    await Promise.all([R.getFinalSegmentRuns('soft', v), R.getFinalSegmentRuns('fat', v)]); expect(reads).toBe(3 * d); // the parent's range once, soft, fat (each is computed from the slices)
  });
  it('no range is read when the parent\'s range holds the whole range below, or the child is the segment\'s own', () => {
    setup({ userMin: -100 }, { userMin: 0, userMax: 300 }); const k = C.childKeysOf('contrast')[0]; expect(S.childLimitedTo('soft', k)).toBe(null);
    S.segmentState.contrast.min = 100; expect(S.childLimitedTo('soft', k)).toBe('contrast'); expect(S.childLimitedTo('contrast', k)).toBe(null);
  });
});

// VR takes the processed voxels of the page as they are when its data is built: it waits for the ones still being computed (docs/vr-view.js needs a DOM, so the function is run from its text, with the page's real computation).
describe('VR preparation waits for the voxels being computed', () => {
  const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8'), a = src.indexOf('async function ensureVrSegmentRuns('), text = src.slice(a, src.indexOf('\n}\n', a) + 2);
  // v: a series read slice by slice; hook(z) runs while a slice is being read
  const make = (hook = () => {}) => { const slices = Array.from({ length: d }, (_, z) => { const b = new Blob([new Int16Array(w * h).fill(20).buffer]);
    return { ts: '1.2.840.10008.1.2.1', bits: 16, bitsStored: 16, highBit: 15, signed: true, rows: h, columns: w, slope: 1, intercept: 0, pixelOffset: 0, file: { slice: (p, q) => ({ arrayBuffer: async () => { const r = await b.slice(p, q).arrayBuffer(); await hook(z); return r; } }) } }; });
    return { columns: w, rows: h, slices: d, spacing: [1, 1, 1], sourceBacked: true, min: 20, max: 200, series: { id: 'x', columns: w, rows: h, slices } }; };
  const run = (v, compute = R.ensureSegmentBaseRuns) => { const told = [], warn = [], calls = [];
    const box = new Function('SEGMENT_PRESET_ORDER', 'segAvail', 'segmentState', 'segmentHasProcessedMask', 'segmentEditState', 'ensureSegmentBaseRuns', 'segmentBaseIsCurrent', 'console', 'let prepareGen=0;' + text + ';return{go:ensureVrSegmentRuns,cancel:()=>{prepareGen++}}')(
      S.SEGMENT_PRESET_ORDER, g => !!g?.active && !!g.enabled, S.segmentState, S.segmentHasProcessedMask, S.segmentEditState, (k, _v, p, quiet) => { calls.push(k); expect(quiet).toBe(true); return compute(k, v, p, quiet); }, k => R.segmentBaseIsCurrent(k, v), { warn: (...m) => warn.push(m.join(' ')) });
    return { done: box.go(p => told.push(p.phase)), cancel: box.cancel, told, warn, calls }; };
  const shown = () => S.SEGMENT_PRESET_ORDER.filter(k => S.segmentState[k].active && S.segmentState[k].enabled && S.segmentHasProcessedMask(k)), current = v => shown().every(k => R.segmentBaseIsCurrent(k, v));
  const drop = k => Object.assign(S.segmentEditState[k], { baseRuns: null, baseSignature: '', finalRuns: null }); // what the page does when a setting changes
  let turn = 0; // ranges of its own for every test: the voxels of a range are remembered
  beforeEach(() => { const t = ++turn / 100; child('contrast'); Object.assign(S.segmentState.contrast, { userMin: -100 - t, userMax: 100 + t }); Object.assign(S.segmentState.soft, { userMin: -50 - t }); Object.assign(S.segmentState.fat, { active: true, enabled: true, userMin: 51 + t, userMax: 90 }); S.segmentState.lung.active = true; S.applyExclusiveRanges(); expect(shown().sort()).toEqual(['contrast', 'fat', 'soft']); });
  it('it ends only when every shown segment is computed, and says so once; a hidden one is not computed; the next time there is nothing to do', async () => {
    let open, ended = false; const gate = new Promise(r => { open = r; }), v = make(() => gate), r = run(v);
    r.done.then(() => { ended = true; }); await new Promise(f => setTimeout(f, 10)); expect(ended).toBe(false); expect(r.told).toEqual(['mask']);
    open(); await r.done; expect(current(v)).toBe(true); expect(r.told).toEqual(['mask']); expect(r.calls).not.toContain('lung');
    const q = run(v); await q.done; expect(q.calls).toEqual([]); expect(q.told).toEqual([]);
  });
  it('a computation the page has already started is waited for, not started twice', async () => {
    let reads = 0; const v = make(() => { reads++; }), first = R.ensureSegmentBaseRuns('soft', v); const r = run(v); await r.done; await first; expect(current(v)).toBe(true); const n = reads; await R.ensureSegmentBaseRuns('soft', v); expect(reads).toBe(n);
  });
  it('a setting changed in the last block of its own computation (no error is thrown): made again', async () => {
    let hit = false; const v = make(z => { if (!hit && z === d - 1 && S.segmentEditState.soft.pendingBase && S.segmentEditState.contrast.baseRuns) { hit = true; S.segmentState.soft.userMax = 40; S.applyExclusiveRanges(); drop('soft'); } });
    const r = run(v); await r.done; expect(hit).toBe(true); expect(current(v)).toBe(true); expect(r.warn).toEqual([]);
  });
  it('a segment already computed is changed while another one is computed: made again', async () => {
    let hit = false; const v = make(() => { const later = shown().filter(k => k !== 'soft').some(k => S.segmentEditState[k].pendingBase); if (!hit && later && S.segmentEditState.soft.baseRuns) { hit = true; S.segmentState.soft.userMin = 10; S.applyExclusiveRanges(); drop('soft'); } });
    const r = run(v); await r.done; expect(hit).toBe(true); expect(current(v)).toBe(true);
  });
  it('ended while it waits (the session closed, other data opened): it stops with the message of a cancelled preparation', async () => {
    let r; const v = make(() => r?.cancel()); r = run(v); await expect(r.done).rejects.toThrow('VR preparation cancelled');
  });
  it('a segment that fails is reported once and VR goes on with the others; settings that never settle end too', async () => {
    const v = make(), r = run(v, (k, ...x) => k === 'soft' ? Promise.reject(new Error('x')) : R.ensureSegmentBaseRuns(k, ...x)); await r.done; expect(r.warn).toHaveLength(1); expect(r.calls.filter(k => k === 'soft')).toHaveLength(1);
    const dropped = drop('contrast'), q = run(make(), async () => { throw new Error('__SUPERSEDED__'); }); await q.done; expect(dropped.baseRuns).toBe(null); expect(q.warn).toHaveLength(1);
  });
});
