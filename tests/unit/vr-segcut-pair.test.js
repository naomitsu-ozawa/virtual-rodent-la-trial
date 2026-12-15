import { describe, it, expect } from 'vitest';
import { segCutFieldBytes, segCutFieldPair, segCutPairSlots, createSegCutField } from '../../docs/vr-segcut-field.js';
import { euclideanDistanceBytes } from '../../docs/distance-field.js';

// The pair form of the selective section (VRL_SEGCUT_DUAL): two separate targets A and B, four stored segments. One RGBA8 field texel = R: A cut / B kept, G: B cut / A kept, B: both cut, A: the fourth segment's byte.
const prng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const bytes = (rnd, n) => Uint8Array.from({ length: n }, () => Math.floor(rnd() * 256));

describe('segCutPairSlots', () => {
  const chan = [0, 1, 2, 3], all = 15;
  it('exactly two shown targets: a = the first, b = the other, whatever the number of sections', () => {
    expect(segCutPairSlots([1, 3], all, chan)).toEqual({ a: 1, b: 3 });
    expect(segCutPairSlots([3, 1, 3, 1], all, chan)).toEqual({ a: 3, b: 1 });
    expect(segCutPairSlots([0, 0, 2], all, chan)).toEqual({ a: 0, b: 2 });
  });
  it('one target, three or more targets: no pair form', () => {
    expect(segCutPairSlots([1, 1], all, chan)).toBe(null);
    expect(segCutPairSlots([1], all, chan)).toBe(null);
    expect(segCutPairSlots([0, 1, 2], all, chan)).toBe(null);
    expect(segCutPairSlots([], all, chan)).toBe(null);
  });
  it('a target that is not drawn, not stored or not a slot is left out', () => {
    expect(segCutPairSlots([0, 1, 2], 0b0011, chan)).toEqual({ a: 0, b: 1 }); // slot 2 not drawn
    expect(segCutPairSlots([0, 1], 0b0001, chan)).toBe(null); // only one drawn
    expect(segCutPairSlots([0, 1, 3], all, [0, 1, 2, -1])).toEqual({ a: 0, b: 1 }); // slot 3 not stored
    expect(segCutPairSlots([-1, 2, 3], all, chan)).toEqual({ a: 2, b: 3 }); // -1: no slot of this data
    expect(segCutPairSlots([4, 0, 1], all, chan)).toEqual({ a: 0, b: 1 });
  });
});

describe('segCutFieldPair', () => {
  const n = 500;
  it('each plane is the field of the shown slots the cut leaves: R = but A, G = but B, B = but A and B, A = the fourth segment', () => {
    const rnd = prng(7), dA = bytes(rnd, n), dB = bytes(rnd, n), o1 = bytes(rnd, n), o2 = bytes(rnd, n), c4 = bytes(rnd, n);
    for (const others of [[], [o1], [o1, o2]]) {
      const { bytes: r, pack } = segCutFieldPair(dA, dB, others, c4);
      expect(pack.length).toBe(n * 4);
      const dims = [n, 1, 1], ref = (...ds) => segCutFieldBytes(null, null, ds, dims);
      const rA = ref(...others, dB), rB = ref(...others, dA), rAB = ref(...others);
      for (let i = 0; i < n; i++) expect([pack[4 * i], pack[4 * i + 1], pack[4 * i + 2], pack[4 * i + 3]]).toEqual([rA[i], rB[i], rAB[i], c4[i]]);
      expect(Array.from(r)).toEqual(Array.from(rA)); // the bytes the cut-side creep bits are built from = the field of A with B kept (the one-target field of A)
    }
  });
  it('with no other slot the both-cut plane is 255; inputs untouched', () => {
    const dA = Uint8Array.from([5, 200]), dB = Uint8Array.from([9, 3]), c4 = Uint8Array.from([1, 2]), copy = Array.from(dA);
    const { pack } = segCutFieldPair(dA, dB, [], c4);
    expect(Array.from(pack)).toEqual([9, 5, 255, 1, 3, 200, 255, 2]);
    expect(Array.from(dA)).toEqual(copy);
  });
});

