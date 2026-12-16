import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { combinedAlphaRange, euclideanDistanceBytes } from '../../docs/distance-field.js';
import {
  restAlphaBytes, restEdt, restNeedCols, restPlaneOf, restPlaneShift, restOrigAlphaInto, createRestAlpha,
  REST_RESERVE, REST_HOLD_SLACK, REST_GATE_FRAMES, REST_MS, REST_FRAMES, REST_BUILD_FRAMES, REST_MAX_BUDGET,
} from '../../docs/vr-segcut-field.js';
import { createComboRebuild, comboWorkerMain, comboWorkerSource } from '../../docs/vr-combo-rebuild.js';
import { packEntry, sliceOf, CHUNK } from '../../docs/vr-prep-cache.js';
import { makeScene, randomPlane, mkRnd, TARGETSETS, bakeAlphaOnly, alphaOf, todayField, makeRays, march, sliceSig } from '../helpers/rest-alpha-mirror.js';
import { SCENARIOS, runScenario, diffTotal, BREAK, prodInput, LIMIT } from '../helpers/rest-alpha-property.js';

// The rest alpha: a section that has been still for a moment gets a longer jump distance (clsTex.a only) in the cut-away region. The property tests run the PRODUCTION bake (restAlphaBytes) against the march mirror of
// the shader (tests/helpers/rest-alpha-mirror.js): for every ray the decisions on today's bytes and on the bytes of each upload state of a GPU mirror (what the shader reads) are compared; the shared CPU array is never written. REST_FULL=1 runs the full size (127x86x200, 60,000 rays a
// scenario, a long run: do it once, not in the default run); REST_RAYS / REST_DIMS set other sizes.
const FULL = process.env.REST_FULL === '1';
const DIMS = process.env.REST_DIMS ? process.env.REST_DIMS.split(',').map(Number) : FULL ? [127, 86, 200] : [96, 64, 110];
const RAYS = +(process.env.REST_RAYS || (FULL ? 60000 : 500));
const ONLY = process.env.REST_ONLY ? process.env.REST_ONLY.split(',').map(Number) : SCENARIOS.map((_, i) => i);
const report = [];

describe('the bake against the march mirror (production restAlphaBytes)', () => {
  SCENARIOS.forEach((sp, i) => {
    if (!ONLY.includes(i)) return;
    it(sp.name + ': 0 differing decisions in the full bake, random partial uploads and plane moves inside the reserve', () => {
      const o = runScenario(sp, { dims: DIMS, rays: RAYS });
      report.push(o);
      expect(o.lowered).toBe(0); // the new alpha is the maximum of the old one: never below it
      expect([o.gpuVsBake, o.rgbChanged, o.cpuChanged]).toEqual([0, 0, 0]); // the GPU mirror after the slab uploads of the reported z range is the bake, its class bytes are the original ones, and the shared array was not written
      for (const [nm, s] of Object.entries(o.states)) expect([nm, s.dec, s.ref, s.slice, s.tint]).toEqual([nm, 0, 0, 0, 0]);
      expect(Object.keys(o.states).sort()).toEqual(['boxes', 'full', 'move', 'moveMix', 'zslab']);
      if (process.env.REST_OUT) fs.appendFileSync(process.env.REST_OUT, JSON.stringify(o) + '\n');
    }, 3600000);
  });
  it('prints the scenario table', () => {
    if (!process.env.REST_PRINT) return;
    for (const o of report) console.log(o.name, o.rays + ' rays', 'bake ' + o.bakeMs + ' ms', 'raised ' + o.raised, Object.entries(o.states).map(([k, s]) => k + ' diff ' + (s.dec + s.ref + s.slice + s.tint) + ' ratio ' + s.meanRatio + '/' + s.medianRatio + ' worse ' + s.worse).join(' | '));
  });
});

describe('the rules that must not be broken show up as differences', () => {
  const small = { dims: DIMS, rays: FULL ? 20000 : 4000, seed: 7 };
  const sp = n => SCENARIOS.find(s => s.name === n);
  it('no reserve (margin 0) and a plane moved up to the limit: differing decisions', () => {
    let d = 0;
    for (const nm of ['C cslots 2', 'A slots 4', 'C cpc 4']) d += diffTotal(runScenario(sp(nm), { ...small, ...BREAK.noReserve(), dims: [127, 86, 200], rays: 3000 }));
    expect(d).toBeGreaterThan(0);
  }, 600000);
  it('the exact distance without the maximum against the old alpha: differing decisions and alpha below the old one', () => {
    let d = 0, low = 0;
    for (const nm of ['A pc 4', 'A slots 4']) { const o = runScenario(sp(nm), { ...small, ...BREAK.noMax() }); d += diffTotal(o); low += o.lowered; }
    expect(low).toBeGreaterThan(0);
    expect(d).toBeGreaterThan(0);
  }, 600000);
  it('without the kept child / sibling interface seeds: differing decisions', () => {
    let d = 0;
    for (const nm of ['A pc 4', 'C cpc 4']) d += diffTotal(runScenario(sp(nm), { ...small, dims: [127, 86, 200], rays: 4000, ...BREAK.noKidSeeds() }));
    expect(d).toBeGreaterThan(0);
  }, 600000);
  it('the production bake is also right where the cut-side field of target 1 is not there (targets 2..4, child targets)', () => {
    let d = 0;
    for (const nm of ['A pc 4', 'C cpc 4', 'A kids 4']) d += diffTotal(runScenario(sp(nm), { ...small, fieldOff: true, states: false }));
    expect(d).toBe(0);
  }, 600000);
});

describe('the production bake equals the reference of the study (alpha = max(old alpha, exact distance to the kept seeds))', () => {
  for (const nm of ['A slots 4', 'A pc 4', 'A kids 4', 'B slots 3', 'C cslots 4', 'C cpc 4']) it(nm, () => {
    const s = SCENARIOS.find(x => x.name === nm), dims = [60, 44, 70], rnd = mkRnd(5), sc = makeScene(s.scene, dims), T = TARGETSETS[s.tset].slice(0, s.nT), planes = T.map(() => randomPlane(rnd, dims));
    const prod = restAlphaBytes(prodInput(sc, T, planes)), ref = bakeAlphaOnly(sc, T, planes, { stepMax: 3, margin: REST_RESERVE, kidSeeds: true, shown: 15 }), a = ref.alpha;
    for (let i = 0; i < sc.n; i++) if (sc.alpha[i] > a[i]) a[i] = sc.alpha[i];
    let diff = 0; for (let i = 0; i < sc.n; i++) if (a[i] !== prod.alpha[i]) diff++;
    expect(diff).toBe(0);
    for (let i = 0; i < sc.n; i++) if (prod.alpha[i] < sc.alpha[i]) throw new Error('below the old alpha at ' + i);
    let first = sc.n, last = -1; for (let i = 0; i < sc.n; i++) if (prod.alpha[i] !== sc.alpha[i]) { if (i < first) first = i; last = i; }
    if (last >= 0) { const plane = dims[0] * dims[1]; expect(Math.floor(first / plane)).toBeGreaterThanOrEqual(prod.zLo); expect(Math.floor(last / plane) + 1).toBeLessThanOrEqual(prod.zHi); }
  });
  it('the worker source carries the bake and the distance transform it calls', () => {
    const src = comboWorkerSource();
    expect(src).toContain('function restAlphaBytes');
    expect(src).toContain('function restEdt');
    expect(src).toContain('function morph3');
    expect(src).toContain('function combinedAlphaRange');
  });
});

