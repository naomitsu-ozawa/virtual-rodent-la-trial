// the small distance map of the body AS THE DEDICATED SECTIONS LEAVE IT, read in place of the one of the whole body (vr-far-map.js, uniform farBody) while the sections stand still. One value for every 2 x 2 x 2 voxels ("cell"):
// 0 = read the full texture, 1 = no sample of the cell can be a hit, 2.. = no hit is nearer than (value - 0.9) voxels to any point of the cell: the meaning of the values of createFarBuild. The body's own map stops a ray at tissue a section has
// taken away, and the fields of the cut side (vr-segcut-field.js) are 256^3 textures with a channel for every slot; with this map one read decides on both sides of every section (vr-view.js VRL_RUN_MARCH, cutMapOn).
// Quest 3, mouse head, 30 cm, 456 MHz, the sections at rest: one section 10.1 ms a frame (72 fps); two at 90 degrees 12.0 ms (68 fps); while a section moves: as before.
// Pure (no DOM / GL; the worker is injected), unit-tested.
//
// Why no hit is missed. A hit p of slot s is a trilinear sample >= 0.5, so one of the 8 voxels round it, v, has a class byte >= 128, and v is at most 1 voxel from p along each axis; p is on the kept side of every plane of s, or in the voxel of a child
// segment that the section keeps.
// - the cell of p: v is in it or in the ring of one voxel round it (`ring` has the bit of s) and the cell itself reaches the kept side of every plane of s (or holds a child voxel): never 1 (and never >= 2, below).
// - a jump from a point q of another cell: the cell of v holds tissue of s (`own`) and, grown by half a voxel, reaches the kept side: it is a seed. Along each axis p is at most half a voxel outside the cell of v, so |q - p| >= the distance between the
//   two cells - 0.5 * sqrt(3) (> value - 0.9: the value is the distance between the cells, rounded down). A kept child: the cell of p itself is a seed.
// (The cell a point reads: vr-far-map.js farAligned.)
// Hidden parts are not looked at: they still count as tissue (shorter jumps, the shader's own test decides). Where the full texture allows a jump through them (hideVMode) the caller does not use the map, and there is none while a plane cuts a single child
// segment: inside it the body is drawn faster as before.

import { createFarAligned, farAligned } from './vr-far-map.js?v=20261225-build917';

// own / ring: the class channels (bits) with tissue in the cell / in the cell and the ring of one voxel round it; kid: 1 = a child voxel in the cell, or null; dims: cells; vox: the voxels of the texture; he: its half extents in object space (y runs down);
// slots: [{bit, planes: [[x, y, z, w], ..] (cut: dot(n, p) < w), kids: the child voxels stay}], only the slots on screen. Self-contained: part of the worker's source
export function cutMapBuild({ own, ring, kid, dims, vox, he, slots }) {
  const [nx, ny, nz] = dims, XY = nx * ny, m = XY * nz, seed = new Uint8Array(m), read = new Uint8Array(m), s2 = [2 * he[0] / vox[0], -2 * he[1] / vox[1], 2 * he[2] / vox[2]];
  for (const s of slots) {
    // plane q at the centre of cell (x, y, z): c + x * dx + y * dy + z * dz; + lo / + hi: its largest value over the cell / over the cell grown by half a voxel (1e-5 of the volume's size: the rounding of the shader's own test)
    const P = s.planes.map(([a, b, c, w]) => { const v = [a * s2[0], b * s2[1], c * s2[2]], r = Math.abs(v[0]) + Math.abs(v[1]) + Math.abs(v[2]), e = 1e-5 * (Math.abs(a) * he[0] + Math.abs(b) * he[1] + Math.abs(c) * he[2]); return [2 * v[0], 2 * v[1], 2 * v[2], v[0] + v[1] + v[2] - a * he[0] + b * he[1] - c * he[2] - w, r + e, 1.5 * r + e]; });
    const n = P.length, bit = s.bit, keeps = s.kids && kid;
    for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
      if (!(ring[i] & bit)) continue;
      let a = true, b = true;
      for (let k = 0; k < n; k++) { const p = P[k], v = p[3] + x * p[0] + y * p[1] + z * p[2]; if (v + p[4] < 0) { a = false; if (v + p[5] < 0) { b = false; break; } } }
      if (a) read[i] = 1;
      if (b && own[i] & bit) seed[i] = 1;
      if (keeps && kid[i]) { read[i] = 1; seed[i] = 1; }
    }
  }
  // the distance in cells between the cells: the seeds grown by one cell on every side, then the exact distance to them (squares, one axis after the other), so that it is the gap between two cells: 0 for neighbours
  const n = [nx, ny, nz], st = [1, nx, XY]; let g = seed;
  for (let ax = 0; ax < 3; ax++) { const o = new Uint8Array(m), s = st[ax], L = n[ax]; for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) { const e = ax === 0 ? x : ax === 1 ? y : z; o[i] = g[i] | (e > 0 ? g[i - s] : 0) | (e < L - 1 ? g[i + s] : 0); } g = o; }
  const FAR = 1 << 20, Q = new Int32Array(m);
  for (let i = 0; i < m; i += nx) {
    let d = 1024; for (let x = 0; x < nx; x++) { d = g[i + x] ? 0 : d + 1; Q[i + x] = d; }
    d = 1024; for (let x = nx - 1; x >= 0; x--) { d = g[i + x] ? 0 : d + 1; const e = Math.min(d, Q[i + x]); Q[i + x] = e >= 1024 ? FAR : e * e; }
  }
  const mx = Math.max(ny, nz), f = new Int32Array(mx), at = new Int32Array(mx), from = new Float64Array(mx + 1);
  for (let ax = 1; ax < 3; ax++) {
    const L = n[ax], s = st[ax], lines = m / L;
    for (let l = 0; l < lines; l++) {
      const b = ax === 1 ? l % nx + XY * ((l / nx) | 0) : l; let k = -1;
      for (let q = 0, i = b; q < L; q++, i += s) {
        const v = f[q] = Q[i]; if (v >= FAR) continue;
        let t = -1e30; while (k >= 0) { const p = at[k]; t = (v + q * q - f[p] - p * p) / (2 * (q - p)); if (t <= from[k]) k--; else break; }
        k++; at[k] = q; from[k] = k ? t : -1e30;
      }
      if (k < 0) continue;
      for (let q = 0, i = b, j = 0; q < L; q++, i += s) { while (j < k && from[j + 1] < q) j++; const p = at[j]; Q[i] = (q - p) * (q - p) + f[p]; }
    }
  }
  const lut = new Uint8Array(16385); for (let i = 1; i < lut.length; i++) lut[i] = Math.min(255, Math.floor(2 * Math.sqrt(i)));
  for (let i = 0; i < m; i++) { const q = Q[i]; g[i] = q ? (q < 16385 ? lut[q] : 255) : read[i] ? 0 : 1; }
  return g;
}