describe('createSegCutField with a pair', () => {
  const run = ({ chan, C, kids = null, pairSlot = 1, slot = 0 }) => {
    const dims = [2, 2, 2], n = 8, posts = [], data = new Uint8Array(n * C);
    for (let i = 0; i < n; i++) data[i * C + 3 % C] = 100 + i;
    const port = { gen: 1, ready: () => true, post: m => { posts.push(m); return true; } };
    const f = createSegCutField({ cls: { data, C }, dist: { data: new Uint8Array(n * C), C }, chan, slot, pairSlot, kidsRg: kids, dims, port, now: () => 0, budgetMs: 1 });
    f.request(0b1111);
    for (let k = 0; k < 20 && !posts.some(m => m.t === 'scbuild'); k++) f.tick();
    return { posts, f, n };
  };
  it('feeds the distance bytes of every stored slot (A too) and c4, not soft; the build carries both channels and the others', () => {
    const { posts, f } = run({ chan: [0, 1, 2, 3], C: 4 });
    const names = posts.filter(m => m.t === 'scslab').map(m => m.name);
    expect(names.sort()).toEqual(['c4', 'd0', 'd1', 'd2', 'd3']);
    const b = posts.find(m => m.t === 'scbuild');
    expect(b.pair).toEqual({ a: 0, b: 1 });
    expect(b.chans).toEqual([2, 3]); // the shown slots but A and B
    expect(b.pack).toBe(true);
    expect(f.pair).toBe(1);
  });
  it('the channel indexes follow cls.chan (slot -> stored channel)', () => {
    const { posts } = run({ chan: [2, 3, 0, 1], C: 4, slot: 1, pairSlot: 3 });
    const b = posts.find(m => m.t === 'scbuild');
    expect(b.pair).toEqual({ a: 3, b: 1 });
    expect(b.chans).toEqual([2, 0]);
  });
  it('three stored segments, a child index, a missing / equal second slot: the one-target form', () => {
    for (const o of [{ chan: [0, 1, 2, -1], C: 4 }, { chan: [0, 1, 2, 3], C: 4, kids: new Uint8Array(8) }, { chan: [0, 1, 2, 3], C: 4, pairSlot: -1 }, { chan: [0, 1, 2, 3], C: 4, pairSlot: 0 }]) {
      const { posts, f } = run(o);
      const b = posts.find(m => m.t === 'scbuild');
      expect(b.pair).toBe(undefined);
      expect(f.pair).toBe(-1);
      expect(posts.some(m => m.t === 'scslab' && m.name === 'soft')).toBe(true);
    }
  });
});

