import { describe, it, expect } from 'vitest';
import { segCutBuild, segCutPBytes, segCutMultiBytes, segCutFieldBytes, segCutSkipBytes, segCutSafeChannels, segCutDrawPhase } from '../../docs/vr-segcut-field.js';
import { euclideanDistanceBytes } from '../../docs/distance-field.js';
import { createSkipBuild, skipGrid } from '../../docs/vr-skip-occupancy.js';

// The per-slot field (VRL_SEGCUT_MULTI) and the cut side's creep skip on data WITH child segments: built by the pure functions the worker runs (segCutBuild), checked against a brute-force distance.
const rnd = seed => () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296;
const dims = [14, 12, 10], [W, H, D] = dims, n = W * H * D, at = (x, y, z) => (z * H + y) * W + x;
// a random volume: 3 slots of a few boxes each (class byte 255 inside), the child index G: some boxes inside slots 0 and 1 are children (G = 1, 2)
const volume = seed => {
  const r = rnd(seed), cls = [0, 1, 2].map(() => new Uint8Array(n)), kids = new Uint8Array(n);
  const box = (a, fill) => { const x0 = Math.floor(r() * (W - 3)), y0 = Math.floor(r() * (H - 3)), z0 = Math.floor(r() * (D - 3)), w = 2 + Math.floor(r() * 3), h = 2 + Math.floor(r() * 3), d = 2 + Math.floor(r() * 3);
    for (let z = z0; z < Math.min(D, z0 + d); z++) for (let y = y0; y < Math.min(H, y0 + h); y++) for (let x = x0; x < Math.min(W, x0 + w); x++) fill(at(x, y, z)); };
  for (let s = 0; s < 3; s++) for (let k = 0; k < 2; k++) box(s, i => { cls[s][i] = 255; });
  for (let s = 0; s < 2; s++) box(s, i => { if (cls[s][i]) kids[i] = s + 1; }); // a child: part of its parent's voxels
  const dist = cls.map(c => euclideanDistanceBytes(c, dims, null)); // the stored distance bytes of each slot
  return { cls, kids, dist };
};
const coords = i => [i % W, Math.floor(i / W) % H, Math.floor(i / (W * H))];
const far = (i, k) => { const a = coords(i), b = coords(k); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
// the worker's inputs as createSegCutField names them (by stored channel = slot here): c<c> = the class bytes, kids = G, d<c> = the distance bytes
// (copies of the class bytes: the build takes them over as its scratch, as the worker's own arrays)
const inputs = v => ({ c0: v.cls[0].slice(), c1: v.cls[1].slice(), c2: v.cls[2].slice(), kids: v.kids, d0: v.dist[0], d1: v.dist[1], d2: v.dist[2] });

describe('the per-slot field with a child index (segCutBuild, the worker\'s build)', () => {
  it('channel k = min(P field of its slot, the distance bytes of every other shown slot); the creep-skip distance is channel 0 with 255 at the children (no separate channel 0 with a child index)', () => {
    const v = volume(3), m = { kids: true, chans: [1, 2], groups: [[1, 2], [0, 2]], p: 'c0', ps: ['c0', 'c1'] }, cache = {};
    const r = segCutBuild(inputs(v), m, dims, cache);
    const ref = segCutMultiBytes([[v.dist[1], v.dist[2]], [v.dist[0], v.dist[2]]], dims, [segCutPBytes(v.cls[0], v.kids, dims), segCutPBytes(v.cls[1], v.kids, dims)]);
    expect(r.out).toEqual(ref.out); expect(r.pri).toBe(null);
    for (let i = 0; i < n; i++) expect(r.skip[i]).toBe(v.kids[i] ? 255 : ref.pri[i]);
    // channel 0 equals the one-field build of the same slot (the program without channels reads the same bytes)
    expect(ref.pri).toEqual(segCutFieldBytes(v.cls[0], v.kids, [v.dist[1], v.dist[2]], dims, null));
    // the P fields are made once and kept
    expect(cache.c0.pd).toBeTruthy(); expect(cache.c1.pd).toBeTruthy();
    const again = segCutBuild(inputs(v), m, dims, cache); expect(again.out).toEqual(r.out);
  });
  it('no child voxel is jumped over: from every voxel that is not kept, every channel is at most the distance to each kept voxel (its own slot\'s children, every other shown slot)', () => {
    let checked = 0, kidPairs = 0, tighter = 0, bad = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const v = volume(seed), r = segCutBuild(inputs(v), { kids: true, chans: [1, 2], groups: [[1, 2], [0, 2]], p: 'c0', ps: ['c0', 'c1'] }, dims, {});
      const noP = segCutMultiBytes([[v.dist[1], v.dist[2]], [v.dist[0], v.dist[2]]], dims); // the same channels without the children's seeds (what a field without P would read)
      for (const [k, X] of [[0, 0], [1, 1]]) {
        const kept = []; for (let i = 0; i < n; i++) { if (v.kids[i] && v.cls[X][i]) kept.push([i, true]); else for (let s = 0; s < 3; s++) if (s !== X && v.cls[s][i]) { kept.push([i, false]); break; } }
        const isKept = new Uint8Array(n); for (const [j] of kept) isKept[j] = 1;
        for (let i = 0; i < n; i++) {
          if (isKept[i]) continue; // a kept voxel is a hit itself (a ray reaches it through its boundary, where the field is small)
          const f = r.out[i * 2 + k];
          let dmin = Infinity, dkid = Infinity; for (const [j, kid] of kept) { const dd = far(i, j); if (dd < dmin) dmin = dd; if (kid && dd < dkid) dkid = dd; }
          if (f > dmin) bad++;
          if (dkid < Infinity) { kidPairs++; if (noP.out[i * 2 + k] > dkid) tighter++; }
          checked++;
        }
      }
    }
    expect(bad).toBe(0); expect(checked).toBeGreaterThan(12 * n); expect(kidPairs).toBeGreaterThan(1000);
    expect(tighter).toBeGreaterThan(0); // without the children's seeds the field would pass over them: the P seeds matter
  });
  it('build 895: every channel takes the P of every slot in the list; an empty list: the other shown slots alone (the one-field path too)', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const v = volume(seed), m = { kids: true, chans: [1, 2], groups: [[1, 2], [0, 2], [2]], p: ['c0'], ps: [['c0'], ['c0'], ['c0']] }, r = segCutBuild(inputs(v), m, dims, {});
      const p0 = segCutPBytes(v.cls[0], v.kids, dims);
      for (let i = 0; i < n; i++) {
        expect(r.out[i * 4]).toBe(Math.min(p0[i], v.dist[1][i], v.dist[2][i]));
        expect(r.out[i * 4 + 1]).toBe(Math.min(p0[i], v.dist[0][i], v.dist[2][i]));
        expect(r.out[i * 4 + 2]).toBe(Math.min(p0[i], v.dist[2][i]));
      }
      const one = segCutBuild(inputs(v), { kids: true, p: [], chans: [1, 2] }, dims, {});
      for (let i = 0; i < n; i++) expect(one.out[i]).toBe(Math.min(v.dist[1][i], v.dist[2][i]));
      for (let i = 0; i < n; i++) expect(one.skip[i]).toBe(v.kids[i] ? 255 : one.out[i]); // the creep-skip bytes keep 255 at every child voxel
      const two = segCutBuild(inputs(v), { kids: true, p: ['c0', 'c1'], chans: [1, 2] }, dims, {}), p1 = segCutPBytes(v.cls[1], v.kids, dims);
      for (let i = 0; i < n; i++) expect(two.out[i]).toBe(Math.min(p0[i], p1[i], v.dist[1][i], v.dist[2][i]));
    }
  });
  it('build 895: where both slots are cut, each channel (the jump is the largest of the cut ones) is at most the distance to every kept voxel: the children of BOTH slots and the other shown slots; with each channel\'s own P alone (build 894) it was not', () => {
    let bad = 0, badOld = 0, checked = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const v = volume(seed), groups = [[1, 2], [0, 2], [2]];
      const r = segCutBuild(inputs(v), { kids: true, chans: [1, 2], groups, p: ['c0', 'c1'], ps: [['c0', 'c1'], ['c0', 'c1'], ['c0', 'c1']] }, dims, {});
      const old = segCutBuild(inputs(v), { kids: true, chans: [1, 2], groups, p: 'c0', ps: ['c0', 'c1', ['c0', 'c1']] }, dims, {});
      // kept where both are cut: a voxel of slot 0 or 1 with a child (segCutAt keeps it), every voxel of slot 2
      const kept = []; for (let i = 0; i < n; i++) if ((v.kids[i] && (v.cls[0][i] || v.cls[1][i])) || v.cls[2][i]) kept.push(i);
      const isKept = new Uint8Array(n); for (const j of kept) isKept[j] = 1;
      for (let i = 0; i < n; i++) {
        if (isKept[i]) continue;
        let dmin = Infinity; for (const j of kept) dmin = Math.min(dmin, far(i, j));
        for (const k of [0, 1, 2]) { if (r.out[i * 4 + k] > dmin) bad++; if (old.out[i * 4 + k] > dmin) badOld++; }
        checked++;
      }
    }
    expect(bad).toBe(0); expect(checked).toBeGreaterThan(5 * n);
    // a large cut slot 1 with a child deep inside it (far from its surface): slot 0's channel measured only to slot 1's surface (its distance bytes), so build 894 jumped into the child there
    const cls = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)], kids = new Uint8Array(n);
    for (let z = 1; z < 9; z++) for (let y = 1; y < 11; y++) for (let x = 1; x < 13; x++) cls[1][at(x, y, z)] = 255;
    for (let z = 0; z < 2; z++) for (let y = 0; y < 2; y++) cls[0][at(0, y, z)] = 255;
    for (let z = 4; z < 6; z++) for (let y = 5; y < 7; y++) for (let x = 6; x < 8; x++) kids[at(x, y, z)] = 2;
    const v = { cls, kids, dist: cls.map(c => euclideanDistanceBytes(c, dims, null)) }, groups = [[1, 2], [0, 2], [2]];
    const r = segCutBuild(inputs(v), { kids: true, chans: [1, 2], groups, p: ['c0', 'c1'], ps: [['c0', 'c1'], ['c0', 'c1'], ['c0', 'c1']] }, dims, {});
    const old = segCutBuild(inputs(v), { kids: true, chans: [1, 2], groups, p: 'c0', ps: ['c0', 'c1', ['c0', 'c1']] }, dims, {});
    const kept = []; for (let i = 0; i < n; i++) if (kids[i] && cls[1][i]) kept.push(i);
    let newBad = 0, oldBad = 0;
    for (let i = 0; i < n; i++) { if (kids[i]) continue; let dmin = Infinity; for (const j of kept) dmin = Math.min(dmin, far(i, j)); for (const k of [0, 1, 2]) { if (r.out[i * 4 + k] > dmin) newBad++; if (old.out[i * 4 + k] > dmin) oldBad++; } }
    expect(newBad).toBe(0); expect(oldBad).toBeGreaterThan(0);
  });
  it('build 893: the all-cut channel = min(P of every slot with a field, the other shown slots); from a voxel where both slots are cut it never exceeds the distance to a kept voxel (their children, slot 2)', () => {
    let bad = 0, checked = 0, longer = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const v = volume(seed), m = { kids: true, chans: [1, 2], groups: [[1, 2], [0, 2], [2]], p: 'c0', ps: ['c0', 'c1', ['c0', 'c1']] }, r = segCutBuild(inputs(v), m, dims, {});
      const p0 = segCutPBytes(v.cls[0], v.kids, dims), p1 = segCutPBytes(v.cls[1], v.kids, dims);
      expect(r.out.length).toBe(n * 4);
      for (let i = 0; i < n; i++) expect(r.out[i * 4 + 2]).toBe(Math.min(p0[i], p1[i], v.dist[2][i]));
      const kept = []; for (let i = 0; i < n; i++) if ((v.kids[i] && (v.cls[0][i] || v.cls[1][i])) || v.cls[2][i]) kept.push(i);
      const isKept = new Uint8Array(n); for (const j of kept) isKept[j] = 1;
      for (let i = 0; i < n; i++) {
        if (isKept[i]) continue;
        const f = r.out[i * 4 + 2]; let dmin = Infinity; for (const j of kept) dmin = Math.min(dmin, far(i, j));
        if (f > dmin) bad++; checked++;
        if (f > Math.max(r.out[i * 4], r.out[i * 4 + 1])) longer++; // where both slots are cut it jumps further than either slot's own field
      }
    }
    expect(bad).toBe(0); expect(checked).toBeGreaterThan(5 * n); expect(longer).toBeGreaterThan(n);
  });
  it('a slot whose class bytes hold no child gives 255 (no distance pass), the same bytes as the distance field of an empty set', () => {
    const v = volume(5), soft = v.cls[2];
    expect(segCutPBytes(soft, v.kids, dims)).toEqual(euclideanDistanceBytes(new Uint8Array(n), dims, null));
    expect(segCutPBytes(soft, v.kids, dims).every(b => b === 255)).toBe(true);
  });
  it('without a child index the build is the one of before (no P, no creep-skip bytes of its own)', () => {
    const v = volume(7), r = segCutBuild(inputs(v), { kids: false, p: 'c0', chans: [1, 2], groups: [[1, 2], [0, 2]] }, dims, {});
    expect(r.out).toEqual(segCutMultiBytes([[v.dist[1], v.dist[2]], [v.dist[0], v.dist[2]]], dims).out); expect(r.skip).toBe(null);
    const one = segCutBuild(inputs(v), { kids: false, p: 'c0', chans: [1, 2] }, dims, {});
    expect(one.out).toEqual(segCutFieldBytes(v.cls[0], null, [v.dist[1], v.dist[2]], dims, null)); expect(one.pri).toBe(null);
  });
  it('a P field replaces its class bytes on the worker (n bytes a slot either way) and is reused by later builds, whichever slot is the main one', () => {
    const v = volume(4), cache = {}, arr = inputs(v);
    segCutBuild(arr, { kids: true, p: 'c0', chans: [1, 2], groups: [[1, 2], [0, 2]], ps: ['c0', 'c1'] }, dims, cache);
    expect(Object.keys(cache).sort()).toEqual(['c0', 'c1']); expect(arr.c0).toBe(undefined); expect(arr.c1).toBe(undefined); expect(arr.c2).toBeTruthy();
    const kept = cache.c1.pd, r = segCutBuild(arr, { kids: true, p: 'c1', chans: [0, 2] }, dims, cache); // slot 1 is the main slot now, one field
    expect(cache.c1.pd).toBe(kept); // reused, not made again
    expect(r.out).toEqual(segCutFieldBytes(v.cls[1], v.kids, [v.dist[0], v.dist[2]], dims, null));
    for (let i = 0; i < n; i++) expect(r.skip[i]).toBe(v.kids[i] ? 255 : r.out[i]);
  });
  it('three channels with a child index: the output is written in the work buffer of the P passes; the bytes are those of the reference', () => {
    for (const seed of [6, 9]) {
      const v = volume(seed), groups = [[1, 2], [0, 2], [0, 1]], r = segCutBuild(inputs(v), { kids: true, p: 'c0', chans: [1, 2], groups, ps: ['c0', 'c1', 'c2'] }, dims, {});
      const ref = segCutMultiBytes(groups.map(g => g.map(c => v.dist[c])), dims, [0, 1, 2].map(s => segCutPBytes(v.cls[s], v.kids, dims)));
      expect(r.out).toEqual(ref.out); expect(r.out.buffer.byteLength).toBe(n * 4);
      for (let i = 0; i < n; i++) { expect(r.out[i * 4 + 3]).toBe(0); expect(r.skip[i]).toBe(v.kids[i] ? 255 : ref.pri[i]); }
    }
  });
  it('segCutPBytes in a work buffer: the same bytes as with buffers of its own (the class bytes are its scratch then)', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const v = volume(seed);
      for (const s of [0, 1, 2]) { const soft = v.cls[s].slice(); expect(segCutPBytes(soft, v.kids, dims, new ArrayBuffer(4 * n))).toEqual(segCutPBytes(v.cls[s], v.kids, dims)); }
    }
  });
  it('the distance pass with Uint16 squared distances (and `a` = inside) gives the same bytes, far seeds included', () => {
    const r = rnd(11);
    for (const dd of [[300, 3, 2], [20, 280, 2], [9, 8, 270], [33, 31, 29]]) {
      const m = dd[0] * dd[1] * dd[2];
      for (const p of [0.0005, 0.02, 0.4]) {
        const inside = Uint8Array.from({ length: m }, () => (r() < p ? 1 : 0)), ref = euclideanDistanceBytes(inside, dd, null);
        const own = inside.slice(), got = euclideanDistanceBytes(own, dd, { D: new Uint16Array(m), a: own, b: new Uint8Array(m), dil: new Uint8Array(m) });
        expect(got).toEqual(ref);
      }
    }
  });
});

