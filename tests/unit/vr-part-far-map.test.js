import { describe, it, expect } from 'vitest';
import { partFarMap, partBakeRun } from '../../docs/vr-part-view.js';

// 部位の距離マップ（ビルド 906）：小さいほうの値だけで進んでも、元のテクスチャーで見える組織を飛び越えないこと
const rnd = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
function sample(dims, lo, seed, four) {
  const [w, h, d] = dims, n = w * h * d, r = rnd(seed), rgba = new Uint8Array(n * 4), c4 = four ? new Uint8Array(n) : null, solid = [];
  for (let k = 0; k < 6; k++) { const i = Math.floor(r() * n), v = 128 + Math.floor(r() * 128); if (four && k % 2) c4[i] = v; else rgba[i * 4 + (k % 3)] = v; solid.push([i % w, Math.floor(i / w) % h, Math.floor(i / (w * h))]); }
  for (let z = 0, i = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { let m = 1e9; for (const s of solid) m = Math.min(m, Math.hypot(x - s[0], y - s[1], z - s[2])); rgba[i * 4 + 3] = Math.min(255, Math.floor(m)); if (rgba[i * 4] < 100) rgba[i * 4] = Math.max(rgba[i * 4], Math.floor(r() * 100)); }
  const org = lo.map(v => (v > 0 ? v - 1 : 0)), tex = dims.map((v, a) => v + (lo[a] > 0 ? 1 : 0) + 1);
  return { rgba, c4, box: { lo, size: dims }, dims: tex, org, solid: solid.map(s => s.map((v, a) => v + lo[a] - org[a])) };
}
describe('partFarMap', () => {
  for (const [dims, lo, seed, four] of [[[9, 12, 7], [3, 0, 5], 1, false], [[16, 5, 11], [0, 2, 0], 2, true], [[1, 1, 1], [4, 4, 4], 3, false], [[13, 14, 15], [1, 1, 1], 4, true]]) {
    it(`値は、元のデータの 4x4x4 の最小値と一致する ${dims.join('x')}`, () => {
      const s = sample(dims, lo, seed, four), f = partFarMap(s), [w, h, d] = s.dims, [nx, ny, nz] = f.dims;
      expect(f.dims).toEqual(s.dims.map(v => Math.ceil(v / 2)));
      const at = (x, y, z) => { const a = x + s.org[0] - lo[0], b = y + s.org[1] - lo[1], c = z + s.org[2] - lo[2]; if (a < 0 || b < 0 || c < 0 || a >= dims[0] || b >= dims[1] || c >= dims[2]) return [0, 0]; const i = a + dims[0] * (b + dims[1] * c); return [s.rgba[i * 4 + 3], Math.max(s.rgba[i * 4], s.rgba[i * 4 + 1], s.rgba[i * 4 + 2], four ? s.c4[i] : 0)]; };
      for (let k = 0, o = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, o++) {
        let mn = 255, mx = 0;
        for (let z = Math.max(0, 2 * k - 1); z <= Math.min(d - 1, 2 * k + 2); z++) for (let y = Math.max(0, 2 * j - 1); y <= Math.min(h - 1, 2 * j + 2); y++) for (let x = Math.max(0, 2 * i - 1); x <= Math.min(w - 1, 2 * i + 2); x++) { const v = at(x, y, z); mn = Math.min(mn, v[0]); mx = Math.max(mx, v[1]); }
        expect(f.data[o]).toBe(mx <= 127 ? Math.max(1, mn) : mn >= 2 && i && j && k && i < nx - 1 && j < ny - 1 && k < nz - 1 ? mn : 0); // tissue on a face is always 0
      }
    });
    it(`範囲内のどの点からも、組織までの距離は値以上ある ${dims.join('x')}`, () => {
      const s = sample(dims, lo, seed, four), f = partFarMap(s), r = rnd(seed + 9);
      for (let q = 0; q < 4000; q++) {
        const p = s.dims.map(v => r() * v), c = p.map(v => Math.floor(v / 2)), v = f.data[c[0] + f.dims[0] * (c[1] + f.dims[1] * c[2])]; if (v < 2) continue;
        for (const t of s.solid) expect(Math.hypot(p[0] - 0.5 - t[0], p[1] - 0.5 - t[1], p[2] - 0.5 - t[2])).toBeGreaterThanOrEqual(v - 1e-9);
      }
    });
  }
  it('大きさの指定がなければ作らない', () => { expect(partBakeRun.toString()).toContain('own && job.far ?'); });
});
