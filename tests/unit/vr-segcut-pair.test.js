import { describe, it, expect } from 'vitest';
import { segCutFieldBytes, segCutFieldPair, segCutOverlapBytes, segCutFieldFresh, segCutPairSlots, createSegCutField } from '../../docs/vr-segcut-field.js';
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
    expect(names.sort()).toEqual(['c4', 'd0', 'd1', 'd2', 'd3', 'ins']); // ins: the inside bits of every stored channel (the overlap seeds)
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
function makeVolume(rnd, overlap = false) { // overlap: the slots may share a voxel (every slot keeps its own bytes: several are inside at once)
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
      if (overlap) { /* every slot as its own field says */ } else if (s === top && best >= 0) { if (b < 128) b = 128; } else if (b > 127) b = 127;
      cls[i * 4 + s] = b;
    }
  }
  const dist = [0, 1, 2, 3].map(s => { const inside = new Uint8Array(NN); for (let i = 0; i < NN; i++) inside[i] = cls[i * 4 + s] >= 128 ? 1 : 0; return euclideanDistanceBytes(inside, DIMS, null); });
  return { cls, dist, c4: Uint8Array.from({ length: NN }, (_, i) => cls[i * 4 + 3]) };
}
function overlapOf(volume, shown, a, b, drop, built) { // what the worker does: the inside bits of the stored channels (the main thread's `ins` feed) and the overlap field of the shown set the field is built for
  const ins = new Uint8Array(NN); let sh = (1 << a) | (1 << b);
  for (let s = 0; s < 4; s++) if (built === 'all' || (shown[s] && s !== drop)) sh |= 1 << s;
  for (let i = 0; i < NN; i++) { let v = 0; for (let s = 0; s < 4; s++) if (volume.cls[i * 4 + s] >= 128) v |= 1 << s; ins[i] = v; }
  return segCutOverlapBytes(ins, 1 << a, 1 << b, sh, DIMS);
}
function makeScene(rnd, volume, built = null) { // built: the shown set the field was made for when it is not the current one (the old field still bound while a switch is under way): 'all' = every slot (a superset), 'fewer' = one slot less than shown
  const slots = [0, 1, 2, 3], shuffled = slots.slice().sort(() => rnd() - 0.5), a = shuffled[0], b = shuffled[1];
  const shown = slots.map(s => s === a || s === b || rnd() < 0.7);
  const nP = 2 + Math.floor(rnd() * 3), targets = [a, b]; while (targets.length < nP) targets.push(rnd() < 0.5 ? a : b);
  targets.sort(() => rnd() - 0.5);
  const planes = targets.map(slot => ({ slot, n: norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), p: [0, 1, 2].map(() => N * (0.25 + 0.5 * rnd())) }));
  const drop = built === 'fewer' ? slots.find(s => shown[s] && s !== a && s !== b) : -1;
  const others = slots.filter(s => (built === 'all' ? true : shown[s] && s !== drop) && s !== a && s !== b).map(s => volume.dist[s]);
  const alpha = new Uint8Array(NN); for (let i = 0; i < NN; i++) { let m = 255; for (const s of slots) if (shown[s] && volume.dist[s][i] < m) m = volume.dist[s][i]; alpha[i] = m; }
  return { a: targets[0], b: targets.find(s => s !== targets[0]), shown, planes, alpha, pair: segCutFieldPair(volume.dist[targets[0]], volume.dist[targets.find(s => s !== targets[0])], others, volume.c4, overlapOf(volume, shown, targets[0], targets.find(s => s !== targets[0]), drop, built)), built, drop, volume };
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
  const buf = [0, 0, 0, 0], one = [0]; let k = 0, bad = 0, jumps = 0, land = -1;
  const jkA = 1;
  while (true) {
    const t = R.t0 + k * STEP; if (t > R.endT) break;
    const cA = t < R.cutS || t > R.cutE, cB = t < R.cutS2 || t > R.cutE2;
    let dd;
    if (cA || cB) {
      tri(sc.pair.pack, 4, posAt(R, t), buf);
      if (mut === 'noField') buf.fill(0); // the dummy field (nothing bound): no jump on the cut side
      dd = mut === 'allBoth' ? buf[2] : mut === 'swap' ? (cA ? (cB ? buf[2] : buf[1]) : buf[0]) : cA ? (cB ? buf[2] : buf[0]) : buf[1];
      let sB = 1e30; if (R.cutS > t) sB = R.cutS; if (R.cutS2 > t) sB = Math.min(sB, R.cutS2);
      if (mut !== 'noStop' && dd >= 2.7) dd = Math.min(dd, 1.8 + (sB - t) / jkA);
    } else { tri(sc.alpha, 1, posAt(R, t), one); dd = one[0]; }
    if (mut !== 'noCross' && dd >= 2.7 && (t >= R.cutS && t - STEP < R.cutS || t >= R.cutS2 && t - STEP < R.cutS2)) dd = 0; // the first sample the kept side of a target has after its plane: no jump (the shader's line under VRL_CUT_PAIR)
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
    if (candAt(sc, R, k) >= 0) { land = k; break; }
    k++;
  }
  return { bad, jumps, land };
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

