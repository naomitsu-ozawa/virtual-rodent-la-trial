// The property run of the rest alpha: the production bake (restAlphaBytes of vr-segcut-field.js) against the march mirror (rest-alpha-mirror.js).
// The march reads the bytes the shader would see: a GPU mirror (an RGBA array the uploads are written into), never the shared CPU array, which is never written (the run checks that it is byte-identical at the end).
// For each ray the decisions of the march on today's bytes (the original alpha) and on the bytes in a state of the bake are compared: the first kept sample (kind, slot, distance), its refinement, the cap, the slice at each
// crossing, the exit and the ordinary section's tint slot. The iteration counts are compared too (the ratio, and the rays that need more iterations than today).
import { restAlphaBytes, restPlaneShift, REST_RESERVE, REST_HOLD_SLACK } from '../../docs/vr-segcut-field.js';
import { makeScene, todayField, randomPlane, mkRnd, TARGETSETS, march, sliceSig, ordinaryTint, makeRays, bakeAlphaOnly, unit } from './rest-alpha-mirror.js';

// the study's sixteen scenarios: scene, target set, number of targets
export const SCENARIOS = [
  ['A', 'slots', 1], ['A', 'slots', 2], ['A', 'slots', 3], ['A', 'slots', 4], ['A', 'pc', 2], ['A', 'pc', 4], ['A', 'kids', 2], ['A', 'kids', 4],
  ['B', 'slots', 1], ['B', 'slots', 2], ['B', 'slots', 3], ['B', 'slots', 4], ['C', 'cslots', 2], ['C', 'cslots', 4], ['C', 'cpc', 2], ['C', 'cpc', 4],
].map(([scene, tset, nT]) => ({ scene, tset, nT, name: scene + ' ' + tset + ' ' + nT }));

export const LIMIT = REST_RESERVE - REST_HOLD_SLACK;

// the combined texture's RGBA bytes of a scene (class bytes in RGB, the original alpha), the alpha of such an array, and the apply step of the state machine on a GPU mirror: the slab's RGBA is taken from the shared array into a scratch
// buffer, the baked alpha is set in the scratch buffer, and the scratch buffer is what goes up (the shared array is only read)
export const rgbaOf = sc => { const r = new Uint8Array(sc.n * 4); for (let i = 0; i < sc.n; i++) { r[4 * i] = sc.cls[0][i]; r[4 * i + 1] = sc.cls[1][i]; r[4 * i + 2] = sc.cls[2][i]; r[4 * i + 3] = sc.alpha[i]; } return r; };
export const alphaFromGpu = (g, n) => { const a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = g[4 * i + 3]; return a; };
export function uploadSlab(gpu, cpu, alphaB, dims, z0, z1) {
  const plane = dims[0] * dims[1], cnt = (z1 - z0) * plane, scratch = new Uint8Array(cnt * 4);
  scratch.set(cpu.subarray(z0 * plane * 4, z1 * plane * 4));
  for (let i = 0, j = z0 * plane; i < cnt; i++, j++) scratch[i * 4 + 3] = alphaB[j];
  gpu.set(scratch, z0 * plane * 4);
}

// the production inputs of a scene
export function prodInput(sc, T, planes, over = {}) {
  const n = sc.n, dist = { data: new Uint8Array(n * 4), C: 4 };
  for (let s = 0; s < 4; s++) for (let i = 0; i < n; i++) dist.data[i * 4 + s] = sc.dist[s][i];
  const targets = T.map((t, k) => ({ slot: t.kind === 'slot' ? t.slot : t.parent, child: t.kind === 'slot' ? 0 : t.child, n: planes[k].n, w: planes[k].w }));
  return { dims: sc.dims, dist, chan: [0, 1, 2, 3], cols: sc.cls, kids: sc.G, kidsFlag: sc.kidsFlag, shown: 15, targets, stepMax: 3, margin: REST_RESERVE, ...over };
}

// a plane moved and rotated by a random part of what the limit allows: the corner-wise change of the signed distance (restPlaneShift) is at most `frac` of the limit
export function movedPlane(rnd, pl, dims, frac) {
  const dir = unit([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), sgn = rnd() < 0.5 ? -1 : 1, rot = rnd() < 0.5 ? 0 : 0.15 + 0.5 * rnd(), mk = f => {
    const n = unit(pl.n.map((v, i) => v + dir[i] * rot * f));
    return { n, w: pl.w + sgn * 20 * f * (rot > 0 ? 0.5 : 1) };
  };
  let lo = 0, hi = 1;
  for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (restPlaneShift(pl, mk(m), dims) <= LIMIT * frac) lo = m; else hi = m; }
  return mk(lo);
}

