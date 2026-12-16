import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { mk, dot3, oldRay, oldCutAt, oldFace, oldSlices, laneRay, laneCutAt, laneFace, laneSlice, laneInsert, unit } from '../helpers/segcut-rules.js';

// The dedicated-section program used to come in fixed-plane-count forms (a compile-time plane count 1..4, a shared interval for planes on one target, a per-ray tissue test of the crossings, a one-plane
// "plain" form with an exit fill). They are folded into the four-lane program: the same light handling is decided per ray from the lanes' values (visOn / segVis, solo, exitCt, the end-of-ray cut) in main().
// FIXED = the rules of those forms written as the shader had them (every function below mirrors the text of the fragment shader before the fold); LANE = the rule of the program now.
// Both are run through the same march (the events loop of the shader: slices up to t + step, then the cut face, then the sample) on random rays. What must be the same: every slice and cut face that
// has an effect (order, position, the slot of a face), every sample that can contribute (position, which slots are kept), the hit-stage resets and the exit-fill flag.

const BIG = 1e30, DL = 0.01, ACC_STOP = 0.99;

function tissueOf(seed, target) { // the slot found at a crossing: a function of its position only (both rules read the same positions)
  return x => { const h = Math.imul(((Math.round(x * 1e6) | 0) ^ seed) | 0, 2654435761) >>> 0, u = (h % 1000) / 1000; return u < 0.45 ? target : u < 0.52 ? -1 : Math.floor(u * 4) % 4; };
}

function scene(r, cls, opts = {}) {
  const pick = n => Math.floor(r() * n);
  let dir = unit([r() - 0.5, r() - 0.5, r() - 0.5]); const axis = r() < 0.12; if (axis) dir = [0, 0, 1];
  const o = [(r() - 0.5) * 4, (r() - 0.5) * 4, (r() - 0.5) * 4];
  let step0 = null;
  const n = cls === 'solo' ? 1 : 2 + pick(3), g0 = 1 + pick(4), groups = [];
  for (let i = 0; i < n; i++) groups.push(cls === 'diff' ? 1 + pick(4) : g0);
  if (cls === 'diff' && groups.every(g => g === groups[0])) groups[1] = 1 + groups[0] % 4;
  const planes = groups.map(g => {
    let nn = unit([r() - 0.5, r() - 0.5, r() - 0.5]); const w = (r() - 0.5) * 2, u = r();
    if (u < 0.2) { // parallel to the ray (exactly with an axis ray) or nearly
      const rv = unit([r() - 0.5, r() - 0.5, r() - 0.5]), p = unit([dir[1] * rv[2] - dir[2] * rv[1], dir[2] * rv[0] - dir[0] * rv[2], dir[0] * rv[1] - dir[1] * rv[0]]);
      const e = u < 0.1 ? 0 : (r() < 0.5 ? -1 : 1) * (2e-9 + r() * 6e-8);
      nn = axis && u < 0.1 ? [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]][pick(4)] : unit([p[0] + e * dir[0], p[1] + e * dir[1], p[2] + e * dir[2]]);
    }
    return { n: nn, w, g };
  });
  if (n >= 2 && r() < 0.2) { const a = planes[0], b = planes[1]; b.n = a.n.map(x => -x); b.w = -a.w + (r() < 0.5 ? 0.4 : -0.4) * r(); if (r() < 0.3) b.w = -a.w; } // two planes facing each other
  if (n >= 2 && r() < 0.15) { const a = planes[0], b = planes[1], sl = Math.abs(dot3(a.n, dir)), step = 0.01 + r() * 0.04; b.n = a.n.map(x => -x); b.w = -a.w + (r() < 0.5 ? 1 : -1) * step * (0.1 + r() * 1.6) * sl; step0 = step;
    if (cls === 'diff') { if (n < 3) step0 = null; else { b.g = a.g; if (planes.every(p => p.g === a.g)) planes[2].g = 1 + a.g % 4; } } } // a slab thinner than a step
  if (n >= 2 && r() < 0.08) { planes[1].n = [...planes[0].n]; planes[1].w = planes[0].w; } // the same plane twice
  groups.splice(0, groups.length, ...planes.map(p => p.g));
  let shown = 1 + pick(15); if (r() < 0.85) shown |= 1 << (groups[0] - 1);
  if (opts.shownPlaned) shown = groups.reduce((m, g) => m | 1 << (g - 1), 0); // every shown slot has a plane: the end-of-ray cut applies
  const slot = groups.map(g => g - 1).find(s => (shown >> s) & 1); // the host: the first plane whose parent is shown
  if (slot === undefined) return null;
  const t0 = r(), len = r() * 3, step = step0 ?? 0.01 + r() * 0.04;
  const base = tissueOf(pick(1e9), groups[pick(n)] - 1), slotOf = x => { const v = base(x); return v >= 0 && ((shown >> v) & 1) ? v : -1; }; // segmentIndexAt: a shown slot, or none
  return { planes, groups, o, dir, shown, segCutMask: 1 << slot, slotOf, t0, endT0: t0 + len, step,
    capOn: r() < 0.8, sliceOpacity: [0, 0.4, 0.75, 1][pick(4)], exitFlags: r() < 0.75, resetOK: r() < 0.8, plain: r() < 0.6, hit: r() < 0.7, hitT: t0 + r() * len, hitFrac: r() };
}

