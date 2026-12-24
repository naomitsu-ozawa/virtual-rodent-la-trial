// small distance maps of the body, read by the march by runs (vr-view.js VRL_RUN_MARCH) before the 256^3 textures: one value for every F x F x F voxels = the smallest distance byte of these voxels and the ring of one voxel around them
// (everything a trilinear read in the cell can touch). For a point p of the cell and a voxel s with tissue, the voxel of that block nearest to s is never farther from s than p is, so |p - s| >= the value; a surface point has a tissue voxel within
// 0.87 voxel, so a jump of (value - 0.9) voxels never passes a surface (the same argument as vr-part-view.js partFarMap). Pure (no DOM / GL), unit-tested.
// Tissue on a face of the volume is always 0: the distance bytes take what is outside for more of the same, so inside a solid piece cut by that face they are large, and the mask (vr-tissue-mask.js) lists the blocks with a 0 only: the face
// had no block of its own (39 of 865000 pixels were missing on the headset).
// A map of the body: 0 = read the full texture, 1 = no class byte of the block reaches 127.5 (no sample of the cell is tissue), 2.. = the distance.

// the map of the combined texture's bytes (RGB = classes, A = distance; cls4 = the fourth class or null), built z slice by z slice within a time budget: tick(ms) -> true once done; then .data / .dims
export function createFarBuild({ data, cls4 = null, dims, now = () => performance.now() }) {
  const [w, h, d] = dims, nx = (w + 1) >> 1, ny = (h + 1) >> 1, nz = (d + 1) >> 1, m = nx * ny, A = new Uint8Array(m * nz).fill(255), M = new Uint8Array(m * nz), ra = new Uint8Array(nx), rm = new Uint8Array(nx), sa = new Uint8Array(m), sm = new Uint8Array(m);
  let z = 0, fin = false;
  const slice = () => {
    sa.fill(255); sm.fill(0);
    for (let y = 0; y < h; y++) {
      const r = w * (y + h * z);
      for (let i = 0; i < nx; i++) {
        let mn = 255, mx = 0; // mx: one bit for every class channel with tissue
        for (let x = i ? 2 * i - 1 : 0, e = Math.min(w - 1, 2 * i + 2); x <= e; x++) {
          const o = (r + x) * 4, a = data[o + 3]; if (a < mn) mn = a;
          mx |= (data[o] >> 7) | (data[o + 1] >> 7) << 1 | (data[o + 2] >> 7) << 2; if (cls4) mx |= (cls4[r + x] >> 7) << 3;
        }
        ra[i] = mn; rm[i] = mx;
      }
      for (let j = Math.max(0, (y - 1) >> 1), e = Math.min(ny - 1, (y + 1) >> 1); j <= e; j++) for (let i = 0, q = j * nx; i < nx; i++, q++) { if (ra[i] < sa[q]) sa[q] = ra[i]; sm[q] |= rm[i]; }
    }
    for (let k = Math.max(0, (z - 1) >> 1), e = Math.min(nz - 1, (z + 1) >> 1); k <= e; k++) for (let i = 0, q = k * m; i < m; i++, q++) { if (sa[i] < A[q]) A[q] = sa[i]; M[q] |= sm[i]; }
  };
  return {
    data: A, flags: M, dims: [nx, ny, nz], // flags:, the class channels with tissue in each cell (vr-tissue-mask.js)
    get done() { return fin; },
    tick(ms) {
      if (fin) return true;
      const t0 = now(); do { slice(); z++; } while (z < d && now() - t0 < ms);
      if (z >= d) { for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let x = 0; x < nx; x++, i++) A[i] = M[i] === 0 ? Math.max(1, A[i]) : A[i] >= 2 && x > 0 && j > 0 && k > 0 && x < nx - 1 && j < ny - 1 && k < nz - 1 ? A[i] : 0; fin = true; }
      return fin;
    },
  };
}

