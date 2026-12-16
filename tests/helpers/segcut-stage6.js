// Pure-JavaScript mirrors for stage 6 of the single dedicated-section program: dedicated sections while a part is taken out (tests/unit/vr-segcut-stage6.test.js). Each function is written as the shader has it
// (docs/vr-view.js). No GPU is involved: these are the rules of the text, run on random rays.
// Element 1 (ordinary sections of a holder without a dedicated section): the plane loop's slice list before (a list with equal crossings twice) against the lane form of the part program (ordLeft, ordCount).
// Element 2 (a march of a holder with dedicated sections): the picture rule against the part program (route a, the field and the tables of the part decide the tissue) and the ordinary program on the baked
// classification (route b), with the lanes of the holder only.
import { PREC, dot3, mk, unit, laneRay, laneCutAt, laneFace, laneSlice, laneInsert, posAt } from './segcut-rules.js';
import { mixedScene, ordClipBefore } from './segcut-stage4.js';
import { ordClipNow, ordSlice } from './segcut-stage5.js';

// ---------------------------------------------------------------- element 1
// a holder with no dedicated section: every plane is an ordinary section (mixedScene without its dedicated planes; its equal planes and equal crossings stay)
export function plainScene(r) {
  const sc = mixedScene(r);
  sc.planes.forEach(p => { p.g = 0; p.clip = r() < 0.5; });
  return sc;
}
// the slice list of the programs without dedicated sections: every crossing inside [t - 1e-5, endT + 1e-5], sorted, equal ones twice
export function plainSlices(sc, cl, t, endT) {
  const sliceT = [];
  for (let i = 0; i < 10; i++) { if (i >= sc.planes.length) break; if (cl.crossT[i] >= t - PREC && cl.crossT[i] <= endT + PREC) sliceT.push(cl.crossT[i]); }
  for (let i = 1; i < 10; i++) { if (i >= sliceT.length) break; const k = sliceT[i]; let j = i - 1; while (j >= 0 && sliceT[j] > k) { sliceT[j + 1] = sliceT[j]; j--; } sliceT[j + 1] = k; }
  return sliceT.map(v => [v, true]);
}
// the part program's slices of a holder with no dedicated section: ordSlice per plane, the queue of the dedicated lanes empty, takeLaneSlice with ordLeft / ordCount. `dedupe` is the broken rule (ordLeft always 1: equal crossings one slice)
export function partSlicesNoDed(sc, cl, t, endT, opt = {}) {
  const ord = cl.ord.map(v => [...v]), planeCount = sc.planes.length, none = [1e30, 1e30, 1e30, 1e30];
  const lo = Math.max(t, -1e30) - PREC, hi = Math.min(endT, 1e30) + PREC, lw = [false, false, false, false];
  for (let i = 0; i < 10; i++) { if (!(planeCount > i)) break; const g = Math.floor(i / 4), k = i % 4; ord[g][k] = ordSlice(ord[g][k], lo, hi, none, lw); }
  const m4 = v => Math.min(Math.min(v[0], v[1]), Math.min(v[2], v[3]));
  let ordHead = m4(ord[0]); if (planeCount > 4) ordHead = Math.min(ordHead, m4(ord[1])); if (planeCount > 8) ordHead = Math.min(ordHead, Math.min(ord[2][0], ord[2][1]));
  const after = d => { let m = [1e30, 1e30, 1e30, 1e30]; m = m.map((x, k) => Math.min(x, ord[0][k] > d ? ord[0][k] : 1e30)); if (planeCount > 4) m = m.map((x, k) => Math.min(x, ord[1][k] > d ? ord[1][k] : 1e30)); let r = m4(m); if (planeCount > 8) r = Math.min(r, Math.min(ord[2][0] > d ? ord[2][0] : 1e30, ord[2][1] > d ? ord[2][1] : 1e30)); return r; };
  const count = v => [...ord[0], ...ord[1], ...ord[2]].filter(x => x === v).length; // ordCount: all twelve components
  let ordLeft = opt.dedupe ? 1 : count(ordHead);
  const out = []; let guard = 0;
  for (;;) {
    if (!(ordHead < 1e30)) break; if (++guard > 40) throw new Error('slice queue does not drain');
    const d = ordHead; out.push([d, true]); ordLeft -= 1;
    if (ordLeft > 0.5) continue;
    ordHead = after(d); ordLeft = opt.dedupe ? 1 : count(ordHead);
  }
  return out;
}
// one ray: start, end, cap, cap plane, discard and the slices, before (the plane loop) and now (the lane form), the same shifts of the start and the end as ordRay of stage 5
export function ordRay6(sc, which, opt = {}) {
  const cl = which === 'before' ? ordClipBefore(sc) : ordClipNow(sc, opt);
  if (cl.discard) return { discard: true };
  const t = Math.max(cl.t, 0) + sc.tShift, endT = cl.endT + sc.endShift;
  const slices = sc.sliceOpacity > 0 && sc.planes.length > 0 ? (which === 'before' ? plainSlices(sc, cl, t, endT) : partSlicesNoDed(sc, cl, t, endT, opt)) : [];
  return { discard: false, t: cl.t, endT: cl.endT, capT: cl.capT, capPlane: cl.capPlane, slices };
}

