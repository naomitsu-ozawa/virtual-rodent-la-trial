import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from '../../docs/vendor/three@0.186.0/build/three.module.js';
import { MASK_PX, createBlockList, blockMap, maskFits, maskPad, maskVertex, maskQuad, QUADS_FROM, SHELL, shellCells, createShellJob, drawnCells, createDrawnJob, samePlanes, maskFitsAt, visibleCells, createVisibleJob, BLOCK_CELLS, farCode, farDecode, nearCode, nearDecode, NEAR_LEVELS, maskFragment } from '../../docs/vr-tissue-mask.js';
import { createFarBuild } from '../../docs/vr-far-map.js';

// 組織のある区画だけを描き、組織のない画素の計算を省く（ビルド 908）
const rnd = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const run = b => { let k = 0; while (!b.tick(0)) if (++k > 9999) throw new Error('終わらない'); return b; };
// まとめた直方体を、元の区画に戻す
const split = c => { const o = []; for (let i = 0; i < c.length; i += 4) for (let l = 0; l <= c[i + 3] >> 5; l++) o.push(c[i] + l, c[i + 1], c[i + 2], c[i + 3] & 31); return o; };
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');

describe('組織のある区画の一覧', () => {
  it('値が 0 のセルを含む区画だけを、もれなく挙げる', () => {
    const dims = [9, 7, 5], r = rnd(4), data = Uint8Array.from({ length: 315 }, () => (r() < 0.04 ? 0 : 1 + r() * 200)), b = run(createBlockList({ data, dims, size: 4 })), got = new Set(), c = split(b.cells);
    for (let i = 0; i < c.length; i += 4) { got.add(c.slice(i, i + 3).join()); expect(c[i + 3] & 15).toBe(15); }
    const want = new Set(); for (let z = 0, o = 0; z < 5; z++) for (let y = 0; y < 7; y++) for (let x = 0; x < 9; x++, o++) if (!data[o]) want.add([x >> 2, y >> 2, z >> 2].join());
    expect(got).toEqual(want); expect(c.length / 4).toBe(want.size); expect(b.count).toBe(b.cells.length / 4);
  });
  it('区画の組織の種類は、区画のボクセルにある種類をすべて含む', () => {
    const dims = [16, 16, 16], n = 4096, r = rnd(9), a = new Uint8Array(n * 4), c = new Uint8Array(n); for (let i = 0; i < n; i++) { a[4 * i + 3] = 1; for (let k = 0; k < 3; k++) if (r() < 0.002) a[4 * i + k] = 200; if (r() < 0.002) c[i] = 128; }
    const f = run(createFarBuild({ data: a, cls4: c, dims })), chan = [2, 0, 3, 1], b = run(createBlockList({ data: f.data, dims: f.dims, size: 4, flags: f.flags, chan })), of = new Map(), l = split(b.cells);
    for (let i = 0; i < l.length; i += 4) of.set(l.slice(i, i + 3).join(), l[i + 3]);
    for (let i = 0; i < n; i++) for (let s = 0; s < 4; s++) { const v = chan[s] === 3 ? c[i] : a[4 * i + chan[s]]; if (v > 127) { const x = i & 15, y = (i >> 4) & 15, z = i >> 8; expect((of.get([x >> 3, y >> 3, z >> 3].join()) >> s) & 1).toBe(1); } }
  });
  it('隠した組織は、区画も作らず、区画に残る理由にもならない。表示中の組織の区画は変わらない', () => {
    const dims = [16, 16, 16], n = 4096, a = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { const x = i & 15, y = (i >> 4) & 15, z = i >> 8, bone = x > 11 && y > 11, soft = z > 3; if (bone) a[4 * i] = 200; else if (soft) a[4 * i + 1] = 200; }
    const f = { dims: [8, 8, 8], data: new Uint8Array(512).fill(9), flags: new Uint8Array(512) }; for (let i = 0; i < n; i++) { const x = i & 15, y = (i >> 4) & 15, z = i >> 8, q = (x >> 1) + 8 * ((y >> 1) + 8 * (z >> 1)); f.flags[q] |= (a[4 * i] >> 7) | (a[4 * i + 1] >> 7) << 1; } // 距離はどこも 0 でない：組織の種類だけで決まる
    const list = show => split(run(createBlockList({ data: f.data, dims: f.dims, size: 2, flags: f.flags, chan: [0, 1, -1, -1], show })).cells), all = list(15), bone = list(1), at = l => { const m = new Map(); for (let i = 0; i < l.length; i += 4) m.set(l.slice(i, i + 3).join(), l[i + 3] & 15); return m; };
    const A = at(all), B = at(bone); expect(B.size).toBeLessThan(A.size / 3); expect(B.size).toBeGreaterThan(0); for (const v of B.values()) expect(v).toBe(1);
    expect(new Set(B.keys())).toEqual(new Set([...A].filter(([, v]) => v & 1).map(([key]) => key)));
    expect(src).toContain('f.job.flags,f.mask)'); expect(src).toContain('b.farCells.flags,f.mask)');
  });
  it('内側の印は、6 方向すべてに同じ組織の区画があるときだけ付く', () => {
    const b = split(run(createBlockList({ data: new Uint8Array(125), dims: [5, 5, 5], size: 1 })).cells), inside = new Set(); for (let i = 0; i < b.length; i += 4) if (b[i + 3] & 16) inside.add(b.slice(i, i + 3).join());
    expect(inside.size).toBe(27); expect(inside.has('2,2,2')).toBe(true); expect(inside.has('0,2,2')).toBe(false);
    const f = new Uint8Array(125).fill(1); f[62] = 3; const c = split(run(createBlockList({ data: new Uint8Array(125), dims: [5, 5, 5], size: 1, flags: f })).cells); expect(c[62 * 4 + 3]).toBe(3); expect(c[61 * 4 + 3]).toBe(17); // 中央だけが 2 種類目の組織も持つ
  });
});
describe('まとめ方', () => {
  it('横に並ぶ同じ値の区画は、8 個までを 1 つにする', () => { expect([...run(createBlockList({ data: new Uint8Array(10), dims: [10, 1, 1], size: 1 })).cells]).toEqual([0, 0, 0, 15 + 7 * 32, 8, 0, 0, 15 + 32]); expect([...run(createBlockList({ data: Uint8Array.of(0, 1, 0, 0), dims: [4, 1, 1], size: 1 })).cells]).toEqual([0, 0, 0, 15, 2, 0, 0, 15 + 32]); });
});
describe('区画の位置', () => {
  it('本体と、部位の小さなテクスチャーで、シェーダーの座標と同じ', () => {
    const he = [0.1, 0.2, 0.3], w = blockMap([32, 32, 32], he); for (const t of [0, 5, 32]) { expect(w.a[0] * t + w.b[0]).toBeCloseTo((t / 32 - 0.5) * 2 * he[0], 9); expect(w.a[1] * t + w.b[1]).toBeCloseTo((0.5 - t / 32) * 2 * he[1], 9); }
    const S = [4, 2, 8], O = [-1, -0.25, -3], per = [7.5, 9, 4], m = blockMap(per, he, S, O); for (let i = 0; i < 3; i++) { const tc = (3 / per[i] - O[i]) / S[i]; expect(m.a[i] * 3 + m.b[i]).toBeCloseTo((i === 1 ? 0.5 - tc : tc - 0.5) * 2 * he[i], 9); }
  });
});
describe('組織のある画素を省かない', () => {
  it('どの点の画素でも、その小さな画素の中心を通る視線が、広げた立方体に当たる', () => {
    const r = rnd(77), v = { x: 0, y: 0, z: 1680, w: 1760 }, P = [1.1, 0, 0, 0, 0, 0.95, 0, 0, 0.2, -0.1, -1, -1, 0, 0, -0.02, 0]; let tried = 0;
    for (let k = 0; k < 20000; k++) {
      const c = [(r() - 0.5) * 0.6, (r() - 0.5) * 0.6, -0.1 - r() * 2], h = 0.0005 + r() * 0.01, p = c.map(x => x + (2 * r() - 1) * h), d = -p[2], nx = (P[0] * p[0] + P[8] * p[2]) / d, ny = (P[5] * p[1] + P[9] * p[2]) / d; if (Math.abs(nx) > 1 || Math.abs(ny) > 1 || d < 0.05) continue;
      const px = Math.floor((nx + 1) / 2 * v.z), py = Math.floor((ny + 1) / 2 * v.w), tx = (Math.floor(px / MASK_PX) + 0.5) * MASK_PX, ty = (Math.floor(py / MASK_PX) + 0.5) * MASK_PX, dir = [(2 * tx / v.z - 1 + P[8]) / P[0], (2 * ty / v.w - 1 + P[9]) / P[5], -1];
      const e = h + maskPad(P, v) * (-c[2] + h * Math.sqrt(3)); let a = 0, b = 1e9; for (let i = 0; i < 3; i++) { let t0 = (c[i] - e) / dir[i], t1 = (c[i] + e) / dir[i]; if (t0 > t1) [t0, t1] = [t1, t0]; a = Math.max(a, t0); b = Math.min(b, t1); } tried++; expect(a <= b, JSON.stringify({ c, h, p })).toBe(true);
    }
    expect(tried).toBeGreaterThan(5000);
  });
  it('目の範囲が 8 画素の倍数でないときは使わない', () => { expect(maskFits([{ x: 0, y: 0, z: 1680, w: 1760 }, { x: 1680, y: 0, z: 1680, w: 1760 }])).toBe(true); expect(maskFits([{ x: 0, y: 0, z: 1683, w: 1760 }])).toBe(false); expect(maskFits([])).toBe(false); });
});
describe('周辺を別に描くとき', () => {
  const eyes = [{ x: 0, y: 0, z: 1680, w: 1760 }, { x: 1680, y: 0, z: 1680, w: 1760 }];
  it('どの解像度でも、周辺の画素の中心が、同じ小さな画素の中にある', () => {
    for (const f of [0.9, 0.8, 0.7, 0.6, 0.5]) for (const k of [0.75, 0.5]) { if (!maskFitsAt(eyes, f, k)) continue; for (const v of eyes) for (const t of [0, 1, 7, 8, 333, Math.ceil(v.z * f * k) - 1]) { const p = Math.floor(v.x * f * k) + t + 0.5, x = Math.floor(v.x * f) + (t + 0.5) / Math.ceil(v.z * f * k) * Math.ceil(v.z * f), q = Math.floor(p / (MASK_PX * k)); expect(x).toBeGreaterThanOrEqual(q * MASK_PX - 1e-6); expect(x).toBeLessThanOrEqual((q + 1) * MASK_PX + 1e-6); } }
    for (const f of [0.9, 0.8, 0.7, 0.6, 0.5]) expect(maskFitsAt(eyes, f, 0.5)).toBe(true); // 強 on the Quest 3
  });
  it('寸法がちょうど割り切れないときは使わない', () => { expect(maskFitsAt([{ x: 0, y: 0, z: 1681, w: 1760 }], 1, 0.5)).toBe(false); expect(maskFitsAt([{ x: 3, y: 0, z: 1680, w: 1760 }], 1, 0.5)).toBe(false); expect(maskFitsAt([], 1, 0.5)).toBe(false); });
});
describe('断面が止まっているときの短い一覧', () => {
  const map = blockMap([20, 20, 20], [1, 1.2, 0.8]), rnd = (seed => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)(7), cells = []; for (let z = 0; z < 20; z++) for (let y = 0; y < 20; y++) for (let x = 0; x < 20;) { const len = Math.min(20 - x, 1 + Math.floor(rnd() * 8)); if (rnd() < 0.6) cells.push(x, y, z, Math.ceil(rnd() * 15) + (rnd() < 0.3 ? 16 : 0) + 32 * (len - 1)); x += len; }
  const blocks = (c, on) => { const o = new Set(); for (let i = 0; i < c.length; i += 4) if (on(c, i)) for (let l = 0; l <= c[i + 3] >> 5; l++) o.add([c[i] + l, c[i + 1], c[i + 2]].join()); return o; };
  it('残る区画は、断面ごとの条件をすべて満たす区画とちょうど同じ', () => {
    for (const [planes, slots, kids] of [[[], [], 0], [[[0.6, 0, 0.8, 0.1]], [2], 0], [[[0, 1, 0, -0.3], [-0.6, 0.8, 0, 0.2]], [1, 3], 0], [[[0, 0, 1, 0], [1, 0, 0, 0.1]], [2, 2], 2], [[[0, 0, 1, 0]], [0], 0]]) {
      const kept = (c, i) => { const f = c[i + 3], len = (f >> 5) + 1; let keep = f & 15, inside = !!(f & 16); const p = [c[i] + 0.5 * len, c[i + 1] + 0.5, c[i + 2] + 0.5].map((v, k) => map.a[k] * v + map.b[k]), h = [len, 1, 1].map((v, k) => Math.abs(map.a[k]) * 0.5 * v); planes.forEach((q, k) => { const d = q[0] * p[0] + q[1] * p[1] + q[2] * p[2] - q[3], r = 1.5 * (Math.abs(q[0]) * h[0] + Math.abs(q[1]) * h[1] + Math.abs(q[2]) * h[2]), g = slots[k]; if (Math.abs(d) <= 4 * r) inside = false; if (g >= 1 && g <= 4 && !((kids >> (g - 1)) & 1) && d < -r) keep &= ~(1 << (g - 1)); }); return keep !== 0 && !inside; };
      const c = Uint8Array.from(cells), got = visibleCells(c, map, planes, slots, kids); expect(blocks(got, () => true)).toEqual(blocks(c, kept)); expect(got.length).toBeLessThan(c.length); for (let i = 3; i < got.length; i += 4) expect(got[i] & 31).toBe(15);
    }
  });
  it('断面が動いている間は全部の一覧に戻す。短い一覧は、1 コマに 0.5 ms ずつ作る', () => { expect(src).toContain('{D.still=0;D.job=null;if(D.short)shorten(D,null)}'); expect(src).toContain('if(D.job.tick(0.5)){shorten(D,D.job.cells);D.job=null}'); expect(src).toContain('l=D.short||D.full;'); });
  it('計算の丸めの差では、断面が動いたとみなさない。動いた分は、少しずつでも積もれば動いたとみなす', () => {
    const sig = new Float64Array(22), at = (dx, dw = 0) => [{ x: 0.6 + dx, y: 0, z: 0.8, w: 0.1 + dw }, { x: 0, y: 1, z: 0, w: 0 }], same = (p, slots = [2, 1], n = 2, kids = 0) => samePlanes(sig, p, slots, n, kids);
    expect(same(at(0))).toBe(false); expect(same(at(0))).toBe(true); expect(same(at(1e-15, -3e-15))).toBe(true); expect(same(at(0, 1e-4))).toBe(false); expect(same(at(0, 1e-4))).toBe(true);
    let moved = 0; for (let i = 1; i <= 40; i++) if (!same(at(0, 1e-4 + i * 1e-7))) moved++; expect(moved).toBeGreaterThan(2);
    expect(same(at(0), [2, 1], 1)).toBe(false); expect(same(at(0), [3, 1], 1)).toBe(false); expect(same(at(0), [3, 1], 1, 2)).toBe(false); expect(same(at(0), [3, 1], 1, 2)).toBe(true); expect(same(at(0), undefined, 1, 2)).toBe(false);
  });
  it('少しずつ作っても、一度に作ったものと同じ', () => {
    const c = Uint8Array.from(Array(9).fill(cells).flat()), pl = [[0.6, 0, 0.8, 0.1]], j = createVisibleJob(c, map, pl, [2], 0, (() => { let t = 0; return () => t += 1; })()); let n = 0; while (!j.tick(0.5)) { expect(j.cells).toBe(null); n++; } expect(n).toBeGreaterThan(3); expect(j.cells).toEqual(visibleCells(c, map, pl, [2], 0));
  });
});
// 外から見える箱だけを、まとめて描く
const opened = c => { const o = []; for (let i = 0; i < c.length; i += 4) for (let z = 0; z <= c[i + 3] >> 4; z++) for (let y = 0; y <= (c[i + 3] >> 2 & 3); y++) for (let x = 0; x <= (c[i + 3] & 3); x++) o.push([c[i] + x, c[i + 1] + y, c[i + 2] + z].join()); return o; };
const scene = (seed, N, shape) => { const r = rnd(seed), balls = Array.from({ length: 5 }, () => [r() * N, r() * N, r() * N, 2 + r() * N / 3, r() * N / 5]), on = (x, y, z) => shape === 'noise' ? r() < 0.3 : balls.some(([a, b, c, R, h]) => { const d = Math.hypot(x - a, y - b, z - c); return d < R && d > h; }), out = []; for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N;) { if (!on(x, y, z)) { x++; continue; } let l = 1; while (l < 8 && x + l < N && on(x + l, y, z)) l++; out.push(x, y, z, 15 + 32 * (l - 1)); x += l; } return Uint8Array.from(out); };
describe('外から見える箱だけを描く', () => {
  const cases = [[1, 14, 'balls'], [2, 14, 'balls'], [3, 11, 'noise'], [4, 17, 'balls']];
  it('残る区画は、組織のある区画の一部で、重ならない', () => { for (const c of cases) { const cells = scene(...c), all = new Set(split(cells).reduce((o, v, i, a) => (i % 4 || o.push(a.slice(i, i + 3).join()), o), [])), got = opened(shellCells(cells)); expect(got.length).toBeGreaterThan(20); expect(new Set(got).size).toBe(got.length); for (const q of got) expect(all.has(q)).toBe(true); } });
  it('組織のある区画に当たるどの視線も、その手前と奥の両方で、描く箱に当たる', () => {
    for (const [seed, N, shape] of cases) {
      const cells = scene(seed, N, shape), full = new Set(split(cells).reduce((o, v, i, a) => (i % 4 || o.push(a.slice(i, i + 3).join()), o), [])), S = shellCells(cells), r = rnd(seed + 90); let hits = 0;
      const pass = (o, d, x, y, z, l, h, e) => { let a = -1e9, b = 1e9; [[x, l], [y, h], [z, e]].forEach(([q, w], i) => { let t0 = (q - o[i]) / d[i], t1 = (q + w - o[i]) / d[i]; if (t0 > t1) [t0, t1] = [t1, t0]; a = Math.max(a, t0); b = Math.min(b, t1); }); return a <= b ? [a, b] : null; };
      for (let k = 0; k < 400; k++) {
        const u = [r() - 0.5, r() - 0.5, r() - 0.5], L = Math.hypot(...u), o = u.map(v => N / 2 + v / L * N * 2), to = [r() * N, r() * N, r() * N], d = to.map((v, i) => v - o[i]); let first = 1e9, last = -1e9, near = 1e9, far = -1e9;
        for (const q of full) { const p = pass(o, d, ...q.split(',').map(Number), 1, 1, 1); if (p) { first = Math.min(first, p[0]); last = Math.max(last, p[1]); } }
        for (let i = 0; i < S.length; i += 4) { const f = S[i + 3], p = pass(o, d, S[i], S[i + 1], S[i + 2], (f & 3) + 1, (f >> 2 & 3) + 1, (f >> 4) + 1); if (p) { near = Math.min(near, p[0]); far = Math.max(far, p[1]); } }
        if (first > last) { continue; } hits++; expect(near).toBeLessThanOrEqual(first + 1e-9); expect(far).toBeGreaterThanOrEqual(last - 1e-9);
      }
      expect(hits).toBeGreaterThan(100);
    }
  });
  it('中の詰まった塊は、表面だけになり、4 × 4 × 4 までまとまる', () => {
    const c = []; for (let z = 0; z < 16; z++) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x += 8) c.push(x, y, z, 15 + 7 * 32); const s = shellCells(Uint8Array.from(c)); expect(opened(s).length).toBe(16 ** 3 - 14 ** 3); expect(s.length / 4).toBeLessThan(400);
    const one = shellCells(Uint8Array.of(...[0, 1].flatMap(z => [0, 1].flatMap(y => [5, y, z, 15 + 32])))); expect([...one]).toEqual([5, 0, 0, 1 | 1 << 2 | 1 << 4]); expect(SHELL).toBe(4); expect(shellCells(new Uint8Array(0)).length).toBe(0);
  });
  it('少しずつ作っても、一度に作ったものと同じ', () => { const c = scene(5, 40, 'balls'), clock = () => { let t = 0; return () => t += 1; }; for (const [j, want] of [[createShellJob(c, clock()), shellCells(c)], [createDrawnJob(c, { a: [0.1, -0.1, 0.1], b: [-2, 2, -2] }, [[0, 0, 1, 0]], [1], 0, clock()), drawnCells(c, { a: [0.1, -0.1, 0.1], b: [-2, 2, -2] }, [[0, 0, 1, 0]], [1], 0)]]) { let n = 0; while (!j.tick(0.5)) { expect(j.cells).toBe(null); n++; } expect(n).toBeGreaterThan(3); expect(j.cells).toEqual(want); } });
  it('四角形は、画面の上で、広げた箱の見える点をすべて覆う（目の横や後ろにかかる箱も）', () => {
    // シェーダーの式を、そのまま数で計算する
    for (const t of ['float w1=q.w+e.w,w0=max(q.w-e.w,1e-4);', 'lo=a/mix(vec2(w0),vec2(w1),step(vec2(0.0),a))', 'hi=b/mix(vec2(w1),vec2(w0),step(vec2(0.0),b))', 'e=abs(M[0])*g.x+abs(M[1])*g.y+abs(M[2])*g.z', 'w1<=1e-4?vec4(2.0,2.0,2.0,1.0):vec4(mix(clamp(lo,-1.0,1.0),clamp(hi,-1.0,1.0),position.xy*0.5+0.5),0.0,1.0)']) expect(maskQuad).toContain(t);
    const r = rnd(31), P = [[1.1, 0, 0.2], [0, 0.95, -0.1]]; let seen = 0, round = 0; const clamp = v => Math.min(1, Math.max(-1, v));
    for (let k = 0; k < 6000; k++) {
      const c = [(r() - 0.5) * 1.2, (r() - 0.5) * 1.2, 0.3 - r() * 1.2], ax = [0, 1, 2].map(() => [r() - 0.5, r() - 0.5, r() - 0.5].map(v => v * 0.2)), clip = p => [P[0][0] * p[0] + P[0][2] * p[2], P[1][1] * p[1] + P[1][2] * p[2], -p[2]], q = clip(c), e = [0, 1, 2].map(i => ax.reduce((n, a) => n + Math.abs(clip(a)[i]), 0)), w1 = q[2] + e[2], w0 = Math.max(q[2] - e[2], 1e-4); if (q[2] - e[2] < 0 && w1 > 1e-4) round++;
      const box = [0, 1].map(i => { const a = q[i] - e[i], b = q[i] + e[i]; return [clamp(a / (a >= 0 ? w1 : w0)), clamp(b / (b >= 0 ? w0 : w1))]; });
      for (let j = 0; j < 12; j++) { const t = [0, 1, 2].map(() => 2 * r() - 1), p = clip(c.map((v, i) => v + ax.reduce((n, a, m) => n + a[i] * t[m], 0))); if (p[2] < 1e-4) continue; const x = p[0] / p[2], y = p[1] / p[2]; if (Math.abs(x) > 1 || Math.abs(y) > 1) continue; seen++; expect(w1 > 1e-4 && x >= box[0][0] - 1e-9 && x <= box[0][1] + 1e-9 && y >= box[1][0] - 1e-9 && y <= box[1][1] + 1e-9).toBe(true); }
    }
    expect(seen).toBeGreaterThan(5000); expect(round).toBeGreaterThan(200);
  });
  it('立方体と四角形は、同じ箱を同じだけ広げる。箱が多いときだけ四角形', () => { const head = maskVertex.split('gl_Position')[0]; expect(head).toContain('vec3 g=h+pad*far/s;'); expect(maskQuad.startsWith(head.trimEnd())).toBe(true); expect(head).toContain('vec3(float((f&3)+1),float(((f>>2)&3)+1),float(((f>>4)&3)+1))'); expect(src).toContain('const quads=some>=QUADS_FROM||'); expect(QUADS_FROM).toBe(6000); });
  it('本体も部位も、描くのはまとめた箱', () => { expect(src).toContain('D.full=boxes(b.drawn)'); expect(src).toContain('own.blocks={cells,count,map,drawn:job.cells}'); expect(src).toContain('drawn:J.drawn.cells}'); });
  it('部位の一覧は、1 コマに 1 ms ずつ作り、できてから使い始める', () => { expect(src.match(/pbBlocks\(b,t,1\)&&b\.ready/g)).toHaveLength(2); expect(src).toContain('&&pbBlocks(q.pb,t,1))pbBind(q);'); });
  it('立方体と四角形のプログラムは、使う前にまとめて用意する', () => { expect(src).toContain('if(!warm){warm=true;prepare(cams[0]);return false}'); expect(src).toContain('for(const l of D.looks)sc.add(new THREE.Mesh(g,l));'); });
});
describe('切り口（組織の奥でも、断面が通ればそこが見える）', () => {
  // 48 ボクセルの中の、厚い組織（表面から遠い所では、距離マップの値が大きい）。組織 0 の中に組織 1 の球がある
  const N = 48, bytes = new Uint8Array(N ** 3 * 4), in0 = (x, y, z) => x > 5 && x < 42 && y > 5 && y < 42 && z > 5 && z < 42, in1 = (x, y, z) => Math.hypot(x - 24, y - 24, z - 24) < 11;
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4) { const a = in0(x, y, z), b = in1(x, y, z), f = Math.min(...[x, y, z].map(v => Math.min(Math.abs(v - 5.5), Math.abs(v - 41.5)))), g = Math.abs(Math.hypot(x - 24, y - 24, z - 24) - 11); bytes[o] = a && !b ? 200 : 60; bytes[o + 1] = b ? 200 : 60; bytes[o + 3] = Math.max(0, Math.floor(Math.min(a ? f : Math.max(...[x, y, z].map(v => Math.max(5.5 - v, v - 41.5))), g) - 1)); }
  const far = createFarBuild({ data: bytes, dims: [N, N, N] }); far.tick(1e9);
  const L = createBlockList({ data: far.data, dims: far.dims, size: BLOCK_CELLS, flags: far.flags, chan: [0, 1, -1, -1] }); L.tick(1e9);
  const he = [1, 1, 1], map = blockMap(far.dims.map(v => v / BLOCK_CELLS), he), at = p => [p[0], -p[1], p[2]].map(v => Math.min(N - 1, Math.floor((v * 0.5 + 0.5) * N))), slotAt = p => { const [x, y, z] = at(p); return in1(x, y, z) ? 1 : in0(x, y, z) ? 0 : -1; };
  const has = (c, p) => { const [x, y, z] = at(p).map(v => Math.floor(v / (2 * BLOCK_CELLS))); for (let i = 0; i < c.length; i += 4) if (c[i + 1] === y && c[i + 2] === z && x >= c[i] && x <= c[i] + (c[i + 3] >> 5)) return true; return false; };
  it('距離マップの値が大きい奥の区画も、一覧にある', () => { let deep = 0; for (let i = 0; i < far.data.length; i++) if (far.flags[i] && far.data[i] > 1) deep++; expect(deep).toBeGreaterThan(500); expect(has(L.cells, [0, 0, 0])).toBe(true); expect(has(L.cells, [0.6, 0.1, 0.1])).toBe(true); expect(has(L.cells, [-0.95, 0, 0])).toBe(false); });
  it('切り口の点は、どれも描く区画の中にある（向かい合わせ・同じ向き・直角・斜め、組織が同じでも違っても）', () => {
    const P = { slab: [[0, 0, 1, -0.1], [0, 0, -1, -0.12]], same: [[0, 0, 1, 0.05], [0, 0, 1, 0.3]], cross: [[0, 0, 1, 0], [1, 0, 0, 0.1]], skew: [[0.6, 0, 0.8, 0.1], [0, 0.8, -0.6, 0]] };
    for (const [name, planes] of Object.entries(P)) for (const slots of [[1, 1], [1, 2], [2, 1]]) {
      const c = visibleCells(L.cells, map, planes, slots, 0), kept = (s, p, e) => planes.every((q, k) => slots[k] !== s + 1 || q[0] * p[0] + q[1] * p[1] + q[2] * p[2] - q[3] >= e); let n = 0;
      planes.forEach((q, k) => { const u = Math.abs(q[2]) > 0.5 ? [1, 0, 0] : [0, 0, 1], a = [q[1] * u[2] - q[2] * u[1], q[2] * u[0] - q[0] * u[2], q[0] * u[1] - q[1] * u[0]], la = Math.hypot(...a), e1 = a.map(v => v / la), e2 = [q[1] * e1[2] - q[2] * e1[1], q[2] * e1[0] - q[0] * e1[2], q[0] * e1[1] - q[1] * e1[0]];
        for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) { const p = [0, 1, 2].map(d => q[d] * (q[3] + 1e-6) + e1[d] * i / 25 + e2[d] * j / 25), s = slotAt(p); if (p.some(v => Math.abs(v) >= 0.99) || s !== slots[k] - 1 || !kept(s, p, 0)) continue; n++; expect(has(c, p), name + slots + p.map(v => v.toFixed(2))).toBe(true); } });
      expect(n, name + slots).toBeGreaterThan(30);
    }
  });
  it('断面で切って見える点は、どの視線でも、まとめた箱の手前と奥の間にある（組織の奥の印、断面、まとめる処理を通して）', () => {
    const P = [[], [[0, 0, 1, -0.1], [0, 0, -1, -0.12]], [[0, 0, 1, 0.05], [0, 0, 1, 0.3]], [[0, 0, 1, 0], [1, 0, 0, 0.1]], [[0.6, 0, 0.8, 0.1], [0, 0.8, -0.6, 0]]], r = rnd(17);
    for (const planes of P) for (const slots of planes.length ? [[1, 1], [1, 2], [2, 1], [2, 2]] : [[]]) {
      const c = drawnCells(L.cells, map, planes, slots, 0), kept = (s, p) => planes.every((q, k) => slots[k] !== s + 1 || q[0] * p[0] + q[1] * p[1] + q[2] * p[2] >= q[3]), box = []; let seen = 0;
      for (let i = 0; i < c.length; i += 4) { const f = c[i + 3], l = [(f & 3) + 1, (f >> 2 & 3) + 1, (f >> 4) + 1]; box.push([0, 1, 2].map(k => { const m = map.a[k] * (c[i + k] + 0.5 * l[k]) + map.b[k], h = Math.abs(map.a[k]) * 0.5 * l[k] + 1e-9; return [m - h, m + h]; })); }
      for (let k = 0; k < 150; k++) {
        const u = [r() - 0.5, r() - 0.5, r() - 0.5], n = Math.hypot(...u), o = u.map(v => v / n * 3), to = [r() - 0.5, r() - 0.5, r() - 0.5].map(v => v * 1.4), w = to.map((v, i) => v - o[i]), len = Math.hypot(...w), d = w.map(v => v / len); let hit = -1;
        for (let t = 1; t < 5 && hit < 0; t += 0.01) { const p = o.map((v, i) => v + d[i] * t); if (p.some(v => Math.abs(v) >= 1)) continue; const s = slotAt(p); if (s >= 0 && kept(s, p)) hit = t; }
        if (hit < 0) continue; seen++; let near = 1e9, last = -1e9;
        for (const b of box) { let t0 = -1e9, t1 = 1e9; b.forEach(([lo, hi], i) => { let x = (lo - o[i]) / d[i], y = (hi - o[i]) / d[i]; if (x > y) [x, y] = [y, x]; t0 = Math.max(t0, x); t1 = Math.min(t1, y); }); if (t0 <= t1) { near = Math.min(near, t0); last = Math.max(last, t1); } }
        expect(near, slots + ' ' + k).toBeLessThanOrEqual(hit); expect(last, slots + ' ' + k).toBeGreaterThanOrEqual(hit);
      }
      expect(seen, 'planes ' + planes.length + ' ' + slots).toBeGreaterThan(40);
    }
  });
  it('断面から遠い奥の区画は描かない', () => { const c = visibleCells(L.cells, map, [[0, 0, 1, 0.6]], [1], 0); expect(has(c, [0.55, 0.5, 0.65])).toBe(true); expect(has(c, [0.6, 0.5, -0.4])).toBe(false); expect(has(visibleCells(L.cells, map, [], [], 0), [0.6, 0.5, -0.4])).toBe(false); });
});
describe('最後の区画の先へ進まない', () => {
  it('8 ビットに丸めても、終わりの位置が区画より手前になることはない', () => {
    const he = [0.13, 0.09, 0.15], L = Math.hypot(...he); for (const eye of [[0, 0, 0.4], [1.2, 0.4, -2], [0.14, 0, 0]]) for (let i = 0; i <= 400; i++) { const d = Math.max(0, Math.hypot(...eye) - L) + 2 * L * i / 400, c = farCode(d, eye, he); for (const v of [Math.floor(c * 255) / 255, Math.ceil(c * 255) / 255].filter(x => Math.abs(x - c) <= 0.5001 / 255)) expect(farDecode(v, eye, he)).toBeGreaterThanOrEqual(d - 1e-9); }
    expect(maskVertex).toContain('last=0.1+0.9*clamp((length(abs(eye-c)+h)-max(length(eye)-L,0.0))/(2.0*L),0.0,1.0)'); expect(maskFragment).toContain('outLast=ch*last'); expect(src).toContain('armed.limLast.value=null');
  });
});
describe('最初の区画の手前から始める', () => {
  it('8 ビットに丸めても、始める位置が区画より奥になることはない', () => {
    const he = [0.13, 0.09, 0.15], L = Math.hypot(...he);
    for (const eye of [[0, 0, 0.4], [0.2, -0.1, 0.25], [1.2, 0.4, -2], [0.14, 0, 0]]) for (let i = 0; i <= 400; i++) { const e = Math.hypot(...eye), d = Math.max(0, e - L) + 2 * L * i / 400, c = nearCode(d, eye, he); expect(c).toBeGreaterThanOrEqual(0.1 - 1e-9); expect(c).toBeLessThanOrEqual(1); for (const v of [Math.floor(c * 255) / 255, Math.round(c * 255) / 255, Math.ceil(c * 255) / 255].filter(x => Math.abs(x - c) <= 0.5001 / 255)) { expect(nearDecode(v, eye, he)).toBeLessThanOrEqual(d + 1e-9); expect(nearDecode(v, eye, he)).toBeGreaterThan(d - 2 * L * 1.2 / NEAR_LEVELS - 1e-9); } }
  });
  it('シェーダーの式と同じ。箱の中に入っているときは使わない', () => { expect(maskVertex).toContain('near=1.0-0.9*clamp((length(max(abs(eye-c)-h,0.0))-max(length(eye)-L,0.0))/(2.0*L),0.0,1.0)'); expect(maskFragment).toContain('outColor=ch*near'); expect(src).toContain('if(limOn==2&&any(greaterThan(abs(o),halfExt))){float L=length(halfExt),nr=max(length(o)-L,0.0)+2.0*L*((1.0-mk)/0.9-0.00262)'); expect(0.00262).toBeGreaterThanOrEqual(0.5 / NEAR_LEVELS); });
});
describe('アプリでの使い方', () => {
  it('省くのは専用断面の本体と、箱の大きさの部位だけ。本描画の後は必ず元に戻す', () => {
    const read = 'texelFetch(limTex,ivec2(gl_FragCoord.xy*maskK),0)'; expect(src).toContain(`float mk=limOn==2?${read}.r:1.0;if(mk<0.05)discard;`); expect(src).toContain(`float mk=limOn==2?dot(${read},maskCh):1.0;if(mk<0.05)discard;`);
    expect(src).toMatch(/#ifdef VRL_SEGCUT\n float mk=limOn==2/); expect(src).toMatch(/#ifdef VRL_CLSBOX\n float mk=limOn==2/);
    // a lower resolution leaves the pixels without tissue out too: every step of 自動 and of the menu keeps the eyes of the Quest 3 (1680 x 1760 each) on whole texels
    expect(src).toContain('if(!benchOn&&!diagAn.noRegion&&tissueMask.draw(lowTarget,w,h,cams,f))lim=false;'); expect(src).toContain('lowEyes();if(!fov||!tissueMask.periphery(cams,f,kF))tissueMask.off();'); expect(src).toContain('periEyes();tissueMask.off()}');
    for (const f of [1, 0.9, 0.8, 0.7, 0.6, 0.5]) expect(maskFits([{ x: Math.floor(0 * f), y: 0, z: Math.ceil(1680 * f), w: Math.ceil(1760 * f) }, { x: Math.floor(1680 * f), y: 0, z: Math.ceil(1680 * f), w: Math.ceil(1760 * f) }])).toBe(true);
    expect(src).toContain('finally{if(mark)bootMain=false;tissueMask.off()}'); expect(MASK_PX).toBe(8);
  });
  it('通常の断面の CT 画像が出る場面では使わない', () => { expect(src).toContain('if(u.sliceOpacity.value>0)for(let i=0;i<u.planeCount.value;i++)if(!u.segPlane.value[i])return null;'); });
  it('部位のデータをその場で書き換えるのは、新しい区画の一覧ができてから。書き換えたコマで切り替える（ビルド 916）', () => {
    const v = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8'), frame = v.slice(v.indexOf('const pbFrame=()=>{'), v.indexOf('partBakeFrame=()=>{', v.indexOf('const pbFrame=()=>{'))), early = v.slice(v.indexOf('const pbEarly=t=>{'), v.indexOf('const pbFrame=()=>{'));
    const at = frame.indexOf('if(b.upd&&(listed=pbBlocks(b,t,1)))pbInPlace(cur,b,t);'); expect(at).toBeGreaterThan(0); expect(frame.match(/pbInPlace\(/g)).toHaveLength(1);
    expect(frame.indexOf('if(listed&&cur.pb===b&&b.keep&&pbBlocks(b,t,1)&&b.ready&&!pbHeld(cur))pbBind(cur);')).toBeGreaterThan(at);
    // 先に焼いた部位で、テクスチャーが一覧より先にできたものも、次のコマで切り替わる。別の焼き込みを待って戻る行より前にある
    const loop = early.indexOf('for(const q of parts)if(q.pb?.ready&&!q.pb.bound&&q.pb.early&&pbBlocks(q.pb,t,1))pbBind(q);'); expect(loop).toBeGreaterThan(0); expect(loop).toBeLessThan(early.indexOf('!cur.pb.early)return;'));
  });
  it('目が、描く箱のある範囲の中か、すぐ近く（2 cm）にあるときだけ、箱の数によらず四角形で描く（ビルド 916）', () => {
    const v = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8'), T = THREE;
    expect(v).toContain('const quads=some>=QUADS_FROM||L.some((_,i)=>near(pool[i],cams));L.forEach((_,i)=>look(pool[i],+quads));');
    const near = new Function('at', 'inv', 'return ' + v.match(/const near=(\(m,cams\)=>\{[^\n]*\});\n/)[1])(new T.Vector3(), new T.Matrix4()), boxes = new Function('THREE', 'quadAt', 'quadIx', 'cubeAt', 'cubeIx', 'return ' + v.match(/const boxes=(cells=>\{[\s\S]*?\}\}\});\n/)[1])(T);
    // 標本は 10 x 10 x 10 区画、-1 .. 1。箱は x の 7〜9 区画だけ（大きさ 1 x 2 x 3 と 2 x 1 x 1）→ x 0.4〜1.0、y -0.8〜0、z -0.6〜0.4。0.15 倍して、目の前 40 cm に置き、90 度回す
    const l = boxes(new Float32Array([7, 1, 2, 0 | 1 << 2 | 2 << 4, 8, 4, 6, 1])); expect([l.count, l.lo, l.hi]).toEqual([2, [7, 1, 2], [10, 5, 7]]);
    const m = { matrixWorld: new T.Matrix4().compose(new T.Vector3(0, 1, -0.4), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 2), new T.Vector3(0.15, 0.15, 0.15)), userData: { short: null, full: l, uniforms: { mapA: { value: new T.Vector3(0.2, 0.2, 0.2) }, mapB: { value: new T.Vector3(-1, -1, -1) } } } };
    const eye = (x, y, z) => { const p = new T.Vector3(x, y, z).applyMatrix4(m.matrixWorld); return [{ matrixWorld: new T.Matrix4().setPosition(p) }]; }, d = 0.02 / 0.15;
    expect(near(m, eye(0.7, -0.4, 0))).toBe(true); expect(near(m, eye(1 + d * 0.9, -0.4, 0))).toBe(true); expect(near(m, eye(1 + d * 1.1, -0.4, 0))).toBe(false);
    expect(near(m, eye(0, -0.4, 0))).toBe(false); expect(near(m, eye(0.7, 0.5, 0))).toBe(false); // 標本の中でも、箱のない所
    expect(near(m, [...eye(3, 3, 3), ...eye(0.5, -0.1, 0.3)])).toBe(true); // 片目だけでも
    m.userData.short = boxes(new Float32Array(0)); expect(near(m, eye(3, 3, 3))).toBe(false); expect(near(m, eye(0.7, -0.4, 0))).toBe(false); // 描く箱がない一覧
  });
});