// the march: one loop for both rules, the rules differ in the hooks (what the shader does at a slice, at a cut face, at the next face)
function march(sc, st, S, Q, H, face) {
  const events = [], samples = []; let { t, endT, capT, capPlane, sgNT, sgNP } = S, acc = 0, hit = null, endMod = endT;
  const step = sc.step, dl = DL * step;
  for (let iter = 0; iter < 4096; iter++) {
    if (t > endT || acc > ACC_STOP) break;
    while (Q.has() && Q.head() <= t + step) {
      const sa = Q.take(), v = H.slice(sa);
      if (v) { events.push('s' + sa); acc += (1 - acc) * sc.sliceOpacity; }
      if (H.exitCt && t < sa && acc > ACC_STOP) { acc = -acc; endT = Math.min(endT, t + step); }
    }
    if (capT < 0 && sgNT >= 0) { if (sc.capOn && sgNT <= endT) { capT = sgNT; capPlane = sgNP; } sgNT = -1; }
    if (!(capT >= 0 && t < capT) && capT >= 0) {
      const capAt = capT; let ci = H.capCi(capAt, capPlane); capT = -1;
      ci = H.recheck(ci, capAt, capPlane);
      if (H.nextFace) { const [ft, pi] = face(capAt + dl); sgNT = pi >= 0 ? ft : -1; sgNP = pi; }
      if (ci >= 0) { events.push('c' + capAt + ':' + ci + ':' + capPlane); acc += (1 - acc) * 1; t += step; continue; }
    }
    let kept = 0; for (let s = 0; s < 4; s++) if (((sc.shown >> s) & 1) && !H.cutAt(s, t)) kept |= 1 << s;
    if (kept) { samples.push(t + ':' + kept); if (sc.hit && t >= sc.hitT && !hit) { hit = { hi: t - sc.hitFrac * step }; break; } }
    t += step;
  }
  return { events, samples, hit, acc, endT, Q };
}

