// Pure-JavaScript mirrors of the dedicated-section rules of the fragment shader in docs/vr-view.js (shared by the segcut unit tests).
// OLD = the plane loops (the program before the four lanes), LANE = the four fixed lanes (the program now). Each function is written as the shader has it.
export const PREC = 1e-5;
export const mk = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const posAt = (o, dir, t) => [o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t];

// ---------------------------------------------------------------- OLD: the plane loops (the shader before the lanes)
export function oldRay(planes, o, dir, segCutMask) {
  const N = planes.length, crossT = new Array(10).fill(-1e30);
  const st = { planes, crossT, sgM: 0, sgS: [-1e30, -1e30, -1e30, -1e30], sgE: [1e30, 1e30, 1e30, 1e30], sgK: false, sgKS: -1e30, sgKE: 1e30, sgKF: 1e30, dlT: -1e30, dlE: 1e30, segEntering: 0, cutS: -1e30, cutE: 1e30 };
  for (let i = 0; i < 10; i++) { // main(): the dedicated crossings once
    if (i >= N) break; const g = planes[i].g; if (g === 0) continue;
    crossT[i] = -1e30;
    const pl = planes[i], side = dot3(pl.n, o) - pl.w, slope = dot3(pl.n, dir); let a = -1e30, b = 1e30;
    if (Math.abs(slope) > 1e-8) { const cr = -side / slope; crossT[i] = cr; if (slope > 0) { a = cr; st.segEntering |= 1 << i; } else b = cr; } else if (side < 0) a = 1e30;
    if (g !== 16) { st.dlT = Math.max(st.dlT, a); st.dlE = Math.min(st.dlE, b); }
    if (g < 16) { const s = g - 1; st.sgS[s] = Math.max(st.sgS[s], a); st.sgE[s] = Math.min(st.sgE[s], b); st.sgM |= 1 << s; } else { st.sgK = true; st.sgKS = Math.max(st.sgKS, a); st.sgKE = Math.min(st.sgKE, b); st.sgKF = Math.min(st.sgKF, a); }
  }
  for (let s = 0; s < 4; s++) if (((segCutMask >> s) & 1) === 1 && ((st.sgM >> s) & 1) === 1) { st.cutS = st.sgS[s]; st.cutE = st.sgE[s]; }
  st.sgOn = st.sgM !== 0 || st.sgK;
  for (let i = 0; i < 10; i++) { // the ordinary loop (sliceOpacity > 0: every plane lists its crossing)
    if (i >= N) break; if (planes[i].g !== 0) continue;
    crossT[i] = -1e30; const pl = planes[i], side = dot3(pl.n, o) - pl.w, slope = dot3(pl.n, dir);
    if (Math.abs(slope) > 1e-8) crossT[i] = -side / slope;
  }
  return st;
}
export function oldKidCut(st, c, pos) { for (let i = 0; i < 10; i++) { if (i >= st.planes.length) break; if (st.planes[i].g === 16 + c && dot3(st.planes[i].n, pos) - st.planes[i].w < 0) return true; } return false; } // segKidCut
export function oldCutAt(st, s, tt, pos, j, kidsMask, children) { // segCutAt
  let cut = ((st.sgM >> s) & 1) === 1 && (tt < st.sgS[s] || tt > st.sgE[s]);
  if (children) {
    const ko = st.sgK && (tt < st.sgKS || tt > st.sgKE), kk = cut && ((kidsMask >> s) & 1) === 1;
    if (kk || ko) { if (kk && j >= 1) cut = false; if (!cut && ko && j >= 1) cut = oldKidCut(st, j, pos); }
  }
  return cut;
}
export function oldFace(st, tmin) { // segFace
  let best = 1e30, pi = -1; if (st.segEntering === 0) return [best, pi];
  for (let i = 0; i < 10; i++) { if (i >= st.planes.length) break; if ((st.segEntering & (1 << i)) === 0) continue; const cr = st.crossT[i]; if (cr > tmin && cr < best) { best = cr; pi = i; } }
  return [best, pi];
}
export function oldSlices(st, t, endT, o, dir) { // the slice list: plane loop, insertion sort, one per crossing
  const list = [], N = st.planes.length;
  for (let i = 0; i < 10; i++) {
    if (i >= N) break; const g = st.planes[i].g; let lo = t, hi = endT;
    if (g === 0) { lo = Math.max(lo, st.dlT); hi = Math.min(hi, st.dlE); } else if (g >= 1 && g < 16) { lo = Math.max(lo, st.sgS[g - 1]); hi = Math.min(hi, st.sgE[g - 1]); }
    else if (g > 16) for (let j = 0; j < 10; j++) { if (j >= N) break; if (j !== i && st.planes[j].g === g) { const pj = st.planes[j], sl = dot3(pj.n, dir); if (dot3(pj.n, o) - pj.w + sl * st.crossT[i] < -1e-5 * Math.abs(sl) || (Math.abs(sl) <= 1e-8 && dot3(pj.n, o) - pj.w < 0)) lo = 1e30; } }
    if (st.crossT[i] >= lo - PREC && st.crossT[i] <= hi + PREC) list.push(st.crossT[i]);
  }
  for (let i = 1; i < 10; i++) { if (i >= list.length) break; const k = list[i]; let j = i - 1; while (j >= 0 && list[j] > k) { list[j + 1] = list[j]; j--; } list[j + 1] = k; }
  const out = []; for (let i = 0; i < list.length; i++) if (out.length === 0 || list[i] !== out[out.length - 1]) out.push(list[i]);
  return out;
}

