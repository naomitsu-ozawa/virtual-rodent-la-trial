// the flat pictures of the CT image on the dedicated sections (docs/vr-slice-map.js): where a picture lies on its plane, and when it may be used
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { shaderTemplate, preprocess } from '../helpers/glsl-preprocess.js';
import { sliceFrame, sliceSize, sliceRect, createSliceMap, SLICE_MAP_STILL, SLICE_MAP_MAX } from '../../docs/vr-slice-map.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], row = (r, p) => dot(r, p) + r[3];
let s = 7; const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
const HE = [0.15, 0.1, 0.12], VOX = [512, 340, 410];

describe('the picture of a section', () => {
  it('a point of the plane and its place in the picture go back and forth, and the picture lies on the plane', () => {
    for (let t = 0; t < 300; t++) {
      const n = [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1], w = (rnd() * 2 - 1) * 0.08 * Math.hypot(...n), f = sliceFrame(n, w, HE, VOX); if (!f) continue;
      const r = sliceRect(f, sliceSize([f]));
      for (let j = 0; j < 5; j++) {
        const u = rnd(), v = rnd(), p = [0, 1, 2].map(i => r.o[i] + r.a[i] * u + r.b[i] * v);
        expect(row(r.ru, p)).toBeCloseTo(u, 9); expect(row(r.rv, p)).toBeCloseTo(v, 9); expect(dot(n, p)).toBeCloseTo(w, 9);
      }
    }
  });
  it('holds every point where the plane cuts the box, with the margin free, at half a voxel a texel or finer', () => {
    let seen = 0;
    for (let t = 0; t < 300; t++) {
      const n = [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1], w = (rnd() * 2 - 1) * 0.05, f = sliceFrame(n, w, HE, VOX); if (!f) continue;
      const size = sliceSize([f]), r = sliceRect(f, size), nn = dot(n, n);
      expect(Math.hypot(...r.a) / size).toBeLessThanOrEqual(0.5 * Math.min(...HE.map((h, i) => 2 * h / VOX[i])) * 1.0001);
      expect(Math.hypot(...r.b) / size).toBeLessThanOrEqual(0.5 * Math.min(...HE.map((h, i) => 2 * h / VOX[i])) * 1.0001);
      for (let j = 0; j < 40; j++) {
        const q = HE.map(h => (rnd() * 2 - 1) * h), k = (w - dot(n, q)) / nn, p = q.map((v, i) => v + n[i] * k); // a point of the plane
        if (p.some((v, i) => Math.abs(v) > HE[i])) continue; seen++;
        for (const e of [row(r.ru, p), row(r.rv, p)]) { expect(e).toBeGreaterThanOrEqual(1.9 / size); expect(e).toBeLessThanOrEqual(1 - 1.9 / size); }
      }
    }
    expect(seen).toBeGreaterThan(1000);
  });
  it('a plane along a face, and one that misses the box', () => {
    const f = sliceFrame([0, 0, 1], 0.03, HE, VOX); expect(f.lu).toBeCloseTo(0.3, 9); expect(f.lv).toBeCloseTo(0.2, 9);
    expect(sliceFrame([0, 0, 1], 0.2, HE, VOX)).toBe(null); expect(sliceFrame([0, 0, 0], 0, HE, VOX)).toBe(null);
    expect(sliceFrame([0, 0, 2], 0.06, HE, VOX).lu).toBeCloseTo(0.3, 9); // (a normal of any length)
  });
  it('the side is a multiple of 256 and never above the largest', () => {
    const f = sliceFrame([0, 0, 1], 0, HE, VOX); expect(sliceSize([f]) % 256).toBe(0); expect(sliceSize([f])).toBeGreaterThanOrEqual(f.need);
    expect(sliceSize([{ need: 9000 }])).toBe(SLICE_MAP_MAX); expect(sliceSize([null])).toBe(256);
  });
});