describe('the cut side\'s creep skip with a child index', () => {
  it('no cell with a corner in a child gets a bit; cells away from every child and every other slot still do', () => {
    let withBits = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const v = volume(seed), r = segCutBuild(inputs(v), { kids: true, p: 'c0', chans: [1, 2] }, dims, {});
      const data = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { data[i * 4] = v.cls[0][i]; data[i * 4 + 1] = v.cls[1][i]; data[i * 4 + 2] = v.cls[2][i]; data[i * 4 + 3] = 255; }
      const job = createSkipBuild({ data, dims, chan: [0, 1, 2, -1], mask: 0b110, distance: r.skip }); job.tick(1e9, () => 0);
      const [bx, by] = skipGrid(dims);
      for (let z = 0; z < D - 1; z++) for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
        const w = (((z >> 2) * by + (y >> 2)) * bx + (x >> 2)) * 2 + ((z & 3) >> 1), b = ((x & 3) | ((y & 3) << 2)) + (((z & 3) & 1) << 4), set = (job.bits[w] >>> b) & 1;
        let kid = false, otherIn = false, far2 = true;
        for (let c = 0; c < 8; c++) { const i = at(x + (c & 1), y + ((c >> 1) & 1), z + (c >> 2)); if (v.kids[i]) kid = true; if (v.cls[1][i] >= 128 || v.cls[2][i] >= 128) otherIn = true; if (r.skip[i] > 2) far2 = false; }
        if (kid || otherIn || !far2) expect(set, 'seed ' + seed + ' cell ' + [x, y, z]).toBe(0);
        else { expect(set).toBe(1); withBits++; }
      }
    }
    expect(withBits).toBeGreaterThan(0);
  });
});

