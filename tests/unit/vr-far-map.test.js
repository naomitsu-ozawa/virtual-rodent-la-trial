import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createBlockList } from '../../docs/vr-tissue-mask.js';
import { createFarBuild, createFarOverlay, segCutFarMap, createFarAligned, farAligned } from '../../docs/vr-far-map.js';

// 本体と専用断面の距離マップ（ビルド 907）
const rnd = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const bytes = (dims, seed, four) => { const n = dims[0] * dims[1] * dims[2], r = rnd(seed), a = new Uint8Array(n * 4), c = four ? new Uint8Array(n) : null; for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) a[i * 4 + k] = r() < 0.01 ? 128 + r() * 127 : r() * 128; a[i * 4 + 3] = r() < 0.03 ? r() * 4 : 3 + r() * 200; if (c) c[i] = r() < 0.01 ? 200 : 5; } return [a, c]; };
const direct = (a, c, dims) => { const nd = dims.map(v => Math.ceil(v / 2)), out = []; for (let k = 0; k < nd[2]; k++) for (let j = 0; j < nd[1]; j++) for (let i = 0; i < nd[0]; i++) { let mn = 255, mx = 0; for (let z = Math.max(0, 2 * k - 1); z <= Math.min(dims[2] - 1, 2 * k + 2); z++) for (let y = Math.max(0, 2 * j - 1); y <= Math.min(dims[1] - 1, 2 * j + 2); y++) for (let x = Math.max(0, 2 * i - 1); x <= Math.min(dims[0] - 1, 2 * i + 2); x++) { const q = x + dims[0] * (y + dims[1] * z); mn = Math.min(mn, a[q * 4 + 3]); mx = Math.max(mx, a[q * 4], a[q * 4 + 1], a[q * 4 + 2], c ? c[q] : 0); } out.push(mx <= 127 ? Math.max(1, mn) : mn >= 2 && i && j && k && i < nd[0] - 1 && j < nd[1] - 1 && k < nd[2] - 1 ? mn : 0); } return Uint8Array.from(out); };
const run = b => { let k = 0; while (!b.tick(0)) if (++k > 9999) throw new Error('終わらない'); return b; };