// ---- the rule: a CPU model of the shader's cut-side jump with the pair field (the lines of the VRL_CUT_PAIR code), against the sample-by-sample baseline ----
// A jump from sample k lands k + m steps on; a violation = a sample it skips is a hit candidate (the first shown slot inside, not cut by its plane) that ENTERS a tissue (the first inside slot changed against the sample before).
const N = 20, DIMS = [N, N, N], NN = N * N * N, STEP = 0.85;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function tri(data, C, p, out) {
  const f = [0, 1, 2].map(a => Math.floor(p[a])), w = [0, 1, 2].map(a => p[a] - f[a]);
  const ix = (a, d) => clamp(f[a] + d, 0, N - 1);
  for (let k = 0; k < C; k++) out[k] = 0;
  for (let dz = 0; dz < 2; dz++) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
    const wt = (dx ? w[0] : 1 - w[0]) * (dy ? w[1] : 1 - w[1]) * (dz ? w[2] : 1 - w[2]), i = ((ix(2, dz) * N + ix(1, dy)) * N + ix(0, dx)) * C;
    for (let k = 0; k < C; k++) out[k] += data[i + k] * wt;
  }
}
function makeVolume(rnd) {
  const cls = new Uint8Array(NN * 4), kGain = [8, 25, 60][Math.floor(rnd() * 3)];
  const prims = [0, 1, 2, 3].map(() => Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => ({ c: [3 + rnd() * (N - 6), 3 + rnd() * (N - 6), 3 + rnd() * (N - 6)], r: 2 + rnd() * 5, th: 1 + rnd() * 3, shell: rnd() < 0.5 })));
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (z * N + y) * N + x, g = [];
    let best = -1e9, top = -1;
    for (let s = 0; s < 4; s++) {
      let m = -1e9;
      for (const p of prims[s]) { const d = Math.hypot(x - p.c[0], y - p.c[1], z - p.c[2]), v = p.shell ? p.th / 2 - Math.abs(d - p.r) : p.r - d; if (v > m) m = v; }
      g[s] = m; if (m > best) { best = m; top = s; }
    }
    for (let s = 0; s < 4; s++) { // one tissue a voxel (the slots do not overlap)
      let b = clamp(Math.round(127.5 + kGain * g[s]), 0, 255);
      if (s === top && best >= 0) { if (b < 128) b = 128; } else if (b > 127) b = 127;
      cls[i * 4 + s] = b;
    }
  }
  const dist = [0, 1, 2, 3].map(s => { const inside = new Uint8Array(NN); for (let i = 0; i < NN; i++) inside[i] = cls[i * 4 + s] >= 128 ? 1 : 0; return euclideanDistanceBytes(inside, DIMS, null); });
  return { cls, dist, c4: Uint8Array.from({ length: NN }, (_, i) => cls[i * 4 + 3]) };
}
function makeScene(rnd, volume) {
  const slots = [0, 1, 2, 3], shuffled = slots.slice().sort(() => rnd() - 0.5), a = shuffled[0], b = shuffled[1];
  const shown = slots.map(s => s === a || s === b || rnd() < 0.7);
  const nP = 2 + Math.floor(rnd() * 3), targets = [a, b]; while (targets.length < nP) targets.push(rnd() < 0.5 ? a : b);
  targets.sort(() => rnd() - 0.5);
  const planes = targets.map(slot => ({ slot, n: norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), p: [0, 1, 2].map(() => N * (0.25 + 0.5 * rnd())) }));
  const others = slots.filter(s => shown[s] && s !== a && s !== b).map(s => volume.dist[s]);
  const alpha = new Uint8Array(NN); for (let i = 0; i < NN; i++) { let m = 255; for (const s of slots) if (shown[s] && volume.dist[s][i] < m) m = volume.dist[s][i]; alpha[i] = m; }
  return { a: targets[0], b: targets.find(s => s !== targets[0]), shown, planes, alpha, pair: segCutFieldPair(volume.dist[targets[0]], volume.dist[targets.find(s => s !== targets[0])], others, volume.c4), volume };
}
function makeRay(rnd, sc) {
  const u = norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), D = N * 2, tgt = [0, 1, 2].map(() => N * (0.15 + 0.7 * rnd())), o = u.map(x => N / 2 + x * D), dir = norm([tgt[0] - o[0], tgt[1] - o[1], tgt[2] - o[2]]);
  let tn = -1e30, tf = 1e30;
  for (let ax = 0; ax < 3; ax++) { const t1 = (0 - o[ax]) / dir[ax], t2 = (N - o[ax]) / dir[ax]; tn = Math.max(tn, Math.min(t1, t2)); tf = Math.min(tf, Math.max(t1, t2)); }
  if (tn > tf) return null;
  const sgS = [-1e30, -1e30, -1e30, -1e30], sgE = [1e30, 1e30, 1e30, 1e30];
  for (const pl of sc.planes) { // the shader's arithmetic for a dedicated plane
    const side = dot(pl.n, o) - dot(pl.n, pl.p), slope = dot(pl.n, dir); let lo = -1e30, hi = 1e30;
    if (Math.abs(slope) > 1e-8) { const cr = -side / slope; if (slope > 0) lo = cr; else hi = cr; } else if (side < 0) lo = 1e30;
    sgS[pl.slot] = Math.max(sgS[pl.slot], lo); sgE[pl.slot] = Math.min(sgE[pl.slot], hi);
  }
  return { o, dir, t0: tn, endT: tf, faceT: tn, sgS, sgE, cutS: sgS[sc.a], cutE: sgE[sc.a], cutS2: sgS[sc.b], cutE2: sgE[sc.b] };
}
const posAt = (R, t) => [0, 1, 2].map(a => clamp((R.o[a] + R.dir[a] * t) / N, 0, 0.999999) * N - 0.5); // texel coordinates of the sample (the shader's clamp(tcO + tcD * t))
function rawAt(sc, R, t) { const v = [0, 0, 0, 0]; tri(sc.volume.cls, 4, posAt(R, t), v); for (let s = 0; s < 4; s++) if (sc.shown[s] && v[s] >= 127.5) return s; return -1; }
function candAt(sc, R, k) { const t = R.t0 + k * STEP, s = rawAt(sc, R, t); return s >= 0 && (t < R.sgS[s] || t > R.sgE[s]) ? -1 : s; }
function violations(sc, R, mut) { // march with the pair rule; count the jumps that skip an entering candidate
  const buf = [0, 0, 0, 0], one = [0]; let k = 0, bad = 0, jumps = 0;
  const jkA = 1;
  while (true) {
    const t = R.t0 + k * STEP; if (t > R.endT) break;
    const cA = t < R.cutS || t > R.cutE, cB = t < R.cutS2 || t > R.cutE2;
    let dd;
    if (cA || cB) {
      tri(sc.pair.pack, 4, posAt(R, t), buf);
      dd = mut === 'allBoth' ? buf[2] : mut === 'swap' ? (cA ? (cB ? buf[2] : buf[1]) : buf[0]) : cA ? (cB ? buf[2] : buf[0]) : buf[1];
      let sB = 1e30; if (R.cutS > t) sB = R.cutS; if (R.cutS2 > t) sB = Math.min(sB, R.cutS2);
      if (mut !== 'noStop' && dd >= 2.7) dd = Math.min(dd, 1.8 + (sB - t) / jkA);
    } else { tri(sc.alpha, 1, posAt(R, t), one); dd = one[0]; }
    if (dd >= 2.7 && t <= R.faceT && rawAt(sc, R, t) >= 0) dd = 0; // the entry sample inside a shown slot: no jump
    if (dd >= 2.7) {
      const m = Math.max(1, Math.floor((dd - 1.8) * jkA / STEP)); jumps++;
      for (let j = 0; j < m; j++) {
        const kk = k + j; if (R.t0 + kk * STEP > R.endT) break;
        const c = candAt(sc, R, kk); if (c < 0) continue;
        if (kk === 0 ? true : rawAt(sc, R, R.t0 + (kk - 1) * STEP) !== c) { bad++; break; }
      }
      k += m; continue;
    }
    if (candAt(sc, R, k) >= 0) break;
    k++;
  }
  return { bad, jumps };
}

describe('the pair rule never jumps over a surface (CPU model of the shader, baseline = every sample)', () => {
  const scenes = 36, raysPer = 30, run = mut => {
    const T = { rays: 0, jumps: 0, badRays: 0 };
    for (let s = 0; s < scenes; s++) {
      const rnd = prng(1000 + s), vol = makeVolume(rnd), sc = makeScene(rnd, vol);
      for (let r = 0; r < raysPer; r++) {
        const R = makeRay(rnd, sc); if (!R) continue;
        const v = violations(sc, R, mut); T.rays++; T.jumps += v.jumps; if (v.bad) T.badRays++;
      }
    }
    return T;
  };
  it('no violation', () => {
    const T = run(null);
    expect(T.rays).toBeGreaterThan(500);
    expect(T.jumps).toBeGreaterThan(500);
    expect(T.badRays).toBe(0);
  });
  it('broken rules are caught (the test can see a violation): no stop at the plane, the both-cut plane everywhere, R and G swapped', () => {
    for (const mut of ['noStop', 'allBoth', 'swap']) expect(run(mut).badRays, mut).toBeGreaterThan(0);
  });
});
