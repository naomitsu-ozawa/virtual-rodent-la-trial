// Pure-JavaScript mirrors for stage 4 of the single dedicated-section program (tests/unit/vr-segcut-stage4.test.js). Each function is written as the shader has it (docs/vr-view.js); the BEFORE one is the text of the
// program as it was when the CT-after form became a per-ray state, the AFTER one the text now.
import { PREC, dot3, laneRay, laneSlice, laneInsert, mk, unit } from './segcut-rules.js';

// ---------------------------------------------------------------- element 1: the ordinary sections of a program that also has dedicated sections
// a scene of planes (g: 0 = ordinary section, 1..4 = a slot, 17.. = a child, 16 = nothing to cut) with the clip bits of the ordinary ones. Up to 10 planes: ordinary sections up to 9 with one dedicated plane
export function mixedScene(r) {
  const pick = n => Math.floor(r() * n);
  const nDed = 1 + pick(4), nOrd = r() < 0.15 ? 0 : 1 + pick(Math.min(9, 10 - nDed)), N = nDed + nOrd;
  let dir = unit([r() - 0.5, r() - 0.5, r() - 0.5]); const axisDir = r() < 0.15; if (axisDir) dir = [0, 0, 1];
  const o = [(r() - 0.5) * 4, (r() - 0.5) * 4, (r() - 0.5) * 4];
  const mode = pick(4), roles = [];
  for (let k = 0; k < nDed; k++) roles.push(mode === 0 ? 1 + pick(1) : mode === 1 ? 1 + k % 4 : mode === 2 ? (r() < 0.5 ? 1 + pick(2) : 17 + pick(3)) : (r() < 0.12 ? 16 : 1 + pick(4)));
  for (let i = 0; i < nOrd; i++) roles.push(0);
  for (let i = N - 1; i > 0; i--) { const j = pick(i + 1); [roles[i], roles[j]] = [roles[j], roles[i]]; }
  const planes = [];
  for (let i = 0; i < N; i++) {
    const tAt = r() * 3;
    let n = unit([r() - 0.5, r() - 0.5, r() - 0.5]), w = (r() - 0.5) * 2; const u = r();
    if (r() < 0.8) w = dot3(n, [o[0] + dir[0] * tAt, o[1] + dir[1] * tAt, o[2] + dir[2] * tAt]); // a plane through a point of the ray (its crossing lies on the march)
    if (u < 0.2) { // parallel to the ray (exactly with an axis ray) or nearly: a slope around the 1e-8 threshold
      const rv = unit([r() - 0.5, r() - 0.5, r() - 0.5]), p = unit([dir[1] * rv[2] - dir[2] * rv[1], dir[2] * rv[0] - dir[0] * rv[2], dir[0] * rv[1] - dir[1] * rv[0]]);
      const e = u < 0.08 ? 0 : (r() < 0.5 ? -1 : 1) * (2e-9 + r() * 6e-8);
      n = axisDir && u < 0.08 ? [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]][pick(4)] : unit([p[0] + e * dir[0], p[1] + e * dir[1], p[2] + e * dir[2]]);
    }
    planes.push({ n, w, g: roles[i], clip: roles[i] === 0 && r() < 0.5 });
  }
  const cp = () => planes[pick(N)];
  if (N >= 2 && r() < 0.3) { const a = cp(), b = cp(); b.n = [...a.n]; b.w = a.w; } // the same plane twice (equal crossings: a tie of the cap, one slice of two)
  if (N >= 2 && r() < 0.2) { const a = cp(), b = cp(); b.n = a.n.map(x => -x); b.w = -a.w + (r() < 0.5 ? 0.4 : -0.4) * r(); }
  { const o2 = planes.filter(p => p.g === 0); if (o2.length >= 2 && r() < 0.3) { const a = o2[pick(o2.length)], b = o2[pick(o2.length)]; b.n = [...a.n]; b.w = a.w; a.clip = b.clip = true; } } // two clipping ordinary sections on one plane: the same crossing twice
  if (r() < 0.25 && planes.some(p => p.g === 0) && planes.some(p => p.g !== 0)) { const a = planes.find(p => p.g === 0), b = planes.find(p => p.g !== 0); a.n = [...b.n]; a.w = b.w; } // an ordinary section on a dedicated plane
  return { planes, o, dir, kidsMask: pick(16), segCutMask: r() < 0.7 ? 1 << pick(4) : 0, sliceOpacity: r() < 0.85 ? 0.6 : 0, t0: r() < 0.6 ? 0 : r() * 0.5, endT0: 2 + r() * 3, tShift: r() < 0.4 ? 0 : r() * 0.5, endShift: r() < 0.4 ? 0 : r() * 0.5, step: 0.01 + r() * 0.04 };
}
// the ordinary clip loop of the program before (the loop that fills crossT, sets the start, the cap and the end, discards): the shader's text
export function ordClipBefore(sc) {
  const { planes, o, dir } = sc, N = planes.length; let t = sc.t0, endT = sc.endT0, capT = -1, capPlane = -1; const crossT = new Array(10).fill(-1e30);
  for (let i = 0; i < 10; i++) {
    if (i >= N) break; if (planes[i].g !== 0) continue;
    crossT[i] = -1e30; const clip = planes[i].clip; if (!clip && !(sc.sliceOpacity > 0)) continue;
    const pl = planes[i], side = dot3(pl.n, o) - pl.w, slope = dot3(pl.n, dir);
    if (Math.abs(slope) > 1e-8) { const cross = -side / slope; crossT[i] = cross; if (clip) { if (slope > 0) { if (cross > t) { t = cross; capT = cross; capPlane = i; } } else endT = Math.min(endT, cross); } } else if (clip && side < 0) return { discard: true, crossT };
  }
  return { discard: false, t, endT, capT, capPlane, crossT };
}
// the slice stream of the program before: the plane loop's list (sorted, one per crossing) for the ordinary sections and the lane slices that fall on an ordinary crossing, flag = from the ordinary list
export function ordSlicesBefore(sc, st, cl, t, endT) {
  const { planes, o, dir } = sc, N = planes.length, crossT = cl.crossT; const sliceT = []; let nSlice = 0;
  const lo = Math.max(t, st.dlT), hi = Math.min(endT, st.dlE);
  for (let i = 0; i < 10; i++) { if (i >= N) break; if (planes[i].g === 0) { if (crossT[i] >= lo - PREC && crossT[i] <= hi + PREC) { sliceT[nSlice] = crossT[i]; nSlice++; } } }
  let ls = [0, 1, 2, 3].map(k => laneSlice(st, st.G[k], k, st.sgLC[k], t, endT, o, dir)); let lw = [false, false, false, false];
  for (let i = 0; i < 10; i++) { if (i >= N) break; if (planes[i].g === 0) lw = lw.map((b, k) => b || crossT[i] === ls[k]); }
  const wholeQ = ls.map((v, k) => lw[k] ? v : 1e30); ls = ls.map((v, k) => lw[k] ? 1e30 : v);
  let q = { x: ls[0], y: ls[1], z: 1e30, w: 1e30 }; [q.x, q.y] = laneInsert(q.x, q.y);
  let c = ls[2]; [q.x, c] = laneInsert(q.x, c); [q.y, c] = laneInsert(q.y, c); q.z = c;
  c = ls[3]; [q.x, c] = laneInsert(q.x, c); [q.y, c] = laneInsert(q.y, c); [q.z, c] = laneInsert(q.z, c); q.w = c;
  for (const v of wholeQ) if (v < 1e30) { sliceT[nSlice] = v; nSlice++; }
  for (let i = 1; i < 10; i++) { if (i >= nSlice) break; const k = sliceT[i]; let j = i - 1; while (j >= 0 && sliceT[j] > k) { sliceT[j + 1] = sliceT[j]; j--; } sliceT[j + 1] = k; }
  { let m = 0; for (let i = 0; i < 10; i++) { if (i >= nSlice) break; if (m === 0 || sliceT[i] !== sliceT[m - 1]) { sliceT[m] = sliceT[i]; m++; } } nSlice = m; }
  let ordHead = nSlice > 0 ? sliceT[0] : 1e30, nextSlice = 0; const out = []; let guard = 0;
  for (;;) { // takeLaneSlice
    if (!(q.x < 1e30 || ordHead < 1e30)) break; if (++guard > 40) throw new Error('slice queue does not drain');
    const d = ordHead, cc = q.x;
    if (d < cc) { out.push([d, true]); nextSlice++; ordHead = nextSlice < nSlice ? sliceT[nextSlice] : 1e30; } else { out.push([cc, false]); q = { x: q.y, y: q.z, z: q.w, w: 1e30 }; }
  }
  return out;
}
// ---- AFTER: three groups of four lanes
const f4 = (v, f) => v.map(f), any4 = v => v.some(Boolean), lmax = (v, m) => { const w = v.map((x, k) => m[k] ? x : -1e30); return Math.max(Math.max(w[0], w[1]), Math.max(w[2], w[3])); }, lmin = (v, m) => { const w = v.map((x, k) => m[k] ? x : 1e30); return Math.min(Math.min(w[0], w[1]), Math.min(w[2], w[3])); };
export function ordLanes(pl, ok, cl, o, dir) { // void ordLanes(p0..p3, ok, cl, o, dir, out cr, en, lv, pb)
  const side = pl.map(p => dot3(p.n, o) - p.w), slope = pl.map(p => dot3(p.n, dir)), hit = slope.map((s, k) => ok[k] && Math.abs(s) > 1e-8);
  return { cr: hit.map((h, k) => h ? -side[k] / slope[k] : -1e30), en: slope.map((s, k) => cl[k] && hit[k] && s > 0), lv: slope.map((s, k) => cl[k] && hit[k] && s <= 0), pb: slope.some((s, k) => cl[k] && ok[k] && !hit[k] && side[k] < 0) };
}
const ZERO = { n: [0, 0, 0], w: 0 };
export function ordClipAfter(sc, pick = 'first') {
  const { planes, o, dir } = sc, N = planes.length, G = planes.map(p => p.g), pc = planes.map((p, i) => i < N && p.clip ? 1 << i : 0).reduce((a, b) => a | b, 0), planeCount = N;
  const P = i => i < N ? planes[i] : ZERO, F = [false, false, false, false];
  let t = sc.t0, endT = sc.endT0, capT = -1, capPlane = -1;
  const segOrdN = G.filter(g => g === 0).length; if (segOrdN === 0) return { discard: false, t, endT, capT, capPlane, ord: [[-1e30, -1e30, -1e30, -1e30], [-1e30, -1e30, -1e30, -1e30], [-1e30, -1e30, -1e30, -1e30]] };
  const grp = g => [0, 1, 2, 3].map(k => 4 * g + k), mask = g => grp(g).map(i => i < planeCount && i < N && G[i] === 0), bits = g => grp(g).map(i => i < 10 && ((pc >> i) & 1) !== 0);
  const A = ordLanes(grp(0).map(P), mask(0), bits(0), o, dir);
  const B = planeCount > 4 ? ordLanes(grp(1).map(P), mask(1), bits(1), o, dir) : { cr: [-1e30, -1e30, -1e30, -1e30], en: F, lv: F, pb: false };
  const C = planeCount > 8 ? ordLanes(grp(2).map(P), mask(2).map((m, k) => k < 2 && m), bits(2).map((b, k) => k < 2 && b), o, dir) : { cr: [-1e30, -1e30, -1e30, -1e30], en: F, lv: F, pb: false };
  if (A.pb || B.pb || C.pb) return { discard: true };
  endT = Math.min(endT, Math.min(lmin(A.cr, A.lv), Math.min(lmin(B.cr, B.lv), lmin(C.cr, C.lv))));
  const em = Math.max(lmax(A.cr, A.en), Math.max(lmax(B.cr, B.en), lmax(C.cr, C.en)));
  if (em > t) {
    t = em; capT = em; const all = [...A.cr.map((c, k) => [c, A.en[k]]), ...B.cr.map((c, k) => [c, B.en[k]]), ...C.cr.map((c, k) => [c, C.en[k]])];
    if (pick === 'first') { capPlane = 9; for (let i = 0; i < 9; i++) if (all[i][1] && all[i][0] === em) { capPlane = i; break; } } else { capPlane = -1; for (let i = 0; i < 10; i++) if (all[i][1] && all[i][0] === em) capPlane = i; } // 'last': the broken rule
  }
  return { discard: false, t, endT, capT, capPlane, ord: [A.cr, B.cr, C.cr] };
}
// the ordinary slices of the lanes and the queue: ordKeep, ordHas, ordAfter, takeLaneSlice. keepWhole = false is the broken rule (a crossing a lane's slice falls on is kept only when it is in the kept interval)
export function ordSlicesAfter(sc, st, cl, t, endT, keepWhole = true) {
  const { o, dir } = sc; let ord = cl.ord.map(v => [...v]);
  const lo = Math.max(t, st.dlT), hi = Math.min(endT, st.dlE);
  let ls = [0, 1, 2, 3].map(k => laneSlice(st, st.G[k], k, st.sgLC[k], t, endT, o, dir));
  const has = x => ord.some(v => v.some(y => y === x)); const lw = ls.map(has);
  ord = ord.map(v => v.map(x => ((x >= lo - PREC && x <= hi + PREC) || (keepWhole && ls.some(l => x === l))) ? x : 1e30));
  ls = ls.map((v, k) => lw[k] ? 1e30 : v);
  const om = ord[0].map((x, k) => Math.min(Math.min(x, ord[1][k]), ord[2][k])); let ordHead = Math.min(Math.min(om[0], om[1]), Math.min(om[2], om[3]));
  const after = d => { const m = ord.map(v => v.map(x => x > d ? x : 1e30)).reduce((a, b) => a.map((x, k) => Math.min(x, b[k]))); return Math.min(Math.min(m[0], m[1]), Math.min(m[2], m[3])); };
  let q = { x: ls[0], y: ls[1], z: 1e30, w: 1e30 }; [q.x, q.y] = laneInsert(q.x, q.y);
  let c = ls[2]; [q.x, c] = laneInsert(q.x, c); [q.y, c] = laneInsert(q.y, c); q.z = c;
  c = ls[3]; [q.x, c] = laneInsert(q.x, c); [q.y, c] = laneInsert(q.y, c); [q.z, c] = laneInsert(q.z, c); q.w = c;
  const out = []; let guard = 0;
  for (;;) {
    if (!(q.x < 1e30 || ordHead < 1e30)) break; if (++guard > 40) throw new Error('slice queue does not drain');
    const d = ordHead, cc = q.x;
    if (d < cc) { out.push([d, true]); ordHead = after(d); } else { out.push([cc, false]); q = { x: q.y, y: q.z, z: q.w, w: 1e30 }; }
  }
  return out;
}
// one ray: the dedicated lanes (laneRay), the clip before / after, the slice stream before / after
export function ordRay(sc, which, opt = {}) {
  const st = laneRay(sc.planes.map(p => ({ n: p.n, w: p.w, g: p.g })), sc.o, sc.dir, sc.segCutMask);
  const cl = which === 'before' ? ordClipBefore(sc) : ordClipAfter(sc, opt.pick);
  if (cl.discard) return { discard: true };
  const t = Math.max(cl.t, 0) + sc.tShift, endT = cl.endT + sc.endShift; // main moves the start (the dedicated start rule) and the end before the slice lists are made
  const slices = sc.sliceOpacity > 0 && st.segOrdN > 0 ? (which === 'before' ? ordSlicesBefore(sc, st, cl, t, endT) : ordSlicesAfter(sc, st, cl, t, endT, opt.keepWhole)) : [];
  return { discard: false, t: cl.t, endT: cl.endT, capT: cl.capT, capPlane: cl.capPlane, slices };
}

