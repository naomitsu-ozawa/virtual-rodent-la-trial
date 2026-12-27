import { describe, it, expect } from 'vitest';
import { cutMapBuild, createKidCells, createCutMap, cutMapWorkerSource, cutMapWorkerMain, STILL } from '../../docs/vr-cut-map.js';
import { createFarBuild, createFarOverlay, createFarAligned, farAligned } from '../../docs/vr-far-map.js';
import { BLOCK_CELLS, createBlockList, createDrawnJob, blockMap } from '../../docs/vr-tissue-mask.js';
import { readFileSync } from 'node:fs';

const rng = seed => () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const V = [22, 19, 21], HE = [0.9, 0.8, 1.1], C = 3, [W, H, D] = V, NX = 11, NY = 10, NZ = 11, at = (x, y, z) => x + W * (y + H * z);

// balls of tissue in three class channels, a child index on some of them
function body(rnd) {
  const cls = new Uint8Array(W * H * D * C), rg = new Uint8Array(W * H * D * 2);
  for (let b = 0; b < 7; b++) {
    const c = b % C, cx = rnd() * W, cy = rnd() * H, cz = rnd() * D, r = 0.6 + rnd() * 5, kid = rnd() < 0.35;
    for (let z = 0; z < D; z++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = r - Math.hypot(x + 0.5 - cx, y + 0.5 - cy, z + 0.5 - cz), i = at(x, y, z); if (q > -0.5) { cls[i * C + c] = Math.max(cls[i * C + c], Math.min(255, Math.round((q + 0.5) * 255))); if (kid && q > 0) rg[2 * i + 1] = 1 + b; } }
  }
  const own = new Uint8Array(NX * NY * NZ), ring = new Uint8Array(NX * NY * NZ);
  for (let k = 0, o = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++, o++)
    for (let z = Math.max(0, 2 * k - 1); z <= Math.min(D - 1, 2 * k + 2); z++) for (let y = Math.max(0, 2 * j - 1); y <= Math.min(H - 1, 2 * j + 2); y++) for (let x = Math.max(0, 2 * i - 1); x <= Math.min(W - 1, 2 * i + 2); x++)
      for (let c = 0; c < C; c++) if (cls[at(x, y, z) * C + c] > 127) { ring[o] |= 1 << c; if (x >> 1 === i && y >> 1 === j && z >> 1 === k) own[o] |= 1 << c; }
  const j = createKidCells({ rg, vox: V }); j.tick(Infinity);
  return { cls, rg, own, ring, kid: j.data };
}
const clampI = (v, n) => Math.min(n - 1, Math.max(0, v));
function sample(cls, c, p) { // p in voxels; the clamped trilinear read of the shader
  const f = p.map(v => v - 0.5), l = f.map(Math.floor), t = f.map((v, i) => v - l[i]); let s = 0;
  for (let k = 0; k < 8; k++) { const q = [k & 1, k >> 1 & 1, k >> 2], w = q.reduce((a, b, i) => a * (b ? t[i] : 1 - t[i]), 1); s += w * cls[at(clampI(l[0] + q[0], W), clampI(l[1] + q[1], H), clampI(l[2] + q[2], D)) * C + c]; }
  return s / 255;
}
const obj = p => [(p[0] / W - 0.5) * 2 * HE[0], (0.5 - p[1] / H) * 2 * HE[1], (p[2] / D - 0.5) * 2 * HE[2]];
const plane = rnd => { const z = 2 * rnd() - 1, f = 6.2831853 * rnd(), r = Math.sqrt(1 - z * z); return [r * Math.cos(f), r * Math.sin(f), z, (rnd() - 0.5) * 0.9]; };
const dot = (p, o) => p[0] * o[0] + p[1] * o[1] + p[2] * o[2] - p[3];