// ---------------------------------------------------------------- FIXED: the forms of the program as they were
function fixedRun(sc, cls) {
  const N = sc.planes.length, st = oldRay(sc.planes, sc.o, sc.dir, sc.segCutMask), step = sc.step, dl = DL * step;
  const shared = cls === 'same', plain1 = cls === 'solo' && sc.plain; // LIMIT >= 2 on one target = SHARED_INTERVAL + VISIBLE_CUTS; LIMIT 1 on the opaque combined program of a set without results = SINGLE_PLAIN_CUT
  const cutAt = (s, tt) => oldCutAt(st, s, tt, [0, 0, 0], 0, 0, false);
  let t = sc.t0, endT = sc.endT0, capT = -1, capPlane = -1, sgNT = -1, sgNP = -1;
  const sgT0 = t;
  if (shared) { // advance only if no other visible slot can contribute before cutS; past cutE every sample of the only shown slot is cut
    let onlyTarget = true; for (let s = 0; s < 4; s++) if (((sc.shown >> s) & 1) && ((sc.segCutMask >> s) & 1) === 0) onlyTarget = false;
    if (onlyTarget && st.cutS < 1e29 && st.cutS > t) { t = st.cutS; if (t > endT + 1e-6) return { discard: true }; }
    if (onlyTarget && st.cutE + step < endT) endT = st.cutE + step;
  } else if (st.sgOn) {
    let ts = 1e30; for (let s = 0; s < 4; s++) if ((sc.shown >> s) & 1) ts = Math.min(ts, ((st.sgM >> s) & 1) === 0 ? -1e30 : st.sgS[s]);
    if (ts < 1e29 && ts > t) { t = ts; if (t > endT + 1e-6) return { discard: true }; }
  }
  if (st.sgOn) { const [ft, pi] = oldFace(st, capT < 0 ? (t > sgT0 ? t - 1e-6 * Math.max(1, Math.abs(t)) : t) : capT); if (pi >= 0) { if (capT < 0) { capT = ft; capPlane = pi; } else { sgNT = ft; sgNP = pi; } } }
  if (shared && N === 2 && capT >= 0 && sc.capOn && capT <= endT) { const [ft, pi] = oldFace(st, capT + DL * step); sgNT = pi >= 0 ? ft : -1; sgNP = pi; }
  if (!sc.capOn || capT > endT) { capT = -1; capPlane = -1; }
  let sliceMask = 0, capMask = 0, cutSlot = -1;
  if (shared) { // VISIBLE_CUTS: the crossings tested against the tissue before the march
    for (let i = 0; i < N; i++) {
      const cr = st.crossT[i];
      const slice = sc.sliceOpacity > 0 && cr >= Math.max(t, st.cutS) - 1e-5 && cr <= Math.min(endT, st.cutE) + 1e-5;
      const cap = capT >= 0 && cr >= capT && cr <= endT && (st.segEntering & (1 << i)) !== 0;
      if (!slice && !cap) continue;
      const before = cr - dl < st.cutS || cr - dl > st.cutE, after = cr + dl < st.cutS || cr + dl > st.cutE;
      if (before === after || (!slice && after)) continue;
      const ci = sc.slotOf(cr); if (ci < 0 || ((sc.segCutMask >> ci) & 1) === 0) continue;
      cutSlot = ci; if (slice) sliceMask |= 1 << i; if (cap && !after) capMask |= 1 << i;
    }
    if (capMask === 0) { capT = -1; sgNT = -1; }
  }
  let list = [];
  if (sc.sliceOpacity > 0) {
    if (shared) { // the queue by compare / exchange over crossT[0..N)
      const keep = i => (sliceMask & (1 << i)) !== 0, v = i => st.crossT[i];
      const q = [keep(0) ? v(0) : BIG, keep(1) ? v(1) : BIG, BIG, BIG]; [q[0], q[1]] = laneInsert(q[0], q[1]);
      for (let i = 2; i < N; i++) { let c = keep(i) ? v(i) : null; if (c === null) continue; for (let k = 0; k < i; k++) [q[k], c] = laneInsert(q[k], c); q[i] = c; }
      list = q.filter(x => x < BIG);
    } else list = oldSlices(st, t, endT, sc.o, sc.dir);
  }
  let singleCutSlot = -1, exitCt = false;
  if (plain1) {
    if (sc.groups[0] >= 1 && sc.groups[0] <= 4 && (list.length > 0 || capT >= 0)) {
      const ct = st.crossT[0], before = ct - dl < st.cutS || ct - dl > st.cutE, after = ct + dl < st.cutS || ct + dl > st.cutE;
      if (before !== after) { const ci = sc.slotOf(ct); if (ci >= 0 && ((sc.segCutMask >> ci) & 1) === 1) singleCutSlot = ci; }
      if (singleCutSlot < 0) list = [];
      if (singleCutSlot < 0 || after) capT = -1;
    }
    exitCt = singleCutSlot >= 0 && list.length === 1 && st.segEntering === 0 && capT < 0 && sc.exitFlags;
  }
  lastExit(sc, st, { t, get endT() { return endT; }, set endT(v) { endT = v; } }, capT, sgNT, N);
  const Q = { i: 0, has: () => Q.i < list.length, head: () => list[Q.i], take: () => list[Q.i++] };
  const shownSlice = ts => { // segSliceShown
    const ci = sc.slotOf(ts); return ci >= 0 && cutAt(ci, ts - dl) !== cutAt(ci, ts + dl);
  };
  const H = {
    cutAt, exitCt, nextFace: !(shared && N === 2),
    slice: ts => shared ? true : (plain1 && singleCutSlot >= 0) ? true : shownSlice(ts),
    capCi: (capAt, plane) => {
      if (shared) return (capMask & (1 << plane)) !== 0 ? cutSlot : -1;
      let canDraw = true; // LIMIT >= 1 without children: only the targeted slot can draw this face
      if (sc.segCutMask !== 0 && st.sgM === sc.segCutMask) { const b = capAt - dl < st.cutS || capAt - dl > st.cutE, a = capAt + dl < st.cutS || capAt + dl > st.cutE; canDraw = b && !a; }
      return canDraw ? (plain1 && singleCutSlot >= 0 ? singleCutSlot : sc.slotOf(capAt)) : -1;
    },
    recheck: (ci, capAt) => (shared ? ci : (ci >= 0 && (!cutAt(ci, capAt - dl) || cutAt(ci, capAt + dl)) ? -1 : ci)),
  };
  const M = march(sc, st, { t, endT, capT, capPlane, sgNT, sgNP }, Q, H, tmin => oldFace(st, tmin));
  return finish(sc, M, Q, H, { solo: cls === 'solo', taken: Q.i, first: list[0], listLen: list.length, exitCt, plain: plain1 });
}