// ---------------------------------------------------------------- LANE: four fixed lanes (the shader now)
export function segLane(pl, o, dir) { // void segLane(...)
  const side = dot3(pl.n, o) - pl.w, slope = dot3(pl.n, dir), hit = Math.abs(slope) > 1e-8;
  const cr = hit ? -side / slope : -1e30, en = hit && slope > 0;
  const a = hit ? (slope > 0 ? cr : -1e30) : (side < 0 ? 1e30 : -1e30), b = hit && slope <= 0 ? cr : 1e30;
  return { cr, a, b, en };
}
export const laneMax = (v, m) => { const w = v.map((x, k) => m[k] ? x : -1e30); return Math.max(Math.max(w[0], w[1]), Math.max(w[2], w[3])); };
export const laneMin = (v, m) => { const w = v.map((x, k) => m[k] ? x : 1e30); return Math.min(Math.min(w[0], w[1]), Math.min(w[2], w[3])); };
export const oneHot = s => [0, 1, 2, 3].map(k => k === s ? 1 : 0);
export const dot4 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
export function laneRay(planes, o, dir, segCutMask) {
  const N = planes.length, ded = []; planes.forEach((p, i) => { if (p.g !== 0) ded.push(i); });
  const G = [0, 0, 0, 0], I = [-1, -1, -1, -1], P = [0, 1, 2, 3].map(() => ({ n: [0, 0, 0], w: 0 }));
  ded.forEach((i, k) => { G[k] = planes[i].g; I[k] = i; P[k] = planes[i]; }); // the host: lanes in plane order, an unused lane = the plane (0,0,0,0)
  const segOrdN = N - ded.length, crossT = new Array(10).fill(-1e30);
  const L = P.map(p => segLane(p, o, dir)), laA = L.map(l => l.a), laB = L.map(l => l.b), sgLC = L.map(l => l.cr);
  const eq = v => G.map(g => g === v), mk1 = eq(1), mk2 = eq(2), mk3 = eq(3), mk4 = eq(4), mkc = G.map(g => g >= 16), md = G.map(g => g !== 0 && g !== 16);
  const st = { G, I, P, segOrdN, planes, crossT, sgLC, sgLE: 0 };
  st.sgLE = L.reduce((m, l, k) => m | ((l.en && G[k] !== 0) ? 1 << k : 0), 0);
  st.sgS = [mk1, mk2, mk3, mk4].map(m => laneMax(laA, m)); st.sgE = [mk1, mk2, mk3, mk4].map(m => laneMin(laB, m));
  st.sgM = (mk1.some(Boolean) ? 1 : 0) | (mk2.some(Boolean) ? 2 : 0) | (mk3.some(Boolean) ? 4 : 0) | (mk4.some(Boolean) ? 8 : 0);
  st.sgK = mkc.some(Boolean); st.sgKS = laneMax(laA, mkc); st.sgKE = laneMin(laB, mkc); st.sgKF = laneMin(laA, mkc);
  st.dlT = laneMax(laA, md); st.dlE = laneMin(laB, md);
  st.cutS = -1e30; st.cutE = 1e30;
  for (let s = 0; s < 4; s++) if (((segCutMask >> s) & 1) === 1 && ((st.sgM >> s) & 1) === 1) { st.cutS = st.sgS[s]; st.cutE = st.sgE[s]; }
  st.sgOn = st.sgM !== 0 || st.sgK;
  if (segOrdN > 0) for (let i = 0; i < 10; i++) { // the ordinary loop, only while there are ordinary sections
    if (i >= N) break; if (planes[i].g !== 0) continue;
    crossT[i] = -1e30; const pl = planes[i], side = dot3(pl.n, o) - pl.w, slope = dot3(pl.n, dir);
    if (Math.abs(slope) > 1e-8) crossT[i] = -side / slope;
  }
  return st;
}
export function laneKidCut(st, c, pos) { const g = 16 + c; return [0, 1, 2, 3].some(k => st.G[k] === g && dot3(st.P[k].n, pos) - st.P[k].w < 0); } // segKidCut
export function laneCutAt(st, s, tt, pos, j, kidsMask, children) { // segCutAt
  const oh = oneHot(s); let cut = tt < dot4(oh, st.sgS) || tt > dot4(oh, st.sgE);
  if (children) {
    const ko = tt < st.sgKS || tt > st.sgKE, kk = cut && ((kidsMask >> s) & 1) === 1;
    if (kk || ko) { if (kk && j >= 1) cut = false; if (!cut && ko && j >= 1) cut = laneKidCut(st, j, pos); }
  }
  return cut;
}
export function laneFace(st, tmin) { // segFace
  let best = 1e30, pi = -1;
  for (let k = 0; k < 4; k++) { const c = st.sgLC[k]; if ((st.sgLE & (1 << k)) !== 0 && c > tmin && c < best) { best = c; pi = st.I[k]; } }
  return [best, pi];
}
export const lanePairCut = (pj, cr, o, dir) => { const sl = dot3(pj.n, dir); return dot3(pj.n, o) - pj.w + sl * cr < -1e-5 * Math.abs(sl) || (Math.abs(sl) <= 1e-8 && dot3(pj.n, o) - pj.w < 0); };
export const laneOtherCut = (st, g, k, cr, o, dir) => [0, 1, 2, 3].some(j => j !== k && st.G[j] === g && lanePairCut(st.P[j], cr, o, dir));
export function laneSlice(st, g, k, cr, t, endT, o, dir) {
  let lo = t, hi = endT; const oh = oneHot(g - 1), slot = g >= 1 && g < 16;
  lo = slot ? Math.max(lo, dot4(oh, st.sgS)) : lo; hi = slot ? Math.min(hi, dot4(oh, st.sgE)) : hi;
  lo = (g > 16 && laneOtherCut(st, g, k, cr, o, dir)) ? 1e30 : lo;
  return (g !== 0 && cr >= lo - PREC && cr <= hi + PREC) ? cr : 1e30;
}
export const laneInsert = (head, cand) => [Math.min(head, cand), head === cand ? 1e30 : Math.max(head, cand)]; // [head, candidate] after void laneInsert(inout head, inout candidate)
export function laneSlices(st, t, endT, o, dir) { // the slice list the march takes slices from (TAKE_SLICE until none)
  const sliceT = []; let ordHead = 1e30, q = null;
  if (st.segOrdN > 0) for (let i = 0; i < 10; i++) { if (i >= st.planes.length) break; if (st.planes[i].g === 0) { const lo = Math.max(t, st.dlT), hi = Math.min(endT, st.dlE); if (st.crossT[i] >= lo - PREC && st.crossT[i] <= hi + PREC) sliceT.push(st.crossT[i]); } }
  const ls = [0, 1, 2, 3].map(k => laneSlice(st, st.G[k], k, st.sgLC[k], t, endT, o, dir));
  if (st.segOrdN === 0) {
    q = { x: ls[0], y: ls[1], z: 1e30, w: 1e30 }; [q.x, q.y] = laneInsert(q.x, q.y);
    let c = ls[2]; [q.x, c] = laneInsert(q.x, c); [q.y, c] = laneInsert(q.y, c); q.z = c;
    c = ls[3]; [q.x, c] = laneInsert(q.x, c); [q.y, c] = laneInsert(q.y, c); [q.z, c] = laneInsert(q.z, c); q.w = c;
  } else {
    for (const v of ls) if (v < 1e30) sliceT.push(v);
    for (let i = 1; i < 10; i++) { if (i >= sliceT.length) break; const k = sliceT[i]; let j = i - 1; while (j >= 0 && sliceT[j] > k) { sliceT[j + 1] = sliceT[j]; j--; } sliceT[j + 1] = k; }
    const m = []; for (let i = 0; i < sliceT.length; i++) if (m.length === 0 || sliceT[i] !== m[m.length - 1]) m.push(sliceT[i]);
    sliceT.length = 0; sliceT.push(...m); ordHead = sliceT.length ? sliceT[0] : 1e30;
  }
  const out = []; let next = 0, guard = 0;
  for (;;) { // takeLaneSlice
    const qx = q ? q.x : 1e30; if (!(qx < 1e30 || ordHead < 1e30)) break; if (++guard > 20) throw new Error('slice queue does not drain');
    if (qx < 1e30) { out.push(qx); q = { x: q.y, y: q.z, z: q.w, w: 1e30 }; } else { out.push(ordHead); next++; ordHead = next < sliceT.length ? sliceT[next] : 1e30; }
  }
  return out;
}