// ---- the same, against the OLD rule: the first sample that survives the cut (the sample-by-sample march, no jump) is compared with the sample the jumping march lands on ----
// (not the tissue class before the cut: a sample of a cut slot is not a hit, so the first sample that is kept is what the march shows). Strict: every landing equals the old rule's, whatever the kind of ray
// (a landing after a cut-face entry, a slot overlap, a field of another shown set are all counted).
function baselineLand(sc, R) { for (let k = 0; R.t0 + k * STEP <= R.endT; k++) if (candAt(sc, R, k) >= 0) return k; return -1; }
// what the host binds (segCutFieldUse with `fresh`, segCutFieldFresh): a field built for fewer shown slots than are shown now is not bound (the dummy: single steps on the cut side)
const hostMut = (sc, mut) => mut || (segCutFieldFresh({ src: { k: 1 }, mask: builtMask(sc) }, { src: { k: 1 }, mask: shownMask(sc) }) ? null : 'noField');
const shownMask = sc => sc.shown.reduce((m, v, s) => v && s !== sc.a && s !== sc.b ? m | 1 << s : m, 0);
const builtMask = sc => sc.built === 'all' ? 15 : shownMask(sc) & ~(sc.drop >= 0 ? 1 << sc.drop : 0);
describe('the pair rule lands on the first sample the cut keeps (old rule = every sample)', () => {
  const scenes = 36, raysPer = 30, run = (overlap, built, mut = null, seed0 = 2000, blocks = 14, guard = true) => {
    const T = { rays: 0, jumps: 0, hits: 0, diff: 0, stale: 0 };
    for (let b = 0; b < blocks; b++) for (let s = 0; s < scenes; s++) {
      const rnd = prng(seed0 + b * 100 + s), vol = makeVolume(rnd, overlap), sc = makeScene(rnd, vol, built), m = guard ? hostMut(sc, mut) : mut;
      if (m === 'noField') T.stale++;
      for (let r = 0; r < raysPer; r++) {
        const R = makeRay(rnd, sc); if (!R) continue;
        const want = baselineLand(sc, R), v = violations(sc, R, m);
        T.rays++; T.jumps += v.jumps; if (want >= 0) T.hits++;
        if (v.land !== want) T.diff++;
      }
    }
    return T;
  };
  it('every landing equals the old rule: slots that do not overlap, slots that overlap, a field made for more slots than are shown (a superset), a field made for fewer (not bound: single steps) - 50000 rays and more', () => {
    const all = { rays: 0, jumps: 0, hits: 0, diff: 0, stale: 0 };
    for (const [overlap, built, seed] of [[false, null, 2000], [true, null, 3000], [false, 'all', 4000], [true, 'all', 4500], [false, 'fewer', 5000], [true, 'fewer', 5500], [true, null, 8000], [false, null, 7000]]) {
      const T = run(overlap, built, null, seed, 7);
      expect(T.diff, JSON.stringify({ overlap, built, seed })).toBe(0);
      for (const k of Object.keys(all)) all[k] += T[k];
    }
    expect(all.rays).toBeGreaterThan(50000);
    expect(all.jumps).toBeGreaterThan(10000);
    expect(all.hits).toBeGreaterThan(25000);
    expect(all.stale).toBeGreaterThan(50); // scenes where the field in hand was not the one for the shown set
  }, 240000);
  it('a field made for fewer slots than are shown is not safe if it were bound: rays do land elsewhere (why the host binds a field only when it is fresh: segCutFieldFresh)', () => {
    const T = run(false, 'fewer', null, 5000, 6, false);
    expect(T.diff).toBeGreaterThan(0);
  }, 120000);
  it('the comparison can see broken rules: no stop at the plane, the both-cut plane everywhere, R and G swapped, no pause after a plane is crossed', () => {
    for (const mut of ['noStop', 'allBoth', 'swap', 'noCross']) expect(run(false, null, mut, 2000, 6).diff, mut).toBeGreaterThan(0);
  }, 240000);
  it('without the overlap seeds the overlapping data lands elsewhere (the overlap field is what makes it equal)', () => {
    let diff = 0;
    for (let b = 0; b < 12; b++) for (let s = 0; s < 36; s++) {
      const rnd = prng(3000 + b * 100 + s), vol = makeVolume(rnd, true), sc = makeScene(rnd, vol, null);
      const bare = { ...sc, pair: segCutFieldPair(vol.dist[sc.a], vol.dist[sc.b], [0, 1, 2, 3].filter(x => sc.shown[x] && x !== sc.a && x !== sc.b).map(x => vol.dist[x]), vol.c4) };
      for (let r = 0; r < 30; r++) { const R = makeRay(rnd, bare); if (R && violations(bare, R, null).land !== baselineLand(bare, R)) diff++; }
    }
    expect(diff).toBeGreaterThan(0);
  }, 120000);
});

