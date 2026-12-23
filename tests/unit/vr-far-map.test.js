import { describe, it, expect } from 'vitest';
import { createFarBuild, createFarOverlay, segCutFarMap } from '../../docs/vr-far-map.js';

// 本体と専用断面の距離マップ（ビルド 907）
const rnd = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const bytes = (dims, seed, four) => { const n = dims[0] * dims[1] * dims[2], r = rnd(seed), a = new Uint8Array(n * 4), c = four ? new Uint8Array(n) : null; for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) a[i * 4 + k] = r() < 0.01 ? 128 + r() * 127 : r() * 128; a[i * 4 + 3] = r() < 0.03 ? r() * 4 : 3 + r() * 200; if (c) c[i] = r() < 0.01 ? 200 : 5; } return [a, c]; };
const direct = (a, c, dims) => { const nd = dims.map(v => Math.ceil(v / 2)), out = []; for (let k = 0; k < nd[2]; k++) for (let j = 0; j < nd[1]; j++) for (let i = 0; i < nd[0]; i++) { let mn = 255, mx = 0; for (let z = Math.max(0, 2 * k - 1); z <= Math.min(dims[2] - 1, 2 * k + 2); z++) for (let y = Math.max(0, 2 * j - 1); y <= Math.min(dims[1] - 1, 2 * j + 2); y++) for (let x = Math.max(0, 2 * i - 1); x <= Math.min(dims[0] - 1, 2 * i + 2); x++) { const q = x + dims[0] * (y + dims[1] * z); mn = Math.min(mn, a[q * 4 + 3]); mx = Math.max(mx, a[q * 4], a[q * 4 + 1], a[q * 4 + 2], c ? c[q] : 0); } out.push(mx <= 127 ? Math.max(1, mn) : mn >= 2 ? mn : 0); } return Uint8Array.from(out); };
const run = b => { let k = 0; while (!b.tick(0)) if (++k > 9999) throw new Error('終わらない'); return b; };

describe('本体の距離マップ', () => {
  for (const [dims, seed, four] of [[[12, 10, 9], 1, false], [[7, 16, 5], 2, true], [[1, 2, 3], 3, false]]) it(`1 枚ずつ作っても、直接求めた値と同じ ${dims.join('x')}`, () => { const [a, c] = bytes(dims, seed, four), b = run(createFarBuild({ data: a, cls4: c, dims })); expect(b.dims).toEqual(dims.map(v => Math.ceil(v / 2))); expect(b.data).toEqual(direct(a, c, dims)); });
  it('部位を抜いた後の値は、抜いた後のデータの最小値を超えず、組織のあるセルを空とみなさない', () => {
    for (let s = 1; s < 12; s++) {
      const dims = [14, 11, 13], [a] = bytes(dims, s, false), r = rnd(s + 50), lo = [3, 0, 4], size = [7, 6, 9 - (s % 3)], base = run(createFarBuild({ data: a, dims })).data, after = a.slice(), box = new Uint8Array(size[0] * size[1] * size[2] * 4);
      for (let z = 0, o = 0; z < size[2]; z++) for (let y = 0; y < size[1]; y++) for (let x = 0; x < size[0]; x++, o += 4) { const q = 4 * (x + lo[0] + dims[0] * (y + lo[1] + dims[1] * (z + lo[2]))); for (let k = 0; k < 4; k++) { if (r() < 0.2) after[q + k] = Math.floor(after[q + k] * r()); box[o + k] = after[q + k]; } }
      const got = run(createFarOverlay({ base, dims, box: { lo, size }, rgba: box })).data, want = direct(after, null, dims);
      for (let i = 0; i < got.length; i++) { if (got[i] >= 2) expect(got[i]).toBeLessThanOrEqual(want[i]); if (got[i] === 1) expect(want[i]).toBeGreaterThanOrEqual(1); }
    }
  });
});
describe('専用断面の距離マップ', () => {
  for (const stride of [1, 2, 4]) it(`チャンネルごとの最小値 ${stride}`, () => {
    const dims = [9, 12, 6], n = 9 * 12 * 6, r = rnd(stride), f = Uint8Array.from({ length: n * stride }, () => r() * 256), m = segCutFarMap(f, dims, stride); expect(m.dims).toEqual([3, 3, 2]);
    for (let k = 0, o = 0; k < 2; k++) for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) for (let c = 0; c < stride; c++, o++) { let mn = 255; for (let z = Math.max(0, 4 * k - 1); z <= Math.min(5, 4 * k + 4); z++) for (let y = Math.max(0, 4 * j - 1); y <= Math.min(11, 4 * j + 4); y++) for (let x = Math.max(0, 4 * i - 1); x <= Math.min(8, 4 * i + 4); x++) mn = Math.min(mn, f[(x + 9 * (y + 12 * z)) * stride + c]); expect(m.data[o]).toBe(mn); }
  });
  it('別スレッドに送れるよう、外の値を使わない', () => { const f = new Function('return ' + segCutFarMap.toString())(); expect(f(new Uint8Array(64).fill(9), [4, 4, 4], 1)).toEqual({ data: Uint8Array.of(9), dims: [1, 1, 1] }); });
});