// ---------------------------------------------------------------- scenes
export function unit(v) { const l = Math.hypot(...v); return v.map(x => x / l); }
export function randomScene(r) {
  const pick = n => Math.floor(r() * n);
  const nDed = 1 + pick(4), nOrd = r() < 0.4 ? 1 + pick(5) : 0, N = nDed + nOrd;
  let dir = unit([r() - 0.5, r() - 0.5, r() - 0.5]);
  const axisDir = r() < 0.15; if (axisDir) dir = [0, 0, 1];
  const o = [(r() - 0.5) * 4, (r() - 0.5) * 4, (r() - 0.5) * 4];
  const mode = pick(6), groups = [];
  const child = () => 17 + pick(3);
  for (let k = 0; k < nDed; k++) {
    let g;
    if (mode === 0) g = 1 + pick(1); // the same target, several planes
    else if (mode === 1) g = 1 + k % 4; // different targets
    else if (mode === 2) g = r() < 0.5 ? 1 + pick(2) : child(); // parent and child
    else if (mode === 3) g = child(); // children, several planes of one child
    else if (mode === 4) g = r() < 0.15 ? 16 : (r() < 0.5 ? 1 + pick(4) : child());
    else g = 1 + pick(4);
    groups.push(g);
  }
  const roles = []; for (let i = 0; i < N; i++) roles.push(i < nDed ? groups[i] : 0);
  for (let i = N - 1; i > 0; i--) { const j = pick(i + 1); [roles[i], roles[j]] = [roles[j], roles[i]]; }
  const planes = [];
  for (let i = 0; i < N; i++) {
    let n = unit([r() - 0.5, r() - 0.5, r() - 0.5]); const w = (r() - 0.5) * 2, u = r();
    if (u < 0.22) { // parallel to the ray (exactly, with an axis ray) or nearly: a slope around the 1e-8 threshold of the crossing test
      const rv = unit([r() - 0.5, r() - 0.5, r() - 0.5]), p = unit([dir[1] * rv[2] - dir[2] * rv[1], dir[2] * rv[0] - dir[0] * rv[2], dir[0] * rv[1] - dir[1] * rv[0]]);
      const e = u < 0.10 ? 0 : (r() < 0.5 ? -1 : 1) * (2e-9 + r() * 6e-8);
      n = axisDir && u < 0.10 ? [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]][pick(4)] : unit([p[0] + e * dir[0], p[1] + e * dir[1], p[2] + e * dir[2]]);
    }
    planes.push({ n, w, g: roles[i] });
  }
  // two planes facing each other (a slab, or an empty interval) / the same plane twice
  if (N >= 2 && r() < 0.18) { const a = planes[0], b = planes[1]; b.n = a.n.map(x => -x); b.w = -a.w + (r() < 0.5 ? 0.4 : -0.4) * r(); if (r() < 0.3) b.w = -a.w; }
  if (N >= 2 && r() < 0.08) { planes[1].n = [...planes[0].n]; planes[1].w = planes[0].w; }
  return { planes, o, dir, children: r() < 0.7, kidsMask: pick(16), segCutMask: r() < 0.7 ? 1 << pick(4) : 0, t: r(), len: r() * 3, step: 0.01 + r() * 0.04, seed: r() };
}