// the map (and the flags) of the bytes the body reads while detached parts are baked out of a box of that texture: base / flags = the finished map of the texture before the cut, data / cls4 = its bytes, rgba / c4 = the baked bytes of the box {lo, size}
// (a distance byte in A). The cells the box touches are made again from the bytes of both, exactly as createFarBuild makes them; the others keep their values. The flags must be those after the cut: with the ones before it the mask
// (vr-tissue-mask.js) keeps every pixel of the parts that are no longer there
export function createFarOverlay({ base, flags, data, cls4 = null, dims, box, rgba, c4 = null, now = () => performance.now() }) {
  const [w, h, d] = dims, nx = (w + 1) >> 1, ny = (h + 1) >> 1, nz = (d + 1) >> 1, m = nx * ny, out = base.slice(), M = flags.slice(), [bw, bh, bd] = box.size, [lx, ly, lz] = box.lo, four = !!cls4;
  const span = (lo, n, e) => [Math.max(0, (lo - 1) >> 1), Math.min(e - 1, (lo + n) >> 1)], [i0, i1] = span(lx, bw, nx), [j0, j1] = span(ly, bh, ny), [k0, k1] = span(lz, bd, nz);
  const x0 = Math.max(0, 2 * i0 - 1), x1 = Math.min(w - 1, 2 * i1 + 2), y0 = Math.max(0, 2 * j0 - 1), y1 = Math.min(h - 1, 2 * j1 + 2), z1 = Math.min(d - 1, 2 * k1 + 2), va = new Uint8Array(w), vm = new Uint8Array(w);
  let z = Math.max(0, 2 * k0 - 1), fin = false, begun = false;
  const bits = (p, o, c) => (p[o] >> 7) | (p[o + 1] >> 7) << 1 | (p[o + 2] >> 7) << 2 | (c >> 7) << 3;
  const begin = () => { for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) { const q = nx * j + m * k; out.fill(255, q + i0, q + i1 + 1); M.fill(0, q + i0, q + i1 + 1); } };
  const slice = () => {
    for (let y = y0; y <= y1; y++) {
      const r = w * (y + h * z), inBox = z >= lz && z < lz + bd && y >= ly && y < ly + bh, e = bw * (y - ly + bh * (z - lz)) - lx;
      for (let x = x0; x <= x1; x++) {
        if (inBox && x >= lx && x < lx + bw) { const o = (e + x) * 4; va[x] = rgba[o + 3]; vm[x] = bits(rgba, o, four ? (c4 ? c4[e + x] : cls4[r + x]) : 0); } else { const o = (r + x) * 4; va[x] = data[o + 3]; vm[x] = bits(data, o, cls4 ? cls4[r + x] : 0); }
      }
      for (let i = i0; i <= i1; i++) {
        let mn = 255, mx = 0; for (let x = Math.max(0, 2 * i - 1), f = Math.min(w - 1, 2 * i + 2); x <= f; x++) { if (va[x] < mn) mn = va[x]; mx |= vm[x]; }
        for (let k = Math.max(k0, (z - 1) >> 1), ke = Math.min(k1, (z + 1) >> 1); k <= ke; k++) for (let j = Math.max(j0, (y - 1) >> 1), je = Math.min(j1, (y + 1) >> 1); j <= je; j++) { const q = i + nx * j + m * k; if (mn < out[q]) out[q] = mn; M[q] |= mx; }
      }
    }
  };
  const end = () => { for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0, q = i0 + nx * j + m * k; i <= i1; i++, q++) out[q] = M[q] === 0 ? Math.max(1, out[q]) : out[q] >= 2 && i > 0 && j > 0 && k > 0 && i < nx - 1 && j < ny - 1 && k < nz - 1 ? out[q] : 0; };
  return {
    data: out, flags: M, dims: [nx, ny, nz],
    get done() { return fin; },
    tick(ms) { if (fin) return true; const t0 = now(); if (!begun) { begun = true; begin(); } while (z <= z1) { slice(); z++; if (now() - t0 >= ms) break; } if (z > z1) { end(); fin = true; } return fin; },
  };
}

// the map of the section fields (stride channels a voxel, interleaved): the smallest value of each channel over every 4 x 4 x 4 voxels and the ring around them (no flags: 0 and 1 are too short to jump). Self-contained: part of the worker's source
// (vr-combo-rebuild.js). -> {data, dims}, the channels interleaved the same way
export function segCutFarMap(field, dims, stride) {
  const F = 4;
  let S = [dims[0], dims[1], dims[2]], src = field, pre = stride;
  for (let ax = 0; ax < 3; ax++) { // one axis at a time: `pre` = the values before it
    const n = S[ax], m = Math.ceil(n / F), post = ax === 0 ? S[1] * S[2] : ax === 1 ? S[2] : 1, R = new Uint8Array(pre * m * post).fill(255);
    for (let b = 0; b < post; b++) for (let j = 0; j < m; j++) for (let v = Math.max(0, j * F - 1), e = Math.min(n - 1, j * F + F); v <= e; v++) for (let i = 0, p = pre * (v + n * b), c = pre * (j + m * b); i < pre; i++) if (src[p + i] < R[c + i]) R[c + i] = src[p + i];
    S[ax] = m; src = R; pre *= m;
  }
  return { data: src, dims: S };
}
