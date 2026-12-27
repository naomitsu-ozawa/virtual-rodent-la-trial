// the CT image of each dedicated section, drawn once into a flat picture of its plane while the sections stand still, and read from there (one read a slice) in place of the reads of the CT data, the classes, the child segments and their
// tables at every pixel of every frame (vr-view.js mapSlice, sliceMapOn). Made by the shader's own code (lateSlice, VRL_SLICE_MAKE), a strip a frame; while a section moves, or anything the image shows changes, the slices are drawn as before.
// Quest 3, mouse head, 30 cm, two sections at 90 degrees at rest, 456 MHz: without any CT image the frame is 1.3 ms shorter: the most this can give.
// The picture's colour is stored times its alpha, so that the linear filter does not darken the border of the tissue. Pure (no DOM / GL), unit-tested.

export const SLICE_MAP_STILL = 8; // the frames the sections must have stood still
export const SLICE_MAP_MAX = 2048; // the largest side of a picture
export const SLICE_MAP_STRIP = 1 << 18; // the pixels drawn a frame
const STEP = 256, MARGIN = 2; // the side is a multiple of STEP; texels kept free round the section

// The rectangle of the plane dot(n, p) = w that holds its cut through the box of half extents he (object space): {o, a, b: a point is o + a * u + b * v, u, v in 0..1; ru, rv: the rows [x, y, z, w] that give u and v of a point back; need: the texels a side
// must have for half a voxel a texel}, or null when the plane does not meet the box. vox: the voxels of the CT data on each axis
export function sliceFrame(n, w, he, vox) {
  const L = Math.hypot(n[0], n[1], n[2]); if (!(L > 0)) return null;
  const N = n.map(v => v / L), d = w / L, k = [0, 1, 2].reduce((m, i) => Math.abs(N[i]) < Math.abs(N[m]) - 1e-9 ? i : m, 0);
  let U = [0, 1, 2].map(i => (i === k ? 1 : 0) - N[i] * N[k]); const lu = Math.hypot(...U); U = U.map(v => v / lu);
  const V = [N[1] * U[2] - N[2] * U[1], N[2] * U[0] - N[0] * U[2], N[0] * U[1] - N[1] * U[0]], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  const add = p => { const u = dot(U, p), v = dot(V, p); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); };
  for (let ax = 0; ax < 3; ax++) for (let s = 0; s < 4; s++) { // the 12 edges
    const p = [0, 0, 0], b = (ax + 1) % 3, c = (ax + 2) % 3; p[b] = s & 1 ? he[b] : -he[b]; p[c] = s & 2 ? he[c] : -he[c];
    const rest = d - N[b] * p[b] - N[c] * p[c];
    if (Math.abs(N[ax]) > 1e-9) { const x = rest / N[ax]; if (Math.abs(x) <= he[ax] * (1 + 1e-9)) { p[ax] = x; add(p); } }
    else if (Math.abs(rest) <= 1e-9 * (he[0] + he[1] + he[2])) { p[ax] = -he[ax]; add(p); p[ax] = he[ax]; add(p); }
  }
  if (!(u1 >= u0)) return null;
  const half = 0.5 * Math.min(...he.map((h, i) => 2 * h / vox[i])), min = 4 * half; // (a plane that only touches the box: a small picture)
  return { U, V, N, d, u0, v0, lu: Math.max(u1 - u0, min), lv: Math.max(v1 - v0, min), need: Math.ceil(Math.max(u1 - u0, v1 - v0) / half) + 2 * MARGIN };
}
// the side of the pictures of these rectangles, and each rectangle grown by the margin at that side
export function sliceSize(frames, max = SLICE_MAP_MAX) { let s = STEP; for (const f of frames) if (f) s = Math.max(s, Math.ceil(f.need / STEP) * STEP); return Math.min(s, max); }
export function sliceRect(f, size) {
  const g = size / (size - 2 * MARGIN), lu = f.lu * g, lv = f.lv * g, u0 = f.u0 - (lu - f.lu) / 2, v0 = f.v0 - (lv - f.lv) / 2;
  return { o: [0, 1, 2].map(i => f.N[i] * f.d + f.U[i] * u0 + f.V[i] * v0), a: f.U.map(v => v * lu), b: f.V.map(v => v * lv), ru: [...f.U.map(v => v / lu), -u0 / lu], rv: [...f.V.map(v => v / lv), -v0 / lv] };
}

// Which pictures belong to this frame. frame(sig, refs): sig = the numbers the image depends on (null: no picture may be used), refs = the textures it is made from; -> true while the pictures of exactly these are ready. next(): the strip to draw now
// ({k: the section, y, h}) or null; plan(n, size) once the sections stand still (.wants), then the strips of the n pictures one after the other
export function createSliceMap({ still = SLICE_MAP_STILL, strip = SLICE_MAP_STRIP } = {}) {
  let last = null, held = [], calm = 0, plan = null, at = 0, ok = false;
  const drop = () => { calm = 0; plan = null; at = 0; ok = false; };
  return {
    get ready() { return ok; }, get wants() { return !ok && !plan && calm >= still; }, get busy() { return !!plan && !ok; },
    frame(sig, refs) {
      if (!sig) { if (last) { last = null; held = []; drop(); } return false; }
      let same = !!last && last.length === sig.length && held.length === refs.length;
      for (let i = 0; same && i < sig.length; i++) same = Math.abs(last[i] - sig[i]) < 1e-6; // (the planes are worked out again every frame: vr-cut-map.js)
      for (let i = 0; same && i < refs.length; i++) same = held[i] === refs[i];
      if (!same) { if (!last || last.length !== sig.length) last = new Float64Array(sig.length); last.set(sig); held = refs.slice(); drop(); return false; }
      if (!ok) calm++;
      return ok;
    },
    plan(n, size) { plan = { n, size, h: Math.max(1, Math.min(size, Math.floor(strip / size))) }; at = 0; },
    next() {
      if (!plan || ok) return null;
      const rows = Math.ceil(plan.size / plan.h), k = Math.floor(at / rows), y = (at % rows) * plan.h; at++;
      if (at >= rows * plan.n) ok = true; // drawn in this frame, read from the next one on
      return { k, y, h: Math.min(plan.h, plan.size - y) };
    },
    drop() { last = null; held = []; drop(); },
  };
}