const key = x => x.kind + '|' + x.idx + '|' + x.t;
const median = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };

// the states of the GPU mirror: the original (today), the full bake, a mix by z slices (single slabs uploaded through the scratch path), a mix by boxes (the order of the uploads is free). The march reads the mirror's alpha
export function mixStates(sc, alphaB, cpu, rnd) {
  const [W, H, D] = sc.dims, n = sc.n, base = { dims: sc.dims, cls: sc.cls, G: sc.G, kidsFlag: sc.kidsFlag };
  const zs = new Uint8Array(D); for (let z = 0; z < D; z++) zs[z] = rnd() < 0.5 ? 1 : 0;
  const g1 = cpu.slice(); for (let z = 0; z < D; z++) if (zs[z]) uploadSlab(g1, cpu, alphaB, sc.dims, z, z + 1);
  const g2 = cpu.slice();
  for (let b = 0; b < 12; b++) {
    const x0 = Math.floor(rnd() * W), y0 = Math.floor(rnd() * H), z0 = Math.floor(rnd() * D), x1 = Math.min(W, x0 + 1 + Math.floor(rnd() * W / 2)), y1 = Math.min(H, y0 + 1 + Math.floor(rnd() * H / 2)), z1 = Math.min(D, z0 + 1 + Math.floor(rnd() * D / 2));
    for (let z = z0; z < z1; z++) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = x + W * (y + H * z); g2[4 * i + 3] = alphaB[i]; }
  }
  return { zslab: { ...base, alpha: alphaFromGpu(g1, n) }, boxes: { ...base, alpha: alphaFromGpu(g2, n) } };
}