// the 2-exit-planes end cut: the same text in both forms (the guard no longer names the shared interval)
function lastExit(sc, st, S, capT, sgNT, N) {
  if (N === 2 && st.segEntering === 0 && !st.sgK && (st.sgM & (st.sgM - 1)) !== 0 && (st.sgM & 0) === 0 && capT < 0 && sgNT < 0 && sc.sliceOpacity <= 0.75) {
    let last = -1e30, any = false;
    for (let s = 0; s < 4; s++) if ((sc.shown >> s) & 1) { any = true; if (((st.sgM >> s) & 1) === 0) { last = 1e30; break; } last = Math.max(last, st.sgE[s]); }
    if (any) S.endT = Math.min(S.endT, last);
  }
}

// ---------------------------------------------------------------- LANE: the program now
function laneRun(sc, mut = '') {
  const N = sc.planes.length, st = laneRay(sc.planes, sc.o, sc.dir, sc.segCutMask), step = sc.step, dl = DL * step;
  const cutAt = (s, tt) => laneCutAt(st, s, tt, [0, 0, 0], 0, 0, false);
  let t = sc.t0, endT = sc.endT0, capT = -1, capPlane = -1, sgNT = -1, sgNP = -1;
  const sgT0 = t;
  if (st.sgOn) {
    let ts = 1e30; for (let s = 0; s < 4; s++) if ((sc.shown >> s) & 1) ts = Math.min(ts, ((st.sgM >> s) & 1) === 0 ? -1e30 : st.sgS[s]);
    if (ts < 1e29 && ts > t) { t = ts; if (t > endT + 1e-6) return { discard: true }; }
  }
  if (st.sgOn && st.segOrdN === 0 && !st.sgK) { // past the last kept end of every shown slot each sample is cut
    let te = -1e30, allCut = true, any = false;
    for (let s = 0; s < 4; s++) if ((sc.shown >> s) & 1) { any = true; allCut = allCut && ((st.sgM >> s) & 1) === 1; if (!(mut === 'planedOnly' && ((st.sgM >> s) & 1) === 0)) te = Math.max(te, st.sgE[s]); }
    if (mut === 'planedOnly') allCut = true; // a slot with no plane is kept to the end of the ray: ignoring it ends the ray too early
    if (any && allCut && te + step < endT) endT = te + step;
  }
  if (st.sgOn) { const [ft, pi] = laneFace(st, capT < 0 ? (t > sgT0 ? t - 1e-6 * Math.max(1, Math.abs(t)) : t) : capT); if (pi >= 0) { if (capT < 0) { capT = ft; capPlane = pi; } else { sgNT = ft; sgNP = pi; } } }
  if (!sc.capOn || capT > endT) { capT = -1; capPlane = -1; }
  // the lanes' tissue test (segVis): all planes of one group, no ordinary section
  const g0 = Math.max(...st.G), segVis = st.segOrdN === 0 && g0 >= 1 && g0 <= 4 && st.G.every(g => g === 0 || g === g0);
  let visSl = -1, visKeep = 0, capMask = 0;
  if (segVis) {
    visSl = g0 - 1; const vS = st.sgS[visSl], vE = st.sgE[visSl], capT0 = capT, tt0 = t, e0 = endT;
    const visLane = (cr, en) => {
      const slice = sc.sliceOpacity > 0 && cr >= Math.max(tt0, vS) - 1e-5 && cr <= Math.min(e0, vE) + 1e-5, cap = capT0 >= 0 && cr >= capT0 && cr <= e0 && en;
      const before = cr - dl < vS || cr - dl > vE, after = cr + dl < vS || cr + dl > vE;
      if ((!slice && !cap) || before === after || (!slice && after)) return 0;
      const ci = sc.slotOf(cr); return ci === visSl ? ((slice ? 1 : 0) | (cap && !after ? 2 : 0)) : 0;
    };
    const r = [0, 1, 2, 3].map(k => visLane(st.sgLC[k], (st.sgLE & (1 << k)) !== 0));
    visKeep = r.reduce((m, x, k) => m | ((x & 1) << k), 0); capMask = r.reduce((m, x, k) => m | ((x & 2) !== 0 ? 1 << st.I[k] : 0), 0);
    if (mut === 'capclear') { if ((capMask & 1) === 0) { capT = -1; sgNT = -1; } } else if (capMask === 0) { capT = -1; sgNT = -1; }
  }
  let q = [BIG, BIG, BIG, BIG];
  if (sc.sliceOpacity > 0) {
    let ls = [0, 1, 2, 3].map(k => laneSlice(st, st.G[k], k, st.sgLC[k], t, endT, sc.o, sc.dir));
    if (segVis) ls = ls.map((v, k) => ((visKeep >> k) & 1) ? v : BIG);
    q = [ls[0], ls[1], BIG, BIG]; [q[0], q[1]] = laneInsert(q[0], q[1]);
    for (let k = 2; k < 4; k++) { let c = ls[k]; for (let j = 0; j < k; j++) [q[j], c] = laneInsert(q[j], c); q[k] = c; }
  }
  const Q = { has: () => q[0] < BIG, head: () => q[0], take: () => { const c = q[0]; q = [q[1], q[2], q[3], BIG]; return c; } };
  const solo = st.segOrdN === 0 && st.G[0] >= 1 && st.G[0] <= 4 && st.G[1] === 0 && st.G[2] === 0 && st.G[3] === 0, soloT = solo ? q[0] : BIG;
  const exitCt = sc.plain && solo && segVis && q[0] < BIG && st.sgLE === 0 && capT < 0 && sc.exitFlags; // EXITFILL (the set has no results / children, all shown materials opaque)
  lastExit(sc, st, { t, get endT() { return endT; }, set endT(v) { endT = v; } }, capT, sgNT, N);
  const shownSlice = ts => { const ci = sc.slotOf(ts); return ci >= 0 && cutAt(ci, ts - dl) !== cutAt(ci, ts + dl); };
  const H = {
    cutAt, exitCt, nextFace: true,
    slice: ts => segVis ? true : shownSlice(ts),
    capCi: (capAt, plane) => segVis ? ((capMask & (1 << plane)) !== 0 ? visSl : -1) : sc.slotOf(capAt),
    recheck: (ci, capAt) => (segVis ? ci : (ci >= 0 && (!cutAt(ci, capAt - dl) || cutAt(ci, capAt + dl)) ? -1 : ci)),
  };
  const M = march(sc, st, { t, endT, capT, capPlane, sgNT, sgNP }, Q, H, tmin => laneFace(st, tmin));
  return finish(sc, M, Q, H, { solo, soloT, mut, exitCt, queueEmpty: () => q[0] >= BIG });
}