describe('plane helpers', () => {
  it('restEdt is the exact distance to the nearest seed, floored and capped at 255 (brute force)', () => {
    const dims = [20, 17, 13], n = 20 * 17 * 13, rnd = mkRnd(3), seeds = new Uint8Array(n), list = [];
    for (let i = 0; i < n; i++) if (rnd() < 0.01) { seeds[i] = 1; list.push([i % 20, Math.floor(i / 20) % 17, Math.floor(i / 340)]); }
    const a = restEdt(seeds, dims);
    for (let i = 0; i < n; i++) {
      const x = i % 20, y = Math.floor(i / 20) % 17, z = Math.floor(i / 340);
      let best = Infinity; for (const [sx, sy, sz] of list) best = Math.min(best, (x - sx) ** 2 + (y - sy) ** 2 + (z - sz) ** 2);
      expect(a[i]).toBe(Math.min(255, Math.floor(Math.sqrt(best) + 1e-9)));
    }
    expect(restEdt(new Uint8Array(n), dims).every(v => v === 255)).toBe(true);
  });
  it('restPlaneOf keeps the side of every point (the shader texCoord: x, 0.5 - y, z) and the distance in voxels', () => {
    const dims = [127, 86, 200], he = [0.6, 0.45, 1.1], rnd = mkRnd(9), out = { n: [0, 0, 0], w: 0 };
    for (let k = 0; k < 50; k++) {
      let nv = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]; const l = Math.hypot(...nv); nv = nv.map(v => v / l);
      const pl = { x: nv[0], y: nv[1], z: nv[2], w: (rnd() - 0.5) * 0.8 };
      restPlaneOf(pl, he, dims, out);
      expect(Math.hypot(...out.n)).toBeCloseTo(1, 9);
      for (let j = 0; j < 40; j++) {
        const p = [(rnd() - 0.5) * 2 * he[0], (rnd() - 0.5) * 2 * he[1], (rnd() - 0.5) * 2 * he[2]];
        const obj = pl.x * p[0] + pl.y * p[1] + pl.z * p[2] - pl.w;
        const ix = (p[0] / (2 * he[0]) + 0.5) * dims[0], iy = (0.5 - p[1] / (2 * he[1])) * dims[1], iz = (p[2] / (2 * he[2]) + 0.5) * dims[2];
        const idx = out.n[0] * ix + out.n[1] * iy + out.n[2] * iz - out.w;
        expect(Math.sign(idx)).toBe(Math.sign(obj));
      }
    }
  });
  it('restPlaneShift is the largest change of the signed distance over the box (a translation by s gives s)', () => {
    const dims = [30, 20, 10], a = { n: [0.6, 0, 0.8], w: 5 }, b = { n: [0.6, 0, 0.8], w: 12.5 };
    expect(restPlaneShift(a, b, dims)).toBeCloseTo(7.5, 9);
    const c = { n: [0, 0, 1], w: 5 };
    let max = 0; for (let i = 0; i < 8; i++) { const x = i & 1 ? 30 : 0, y = i & 2 ? 20 : 0, z = i & 4 ? 10 : 0; max = Math.max(max, Math.abs((a.n[0] * x + a.n[2] * z - a.w) - (c.n[2] * z - c.w))); }
    expect(restPlaneShift(a, c, dims)).toBeCloseTo(max, 9);
  });
  it('restOrigAlphaInto writes the original alpha (combinedAlphaRange) into the RGBA bytes and nothing else', () => {
    const dims = [11, 9, 7], n = 693, rnd = mkRnd(4), dist = { data: Uint8Array.from({ length: n * 4 }, () => rnd() * 255), C: 4 }, chan = [0, 1, -1, 3];
    for (const mask of [15, 1, 9, 10, 0]) {
      const rgba = Uint8Array.from({ length: n * 4 }, () => 77), ref = new Uint8Array(n);
      combinedAlphaRange(dist, chan, mask, ref, 0, n);
      restOrigAlphaInto(dist, chan, mask, rgba, 100, 500);
      for (let i = 0; i < n; i++) {
        expect(rgba[i * 4]).toBe(77); expect(rgba[i * 4 + 1]).toBe(77); expect(rgba[i * 4 + 2]).toBe(77);
        expect(rgba[i * 4 + 3]).toBe(i >= 100 && i < 500 ? ref[i] : 77);
      }
    }
  });
  it('restNeedCols asks for the slot of each target and the shown slots behind it, and for the child index only with children', () => {
    const chan = [0, 1, 2, 3];
    expect(restNeedCols([{ slot: 1, child: 0 }], 15, chan, [0, 0, 0, 0])).toEqual({ cols: [false, true, true, true], kids: false });
    expect(restNeedCols([{ slot: 2, child: 3 }], 15, chan, [0, 0, 0, 0])).toEqual({ cols: [false, false, true, true], kids: true });
    expect(restNeedCols([{ slot: 0, child: 0 }], 1, chan, [1, 0, 0, 0])).toEqual({ cols: [true, false, false, false], kids: true });
    expect(restNeedCols([{ slot: 3, child: 0 }], 7, chan, [0, 0, 0, 0]).cols).toEqual([false, false, false, false]);
  });
});