// the cells with a child voxel (rg: the child index, its hide index G in the second of two bytes a voxel, or one byte a voxel; gone: the hide indexes of the children that are cut out of the body), z slice by z slice: tick(ms) -> true once done,
// then .data
export function createKidCells({ rg, vox, gone = [], now = () => performance.now() }) {
  const [w, h, d] = vox, nx = (w + 1) >> 1, ny = (h + 1) >> 1, nz = (d + 1) >> 1, S = rg.length === 2 * w * h * d ? 2 : 1, out = new Uint8Array(nx * ny * nz), stay = new Uint8Array(256).fill(1); stay[0] = 0; for (const g of gone) stay[g] = 0; let z = 0;
  const slice = () => { for (let y = 0, i = (S - 1) + S * w * h * z; y < h; y++) for (let x = 0, o = nx * ((y >> 1) + ny * (z >> 1)); x < w; x++, i += S) if (stay[rg[i]]) out[o + (x >> 1)] = 1; };
  return { data: out, get done() { return z >= d; }, tick(ms) { const t0 = now(); while (z < d) { slice(); z++; if (now() - t0 >= ms) break; } return z >= d; } };
}

// the worker: keeps the cells of one body (its number n; own, ring and kid come one at a time), answers build {id, n} with the map of that body as the shader looks it up (farAligned; transferred), or with an error when it does not hold all of it
export function cutMapWorkerMain(scope) {
  let src = null;
  scope.onmessage = e => {
    const m = e.data;
    if (m.t === 'src') { if (!src || src.n !== m.n) src = { n: m.n, dims: m.dims, vox: m.vox, kid: null }; src[m.name] = m.data; }
    else if (m.t === 'build') {
      try { if (!src || src.n !== m.n || !src.own || !src.ring || (m.kid && !src.kid)) throw new Error('cells missing'); const t0 = Date.now(), data = farAligned(cutMapBuild({ ...src, he: m.he, slots: m.slots }), src.dims, src.vox); scope.postMessage({ t: 'map', id: m.id, buf: data.buffer, ms: Date.now() - t0 }, [data.buffer]); }
      catch (err) { scope.postMessage({ t: 'error', id: m.id, message: String(err?.message || err) }); }
    }
  };
}
export const cutMapWorkerSource = () => [createFarAligned, farAligned, cutMapBuild, cutMapWorkerMain].map(f => f.toString()).join('\n') + '\n(' + cutMapWorkerMain.name + ')(self);';
const blobWorker = () => {
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined') return null;
  const url = URL.createObjectURL(new Blob([cutMapWorkerSource()], { type: 'text/javascript' })), w = new Worker(url);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return w;
};