// the end of the march, as the hit stage and the drain of the shader do it
function finish(sc, M, Q, H, X) {
  let { events, samples, acc } = M; const step = sc.step;
  const out = { events: [...events], samples, exitCt: !!X.exitCt };
  if (M.hit) {
    const hi = M.hit.hi;
    if (sc.resetOK && X.solo) { // the premature CT of a lone cut: a hit before the one slice that has been taken
      const reset = X.soloT !== undefined ? (X.soloT < BIG && X.queueEmpty() && hi < X.soloT && X.mut !== 'noreset') : (X.taken === 1 && X.listLen === 1 && hi < X.first);
      if (reset) { out.events = []; acc = 0; }
    }
    if (X.exitCt) { // undo only a rear fill
      const soloT = X.soloT !== undefined ? X.soloT : X.first, taken = X.soloT !== undefined ? X.queueEmpty() : X.taken === 1;
      if (taken && hi < soloT) { out.events = []; acc = 0; }
    }
    if (acc >= 0) out.hitShaded = true;
  }
  acc = Math.abs(acc);
  const drained = []; while (Q.has() && acc <= ACC_STOP) { const sa = Q.take(); if (H.slice(sa)) { drained.push('s' + sa); acc += (1 - acc) * sc.sliceOpacity; } }
  out.events.push(...drained);
  return out;
}