// ---------------------------------------------------------------- the host state machine, with the production worker code on a fake worker
const fakeWorker = (log = []) => () => {
  const w = { onmessage: null, onerror: null, terminated: false, postMessage(m) { log.push(m.t); const c = structuredClone(m); setTimeout(() => { if (!w.terminated) scope.onmessage({ data: c }); }, 0); }, terminate() { w.terminated = true; } };
  const scope = { postMessage(m) { const c = structuredClone(m); setTimeout(() => { if (!w.terminated) w.onmessage?.({ data: c }); }, 0); } };
  comboWorkerMain(scope);
  return w;
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const HALF = d => [d[0] / 2, d[1] / 2, d[2] / 2];
// an index-space plane (unit normal, offset) as the plane of the volume's object space the host holds (halfExt = dims / 2, so a voxel is one unit and y is flipped)
const objOf = (p, d) => ({ x: p.n[0], y: -p.n[1], z: p.n[2], w: p.w - (p.n[0] * d[0] + p.n[1] * d[1] + p.n[2] * d[2]) / 2 });

function fixture({ dims = [96, 64, 110], scene = 'A', tset = 'slots', nT = 2, budget = 4 << 20, kids = true, seed = 5, rawPort = false } = {}) {
  const sc = makeScene(scene, dims), n = sc.n, rnd = mkRnd(seed), T = TARGETSETS[tset].slice(0, nT), idx = T.map(() => randomPlane(rnd, dims));
  const dist = { data: new Uint8Array(n * 4), C: 4 }, cls = { data: new Uint8Array(n * 4), C: 4 }, rgba = new Uint8Array(n * 4);
  for (let s = 0; s < 4; s++) for (let i = 0; i < n; i++) { dist.data[i * 4 + s] = sc.dist[s][i]; cls.data[i * 4 + s] = sc.cls[s][i]; }
  for (let i = 0; i < n; i++) { rgba[i * 4] = sc.cls[0][i]; rgba[i * 4 + 1] = sc.cls[1][i]; rgba[i * 4 + 2] = sc.cls[2][i]; rgba[i * 4 + 3] = sc.alpha[i]; }
  cls.chan = [0, 1, 2, 3];
  const orig = rgba.slice(), gpu = rgba.slice(), chan = [0, 1, 2, 3], uploads = [], byteUploads = [], logs = [], posted = [], clock = { t: 1000 }, ver = { v: 1 }, plane = dims[0] * dims[1];
  // the GPU mirror: what the texture holds. upCpu = texSubImage3D of z slices from the shared array (the original bytes), upBytes = from a scratch buffer of W x H x (z1 - z0) RGBA (the rewritten bytes)
  const upCpu = (z0, z1) => { uploads.push([z0, z1]); gpu.set(rgba.subarray(z0 * plane * 4, z1 * plane * 4), z0 * plane * 4); };
  const upBytes = (z0, z1, bytes) => { expect(bytes.length).toBe((z1 - z0) * plane * 4); uploads.push([z0, z1]); byteUploads.push([z0, z1]); gpu.set(bytes, z0 * plane * 4); };
  const f = { sc, n, dims, T, idx, dist, cls, rgba, orig, gpu, chan, uploads, byteUploads, upCpu, upBytes, ver, logs, posted, clock, budget, plane };
  f.kidsSrc = kids ? { data: sc.G, stride: 1, off: 0 } : null;
  f.src = [{ id: 'cls' }, { id: 'dist' }, f.kidsSrc ? sc.G : null, { id: 'rb' }, { id: 'combo' }];
  let inst = null;
  const rb = createComboRebuild({ dist, chan, dims, data: rgba, mask: 15, upload: () => {}, makeWorker: fakeWorker(), now: () => performance.now() });
  f.rb = rb;
  const port0 = rb.restPort(m => inst.answer(m));
  const port = rawPort ? rawPort : { ready: port0.ready, get gen() { return port0.gen; }, distDone: port0.distDone, feedDist: ms => port0.feedDist(ms), post: (m, tr) => { posted.push(m.t); return port0.post(m, tr); } };
  f.port = port;
  inst = createRestAlpha({ dims, rgba, upload: upCpu, uploadBytes: upBytes, version: () => ver.v, chan, cls, kidsSrc: f.kidsSrc, toIndex: (p, out) => restPlaneOf(p, HALF(dims), dims, out), port, now: () => clock.t, log: (tag, text) => logs.push(tag + ' ' + text), stepMax: 3 });
  f.inst = inst;
  f.obj = idx.map(p => objOf(p, dims));
  f.ctx = (over = {}) => ({
    ok: true, why: '', sig: Int32Array.from([T.length, ...T.flatMap((t, k) => [k, 1 + (t.kind === 'slot' ? t.slot : t.parent)])]), nSig: 1 + 2 * T.length, nT: T.length,
    targets: T.map(t => ({ slot: t.kind === 'slot' ? t.slot : t.parent, child: t.kind === 'slot' ? 0 : t.child })), raw: (over.raw || f.obj).map(p => ({ ...p })),
    content: 15, kidsFlag: sc.kidsFlag.map(Boolean).map(Number), budget: f.budget, uploadBusy: false, src: f.src, ...over,
  });
  // after every frame: the shared array is byte-identical to its original, and (while bytes are held) a snapshot of it, taken the way the data cache takes it (packEntry + sliceOf), is too
  f.cpuSame = () => Buffer.compare(Buffer.from(f.rgba.buffer, f.rgba.byteOffset, f.rgba.byteLength), Buffer.from(f.orig.buffer, f.orig.byteOffset, f.orig.byteLength)) === 0;
  f.snapshotSame = () => {
    const packed = packEntry({}, [['combo', f.rgba]]), out = new Uint8Array(f.rgba.length);
    let at = 0; for (let i = 1; i < packed.slices; i++) { const c = sliceOf(packed, i); out.set(c, at); at += c.length; }
    return at === out.length && Buffer.compare(Buffer.from(out.buffer), Buffer.from(f.orig.buffer)) === 0;
  };
  f.frame = async (c = f.ctx(), real = 1) => { f.inst.frame(c); expect(f.cpuSame()).toBe(true); if (f.inst.holding) expect(f.snapshotSame()).toBe(true); f.clock.t += 40; await sleep(real); };
  f.until = async (pred, c = () => f.ctx(), max = 6000) => { for (let k = 0; k < max && !pred(); k++) await f.frame(c()); expect(pred()).toBe(true); };
  f.tune = frames => { const pr = restAlphaBytes(prodInput(sc, T, idx)), rows = pr.zHi - pr.zLo; f.budget = Math.ceil(rows / frames) * f.plane * 4; return rows; };
  f.bake = async () => { await f.until(() => f.inst.phase === 'baked'); };
  // the GPU mirror against the original bytes: the alpha bytes that differ / the voxels whose class bytes differ / every byte that differs
  f.alphaDiffers = () => { let d = 0; for (let i = 3; i < f.gpu.length; i += 4) if (f.gpu[i] !== f.orig[i]) d++; return d; };
  f.classChanged = () => { let d = 0; for (let i = 0; i < f.gpu.length; i += 4) if (f.gpu[i] !== f.orig[i] || f.gpu[i + 1] !== f.orig[i + 1] || f.gpu[i + 2] !== f.orig[i + 2]) d++; return d; };
  f.gpuDiffers = () => { let d = 0; for (let i = 0; i < f.gpu.length; i++) if (f.gpu[i] !== f.orig[i]) d++; return d; };
  return f;
}
const slicesOf = (f, budget = f.budget) => Math.max(1, Math.floor(budget / (f.plane * 4)));

describe('createRestAlpha with the production worker', () => {
  it('waits for the rest, then feeds the worker, writes the alpha a slab a frame, and leaves the class bytes alone', async () => {
    const f = fixture();
    // not before REST_MS and REST_FRAMES of stillness
    for (let k = 0; k < REST_FRAMES - 1; k++) await f.frame();
    expect(f.inst.phase).toBe('idle');
    await f.bake();
    expect(f.logs.some(l => l.startsWith('restAlpha bake ready'))).toBe(true);
    expect(f.classChanged()).toBe(0);
    const ref = restAlphaBytes(prodInput(f.sc, f.T, f.idx));
    for (let i = 0; i < f.n; i++) if (f.gpu[i * 4 + 3] !== ref.alpha[i]) throw new Error('GPU alpha differs at ' + i);
    expect(f.cpuSame()).toBe(true); expect(f.byteUploads.length).toBe(f.uploads.length); // every slab went up from a scratch buffer
    expect(f.alphaDiffers()).toBeGreaterThan(0);
    const k = slicesOf(f);
    for (const [z0, z1] of f.uploads) { expect(z1 - z0).toBeLessThanOrEqual(k); expect(z1).toBeGreaterThan(z0); }
    // contiguous and complete over the changed rows
    expect(f.uploads[0][0]).toBe(ref.zLo); expect(f.uploads[f.uploads.length - 1][1]).toBe(ref.zHi);
    for (let q = 1; q < f.uploads.length; q++) expect(f.uploads[q][0]).toBe(f.uploads[q - 1][1]);
    expect(f.posted.filter(t => t === 'rcbuild').length).toBe(1);
  }, 120000);

  it('the rest timer starts again whenever a plane moves; a move inside the reserve after the bake writes the original back at once', async () => {
    const f = fixture();
    await f.bake();
    f.uploads.length = 0;
    const moved = f.idx.map(p => ({ n: p.n, w: p.w + 3 })).map(p => objOf(p, f.dims));
    f.inst.frame(f.ctx({ raw: moved }));
    // the first frame of the move: the original bytes are written for the whole box within the frames the gate allowed, the plane is free (inside the reserve)
    expect(f.inst.held(0)).toBe(false);
    expect(f.uploads.length).toBeGreaterThan(0);
    let guard = 0; while (f.inst.phase !== 'idle' && guard++ < 5) f.inst.frame(f.ctx({ raw: moved }));
    expect(f.inst.phase).toBe('idle');
    expect(f.alphaDiffers()).toBe(0); expect(f.gpuDiffers()).toBe(0);
    expect(f.logs.some(l => l.startsWith('restAlpha restore: plane moved'))).toBe(true);
    // idle: the timer counts from the new place
    for (let k = 0; k < REST_FRAMES - 1; k++) await f.frame(f.ctx({ raw: moved }));
    expect(f.inst.phase).toBe('idle');
  }, 120000);

  it('a move beyond the reserve while the restore is not done: the plane drawn is held at the reserve, never outside what the bytes guarantee, and the hold is logged with its frames', async () => {
    const f = fixture();
    // a budget at which the restore of the baked box takes exactly the allowed three frames
    const rows = f.tune(REST_GATE_FRAMES);
    expect(Math.ceil(rows / slicesOf(f))).toBeLessThanOrEqual(REST_GATE_FRAMES);
    await f.bake();
    const baked = f.idx.map(p => ({ n: p.n.slice(), w: p.w }));
    const far = f.idx.map((p, k) => ({ n: p.n, w: p.w + (k % 2 ? -1 : 1) * 60 })), farObj = far.map(p => objOf(p, f.dims)), seen = [];
    let frames = 0, heldFrames = 0;
    const out = { x: 0, y: 0, z: 0, w: 0 }, ib = { n: [0, 0, 0], w: 0 };
    while (f.inst.phase !== 'idle' && frames++ < 10) {
      f.inst.frame(f.ctx({ raw: farObj }));
      for (let k = 0; k < f.T.length; k++) {
        const drawn = f.inst.held(k) ? f.inst.applied(k, out) : farObj[k];
        if (f.inst.holding) {
          const sh = restPlaneShift(restPlaneOf(drawn, HALF(f.dims), f.dims, ib), baked[k], f.dims);
          seen.push(sh); expect(sh).toBeLessThanOrEqual(REST_RESERVE);
        }
        if (f.inst.held(k)) heldFrames++;
      }
    }
    expect(f.inst.phase).toBe('idle');
    expect(heldFrames).toBeGreaterThan(0);
    expect(f.alphaDiffers()).toBe(0); expect(f.gpuDiffers()).toBe(0);
    expect(f.inst.held(0)).toBe(false); // the plane follows the hand again
    const holdLog = f.logs.filter(l => l.startsWith('restHold'));
    expect(holdLog.length).toBe(2);
    expect(holdLog[0]).toContain('start');
    expect(holdLog[1]).toMatch(/frames=\d+ maxShift=[\d.]+ reserve=16/);
    expect(seen.length).toBeGreaterThan(0);
    expect(Math.max(...seen)).toBeLessThanOrEqual(LIMIT + 1e-6);
  }, 120000);

  it('size gate: a restore that would take more than three frames at the current budget is not baked, and is asked again only when the budget has grown or a plane moved', async () => {
    const f = fixture({ nT: 3 });
    f.budget = f.plane * 4; // one slice a frame
    for (let k = 0; k < 400; k++) await f.frame();
    expect(f.inst.phase).toBe('idle');
    expect(f.alphaDiffers()).toBe(0); expect(f.gpuDiffers()).toBe(0);
    expect(f.logs.filter(l => l.startsWith('restAlpha no bake: restoring')).length).toBe(1);
    expect(f.logs.find(l => l.includes('the limit is ' + REST_GATE_FRAMES))).toBeTruthy();
    expect(f.posted.filter(t => t === 'rcbuild').length).toBe(1);
    // the same budget, the same planes: no second build in many frames
    for (let k = 0; k < 200; k++) await f.frame();
    expect(f.posted.filter(t => t === 'rcbuild').length).toBe(1);
    // a larger budget: one more build, now baked
    f.budget = 4 << 20;
    await f.bake();
    expect(f.posted.filter(t => t === 'rcbuild').length).toBe(2);
    expect(f.alphaDiffers()).toBeGreaterThan(0);
  }, 180000);

  it('a volume larger than three frames of the largest budget is never built (no worker work), and says so', async () => {
    const dims = [200, 200, 100], n = dims[0] * dims[1] * dims[2], rgba = new Uint8Array(n * 4), logs = [], posts = [];
    expect(n * 4).toBeGreaterThan(REST_GATE_FRAMES * REST_MAX_BUDGET);
    const inst = createRestAlpha({ dims, rgba, upload: () => {}, dist: { data: new Uint8Array(0), C: 4 }, chan: [0, 1, 2, 3], cls: { data: new Uint8Array(0), C: 4 }, toIndex: (p, out) => restPlaneOf(p, HALF(dims), dims, out),
      port: { ready: () => true, gen: 1, distDone: () => true, feedDist: () => true, post: m => { posts.push(m.t); return true; } }, now: () => clock.t, log: (a, b) => logs.push(a + ' ' + b) });
    const clock = { t: 0 }, ctx = { ok: true, why: '', sig: Int32Array.from([1, 0, 1]), nSig: 3, nT: 1, targets: [{ slot: 0, child: 0 }], raw: [{ x: 1, y: 0, z: 0, w: 0 }], content: 15, kidsFlag: [0, 0, 0, 0], budget: 4 << 20, uploadBusy: false, src: [1, 2, 3, 4, 5] };
    for (let k = 0; k < 100; k++) { inst.frame(ctx); clock.t += 40; }
    expect(inst.phase).toBe('idle');
    expect(posts).toEqual([]);
    expect(logs.filter(l => l.includes('is above three frames'))).toHaveLength(1);
  });

  it('restore before: drain() resolves only when the original bytes are back; a job being made is cancelled and its late answer dropped', async () => {
    const f = fixture();
    await f.bake();
    let done = false; const p = f.inst.drain('a part is taken out').then(() => { done = true; });
    await sleep(2); expect(done).toBe(false);
    f.inst.frame(f.ctx()); // the first slab (all of them at this budget)
    await p; expect(done).toBe(true);
    expect(f.inst.phase).toBe('idle'); expect(f.alphaDiffers()).toBe(0); expect(f.gpuDiffers()).toBe(0);
    expect(f.logs.some(l => l.includes('restore: a part is taken out'))).toBe(true);
    // while making
    const g = fixture();
    let k = 0; while (g.inst.phase !== 'build' && k++ < 600) await g.frame();
    expect(g.inst.phase).toBe('build');
    g.inst.invalidate('the shown set changed');
    expect(g.inst.phase).toBe('idle');
    for (let q = 0; q < 200; q++) await g.frame(g.ctx({ ok: false, why: 'x' })); // the answer arrives: dropped
    expect(g.inst.phase).toBe('idle'); expect(g.alphaDiffers()).toBe(0);
  }, 120000);

  it('dispose writes nothing: the shared CPU array is the original in every state, before and after, and no upload is made', async () => {
    const states = ['idle', 'feed', 'build', 'apply', 'baked', 'restore'];
    for (const want of states) {
      const f = fixture({ nT: 2 });
      f.tune(3);
      let k = 0;
      if (want === 'apply') { while (!(f.inst.phase === 'apply' && f.byteUploads.length > 0 && f.inst.phase !== 'baked') && k++ < 4000) await f.frame(); expect(f.byteUploads.length).toBeGreaterThan(0); }
      else if (want === 'baked') await f.bake();
      else if (want === 'restore') { await f.bake(); f.inst.invalidate('x'); await f.frame(); }
      else while (f.inst.phase !== want && k++ < 4000) await f.frame();
      expect(f.inst.phase).toBe(want === 'restore' ? 'restore' : want);
      expect(f.cpuSame()).toBe(true);
      const ups = f.uploads.length; f.inst.dispose();
      expect(f.cpuSame()).toBe(true); expect(f.snapshotSame()).toBe(true);
      expect(f.uploads.length).toBe(ups); expect(f.inst.scratchBytes).toBe(0);
      expect(f.posted.includes('rcfree')).toBe(true);
      f.inst.frame(f.ctx()); expect(f.inst.phase).toBe('disposed'); expect(f.cpuSame()).toBe(true);
    }
  }, 240000);

  it('a full apply -> move -> restore cycle: the shared CPU array is byte-identical to its original at every step, snapshots (taken lazily like the data cache does) equal it, and after the restore the GPU mirror equals it', async () => {
    const f = fixture({ nT: 2 });
    f.tune(3);
    const packed = packEntry({}, [['combo', f.rgba]]), seen = new Set(); let lazy = 0;
    const step = async c => {
      await f.frame(c); seen.add(f.inst.phase);
      // one chunk of the array taken now (the entry's slices are read one by one, over time), compared with the same chunk of the original
      const i = 1 + (lazy++ % (packed.slices - 1)), got = sliceOf(packed, i);
      expect(Buffer.compare(Buffer.from(got.buffer, got.byteOffset, got.byteLength), Buffer.from(f.orig.buffer, (i - 1) * CHUNK, got.byteLength))).toBe(0);
    };
    let g = 0; while (f.inst.phase !== 'baked' && g++ < 4000) await step();
    expect(f.inst.phase).toBe('baked'); expect(f.alphaDiffers()).toBeGreaterThan(0); expect(f.byteUploads.length).toBeGreaterThan(1); // the GPU holds rewritten bytes while the array does not
    for (let q = 0; q < 3; q++) await step();
    const far = f.idx.map((p, k) => objOf({ n: p.n, w: p.w + (k % 2 ? -1 : 1) * 60 }, f.dims));
    g = 0; while (f.inst.phase !== 'idle' && g++ < 20) await step(f.ctx({ raw: far }));
    expect(f.inst.phase).toBe('idle');
    for (const ph of ['feed', 'build', 'apply', 'baked', 'restore']) expect(seen.has(ph)).toBe(true);
    expect(f.gpuDiffers()).toBe(0); expect(f.cpuSame()).toBe(true); expect(f.snapshotSame()).toBe(true);
    expect(f.uploads.filter(u => !f.byteUploads.some(b => b === u)).length).toBeGreaterThan(0); // the restore went up from the shared array
    // a second cycle from the new place, ended by dispose half way
    await f.until(() => f.inst.phase === 'apply' && f.byteUploads.length > 0, () => f.ctx({ raw: far }));
    f.inst.dispose(); expect(f.cpuSame()).toBe(true); expect(f.snapshotSame()).toBe(true);
  }, 240000);

  it('the texture re-sent whole from the shared array (its version moved) while rewritten: the state goes to idle, nothing is written back, the plane is free', async () => {
    for (const where of ['apply', 'baked', 'restore']) {
      const f = fixture({ nT: 2 }); f.tune(3);
      if (where === 'apply') await f.until(() => f.inst.phase === 'apply' && f.byteUploads.length > 0);
      else { await f.bake(); if (where === 'restore') { f.inst.invalidate('x'); await f.frame(); } }
      expect(f.inst.phase).toBe(where);
      f.ver.v++; f.gpu.set(f.rgba); // the renderer sends the whole texture again, from the original bytes
      const ups = f.uploads.length, far = f.idx.map(p => objOf({ n: p.n, w: p.w + 60 }, f.dims));
      await f.frame(f.ctx({ raw: far }));
      expect(f.inst.phase).toBe('idle'); expect(f.inst.holding).toBe(false); expect(f.inst.frozen).toBe(false); expect(f.inst.held(0)).toBe(false);
      expect(f.uploads.length).toBe(ups); expect(f.gpuDiffers()).toBe(0); expect(f.inst.scratchBytes).toBe(0);
      expect(f.logs.some(l => l.includes('re-sent from the original bytes'))).toBe(true);
      let done = false; f.inst.drain('x').then(() => { done = true; }); await sleep(2); expect(done).toBe(true);
    }
  }, 240000);

  it('the scratch buffer is held only while the apply lasts, and its peak is one step of the budget (127x86x200 at 4 MiB and at 512 KiB, the 12 MiB gate maximum)', () => {
    const run = (dims, budget, zLo, zHi) => {
      const n = dims[0] * dims[1] * dims[2], plane = dims[0] * dims[1], rgba = new Uint8Array(n * 4), posted = [], ups = [], clock = { t: 0 };
      const cls = { data: new Uint8Array(n * 4), C: 4 }, port = { gen: 1, ready: () => true, distDone: () => true, feedDist: () => true, post: m => { posted.push(m); return true; } };
      const inst = createRestAlpha({ dims, rgba, upload: () => {}, uploadBytes: (z0, z1, b) => { ups.push([z0, z1, b.length, inst.scratchBytes]); }, chan: [0, 1, 2, 3], cls, toIndex: (p, out) => restPlaneOf(p, HALF(dims), dims, out), port, now: () => clock.t });
      const ctx = { ok: true, why: '', sig: Int32Array.from([1, 0, 1]), nSig: 3, nT: 1, targets: [{ slot: 0, child: 0 }], raw: [{ x: 1, y: 0, z: 0, w: 0 }], content: 15, kidsFlag: [0, 0, 0, 0], budget, uploadBusy: false, src: [1, 2, 3, 4, 5] };
      let k = 0; while (!posted.some(m => m.t === 'rcbuild') && k++ < 100) { inst.frame(ctx); clock.t += 40; }
      const req = posted.find(m => m.t === 'rcbuild'); expect(req).toBeTruthy();
      expect(inst.scratchBytes).toBe(0);
      inst.answer({ t: 'rcalpha', id: req.id, buf: new Uint8Array(n).fill(9).buffer, zLo, zHi, raised: 1, dims: req.dims, shown: req.shown, ms: 1 });
      k = 0; while (inst.phase !== 'baked' && k++ < 20) { inst.frame(ctx); clock.t += 40; }
      expect(inst.phase).toBe('baked');
      expect(inst.scratchBytes).toBe(0); // freed when the apply finished
      const total = ups.reduce((a, u) => a + u[2], 0);
      expect(total).toBe((zHi - zLo) * plane * 4);
      return { peak: inst.scratchPeakBytes, slice: plane * 4, steps: ups.length };
    };
    const a = run([127, 86, 200], REST_MAX_BUDGET, 0, 200); expect(a).toEqual({ peak: 96 * 43688, slice: 43688, steps: 3 }); expect(a.peak).toBe(4194048); expect(a.peak).toBeLessThanOrEqual(REST_MAX_BUDGET);
    const b = run([127, 86, 200], 512 << 10, 40, 76); expect(b).toEqual({ peak: 12 * 43688, slice: 43688, steps: 3 }); expect(b.peak).toBe(524256); expect(b.peak).toBeLessThanOrEqual(512 << 10);
    const c = run([128, 128, 192], REST_MAX_BUDGET, 0, 192); expect(c.peak).toBe(4194304); expect(c.peak).toBeLessThanOrEqual(REST_MAX_BUDGET); expect(128 * 128 * 192 * 4).toBe(3 * REST_MAX_BUDGET); // the largest volume the size gate lets through
  }, 120000);

  it('the equivalence march reads the GPU mirror the real state machine leaves at every step of apply -> baked -> move inside the reserve -> restore: 0 differing decisions', async () => {
    const f = fixture({ nT: 2 }); f.tune(3);
    const rnd = mkRnd(31), fld = todayField(f.sc, f.T), rays = makeRays(f.sc, rnd, Math.min(RAYS, 600), f.idx.map(p => p.n), 0.85), base = { dims: f.dims, cls: f.sc.cls, G: f.sc.G, kidsFlag: f.sc.kidsFlag };
    const dO = { ...base, alpha: f.sc.alpha };
    const cfgFor = planes => ({ T: f.T, planes, field: fld.f, fieldK: fld.k, refine: 1 });
    const key = x => x.kind + '|' + x.idx + '|' + x.t;
    const refs = new Map();
    const diffs = planes => {
      const cfg = cfgFor(planes), id = planes.map(p => p.w).join(), dB = { ...base, alpha: Uint8Array.from({ length: f.n }, (_, i) => f.gpu[4 * i + 3]) };
      let r = refs.get(id); if (!r) { r = rays.map(ray => ({ a: march(dO, ray, cfg, 'jump'), s: sliceSig(dO, ray, cfg) })); refs.set(id, r); }
      let d = 0;
      rays.forEach((ray, q) => { const b = march(dB, ray, cfg, 'jump'); if (key(r[q].a) !== key(b)) d++; else if (r[q].a.kind === 'hit' && r[q].a.refT !== b.refT) d++; if (sliceSig(dB, ray, cfg) !== r[q].s) d++; });
      return d;
    };
    const states = []; let g = 0;
    while (f.inst.phase !== 'baked' && g++ < 4000) { await f.frame(); if (f.inst.phase === 'apply' || f.inst.phase === 'baked') states.push(diffs(f.idx)); }
    expect(f.alphaDiffers()).toBeGreaterThan(0);
    const moved = f.idx.map(p => ({ n: p.n, w: p.w + 3 })), movedObj = moved.map(p => objOf(p, f.dims));
    g = 0; states.push(diffs(moved)); // the bytes still baked, the plane moved inside the reserve
    while (f.inst.phase !== 'idle' && g++ < 10) { await f.frame(f.ctx({ raw: movedObj })); states.push(diffs(moved)); }
    expect(f.gpuDiffers()).toBe(0);
    expect(states.length).toBeGreaterThanOrEqual(5);
    expect(states.every(x => x === 0)).toBe(true);
  }, 240000);

  it('the frozen state: the sections changed while the bytes are not the original ones', async () => {
    const f = fixture({ nT: 2 });
    await f.bake();
    f.inst.frame(null);
    expect(f.inst.frozen).toBe(f.inst.phase !== 'idle');
    let g = 0; while (f.inst.phase !== 'idle' && g++ < 6) f.inst.frame(null);
    expect(f.inst.phase).toBe('idle'); expect(f.inst.frozen).toBe(false); expect(f.alphaDiffers()).toBe(0); expect(f.gpuDiffers()).toBe(0);
    // another set of targets
    const h = fixture({ nT: 2 }); await h.bake();
    h.inst.frame(h.ctx({ sig: Int32Array.from([1, 0, 1]), nSig: 3, nT: 1, targets: [{ slot: 0, child: 0 }], raw: [h.obj[0]] }));
    expect(h.inst.frozen).toBe(h.inst.phase !== 'idle');
  }, 120000);
});

describe('stale answers are dropped (a worker answer that does not match the request)', () => {
  // a port that never answers by itself: the test answers
  const stub = () => { const posted = [], port = { gen: 1, ready: () => true, distDone: () => true, feedDist: () => true, post: m => { posted.push(m); return true; } }; return { posted, port }; };
  const mk = (over = {}) => {
    const f = fixture({ ...over, rawPort: null });
    return f;
  };
  const drive = async (mutate, answerOver = {}) => {
    const { posted, port } = stub();
    const f = fixture({ rawPort: port });
    let k = 0; while (!posted.some(m => m.t === 'rcbuild') && k++ < 600) await f.frame();
    const req = posted.find(m => m.t === 'rcbuild');
    expect(req).toBeTruthy();
    const buf = new Uint8Array(f.n).fill(200).buffer;
    const ans = { t: 'rcalpha', id: req.id, buf, zLo: 10, zHi: 20, raised: 5, dims: req.dims, shown: req.shown, ms: 1, ...answerOver };
    if (mutate) mutate(f, ans, port);
    f.inst.answer(ans);
    for (let q = 0; q < 10; q++) await f.frame(mutate && mutate.ctx ? mutate.ctx(f) : f.ctx());
    return f;
  };
  const applied = f => f.alphaDiffers() > 0 || f.inst.phase === 'apply' || f.inst.phase === 'baked';
  it('a matching answer is applied (the control)', async () => { const f = await drive(null); expect(applied(f)).toBe(true); });
  it('wrong id', async () => { const f = await drive(null, { id: 999 }); expect(applied(f)).toBe(false); });
  it('wrong dims', async () => { const f = await drive(null, { dims: [1, 2, 3] }); expect(applied(f)).toBe(false); expect(f.alphaDiffers()).toBe(0); });
  it('wrong shown mask', async () => { const f = await drive(null, { shown: 7 }); expect(applied(f)).toBe(false); });
  it('wrong byte length', async () => { const f = await drive(null, { buf: new ArrayBuffer(5) }); expect(applied(f)).toBe(false); });
  it('the plane moved meanwhile', async () => {
    const m = (f, ans) => { m.moved = f.idx.map(p => objOf({ n: p.n, w: p.w + 5 }, f.dims)); };
    m.ctx = f => f.ctx({ raw: m.moved });
    const f = await drive(m); expect(applied(f)).toBe(false); expect(f.alphaDiffers()).toBe(0);
  });
  it('the target set changed meanwhile', async () => {
    const m = () => {}; m.ctx = f => f.ctx({ sig: Int32Array.from([1, 0, 1]), nSig: 3, nT: 1, targets: [{ slot: 0, child: 0 }], raw: [f.obj[0]] });
    const f = await drive(m); expect(applied(f)).toBe(false); expect(f.alphaDiffers()).toBe(0);
  });
  it('the shown set changed meanwhile', async () => {
    const m = () => {}; m.ctx = f => f.ctx({ content: 7 });
    const f = await drive(m); expect(applied(f)).toBe(false); expect(f.alphaDiffers()).toBe(0);
  });
  it('the source changed meanwhile (another data, child index or texture)', async () => {
    const m = () => {}; m.ctx = f => f.ctx({ src: [f.src[0], f.src[1], f.src[2], f.src[3], { id: 'another combo' }] });
    const f = await drive(m); expect(applied(f)).toBe(false); expect(f.alphaDiffers()).toBe(0);
  });
  it('the worker was replaced meanwhile (generation)', async () => {
    const m = (f, ans, port) => { port.gen = 2; };
    const f = await drive(m); expect(applied(f)).toBe(false); expect(f.alphaDiffers()).toBe(0);
  });
  it('no unbounded retry: a worker that never answers is waited for REST_BUILD_FRAMES frames, once, and then not asked again for the same state', async () => {
    const { posted, port } = stub();
    const f = fixture({ rawPort: port });
    for (let k = 0; k < REST_BUILD_FRAMES + 600; k++) { f.inst.frame(f.ctx()); f.clock.t += 40; }
    expect(posted.filter(m => m.t === 'rcbuild')).toHaveLength(1);
    expect(f.inst.phase).toBe('idle');
    expect(f.logs.some(l => l.includes('did not answer'))).toBe(true);
    expect(mk).toBeTypeOf('function');
  }, 120000);
  it('a worker error ends the job without an application and is not retried for the same state', async () => {
    const { posted, port } = stub();
    const f = fixture({ rawPort: port });
    let k = 0; while (!posted.some(m => m.t === 'rcbuild') && k++ < 600) await f.frame();
    const req = posted.find(m => m.t === 'rcbuild');
    f.inst.answer({ t: 'rcerror', id: req.id, message: 'incomplete inputs' });
    for (let q = 0; q < 300; q++) await f.frame();
    expect(posted.filter(m => m.t === 'rcbuild')).toHaveLength(1);
    expect(f.logs.some(l => l.includes('no bake: incomplete inputs'))).toBe(true);
    expect(f.alphaDiffers()).toBe(0); expect(f.gpuDiffers()).toBe(0);
  }, 120000);
});

// ---------------------------------------------------------------- vr-view.js: the code that feeds the state machine, executed on fakes
const viewText = fs.readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const between = (a, b) => { const i = viewText.indexOf(a), j = viewText.indexOf(b, i); if (i < 0 || j < 0) throw new Error('marker not found: ' + a); return viewText.slice(i, j); };
class V4 { constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; } set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; } copy(o) { return this.set(o.x, o.y, o.z, o.w); } }
const restBlock = () => between('  const restCtx={', '  segCutTick=()=>{\n');
const runBlock = env => { new Function('env', 'with(env){' + restBlock() + ';env.__t={restTick,restSnapTake,restSnapPut,restMake}}')(env); return env.__t; };
function hostEnv(f, over = {}) {
  const dims = f.dims, planes = f.T.map((t, k) => ({ target: t.kind === 'slot' ? { kind: 'preset', key: 'k' + t.slot } : { kind: 'child', key: 'c' + t.child }, k })), cutPlanes = Array.from({ length: 10 }, () => new V4(0, 0, 1, 0));
  f.obj.forEach((p, k) => cutPlanes[k].set(p.x, p.y, p.z, p.w));
  const t = { dims, combo: { image: { data: f.rgba }, get version() { return f.ver.v; } }, comboMask: 15, rb: null, rest: null };
  const u = { planeCount: { value: f.T.length }, planeCut: { value: (1 << f.T.length) - 1 }, cutPlanes: { value: cutPlanes }, distInCls: { value: 1 }, useCls: { value: 1 }, clsTex: { value: t.combo } };
  const env = {
    THREE: { Vector4: V4 }, MAX_DEDICATED_SECTIONS: 4, MAX_SECTION_PLANES: 10, STEP_CHOICES: [0.85, 1, 1.25, 1.5], STEP_LEVELS: [1, 1.5, 2],
    comboT: t, comboTs: [t], planes, parts: [], P: { cls: f.cls, dist: f.dist, child: f.kidsSrc ? { rg: f.sc.G, list: [] } : null }, vd: { halfExt: HALF(dims) }, childList: [],
    segCut: { active: true }, pair: null, pairLoading: null, ui: { swapBusy: false }, childSyncBusy: false, loadInfo: null, settings: { diag: 0, clsDiag: 0, distDiag: 0 }, comboMask: 15,
    gpuSegmentOrder: () => ['k0', 'k1', 'k2', 'k3'], shownMask: () => 15, hideBitsOn: () => false, hideCur: () => [], uploadQueue: { bytesPerTickNow: f.budget, pending: 0 },
    partLogEv: (a, b) => f.logs.push(a + ' ' + b), createRestAlpha, restPlaneOf,
    getRb: tt => { tt.rb = tt.rb || f.rb; return tt.rb; }, uploadCombo: (tt, z0, z1) => f.upCpu(z0, z1), uploadComboBytes: (tt, z0, z1, bytes) => f.upBytes(z0, z1, bytes),
    restHolds: null, restNoteChange: null, restDisposeAll: null, restDrainAll: null, restPartBusy: () => false, ...over,
  };
  env.u = u; env.t = t;
  return env;
}
describe('vr-view.js restTick on fakes (the production text of the block, executed)', () => {
  it('builds the structure, makes the instance only when something could be baked, writes the hand\'s plane in as raw and the held plane back into the uniforms', async () => {
    const f = fixture({ nT: 2, kids: false });
    const env = hostEnv(f); env.P.child = null;
    env.getRb = tt => { tt.rb = tt.rb || f.rb; return tt.rb; };
    const h = runBlock(env), u = env.u;
    // the source identities are the ones of the host: the rb of the texture
    env.t.rb = f.rb;
    // not eligible: another change under way -> no instance is made
    env.ui.swapBusy = true;
    expect(h.restTick(u)).toBe(false); expect(env.t.rest).toBeNull();
    env.ui.swapBusy = false;
    expect(h.restTick(u)).toBe(false); expect(env.t.rest).not.toBeNull();
    // the shown set differs from the texture's: not ok (the instance restores / waits)
    env.shownMask = () => 7; h.restTick(u); env.shownMask = () => 15;
    expect(env.t.rest.inst.phase).toBe('idle');
    // run until baked, as the frame loop does (the clock is the real one here: the instance of the host uses performance.now)
    let k = 0; const t0 = performance.now(); while (env.t.rest.inst.phase !== 'baked' && performance.now() - t0 < 60000) { h.restTick(u); await sleep(2); k++; }
    expect(env.t.rest.inst.phase).toBe('baked');
    expect(f.alphaDiffers()).toBeGreaterThan(0);
    // the snapshot of the frame as drawn
    h.restSnapTake(u, env.t);
    // a move beyond the reserve: the uniform of the held plane is written back
    const far = f.idx.map((p, q) => objOf({ n: p.n, w: p.w + (q % 2 ? -1 : 1) * 70 }, f.dims));
    far.forEach((p, q) => u.cutPlanes.value[q].set(p.x, p.y, p.z, p.w));
    // restore takes one frame at this budget: the plane is free and nothing is held
    expect(h.restTick(u)).toBe(false);
    expect(env.t.rest.inst.phase).toBe('idle');
    expect(f.alphaDiffers()).toBe(0); expect(f.gpuDiffers()).toBe(0);
    expect(u.cutPlanes.value[0].w).toBeCloseTo(far[0].w, 9);
  }, 120000);

  it('the previous frame\'s planes are drawn again (returns true) when the dedicated sections change while the bytes are held', async () => {
    const f = fixture({ nT: 2, kids: false });
    f.tune(3); // a slow restore: some frames
    const env = hostEnv(f); env.P.child = null;
    const h = runBlock(env), u = env.u; env.t.rb = f.rb;
    const t0 = performance.now(); h.restTick(u);
    while (env.t.rest.inst.phase !== 'baked' && performance.now() - t0 < 60000) { h.restTick(u); await sleep(2); }
    expect(env.t.rest.inst.phase).toBe('baked');
    h.restSnapTake(u, env.t);
    const drawn = u.cutPlanes.value.slice(0, 2).map(p => ({ x: p.x, y: p.y, z: p.z, w: p.w })), cutBits = u.planeCut.value;
    // the second section is removed (its clip bit cleared by the frame loop): a changed structure
    u.planeCut.value = 1; u.planeCount.value = 1; u.cutPlanes.value[1].set(9, 9, 9, 9);
    const r = h.restTick(u);
    expect(env.t.rest.inst.phase).toBe('restore'); // three frames at this budget: one done
    expect(r).toBe(true);
    expect(u.planeCount.value).toBe(2); expect(u.planeCut.value).toBe(cutBits);
    for (let q = 0; q < 2; q++) { expect(u.cutPlanes.value[q].x).toBe(drawn[q].x); expect(u.cutPlanes.value[q].w).toBe(drawn[q].w); }
    // the rest of the restore: the sections as drawn stay until the bytes are original, then the new structure is taken
    u.planeCut.value = 1; u.planeCount.value = 1;
    let q = 0; while (env.t.rest.inst.phase !== 'idle' && q++ < 6) { expect(h.restTick(u)).toBe(env.t.rest.inst.phase !== 'idle'); u.planeCut.value = 1; u.planeCount.value = 1; }
    expect(env.t.rest.inst.phase).toBe('idle'); expect(f.alphaDiffers()).toBe(0); expect(f.gpuDiffers()).toBe(0);
  }, 120000);

  it('a plane moved far while the restore takes three frames: the uniform every user reads holds the plane at the reserve, then follows the hand', async () => {
    const f = fixture({ nT: 2, kids: false });
    f.tune(3);
    const env = hostEnv(f); env.P.child = null;
    const h = runBlock(env), u = env.u; env.t.rb = f.rb;
    const t0 = performance.now(); h.restTick(u);
    while (env.t.rest.inst.phase !== 'baked' && performance.now() - t0 < 60000) { h.restTick(u); await sleep(2); }
    expect(env.t.rest.inst.phase).toBe('baked');
    const baked = f.idx.map(p => ({ n: p.n.slice(), w: p.w })), far = f.idx.map((p, q) => objOf({ n: p.n, w: p.w + (q % 2 ? -1 : 1) * 70 }, f.dims)), ib = { n: [0, 0, 0], w: 0 };
    let heldFrames = 0;
    while (env.t.rest.inst.phase !== 'idle') {
      far.forEach((p, q) => u.cutPlanes.value[q].set(p.x, p.y, p.z, p.w)); // the frame loop writes the hand's planes
      expect(h.restTick(u)).toBe(false);
      for (let q = 0; q < 2; q++) {
        const pl = u.cutPlanes.value[q], sh = restPlaneShift(restPlaneOf(pl, HALF(f.dims), f.dims, ib), baked[q], f.dims);
        if (env.t.rest.inst.phase !== 'idle') { expect(sh).toBeLessThanOrEqual(REST_RESERVE); if (pl.w !== far[q].w) heldFrames++; }
      }
    }
    expect(heldFrames).toBeGreaterThan(0);
    expect(u.cutPlanes.value[0].w).toBe(far[0].w); // free again
    expect(f.logs.filter(l => l.startsWith('restHold frames=')).length).toBe(1);
  }, 120000);

  it('a part out, the combined texture of another grid, and nothing dedicated all leave the state machine alone or send the bytes back', async () => {
    const f = fixture({ nT: 2, kids: false });
    const env = hostEnv(f); env.P.child = null;
    const h = runBlock(env), u = env.u; env.t.rb = f.rb;
    const t0 = performance.now(); h.restTick(u);
    while (env.t.rest.inst.phase !== 'baked' && performance.now() - t0 < 60000) { h.restTick(u); await sleep(2); }
    expect(env.t.rest.inst.phase).toBe('baked');
    env.parts.push({}); expect(h.restTick(u)).toBe(false);
    expect(env.t.rest.inst.phase).toBe('idle'); expect(f.alphaDiffers()).toBe(0); expect(f.gpuDiffers()).toBe(0); expect(f.cpuSame()).toBe(true);
  }, 120000);

  it('the texture of the view re-sent whole while baked (version moved): the host\'s instance goes idle with the original bytes on the GPU and the shared array never written', async () => {
    const f = fixture({ nT: 2, kids: false });
    const env = hostEnv(f); env.P.child = null;
    const h = runBlock(env), u = env.u; env.t.rb = f.rb;
    const t0 = performance.now(); h.restTick(u);
    while (env.t.rest.inst.phase !== 'baked' && performance.now() - t0 < 60000) { h.restTick(u); await sleep(2); expect(f.cpuSame()).toBe(true); }
    expect(env.t.rest.inst.phase).toBe('baked'); expect(f.alphaDiffers()).toBeGreaterThan(0);
    f.ver.v++; f.gpu.set(f.rgba);
    expect(h.restTick(u)).toBe(false);
    expect(env.t.rest.inst.phase).toBe('idle'); expect(f.gpuDiffers()).toBe(0); expect(f.cpuSame()).toBe(true);
  }, 120000);
});