// ---------------------------------------------------------------- element 2: the child planes' test of a sample (segKidCut)
// float32 arithmetic, in the evaluation orders a GPU may use for dot() and o + dir * t (with and without fused multiply-add)
const F = Math.fround, fma = (a, b, c) => F(a * b + c); // a * b is exact in a double, one rounding to float32 (a double rounding on top: below the margin)
export const KIDVARIANTS = {
  plain: { pos: (o, d, t) => o.map((x, i) => F(x + F(d[i] * t))), dot: (n, p) => F(F(F(n[0] * p[0]) + F(n[1] * p[1])) + F(n[2] * p[2])) },
  fma: { pos: (o, d, t) => o.map((x, i) => fma(d[i], t, x)), dot: (n, p) => fma(n[2], p[2], fma(n[1], p[1], F(n[0] * p[0]))) },
  rev: { pos: (o, d, t) => o.map((x, i) => F(x + F(d[i] * t))), dot: (n, p) => F(F(F(n[2] * p[2]) + F(n[1] * p[1])) + F(n[0] * p[0])) },
  fmaRev: { pos: (o, d, t) => o.map((x, i) => fma(d[i], t, x)), dot: (n, p) => fma(n[0], p[0], fma(n[1], p[1], F(n[2] * p[2]))) },
};
const VK = Object.keys(KIDVARIANTS);
// the lanes of a ray as the shader makes them (segLane, kidEps, the merge of the lanes of one child), arithmetic V
export function kidRay(lanes, o, dir, V, eps = {}) { // lanes: [{g, n, w}] (4, an unused lane g 0, n [0,0,0], w 0); all values float32
  const L = lanes.map(l => {
    const side = F(V.dot(l.n, o) - l.w), slope = V.dot(l.n, dir), hit = Math.abs(slope) > 1e-8;
    const cr = hit ? F(-side / slope) : -1e30, a = hit ? (slope > 0 ? cr : -1e30) : (side < 0 ? 1e30 : -1e30), b = hit && slope <= 0 ? cr : 1e30;
    const an = l.n.map(Math.abs), ao = o.map(Math.abs), ad = dir.map(Math.abs); // kidEps
    const b1 = V.dot(an, ad), b0 = F(V.dot(an, ao) + Math.abs(l.w)), sl = Math.abs(slope);
    let e = (sl > 1e-8 && sl >= F(2.44e-4 * b1)) ? F(F(F(F(4e-6 * F(b0 + F(b1 * Math.abs(cr)))) / sl) + F(4e-7 * Math.abs(cr)))) : 3e38;
    if (e < 3e38 && eps.scale !== undefined) e = F(e * eps.scale); // the broken rules: a margin that is too small
    return { g: l.g, n: l.n, w: l.w, a, b, e };
  });
  let ke = 0; for (const l of L) if (l.g >= 17) ke = Math.max(ke, l.e);
  const kzS = L.map(l => Math.max(...L.map(m => m.g === l.g ? m.a : -1e30), -1e30)), kzE = L.map(l => Math.min(...L.map(m => m.g === l.g ? m.b : 1e30), 1e30));
  return { L, ke, kzS, kzE };
}
export const kidOld = (ray, V, c, o, dir, tt) => { const g = 16 + c, pos = V.pos(o, dir, tt); return ray.L.some(l => l.g === g && F(V.dot(l.n, pos) - l.w) < 0); }; // segKidCut as it was
export function kidNew(ray, V, c, o, dir, tt, stat) { // segKidCut as it is
  const g = 16 + c; let k = -1; for (let i = 0; i < 4; i++) if (ray.L[i].g === g) { k = i; break; }
  if (k < 0) return false;
  const kS = ray.kzS[k], kE = ray.kzE[k], e = ray.ke;
  if (tt < F(kS - e) || tt > F(kE + e)) { if (stat) stat.cut++; return true; }
  if (tt > F(kS + e) && tt < F(kE - e)) { if (stat) stat.kept++; return false; }
  if (stat) stat.zone++;
  return kidOld(ray, V, c, o, dir, tt);
}
const nextF = (x, k) => { const b = new Float32Array(1), u = new Uint32Array(b.buffer); b[0] = x; if (x === 0) return k > 0 ? 1.4e-45 : -1.4e-45; for (let i = 0; i < Math.abs(k); i++) { u[0] += (k > 0) === (b[0] > 0) ? 1 : -1; } return b[0]; };
export function kidScene(r) {
  const pick = n => Math.floor(r() * n), scale = [1, 1, 1, 4, 30][pick(5)];
  const o = [0, 1, 2].map(() => F((r() - 0.5) * 4 * scale)); let dir = unit([r() - 0.5, r() - 0.5, r() - 0.5]).map(F);
  const axisDir = r() < 0.05; if (axisDir) dir = [0, 0, 1];
  const nLanes = 1 + pick(4), kids = 1 + pick(3), lanes = [];
  for (let k = 0; k < 4; k++) {
    if (k >= nLanes) { lanes.push({ g: 0, n: [0, 0, 0], w: 0 }); continue; }
    let n = unit([r() - 0.5, r() - 0.5, r() - 0.5]).map(F); const u = r(), tAt = r() * 3 * scale;
    if (u < 0.1) { const rv = unit([r() - 0.5, r() - 0.5, r() - 0.5]), p = unit([dir[1] * rv[2] - dir[2] * rv[1], dir[2] * rv[0] - dir[0] * rv[2], dir[0] * rv[1] - dir[1] * rv[0]]), e = u < 0.04 ? 0 : (r() < 0.5 ? -1 : 1) * (1e-6 + r() * 1e-3); n = unit([p[0] + e * dir[0], p[1] + e * dir[1], p[2] + e * dir[2]]).map(F); } // (nearly) parallel
    if (r() < 0.2) n = n.map(x => F(x * (0.5 + r() * 1.5))); // not a unit normal
    const pt = [0, 1, 2].map(i => o[i] + dir[i] * tAt), w = F(r() < 0.85 ? n[0] * pt[0] + n[1] * pt[1] + n[2] * pt[2] : (r() - 0.5) * 2 * scale);
    lanes.push({ g: r() < 0.1 ? 1 + pick(4) : 17 + pick(kids), n, w });
  }
  if (r() < 0.25) { const a = lanes[0], b = lanes[1]; if (b.g !== 0) { b.g = a.g; if (r() < 0.5) { b.n = [...a.n]; b.w = a.w; } } } // two planes of one child (the same plane at times)
  return { o, dir, lanes, kids, scale, vr: VK[pick(4)], vs: VK[pick(4)], t0: F(r() * 2 * scale), step: F(0.005 + r() * 0.05), seed: r() };
}
// samples: next to every crossing (a few ulps either side: the zone), around it, and along the march lattice (t += step, a jump of several steps now and then, as the shader accumulates t); with the lattice put on a crossing on some rays
export function kidSamples(sc, ray, r) {
  const ts = [], pick = n => Math.floor(r() * n);
  for (const l of ray.L) if (l.g >= 17) for (const cr of [l.a, l.b]) if (Math.abs(cr) < 1e29) {
    for (const k of [-70, -33, -17, -9, -5, -3, -2, -1, 0, 1, 2, 3, 5, 9, 17, 33, 70]) ts.push(nextF(F(cr), k));
    for (let q = 0; q < 6; q++) ts.push(F(cr + (r() - 0.5) * 4e-4 * Math.max(1, Math.abs(cr))));
  }
  let t = sc.t0; const cr0 = ray.L.find(l => l.g >= 17 && (Math.abs(l.a) < 1e29 || Math.abs(l.b) < 1e29));
  if (cr0 && r() < 0.4) { const c = Math.abs(cr0.a) < 1e29 ? cr0.a : cr0.b; t = F(c - F(sc.step * (1 + pick(30)))); if (r() < 0.5) t = nextF(t, pick(5) - 2); } // the lattice runs through the crossing (within a few ulps)
  for (let i = 0; i < 160; i++) { ts.push(t); const m = r() < 0.08 ? 1 + pick(6) : 1; t = F(t + F(sc.step * m)); }
  for (let i = 0; i < 20; i++) ts.push(F(sc.t0 + r() * 4 * sc.scale));
  return ts.filter(Number.isFinite);
}