describe('the field kept while another is built', () => {
  it('a channel is safe while its seeds cover every slot that can be hit now but its own, for the same data', () => {
    // built for main slot 0 with other slots 1 and 2 (all = 0b111), channels [0, 1]
    expect(segCutSafeChannels([0, 1], 0b111, 4, 4, 0b111)).toBe(0b11);
    expect(segCutSafeChannels([0, 1], 0b111, 4, 4, 0b011)).toBe(0b11); // a slot hidden: more seeds than needed, still safe
    expect(segCutSafeChannels([0, 1], 0b111, 4, 4, 0b1111)).toBe(0); // slot 3 shown: not a seed of any channel
    expect(segCutSafeChannels([0, 1], 0b011, 4, 4, 0b111)).toBe(0); // slot 2 shown, not a seed
    expect(segCutSafeChannels([0, 1], 0b111, 3, 4, 0b111)).toBe(0); // other data
    expect(segCutSafeChannels([0], 0b101, 4, 4, 0b111)).toBe(0); // slot 1 shown (the field of slot 0 lacks it)
    expect(segCutSafeChannels([0], 0b111, 4, 4, 0b110)).toBe(0b1); // the main slot itself hidden: its channel is still a lower bound (its other slots are seeds)
    expect(segCutSafeChannels(null, 0, 4, 4, 1)).toBe(0);
  });
  it('the phase: the field of this set, an older one that covers it, none (built / failed: drawn without a field)', () => {
    expect(segCutDrawPhase(true, true, false)).toBe(0); expect(segCutDrawPhase(true, false, true)).toBe(1);
    expect(segCutDrawPhase(false, false, false)).toBe(2); expect(segCutDrawPhase(false, true, true)).toBe(3);
  });
  it('the creep-skip bytes: 255 where the child index has an item, the field elsewhere', () => {
    expect(Array.from(segCutSkipBytes(Uint8Array.from([0, 1, 2, 3]), Uint8Array.from([0, 5, 0, 1])))).toEqual([0, 255, 2, 255]);
  });
});