// ---------------------------------------------------------------- element 2
// the volume: 8 x 8 x 8 cells over [-2, 2]^3; a cell is empty or a tissue of a segment slot 0..3, and belongs to the body or to the part taken out (holder 0 / 1)
export function makeWorld(r) {
  const label = new Int8Array(512), holder = new Int8Array(512);
  const density = 0.3 + r() * 0.6, partShare = 0.2 + r() * 0.6;
  for (let i = 0; i < 512; i++) { label[i] = r() < density ? Math.floor(r() * 4) : -1; holder[i] = r() < partShare ? 1 : 0; }
  return { label, holder };
}
const cellOf = p => { const ix = Math.floor((p[0] + 2) * 2), iy = Math.floor((p[1] + 2) * 2), iz = Math.floor((p[2] + 2) * 2); return ix < 0 || iy < 0 || iz < 0 || ix > 7 || iy > 7 || iz > 7 ? -1 : ix + 8 * iy + 64 * iz; };
// the classification baked for a holder: the tissue of the others is empty in it (the baked bytes route b reads)
export function bakeFor(world, h) { const b = new Int8Array(512); for (let i = 0; i < 512; i++) b[i] = world.holder[i] === h ? world.label[i] : -1; return b; }

// a scene: a ray, a world and up to four dedicated frames (four in all, as the page allows), each on one holder with a target slot
export function holderScene(r, opt = {}) {
  const pick = n => Math.floor(r() * n);
  const dir = unit([r() - 0.5, r() - 0.5, r() - 0.5]), o = [(r() - 0.5) * 6, (r() - 0.5) * 6, (r() - 0.5) * 6];
  const world = makeWorld(r), nF = opt.noFrames ? 0 : 1 + pick(4), frames = [];
  for (let k = 0; k < nF; k++) {
    let tAt = 1 + r() * 4; const n = unit([r() - 0.5, r() - 0.5, r() - 0.5]);
    let g = 1 + pick(r() < 0.5 ? 2 : 4), holder = r() < 0.5 ? 0 : 1;
    if (r() < 0.7) for (let tr = 0; tr < 12; tr++) { const c = cellOf(posAt(o, dir, tAt)); if (c >= 0 && world.label[c] >= 0) { g = world.label[c] + 1; holder = world.holder[c]; break; } tAt = 1 + r() * 4; } // mostly a frame whose crossing lies on tissue of its target and its holder
    const w = r() < 0.85 ? dot3(n, posAt(o, dir, tAt)) : (r() - 0.5) * 3; // mostly a plane through the ray inside the volume
    frames.push({ n, w, g, holder });
  }
  if (nF >= 2 && r() < 0.3) { const a = frames[pick(nF)], b = frames[pick(nF)]; b.n = a.n.map(x => -x); b.w = -a.w + (r() < 0.5 ? 0.3 : -0.3) * r(); b.g = a.g; } // two planes on one target: a slab
  return { o, dir, world, frames, step: 0.03 + r() * 0.05, t0: 0, endT: 7 };
}
// the lanes of a holder: its own frames only (the host: segLanesSet of the holder's own uniform object). `all` is a broken rule: the frames of every holder
const lanesOf = (sc, h, all) => laneRay(sc.frames.filter(f => all || f.holder === h).map(f => ({ n: f.n, w: f.w, g: f.g })), sc.o, sc.dir, 0);
// the picture rule, from the geometry alone: a sample is kept when it is tissue of the holder and no frame of the holder with that tissue's target has it on its cut side
// (`ignoreTarget` / `ignoreHolder` are broken rules)
const geoCut = (sc, h, L, p, opt = {}) => sc.frames.some(f => (opt.ignoreHolder || f.holder === h) && (opt.ignoreTarget || f.g === L + 1) && dot3(f.n, p) - f.w < 0);
const nearBoundary = (sc, p) => sc.frames.some(f => Math.abs(dot3(f.n, p) - f.w) < 1e-7);
function tissueRef(sc, h, p) { const c = cellOf(p); return c < 0 || sc.world.holder[c] !== h ? -1 : sc.world.label[c]; }
// route a (the part program of the holder): the part's tables decide the tissue (its own cells of the original classification)
function tissueA(sc, h, p) { return tissueRef(sc, h, p); }
// route b (the ordinary program on the baked classification of the holder): the baked byte of the cell; `leak` is the broken rule: the original classification is read (the tissue of the others is not empty)
function tissueB(sc, h, p, bake, opt) { const c = cellOf(p); return c < 0 ? -1 : opt.leak ? sc.world.label[c] : bake[c]; }