// the march of one ray over the lattice: a sample is tissue (90 %), in the child c of the tissue pattern (runs of samples); the candidate test is the one of segCutKept for a parent that is kept (kk false): cut when the sample is outside the
// interval of all child planes (ko) and its child is cut by a plane that targets it. -> the trace: every sample's decision, the first kept sample, the cut face's decision at the first crossing, the sample the ray ends at
export function kidMarch(sc, ray, V, rule, r) {
  const ts = []; let t = sc.t0; const pick = n => Math.floor(r() * n);
  const cr0 = ray.L.find(l => l.g >= 17 && (Math.abs(l.a) < 1e29 || Math.abs(l.b) < 1e29)), cc = cr0 ? (Math.abs(cr0.a) < 1e29 ? cr0.a : cr0.b) : null;
  if (cc !== null && r() < 0.5) { t = F(cc - F(sc.step * (1 + pick(40)))); if (r() < 0.5) t = nextF(t, pick(5) - 2); } // the lattice runs through a crossing
  for (let i = 0; i < 200; i++) { ts.push(t); t = F(t + F(sc.step * (r() < 0.06 ? 1 + pick(6) : 1))); }
  const sgKS = Math.max(-1e30, ...ray.L.filter(l => l.g >= 16).map(l => l.a)), sgKE = Math.min(1e30, ...ray.L.filter(l => l.g >= 16).map(l => l.b));
  const rr = mk(Math.floor(sc.seed * 4e9)), jOf = []; let run = 0, cur = 0;
  for (let i = 0; i < ts.length; i++) { if (run-- <= 0) { run = 3 + Math.floor(rr() * 25); cur = rr() < 0.4 ? 0 : 1 + Math.floor(rr() * sc.kids); } jOf.push(cur); }
  const tissue = ts.map(() => rr() < 0.9);
  const cut = (tt, j) => { const ko = tt < sgKS || tt > sgKE; return ko && j >= 1 && rule(ray, V, j, sc.o, sc.dir, tt); };
  const trace = []; let first = -1, exit = ts.length;
  for (let i = 0; i < ts.length; i++) { const c = tissue[i] ? cut(ts[i], jOf[i]) : null; trace.push(c); if (first < 0 && tissue[i] && !c) { first = i; exit = i; break; } }
  let capDec = null; if (cc !== null) { const dl = F(0.01 * sc.step), i = Math.max(0, ts.findIndex(x => x >= cc)); capDec = cut(F(cc - dl), jOf[i]) && !cut(F(cc + dl), jOf[i]); }
  return JSON.stringify([trace, first, capDec, exit]);
}