describe('when the pictures may be used', () => {
  const A = {}, B = {}, still = (m, sig, refs, n = SLICE_MAP_STILL + 1) => { for (let i = 0; i < n; i++) expect(m.frame(sig, refs)).toBe(false); };
  const make = (m, n, size) => { m.plan(n, size); const got = []; for (let j; (j = m.next());) got.push(j); return got; };
  it('only after the sections stood still, and only once every strip is drawn', () => {
    const m = createSliceMap(), g = [1, 2, 3];
    for (let i = 0; i < SLICE_MAP_STILL; i++) { m.frame(g, [A]); expect(m.wants).toBe(false); }
    m.frame(g, [A]); expect(m.wants).toBe(true);
    m.plan(2, 1024); expect(m.wants).toBe(false); m.next(); expect(m.ready).toBe(false); expect(m.frame(g, [A])).toBe(false);
    while (m.next()); expect(m.ready).toBe(true); expect(m.frame(g, [A])).toBe(true);
  });
  it('the strips cover every row of every picture once, no more than the pixels of a frame each', () => {
    for (const [n, size] of [[1, 256], [2, 1280], [4, 2048], [3, 768]]) {
      const m = createSliceMap(); still(m, [n], []); const got = make(m, n, size), rows = Array.from({ length: n }, () => new Uint8Array(size));
      for (const j of got) { expect(j.h * size).toBeLessThanOrEqual(1 << 18); for (let y = j.y; y < j.y + j.h; y++) rows[j.k][y]++; }
      for (const r of rows) expect(r.every(v => v === 1)).toBe(true);
    }
  });
  it('a number or a texture that changes drops them at once; the rounding of a plane does not', () => {
    const m = createSliceMap(), g = [1, 2, 3]; still(m, g, [A]); make(m, 1, 256);
    expect(m.frame([1, 2 + 1e-8, 3], [A])).toBe(true); expect(m.frame([1, 2, 3.001], [A])).toBe(false); expect(m.ready).toBe(false);
    still(m, g, [A]); make(m, 1, 256); expect(m.frame(g, [B])).toBe(false); expect(m.ready).toBe(false);
    still(m, g, [B]); make(m, 1, 256); expect(m.frame(null)).toBe(false); expect(m.frame(g, [B])).toBe(false); expect(m.ready).toBe(false);
  });
  it('a change while they are drawn starts over', () => {
    const m = createSliceMap(); still(m, [1], []); m.plan(2, 2048); m.next(); m.frame([2], []); expect(m.next()).toBe(null); expect(m.ready).toBe(false); expect(m.wants).toBe(false);
  });
});

