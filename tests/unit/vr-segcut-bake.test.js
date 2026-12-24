// the cut side's field of a body whose detached parts are baked out (docs/vr-segcut-field.js segCutBakedInputs, segCutBakeCovers) against the exact distances to the tissue that is left.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { euclideanDistanceBytes } from '../../docs/distance-field.js';
import { segCutBakedInputs, segCutBakeCovers, segCutBuild } from '../../docs/vr-segcut-field.js';

const N = 36, n = N ** 3, dims = [N, N, N];
function scene(seed, kidsOn) {
  let s = seed; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  const cls = [0, 1, 2, 3].map(() => new Uint8Array(n)), kids = new Uint8Array(n);
  const ball = (f, R0) => { const q = [r() * N, r() * N, r() * N], R = R0 + r() * 7; for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i++) if ((x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2 < R * R) f(i); };
  for (let b = 0; b < 9; b++) ball(i => { cls[b % 4][i] = 200; }, 2);
  const boxLo = [4, 0, 5], size = [29, 34, 27], inBox = i => { const x = i % N, y = (i / N | 0) % N, z = i / (N * N) | 0; return x > boxLo[0] && x < boxLo[0] + size[0] - 1 && y < boxLo[1] + size[1] - 1 && z > boxLo[2] && z < boxLo[2] + size[2] - 1; };
  // child 1 and 2 are detached (inside the box), child 3 stays
  for (let k = 1; k <= 3; k++) ball(i => { if (k === 3 || inBox(i)) kids[i] = k; }, 3);
  const cut = cls.map(c => c.slice());
  for (let i = 0; i < n; i++) if (kids[i] === 1 || kids[i] === 2) for (const c of [0, 1, 3]) if (r() < 0.95) cut[c][i] = 0; // some voxels of a detached child stay: the parent's own now
  const bn = size[0] * size[1] * size[2], rgba = new Uint8Array(bn * 4), c4 = new Uint8Array(bn);
  for (let z = 0, i = 0; z < size[2]; z++) for (let y = 0; y < size[1]; y++) for (let x = 0; x < size[0]; x++, i++) { const g = x + boxLo[0] + N * (y + boxLo[1] + N * (z + boxLo[2])); for (let c = 0; c < 3; c++) rgba[i * 4 + c] = cut[c][g]; c4[i] = cut[3][g]; }
  const inputs = (cl, kd) => { const a = { kids: kidsOn ? kd.slice() : undefined }; cl.forEach((c, k) => { a['c' + k] = c.slice(); a['d' + k] = euclideanDistanceBytes(c.map(v => v >> 7), dims); }); return a; };
  return { cls, cut, kids, left: kids.map(v => v === 1 || v === 2 ? 0 : v), inputs, bake: { box: { lo: boxLo, size }, chs: [0, 1, 3], gone: [1, 2], rgba, c4 } };
}
const MSG = {
  one: { kids: true, p: ['c1'], chans: [0, 2, 3] },
  several: { kids: true, p: ['c1', 'c0'], chans: [0, 2, 3], groups: [[0, 2, 3], [1, 2, 3], [2, 3]], ps: [['c1', 'c0'], ['c1', 'c0'], ['c1', 'c0']] },
  noKids: { kids: false, p: [], chans: [0, 2, 3], groups: [[0, 2, 3], [1, 2, 3], [2, 3]] },
};
// the exact distance of every voxel to the nearest voxel of a set (three separable passes)
function distTo(set) {
  let d = Float64Array.from(set, v => v ? 0 : 1e9);
  for (const st of [1, N, N * N]) { const e = new Float64Array(n); for (let i = 0; i < n; i++) { const c = (i / st | 0) % N; let m = 1e9; for (let q = 0; q < N; q++) { const v = d[i + (q - c) * st] + (q - c) * (q - c); if (v < m) m = v; } e[i] = m; } d = e; }
  return d.map(Math.sqrt);
}
// the voxels a ray on the cut side of channel k can hit: the shown slots of its group and the kept children of every slot with a section
const hits = (m, k, cls, kids) => { const g = m.groups ? m.groups[k] : m.chans, o = new Uint8Array(n); for (let i = 0; i < n; i++) o[i] = g.some(c => cls[c][i] >= 128) || (m.kids && kids[i] && m.p.some(c => cls[+c[1]][i] >= 128)) ? 1 : 0; return o; };
for (const [name, m] of Object.entries(MSG)) test('the field of a baked body never jumps over tissue that is left, and is longer where the parts were (' + name + ')', () => {
  let longer = 0;
  const K = m.groups ? m.groups.length : 1, stride = K === 1 ? 1 : 4;
  const over = (f, cls, kids) => { let w = 0; for (let k = 0; k < K; k++) { const h = hits(m, k, cls, kids), d = distTo(h); for (let i = 0; i < n; i++) if (!h[i] && f[i * stride + k] < 255) w = Math.max(w, f[i * stride + k] - d[i]); } return w; };
  for (let seed = 1; seed <= 4; seed++) {
    const q = scene(seed * 7919, m.kids), arr = q.inputs(q.cls, q.kids), keep = {}, before = segCutBuild(q.inputs(q.cls, q.kids), m, dims, {}).out;
    const b = segCutBakedInputs(arr, keep, m, dims, q.bake), got = segCutBuild(b.arr, m, dims, b.keep).out;
    assert.equal(got.length, before.length);
    assert.ok(over(before, q.cls, q.kids) <= 1e-6, 'the whole body, seed ' + seed);
    assert.ok(over(got, q.cut, q.left) <= 1e-6, 'the baked body, seed ' + seed + ': ' + over(got, q.cut, q.left));
    for (let i = 0; i < got.length; i++) if (got[i] > before[i]) longer++;
    // the inputs of the whole body are as they were: its field is made again from them
    assert.deepEqual(segCutBuild(arr, m, dims, keep).out, before);
  }
  assert.ok(longer > 0);
});
test('a field made for a baked body is read only while everything it left out is gone', () => {
  const S = (...x) => new Set(x);
  assert.equal(segCutBakeCovers(null, null), true); assert.equal(segCutBakeCovers(null, S(1)), true);
  assert.equal(segCutBakeCovers(S(1), null), false); assert.equal(segCutBakeCovers(S(1), S(1, 2)), true); assert.equal(segCutBakeCovers(S(1, 2), S(1)), false);
});
test('where a whole organ was taken out the rays no longer stop: at its surface the field reaches the end of the baked box', () => {
  const organ = new Uint8Array(n), none = new Uint8Array(n), c = 18; for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i++) if ((x - c) ** 2 + (y - c) ** 2 + (z - c) ** 2 < 36) organ[i] = 200;
  const lo = [6, 6, 6], size = [25, 25, 25], bn = 25 ** 3, m = { kids: true, p: ['c1'], chans: [0] };
  const kids = organ.map(v => v ? 1 : 0), arr = () => ({ kids: kids.slice(), c1: none.slice(), d0: euclideanDistanceBytes(organ.map(v => v >> 7), dims) });
  const at = c + 6 + N * (c + N * c), old = segCutBuild(arr(), m, dims, {}).out, b = segCutBakedInputs(arr(), {}, m, dims, { box: { lo, size }, chs: [0], gone: [1], rgba: new Uint8Array(bn * 4), c4: null }), now = segCutBuild(b.arr, m, dims, b.keep).out;
  assert.ok(old[at] <= 1); assert.equal(now[at], 6); // x = 24 of the box 6 .. 30: six voxels to its face
});