// ---- the host (docs/vr-view.js is a WebXR file, not run in node): its source ----
describe('vr-view.js: one drawing path, no gap while a field is built, nothing made per frame, the try-out switch and the log', async () => {
  const { readFileSync } = await import('node:fs');
  const { lightingGLSL } = await import('../../docs/lighting.js');
  const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
  const a = src.indexOf('  segCutTick=()=>{'), tick = src.slice(a, src.indexOf('\n  };\n', a));
  it('a field that is missing or being built never turns the sections with a target into ordinary ones: they draw without it (segCutMask 0 / zero field / segCutHas 0)', () => {
    expect(tick).toContain('segCut.active=!why;');
    expect(tick).toContain("phase=segCutDrawPhase(bind,scS.texBase===base,st==='error');");
    expect(tick).not.toMatch(/why=ja\?'使えません（場の作成に失敗）'|why=ja\?\(scS\.upTex/);
    expect(tick).toContain('if(scS.tex)safeHas=segCutSafeChannels(scS.texLayout,scS.texAll,scS.texDgen,scS.dgen,cur);');
    expect(tick).toContain('u.segCutMask.value=slot>=0&&(bind||drawShared||drawMulti)?1<<slot:0;');
    expect(tick).toContain('u.segCutField.value=bind||(drawMulti&&safeHas&&scS.tex)?scS.tex:dummyEdit;');
    expect(tick).toContain('if((safeHas>>x)&1){has[x]=1;mp[j*4+x]=1}');
  });
  it('a change of the main slot keeps the builder (it goes with the request), the bound texture, its upload and its skip bits (a data change drops them)', () => {
    expect(tick).toContain('if(!scS.mgr){scS.gen++;let mg=null;mg=createSegCutField({cls:P.cls,dist:P.dist,chan:P.cls.chan,kidsRg:kids,dims:t.dims,port:scS.data.rb.segCutPort(m=>{if(scS.mgr===mg)mg.answer(m)})});scS.mgr=mg}');
    expect(tick).not.toContain('scS.src'); expect(tick).not.toContain('segCutMgrReset()');
    expect(tick).toContain("scS.base=scS.gen+'|'+other+'|'+slot"); // a new main slot asks for its field (channel 0 is the main slot's)
    const reset = src.split('\n').find(l => l.includes('const segCutMgrReset=()=>'));
    expect(reset).toBeTruthy(); expect(reset).not.toContain('tex'); expect(reset).not.toContain('skip');
    // the rebuild object is made before the data is recorded: the first frame records the one the builder uses (no second builder the frame after)
    expect(tick).toContain('if(!why){const rb=getRb(t),d=scS.data;if(!d||d.cls!==P.cls||d.dist!==P.dist||d.kids!==kids||d.dims!==t.dims||d.rb!==rb){segCutDispose();scS.dgen++;scS.data={cls:P.cls,dist:P.dist,kids,dims:t.dims,rb}}}');
    expect(tick).not.toContain('getRb(t).segCutPort');
  });
  it('an answer is taken for what its request recorded (data generation, key, shown set), not for the state when it arrives', () => {
    expect(tick).toContain('scS.mgr.request(other,fields,{dgen:scS.dgen,want:scS.want,base,t0:scS.t0},pmQ)');
    expect(tick).toContain('if(r&&(!segCutAcceptAnswer(r.tag.base,base)||r.tag.dgen!==scS.dgen)){');
    expect(tick).toContain('kk=r.tag.want,kb=r.tag.base,kl=r.layout,ka=(r.mask|(1<<r.layout[0]))&15,kd=r.tag.dgen,t0=r.tag.t0,');
    expect(tick).not.toContain('kd=scS.dgen');
  });
  it('a large grid with a child index falls back to the one field of the main slot, and the log says so; the time without a field is logged', () => {
    expect(tick).toContain('const multiFit=!t||segCutMultiFits(!!kids,t.dims[0]*t.dims[1]*t.dims[2]),fields=scS.fields;fields.length=0;if(segCut.limit>1&&!segCut.shared&&multiFit){for(let k=0;k<fieldSlots.length&&k<4;k++)fields.push(fieldSlots[k])}else if(slot>=0)fields.push(slot);');
    expect(tick).toContain("(multiCap?' multiCap=1':'')");
    expect(tick).toContain("(prepS>=0?' prep='+prepS+'s':'')");
    expect(tick).toContain("partLogEv('segCutField','none-preparing '+");
  });
  it('the shared-interval fall-back asks for the plain program\'s link where links run in the background', () => {
    expect(tick).toContain('e=scEnsure(vk,scPar,segCut.limit);if(e.failed||!e.compiled.has(vk))segCut.shared=true}');
    expect(src).toContain('scPar=parallelCompile(renderer);');
  });
  it('the creep skip of the cut side with a child index: built from the bytes with the children at 255, bound only with the main slot\'s field', () => {
    expect(tick).toContain('if(t.combo&&(!kids||r.skip))scS.skip=');
    expect(tick).toContain('if(bind&&skip?.texture&&skip.field===scS.tex&&');
    expect(tick).not.toContain('!kids&&skip');
  });
  it('per frame: no Set, no filter / every / findIndex, the request key and the text lines only when their inputs change', () => {
    for (const part of ['new Set(', '.filter(', '.every(', 'findIndex(', '.slice(']) expect(tick, part).not.toContain(part);
    const guard = tick.indexOf('if(scS.rqGen!==scS.gen||scS.rqOther!==other||scS.rqFp!==fp||scS.rqTex!==scS.texSeq||scS.rqWant!==scS.wantSeq||scS.rqPm!==pmQ){');
    expect(guard).toBeGreaterThan(0); expect(tick.indexOf('segCutFieldKey(')).toBeGreaterThan(guard);
    expect(tick).toContain("if(ss!==scS.statusSig||segCut.status===''){scS.statusSig=ss;segCut.status=scStatusText(");
    const sig = tick.indexOf('if(mA!==scS.mA||mB!==scS.mB||mH!==scS.mH||segCut.status!==scS.mStatus){');
    expect(sig).toBeGreaterThan(0); expect(tick.indexOf("const mode=segCut.active?('planes='")).toBeGreaterThan(sig); expect(tick.indexOf('scS.diag=')).toBeGreaterThan(sig);
  });
  it('?cutSpec=x scales the cut faces\' highlight (VRL_CUT_SPEC); without it the lighting text compiles to the same program', () => {
    expect(src).toContain("definesOfKey=k=>vrCutSpec!=null?{...volumeDefines(k.includes('R'),k.includes('C')),VRL_CUT_SPEC:vrCutSpec.toFixed(3)}:volumeDefines(");
    const g = lightingGLSL();
    expect(g).toContain('#ifdef VRL_CUT_SPEC\n sp*=VRL_CUT_SPEC;');
    expect(g.replace(/#ifdef VRL_CUT_SPEC\n[^\n]*\n#endif\n/, '')).not.toContain('VRL_CUT_SPEC');
  });
  it('the diagnostic log carries the drawing path once a second (sc=[...], next to vol= the GPU time)', () => {
    expect(src).toContain('compSkip:compSkips,sc:scDiag()});');
    expect(tick.startsWith('  segCutTick=()=>{')).toBe(true);
    expect(src).toContain("scS.diag=segCut.active?'on prog='+(e?e.key:'?')+' limit='+drawLimit+' shared='+(drawShared?1:0)+' multi='+(drawMulti?1:0)+' chans='+chanN+' field='");
  });
});