describe('vr-view.js: the programs of the pictures', () => {
  const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8'), tpl = shaderTemplate(src);
  const base = ['VRL_NOHIDE', 'VRL_SEGCUT', 'VRL_NO_GENERAL', 'VRL_OPAQUE'], sets = [['VRL_CHILDREN'], ['VRL_REGIONS'], ['VRL_CHILDREN', 'VRL_REGIONS'], ['VRL_CHILDREN', 'VRL_CLS4'], ['VRL_REGIONS', 'VRL_CLS4']];
  const text = (set, limit, ...more) => preprocess(tpl, new Set([...base, ...set, 'VRL_SEGCUT_LIMIT ' + limit, 'SECTION_PLANES ' + limit, ...more]));
  const mainOf = t => t.slice(t.lastIndexOf('void main(){'));
  it('one main each; the program with the pictures reads no CT data, and only that one has mapSlice', () => {
    for (const set of sets) for (const limit of [1, 2, 4]) for (const multi of limit > 1 ? [[], ['VRL_SEGCUT_MULTI']] : [[]]) {
      const plain = text(set, limit, ...multi), map = text(set, limit, ...multi, 'VRL_SLICE_MAP'), make = text(set, 4, 'VRL_SLICE_MAKE');
      for (const t of [plain, map, make]) expect(t.split('void main(){')).toHaveLength(2);
      expect(mainOf(map)).toContain('sc=mapSlice(lateT[i],previousT,o,dir,0.01*step);'); expect(mainOf(map)).not.toMatch(/sliceHU\(|LATE_COLOR\(|lateSlice\(|segSliceColor\(/);
      expect(plain).not.toMatch(/mapSlice|sliceMapU|sliceMakeO/); expect(make).not.toMatch(/mapSlice|sliceMapU/); expect(mainOf(make)).toContain('LATE_COLOR(len)'); expect(mainOf(make)).not.toContain('for(int run=0');
      // the program drawn while a section moves is the one with the pictures but for the slices: nothing else differs in its main
      const cut = t => mainOf(t).replace(/if\(lateN>0\)\{[\s\S]*?\nr\+=through\*\(acc-from\);acc=r;/, 'X'); expect(cut(map)).toBe(cut(plain)); expect(cut(plain)).toContain('X');
    }
  });
  it('every uniform the picture is made from is watched (sliceMapTick), or fixed by the condition of its use', () => {
    const at = src.indexOf('  const sliceMapTick='), tick = src.slice(at, src.indexOf('\n  };\n', at));
    const derived = { selU: 'clsChan', offU: 'clsChan', segPlane: 'sp[k]', segCutKids: 'g[i++]=kids', planeCount: 'g[i++]=n' }; // selU / offU: made from clsChan and segA.w (withSlotSelectors)
    const free = new Set(['stepSize', 'texDims', 'sliceMakeO', 'sliceMakeA', 'sliceMakeB', 'sliceMakeK', 'regionAnyHidden', 'childAnyHidden', 'segKidsAll']); // the step only sets how near the two sides are looked at; the size goes with the texture; the picture's own; hidden: hideFreeOf
    let seen = 0; const missing = new Set();
    for (const set of sets) {
      const t = text(set, 4, 'VRL_SLICE_MAKE'), names = [...t.matchAll(/\buniform\s+(?:(?:highp|mediump|lowp|VRL_MP)\s+)?\w+\s+(\w+)/g)].map(m => m[1]), fns = new Map();
      for (const m of t.matchAll(/(?:^|\n)(?:VRL_MP )?(?:void|bool|int|float|vec[234]|ivec[234]|mat[34])\s+(\w+)\([^;{]*\)\s*\{/g)) { let i = m.index + m[0].length, d = 1; const a = i; while (d && i < t.length) { d += t[i] === '{' ? 1 : t[i] === '}' ? -1 : 0; i++; } fns.set(m[1], (fns.get(m[1]) || '') + t.slice(a, i)); }
      const defs = [...t.matchAll(/#define (\w+)(\([^)]*\))? ([^\n]*)/g)]; let body = fns.get('main'), more = true; const got = new Set(['main']);
      while (more) { more = false; for (const [k, v] of [...fns, ...defs.map(m => [m[1], m[3]])]) if (!got.has(k) && new RegExp('\\b' + k + '\\b').test(body)) { got.add(k); body += ' ' + v; more = true; } }
      expect(got.has('lateShown') || got.has('lateSlice')).toBe(true);
      for (const n of names) { if (!new RegExp('\\b' + n + '\\b').test(body) || free.has(n)) continue; seen++; const want = derived[n] || 'u.' + n; if (!tick.includes(want)) missing.add(n); }
    }
    expect([...missing].sort()).toEqual(['segM']); expect(seen).toBeGreaterThan(50); // segM (the material): only the lit fill of a CT image at 0 % reads it (sliceSegOnly), where the pictures are not used
  });
  it('what the picture leaves to the eye (mapSlice) gives the answer of the test on the ray (lateShown)', () => {
    let on = 0, off = 0; const unit = () => { const v = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], l = Math.hypot(...v); return v.map(x => x / l); };
    for (let t = 0; t < 40000; t++) {
      const N = 1 + Math.floor(rnd() * 4), pl = Array.from({ length: N }, () => { const n = unit(); return { n, w: (rnd() - 0.5) * 0.1, g: 1 + Math.floor(rnd() * 2) }; }), k = Math.floor(rnd() * N), ci = Math.floor(rnd() * 2), dl = 1e-5;
      const q = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5].map(v => v * 0.1), o = q.map((v, i) => v - pl[k].n[i] * (dot(pl[k].n, q) - pl[k].w)); if (pl.some((p, i) => i !== k && Math.abs(dot(p.n, o) - p.w) < 1e-3)) continue; // (not on the line where two meet)
      const sides = dir => { let a0 = -1e30, b0 = 1e30, m = false; for (const p of pl) { if (p.g !== ci + 1) continue; const slope = dot(p.n, dir), side = dot(p.n, o) - p.w; let a = -1e30, b = 1e30; if (Math.abs(slope) > 1e-8) { if (slope > 0) a = -side / slope; else b = -side / slope; } else if (side < 0) a = 1e30; m = true; a0 = Math.max(a0, a); b0 = Math.min(b0, b); } return [m && (-dl < a0 || -dl > b0), m && (dl < a0 || dl > b0)]; };
      const dir = unit(), behind = rnd() < 0.5; if (Math.abs(dot(pl[k].n, dir)) < 0.02) continue;
      const [c1, c2] = sides(dir), ray = c1 !== c2 && !(!c1 && behind), [p1, p2] = sides(pl[k].n), pic = p1 !== p2 && !(behind && dot(pl[k].n, dir) < 0);
      expect(pic).toBe(ray); if (ray) on++; else off++;
    }
    expect(on).toBeGreaterThan(5000); expect(off).toBeGreaterThan(5000);
    // the test above is a copy in JS: the shader has this very line, and this choice of the section
    expect(tpl).toContain('if(ts-dl>tb&&dot(cutPlanes[k].xyz,dir)<0.0)return vec4(0.0);'); expect(tpl).toContain('float d=abs(dot(cutPlanes[i].xyz,p)-cutPlanes[i].w);if(d<bd){bd=d;k=i;}}\n if(ts-dl>tb');
  });

  // the real source of the closures (inside the VR session), run against mocks of what they read
  const from = src.indexOf('  let slMap=null,slTex=null'), at = src.indexOf('  const sliceMapTick=', from), code = src.slice(from, src.indexOf('\n  };\n', at) + 5);
  const rig = (over = {}) => {
    const V = (x = 0, y = 0, z = 0, w = 0) => ({ x, y, z, w, set(...a) { [this.x, this.y, this.z, this.w = 0] = a; } }), tex = () => ({ version: 1 }), draws = [], made = [], gone = [];
    const u = { sliceMapOn: { value: 0 }, sliceMapTex: { value: null }, sliceMapL: { value: 1 }, sliceMapU: { value: [0, 1, 2, 3].map(() => V()) }, sliceMapV: { value: [0, 1, 2, 3].map(() => V()) }, planeCount: { value: 2 }, sliceOpacity: { value: 0.6 }, sliceSegOnly: { value: 0 }, hideVMode: { value: 0 }, diag: { value: 0 },
      cutPlanes: { value: [V(0, 0, 1, 0.01), V(1, 0, 0, 0.02), V(0, 0, 1, 0), V(0, 0, 1, 0)] }, segC: { value: [0, 1, 2, 3].map(() => V(1, 0, 0, 1)) }, segA: { value: [0, 1, 2, 3].map(() => V(0, 0, 0, 1)) }, ctShadeRange: { value: [0, 1, 2, 3].map(() => V(0, 1)) }, clsChan: { value: V(0, 1, 2, -1) }, halfExt: { value: V(...HE) }, calib: { value: V(1, 1, 1) },
      sliceTint: { value: 0.45 }, sliceWindow: { value: V(0, 1) }, sliceAir: { value: -600 }, ctShade: { value: 1 }, ctShadeBright: { value: 1.8 }, ctShadeContrast: { value: 1.7 }, segCutGone: { value: new Array(8).fill(0) } };
    for (const k of ['clsTex', 'cls4Tex', 'childTex', 'childLut', 'regionTex', 'regionLut', 'sliceVol']) u[k] = { value: tex() };
    class RT { constructor(w, h, d) { Object.assign(this, { width: w, height: h, depth: d, texture: tex(), viewport: V(), scissor: V() }); made.push(this); } dispose() { gone.push(this); } }
    const THREE = { WebGL3DRenderTarget: RT, OrthographicCamera: class {}, Scene: class { add() {} }, Mesh: class { constructor(g, m) { this.material = m; } }, PlaneGeometry: class {}, RGBAFormat: 1, UnsignedByteType: 2, LinearFilter: 3 }, state = { target: 'xr', xr: { enabled: true }, autoClear: true };
    const gl = { MAX_3D_TEXTURE_SIZE: 1, FRAMEBUFFER: 2, FRAMEBUFFER_COMPLETE: 3, LINK_STATUS: 4, getParameter: () => 2048, checkFramebufferStatus: () => E.fb, getProgramParameter: () => true };
    const renderer = { xr: state.xr, get autoClear() { return state.autoClear; }, set autoClear(v) { state.autoClear = v; }, getRenderTarget: () => state.target, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, setRenderTarget(t) { state.target = t; }, getContext: () => gl, properties: { get: () => ({ currentProgram: { program: {} } }) },
      render() { if (E.fail) throw new Error('x'); expect(state.xr.enabled).toBe(false); const m = E.mat.uniforms; draws.push({ k: m.sliceMakeK.value, seg: [...m.segPlane.value], y: state.target.scissor.y, h: state.target.scissor.w }); } };
    const E = { THREE, renderer, unifs: u, createSliceMap, sliceFrame, sliceSize, sliceRect, SLICE_MAP_MAX, full: { v: u.sliceVol.value, dims: VOX }, msets: new Map([['C', {}]]), setKey: 'C', hideFreeOf: () => E.nh, nh: {}, variantKey: () => E.vk, vk: 'combined', scPar: false, scWarm: new Set(['C|combined|make']), running: true, bake: null, partBakeTex: () => E.bake, log: [], partLogEv: (...a) => E.log.push(a), scEnsure: () => ({ compiled: new Set(E.linked ? ['combined'] : []) }), linked: true,
      fb: 3, fail: false, mats: 0, mat: null, sliceMakeKey: (s, v) => s + '|' + v + '|make', compileVariantPrograms: () => new Promise(r => { E.link = r; }), console: { error: m => E.log.push(['error', m]), warn() {} },
      sliceMakeMaterial: () => (E.mats++, E.mat = { dispose() {}, uniforms: { segPlane: { value: new Int32Array(4) }, sliceMakeO: { value: V() }, sliceMakeA: { value: V() }, sliceMakeB: { value: V() }, sliceMakeK: { value: 0 } } }), ...over };
    const f = new Function('E', 'with(E){' + code + ';return {sliceMapTick,sliceMapRest,sliceMapFree}}')(E), sp = [1, 2, 0, 0];
    const frame = (limit = 2, shared = false, kids = 1) => { f.sliceMapTick(u, sp, limit, true, shared, kids); expect(state).toMatchObject({ target: 'xr', autoClear: true }); expect(state.xr.enabled).toBe(true); return u.sliceMapOn.value === 1; }, till = (k = 200, ...a) => { for (let i = 0; i < k; i++) if (frame(...a)) return i; return -1; };
    return { u, E, f, sp, frame, till, draws, made, gone, state };
  };
  it('drawn a strip a frame once the sections stand still, then used; every row of each, the state put back', () => {
    expect(from).toBeGreaterThan(0); const r = rig(), n = r.till(); expect(n).toBeGreaterThan(SLICE_MAP_STILL); const size = r.made[0].width; expect(r.draws).toHaveLength(2 * Math.ceil(size / Math.floor((1 << 18) / size))); expect(r.made).toHaveLength(1); expect(r.u.sliceMapTex.value).toBe(r.made[0].texture);
    for (const k of [0, 1]) expect(r.draws.filter(d => d.k === k).reduce((a, d) => a + d.h, 0)).toBe(size); expect(r.frame()).toBe(true); expect(r.draws).toHaveLength(2 * Math.ceil(size / Math.floor((1 << 18) / size)));
    r.u.cutPlanes.value[0].w += 0.001; expect(r.frame()).toBe(false); expect(r.till()).toBeGreaterThan(0); expect(r.made).toHaveLength(1); // the texture is kept
  });
  it('a section taken away: the slots left over cut nothing, whatever plane they still hold', () => {
    const r = rig(); r.till(); r.draws.length = 0; Object.assign(r.u.cutPlanes.value[0], { ...r.u.cutPlanes.value[1], set: r.u.cutPlanes.value[0].set }); r.sp[0] = 2; r.sp[1] = 0; r.u.planeCount.value = 1; expect(r.till(200, 1)).toBeGreaterThan(0);
    for (const d of r.draws) expect(d.seg).toEqual([2, 16, 16, 16]);
  });
  it('everything the picture shows makes it again', () => {
    const c = [u => { u.segC.value[1].y = 0.5; }, u => { u.segA.value[2].w = 0; }, u => { u.ctShadeRange.value[0].x = 9; }, u => { u.sliceTint.value = 0.1; }, u => { u.sliceWindow.value.y = 3; }, u => { u.ctShadeBright.value = 2; }, u => { u.childLut.value.version++; }, u => { u.clsTex.value = { version: 1 }; }, u => { u.segCutGone.value[0] = 2; }, u => { u.halfExt.value.x = 0.2; }];
    for (const f of c) { const r = rig(); expect(r.till()).toBeGreaterThan(0); f(r.u); expect(r.frame(), String(f)).toBe(false); expect(r.till()).toBeGreaterThan(0); }
    const r = rig(); r.till(); r.E.bake = { b: {} }; expect(r.frame()).toBe(false); const q = rig(); q.till(); expect(q.frame(2, false, 3)).toBe(false); // a part taken out; other child segments
    const s = rig(); s.till(); s.u.sliceOpacity.value = 0.3; expect(s.frame()).toBe(true); // the opacity is not in the picture
  });
  it('not used with an ordinary section or one of a child segment, hidden tissue, the shared interval, five sections, another grid, two back to back, no opacity', () => {
    const c = [r => { r.sp[0] = 0; }, r => { r.sp[1] = 17; }, r => { r.sp[1] = 16; }, r => { r.E.nh = null; }, r => { r.u.hideVMode.value = 1; }, r => { r.u.sliceSegOnly.value = 1; }, r => { r.u.sliceOpacity.value = 0; }, r => { r.u.diag.value = 5; }, r => { r.E.vk = 'full'; }, r => { r.u.sliceVol.value = {}; }, r => { r.E.linked = false; }, r => { r.u.planeCount.value = 5; }, r => { Object.assign(r.u.cutPlanes.value[1], { x: 0, y: 0, z: -1, w: -0.01 }); }];
    for (const f of c) { const r = rig(); f(r); expect(r.till(60), String(f)).toBe(-1); expect(r.draws).toHaveLength(0); }
    expect(rig().till(60, 2, true)).toBe(-1); expect(rig().till(60, 0)).toBe(-1);
  });
  it('the program that draws them is linked before a frame needs it: by the page, or off the main thread; else they are not used', async () => {
    const r = rig({ scWarm: new Set() }); expect(r.till(60)).toBe(-1); expect(r.E.mats).toBe(0);
    const p = rig({ scWarm: new Set(), scPar: true }); expect(p.till(60)).toBe(-1); expect(p.E.mats).toBe(1); expect(p.draws).toHaveLength(0); p.E.link(); await Promise.resolve(); await Promise.resolve(); expect(p.till()).toBeGreaterThan(0); expect(p.E.mats).toBe(1);
    expect(src).toContain('await compileVariantPrograms(renderer,[m],[m],[],alive)'); expect(src).toContain('new THREE.Mesh(new THREE.PlaneGeometry(2,2),slMat)'); // the colour space of a render target, and normals: both are in the key of three.js
  });
  it('the memory goes back about five seconds after the last use, and at the end; a failure leaves the old way', () => {
    const r = rig(); r.till(); for (let i = 0; i < 300; i++) r.f.sliceMapRest(); expect(r.gone).toHaveLength(0); expect(r.u.sliceMapOn.value).toBe(0); for (let i = 0; i < 100; i++) r.f.sliceMapRest(); expect(r.gone).toEqual(r.made); expect(r.u.sliceMapTex.value).toBe(null); expect(r.till()).toBeGreaterThan(0); expect(r.made).toHaveLength(2);
    r.f.sliceMapFree(); expect(r.gone).toHaveLength(2); expect(r.u.sliceMapOn.value).toBe(0); expect(r.till()).toBeGreaterThan(0);
    for (const k of [{ fail: true }, { fb: 0 }]) { const q = rig(k); expect(q.till(100)).toBe(-1); expect(q.gone).toEqual(q.made); expect(q.made).toHaveLength(1); expect(q.E.log.filter(l => l[0] === 'error')).toHaveLength(1); }
    expect(src).toContain("segCut.active=false;segCut.status='';sliceMapRest()}"); expect(src).toContain('}else sliceMapRest();'); expect(src).toContain('segCutDispose=()=>{sliceMapFree();');
  });
});