// one march of holder h by one rule: first kept sample, last kept sample (the exit), the cap faces drawn up to the first kept sample. rule: 'ref' | 'a' | 'b'
export function marchHolder(sc, h, rule, opt = {}) {
  const st = lanesOf(sc, h, opt.allFrames), bake = rule === 'b' ? (sc.bakes ||= [bakeFor(sc.world, 0), bakeFor(sc.world, 1)])[h] : null;
  const tissue = p => rule === 'b' ? tissueB(sc, h, p, bake, opt) : tissueA(sc, h, p);
  // the cut test of a sample: the program's `idx>=0&&sgOn&&segCutKept(...)`; the reference reads the geometry
  const cutAt = (L, t, p) => rule === 'ref' ? geoCut(sc, h, L, p, opt) : (opt.ignoreTarget ? st.sgOn && [0, 1, 2, 3].some(s => laneCutAt(st, s, t, p, 0, 0, false) && ((st.sgM >> s) & 1) === 1) : st.sgOn && laneCutAt(st, L, t, p, 0, 0, false));
  const step = sc.step, dl = 0.01 * step; let first = -1, last = -1, bad = false;
  for (let k = 0; ; k++) {
    const t = sc.t0 + k * step; if (t > sc.endT) break;
    const p = posAt(sc.o, sc.dir, t), L = tissue(p);
    if (L >= 0 && nearBoundary(sc, p)) bad = true;
    if (L >= 0 && !cutAt(L, t, p)) { if (first < 0) first = k; last = k; }
  }
  const caps = [];
  // the cap faces: the entering crossing of a frame of the holder where the tissue is cut just before and kept just after (the shader's cap block, segPlane > 0)
  const frames = sc.frames.filter(f => opt.allFrames || f.holder === h);
  for (const f of frames) {
    const slope = dot3(f.n, sc.dir); if (!(Math.abs(slope) > 1e-8) || !(slope > 0)) continue;
    const cr = -(dot3(f.n, sc.o) - f.w) / slope; if (!(cr > sc.t0 && cr <= sc.endT)) continue;
    const p = posAt(sc.o, sc.dir, cr), L = tissue(p); if (L < 0) continue;
    if (nearBoundary(sc, posAt(sc.o, sc.dir, cr - dl)) && false) bad = true;
    const before = cutAt(L, cr - dl, posAt(sc.o, sc.dir, cr - dl)), after = cutAt(L, cr + dl, posAt(sc.o, sc.dir, cr + dl));
    if (before && !after) caps.push(+cr.toFixed(9));
  }
  caps.sort((a, b) => a - b);
  const hitT = first < 0 ? 1e30 : sc.t0 + first * step;
  return { first, last, caps: caps.filter(c => c <= hitT + step), bad };
}
// the six numbers of a scene: both holders by the rule, the part program and the baked route
export function sceneResult(sc, rule, opt = {}) { return [0, 1].map(h => marchHolder(sc, h, rule, opt)); }
export { mk, laneFace, laneSlice, laneInsert };