// Which map belongs to the sections of this frame. STILL: the frames the sections must have stood still before a map is asked for (a build is about 0.5 s of the worker on the headset; while they move the body is drawn as before).
export const STILL = 8;
const MAXP = 4, N = 10 + 5 * MAXP; // the signature: planes, the slots on screen, the slots whose child voxels stay, the half extents, the channel of each slot, then x, y, z, w, slot of each plane
export function createCutMap({ makeWorker = blobWorker, still = STILL } = {}) {
  let wk = null, broken = false, src = null, sent = null, srcN = 0, queue = [], seq = 0, flight = 0, have = null, haveOk = false, asked = false, calm = 0; const sig = new Float64Array(N).fill(NaN), now = new Float64Array(N);
  const drop = () => { haveOk = false; asked = false; calm = 0; };
  const fail = () => { broken = true; try { wk?.terminate(); } catch { /* gone */ } wk = null; flight = 0; drop(); }; // no worker: no map, the body is drawn as before
  const start = () => {
    if (wk || broken) return wk;
    try {
      wk = makeWorker(); if (!wk) { broken = true; return null; }
      wk.onmessage = e => { const m = e.data; if (!m || m.id !== flight) return; const want = flight; flight = 0; if (m.t === 'error') { fail(); return; } if (m.t === 'map' && want === seq && asked && src === sent && m.buf.byteLength === src.dims[0] * src.dims[1] * src.dims[2]) { have = { data: new Uint8Array(m.buf), dims: src.dims, ms: m.ms }; haveOk = true; } else asked = false; }; // made for sections that have moved since: asked again once they stand still
      wk.onerror = e => { e?.preventDefault?.(); fail(); };
    } catch { fail(); }
    return wk;
  };
  return {
    get broken() { return broken; }, get busy() { return flight > 0; },
    // once a frame: body = {own, ring, kid, dims, vox} (another object = other cells) or null, he: {x, y, z}, planes: [{x, y, z, w}], slotOf: segPlane (0 = an ordinary section, 1 + slot, 16 = cuts nothing, more = a child's), n: how many, chan: the class channel of each slot (-1: none), show / kids: bits of the slots
    // -> the map of exactly these sections, or null. The same object as long as it holds
    frame(body, he, planes, slotOf, n, chan, show, kids) {
      if (body !== src) { src = body; drop(); sig.fill(NaN); }
      let child = false; for (let k = 0; k < n && k < MAXP; k++) if ((slotOf[k] | 0) > 16) child = true; // (16: a section whose target is not in this data cuts nothing)
      if (!src || broken || n > MAXP || child) { if (haveOk || asked) drop(); sig.fill(NaN); return null; }
      now.fill(0); now[0] = n; now[1] = show; now[2] = kids; now[3] = he.x; now[4] = he.y; now[5] = he.z; for (let s = 0; s < 4; s++) now[6 + s] = chan[s];
      for (let k = 0; k < n; k++) { const p = planes[k], o = 10 + 5 * k; now[o] = p.x; now[o + 1] = p.y; now[o + 2] = p.z; now[o + 3] = p.w; now[o + 4] = slotOf[k] | 0; }
      // the planes are worked out again every frame from the hand and the specimen: about 1e-15 off while nothing moves (vr-tissue-mask.js samePlanes; 1e-6 is less than the 1e-5 the cells allow for)
      let same = true; for (let i = 0; same && i < N; i++) same = Math.abs(sig[i] - now[i]) < 1e-6;
      if (!same) { sig.set(now); drop(); return null; }
      if (haveOk) return have;
      if (!asked && ++calm >= still && !flight && start()) {
        try {
          if (sent !== src) { sent = src; srcN++; queue = src.kid ? ['own', 'ring', 'kid'] : ['own', 'ring']; }
          if (queue.length) { const name = queue.shift(); wk.postMessage({ t: 'src', n: srcN, name, data: src[name], dims: src.dims, vox: src.vox }); return null; } // copied, some 2 MB each: one a frame
          const slots = []; let any = false;
          for (let s = 0; s < 4; s++) if ((show >> s) & 1 && chan[s] >= 0) { const pl = []; for (let k = 0; k < n; k++) if ((slotOf[k] | 0) === 1 + s) { const p = planes[k]; pl.push([p.x, p.y, p.z, p.w]); any = true; } slots.push({ bit: 1 << chan[s], planes: pl, kids: !!((kids >> s) & 1) }); }
          asked = true; if (!any) return null; // no section takes a whole slot away: the body's own map is the map
          flight = ++seq; wk.postMessage({ t: 'build', id: seq, n: srcN, he: [he.x, he.y, he.z], slots, kid: !!src.kid });
        } catch { fail(); }
      }
      return null;
    },
    dispose() { have = null; src = null; sent = null; queue = []; fail(); },
  };
}
