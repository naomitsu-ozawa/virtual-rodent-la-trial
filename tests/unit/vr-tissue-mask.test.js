import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { MASK_PX, createBlockList, blockMap, maskFits, maskPad, maskVertex } from '../../docs/vr-tissue-mask.js';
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
describe('アプリでの使い方', () => {
  it('省くのは専用断面の本体と、箱の大きさの部位だけ。本描画の後は必ず元に戻す', () => {
expect(src.match(/if\(limOn==2/g)).toHaveLength(2); expect(src).toContain('dot(texelFetch(limTex,ivec2(gl_FragCoord.xy)>>3,0),maskCh)<0.5)discard;');
    expect(src).toMatch(/#ifdef VRL_SEGCUT\n if\(limOn==2/); expect(src).toMatch(/#ifdef VRL_CLSBOX\n if\(limOn==2/);
    // a lower resolution leaves the pixels without tissue out too: every step of 自動 and of the menu keeps the eyes of the Quest 3 (1680 x 1760 each) on whole texels
    expect(src).toContain('if(!benchOn&&!diagAn.noRegion&&tissueMask.draw(lowTarget,w,h,cams,f))lim=false;'); expect(src).toContain('lowEyes();tissueMask.off();');
    for (const f of [1, 0.9, 0.8, 0.7, 0.6, 0.5]) expect(maskFits([{ x: Math.floor(0 * f), y: 0, z: Math.ceil(1680 * f), w: Math.ceil(1760 * f) }, { x: Math.floor(1680 * f), y: 0, z: Math.ceil(1680 * f), w: Math.ceil(1760 * f) }])).toBe(true);
    expect(src).toContain('finally{if(mark)bootMain=false;tissueMask.off()}'); expect(MASK_PX).toBe(8);
  });
  it('切り取られた側の区画を省くのは、その区画の組織がすべて切られるときだけ', () => { expect(maskVertex).toContain('((kids>>(g-1))&1)==0&&d<-r)keep&=~(1<<(g-1))'); expect(maskVertex).toContain('dot(abs(planes[i].xyz),h*1.5)'); expect(maskVertex).toContain('if(abs(d)<=4.0*r)inside=false;'); });
  it('通常の断面の CT 画像が出る場面では使わない', () => { expect(src).toContain('if(u.sliceOpacity.value>0)for(let i=0;i<u.planeCount.value;i++)if(!u.segPlane.value[i])return null;'); });
});