function compareClass(cls, count, seed) {
  const r = mk(seed); let rays = 0, bad = 0, ev = 0, caps = 0, slices = 0, resets = 0, exits = 0, truncated = 0;
  while (rays < count) {
    const sc = scene(r, cls); if (!sc) continue; rays++;
    const A = fixedRun(sc, cls), B = laneRun(sc);
    if (JSON.stringify(A) !== JSON.stringify(B)) bad++;
    if (A.events) { if (A.hitShaded === undefined && sc.hit) resets++; ev += A.events.length; for (const e of A.events) { if (e[0] === 'c') caps++; else slices++; } if (A.exitCt) exits++; }
  }
  return { rays, bad, ev, caps, slices, resets, exits, truncated };
}

describe('the fixed-plane-count forms of the dedicated-section program are the four-lane program', () => {
  const N = 60000;
  it.each([['solo', 'one plane, the plain / lazy one-plane forms'], ['same', 'two to four planes on one parent (shared interval, tissue test of the crossings)'], ['diff', 'two to four planes on different parents']])
  ('%s: %s: every slice, cut face, sample and hit-stage reset is the same on 60000 rays', cls => {
    const c = compareClass(cls, N, cls === 'solo' ? 11 : cls === 'same' ? 22 : 33);
    expect(c.rays).toBe(N);
    expect(c.slices).toBeGreaterThan(1000); expect(c.caps).toBeGreaterThan(500); // the scenes do exercise slices and cut faces
    if (cls === 'solo') { expect(c.exits).toBeGreaterThan(300); expect(c.resets).toBeGreaterThan(100); }
    expect(c.bad).toBe(0);
  });

  it('the comparison can fail: three deliberately broken lane rules each differ from the fixed forms', () => {
    for (const [mut, cls, min] of [['planedOnly', 'diff', 5], ['capclear', 'same', 20], ['noreset', 'solo', 20]]) {
      const r = mk(77); let bad = 0, n = 0;
      while (n < 20000) { const sc = scene(r, cls, { shownPlaned: mut !== 'planedOnly' }); if (!sc) continue; n++; if (JSON.stringify(fixedRun(sc, cls)) !== JSON.stringify(laneRun(sc, mut))) bad++; }
      expect(bad, mut).toBeGreaterThan(min);
    }
  });

  it('the shader has the lines the test writes (the same expressions)', () => {
    const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
    for (const line of [
      'bool slice=sliceOpacity>0.0&&cr>=max(t,vS)-1e-5&&cr<=min(endT,vE)+1e-5;', // visLane = the loop of the tissue test, one lane
      'bool cap=capT>=0.0&&cr>=capT&&cr<=endT&&en;',
      'bool before=cr-dl<vS||cr-dl>vE,after=cr+dl<vS||cr+dl>vE;',
      'if((!slice&&!cap)||before==after||(!slice&&after))return 0;',
      'return ci==sl?((slice?1:0)|(cap&&!after?2:0)):0;',
      'if(capMask==0){capT=-1.0;sgNT=-1.0;}',
      'if(anyShown&&allCut&&te+step<endT)endT=te+step;',
      'bool solo=segOrdN==0&&segLaneG[0]>=1&&segLaneG[0]<=4&&segLaneG[1]==0&&segLaneG[2]==0&&segLaneG[3]==0;',
      'float soloT=solo?sliceQ.x:1e30;',
      'bool exitCt=solo&&segVis&&sliceQ.x<1e30&&segEntering==0&&capT<0.0',
      'if(solo&&soloT<1e30&&sliceQ.x>=1e30&&sliceSegOnly<=0.5&&segA[idx].z>=1.0&&hitHi<soloT)acc=vec4(0.0);',
      'if(exitCt&&sliceQ.x>=1e30&&hi<soloT)acc=vec4(0.0);',
      'int ci=segVis?((capMask&(1<<capPlane))!=0?visSl:-1):segmentIndexAt(texCoord(cp));',
      'segVis=segOrdN==0&&g0>=1&&g0<=4&&all(bvec4(lg.x==0||lg.x==g0,lg.y==0||lg.y==g0,lg.z==0||lg.z==g0,lg.w==0||lg.w==g0));',
    ]) expect(src, line).toContain(line);
    // nothing of the fixed-count forms is left in the shader or in the host
    for (const gone of ['VRL_SEGCUT_LIMIT', 'VRL_SHARED_INTERVAL', 'VRL_VISIBLE_CUTS', 'VRL_SINGLE_PLAIN_CUT', 'VRL_SEGLANES', 'scFixedPlanes', 'scSelect']) expect(src.includes(gone), gone).toBe(false);
  });
});
