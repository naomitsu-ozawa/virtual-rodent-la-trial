import { describe, it, expect } from 'vitest';
import { segCutFieldBytes, segCutKidFieldBytes, packSegCutCls, segCutFieldUse, segCutOwnVoxel, segCutCutsNothing, createSegCutOwn, createSegCutField } from '../../docs/vr-segcut-field.js';
import { euclideanDistanceBytes, combineClassificationDistance } from '../../docs/distance-field.js';
import { comboWorkerSource } from '../../docs/vr-combo-rebuild.js';

// Child segments, three stored segments (VRL_CHILDREN, no VRL_CLS4) of the selective section (VRL_SEGCUT):
//  (1) the cut side's field carries the class bytes (RGBA8, packSegCutCls): the landing of every ray equals that of the R8 field + clsTex read of,
//  (2) a section on a CHILD segment has a field of its own (segCutKidFieldBytes): the jump inside the cut child no longer skips the neighbouring child's surface,
//  (3) a section on a parent whose every voxel has a child cuts nothing (segCutCutsNothing).
// The model is the events loop of docs/vr-view.js (cut side from the field, normal side from the combined alpha, the entry sample on a face, the creep and the caps) against the every-sample march: the first
// event (a cap, or a sample that is a hit candidate: the first shown slot inside by trilinear class >= 0.5, not cut) of single steps. A ray is a difference when the model's landing is not the baseline's.

const W = 26, H = 22, D = 24, N = W * H * D, DIMS = [W, H, D], STEP = 0.85, JKA = 1;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const prng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// slots 0 (a blob / shell, no child), 1 (a parent: children 1, 2, 3 in blocks, a strip of its own voxels at the bottom: y < 4), 2 (a parent covered by children 4 and 5 in blocks: nothing of its own).
// overlap: slot 0 may share voxels with slot 1 (two slots inside one voxel). fat: the child index is also set on the air voxels next to the tissue (a child mask one voxel wider than the class bytes).
function makeVolume({ overlap = false, fat = false, seed = 1, gain = 40 } = {}) {
  const rnd = prng(seed), cls = new Uint8Array(N * 3), kids = new Uint8Array(N);
  const prims = [
    [{ c: [4, 17, 4], r: 3.5, shell: false }, { c: [21, 4, 19], r: 4, shell: true, th: 2.5 }, ...(overlap ? [{ c: [19.5, 11, 12], r: 4, shell: false }] : [])], // overlap: a blob inside the edge of slot 1's ball
    [{ c: [12, 11, 12], r: 8.5, shell: false }],
    [{ c: [21, 17, 20], r: 3, shell: false }, { c: [4, 5, 20], r: 2.5, shell: false }],
  ];
  const inside = [0, 1, 2].map(() => new Uint8Array(N));
  for (let z = 0; z < D; z++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (z * H + y) * W + x, g = [];
    for (let s = 0; s < 3; s++) { let m = -1e9; for (const p of prims[s]) { const d = Math.hypot(x - p.c[0], y - p.c[1], z - p.c[2]), v = p.shell ? p.th / 2 - Math.abs(d - p.r) : p.r - d; if (v > m) m = v; } g[s] = m; }
    for (let s = 0; s < 3; s++) {
      let b = clamp(Math.round(127.5 + gain * g[s]), 0, 255);
      if (!overlap && s > 0 && g[0] >= g[s] && g[0] > 0) b = Math.min(b, 127); // one tissue a voxel unless overlap
      if (!overlap && s === 2 && g[1] > 0) b = Math.min(b, 127);
      cls[i * 3 + s] = b; if (b >= 128) inside[s][i] = 1;
    }
  }
  for (let z = 0; z < D; z++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (z * H + y) * W + x;
    if (inside[1][i]) kids[i] = y < 4 ? 0 : 1 + (Math.floor(x / 6) + Math.floor(z / 6)) % 3; // children 1, 2, 3 in blocks of 6 voxels
    else if (inside[2][i]) kids[i] = 4 + (Math.floor(x / 4) + Math.floor(y / 4)) % 2;
  }
  if (fat) { const k2 = Uint8Array.from(kids); for (let z = 1; z < D - 1; z++) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = (z * H + y) * W + x; if (kids[i]) continue; for (const o of [1, -1, W, -W, W * H, -W * H]) if (kids[i + o] && rnd() < 0.7) { k2[i] = kids[i + o]; break; } } kids.set(k2); }
  const dist = [0, 1, 2].map(s => euclideanDistanceBytes(inside[s], DIMS, null));
  const alpha = shown => { const a = new Uint8Array(N).fill(255); for (const s of shown) for (let i = 0; i < N; i++) if (dist[s][i] < a[i]) a[i] = dist[s][i]; return a; };
  const bytes = [0, 1, 2].map(s => Uint8Array.from({ length: N }, (_, i) => cls[i * 3 + s]));
  const combo = new Uint8Array(N * 4); const a3 = alpha([0, 1, 2]);
  for (let i = 0; i < N; i++) { combo[i * 4] = cls[i * 3]; combo[i * 4 + 1] = cls[i * 3 + 1]; combo[i * 4 + 2] = cls[i * 3 + 2]; combo[i * 4 + 3] = a3[i]; }
  return { cls, kids, inside, dist, bytes, combo, kidSlot: { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2 } };
}