describe('segCutOverlapBytes / segCutFieldFresh', () => {
  const dims = [6, 1, 1];
  it('seeds only where a target and another shown slot are inside at once; none: null', () => {
    const ins = Uint8Array.from([0b0001, 0b0011, 0b0010, 0b0100, 0b0101, 0b1100]);
    expect(segCutOverlapBytes(ins, 0b0001, 0b0010, 0b0111, dims)).not.toBe(null); // voxel 1: A and B; voxel 4: A and slot 2
    expect(segCutOverlapBytes(ins, 0b0001, 0b0010, 0b0001 | 0b0010, dims)).not.toBe(null); // A and B together still count
    expect(segCutOverlapBytes(Uint8Array.from([1, 2, 4, 8, 4, 8]), 0b0001, 0b0010, 15, dims)).toBe(null); // every voxel one tissue
    expect(segCutOverlapBytes(Uint8Array.from([0b0101, 0b1100, 0, 0, 0, 0]), 0b0001, 0b0010, 0b0011, dims)).toBe(null); // the other slots are not shown: no overlap
    expect(segCutOverlapBytes(Uint8Array.from([0b1100, 0b1100, 0, 0, 0, 0]), 0b0001, 0b0010, 15, dims)).toBe(null); // two other slots overlap, no target in it
  });
  it('the field of the set is 0 on its boundary and grows away from it', () => {
    const ins = new Uint8Array(40).fill(0), d = [40, 1, 1];
    for (let i = 10; i < 30; i++) ins[i] = 0b0101; // A and slot 2 over 20 voxels
    const f = segCutOverlapBytes(ins, 1, 2, 7, d);
    expect(f[10]).toBe(0); expect(f[29]).toBe(0); expect(f[0]).toBeGreaterThan(5); expect(f[19]).toBeGreaterThan(3);
  });
  const src = { cls: {}, dist: {}, kids: null, slot: 0, pair: 1, dims: [2, 2, 2], rb: {} };
  it('fresh = the same inputs and every shown slot in the built mask', () => {
    expect(segCutFieldFresh({ src, mask: 0b1100 }, { src: { ...src }, mask: 0b1100 })).toBe(true);
    expect(segCutFieldFresh({ src, mask: 0b1110 }, { src: { ...src }, mask: 0b1100 })).toBe(true); // more slots built than shown: only shorter jumps
    expect(segCutFieldFresh({ src, mask: 0b0100 }, { src: { ...src }, mask: 0b1100 })).toBe(false); // a slot shown that the field has not
    for (const k of Object.keys(src)) expect(segCutFieldFresh({ src, mask: 15 }, { src: { ...src, [k]: k === 'slot' || k === 'pair' ? 3 : {} }, mask: 0 }), k).toBe(false);
    expect(segCutFieldFresh(null, { src, mask: 0 })).toBe(false);
    expect(segCutFieldFresh({ src, mask: 15 }, null)).toBe(false);
  });
});
