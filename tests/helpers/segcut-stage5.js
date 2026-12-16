// Pure-JavaScript mirrors for stage 5 of the single dedicated-section program (tests/unit/vr-segcut-stage5.test.js). Each function is written as the shader has it (docs/vr-view.js).
// Element 1: the ordinary sections of a program that also has dedicated sections, walked plane by plane (ordCross / ordSlice, ten static blocks under uniform tests): the BEFORE rule is the plane loop of the program as it was when the CT-after form became a per-ray state
// (ordClipBefore / ordSlicesBefore of segcut-stage4.js), the AFTER one the text now.
import { PREC, dot3, laneRay, laneSlice, laneInsert } from './segcut-rules.js';
import { ordClipBefore, ordSlicesBefore } from './segcut-stage4.js';

const DISCARD = Symbol('discard');
// float ordCross(vec4 pl,bool clip,int i,vec3 o,vec3 dir,inout float t,inout float endT,inout float capT,inout int capPlane); s = the inout values. `ge` is the broken rule: a cap that a crossing equal to the start replaces
export function ordCross(pl, clip, i, o, dir, s, sliceOpacity, ge = false) {
  if (!clip && sliceOpacity <= 0) return -1e30;
  const side = dot3(pl.n, o) - pl.w, slope = dot3(pl.n, dir);
  if (Math.abs(slope) > 1e-8) {
    const cr = -side / slope;
    if (clip) { if (slope > 0) { if (ge ? cr >= s.t : cr > s.t) { s.t = cr; s.capT = cr; s.capPlane = i; } } else s.endT = Math.min(s.endT, cr); }
    return cr;
  }
  if (clip && side < 0) throw DISCARD;
  return -1e30;
}
// float ordSlice(float cr,float lo,float hi,vec4 ls,inout bvec4 lw); noWhole is the broken rule: the lane slices that fall on a crossing are not marked
export function ordSlice(cr, lo, hi, ls, lw, noWhole = false) {
  const e = ls.map(v => v === cr);
  if (!noWhole) for (let k = 0; k < 4; k++) lw[k] = lw[k] || e[k];
  return ((cr >= lo && cr <= hi) || e.some(Boolean)) ? cr : 1e30;
}
// the ten static blocks of main under `planeCount>i` nesting and `segPlane[i]==0`: ord = [[A.x..A.w], [B.x..B.w], [C.x, C.y, 1e30, 1e30]] components, initial 1e30
const comp = i => [Math.floor(i / 4), i % 4];
export function ordClipNow(sc, opt = {}) {
  const { planes, o, dir } = sc, planeCount = planes.length, segOrdN = planes.filter(p => p.g === 0).length;
  const s = { t: sc.t0, endT: sc.endT0, capT: -1, capPlane: -1 }, ord = [[1e30, 1e30, 1e30, 1e30], [1e30, 1e30, 1e30, 1e30], [1e30, 1e30, 1e30, 1e30]];
  if (segOrdN === 0) return { discard: false, ...s, ord };
  try {
    for (let i = 0; i < 10; i++) { if (!(planeCount > i)) break; if (planes[i].g === 0) { const [g, k] = comp(i); ord[g][k] = ordCross(planes[i], planes[i].clip, i, o, dir, s, sc.sliceOpacity, opt.ge); } }
  } catch (e) { if (e === DISCARD) return { discard: true }; throw e; }
  return { discard: false, ...s, ord };
}
// the slice block of main (segOrdN>0, sliceOpacity>0) and the queue / take of the march (takeLaneSlice with ordAfter, as in stage 4)
export function ordSlicesNow(sc, st, cl, t, endT, opt = {}) {
  const { planes, o, dir } = sc, planeCount = planes.length; const ord = cl.ord.map(v => [...v]);
  let ls = [0, 1, 2, 3].map(k => laneSlice(st, st.G[k], k, st.sgLC[k], t, endT, o, dir));
  const lo = Math.max(t, st.dlT) - PREC, hi = Math.min(endT, st.dlE) + PREC, lw = [false, false, false, false]; const ls0 = [...ls];
  for (let i = 0; i < 10; i++) { if (!(planeCount > i)) break; if (planes[i].g === 0) { const [g, k] = comp(i); ord[g][k] = ordSlice(ord[g][k], lo, hi, ls0, lw, opt.noWhole); } }
  ls = ls.map((v, k) => lw[k] ? 1e30 : v);
  const m4 = v => Math.min(Math.min(v[0], v[1]), Math.min(v[2], v[3]));
  let ordHead = m4(ord[0]); if (planeCount > 4) ordHead = Math.min(ordHead, m4(ord[1])); if (planeCount > 8) ordHead = Math.min(ordHead, Math.min(ord[2][0], ord[2][1]));
  const after = d => { let m = [1e30, 1e30, 1e30, 1e30]; m = m.map((x, k) => Math.min(x, ord[0][k] > d ? ord[0][k] : 1e30)); if (planeCount > 4) m = m.map((x, k) => Math.min(x, ord[1][k] > d ? ord[1][k] : 1e30)); let r = m4(m); if (planeCount > 8) r = Math.min(r, Math.min(ord[2][0] > d ? ord[2][0] : 1e30, ord[2][1] > d ? ord[2][1] : 1e30)); return r; };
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
// one ray: the dedicated lanes (laneRay), the clip before / now, the slice stream before / now (the same shifts of the start and the end as ordRay of stage 4: main moves them before the slice lists are made)
export function ordRay5(sc, which, opt = {}) {
  const st = laneRay(sc.planes.map(p => ({ n: p.n, w: p.w, g: p.g })), sc.o, sc.dir, sc.segCutMask);
  const cl = which === 'before' ? ordClipBefore(sc) : ordClipNow(sc, opt);
  if (cl.discard) return { discard: true };
  const t = Math.max(cl.t, 0) + sc.tShift, endT = cl.endT + sc.endShift;
  const slices = sc.sliceOpacity > 0 && st.segOrdN > 0 ? (which === 'before' ? ordSlicesBefore(sc, st, cl, t, endT) : ordSlicesNow(sc, st, cl, t, endT, opt)) : [];
  return { discard: false, t: cl.t, endT: cl.endT, capT: cl.capT, capPlane: cl.capPlane, slices };
}