describe('vr-view.js: the waits before a change (refreshCombo, hideTick), executed on fakes', () => {
  const fn = (open, close) => between(open, close);
  it('refreshCombo does not start a rebuild or move comboMask while the rest alpha holds bytes, and asks for the original ones', () => {
    const text = fn('  refreshCombo=()=>{', '  // the rebuild object of a grid texture');
    const calls = [];
    const mk = (hold) => {
      const t = { combo: {}, rb: { request: (...a) => calls.push(['request', ...a]), contentMask: 15 }, comboMask: 15, rest: { inst: { holding: hold, invalidate: why => calls.push(['invalidate', why]) } } };
      const env = { comboT: t, comboMask: 15, shownMask: () => 7, material: { uniforms: { distInCls: { value: 1 }, useDist: { value: 0 } } }, getRb: tt => tt.rb, hideCur: () => [], applyCombo: () => {}, useCombo: () => {}, restHolds: tt => !!(tt && tt.rest && tt.rest.inst.holding), restNoteChange: (tt, why) => tt.rest.inst.invalidate(why), P: {}, four: false, cls4On: false };
      new Function('env', 'with(env){' + text + ';env.refreshCombo=refreshCombo}')(env);
      return env;
    };
    const held = mk(true); held.refreshCombo();
    expect(calls).toEqual([['invalidate', 'the shown set changed']]); expect(held.comboMask).toBe(15);
    calls.length = 0;
    const free = mk(false); free.refreshCombo();
    expect(calls.map(c => c[0])).toEqual(['request']); expect(free.comboMask).toBe(7);
  });
  it('hideTick does not start the hidden-state rebuild while the rest alpha holds bytes', () => {
    const text = fn('  hideTick=(vis,sh)=>{', '  // once per frame (before the render): the rebuild\'s next step');
    const calls = [];
    const mk = hold => {
      const t = { rb: { hideValid: () => false, contentHide: null, requestHide: () => calls.push('requestHide') }, rest: { inst: { holding: hold, invalidate: () => calls.push('invalidate') } } };
      const env = { material: { uniforms: { distInCls: { value: 1 }, hideVMode: { value: 5 } } }, comboT: t, hideCur: () => [1], parts: [], bodyCutDraws: () => false, hideBitsOn: () => true, hideBitsSame: () => false, getRb: tt => tt.rb, partHideLoose: () => false, restHolds: tt => !!(tt && tt.rest && tt.rest.inst.holding), restNoteChange: (tt, why) => tt.rest.inst.invalidate(why) };
      new Function('env', 'with(env){' + text + ';env.hideTick=hideTick}')(env);
      return env;
    };
    mk(true).hideTick(15, 15); expect(calls).toEqual(['invalidate']);
    calls.length = 0; mk(false).hideTick(15, 15); expect(calls).toEqual(['requestHide']);
  });
});