// ---------------------------------------------------------------- stage 3 (a sample's cut test from the chain, the two slice queues of a ray with ordinary sections)
// the candidate's cut test: the idx chain of the march picks the slot's kept interval (kS, kE: sgS / sgE of the slot found, slot 0's before the chain), segCutKept compares; a slot with no plane keeps everything
export function chainCut(st, s, tt, pos, j, kidsMask, children) {
  let kS = st.sgS[0], kE = st.sgE[0];
  if (s === 1) { kS = st.sgS[1]; kE = st.sgE[1]; } else if (s === 2) { kS = st.sgS[2]; kE = st.sgE[2]; } else if (s === 3) { kS = st.sgS[3]; kE = st.sgE[3]; }
  let cut = tt < kS || tt > kE;
  if (children) {
    const ko = tt < st.sgKS || tt > st.sgKE, kk = cut && ((kidsMask >> s) & 1) === 1;
    if (kk || ko) { if (kk && j >= 1) cut = false; if (!cut && ko && j >= 1) cut = laneKidCut(st, j, pos); }
  }
  return cut;
}
// the slices of a ray as the march takes them, with the flag "shown whole" (an ordinary section's slice: the tissue test is not made). BEFORE = one list for the ordinary and the dedicated slices, the flag from a loop over the
// ordinary crossings at each slice. AFTER = the dedicated queue and the ordinary list, a lane's slice that falls on an ordinary crossing moved to the ordinary list, the flag = which of the two the slice comes from.
const sortUnique = list => { const a = [...list].sort((x, y) => x - y), out = []; for (const v of a) if (out.length === 0 || v !== out[out.length - 1]) out.push(v); return out; };
export function sliceStreamBefore(st, t, endT, o, dir) {
  const N = st.planes.length, ord = []; for (let i = 0; i < N; i++) if (st.planes[i].g === 0) ord.push(i);
  const list = [];
  for (const i of ord) { const lo = Math.max(t, st.dlT), hi = Math.min(endT, st.dlE); if (st.crossT[i] >= lo - PREC && st.crossT[i] <= hi + PREC) list.push(st.crossT[i]); }
  for (let k = 0; k < 4; k++) { const v = laneSlice(st, st.G[k], k, st.sgLC[k], t, endT, o, dir); if (v < 1e30) list.push(v); }
  return sortUnique(list).map(v => [v, ord.some(i => st.crossT[i] === v)]);
}
export function sliceStreamAfter(st, t, endT, o, dir) {
  const N = st.planes.length, ord = []; for (let i = 0; i < N; i++) if (st.planes[i].g === 0) ord.push(i);
  const inList = []; let ls = [0, 1, 2, 3].map(k => laneSlice(st, st.G[k], k, st.sgLC[k], t, endT, o, dir)), whole = [1e30, 1e30, 1e30, 1e30];
  for (const i of ord) { const lo = Math.max(t, st.dlT), hi = Math.min(endT, st.dlE); if (st.crossT[i] >= lo - PREC && st.crossT[i] <= hi + PREC) inList.push(st.crossT[i]); }
  if (ord.length > 0) { const lw = ls.map(v => ord.some(i => st.crossT[i] === v)); whole = ls.map((v, k) => lw[k] ? v : 1e30); ls = ls.map((v, k) => lw[k] ? 1e30 : v); }
  let q = { x: ls[0], y: ls[1], z: 1e30, w: 1e30 }; [q.x, q.y] = laneInsert(q.x, q.y);
  let c = ls[2]; [q.x, c] = laneInsert(q.x, c); [q.y, c] = laneInsert(q.y, c); q.z = c;
  c = ls[3]; [q.x, c] = laneInsert(q.x, c); [q.y, c] = laneInsert(q.y, c); [q.z, c] = laneInsert(q.z, c); q.w = c;
  let sliceT = []; let ordHead = 1e30, next = 0;
  if (ord.length > 0) { sliceT = sortUnique([...inList, ...whole.filter(v => v < 1e30)]); ordHead = sliceT.length ? sliceT[0] : 1e30; }
  const out = []; let guard = 0;
  for (;;) { // takeLaneSlice
    if (!(q.x < 1e30 || ordHead < 1e30)) break; if (++guard > 20) throw new Error('slice queue does not drain');
    const d = ordHead, cc = q.x;
    if (d < cc) { out.push([d, true]); next++; ordHead = next < sliceT.length ? sliceT[next] : 1e30; } else { out.push([cc, false]); q = { x: q.y, y: q.z, z: q.w, w: 1e30 }; }
  }
  return out;
}
