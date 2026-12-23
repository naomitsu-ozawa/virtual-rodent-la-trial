// small distance maps of the body, read by the march by runs (vr-view.js VRL_RUN_MARCH) before the 256^3 textures: one value for every F x F x F voxels = the smallest distance byte of these voxels and the ring of one voxel around them
// (everything a trilinear read in the cell can touch). For a point p of the cell and a voxel s with tissue, the voxel of that block nearest to s is never farther from s than p is, so |p - s| >= the value; a surface point has a tissue voxel within
// 0.87 voxel, so a jump of (value - 0.9) voxels never passes a surface (the same argument as vr-part-view.js partFarMap). Pure (no DOM / GL), unit-tested.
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
      if (z >= d) { for (let i = 0; i < A.length; i++) A[i] = M[i] === 0 ? Math.max(1, A[i]) : A[i] >= 2 ? A[i] : 0; fin = true; }
      return fin;
    },
  };
}

// the map while the cut of detached parts is baked into a box of that texture (the bake only LOWERS classes and distances, and only inside the box): base = the finished map of the texture before the cut, rgba = the baked bytes of the box {lo, size}
// (a distance byte in A). A cell the box does not touch keeps its value; an empty cell stays empty; else the smaller of both.
export function createFarOverlay({ base, dims, box, rgba, now = () => performance.now() }) {
  const [w, h, d] = dims, nx = (w + 1) >> 1, ny = (h + 1) >> 1, nz = (d + 1) >> 1, out = base.slice(), [bw, bh, bd] = box.size, [lx, ly, lz] = box.lo;
  let z = 0, fin = false;
  const cells = (v, n) => [Math.max(0, (v - 1) >> 1), Math.min(n - 1, (v + 1) >> 1)];
  const row = new Uint8Array(nx), [i0] = cells(lx, nx), i1 = cells(lx + bw - 1, nx)[1];
  const slice = () => {
    const [k0, k1] = cells(z + lz, nz);
    for (let y = 0; y < bh; y++) {
      row.fill(255, i0, i1 + 1);
      for (let x = 0, o = (bw * (y + bh * z)) * 4 + 3; x < bw; x++, o += 4) { const a = rgba[o], g = x + lx; for (let i = Math.max(0, (g - 1) >> 1), e = Math.min(nx - 1, (g + 1) >> 1); i <= e; i++) if (a < row[i]) row[i] = a; }
      const [j0, j1] = cells(y + ly, ny);
      for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0, q = i0 + nx * (j + ny * k); i <= i1; i++, q++) if (out[q] >= 2 && row[i] < out[q]) out[q] = row[i] >= 2 ? row[i] : 0;
    }
  };
  return {
    data: out, dims: [nx, ny, nz],
    get done() { return fin; },
    tick(ms) { if (fin) return true; const t0 = now(); while (z < bd) { slice(); z++; if (now() - t0 >= ms) break; } if (z >= bd) fin = true; return fin; },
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
