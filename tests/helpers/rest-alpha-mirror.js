// CPU mirror of the VRL_SEGCUT march for the rest-alpha tests: synthetic tissues (nested, side by side, overlapping, with children), the opaque events loop (jumps from the combined alpha, the cut field of
// target 1, the NEAREST child index, cap block, bisection / secant refinement, slice signature, ordinary-section tint) in grid-index space (voxel i spans [i, i+1), centre i + 0.5), and a plain reference build of the
// rest alpha that the production worker function is compared with. Test code only.
import { euclideanDistanceBytes, morph3 } from '../../docs/distance-field.js';
import { segCutFieldBytes } from '../../docs/vr-segcut-field.js';

// ---------- synthetic volume: per-slot class bytes (>=128 inside), smooth edge (~+-1.5 voxel ramp)
export function makeVolume(dims, shapes) { // shapes: per slot list of {type, ...} in unit coords
  const [W, H, D] = dims, n = W * H * D, bytes = shapes.map(() => new Uint8Array(n));
  const sc = Math.min(W, H, D);
  for (let z = 0; z < D; z++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = x + W * (y + H * z), u = (x + 0.5) / W, v = (y + 0.5) / H, w = (z + 0.5) / D;
    for (let s = 0; s < shapes.length; s++) {
      let best = -1e9;
      for (const sh of shapes[s]) {
        let sd; // positive inside, in voxels
        if (sh.t === 'e') { const a = (u - sh.c[0]) / sh.r[0], b = (v - sh.c[1]) / sh.r[1], c = (w - sh.c[2]) / sh.r[2]; sd = (1 - Math.sqrt(a * a + b * b + c * c)) * Math.min(sh.r[0] * W, sh.r[1] * H, sh.r[2] * D); }
        else { // capsule a->b radius r (unit of min dim)
          const ax = sh.a[0] * W, ay = sh.a[1] * H, az = sh.a[2] * D, bx = sh.b[0] * W, by = sh.b[1] * H, bz = sh.b[2] * D, px = u * W, py = v * H, pz = w * D;
          const abx = bx - ax, aby = by - ay, abz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / (abx * abx + aby * aby + abz * abz)));
          const dx = px - (ax + abx * t), dy = py - (ay + aby * t), dz = pz - (az + abz * t); sd = sh.r * sc - Math.sqrt(dx * dx + dy * dy + dz * dz);
        }
        if (sd > best) best = sd;
      }
      const b = Math.round(127.5 + 85 * best); bytes[s][i] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
  }
  return bytes;
}
export const E = (c, r) => ({ t: 'e', c, r });
export const K = (a, b, r) => ({ t: 'k', a, b, r });

const fr = Math.fround;
export const mkRnd = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const now = () => performance.now();