describe('cutMapBuild', () => {
  // a grid of odd size: the shader looks a cell up by the texture coordinate, not by the voxel (vr-far-map.js farAligned)
  const look = (map, p) => { const [i, j, k] = p.map((v, a) => Math.min([NX, NY, NZ][a] - 1, Math.floor(v / V[a] * [NX, NY, NZ][a]))); return map[i + NX * (j + NY * k)]; };
  it('as the shader reads it (grids of odd size): 0 at every hit, and no hit is nearer to a point than its value - 0.9 voxels', () => {
    let hits = 0, jumps = 0, ones = 0;
    for (let rep = 0; rep < 14; rep++) {
      const rnd = rng(100 + rep), b = body(rnd), kidsOn = rep % 2 === 1;
      const slots = [{ bit: 1, planes: [plane(rnd)], kids: kidsOn }, { bit: 2, planes: rep % 3 ? [plane(rnd), plane(rnd)] : [], kids: false }, ...(rep % 4 ? [{ bit: 4, planes: [], kids: false }] : [])];
      const map = cutMapBuild({ own: b.own, ring: b.ring, kid: b.kid, dims: [NX, NY, NZ], vox: V, he: HE, slots }), H0 = [];
      for (let k = 0; k < 9000; k++) {
        // points at random, half of them next to a plane
        let p = [rnd() * W, rnd() * H, rnd() * D]; const o = obj(p);
        if (k & 1) { const q = slots[0].planes[0], d = dot(q, o) - (rnd() - 0.3) * 0.02, e = o.map((v, i) => v - d * q[i]); p = [(e[0] / HE[0] / 2 + 0.5) * W, (0.5 - e[1] / HE[1] / 2) * H, (e[2] / HE[2] / 2 + 0.5) * D]; if (p.some((v, i) => v < 0 || v >= V[i])) continue; }
        const x = obj(p), id = b.rg[2 * at(...p.map(Math.floor)) + 1];
        if (slots.some(s => { const c = Math.log2(s.bit); return sample(b.cls, c, p) >= 0.5 && (s.planes.every(q => dot(q, x) >= 0) || (s.kids && id > 0)); })) H0.push(p);
      }
      hits += H0.length;
      const read = farAligned(map, [NX, NY, NZ], V); expect(read).not.toBe(map); for (let i = 0; i < map.length; i++) if (map[i] === 1) ones++;
      for (const p of H0) expect(look(read, p)).toBe(0);
      for (let k = 0; k < 1500; k++) {
        const q = [rnd() * W, rnd() * H, rnd() * D], v = look(read, q); if (v < 2) continue; jumps++;
        let m = 1e9; for (const p of H0) m = Math.min(m, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
        expect(m).toBeGreaterThanOrEqual(v - 0.9);
      }
    }
    expect(hits).toBeGreaterThan(5000); expect(jumps).toBeGreaterThan(2000); expect(ones).toBeGreaterThan(500);
  });
  it('tissue just behind a section still counts: the read between two voxels reaches half a voxel past it', () => {
    // one voxel of tissue, x 10 .. 11 (cell 5), a section at x = 11.3 that keeps x >= 11.3: the surface (half way to the empty voxel beside it) is at 11.5, on the kept side, and no other cell has tissue
    const n = 24, m = n ** 3, own = new Uint8Array(m), ring = new Uint8Array(m), id = (x, y, z) => x + n * (y + n * z); own[id(5, 6, 7)] = 1; for (let z = 6; z < 9; z++) for (let y = 5; y < 8; y++) for (let x = 4; x < 7; x++) ring[id(x, y, z)] = 1;
    const at = x => cutMapBuild({ own, ring, kid: null, dims: [n, n, n], vox: [48, 48, 48], he: [1, 1, 1], slots: [{ bit: 1, planes: [[1, 0, 0, (x / 48 - 0.5) * 2]], kids: false }] });
    for (const x of [11.3, 12.3]) { const r = at(x); expect(r[id(6, 6, 7)]).toBe(0); expect(r[id(10, 6, 7)]).toBe(8); expect(r[id(0, 6, 7)]).toBe(8); }
    expect(at(12.6).every(v => v === 255 || v === 0)).toBe(true); expect(at(12.6)[id(10, 6, 7)]).toBe(255);
  });
  it('the value is the gap between the cells (2 voxels a cell, rounded down), 255 without tissue', () => {
    const n = 24, m = n ** 3, own = new Uint8Array(m), ring = new Uint8Array(m), a = { own, ring, kid: null, dims: [n, n, n], vox: [48, 48, 48], he: [1, 1, 1] }, id = (x, y, z) => x + n * (y + n * z);
    expect(cutMapBuild({ ...a, slots: [{ bit: 1, planes: [], kids: false }] }).every(v => v === 255)).toBe(true);
    own[id(5, 6, 7)] = 1; for (let z = 6; z < 9; z++) for (let y = 5; y < 8; y++) for (let x = 4; x < 7; x++) ring[id(x, y, z)] = 1;
    const r = cutMapBuild({ ...a, slots: [{ bit: 1, planes: [], kids: false }] });
    for (const [x, y, z] of [[5, 6, 7], [6, 7, 8]]) expect(r[id(x, y, z)]).toBe(0);
    for (const [x, y, z] of [[8, 6, 7], [0, 0, 0], [23, 23, 23], [5, 20, 7], [12, 13, 7]]) { const g = [x - 5, y - 6, z - 7].map(v => Math.max(0, Math.abs(v) - 1)); expect(r[id(x, y, z)]).toBe(Math.floor(2 * Math.hypot(...g))); }
    // cut away: x < 0 in object space is cells 0 .. 11
    expect(cutMapBuild({ ...a, slots: [{ bit: 1, planes: [[1, 0, 0, 0]], kids: false }] }).every(v => v === 255)).toBe(true);
    expect(cutMapBuild({ ...a, slots: [{ bit: 1, planes: [[-1, 0, 0, 0]], kids: false }] })).toEqual(r);
    // a child voxel there stays for a slot of kids only
    const kid = new Uint8Array(m); kid[id(5, 6, 7)] = 1;
    expect(cutMapBuild({ ...a, kid, slots: [{ bit: 1, planes: [[1, 0, 0, 0]], kids: true }] })[id(5, 6, 7)]).toBe(0);
    expect(cutMapBuild({ ...a, kid, slots: [{ bit: 1, planes: [[1, 0, 0, 0]], kids: false }] })[id(5, 6, 7)]).toBe(255);
  });
});

describe('createKidCells', () => {
  it('the cells with a child voxel; a child that is cut out of the body does not count', () => {
    const b = body(rng(21)), ids = [...new Set(b.rg.filter((v, i) => i & 1 && v))]; expect(ids.length).toBeGreaterThan(1);
    for (const gone of [[], [ids[0]], ids]) {
      const j = createKidCells({ rg: b.rg, vox: V, gone }), want = new Uint8Array(NX * NY * NZ); let n = 0; while (!j.tick(0)) n++; expect(n).toBe(D - 1); expect(j.done).toBe(true);
      for (let z = 0; z < D; z++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const g = b.rg[2 * at(x, y, z) + 1]; if (g && !gone.includes(g)) want[(x >> 1) + NX * ((y >> 1) + NY * (z >> 1))] = 1; }
      expect(j.data).toEqual(want);
    }
    const one = Uint8Array.from({ length: W * H * D }, (_, i) => b.rg[2 * i + 1]), j = createKidCells({ rg: one, vox: V }); j.tick(Infinity); expect(j.data).toEqual(b.kid); // one byte a voxel
  });
});

describe('createCutMap', () => {
  const m = 4 * 4 * 4, src = kid => ({ own: new Uint8Array(m), ring: new Uint8Array(m), kid: kid ? new Uint8Array(m) : null, dims: [4, 4, 4], vox: [8, 8, 8] }), ch = [0, 1, -1, -1], he = { x: 1, y: 1, z: 1 };
  const setup = () => { const sent = [], w = { postMessage: x => sent.push(x), terminate() { w.dead = true; } }, cm = createCutMap({ makeWorker: () => w }), builds = () => sent.filter(x => x.t === 'build'); return { sent, w, cm, builds, answer: (id, t = 'map', len = m) => w.onmessage({ data: { t, id, buf: new ArrayBuffer(len), ms: 1 } }) }; };
  const P = w => [{ x: 1, y: 0, z: 0, w }], run = (c, s, p, k, slot = [1], show = 3) => { let r; for (let i = 0; i < k; i++) r = c.cm.frame(s, he, p, slot, 1, ch, show, 0); return r; }, ASK = STILL + 3; // the first frame, STILL more, the second of the two arrays, the build
  it('asks once the sections stand still, gives the map while they do, and none from the frame they move', () => {
    const c = setup(), s = src(); expect(run(c, s, P(0), STILL)).toBe(null); expect(c.sent.length).toBe(0);
    for (const n of [1, 2, 3]) { expect(run(c, s, P(0), 1)).toBe(null); expect(c.sent.length).toBe(n); } // one array a frame
    expect(c.sent.map(x => x.name || x.t)).toEqual(['own', 'ring', 'build']); expect(c.sent[0].data).toBe(s.own); expect(c.sent[1].data).toBe(s.ring); expect(new Set(c.sent.map(x => x.n)).size).toBe(1);
    expect(c.sent[2]).toMatchObject({ he: [1, 1, 1], kid: false, slots: [{ bit: 1, planes: [[1, 0, 0, 0]], kids: false }, { bit: 2, planes: [], kids: false }] });
    expect(run(c, s, P(1e-12), 30)).toBe(null); expect(c.sent.length).toBe(3);
    c.answer(c.sent[2].id); const r = run(c, s, P(1e-12), 1); expect(r).toMatchObject({ dims: [4, 4, 4] }); expect(run(c, s, P(0), 5)).toBe(r);
    expect(run(c, s, P(0.01), 1)).toBe(null); run(c, s, P(0.01), STILL); expect(c.sent.map(x => x.t)).toEqual(['src', 'src', 'build', 'build']); // the cells are sent once
  });
  it('drops an answer for sections that have moved, also when they are back where they were, and asks again', () => {
    const c = setup(), s = src(); run(c, s, P(0), ASK); run(c, s, P(0.1), 3); c.answer(c.builds()[0].id); expect(run(c, s, P(0.1), 1)).toBe(null);
    run(c, s, P(0.1), STILL); expect(c.builds().length).toBe(2); expect(c.builds()[1].slots[0].planes[0][3]).toBe(0.1); c.answer(c.builds()[1].id); expect(run(c, s, P(0.1), 1)).not.toBe(null);
    run(c, s, P(0.2), ASK); run(c, s, P(0.3), 1); run(c, s, P(0.2), 1); c.answer(c.builds()[2].id); expect(run(c, s, P(0.2), 1)).toBe(null);
  });
  it('another shown set, another body or a section of another slot: no map until its own is made', () => {
    const c = setup(), s = src(), ok = (...a) => { run(c, s, P(0), ASK, ...a); c.answer(c.sent.at(-1).id); return run(c, s, P(0), 1, ...a); }; expect(ok()).not.toBe(null);
    expect(run(c, s, P(0), 1, [1], 1)).toBe(null); expect(ok()).not.toBe(null);
    expect(run(c, s, P(0), 1, [2])).toBe(null); expect(ok()).not.toBe(null);
    expect(run(c, src(), P(0), 1)).toBe(null); expect(run(c, null, P(0), 1)).toBe(null);
  });
  it('another body while the cells are being sent or a map is made: all of the new cells are sent, the answer for the old ones is dropped', () => {
    const c = setup(), a = src(true), b = src(true); run(c, a, P(0), STILL + 2); expect(c.sent.length).toBe(2); run(c, b, P(0), STILL + 5);
    expect(c.sent.slice(2).map(x => x.name || x.t)).toEqual(['own', 'ring', 'kid', 'build']); expect(c.sent.slice(2, 5).map(x => x.data)).toEqual([b.own, b.ring, b.kid]); expect(c.sent[2].data).toBe(b.own); expect(c.sent[5]).toMatchObject({ n: c.sent[2].n, kid: true }); expect(c.sent[0].n).not.toBe(c.sent[2].n);
    run(c, a, P(0), 1); c.answer(c.sent[5].id); expect(run(c, a, P(0), 1)).toBe(null); run(c, a, P(0), STILL + 4); expect(c.sent.slice(6).map(x => x.name || x.t)).toEqual(['own', 'ring', 'kid', 'build']);
    c.answer(c.sent[9].id, 'map', m - 1); expect(run(c, a, P(0), 1)).toBe(null); // not the size of this body
  });
  it('a section that cuts nothing (its target is not in this data: 16) does not count', () => {
    const c = setup(), s = src(), two = [P(0)[0], P(0)[0]]; for (let i = 0; i < ASK; i++) c.cm.frame(s, he, two, [1, 16], 2, ch, 3, 0);
    expect(c.builds().length).toBe(1); expect(c.builds()[0].slots.map(x => x.planes.length)).toEqual([1, 0]); c.answer(c.builds()[0].id); expect(c.cm.frame(s, he, two, [1, 16], 2, ch, 3, 0)).not.toBe(null);
  });
  it('no map while a section cuts a child, for more than four sections, after an error', () => {
    const c = setup(), s = src(); run(c, s, P(0), 40, [17]); for (let i = 0; i < 40; i++) expect(c.cm.frame(s, he, [P(0)[0], P(0)[0]], [1, 17], 2, ch, 3, 0)).toBe(null); expect(c.builds().length).toBe(0);
    const five = Array.from({ length: 5 }, () => P(0)[0]); for (let i = 0; i < 40; i++) expect(c.cm.frame(s, he, five, [1, 1, 1, 1, 1], 5, ch, 3, 0)).toBe(null); expect(c.builds().length).toBe(0);
    run(c, s, P(0), ASK); c.answer(c.builds()[0].id, 'error'); expect(c.w.dead).toBe(true); expect(c.cm.broken).toBe(true); expect(run(c, s, P(0), 40)).toBe(null); expect(c.builds().length).toBe(1);
    const d = setup(); run(d, s, P(0), ASK); d.answer(d.builds()[0].id); expect(run(d, s, P(0), 1)).not.toBe(null); d.w.onerror({ preventDefault() {} }); expect(d.w.dead).toBe(true); expect(run(d, s, P(0), 40)).toBe(null);
  });
  it('the end of the session: the worker is stopped and no map is given any more', () => {
    const c = setup(), s = src(); run(c, s, P(0), ASK); c.answer(c.builds()[0].id); c.cm.dispose(); expect(c.w.dead).toBe(true); expect(run(c, s, P(0), 40)).toBe(null); expect(c.builds().length).toBe(1);
  });
  it('the worker source runs on its own and gives the same map; without all the cells of the body that is asked for: an error', () => {
    const out = [], self = { postMessage: x => out.push(x) }; new Function('self', cutMapWorkerSource().replace(/__vite_ssr_import_\d+__\.(\w+)/g, '$1'))(self); const say = data => self.onmessage({ data });
    const rnd = rng(3), b = body(rnd), g = { dims: [NX, NY, NZ], vox: V }, q = { own: b.own, ring: b.ring, kid: b.kid }, slots = [{ bit: 1, planes: [plane(rnd)], kids: true }], he3 = HE, build = (id, n) => say({ t: 'build', id, n, he: he3, slots, kid: true });
    say({ t: 'src', n: 1, name: 'own', data: q.own, ...g }); say({ t: 'src', n: 1, name: 'ring', data: q.ring, ...g }); build(6, 1); expect(out[0]).toMatchObject({ t: 'error', id: 6 });
    say({ t: 'src', n: 1, name: 'kid', data: q.kid, ...g }); build(7, 1); expect(out[1]).toMatchObject({ t: 'map', id: 7 }); expect(new Uint8Array(out[1].buf)).toEqual(farAligned(cutMapBuild({ ...q, ...g, he: HE, slots }), g.dims, V)); // as the shader looks it up
    build(8, 2); expect(out[2]).toMatchObject({ t: 'error', id: 8 }); say({ t: 'src', n: 2, name: 'own', data: q.own, ...g }); build(9, 2); expect(out[3]).toMatchObject({ t: 'error', id: 9 }); expect(cutMapWorkerMain.name).toBe('cutMapWorkerMain');
  });
});

describe('vr-view.js', () => {
  const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
  // the real source of farTick, cutMapTick and farFree (closures inside the VR session), run against mocks of what they read
  const from = src.indexOf('  let farOwn=null;\n'), to = src.indexOf('\n  };\n', src.indexOf('  const farTick=step=>{', from)) + 5, code = src.slice(from, to);
  const tex = f => { let v = 0; return { image: { data: f.data, width: f.dims[0], height: f.dims[1], depth: f.dims[2] }, get version() { return v; }, set needsUpdate(x) { v++; }, dispose() { this.gone = true; } }; };
  const rig = (seed = 5) => {
    const b = body(rng(seed)), n = W * H * D, rgba = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { for (let c = 0; c < C; c++) rgba[4 * i + c] = b.cls[C * i + c]; rgba[4 * i + 3] = [0, 1, 2].some(c => b.cls[C * i + c] > 100) ? 0 : 3; }
    const combo = tex({ data: rgba, dims: V }), none = tex({ data: new Uint8Array(1), dims: [1, 1, 1] }), workers = [], log = [], u = { farBody: { value: none }, cutMapOn: { value: 0 }, clsTex: { value: combo }, distInCls: { value: 1 }, useCls: { value: 1 }, halfExt: { value: { x: HE[0], y: HE[1], z: HE[2] } }, cutPlanes: { value: [{ x: 0.6, y: 0, z: 0.8, w: 0.05 }] }, planeCount: { value: 1 } };
    const worker = () => { const box = [], self = { postMessage: m => box.push(m) }, w = { postMessage: m => self.onmessage({ data: m }), terminate() { w.dead = true; }, deliver() { while (box.length) w.onmessage({ data: box.shift() }); } }; cutMapWorkerMain(self); workers.push(w); return w; };
    const E = { material: { uniforms: u }, unifs: null, comboT: { combo, dims: V, comboMask: 7, rb: null, cls4: null }, partBakeTex: () => E.bake, bake: null, P: { cls: { chan: [0, 1, 2, -1] }, child: { rg: b.rg, dims: V.slice() } }, four: false, segCut: { active: true }, scGoneList: () => E.gone, gone: [], vrHalfExt: HE, maskBody: null, cutMapTick: null, farFree: null, farDummy: () => none, makeFarTexture: tex, createFarBuild, createFarOverlay, createFarAligned, createKidCells, createCutMap: () => createCutMap({ makeWorker: worker }), BLOCK_CELLS, createBlockList, createDrawnJob, blockMap, partLogEv: (...a) => log.push(a) };
    const farTick = new Function('E', 'with(E){' + code + ';return farTick}')(E), frame = (kids = 1) => { farTick(true); return E.cutMapTick(u, [1], 7, kids); }, till = (k = 400) => { for (let i = 0; i < k; i++) { if (frame()) return true; workers.forEach(w => w.dead || w.deliver()); } return false; };
    const want = (cells = b, kid = b.kid) => farAligned(cutMapBuild({ own: cells.own, ring: cells.ring, kid, dims: [NX, NY, NZ], vox: V, he: HE, slots: [0, 1, 2].map(s => ({ bit: 1 << s, planes: s ? [] : [Object.values(u.cutPlanes.value[0])], kids: s === 0 })) }), [NX, NY, NZ], V);
    return { b, u, E, workers, none, log, farTick, frame, till, want };
  };
  it('while the sections stand still the body is drawn with the map of what they leave; from the frame one moves with its own again', () => {
    const r = rig(), { u } = r; expect(from).toBeGreaterThan(0); expect(r.till()).toBe(true); expect(u.cutMapOn.value).toBe(1); const cut = u.farBody.value; expect(cut.image.data).toEqual(r.want());
    r.farTick(true); expect(u.cutMapOn.value).toBe(0); const own = u.farBody.value; expect(own).not.toBe(cut); const f = createFarBuild({ data: r.E.comboT.combo.image.data, dims: V }); f.tick(Infinity); expect(own.image.data).toEqual(farAligned(f.data, f.dims, V));
    u.cutPlanes.value[0].w = -0.2; expect(r.frame()).toBe(false); expect(u.cutMapOn.value).toBe(0); expect(u.farBody.value).toBe(own);
    const v = cut.version; expect(r.till()).toBe(true); expect(u.farBody.value).toBe(cut); expect(cut.version).toBe(v + 1); expect(cut.image.data).toEqual(r.want()); expect(r.frame()).toBe(true); expect(cut.version).toBe(v + 1); // sent to the GPU again, once
  });
  it('other children or another shown set: only a map made for them', () => {
    const r = rig(); expect(r.till()).toBe(true); const none = new Uint8Array(r.b.rg.length); r.E.P.child = { rg: none, dims: V.slice() }; expect(r.frame()).toBe(false); expect(r.till()).toBe(true); expect(r.u.farBody.value.image.data).toEqual(r.want(r.b, new Uint8Array(NX * NY * NZ)));
    r.E.comboT.comboMask = 3; expect(r.frame()).toBe(false); expect(r.u.cutMapOn.value).toBe(0); expect(r.till()).toBe(true);
    r.E.P.child = { rg: none.slice(), dims: [1, 1, 1] }; expect(r.till(60)).toBe(false); // a child index on another grid
  });
  it('a part that is cut out: the map of the body without it, its children not counted; what else the bake holds stays', () => {
    const r = rig(), { E, u, b } = r; expect(r.till()).toBe(true); const n = W * H * D, id = b.rg.find((v, i) => i & 1 && v), rgba = E.comboT.combo.image.data.slice(); for (let i = 0; i < n; i++) if (b.rg[2 * i + 1] === id) rgba.fill(0, 4 * i, 4 * i + 3);
    const bk = { src: E.comboT.combo, mask: 7, cut: 5, box: { lo: [0, 0, 0], size: V }, keep: { rgba, c4: null } }; E.bake = { b: bk, tex: tex({ data: rgba, dims: V }) }; E.gone = [id]; u.clsTex.value = E.bake.tex;
    expect(r.frame()).toBe(false); expect(r.till()).toBe(true); const f = createFarBuild({ data: rgba, dims: V }); f.tick(Infinity); const kid = createKidCells({ rg: b.rg, vox: V, gone: [id] }); kid.tick(Infinity); expect(kid.data).not.toEqual(b.kid);
    expect(u.farBody.value.image.data).toEqual(r.want({ own: f.own, ring: f.flags }, kid.data)); expect(bk.cut).toBe(5);
    E.bake = null; E.gone = []; u.clsTex.value = E.comboT.combo; expect(r.frame()).toBe(false); expect(r.till()).toBe(true); expect(u.farBody.value.image.data).toEqual(r.want()); // put back
  });
  it('a part that is cut out: until the new map is there the body reads its own without the part, as the shader looks it up; the cells of the new map are those after the cut', () => {
    const r = rig(), { E, u, b } = r, n = W * H * D; expect(r.till()).toBe(true); const rgba = E.comboT.combo.image.data.slice(); for (let i = 0; i < n; i++) if (i % W < 12) rgba.fill(0, 4 * i, 4 * i + 3); // half of the body, also tissue outside every child
    const bk = { src: E.comboT.combo, mask: 7, box: { lo: [0, 0, 0], size: V }, keep: { rgba, c4: null } }; E.bake = { b: bk, tex: tex({ data: rgba, dims: V }) }; u.clsTex.value = E.bake.tex;
    for (let i = 0; i < 400 && u.farBody.value === r.none || i < 2; i++) r.farTick(true); const f = createFarBuild({ data: rgba, dims: V }); f.tick(Infinity); expect(u.cutMapOn.value).toBe(0); const own = farAligned(f.data, f.dims, V); expect(own).not.toEqual(f.data); expect(u.farBody.value.image.data).toEqual(own);
    expect(r.till()).toBe(true); const now = r.want({ own: f.own, ring: f.flags }), all = createFarBuild({ data: E.comboT.combo.image.data, dims: V }); all.tick(Infinity); expect(r.want({ own: all.own, ring: f.flags })).not.toEqual(now); expect(u.farBody.value.image.data).toEqual(now);
  });
  it('while the bytes of the body are made again no map is used; it is made again for the new ones', () => {
    const r = rig(); expect(r.till()).toBe(true); r.E.comboT.rb = { busy: true }; for (let i = 0; i < 3; i++) { expect(r.frame()).toBe(false); expect(r.u.cutMapOn.value).toBe(0); expect(r.u.farBody.value).toBe(r.none); }
    r.E.comboT.rb = null; expect(r.frame()).toBe(false); expect(r.till()).toBe(true); expect(r.u.farBody.value.image.data).toEqual(r.want());
  });
  it('frames in which it is not asked for (hidden parts, vr-view.js hideVMode): what changed meanwhile is seen, no old map comes back', () => {
    const r = rig(), { u } = r; expect(r.till()).toBe(true); const old = u.farBody.value.image.data;
    for (let i = 0; i < 20; i++) { r.farTick(true); expect(u.cutMapOn.value).toBe(0); expect(u.farBody.value.image.data).not.toBe(old); } u.cutPlanes.value[0].w = -0.2;
    expect(r.frame()).toBe(false); expect(u.cutMapOn.value).toBe(0); expect(r.till()).toBe(true); expect(u.farBody.value.image.data).toEqual(r.want()); expect(u.farBody.value.image.data).not.toEqual(old);
  });
  it('the blocks of the mask are 4 voxels a side, also in a grid of odd size', () => {
    const r = rig(); r.till(); const { a, b } = r.E.maskBody.map; for (let i = 0; i < 3; i++) { const s = i === 1 ? -2 : 2; expect(a[i]).toBeCloseTo(s * HE[i] * 4 / V[i], 12); expect(b[i]).toBeCloseTo(-s * HE[i] / 2, 12); }
  });
  it('another data set or the end of the session: the worker is stopped, nothing of the old maps is read', () => {
    const r = rig(); r.till(); r.E.unifs = r.u; r.E.material = null; const t = r.u.farBody.value; r.E.farFree(); expect(r.workers.map(w => !!w.dead)).toEqual([true]); expect(t.gone).toBe(true); expect(r.u.farBody.value).toBe(r.none); expect(r.u.cutMapOn.value).toBe(0); r.E.farFree();
    const end = src.slice(src.indexOf(' const cleanup=()=>{')); expect(end.slice(0, end.indexOf('background.traverse'))).toMatch(/\n  segCutDispose\(\);[^\n]*\n  farFree\(\);/);
    r.E.material = { uniforms: r.u }; expect(r.till()).toBe(true); expect(r.workers.length).toBe(2);
  });
  it('the shader: with that map no field of the cut side is read and no jump is taken by a byte of clsTex; not while it jumps through what is hidden', () => {
    expect(src).toContain('jB=1.8*jkA+1e9*cutMapOn,'); expect(src).toContain('bool sideF=segCutMask!=0&&cutMapOn<0.5,cutRun=sideF&&(t<cutS||t>cutE);'); expect(src).toContain('   if(sideF){if(cutS>t)'); expect(src).toContain('fH*=1.0-cutMapOn;bool fAll=cutMapOn<0.5&&');
    expect(src).toContain('if(!(drawMulti&&drawLimit===4)&&!drawShared&&!u.hideVMode.value)cutMapTick(u,sp,vis,kidsM);');
  });
});