describe('vr-view.js: places that are only text-matched (not executed: they sit inside the session closure)', () => {
  it('the dedicated tick asks the state machine first and keeps the snapshot of the frame drawn', () => {
    expect(viewText).toContain('if(restTick(u))return;');
    expect(viewText).toContain('if(comboT&&restHolds(comboT))restSnapTake(u,comboT);');
  });
  it('the field key waits for the original bytes', () => {
    expect(viewText).toMatch(/if\(key!==scS\.want&&scS\.want&&restHolds\(t\)\)\{restNoteChange\(t,'the other slots of the field changed'\);key=scS\.want\}/);
  });
  it('a part is taken out, all targets are taken out and the child index is bound only after the original bytes are back', () => {
    expect(viewText).toContain("await restDrainAll('a part is taken out');");
    expect(viewText).toContain("await restDrainAll('every target is taken out');");
    expect(viewText).toContain("await restDrainAll('the child index changes');");
  });
  it('the session data release and the session end drop the instances (the shared CPU array is never written)', () => {
    expect(viewText).toContain('restDisposeAll(); // the rest alpha: dropped');
    expect(viewText).toContain('uploadBytes:(z0,z1,bytes)=>uploadComboBytes(t,z0,z1,bytes)');
    expect(viewText).not.toMatch(/restOrigAlphaInto|image\.data\[|image\.data\.set/);
    expect(viewText).toContain('comboT?.combo?.dispose();restDisposeAll();');
  });
  it('REST_MS is half a second and the reserve is at least 16 voxels', () => {
    expect(REST_MS).toBe(500); expect(REST_RESERVE).toBeGreaterThanOrEqual(16); expect(REST_HOLD_SLACK).toBeGreaterThan(0);
    expect(alphaOf).toBeTypeOf('function'); expect(comboWorkerMain).toBeTypeOf('function');
  });
});