// ---- the model ----
function tri(data, stride, ch, px, py, pz) { // texture(): trilinear, clamp-to-edge, texel centres at +0.5
  const u = clamp(px / W, 0, 0.999999) * W - 0.5, v = clamp(py / H, 0, 0.999999) * H - 0.5, w = clamp(pz / D, 0, 0.999999) * D - 0.5;
  const x0 = Math.floor(u), y0 = Math.floor(v), z0 = Math.floor(w), fx = u - x0, fy = v - y0, fz = w - z0;
  let r = 0;
  for (let dz = 0; dz < 2; dz++) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) r += data[(((clamp(z0 + dz, 0, D - 1)) * H + clamp(y0 + dy, 0, H - 1)) * W + clamp(x0 + dx, 0, W - 1)) * stride + ch] * ((dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz));
  return r;
}
const kidAt = (kids, px, py, pz) => kids[(Math.floor(clamp(pz / D, 0, 0.999999) * D) * H + Math.floor(clamp(py / H, 0, 0.999999) * H)) * W + Math.floor(clamp(px / W, 0, 0.999999) * W)];
const slotAt = (q, shown) => { for (const s of shown) if (q[s] >= 127.5) return s; return -1; }; // q: the three class bytes (as 0..255 floats); `q - 0.5 >= 0` on a byte / 255 value
function makeRay(o, dir) {
  let tn = -1e30, tf = 1e30; const dm = [W, H, D];
  for (let a = 0; a < 3; a++) { if (Math.abs(dir[a]) < 1e-12) { if (o[a] < 0 || o[a] > dm[a]) return null; continue; } const t1 = -o[a] / dir[a], t2 = (dm[a] - o[a]) / dir[a]; tn = Math.max(tn, Math.min(t1, t2)); tf = Math.min(tf, Math.max(t1, t2)); }
  return tn > tf || tf < 0 ? null : { o, dir, t0: Math.max(tn, 0), endT: tf };
}
// planes: [{n, w, target: {slot} | {kid}}]; ft: the field's target ({slot} | {kid}) or null
function setupRay(R, planes, ft) {
  const S = [-1e30, -1e30, -1e30], E = [1e30, 1e30, 1e30]; let sgM = 0, sgK = false, sgKS = -1e30, sgKE = 1e30, fS = -1e30, fE = 1e30, hasField = false;
  const crossings = [], kidPlanes = [];
  planes.forEach((pl, i) => {
    const side = dot(pl.n, R.o) - pl.w, slope = dot(pl.n, R.dir); let a = -1e30, b = 1e30, cr = -1e30;
    if (Math.abs(slope) > 1e-8) { cr = -side / slope; if (slope > 0) { a = cr; crossings.push({ cr, pi: i }); } else b = cr; } else if (side < 0) a = 1e30;
    if (pl.target.slot != null) { const s = pl.target.slot; S[s] = Math.max(S[s], a); E[s] = Math.min(E[s], b); sgM |= 1 << s; } else { sgK = true; sgKS = Math.max(sgKS, a); sgKE = Math.min(sgKE, b); kidPlanes.push(pl); }
    if (ft && ((ft.slot != null && pl.target.slot === ft.slot) || (ft.kid != null && pl.target.kid === ft.kid))) { fS = Math.max(fS, a); fE = Math.min(fE, b); hasField = true; }
  });
  crossings.sort((p, q) => p.cr - q.cr);
  return { sgM, S, E, sgK, sgKS, sgKE, kidPlanes, hasField, fS, fE, caps: crossings.filter(c => c.cr > R.t0 && c.cr <= R.endT) };
}
function segCutAt(V, kidSlotsMask, rs, s, tt, R) { // the shader's segCutAt (children, no shared interval)
  let cut = ((rs.sgM >> s) & 1) === 1 && (tt < rs.S[s] || tt > rs.E[s]);
  const ko = rs.sgK && (tt < rs.sgKS || tt > rs.sgKE), kk = cut && ((kidSlotsMask >> s) & 1) === 1;
  if (kk || ko) {
    const px = R.o[0] + R.dir[0] * tt, py = R.o[1] + R.dir[1] * tt, pz = R.o[2] + R.dir[2] * tt, j = kidAt(V.kids, px, py, pz);
    if (kk && j >= 1) cut = false;
    if (!cut && ko && j >= 1) for (const pl of rs.kidPlanes) if (pl.target.kid === j && dot(pl.n, [px, py, pz]) - pl.w < 0) { cut = true; break; }
  }
  return cut;
}
const SHOWN = [0, 1, 2];
function classAt(V, px, py, pz) { return [tri(V.combo, 4, 0, px, py, pz), tri(V.combo, 4, 1, px, py, pz), tri(V.combo, 4, 2, px, py, pz)]; }
function capHit(V, km, rs, R, capAt) {
  const dl = 0.01 * STEP, px = R.o[0] + R.dir[0] * capAt, py = R.o[1] + R.dir[1] * capAt, pz = R.o[2] + R.dir[2] * capAt, ci = slotAt(classAt(V, px, py, pz), SHOWN);
  return ci >= 0 && segCutAt(V, km, rs, ci, capAt - dl, R) && !segCutAt(V, km, rs, ci, capAt + dl, R);
}
function baseline(V, km, R, rs) {
  let capI = 0;
  for (let k = 0; ; k++) {
    const t = R.t0 + k * STEP; if (t > R.endT) return { kind: 'none', t: Infinity };
    while (capI < rs.caps.length && t >= rs.caps[capI].cr) { const c = rs.caps[capI++]; if (capHit(V, km, rs, R, c.cr)) return { kind: 'cap', t: c.cr }; }
    let s = slotAt(classAt(V, R.o[0] + R.dir[0] * t, R.o[1] + R.dir[1] * t, R.o[2] + R.dir[2] * t), SHOWN);
    if (s >= 0 && segCutAt(V, km, rs, s, t, R)) s = -1;
    if (s >= 0) return { kind: 'hit', t };
  }
}
// field: {bytes, pack: null | RGBA8 bytes (the class form)}; null = no field (the normal side everywhere: for a child section)
function march(V, km, R, rs, field, cnt) {
  let t = R.t0, capI = 0; const faceT = R.t0, scOn = rs.hasField && !!field;
  for (let iter = 0; iter < 4096; iter++) {
    if (t > R.endT) return { kind: 'none', t: Infinity };
    cnt.I++;
    while (capI < rs.caps.length && t >= rs.caps[capI].cr) { const c = rs.caps[capI++]; if (capHit(V, km, rs, R, c.cr)) return { kind: 'cap', t: c.cr }; }
    const px = R.o[0] + R.dir[0] * t, py = R.o[1] + R.dir[1] * t, pz = R.o[2] + R.dir[2] * t;
    let scF = scOn && (t < rs.fS || t > rs.fE), q = null, dd, c3 = null;
    if (scF) {
      cnt.F++;
      if (field.pack) { dd = tri(field.pack, 4, 3, px, py, pz); c3 = [0, 1, 2].map(c => tri(field.pack, 4, c, px, py, pz)); } else dd = tri(field.bytes, 1, 0, px, py, pz);
      if (dd >= 2.7 && rs.fS > t) dd = Math.min(dd, 1.8 + (rs.fS - t) / JKA);
      if (dd >= 2.7 && t <= faceT) { q = classAt(V, px, py, pz); cnt.T++; scF = false; }
    } else { q = classAt(V, px, py, pz); cnt.T++; dd = tri(V.combo, 4, 3, px, py, pz); }
    if (dd >= 2.7 && t <= faceT && slotAt(q, SHOWN) >= 0) dd = 0;
    if (dd >= 2.7) { t += Math.max(1, Math.floor((dd - 1.8) * JKA / STEP)) * STEP; continue; }
    if (scF) { if (c3) q = c3; else { q = classAt(V, px, py, pz); cnt.T++; } } // the cut side's sample that does not jump: the class bytes from the field (the class form) or from clsTex
    let s = slotAt(q, SHOWN);
    if (s >= 0 && segCutAt(V, km, rs, s, t, R)) s = -1;
    if (s >= 0) return { kind: 'hit', t };
    t += STEP;
  }
  return { kind: 'none', t: Infinity };
}
const same = (a, b) => a.kind === b.kind && (a.t === b.t || Math.abs(a.t - b.t) <= 1e-9);