// ---------------- scenes
// A nested (the study's scene: body ellipsoid contains spine/lungs), B side-by-side (disjoint organs), C overlap (inner-ear like: overlapping shells, a vessel through both, a small body in the overlap)
const blob3 = (u, v, w, L) => { for (let k = 0; k < L.length; k++) { const [a, b, c, r] = L[k]; if ((u - a) ** 2 + (v - b) ** 2 + (w - c) ** 2 < r * r) return k + 1; } return 0; };
export function makeScene(name, dims) {
  const [W, H, D] = dims, n = W * H * D;
  let shapes, gfun, kidsFlag;
  if (name === 'A') {
    shapes = [[K([0.5, 0.5, 0.05], [0.5, 0.5, 0.95], 0.04), E([0.5, 0.5, 0.15], [0.14, 0.12, 0.1]), K([0.3, 0.5, 0.4], [0.7, 0.5, 0.45], 0.03)], [E([0.36, 0.5, 0.6], [0.1, 0.16, 0.12]), E([0.64, 0.5, 0.6], [0.1, 0.16, 0.12])], [E([0.5, 0.5, 0.5], [0.4, 0.3, 0.44])], [K([0.5, 0.2, 0.1], [0.5, 0.8, 0.9], 0.025), K([0.2, 0.5, 0.3], [0.8, 0.5, 0.6], 0.02)]];
    kidsFlag = [true, false, true, false];
    gfun = (c, x, y, z) => (c[0] >= 128 && z > D / 2) ? 4 : c[2] >= 128 ? blob3(x / W, y / H, z / D, [[0.35, 0.5, 0.35, 0.14], [0.66, 0.5, 0.4, 0.14], [0.5, 0.36, 0.56, 0.14]]) : 0;
  } else if (name === 'B') {
    shapes = [[E([0.25, 0.3, 0.25], [0.16, 0.2, 0.1]), E([0.25, 0.3, 0.5], [0.1, 0.12, 0.08])], [E([0.72, 0.3, 0.3], [0.18, 0.2, 0.12])], [E([0.3, 0.72, 0.72], [0.2, 0.2, 0.2])], [E([0.74, 0.7, 0.72], [0.14, 0.18, 0.2]), K([0.74, 0.7, 0.3], [0.74, 0.7, 0.5], 0.03)]];
    kidsFlag = [false, false, true, false];
    gfun = (c, x, y, z) => c[2] >= 128 ? blob3(x / W, y / H, z / D, [[0.22, 0.7, 0.7, 0.1], [0.38, 0.74, 0.74, 0.1], [0.3, 0.62, 0.84, 0.1]]) : 0;
  } else { // C overlap
    shapes = [[E([0.45, 0.5, 0.5], [0.3, 0.25, 0.3])], [E([0.62, 0.5, 0.5], [0.25, 0.2, 0.28])], [K([0.2, 0.5, 0.2], [0.8, 0.5, 0.8], 0.05)], [E([0.52, 0.5, 0.5], [0.1, 0.1, 0.12]), K([0.1, 0.1, 0.1], [0.4, 0.2, 0.3], 0.03)]];
    kidsFlag = [true, false, false, false];
    gfun = (c, x, y, z) => c[0] >= 128 ? blob3(x / W, y / H, z / D, [[0.35, 0.5, 0.4, 0.1], [0.45, 0.5, 0.6, 0.1], [0.55, 0.45, 0.5, 0.1]]) : 0;
  }
  const cls = makeVolume(dims, shapes), G = new Uint8Array(n), c4 = [0, 0, 0, 0];
  for (let z = 0, i = 0; z < D; z++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { c4[0] = cls[0][i]; c4[1] = cls[1][i]; c4[2] = cls[2][i]; c4[3] = cls[3][i]; G[i] = gfun(c4, x, y, z); }
  const dist = cls.map(c => insideDist(c, dims));
  return { name, dims, n, cls, G, dist, kidsFlag, alpha: alphaOf(dist, 15, n) };
}
export const insideDist = (c, dims) => { const n = c.length, b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = c[i] >= 128 ? 1 : 0; return euclideanDistanceBytes(b, dims, null); };
export const alphaOf = (dist, mask, n) => { const a = new Uint8Array(n).fill(255); for (let s = 0; s < dist.length; s++) if ((mask >> s) & 1) { const d = dist[s]; for (let i = 0; i < n; i++) if (d[i] < a[i]) a[i] = d[i]; } return a; };

// today's cut-side field of the first slot target (vr-segcut-field.js: kept children as seeds + the other shown slots' distance bytes)
export function todayField(sc, T) {
  const k = T.findIndex(t => t.kind === 'slot'); if (k < 0) return { k: -1, f: null };
  const s = T[k].slot;
  return { k, f: segCutFieldBytes(sc.cls[s], sc.kidsFlag[s] ? sc.G : null, [0, 1, 2, 3].filter(q => q !== s).map(q => sc.dist[q]), sc.dims, null) };
}

const dil3 = (a, dims) => { const b = new Uint8Array(a.length); morph3(a, b, dims, 1); return b; };

// ---------------- sampling
const cache = new Float64Array(5);
export function sample(data, p, out) { // out[0..3] = class tri (bytes scale), out[4] = alpha tri; cls arrays, alpha, dims
  const { dims, cls, alpha } = data, [W, H, D] = dims;
  const x = p[0] - 0.5, y = p[1] - 0.5, z = p[2] - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z), fx = x - x0, fy = y - y0, fz = z - z0;
  const xa = x0 < 0 ? 0 : x0 > W - 1 ? W - 1 : x0, xb = x0 + 1 < 0 ? 0 : x0 + 1 > W - 1 ? W - 1 : x0 + 1, ya = y0 < 0 ? 0 : y0 > H - 1 ? H - 1 : y0, yb = y0 + 1 < 0 ? 0 : y0 + 1 > H - 1 ? H - 1 : y0 + 1, za = z0 < 0 ? 0 : z0 > D - 1 ? D - 1 : z0, zb = z0 + 1 < 0 ? 0 : z0 + 1 > D - 1 ? D - 1 : z0 + 1;
  const i000 = xa + W * (ya + H * za), i100 = xb + W * (ya + H * za), i010 = xa + W * (yb + H * za), i110 = xb + W * (yb + H * za), i001 = xa + W * (ya + H * zb), i101 = xb + W * (ya + H * zb), i011 = xa + W * (yb + H * zb), i111 = xb + W * (yb + H * zb);
  for (let s = 0; s < 5; s++) { const a = s < 4 ? cls[s] : alpha;
    const c00 = a[i000] * (1 - fx) + a[i100] * fx, c10 = a[i010] * (1 - fx) + a[i110] * fx, c01 = a[i001] * (1 - fx) + a[i101] * fx, c11 = a[i011] * (1 - fx) + a[i111] * fx;
    out[s] = (c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz; }
}
export const voxOf = (dims, p) => { const [W, H, D] = dims; return (Math.min(D - 1, Math.max(0, Math.floor(p[2]))) * H + Math.min(H - 1, Math.max(0, Math.floor(p[1])))) * W + Math.min(W - 1, Math.max(0, Math.floor(p[0]))); };

// ---------------- the march (the events loop of the SEGCUT program, opaque, without ordinary sections)
// data = {dims, cls[4], alpha, G, kidsFlag}; cfg = {T, planes, fieldK, field (Uint8 or null), shown (bitmask), refine:1}
export function march(data, ray, cfg, mode) { // mode: 'ref' (no jumps), 'jump'
  const { o, dir, t0, endT, step } = ray, { T, planes } = cfg, dims = data.dims, nT = T.length, shown = cfg.shown ?? 15, kidsFlag = data.kidsFlag;
  const iv = planes.map(pl => { const side = pl.n[0] * o[0] + pl.n[1] * o[1] + pl.n[2] * o[2] - pl.w, slope = pl.n[0] * dir[0] + pl.n[1] * dir[1] + pl.n[2] * dir[2], hit = Math.abs(slope) > 1e-8, cr = hit ? -side / slope : -1e30;
    return { a: hit ? (slope > 0 ? cr : -1e30) : (side < 0 ? 1e30 : -1e30), b: hit && slope <= 0 ? cr : 1e30, cr, en: hit && slope > 0 }; });
  const slotIv = s => { const k = T.findIndex(x => x.kind === 'slot' && x.slot === s); return k < 0 ? null : iv[k]; };
  const childIv = c => { const k = T.findIndex(x => x.kind === 'child' && x.child === c); return k < 0 ? null : iv[k]; };
  const cutAt = (s, G, tt) => { const si = slotIv(s); let cut = si ? (tt < si.a || tt > si.b) : false; if (G >= 1) { if (cut && kidsFlag[s]) cut = false; const ci = childIv(G); if (!cut && ci) cut = tt < ci.a || tt > ci.b; } return cut; };
  const at = k => fr(t0 + k * step), posAt = t => [fr(o[0] + dir[0] * t), fr(o[1] + dir[1] * t), fr(o[2] + dir[2] * t)];
  const q = new Float64Array(5);
  const chainAt = p => { sample(data, p, q); for (let s = 0; s < 4; s++) if (((shown >> s) & 1) && q[s] >= 127.5) return s; return -1; };
  const dl = 0.01 * step; let capT = -1; for (const v of iv) if (v.en && v.cr >= t0 && v.cr <= endT && (capT < 0 || v.cr < capT)) capT = v.cr;
  const faceAfter = tmin => { let best = 1e30; for (const v of iv) if (v.en && v.cr > tmin && v.cr < best) best = v.cr; return best; };
  const fk = cfg.field ? cfg.fieldK : -1, fv = fk >= 0 ? iv[fk] : null;
  let k = 0, iters = 0, prevValid = false, prevF = 0, previousT = t0; const fq = new Float64Array(5), ftmp = cfg.field ? { dims, cls: [cfg.field, cfg.field, cfg.field, cfg.field], alpha: cfg.field } : null;
  for (let guard = 0; guard < 200000; guard++) {
    const t = at(k); if (t > endT) return { kind: 'exit', t: 0, idx: -1, iters };
    iters++;
    if (capT >= 0 && t >= capT) { const cp = posAt(capT), ci = chainAt(cp), G = data.G[voxOf(dims, cp)];
      if (ci >= 0 && cutAt(ci, G, capT - dl) && !cutAt(ci, G, capT + dl)) return { kind: 'cap', t: capT, idx: ci, iters };
      const ft = faceAfter(capT + dl); capT = ft <= endT && ft < 1e30 ? ft : -1; }
    const p = posAt(t); sample(data, p, q); let dd;
    if (mode === 'ref') dd = 0;
    else {
      if (fv && (t < fv.a || t > fv.b)) { sample(ftmp, p, fq); dd = fr(fq[4]); if (dd >= 2.7 && fv.a > t) dd = Math.min(dd, fr(1.8 + (fv.a - t))); }
      else dd = fr(q[4]);
      if (dd >= 2.7 && k === 0) { for (let s = 0; s < 4; s++) if (((shown >> s) & 1) && q[s] >= 127.5) { dd = 0; break; } }
    }
    if (dd >= 2.7) { k += Math.max(1, Math.floor(fr(fr(dd - 1.8) / step))); prevValid = false; previousT = fr(at(k) - step * 0.05); continue; }
    let idx = -1, curF = -1; for (let s = 0; s < 4; s++) if (((shown >> s) & 1) && q[s] >= 127.5) { idx = s; curF = q[s] / 255 - 0.5; break; }
    if (idx >= 0 && cutAt(idx, data.G[voxOf(dims, p)], t)) { idx = -1; curF = -1; }
    if (idx >= 0) {
      const lo = prevValid ? previousT : previousT, nb = prevValid ? 6 : 2, iso = cfg.refine !== 0 && prevValid && prevF < 0;
      const res = { kind: 'hit', t, idx, iters, lo: prevValid ? previousT : previousT, nb, iso, f0: prevF, f1: curF, prevValid };
      res.refT = refineHit(data, ray, res, shown); return res;
    }
    prevValid = true; let m = -1e9; for (let s = 0; s < 4; s++) if (((shown >> s) & 1)) m = Math.max(m, q[s] / 255 - 0.5);
    prevF = idx >= 0 ? curF : m; previousT = t; k++;
  }
  throw new Error('guard');
}
function refineHit(data, ray, h, shown) {
  const { o, dir } = ray, dims = data.dims, q = new Float64Array(5), posAt = t => [fr(o[0] + dir[0] * t), fr(o[1] + dir[1] * t), fr(o[2] + dir[2] * t)];
  let lo = h.lo, hi = h.t, f0 = h.f0, f1 = h.f1; const idx = h.idx;
  const inside = (mid) => { sample(data, posAt(mid), q); let ins = q[idx] >= 127.5; for (let s = 0; s < idx; s++) if (((shown >> s) & 1) && q[s] >= 127.5) ins = false; return { ins, fm: q[idx] / 255 - 0.5 }; };
  if (h.iso) { for (let r = 0; r < 3; r++) { let mid = (lo + hi) * 0.5; if (r < 2 && Math.abs(f1 - f0) > 1e-6) mid = Math.min(hi - (hi - lo) * 0.02, Math.max(lo + (hi - lo) * 0.02, lo + (hi - lo) * (-f0 / (f1 - f0)))); const { ins, fm } = inside(mid); if (ins) { hi = mid; f1 = fm; } else { lo = mid; f0 = fm; } } }
  else for (let r = 0; r < 6; r++) { if (r >= h.nb) break; const mid = (lo + hi) * 0.5; const { ins } = inside(mid); if (ins) hi = mid; else lo = mid; }
  return hi;
}
// slice decision at each plane crossing (segSliceShown + the tint slot): signature string
export function sliceSig(data, ray, cfg) {
  const { o, dir, t0, endT, step } = ray, { T, planes } = cfg, dims = data.dims, shown = cfg.shown ?? 15, kidsFlag = data.kidsFlag, q = new Float64Array(5), dl = 0.01 * step; let sig = '';
  planes.forEach((pl, k) => { const side = pl.n[0] * o[0] + pl.n[1] * o[1] + pl.n[2] * o[2] - pl.w, slope = pl.n[0] * dir[0] + pl.n[1] * dir[1] + pl.n[2] * dir[2]; if (Math.abs(slope) <= 1e-8) return; const cr = -side / slope; if (cr < t0 || cr > endT) return;
    const p = [fr(o[0] + dir[0] * cr), fr(o[1] + dir[1] * cr), fr(o[2] + dir[2] * cr)]; sample(data, p, q); let ci = -1; for (let s = 0; s < 4; s++) if (((shown >> s) & 1) && q[s] >= 127.5) { ci = s; break; }
    const iv = planes.map(pp => { const sd = pp.n[0] * o[0] + pp.n[1] * o[1] + pp.n[2] * o[2] - pp.w, sl = pp.n[0] * dir[0] + pp.n[1] * dir[1] + pp.n[2] * dir[2], h = Math.abs(sl) > 1e-8, c = h ? -sd / sl : -1e30; return { a: h ? (sl > 0 ? c : -1e30) : (sd < 0 ? 1e30 : -1e30), b: h && sl <= 0 ? c : 1e30 }; });
    const slotIv = s => { const kk = T.findIndex(x => x.kind === 'slot' && x.slot === s); return kk < 0 ? null : iv[kk]; }, childIv = c => { const kk = T.findIndex(x => x.kind === 'child' && x.child === c); return kk < 0 ? null : iv[kk]; };
    const G = data.G[voxOf(dims, p)];
    const cutAt = (s, tt) => { const si = slotIv(s); let cut = si ? (tt < si.a || tt > si.b) : false; if (G >= 1) { if (cut && kidsFlag[s]) cut = false; const c2 = childIv(G); if (!cut && c2) cut = tt < c2.a || tt > c2.b; } return cut; };
    const shownS = ci >= 0 && cutAt(ci, cr - dl) !== cutAt(ci, cr + dl); sig += k + ':' + (shownS ? ci : '-') + ';'; });
  return sig;
}
// the tint slot a plain (ordinary) section's slice would read at its crossing: chain of the bytes there
export function ordinaryTint(data, ray, pl, shown = 15) { const { o, dir, t0, endT } = ray, side = pl.n[0] * o[0] + pl.n[1] * o[1] + pl.n[2] * o[2] - pl.w, slope = pl.n[0] * dir[0] + pl.n[1] * dir[1] + pl.n[2] * dir[2]; if (Math.abs(slope) <= 1e-8) return -2; const cr = -side / slope; if (cr < t0 || cr > endT) return -2; const q = new Float64Array(5); sample(data, [fr(o[0] + dir[0] * cr), fr(o[1] + dir[1] * cr), fr(o[2] + dir[2] * cr)], q); for (let s = 0; s < 4; s++) if (((shown >> s) & 1) && q[s] >= 127.5) return s; return -1; }

export function makeRays(sc, rnd, count, normals, step = 0.85) {
  const [W, H, D] = sc.dims, c = [W / 2, H / 2, D / 2], R = Math.hypot(W, H, D), rays = [];
  while (rays.length < count) {
    let u = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], l = Math.hypot(...u); if (l < 1e-3) continue; u = u.map(v => v / l);
    const o = [c[0] + u[0] * R, c[1] + u[1] * R, c[2] + u[2] * R], tg = [W * (0.1 + 0.8 * rnd()), H * (0.1 + 0.8 * rnd()), D * (0.1 + 0.8 * rnd())];
    let d = [tg[0] - o[0], tg[1] - o[1], tg[2] - o[2]]; l = Math.hypot(...d); d = d.map(v => v / l);
    if (rnd() < 0.1 && normals.length) { const n = normals[Math.floor(rnd() * normals.length)], pr = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; d = d.map((v, i) => v - pr * n[i] + (rnd() < 0.5 ? 0 : 1e-7 * (rnd() - 0.5))); l = Math.hypot(...d); d = d.map(v => v / l); } // grazing
    let t0 = -1e30, t1 = 1e30; for (let a = 0; a < 3; a++) { if (Math.abs(d[a]) < 1e-12) { if (o[a] < 0 || o[a] > sc.dims[a]) { t0 = 1; t1 = 0; } continue; } const ta = (0 - o[a]) / d[a], tb = (sc.dims[a] - o[a]) / d[a]; t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb)); }
    if (t0 >= t1) continue; rays.push({ o: o.map(fr), dir: d.map(fr), t0: fr(t0), endT: fr(t1), step });
  }
  return rays;
}
export const unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
export const randomPlane = (rnd, dims) => { const n = unit([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), c = [dims[0] * (0.35 + 0.3 * rnd()), dims[1] * (0.35 + 0.3 * rnd()), dims[2] * (0.35 + 0.3 * rnd())]; return { n, w: n[0] * c[0] + n[1] * c[1] + n[2] * c[2] }; };
export const TARGETSETS = {
  slots: [{ kind: 'slot', slot: 2 }, { kind: 'slot', slot: 0 }, { kind: 'slot', slot: 1 }, { kind: 'slot', slot: 3 }],
  pc: [{ kind: 'slot', slot: 2 }, { kind: 'child', child: 2, parent: 2 }, { kind: 'slot', slot: 0 }, { kind: 'slot', slot: 1 }],
  kids: [{ kind: 'child', child: 2, parent: 2 }, { kind: 'child', child: 3, parent: 2 }, { kind: 'child', child: 4, parent: 0 }, { kind: 'child', child: 1, parent: 2 }],
  cslots: [{ kind: 'slot', slot: 0 }, { kind: 'slot', slot: 1 }, { kind: 'slot', slot: 2 }, { kind: 'slot', slot: 3 }],
  cpc: [{ kind: 'slot', slot: 0 }, { kind: 'child', child: 2, parent: 0 }, { kind: 'slot', slot: 1 }, { kind: 'slot', slot: 3 }],
};

// ---------------- D2: alpha-only in-place bake. Class bytes stay as they are; alpha = exact distance to the kept hit surfaces:
// every slot's original boundary voxels (dist_s == 0) except those of tissue that is cut away deeper than delta from its plane (+ the boundary of kept children / kept siblings inside a cut parent: no class boundary marks them)
export function edtSeeds(seeds, dims, scratchD) { // same passes as distance-field.js euclideanDistanceBytes, seeds given
  const [w, h, d] = dims, n = w * h * d, wh = w * h, D = scratchD || new Int32Array(n), CAP2 = 65536;
  for (let i = 0; i < n; i++) D[i] = seeds[i] ? 0 : CAP2;
  for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) { const r = z * wh + y * w; let last = -1;
    for (let x = 0; x < w; x++) { if (D[r + x] === 0) last = x; else if (last >= 0) { const q = x - last, s = q * q; if (s < D[r + x]) D[r + x] = s; } }
    last = -1; for (let x = w - 1; x >= 0; x--) { if (D[r + x] === 0) last = x; else if (last >= 0) { const q = last - x, s = q * q; if (s < D[r + x]) D[r + x] = s; } } }
  const m = Math.max(h, d), f = new Int32Array(m), v = new Int32Array(m), zs = new Float64Array(m + 1);
  const line = (len, base, stride) => { let any = false; for (let q = 0; q < len; q++) { const x = D[base + q * stride]; f[q] = x; if (x < CAP2) any = true; } if (!any) return; let k = 0; v[0] = 0; zs[0] = -1e30; zs[1] = 1e30;
    for (let q = 1; q < len; q++) { const fq = f[q] + q * q; let s; for (;;) { const p = v[k]; s = (fq - (f[p] + p * p)) / (2 * (q - p)); if (s <= zs[k]) k--; else break; } k++; v[k] = q; zs[k] = s; zs[k + 1] = 1e30; }
    k = 0; for (let q = 0; q < len; q++) { while (zs[k + 1] < q) k++; const p = v[k], e = q - p, g = e * e + f[p]; D[base + q * stride] = g < CAP2 ? g : CAP2; } };
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) line(h, z * wh + x, w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) line(d, y * w + x, wh);
  const out = new Uint8Array(n); for (let i = 0; i < n; i++) { const t = Math.floor(Math.sqrt(D[i])); out[i] = t > 255 ? 255 : t; } return out;
}
export function bakeAlphaOnly(sc, T, planes, opts = {}) {
  const { dims, n } = sc, [W, H, D] = dims, stepMax = opts.stepMax ?? 3.0, M = opts.margin ?? 0, shown = opts.shown ?? 15, kidSeeds = opts.kidSeeds !== false, t0 = now();
  const cutPos = [0, 1, 2, 3].map(() => null); const cut = [0, 1, 2, 3].map(() => null); const cutW = [0, 1, 2, 3].map(() => null); // cut-away tissue per slot (deep) / possibly cut (wide)
  const kept = [0, 1, 2, 3].map(() => null); // kept-kid / kept-sibling voxels per slot (interface seeds)
  const tm = {};
  const t1 = now();
  for (let k = 0; k < T.length; k++) {
    const tg = T[k], pl = planes[k], s = tg.kind === 'slot' ? tg.slot : tg.parent, L1 = Math.sqrt(3), Dl = L1 + stepMax + 2.7 + M;
    if (!cut[s]) { cut[s] = new Uint8Array(n); cutW[s] = new Uint8Array(n); cutPos[s] = new Uint8Array(n); } const cp = cutPos[s]; const cm = cut[s], cw = cutW[s], cl = sc.cls[s];
    let km = null; if (tg.kind === 'child' || sc.kidsFlag[s]) { if (!kept[s]) kept[s] = new Uint8Array(n); km = kept[s]; }
    for (let z = 0, i = 0; z < D; z++) for (let y = 0; y < H; y++) { const base = pl.n[1] * (y + 0.5) + pl.n[2] * (z + 0.5) - pl.w; for (let x = 0; x < W; x++, i++) {
      { const g0 = sc.G[i]; if (base + pl.n[0] * (x + 0.5) < -Dl && (tg.kind === 'slot' ? (!sc.kidsFlag[s] || g0 === 0) : g0 === tg.child)) cp[i] = 1; }
      if (cl[i] < 128) continue;
      const g = sc.G[i];
      if (tg.kind === 'slot') { if (sc.kidsFlag[s] && g >= 1) { km[i] = 1; continue; } { const dd = base + pl.n[0] * (x + 0.5); if (dd < -Dl) cm[i] = 1; if (dd < L1 + 0.5 + M) cw[i] = 1; } }
      else { if (g === tg.child) { const dd = base + pl.n[0] * (x + 0.5); if (dd < -Dl) cm[i] = 1; if (dd < L1 + 0.5 + M) cw[i] = 1; } else km[i] = 1; }
    } }
  }
  tm.mask = now() - t1; const t2 = now();
  const seeds = new Uint8Array(n); let dropped = 0, kept0 = 0;
  for (let s = 0; s < 4; s++) if ((shown >> s) & 1) { const d = sc.dist[s], cm = cut[s], cl = sc.cls[s]; let cutNb = null, keptNb = null, lp = null;
    if (cm) { // a cut higher-priority slot's edge exposes kept lower-priority tissue behind it: keep that edge's seeds (lower-priority tissue that is not itself cut away deep)
      const q = new Uint8Array(n); for (let t = s + 1; t < 4; t++) if ((shown >> t) & 1) { const c2 = sc.cls[t], cm2 = cut[t], k2 = kept[t]; for (let i = 0; i < n; i++) if (c2[i] >= 128 && (!cm2 || !cm2[i] || (k2 && k2[i]))) q[i] = 1; } lp = dil3(q, dims); }
    if (cm) { cutNb = dil3(cm, dims); const kq = new Uint8Array(n); for (let i = 0; i < n; i++) if (cl[i] >= 128 && !cm[i]) kq[i] = 1; keptNb = dil3(kq, dims); }
    for (let i = 0; i < n; i++) if (d[i] === 0) { if (cm && !lp[i] && (cm[i] || (cl[i] < 128 && cutPos[s][i] && cutNb[i] && !keptNb[i]))) dropped++; else { seeds[i] = 1; } } }
  if (kidSeeds) for (let s = 0; s < 4; s++) if (cut[s] && kept[s] && ((shown >> s) & 1)) { const nb = dil3(cutW[s], dims), km = kept[s]; for (let i = 0; i < n; i++) if (nb[i] && km[i]) seeds[i] = 1; }
  tm.seeds = now() - t2; const t3 = now();
  const alpha = edtSeeds(seeds, dims); tm.edt = now() - t3;
  const alphaOld = alphaOf(sc.dist, shown, n); let raised = 0, shrunk = 0, nCh = 0, x0 = W, y0 = H, z0 = D, x1 = -1, y1 = -1, z1 = -1, rx0 = W, ry0 = H, rz0 = D, rx1 = -1, ry1 = -1, rz1 = -1;
  for (let z = 0, i = 0; z < D; z++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const a = alpha[i], o = alphaOld[i]; if (a !== o) { nCh++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; if (a > o) { raised++; if (x < rx0) rx0 = x; if (x > rx1) rx1 = x; if (y < ry0) ry0 = y; if (y > ry1) ry1 = y; if (z < rz0) rz0 = z; if (z > rz1) rz1 = z; } else shrunk++; } }
  const bx = (a0, b0, c0, a1, b1, c1) => a1 < 0 ? null : { lo: [a0, b0, c0], size: [a1 - a0 + 1, b1 - b0 + 1, c1 - c0 + 1] };
  return { seeds, alpha, alphaOld, raised, shrunk, nChanged: nCh, box: bx(x0, y0, z0, x1, y1, z1), raisedBox: bx(rx0, ry0, rz0, rx1, ry1, rz1), dropped, ms: now() - t0, tm };
}