describe('本体の距離マップ', () => {
  for (const [dims, seed, four] of [[[12, 10, 9], 1, false], [[7, 16, 5], 2, true], [[1, 2, 3], 3, false]]) it(`1 枚ずつ作っても、直接求めた値と同じ ${dims.join('x')}`, () => { const [a, c] = bytes(dims, seed, four), b = run(createFarBuild({ data: a, cls4: c, dims })); expect(b.dims).toEqual(dims.map(v => Math.ceil(v / 2))); expect(b.data).toEqual(direct(a, c, dims)); });
  it('部位を抜いた後の値と組織の種類は、抜いた後のデータから全部を作り直したものと同じ', () => {
    for (let s = 1; s < 16; s++) {
      const dims = [14, 11, 13], four = s % 2 === 0, [a, c] = bytes(dims, s, four), r = rnd(s + 50), lo = s % 5 === 0 ? [0, 0, 0] : [3, 0, 4], size = s % 5 === 0 ? dims : [7, 6, 9 - (s % 3)], base = run(createFarBuild({ data: a, cls4: c, dims })), after = a.slice(), after4 = c ? c.slice() : null, n = size[0] * size[1] * size[2], box = new Uint8Array(n * 4), box4 = c ? new Uint8Array(n) : null, was = [base.data.slice(), base.flags.slice()];
      for (let z = 0, o = 0; z < size[2]; z++) for (let y = 0; y < size[1]; y++) for (let x = 0; x < size[0]; x++, o++) { const v = x + lo[0] + dims[0] * (y + lo[1] + dims[1] * (z + lo[2])), q = 4 * v; for (let k = 0; k < 4; k++) { if (r() < 0.5) after[q + k] = Math.floor(after[q + k] * r()); box[4 * o + k] = after[q + k]; } if (c) { if (r() < 0.5) after4[v] = 0; box4[o] = after4[v]; } }
      const got = run(createFarOverlay({ base: base.data, flags: base.flags, own: base.own, data: a, cls4: c, dims, box: { lo, size }, rgba: box, c4: box4 })), want = run(createFarBuild({ data: after, cls4: after4, dims }));
      expect(got.data).toEqual(want.data); expect(got.flags).toEqual(want.flags); expect(got.own).toEqual(want.own); expect(got.dims).toEqual(want.dims); expect([base.data, base.flags]).toEqual(was); // the map before the cut is still needed when the parts go back
    }
  });
  it('組織がすべて切り出された所は、画素を省く一覧から消える', () => {
    const dims = [32, 32, 32], n = 32768, a = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { const x = i & 31; a[4 * i + 3] = x >= 4 && x < 28 ? 0 : 1; if (x >= 4 && x < 28) a[4 * i + (x < 16 ? 0 : 1)] = 255; }
    const base = run(createFarBuild({ data: a, dims })), size = [16, 32, 32], lo = [16, 0, 0], got = run(createFarOverlay({ base: base.data, flags: base.flags, own: base.own, data: a, dims, box: { lo, size }, rgba: new Uint8Array(size[0] * size[1] * size[2] * 4) }));
    const list = m => { const b = run(createBlockList({ data: m.data, dims: m.dims, size: 4, flags: m.flags, chan: [0, 1, 2, -1] })), o = {}; for (let i = 0; i < b.cells.length; i += 4) { const f = b.cells[i + 3]; o[f & 15] = (o[f & 15] || 0) + (f >> 5) + 1; } return o; };
    expect(list(base)[2]).toBeGreaterThan(0); expect(list(got)[2]).toBeUndefined(); expect(list(got)[15]).toBeUndefined(); expect(list(got)[1]).toBeGreaterThan(0);
    const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8'); expect(src).toContain('blocksTick(b,b.farCells.data,b.farCells.dims,b.farCells.flags,f.mask)');
  });
});
describe('範囲の端で切れている組織', () => {
  it('端の面の組織は、中が詰まっていて距離の値が大きくても、区画の一覧に必ず入る', () => {
    const dims = [24, 24, 24], n = 13824, a = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { a[4 * i] = 255; a[4 * i + 3] = 40; } // solid tissue up to every face
    const all = run(createFarBuild({ data: a, dims })), cut = run(createFarOverlay({ base: all.data, flags: all.flags, own: all.own, data: a, dims, box: { lo: [0, 0, 0], size: [8, 8, 8] }, rgba: new Uint8Array(8 * 8 * 8 * 4) }));
    const at = m => { const b = run(createBlockList({ data: m.data, dims: m.dims, size: 2, flags: m.flags, chan: [0, 1, 2, -1] })), o = new Set(); for (let i = 0; i < b.cells.length; i += 4) for (let l = 0; l <= b.cells[i + 3] >> 5; l++) o.add([b.cells[i] + l, b.cells[i + 1], b.cells[i + 2]].join()); return o; };
    const A = at(all), C = at(cut); for (let u = 0; u < 6; u++) for (let v = 0; v < 6; v++) for (const p of [[0, u, v], [5, u, v], [u, 0, v], [u, 5, v], [u, v, 0], [u, v, 5]]) { expect(A.has(p.join())).toBe(true); if (p.some(x => x > 2)) expect(C.has(p.join())).toBe(true); }
  });
});
describe('専用断面の距離マップ', () => {
  for (const stride of [1, 2, 4]) it(`チャンネルごとの最小値 ${stride}`, () => {
    const dims = [9, 12, 6], n = 9 * 12 * 6, r = rnd(stride), f = Uint8Array.from({ length: n * stride }, () => r() * 256), m = segCutFarMap(f, dims, stride); expect(m.dims).toEqual([3, 3, 2]);
    for (let k = 0, o = 0; k < 2; k++) for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) for (let c = 0; c < stride; c++, o++) { let mn = 255; for (let z = Math.max(0, 4 * k - 1); z <= Math.min(5, 4 * k + 4); z++) for (let y = Math.max(0, 4 * j - 1); y <= Math.min(11, 4 * j + 4); y++) for (let x = Math.max(0, 4 * i - 1); x <= Math.min(8, 4 * i + 4); x++) mn = Math.min(mn, f[(x + 9 * (y + 12 * z)) * stride + c]); expect(m.data[o]).toBe(mn); }
  });
  it('別スレッドに送れるよう、外の値を使わない', () => { const f = new Function('return ' + segCutFarMap.toString())(); expect(f(new Uint8Array(64).fill(9), [4, 4, 4], 1)).toEqual({ data: Uint8Array.of(9), dims: [1, 1, 1] }); });
});
describe('大きさが奇数のデータでの引き方（ビルド 917）', () => {
  // シェーダーは texture(表, 0〜1 の座標) で引く。区画の番号は floor(座標 × 区画の数) で、ボクセルの番号 ÷ F とは、端数があると 1 つ先になることがある
  for (const [vox, F, stride] of [[[47, 39, 43], 2, 1], [[48, 39, 44], 2, 1], [[45, 41, 49], 4, 1], [[46, 44, 47], 4, 2], [[5, 3, 7], 4, 4]]) it(`どの点で引いても、その点がある区画の値を超えない ${vox.join('x')} ÷ ${F}`, () => {
    const dims = vox.map(v => Math.ceil(v / F)), n = dims[0] * dims[1] * dims[2] * stride, r = rnd(vox[0] + F), a = Uint8Array.from({ length: n }, () => r() * 256), keep = a.slice(), b = farAligned(a, dims, vox, F, stride), steps = createFarAligned({ data: a, dims, vox, F, stride }), id = c => stride * (c[0] + dims[0] * (c[1] + dims[1] * c[2])); expect(a).toEqual(keep); let k1 = 0, off = 0; while (!steps.tick(0)) k1++; expect(k1).toBe(dims[2] - 1); expect(steps.data).toEqual(b); // 1 枚ずつでも同じ
    for (let k = 0; k < 40000; k++) { const p = vox.map(v => r() * v), own = p.map(v => Math.floor(v / F)), read = p.map((v, i) => Math.min(dims[i] - 1, Math.floor(v / vox[i] * dims[i]))); if (id(own) !== id(read)) off++; for (let c = 0; c < stride; c++) if (b[id(read) + c] > a[id(own) + c]) throw new Error(`${p} ${own} ${read}`); }
    expect(off).toBeGreaterThan(100); // 引く区画がずれる点を、実際に調べている
    for (let z = 0; z < dims[2]; z++) for (let y = 0; y < dims[1]; y++) for (let x = 0; x < dims[0]; x++) for (let c = 0; c < stride; c++) { let mn = 255; for (let q = 0; q < 8; q++) { const g = [x, y, z].map((v, i) => v - (q >> i & 1)); if (g.some((v, i) => v < 0 || (v !== [x, y, z][i] && dims[i] * F === vox[i]))) continue; mn = Math.min(mn, a[id(g) + c]); } expect(b[id([x, y, z]) + c]).toBe(mn); }
  });
  it('端数がなければ、同じ表をそのまま使う', () => { const a = new Uint8Array(24 * 24 * 24); expect(farAligned(a, [24, 24, 24], [48, 48, 48])).toBe(a); expect(farAligned(a, [24, 24, 24], [96, 96, 96], 4)).toBe(a); });
});