// one scenario: the bake of the production function, then every state against today's bytes. alphaOf(sc, T, planes) -> alpha bytes to test (default: the production bake); margin as the bake's
export function runScenario(sp, { dims, rays: nR, seed = 7, bake = null, moves = true, states = true, fieldOff = false }) {
  const rnd = mkRnd(+seed * 1000 + sp.nT * 17 + sp.scene.charCodeAt(0) + sp.tset.length);
  const sc = makeScene(sp.scene, dims), T = TARGETSETS[sp.tset].slice(0, sp.nT), planes = T.map(() => randomPlane(rnd, dims)), fld = todayField(sc, T);
  const t0 = performance.now();
  const r = bake ? bake(sc, T, planes) : restAlphaBytes(prodInput(sc, T, planes));
  const bakeMs = performance.now() - t0, alphaB = r.alpha;
  // the apply of the state machine on a GPU mirror, in slabs over the changed z range the bake reports (no z range: all): the march reads the mirror's alpha; the shared array is only read
  const cpu = rgbaOf(sc), cpu0 = cpu.slice(), gpuFull = cpu.slice(), zLo = r.zLo === undefined ? 0 : r.zLo, zHi = r.zHi === undefined ? dims[2] : r.zHi;
  for (let z = zLo; z < zHi; z += 7) uploadSlab(gpuFull, cpu, alphaB, dims, z, Math.min(zHi, z + 7));
  const alphaG = alphaFromGpu(gpuFull, sc.n);
  let lowered = 0, gpuVsBake = 0, rgbChanged = 0; for (let i = 0; i < sc.n; i++) { if (alphaG[i] < sc.alpha[i]) lowered++; if (alphaG[i] !== alphaB[i]) gpuVsBake++; }
  for (let i = 0; i < gpuFull.length; i++) if ((i & 3) !== 3 && gpuFull[i] !== cpu0[i]) rgbChanged++;
  const base = { dims, cls: sc.cls, G: sc.G, kidsFlag: sc.kidsFlag }, dO = { ...base, alpha: sc.alpha }, dB = { ...base, alpha: alphaG };
  const mix = states ? mixStates(sc, alphaB, cpu, rnd) : {};
  const ordPl = randomPlane(rnd, dims);
  const rays = makeRays(sc, rnd, nR, planes.map(p => p.n), 0.85);
  // plane moves inside the reserve: per ray a moved set of planes (the same for every state of that ray)
  const moveSets = []; if (moves) for (let q = 0; q < 6; q++) moveSets.push(planes.map(p => movedPlane(rnd, p, dims, q < 2 ? 1 : 0.2 + 0.8 * rnd())));
  const cfg0 = { T, planes, field: fieldOff ? null : fld.f, fieldK: fieldOff ? -1 : fld.k, refine: 1 };
  const acc = {};
  const stat = nm => acc[nm] || (acc[nm] = { dec: 0, ref: 0, slice: 0, tint: 0, worse: 0, ratios: [], sumA: 0, sumB: 0 });
  const rec = (nm, a, b, cfgB, ray, ta, sa, dOk, dBk, cfgA) => {
    const st = stat(nm), bb = march(dBk, ray, cfgB, 'jump');
    if (key(a) !== key(bb)) st.dec++;
    else if (a.kind === 'hit' && a.refT !== bb.refT) st.ref++;
    if (sliceSig(dBk, ray, cfgB) !== sa) st.slice++;
    if (ordinaryTint(dBk, ray, ordPl) !== ta) st.tint++;
    st.sumA += a.iters; st.sumB += bb.iters; st.ratios.push(bb.iters / a.iters); if (bb.iters > a.iters) st.worse++;
  };
  for (let ri = 0; ri < rays.length; ri++) {
    const ray = rays[ri], a = march(dO, ray, cfg0, 'jump'), sa = sliceSig(dO, ray, cfg0), ta = ordinaryTint(dO, ray, ordPl);
    rec('full', a, null, cfg0, ray, ta, sa, dO, dB);
    for (const [nm, d] of Object.entries(mix)) rec(nm, a, null, cfg0, ray, ta, sa, dO, d);
    if (moves) {
      const ms = moveSets[ri % moveSets.length], cfgM = { T, planes: ms, field: cfg0.field, fieldK: cfg0.fieldK, refine: 1 }, am = march(dO, ray, cfgM, 'jump'), sam = sliceSig(dO, ray, cfgM), tam = ordinaryTint(dO, ray, ordPl);
      rec('move', am, null, cfgM, ray, tam, sam, dO, dB);
      if (states) rec('moveMix', am, null, cfgM, ray, tam, sam, dO, mix.zslab);
    }
  }
  const out = { name: sp.name, rays: nR, bakeMs: Math.round(bakeMs), raised: r.raised ?? 0, zLo: r.zLo, zHi: r.zHi, lowered, gpuVsBake, rgbChanged, cpuChanged: Buffer.compare(Buffer.from(cpu.buffer), Buffer.from(cpu0.buffer)) === 0 ? 0 : 1, n: sc.n, states: {} };
  for (const [nm, s] of Object.entries(acc)) out.states[nm] = { dec: s.dec, ref: s.ref, slice: s.slice, tint: s.tint, worse: s.worse, meanRatio: +(s.sumB / s.sumA).toFixed(4), medianRatio: +median(s.ratios).toFixed(4) };
  return out;
}

export const diffTotal = o => Object.values(o.states).reduce((t, s) => t + s.dec + s.ref + s.slice + s.tint, 0);
// the bakes that break a rule (they must show a difference): no reserve (margin 0), no kept child seeds, the exact distance without the maximum against the old alpha
const withMax = (sc, r) => { const a = r.alpha; for (let i = 0; i < a.length; i++) if (sc.alpha[i] > a[i]) a[i] = sc.alpha[i]; return r; };
export const BREAK = {
  noReserve: () => ({ bake: (sc, T, planes) => restAlphaBytes(prodInput(sc, T, planes, { margin: 0 })), moves: true, states: false }),
  noKidSeeds: () => ({ bake: (sc, T, planes) => withMax(sc, bakeAlphaOnly(sc, T, planes, { stepMax: 3, margin: REST_RESERVE, kidSeeds: false, shown: 15 })), moves: false, states: false, fieldOff: true }),
  noMax: () => ({ bake: (sc, T, planes) => bakeAlphaOnly(sc, T, planes, { stepMax: 3, margin: REST_RESERVE, kidSeeds: true, shown: 15 }), moves: false, states: false, fieldOff: true }),
};