const VIEWS = [[0, 0, 1], [1, 0, 0], [0, 1, 0], [1, 1, 0.7], [-0.6, 1, 0.5], [0.3, -1, 0.2], [1, 0.4, 0.4]].map(norm);
function rays(view, NR) {
  const v = view, a = Math.abs(v[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], e1 = norm([v[1] * a[2] - v[2] * a[1], v[2] * a[0] - v[0] * a[2], v[0] * a[1] - v[1] * a[0]]), e2 = [v[1] * e1[2] - v[2] * e1[1], v[2] * e1[0] - v[0] * e1[2], v[0] * e1[1] - v[1] * e1[0]];
  const C0 = [W / 2, H / 2, D / 2], DC = 120, RS = Math.hypot(W, H, D) / 2, cam = C0.map((c, i) => c - DC * v[i]), out = [];
  for (let iy = 0; iy < NR; iy++) for (let ix = 0; ix < NR; ix++) {
    const u = ((ix + 0.5) / NR * 2 - 1) * RS * 1.02, w = ((iy + 0.5) / NR * 2 - 1) * RS * 1.02, tp = C0.map((c, i) => c + u * e1[i] + w * e2[i]), R = makeRay(cam, norm(tp.map((x, i) => x - cam[i])));
    if (R) out.push(R);
  }
  return out;
}
// a plane through a point p (inside the target's tissue), its normal tilted from the view; `kept` views look from the kept side
const planeAt = (view, kept, rnd, p, target, off = 0) => { const side = kept ? -1 : 1, n = norm(view.map(x => side * (x + 0.4 * (rnd() - 0.5)))); return { n, w: dot(n, p) + off, target }; }; // off: the plane moved along its normal toward the cut side's growth (the cut region reaches off voxels beyond the point)
const centroidOf = pred => { let sx = 0, sy = 0, sz = 0, c = 0; for (let z = 0; z < D; z++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (pred((z * H + y) * W + x)) { sx += x + 0.5; sy += y + 0.5; sz += z + 0.5; c++; } return [sx / c, sy / c, sz / c]; };

// the fields as the worker builds them (the shown set: every slot)
const parentField = (V, slot) => segCutFieldBytes(V.bytes[slot], V.kids, SHOWN.filter(s => s !== slot).map(s => V.dist[s]), DIMS, {});
const kidFieldOf = (V, j) => { const ps = V.kidSlot[j]; return segCutKidFieldBytes([['cl' + ps, V.bytes[ps]]], V.kids, j, SHOWN.filter(s => s !== ps).map(s => V.dist[s]), DIMS, {}); };
const classPack = (V, bytes) => packSegCutCls(bytes, V.bytes[0], V.bytes[1], V.bytes[2]);

const KIDSMASK = 0b110; // slots 1 and 2 have child segments
function run(V, scenes, field, NR = 17) {
  const out = {};
  for (const [name, mk] of Object.entries(scenes)) {
    const acc = out[name] = { rays: 0, diff: 0, T: 0, F: 0, hits: 0 };
    VIEWS.forEach((view, vi) => {
      const rnd = prng(100 + vi), kept = vi >= 5, planes = mk(view, kept, rnd), ft = field.target(planes), f = field.make(ft);
      for (const R of rays(view, NR)) {
        const rs = setupRay(R, planes, ft), base = baseline(V, KIDSMASK, R, rs), cnt = { T: 0, F: 0, I: 0 }, land = march(V, KIDSMASK, R, rs, f, cnt);
        acc.rays++; acc.T += cnt.T; acc.F += cnt.F; if (base.kind === 'hit') acc.hits++;
        if (!same(base, land)) acc.diff++;
        (acc.landings ||= []).push(land.kind + ':' + land.t.toFixed(6));
      }
    });
  }
  return out;
}

const VOLUMES = { normal: makeVolume({ seed: 1 }), soft: makeVolume({ seed: 4, gain: 9 }), overlap: makeVolume({ overlap: true, seed: 2 }), fat: makeVolume({ fat: true, seed: 3 }) };
const cen = V => ({ s0: centroidOf(i => V.inside[0][i]), s1: centroidOf(i => V.inside[1][i]), s2: centroidOf(i => V.inside[2][i]), k2: centroidOf(i => V.kids[i] === 2 && V.inside[1][i]), k1: centroidOf(i => V.kids[i] === 1 && V.inside[1][i]), k3: centroidOf(i => V.kids[i] === 3 && V.inside[1][i]), k4: centroidOf(i => V.kids[i] === 4 && V.inside[2][i]) });
const PARENT_SCENES = c => ({
  'parent, no child (slot 0)': (v, k, r) => [planeAt(v, k, r, c.s0, { slot: 0 })],
  'parent with children (slot 1)': (v, k, r) => [planeAt(v, k, r, c.s1, { slot: 1 })],
  'parent with children (slot 2)': (v, k, r) => [planeAt(v, k, r, c.s2, { slot: 2 })],
  'same parent twice': (v, k, r) => [planeAt(v, k, r, c.s1.map((x, i) => x - 2 * v[i]), { slot: 1 }), planeAt(v, k, r, c.s1.map((x, i) => x + 2 * v[i]), { slot: 1 })],
});
const KID_SCENES = c => ({
  'one child (2)': (v, k, r) => [planeAt(v, k, r, c.k2, { kid: 2 })],
  'one child (1)': (v, k, r) => [planeAt(v, k, r, c.k1, { kid: 1 })],
  'one child (2), the cut reaches 7 voxels past its centre': (v, k, r) => [planeAt(v, k, r, c.k2, { kid: 2 }, k ? -7 : 7)],
  'one child (1), the cut reaches 9 voxels past its centre': (v, k, r) => [planeAt(v, k, r, c.k1, { kid: 1 }, k ? -9 : 9)],
  'one child (3), the cut reaches 5 voxels past its centre': (v, k, r) => [planeAt(v, k, r, c.k3, { kid: 3 }, k ? -5 : 5)],
  'one child (4, of slot 2)': (v, k, r) => [planeAt(v, k, r, c.k4, { kid: 4 })],
  'the same child twice': (v, k, r) => [planeAt(v, k, r, c.k2.map((x, i) => x - 2 * v[i]), { kid: 2 }), planeAt(v, k, r, c.k2.map((x, i) => x + 2 * v[i]), { kid: 2 })],
});

describe('(1) the class bytes in the cut-side field (RGBA8): the same landing as', () => {
  it('RGB of the pack = RGB of the combined texture, A = the field, for any channel assignment', () => {
    const V = VOLUMES.normal;
    for (const chan of [[0, 1, 2, -1], [0, 1, -1, 2], [2, 0, -1, 1], [0, -1, -1, 1]]) {
      const used = chan.filter(c => c >= 0), C = 3, data = new Uint8Array(N * C), dd = new Uint8Array(N * C);
      for (let i = 0; i < N; i++) for (let c = 0; c < C; c++) { data[i * C + c] = V.cls[i * 3 + c]; dd[i * C + c] = V.dist[c][i]; }
      const combo = combineClassificationDistance({ data, C, chan }, { data: dd, C, chan }, 0b1111);
      const field = parentField(V, 1), cl = c => (used.includes(c) ? V.bytes[c] : null), pk = packSegCutCls(field, cl(0), cl(1), cl(2));
      for (let i = 0; i < N; i++) { expect(pk[4 * i]).toBe(combo[4 * i]); expect(pk[4 * i + 1]).toBe(combo[4 * i + 1]); expect(pk[4 * i + 2]).toBe(combo[4 * i + 2]); expect(pk[4 * i + 3]).toBe(field[i]); }
    }
  });
  for (const [vn, V] of Object.entries(VOLUMES)) {
    it(`landing differences against the R8 field + clsTex form (${vn} volume): 0 of every ray, with fewer clsTex reads`, () => {
      const c = cen(V), scenes = PARENT_SCENES(c), fields = {};
      const old = run(V, scenes, { target: pl => ({ slot: pl[0].target.slot }), make: ft => (fields['r' + ft.slot] ||= { bytes: parentField(V, ft.slot) }) });
      const neu = run(V, scenes, { target: pl => ({ slot: pl[0].target.slot }), make: ft => (fields['p' + ft.slot] ||= { bytes: parentField(V, ft.slot), pack: classPack(V, parentField(V, ft.slot)) }) });
      let rays = 0, diff = 0, tOld = 0, tNew = 0;
      for (const name of Object.keys(scenes)) {
        const a = old[name], b = neu[name]; rays += a.rays; tOld += a.T; tNew += b.T;
        for (let i = 0; i < a.landings.length; i++) if (a.landings[i] !== b.landings[i]) diff++;
      }
      expect(rays).toBeGreaterThan(2000);
      expect(diff).toBe(0);
      expect(tNew).toBeLessThan(tOld);
    });
  }
});

describe('(3) a field for a section on a child segment', () => {
  for (const [vn, V] of Object.entries(VOLUMES)) {
    it(`${vn} volume: the jump inside the cut child skips no neighbour's surface with the child's field (differences against the every-sample march)`, () => {
      const c = cen(V), scenes = KID_SCENES(c), fields = {};
      const noField = run(V, scenes, { target: pl => ({ kid: pl[0].target.kid }), make: () => null });
      const withField = run(V, scenes, { target: pl => ({ kid: pl[0].target.kid }), make: ft => (fields[ft.kid] ||= { bytes: kidFieldOf(V, ft.kid), pack: classPack(V, kidFieldOf(V, ft.kid)) }) });
      let rays = 0, d876 = 0, dNew = 0;
      for (const name of Object.keys(scenes)) { rays += withField[name].rays; d876 += noField[name].diff; dNew += withField[name].diff; }
      expect(rays).toBeGreaterThan(2000);
      expect(dNew).toBeLessThanOrEqual(d876);
      expect(dNew).toBe(EXPECTED_KID_DIFF[vn]);
      expect(d876).toBe(EXPECTED_OLD_DIFF[vn]);
    });
  }
  it('the field of a child is the min of the distance field of P (the slot without the child, the air beside it) and the other shown slots', () => {
    const V = VOLUMES.normal, f = kidFieldOf(V, 2), keep = {};
    expect(Array.from(segCutKidFieldBytes([['cl1', V.bytes[1]]], V.kids, 2, [V.dist[0], V.dist[2]], DIMS, keep))).toEqual(Array.from(f));
    expect(Array.from(segCutKidFieldBytes([['cl1', V.bytes[1]]], V.kids, 2, [V.dist[0], V.dist[2]], DIMS, keep))).toEqual(Array.from(f)); // the kept distance field of P
    expect(Object.keys(keep.pk)).toEqual(['cl1']);
    // inside the cut child the bytes differ from the ordinary field of the slot (the neighbouring children's surfaces are seeds, the cut child's own interior is not)
    let inside = 0, differs = 0;
    for (let i = 0; i < N; i++) if (V.kids[i] === 2 && V.inside[1][i]) { inside++; if (f[i] !== Math.min(V.dist[0][i], V.dist[1][i], V.dist[2][i])) differs++; }
    expect(inside).toBeGreaterThan(100);
    expect(differs).toBeGreaterThan(0);
  });
});

// the numbers of the two tests above, from this model (deterministic): the child sections of and with the child's field, over the rays of 7 views x 17 x 17 of 7 scenes (6335 rays with a hit or not)
const EXPECTED_OLD_DIFF = { normal: 8, soft: 8, overlap: 8, fat: 9 };
const EXPECTED_KID_DIFF = { normal: 0, soft: 0, overlap: 0, fat: 0 };

describe('(2) a section that cuts nothing', () => {
  const data = (n, f) => Uint8Array.from({ length: n }, (_, i) => f(i));
  it('segCutOwnVoxel: a voxel inside the slot with no child', () => {
    const cls = data(8, i => (i === 5 ? 200 : 10)), kids = data(8, i => (i === 5 ? 0 : 2));
    expect(segCutOwnVoxel(cls, 1, 0, kids, 1, 0, 0, 8)).toBe(true);
    expect(segCutOwnVoxel(cls, 1, 0, kids, 1, 0, 0, 5)).toBe(false); // the range stops before it
    expect(segCutOwnVoxel(cls, 1, 0, kids, 1, 0, 6, 8)).toBe(false);
    kids[5] = 4; expect(segCutOwnVoxel(cls, 1, 0, kids, 1, 0, 0, 8)).toBe(false); // it has a child now
    expect(segCutOwnVoxel(cls, 1, 0, null, 1, 0, 0, 8)).toBe(true); // no child index: every voxel is the parent's own
    expect(segCutOwnVoxel(cls, 1, 0, null, 1, 0, 0, 5)).toBe(false);
    const rg = new Uint8Array(16); rg[2 * 5 + 1] = 0; rg[2 * 3 + 1] = 9; // RG bytes, G = the hide index
    const two = data(16, i => (i % 2 ? 0 : 0)); two[2 * 5] = 200; two[2 * 2] = 200;
    expect(segCutOwnVoxel(two, 2, 0, rg, 2, 1, 0, 8)).toBe(true); // a voxel of channel 0 inside: i = 5 (index 10): G = 0
  });
  it('segCutOwnVoxel reads the channel of the slot (cls.chan) and the stride', () => {
    const cls = new Uint8Array(12); for (let i = 0; i < 4; i++) { cls[i * 3 + 1] = 200; cls[i * 3 + 2] = i === 2 ? 200 : 0; }
    const kids = Uint8Array.from([1, 1, 0, 1]);
    expect(segCutOwnVoxel(cls, 3, 1, kids, 1, 0, 0, 4)).toBe(true); // voxel 2 of channel 1 has no child
    expect(segCutOwnVoxel(cls, 3, 2, kids, 1, 0, 0, 4)).toBe(true);
    expect(segCutOwnVoxel(cls, 3, 0, kids, 1, 0, 0, 4)).toBe(false); // channel 0 is empty
  });
  it('segCutCutsNothing: only when every section is on a drawn parent with children and known to have no voxel of its own', () => {
    const base = { targets: [1], kidSlots: 0b0010, vis: 0b0011, own: [null, false, null, null] };
    expect(segCutCutsNothing(base)).toBe(true);
    expect(segCutCutsNothing({ ...base, targets: [1, 1] })).toBe(true); // two sections on the same parent
    expect(segCutCutsNothing({ ...base, targets: [1, 3], kidSlots: 0b1010, own: [null, false, null, false], vis: 0b1011 })).toBe(true);
    expect(segCutCutsNothing({ ...base, own: [null, true, null, null] })).toBe(false); // a voxel of its own: the section cuts it
    expect(segCutCutsNothing({ ...base, own: [null, null, null, null] })).toBe(false); // not scanned yet
    expect(segCutCutsNothing({ ...base, kidSlots: 0 })).toBe(false); // the slot has no child segments: the section cuts all of it
    expect(segCutCutsNothing({ ...base, vis: 0b0001 })).toBe(false); // the slot is not drawn
    expect(segCutCutsNothing({ ...base, targets: [1, -1] })).toBe(false); // a section on a child segment (or no slot) cuts it
    expect(segCutCutsNothing({ ...base, targets: [1, 3] })).toBe(false); // the second slot has no children / is not known
    expect(segCutCutsNothing({ ...base, targets: [] })).toBe(false);
    expect(segCutCutsNothing({ ...base, targets: [4] })).toBe(false);
    expect(segCutCutsNothing({ ...base, own: null })).toBe(false);
  });
  it('createSegCutOwn scans a slot at a time within the budget; the answer is the same as the one-pass scan', () => {
    const V = VOLUMES.normal, cls = { data: V.cls, C: 3 }, chan = [0, 1, 2, -1];
    let clock = 0; const scan = createSegCutOwn({ cls, chan, kidsRg: V.kids, n: N, now: () => clock++ * 1, budgetMs: 2, chunk: 700 });
    scan.want(1); scan.want(2); scan.want(1); scan.want(3); scan.want(0);
    expect(scan.own).toEqual([null, null, null, null]);
    let ticks = 0; while (scan.busy && ticks < 100000) { scan.tick(); ticks++; }
    expect(ticks).toBeGreaterThan(5); // not in one tick
    expect(scan.own).toEqual([segCutOwnVoxel(V.cls, 3, 0, V.kids, 1, 0, 0, N), true, false, null]); // slot 1 has its strip, slot 2 is covered by children 4 and 5, slot 3 has no channel
    expect(scan.own[1]).toBe(true); expect(scan.own[2]).toBe(false);
    const rg = new Uint8Array(N * 2); for (let i = 0; i < N; i++) rg[2 * i + 1] = V.kids[i];
    const s2 = createSegCutOwn({ cls, chan, kidsRg: rg, n: N, now: () => 0, budgetMs: 1e9 }); s2.want(1); s2.want(2); s2.tick();
    expect(s2.own.slice(1, 3)).toEqual([true, false]); // the RG layout of the child index
  });
  for (const [vn, V] of Object.entries(VOLUMES)) {
    it(`${vn} volume: the rays whose landing the fallback changes (the section on slot 2, covered by children, against the view without a section)`, () => {
      const c = cen(V); let diffs = 0, total = 0;
      VIEWS.forEach((view, vi) => {
        const rnd = prng(300 + vi), planes = [planeAt(view, vi >= 5, rnd, c.s2, { slot: 2 })];
        for (const R of rays(view, 17)) {
          const withPlane = baseline(V, KIDSMASK, R, setupRay(R, planes, null)), none = baseline(V, KIDSMASK, R, setupRay(R, [], null));
          total++; if (!same(withPlane, none)) diffs++;
        }
      });
      // a section on a slot whose every voxel has a child keeps every child; the samples it cuts are those whose nearest voxel has no child although the trilinear class is inside (the air beside the tissue): the first hit there is one step later
      expect(total).toBeGreaterThan(800);
      expect(diffs).toBe(EXPECTED_NOOP_DIFF[vn]);
    });
  }
});
const EXPECTED_NOOP_DIFF = { normal: 1, soft: 1, overlap: 1, fat: 1 }; // rays whose landing differs when the section is dropped (of 905 each)

describe('segCutFieldUse with the class form', () => {
  const ok = { tag: 3, cls4On: false, dual: false, cls4Ok: false, kidCls: true, clsOk: true, fresh: true };
  it('binds the class form (tag 3) for a children program without a fourth segment, and says the class bytes are in it', () => {
    expect(segCutFieldUse(ok)).toEqual({ bind: true, packed: 1 });
  });
  it('nothing is bound for another form, clsTex that is not the source, or a stale field; the programs of other sets are as before', () => {
    expect(segCutFieldUse({ ...ok, tag: 0 })).toEqual({ bind: false, packed: 0 }); // the R8 field into a program that reads RGBA8
    expect(segCutFieldUse({ ...ok, tag: 1 })).toEqual({ bind: false, packed: 0 });
    expect(segCutFieldUse({ ...ok, tag: -1 })).toEqual({ bind: false, packed: 0 });
    expect(segCutFieldUse({ ...ok, clsOk: false })).toEqual({ bind: false, packed: 0 });
    expect(segCutFieldUse({ ...ok, fresh: false })).toEqual({ bind: false, packed: 0 });
    expect(segCutFieldUse({ tag: 0, cls4On: false, dual: false, cls4Ok: false })).toEqual({ bind: true, packed: 0 }); // no children: the R8 form as before
    expect(segCutFieldUse({ tag: 3, cls4On: false, dual: false, cls4Ok: false })).toEqual({ bind: false, packed: 0 });
    expect(segCutFieldUse({ tag: 1, cls4On: true, dual: false, cls4Ok: true, kidCls: true })).toEqual({ bind: true, packed: 1 }); // four segments: the RG8 form, whatever kidCls says
    expect(segCutFieldUse({ tag: 3, cls4On: true, dual: false, cls4Ok: true, kidCls: true })).toEqual({ bind: false, packed: 0 });
  });
});

// ---- the manager and the worker ----
const mkWorker = () => { // the worker as the browser builds it, on a scope that answers at once
  const src = comboWorkerSource().replace(/__vite_ssr_import_\d+__\.(\w+)/g, '$1'), out = [];
  let handler = null; // the worker installs its message handler on the scope it is given: the scope keeps whatever function is assigned to it
  const self = new Proxy({ postMessage: m => out.push(m) }, { set(t, k, v) { if (typeof v === 'function') handler = v; else t[k] = v; return true; } });
  new Function('self', src)(self);
  return { out, send: m => handler({ data: m }) };
};
const drive = async (opts, mask) => {
  const w = mkWorker(), posts = [], pending = [];
  const port = { gen: 1, ready: () => true, post: m => { posts.push(m); pending.push(w.send(structuredClone(m))); return true; } };
  const f = createSegCutField({ ...opts, port, now: () => 0, budgetMs: 1e9 });
  f.request(mask);
  for (let k = 0; k < 20 && f.state !== 'ready' && f.state !== 'error'; k++) { f.tick(); await Promise.all(pending.splice(0)); while (w.out.length) f.answer(w.out.shift(), 1); }
  return { f, posts, result: f.tick(), w };
};

describe('the manager and the worker build the new forms', () => {
  const V = VOLUMES.normal, C = 3, cls = { data: V.cls, C }, ddata = new Uint8Array(N * C); for (let i = 0; i < N; i++) for (let c = 0; c < C; c++) ddata[i * C + c] = V.dist[c][i];
  const dist = { data: ddata, C }, chan = [0, 1, 2, -1], kidsRg = V.kids; // one byte a voxel child index
  it('the class form of a parent target: RGBA8, the bytes of the one-target field and the class bytes; the soft bytes are not fed twice', async () => {
    const { f, posts, result } = await drive({ cls, dist, chan, slot: 1, kidsRg, clsForm: true, dims: DIMS }, 0b101);
    expect(f.form).toBe('rgba8c'); expect(f.state).toBe('ready');
    const names = posts.filter(m => m.t === 'scslab').map(m => m.name).sort();
    expect(names).toEqual(['cl0', 'cl1', 'cl2', 'd0', 'd2', 'kids']); // no 'soft': the slot's class bytes are cl1
    const b = posts.find(m => m.t === 'scbuild'); expect(b.cls3).toBe(true); expect(b.soft).toBe('cl1'); expect(b.chans).toEqual([0, 2]);
    expect(result.fmt).toBe('rgba8c');
    const ref = segCutFieldBytes(V.bytes[1], V.kids, [V.dist[0], V.dist[2]], DIMS, {});
    expect(Buffer.compare(Buffer.from(result.bytes), Buffer.from(ref))).toBe(0);
    expect(Buffer.compare(Buffer.from(result.pack), Buffer.from(classPack(V, ref)))).toBe(0);
  });
  it('without the class form the build is the R8 field of 876 (the same feed, no cl streams)', async () => {
    const { f, posts, result } = await drive({ cls, dist, chan, slot: 1, kidsRg, dims: DIMS }, 0b101);
    expect(f.form).toBe('r8'); expect(posts.filter(m => m.t === 'scslab').map(m => m.name).sort()).toEqual(['d0', 'd2', 'kids', 'soft']);
    expect(posts.find(m => m.t === 'scbuild').cls3).toBe(undefined); expect(result.pack).toBe(null);
  });
  it('a child target: the field of segCutKidFieldBytes (the class form as well), the kid slots from class bytes and the others from distance bytes; only the shown ones', async () => {
    const kid = { id: 2, slots: [1] };
    const a = await drive({ cls, dist, chan, slot: -1, kidsRg, kid, clsForm: true, dims: DIMS }, 0b111);
    expect(a.f.kid).toBe(2); expect(a.f.state).toBe('ready');
    expect(a.posts.filter(m => m.t === 'scslab').map(m => m.name).sort()).toEqual(['cl0', 'cl1', 'cl2', 'd0', 'd2', 'kids']);
    const b = a.posts.find(m => m.t === 'scbuild'); expect(b.kid).toEqual({ id: 2, softs: ['cl1'] }); expect(b.chans).toEqual([0, 2]);
    const ref = kidFieldOf(V, 2);
    expect(Buffer.compare(Buffer.from(a.result.bytes), Buffer.from(ref))).toBe(0);
    expect(Buffer.compare(Buffer.from(a.result.pack), Buffer.from(classPack(V, ref)))).toBe(0);
    const c = await drive({ cls, dist, chan, slot: -1, kidsRg, kid, dims: DIMS }, 0b101); // slot 1 not shown: nothing of the child in the field: the others' distance only
    expect(c.posts.find(m => m.t === 'scbuild').kid.softs).toEqual([]);
    expect(Buffer.compare(Buffer.from(c.result.bytes), Buffer.from(segCutFieldBytes(null, null, [V.dist[0], V.dist[2]], DIMS)))).toBe(0);
    expect(c.f.form).toBe('r8');
  });
  it('a child target needs the child index and a slot that is stored: otherwise the manager is in error (nothing is built, the picture is as before)', () => {
    const port = { gen: 1, ready: () => true, post: () => true };
    expect(createSegCutField({ cls, dist, chan, slot: -1, kidsRg: null, kid: { id: 2, slots: [1] }, dims: DIMS, port }).state).toBe('error');
    expect(createSegCutField({ cls, dist, chan, slot: -1, kidsRg, kid: { id: 2, slots: [3] }, dims: DIMS, port }).state).toBe('error');
    expect(createSegCutField({ cls, dist, chan, slot: -1, kidsRg, kid: { id: 0, slots: [1] }, dims: DIMS, port }).state).toBe('error');
    expect(createSegCutField({ cls, dist, chan, slot: -1, kidsRg, kid: { id: 2, slots: [1] }, dims: DIMS, port }).state).toBe('idle');
    expect(createSegCutField({ cls, dist, chan, slot: 1, kidsRg, kid: { id: 2, slots: [1] }, dims: DIMS, port }).kid).toBe(0); // a parent target wins
  });
  it('an answer of another form or with other byte counts is a failure (the matching of 876 holds for the new form)', async () => {
    const posts = [], port = { gen: 1, ready: () => true, post: m => { posts.push(m); return true; } };
    const f = createSegCutField({ cls, dist, chan, slot: 1, kidsRg, clsForm: true, dims: DIMS, port, now: () => 0, budgetMs: 1e9 });
    f.request(0b101); for (let k = 0; k < 10 && !posts.some(m => m.t === 'scbuild'); k++) f.tick();
    const b = posts.find(m => m.t === 'scbuild'), ok = { t: 'scfield', id: b.id, tok: b.tok, fmt: 'rgba8c', buf: new ArrayBuffer(N), pack: new ArrayBuffer(N * 4), ms: 1 };
    const wrong = [{ ...ok, fmt: 'r8' }, { ...ok, fmt: 'rg8' }, { ...ok, pack: null }, { ...ok, pack: new ArrayBuffer(N * 2) }, { ...ok, buf: new ArrayBuffer(N - 1) }];
    for (const m of wrong) {
      const g = createSegCutField({ cls, dist, chan, slot: 1, kidsRg, clsForm: true, dims: DIMS, port: { gen: 1, ready: () => true, post: x => { if (x.t === 'scbuild') m.tok = x.tok, m.id = x.id; return true; } }, now: () => 0, budgetMs: 1e9 });
      g.request(0b101); for (let k = 0; k < 10 && !g.tick() && g.state === 'feeding'; k++); g.answer(m, 1);
      expect(g.state).toBe('error');
    }
    f.answer({ ...ok, tok: ok.tok + 12345 }, 1); expect(f.state).toBe('building'); // another manager's answer: dropped
    f.answer(ok, 1); expect(f.state).toBe('ready');
  });
});
