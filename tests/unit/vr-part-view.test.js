// (first prototype): a region / child segment taken out of the body (docs/vr-part-view.js) and its wiring in docs/vr-view.js.
// vr-view.js is not runnable here: the wiring is checked on its source, the rules run for real.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PART_GLSL, PART_CALL_SITES, hideIndexPlane, partOwnRegionLut, partOwnChildLut, PART_OWN, PART_EXTRA, partUniforms, partTargetOf, partSame, regionSlotMask, patchRegionLut, patchChildLut, patchRegionLutMany, patchChildLutMany, anyHiddenIn, partBoundsOf, partProxyBox, partRayRange, partKeepVoxelOf, PART_TEXT, PART_BTN_X, PART_RESTORE_W, PART_OUT_M, PART_ANIM_MS } from '../../docs/vr-part-view.js';
import * as PV from '../../docs/vr-part-view.js';
import { regionLutAlpha, regionLutHiddenSlots } from '../../docs/region-visibility.js';
import { marchClassificationHitInfo } from '../../docs/vr-pick.js';
import { simpleMenuLayout } from '../../docs/event-mode.js';
import { ringState, regionRingItems, partRingItems, applyRingItem } from '../../docs/region-ring.js';

const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const menuSrc = readFileSync(new URL('../../docs/event-mode.js', import.meta.url), 'utf8');

describe('the shader block', () => {
  it('is compiled only with VRL_PART and takes over exactly the two "is this a hidden shape" functions', () => {
    expect(PART_GLSL).toContain('#ifdef VRL_PART');
    expect(PART_GLSL).toContain('#define regionHiddenAt(tc,s) regionHiddenAtP(tc,s)');
    expect(PART_GLSL).toContain('#define childHiddenAt(tc,s) childHiddenAtP(tc,s)');
    // nothing outside the guard: every line of the block sits inside #ifdef VRL_PART ... #endif
    const body = PART_GLSL.split('\n').filter(l => l.trim() && !l.startsWith('//'));
    expect(body[0]).toBe('#ifdef VRL_PART');
    expect(body[body.length - 1]).toBe('#endif');
    let depth = 0;
    for (const l of body) { if (/^#if/.test(l)) depth++; else if (/^#endif/.test(l)) depth--; expect(depth).toBeGreaterThanOrEqual(0); }
    expect(depth).toBe(0);
    // an earlier change: the part's and the body's cut is the part's FIELD read LINEAR at 0.5 (partFieldIn), not the hide index read nearest; the air skin is in the field's bytes,
    // so the 8-voxel cell loops of the part (regionPartCellAt / childPartCellAt) are gone
    expect(PART_GLSL).toContain('uniform sampler3D partField;');
    expect(PART_GLSL).toContain('bool partFieldIn(vec3 tc,int s){return partFieldAt(tc,partFieldA[s],partFieldB[s])>=0.5;}'); // slot s's channels of the field (vr-part-view.js partFieldSet)
    expect(PART_GLSL).toContain('vec4 m=texture(partField,u)*a+b;return min(min(m.x,m.y),min(m.z,m.w));}'); // one read, the channels by products and a min (no branch): the joint field and the seams of a part that touches others
    expect(PART_GLSL.match(/texture\(/g)).toHaveLength(2); // the field once, the result index once (no second field: an earlier change, the seams replaced the child parts' exclusion texture)
    expect(PART_GLSL).not.toContain('partFieldMask');
    expect(PART_GLSL).not.toContain('partExcl');
    // a part keeps only where its field is (and nothing hidden there); every function reads the index, the table and the field once (one inlined copy each at every hidden test)
    expect(PART_GLSL).toContain(' bool f=partKind!=2&&partFieldIn(tc,s);\n if(partKind==1&&!f)return true;'); // a result's part: outside its share of the field (a child part's tissue is the child's: the seams, partFieldSet)
    expect(PART_GLSL).toContain(' bool f=partKind!=1&&partFieldIn(tc,s);\n if(partKind==2&&!f)return true;');
    expect(PART_GLSL.match(/ if\(partKind!=0\)return h;/g)).toHaveLength(2);
    expect(PART_GLSL.match(/partFieldIn\(tc,s\)/g)).toHaveLength(2);
    expect(PART_GLSL).toContain(' return f||h; // the cut reaching into a neighbour\'s voxel');
    // the body (partKind 0): a cut-out target is decided by the field (its table bit), by the hide index G as the body's hiding is
    expect(PART_GLSL).toContain('regionTex,clamp(tc,vec3(0.0),vec3(0.999999))).g*255.0');
    expect(PART_GLSL).toContain(' if(((a>>16)&1)==1)return f;');
    expect(PART_GLSL).toContain(' if(((a>>8)&1)==1)return f;');
    expect(PART_GLSL).not.toContain('childIdAt(tc)');
    expect(PART_GLSL).not.toContain(').r*255.0');
    expect(PART_GLSL).not.toContain('PartCellAt');
    expect(PART_GLSL).not.toContain('texelFetch(regionTex');
    expect(PART_GLSL).not.toContain('texelFetch(childTex');
    expect(PART_GLSL).not.toContain('`');
    expect(PART_GLSL).not.toContain('${');
  });
  it('the replaced functions are defined BEFORE the block and the block sits before the marching loops (so the loops see the re-pointed ones)', () => {
    const at = s => src.indexOf(s);
    const block = at('${PART_GLSL}');
    expect(block).toBeGreaterThan(0);
    expect(at('bool regionHiddenAt(vec3 tc,int s){')).toBeLessThan(block);
    expect(at('bool childHiddenAt(vec3 tc,int s){')).toBeLessThan(block);
    expect(at('#define VRL_HIDE')).toBeLessThan(block);
    // the an earlier change hide helpers come AFTER the block: hideAt / hideGrad (prevHid, hitHid, the far cut face) read the re-pointed functions, in the part's box and in the body
    expect(at('bool hideAnyOn(){')).toBeGreaterThan(block);
    expect(at('bool hideAt(vec3 tc,int s){')).toBeGreaterThan(block);
    expect(at('vec3 hideGrad(vec3 tc,int s){')).toBeGreaterThan(block);
    expect(block).toBeLessThan(at('void main(){\n gl_FragDepth=gl_FragCoord.z;'));
    // one splice only
    expect(src.split('${PART_GLSL}').length).toBe(2);
  });
  it('every call site the block takes over is still in the shader (a merge that renames one would make the part draw the whole body)', () => {
    for (const s of PART_CALL_SITES) expect(src.includes(s), s).toBe(true);
    // and the marching loops ask only through them: after the block, before main, the two functions are used only by hideAt (regionVis / childVis, defined before the block, read the body's own table by design: the part has no sections)
    const after = src.slice(src.indexOf('${PART_GLSL}'), src.indexOf('void main(){\n gl_FragDepth=gl_FragCoord.z;'));
    expect([...after.matchAll(/childHiddenAt\(/g)].length).toBe(1);
    expect([...after.matchAll(/regionHiddenAt\(/g)].length).toBe(1);
    const loops = src.slice(src.indexOf('void main(){\n gl_FragDepth=gl_FragCoord.z;'));
    const uses = [...loops.matchAll(/(regionHiddenAt|childHiddenAt)\(/g)].map(m => m[1]);
    expect(uses.filter(u => u === 'childHiddenAt').length).toBe(3 + 2 + 2 + 1); // the tight loop, the events loop, the general loop; the first two also in the VRL_HIT_LATE form (never compiled for a part)
    expect(uses.filter(u => u === 'regionHiddenAt').length).toBe(3 + 2 + 2 + 1);
  });
  it('the body\'s program text does not change: only the part\'s materials carry VRL_PART (one define in vr-view.js)', () => {
    expect((src.match(/VRL_PART:''/g) || []).length).toBe(1);
    expect(src).not.toMatch(/VRL_PART[^:']/.source.length ? /#define VRL_PART/ : /x/);
  });
});

describe('the hide index plane (an earlier change: the part goes by G)', () => {
  it('takes every second byte (G) of the RG8 index', () => {
    const rg = new Uint8Array([1, 9, 2, 0, 3, 7, 0, 5]);
    expect([...hideIndexPlane(rg)]).toEqual([9, 0, 7, 5]);
    expect(hideIndexPlane(null)).toBe(null);
  });
  it('the cut-out reads the plane of the kept RG array (P.region.rg / P.child.rg: the index has no ids field any more)', () => {
    expect(src).toContain('ids=hideIndexPlane(src?.rg)');
  });
});

describe('the colour of a part (the grown colour index R may hold a neighbour at its surface)', () => {
  const lutR = () => { const a = new Float32Array(256 * 4); for (let k = 1; k < 256; k++) a.set([k / 255, 0.1, 0.2, k % 2 ? 1 : 4], k * 4); return a; };
  it('region: every entry >= 1 answers with the part\'s entry (colour and slot bits), entry 0 and the source are left alone', () => {
    const out = lutR(), copy = out.slice(), dst = new Float32Array(out.length);
    expect(partOwnRegionLut(out, 2, dst)).toBe(true); // result index 2 = entry 3
    expect([...dst.subarray(0, 4)]).toEqual([...out.subarray(0, 4)]);
    for (const k of [1, 2, 3, 4, 200, 255]) expect([...dst.subarray(k * 4, k * 4 + 4)]).toEqual([...out.subarray(12, 16)]);
    expect([...out]).toEqual([...copy]);
    expect(partOwnRegionLut(out, 300, dst)).toBe(false);
  });
  it('child: all three rows (colour + bits, range / flat / hidden mask, material + opacity) of every entry >= 1 are the part\'s', () => {
    const R = 1024, out = new Float32Array(3 * R); for (let r = 0; r < 3; r++) for (let k = 1; k < 256; k++) out.set([r + 1, k, k * 2, r * 10 + k], r * R + k * 4);
    const dst = new Float32Array(out.length);
    expect(partOwnChildLut(out, 4, dst)).toBe(true); // child index 4 = entry 5
    for (let r = 0; r < 3; r++) for (const k of [1, 5, 6, 255]) expect([...dst.subarray(r * R + k * 4, r * R + k * 4 + 4)]).toEqual([...out.subarray(r * R + 20, r * R + 24)]);
    expect([...dst.subarray(0, 4)]).toEqual([0, 0, 0, 0]);
    expect(partOwnChildLut(out, 300, dst)).toBe(false);
  });
  it('the cut-out gives each part its own table, refreshes it after every patch of the body\'s tables and frees it', () => {
    expect(src).toContain('ownL.regionLut.value=lutOwnR');
    expect(src).toContain('ownL.childLut.value=lutOwnC');
    expect(src).toContain('partOwnRegionLut(out,q.target.index,q.lutOwnR.image.data)');
    expect(src).toContain('partOwnChildLut(partRes.lutC.image.data,q.target.index,q.lutOwnC.image.data)');
    expect(src).toContain('q.lutOwnR?.dispose();q.lutOwnC?.dispose()');
  });
});

describe('the part\'s uniforms', () => {
  const block = (() => { const i = src.indexOf('const volumeUniforms=(vd,full,settings)=>({'); const j = src.indexOf('// ---- GPU preparation before the session', i); return src.slice(i, j); })();
  const keys = [...block.matchAll(/(?:^|[,{ \n])([A-Za-z0-9]+):\{value:/g)].map(m => m[1]);
  it('the part owns only keys volumeUniforms makes, and its own extras are NOT in volumeUniforms (the body\'s uniform set, and the partner\'s classification, are untouched)', () => {
    for (const k of PART_OWN) expect(keys, k).toContain(k);
    for (const k of PART_EXTRA) expect(keys, k).not.toContain(k);
  });
  it('partUniforms: every key but the owned ones is the body\'s own object (by reference)', () => {
    const primary = Object.fromEntries(keys.map(k => [k, { value: 'p' + k }]));
    const own = Object.fromEntries([...PART_OWN, ...PART_EXTRA].map(k => [k, { value: 'o' + k }]));
    const u = partUniforms(primary, own);
    for (const k of keys) expect(u[k]).toBe(PART_OWN.includes(k) ? own[k] : primary[k]);
    for (const k of PART_EXTRA) expect(u[k]).toBe(own[k]);
    expect(Object.keys(u).length).toBe(keys.length + PART_EXTRA.length);
  });
});

describe('which part a pull-out takes', () => {
  const regions = [{ rid: 'r1', segMask: 1 }, { rid: 'r2', segMask: 2 }, { rid: 'r3' }], kids = [{ key: 'k1' }, { key: 'k2' }];
  it('a result: its 1-based id is the index texture\'s value', () => {
    expect(partTargetOf({ id: 2, childKey: '' }, regions, kids)).toEqual({ kind: 'region', index: 1, id: 2, rid: 'r2' });
  });
  it('a child segment (also where a result covers it: the child is the smaller, more specific thing)', () => {
    expect(partTargetOf({ id: 2, childKey: 'k2' }, regions, kids)).toEqual({ kind: 'child', index: 1, id: 2, key: 'k2' });
    expect(partTargetOf({ id: 0, childKey: 'k1' }, regions, kids)).toEqual({ kind: 'child', index: 0, id: 1, key: 'k1' });
  });
  it('nothing: no hit, no region / child under the laser, an unknown child, an id past the list', () => {
    expect(partTargetOf(null, regions, kids)).toBeNull();
    expect(partTargetOf({ id: 0, childKey: '' }, regions, kids)).toBeNull();
    expect(partTargetOf({ id: 9, childKey: '' }, regions, kids)).toBeNull();
    expect(partTargetOf({ id: 0, childKey: 'nope' }, regions, kids)).toBeNull();
  });
  it('the same target is recognised (by kind, id and its own name)', () => {
    const a = partTargetOf({ id: 1 }, regions, kids), b = partTargetOf({ id: 1 }, regions, kids), c = partTargetOf({ id: 2 }, regions, kids);
    expect(partSame(a, b)).toBe(true); expect(partSame(a, c)).toBe(false); expect(partSame(a, null)).toBe(false);
  });
  it('a result\'s slot bits: the prepared mask, else from its segment keys in the runtime slot order (the rule of refreshRegionLut)', () => {
    expect(regionSlotMask({ segMask: 5 }, ['a', 'b', 'c'])).toBe(5);
    expect(regionSlotMask({ segmentKeys: ['c', 'a', 'zz'] }, ['a', 'b', 'c'])).toBe(5);
    expect(regionSlotMask({}, ['a'])).toBe(0);
  });
});

describe('the look-up tables: the body loses the target, the part keeps it as it looks', () => {
  it('result table: the body\'s texel gets the hide bits of the part\'s slots and no colour bits; the part\'s copy has the colour bits and no hide bits; every other texel is as it was in both', () => {
    const a = new Float32Array(256 * 4), out = new Float32Array(256 * 4);
    for (let i = 1; i < 6; i++) { a[4 * i] = i / 10; a[4 * i + 3] = regionLutAlpha(1 << (i % 4), { shown: true }); }
    const before = a.slice();
    expect(patchRegionLut(a, out, 2, 0b0101, true)).toBe(true); // list index 2 = texel 3
    expect(a[4 * 3 + 3]).toBe(0b0101 << 8);
    expect(regionLutHiddenSlots(a[4 * 3 + 3])).toBe(0b0101);
    expect(out[4 * 3 + 3]).toBe(0b0101);
    expect(regionLutHiddenSlots(out[4 * 3 + 3])).toBe(0);
    for (let i = 0; i < 256; i++) if (i !== 3) for (let k = 0; k < 4; k++) { expect(a[4 * i + k]).toBe(before[4 * i + k]); expect(out[4 * i + k]).toBe(before[4 * i + k]); }
    expect(a[4 * 3]).toBe(before[4 * 3]); expect(out[4 * 3]).toBe(before[4 * 3]); // the colour itself stays
  });
  it('result table: a result whose colour is OFF comes out in the tissue\'s own colour (no colour bits) in the part too, and the body still hides it', () => {
    const a = new Float32Array(256 * 4), out = new Float32Array(256 * 4);
    patchRegionLut(a, out, 0, 3, false);
    expect(out[3 + 4 * 1 - 4 + 4]).toBe(0); // texel 1, alpha
    expect(a[4 + 3]).toBe(3 << 8);
  });
  it('result table: an index past the table is refused (nothing is written to the body\'s table)', () => {
    const a = new Float32Array(256 * 4), out = new Float32Array(256 * 4);
    expect(patchRegionLut(a, out, 255, 1, true)).toBe(false);
    expect(a.every(v => v === 0)).toBe(true);
  });
  it('child table: the body\'s row 1 hides the child on its parent slot and its colour bits go; the part\'s copy shows it with its colour (or none when its colour is off)', () => {
    const R = 1024, a = new Float32Array(256 * 12), out = new Float32Array(256 * 12);
    a[R + 4 * 2 + 2] = 7; a[2 * R + 4 * 2] = 0.3; a[4 * 2] = 0.9; // child 1 (texel 2): a flat mask, a material, a colour
    patchChildLut(a, out, 1, 0b10, true);
    expect(a[4 * 2 + 3]).toBe(0); expect(a[R + 4 * 2 + 3]).toBe(0b10);
    expect(out[4 * 2 + 3]).toBe(0b10); expect(out[R + 4 * 2 + 3]).toBe(0);
    expect(a[R + 4 * 2 + 2]).toBe(7); expect(out[R + 4 * 2 + 2]).toBe(7); expect(a[2 * R + 4 * 2]).toBeCloseTo(0.3, 6); expect(out[4 * 2]).toBeCloseTo(0.9, 6);
    patchChildLut(a, out, 1, 0b10, false);
    expect(out[4 * 2 + 3]).toBe(0);
  });
  it('anyHiddenIn: the uniform regionAnyHidden of a table', () => {
    const a = new Float32Array(256 * 4);
    expect(anyHiddenIn(a, 5)).toBe(0);
    a[4 * 3 + 3] = 2 << 8; expect(anyHiddenIn(a, 5)).toBe(1); expect(anyHiddenIn(a, 2)).toBe(0);
    a[4 * 3 + 3] = 5; expect(anyHiddenIn(a, 5)).toBe(0); // colour bits are not hide bits
  });
  it('the patch is applied after the tables are written, by one new line in each refresh (the existing hidden / hid expressions are not touched)', () => {
    const r = src.slice(src.indexOf(' const refreshRegionLut=()=>{'), src.indexOf(' const hlTracker='));
    expect(r).toContain('partPatchRegion(a)');
    expect(r.indexOf('partPatchRegion(a)')).toBeGreaterThan(r.indexOf('regionList.forEach('));
    expect(r.indexOf('partPatchRegion(a)')).toBeLessThan(r.indexOf('regionLut.needsUpdate=true'));
    expect(r).toContain('hidden:regionHiddenVr(e.rid)'); // the existing expression, unchanged
    const c = src.slice(src.indexOf(' const refreshChildLut=()=>{'), src.indexOf(' const msets=new Map()'));
    expect(c).toContain('partPatchChild(a)');
    expect(c.indexOf('partPatchChild(a)')).toBeGreaterThan(c.indexOf('childList.forEach('));
    expect(c.indexOf('partPatchChild(a)')).toBeLessThan(c.indexOf('lut.needsUpdate=true'));
    expect(c).toContain('hid=!en.shown'); // unchanged
  });
});

describe('the part\'s own box', () => {
  // a 4 x 3 x 2 grid, x fastest: the target (id 7) at voxels (1,1,0) and (2,2,1)
  const dims = [4, 3, 2], ids = new Uint8Array(24);
  const at = (x, y, z) => x + 4 * (y + 3 * z);
  ids[at(1, 1, 0)] = 7; ids[at(2, 2, 1)] = 7; ids[at(0, 0, 0)] = 3;
  it('covers exactly the voxels of the id (pad 0), in object space: x right, y UP (the texture\'s y runs down), z', () => {
    const b = partBoundsOf(ids, dims, 7, [2, 1.5, 1], 0);
    expect(b.count).toBe(2);
    // x: voxels 1..2 of 4 -> [-0.5, 1.0] * 2 ... in object units: (1/4-0.5)*4 = -1 .. (3/4-0.5)*4 = 1
    expect(b.c[0]).toBeCloseTo(0, 12); expect(b.h[0]).toBeCloseTo(1, 12);
    // y: voxel rows 1..2 of 3 -> tc [1/3, 1] -> y = (0.5 - tc) * 3 -> [-1.5, 0.5]
    expect(b.c[1]).toBeCloseTo(-0.5, 12); expect(b.h[1]).toBeCloseTo(1, 12);
    // z: slices 0..1 of 2 -> the whole depth
    expect(b.c[2]).toBeCloseTo(0, 12); expect(b.h[2]).toBeCloseTo(1, 12);
  });
  it('the pad grows it (clamped to the data box), the box of a single voxel is that voxel plus the pad', () => {
    const one = new Uint8Array(8 * 8 * 8); one[3 + 8 * (4 + 8 * 5)] = 9;
    const b0 = partBoundsOf(one, [8, 8, 8], 9, [4, 4, 4], 0), b2 = partBoundsOf(one, [8, 8, 8], 9, [4, 4, 4], 2);
    expect(b0.h).toEqual([0.5, 0.5, 0.5]);
    expect(b2.h[0]).toBeCloseTo(0.5 + 2, 12);
    const edge = new Uint8Array(8 * 8 * 8); edge[0] = 9;
    const be = partBoundsOf(edge, [8, 8, 8], 9, [4, 4, 4], 2);
    expect(be.c[0] - be.h[0]).toBeCloseTo(-4, 12); // clamped at the box's face
  });
  it('an id nothing has: null (the target is gone); no data: null', () => {
    expect(partBoundsOf(ids, dims, 99, [1, 1, 1])).toBeNull();
    expect(partBoundsOf(null, dims, 7, [1, 1, 1])).toBeNull();
  });
  it('the box of the whole grid is full', () => {
    expect(partBoundsOf(new Uint8Array(8).fill(4), [2, 2, 2], 4, [1, 2, 3], 0).full).toBe(true);
  });
});

describe('the laser\'s rule on the part (the shader\'s keep-only rule on the CPU)', () => {
  const w = 8, h = 4, d = 4, n = w * h * d, ids = new Uint8Array(n), data = new Uint8Array(n * 4);
  const at = (x, y, z) => x + w * (y + h * z);
  // channel 0 (slot 0) tissue everywhere; id 1 = x in 2..3, id 2 = x in 5..6
  for (let k = 0; k < n; k++) data[k * 4] = 200;
  for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) { ids[at(2, y, z)] = ids[at(3, y, z)] = 1; ids[at(5, y, z)] = ids[at(6, y, z)] = 2; }
  const chan = [0, -1, -1, -1], cls = { data, C: 4, chan };
  const ray = (skip, ox = -5) => marchClassificationHitInfo({ x: ox, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, [4, 2, 2], [w, h, d], cls, [0], [], 0, 0, 0, Infinity, skip);
  it('a voxel that is not the target is skipped; the first target voxel on the ray is the hit', () => {
    const keep1 = partKeepVoxelOf({ ids, idims: [w, h, d], cdims: [w, h, d], id: 1, mask: 1, chan });
    expect(keep1(0, 0, 0, 0)).toBe(true); expect(keep1(2, 0, 0, 0)).toBe(false);
    expect(ray(keep1).x).toBe(2);
    const keep2 = partKeepVoxelOf({ ids, idims: [w, h, d], cdims: [w, h, d], id: 2, mask: 1, chan });
    expect(ray(keep2).x).toBe(5);
    expect(ray(keep2, 5.9)).toBeNull(); // past it
  });
  it('a voxel of the target on a slot the target does not belong to is not part of it (a result is the shape of ITS segments\' tissue only)', () => {
    const keep = partKeepVoxelOf({ ids, idims: [w, h, d], cdims: [w, h, d], id: 1, mask: 0b10, chan });
    expect(keep(2, 0, 0, 0)).toBe(true);
    expect(ray(keep)).toBeNull();
  });
  it('another grid size: the voxel is mapped by position', () => {
    const keep = partKeepVoxelOf({ ids, idims: [w, h, d], cdims: [16, 8, 8], id: 1, mask: 1, chan });
    expect(keep(4, 0, 0, 0)).toBe(false); expect(keep(7, 0, 0, 0)).toBe(false); expect(keep(8, 0, 0, 0)).toBe(true); expect(keep(3, 0, 0, 0)).toBe(true);
  });
  it('the body no longer picks the target once its table hides it: the hidden-shape rule of vr-pick reads the patched table', async () => {
    const { hiddenRegionVoxelOf } = await import('../../docs/region-visibility.js');
    const a = new Float32Array(256 * 4), out = new Float32Array(256 * 4);
    a[4 * 1 + 3] = regionLutAlpha(1, { shown: true }); a[4 * 2 + 3] = regionLutAlpha(1, { shown: true });
    expect(hiddenRegionVoxelOf(ids, [w, h, d], a, chan)).toBeNull(); // nothing hidden: nothing to skip
    patchRegionLut(a, out, 0, 1, true);
    const hid = hiddenRegionVoxelOf(ids, [w, h, d], a, chan);
    expect(hid(2, 0, 0, 0)).toBe(true); expect(hid(5, 0, 0, 0)).toBe(false);
    expect(ray(null, -2).x).toBe(2); expect(ray(hid, -2).x).toBe(4); // from inside the box: before the patch the laser meets the result, after it goes through it to the next tissue
  });
});

describe('the wiring in the menu and the session', () => {
  it('the texts exist in both languages with the same keys', () => {
    expect(Object.keys(PART_TEXT.ja).sort()).toEqual(Object.keys(PART_TEXT.en).sort());
    for (const k of Object.keys(PART_TEXT.ja)) { expect(PART_TEXT.ja[k].length).toBeGreaterThan(0); expect(PART_TEXT.en[k].length).toBeGreaterThan(0); }
  });
  it('the grip stays the body\'s grab: the part\'s grip is tried first and only for a laser that meets a part nearer than the body', () => {
    expect(src).toContain('if(partGripStart(c))return;');
    const gs = src.slice(src.indexOf(' const gripStart=c=>{'), src.indexOf(' const gripKind='));
    expect(gs.indexOf('partGripStart(c)')).toBeLessThan(gs.indexOf('if(!gripOnVolume(c))return false;'));
    expect(gs.indexOf('partGripStart(c)')).toBeGreaterThan(gs.indexOf('boardHits(c).hu'));
    const ge = src.slice(src.indexOf(' const gripEnd=c=>{'), src.indexOf(' for(const c of controllers){\n  for(const t of [\'selectstart\''));
    expect(ge).toContain('partGripEnd(c)');
  });
  it('everything goes back with the data: a data switch, the reset, the unbind, a pair, the child list change, the session end', () => {
    for (const needle of ['partRestoreAll(', 'partDispose(']) expect(src).toContain(needle);
    const sw = src.slice(src.indexOf(' swapData=async setId=>{'), src.indexOf('vrHold(true);const gen=swapGuard.next()'));
    expect(sw).toContain('partDispose(');
    const ub = src.slice(src.indexOf(' const unbindData=()=>{'), src.indexOf(' const dropWarmRefs='));
    expect(ub).toContain('partRestoreAll(');
    const rs = src.slice(src.indexOf(' const resetToStart=()=>{'), src.indexOf(' const pressReset='));
    expect(rs).toContain('partRestoreAll(');
    const cl = src.slice(src.indexOf(' const cleanup=()=>{'), src.indexOf(' const cleanup=()=>{') + 900);
    expect(cl).toContain('partDispose();renderer.setAnimationLoop(null)');
    const cs = src.slice(src.indexOf(' syncChildSegments=()=>{'), src.indexOf(' // binds the prepared data Pn'));
    expect(cs).toContain('partDispose(');
    const bp = src.slice(src.indexOf(' const bindPair=async('), src.indexOf(' const bindPair=async(') + 400);
    expect(bp).toContain('partRestoreAll(');
  });
  it('nothing is drawn, uploaded or compiled while no part is out: every frame hook returns at once on an empty list', () => {
    for (const fn of ['partPose', 'partFrame', 'partRender', 'partPatchRegion', 'partPatchChild', 'partRestoreAll']) {
      const i = src.indexOf('   ' + fn + '=');
      expect(i, fn).toBeGreaterThan(0);
      expect(src.slice(i, i + 160), fn).toMatch(/if\(!parts\.length\)return/);
    }
    expect(src).toContain(' let parts=[],partPlain=()=>!parts.length,partHideSrc=()=>null,partBodySet=()=>null,partPatchRegion='); // n731 perf ③: partHideSrc (the body's cut as a hide source) is null on an empty list too
    expect(src).toMatch(/partHideSrc=\(\)=>\{const r=partRes;if\(!\(parts\.length&&/);
    expect(src).not.toMatch(/\bpm\b[.?]/); // the one-part state is gone
  });

});

describe('すべて元に戻す: one button in the header, no list row gives up its room', () => {
  const text = { show: 'Show', hide: 'Hide', color: '色', shape: '表示', section: '断面', sliceOpacity: '不透明度', scale: '拡大率', trigger: 'モード', trigPoint: 'P', trigLabel: 'L', trigHintPoint: 'hp', trigHintLabel: 'hl', results: '解析結果', kids: 'セグメント', total: '合計', page: 'ページ', noSeg: 'なし', home: '正面', undo: '戻', reset: 'リセット', resetAgain: 'もう一度', all: '設定', exit: '終了' };
  const board = (nr, nk) => simpleMenuLayout({ segments: ['bone', 'soft', 'fat', 'lung'].map(k => ({ key: k, name: k, color: '#fff', on: true })), sectionOn: true, scale: { pos: 0.3, text: 'x1', locked: false }, trigger: { show: true, label: false },
    results: Array.from({ length: nr }, (_, i) => ({ hex: '#fff', name: 'r' + i, text: '1 mm³' })), kids: Array.from({ length: nk }, (_, i) => ({ hex: '#fff', name: 'k' + i })), total: '1', showAll: { n: 0, label: 'すべて表示' },
    levels: { items: [{ id: 'a', label: 'A', on: true }, { id: 'b', label: 'B' }], busy: false, hint: '', text: { title: 'データ', again: 'again' } }, pair: { label: 'pair', on: false, busy: false }, text });
  it('the かんたん board is the board of before: event-mode.js is not changed (the real boards are already tight)', () => {
    for (const [nr, nk] of [[4, 0], [12, 5], [8, 1], [0, 40]]) expect(board(nr, nk).some(x => /^detach:/.test(x.id || ''))).toBe(false);
    expect(menuSrc).not.toMatch(/detach/);
  });
  it('it sits between the title (ends near x 400) and 「閉じる」 (x 780) in the header row (y 18, 72 px like 閉じる), over nothing of the board; the 取り出す button is gone (the ring does it)', () => {
    expect(PART_BTN_X).toBeGreaterThanOrEqual(400);
    expect(PART_BTN_X + PART_RESTORE_W).toBeLessThanOrEqual(PV.PART_ALL_X); expect(PV.PART_ALL_X + PV.PART_ALL_W).toBeLessThanOrEqual(780); // すべて元に戻す, then すべて切り出す: no overlap
    for (const [nr, nk] of [[4, 0], [12, 5]]) for (const o of board(nr, nk)) if (o.type !== 'label') expect(o.y, o.id).toBeGreaterThanOrEqual(90);
    expect(src).toMatch(/btn\(PART_BTN_X,18,PART_RESTORE_W,dm\.text\.restore,false,\(\)=>partRestorePress\(\)/);
    expect(src).not.toContain('partArmPress'); expect(src).not.toContain('PART_ARM_W');
  });
  it('drawn on every page of both menus, except where 「かんたん」 sits in the same place (the full menu of 体験会モード); only with results / child segments (or a part out); disabled while nothing is out', () => {
    expect(src).toContain('if(dm&&!(evMenu&&ui.tab!==10)){btn(PART_BTN_X');
    expect(src).toContain('disabled:!dm.active||dm.busy');
    expect(src).toContain('partMenuInfo=()=>regionList.length||childList.length||parts.length?{active:parts.length>0,busy:partBusy,canAll:partAllTargets().length>0,text:{restore:PT.restore,all:PT.cutAll}}:null;');
    const hdr = src.slice(src.indexOf("btn(780,18,200,L.close,false,()=>setMenuOpen(false),{size:28});"), src.indexOf('// tabs\n'));
    expect(hdr).toContain("btn(560,18,200,tr('evSimple')");
  });
});

describe('several parts at once', () => {
  const entry = (rid, mask) => ({ rid, segMask: mask });
  it('result table: every part\'s target is hidden in the body and keeps its colour in the parts\' ONE copy; adding a part and taking one back is a re-patch of the normal table', () => {
    const base = new Float32Array(256 * 4);
    for (let i = 1; i <= 5; i++) { base[4 * i] = i / 10; base[4 * i + 3] = regionLutAlpha(1 << (i % 4), { shown: true }); }
    const patch = parts => { const a = base.slice(), out = new Float32Array(256 * 4), n = patchRegionLutMany(a, out, parts.map(([i, m]) => ({ i, mask: m, colorShown: true }))); return { a, out, n }; };
    const p3 = patch([[0, 1], [2, 4], [3, 8]]);
    expect(p3.n).toBe(3);
    for (const [i, m] of [[0, 1], [2, 4], [3, 8]]) { expect(regionLutHiddenSlots(p3.a[4 * (i + 1) + 3])).toBe(m); expect(regionLutHiddenSlots(p3.out[4 * (i + 1) + 3])).toBe(0); expect(p3.out[4 * (i + 1) + 3]).toBe(m); }
    for (const i of [2, 5]) expect(p3.a[4 * i + 3]).toBe(base[4 * i + 3]); // the others are the normal table
    expect(anyHiddenIn(p3.out, 5)).toBe(0); expect(anyHiddenIn(p3.a, 5)).toBe(1);
    // one part put back: the table is patched again for the two that stay; the put-back one is the normal entry again
    const p2 = patch([[0, 1], [3, 8]]);
    expect(p2.a[4 * 3 + 3]).toBe(base[4 * 3 + 3]); expect(regionLutHiddenSlots(p2.a[4 * 1 + 3])).toBe(1);
    // all put back: the table is the normal one, bit for bit
    const p0 = patch([]); expect(p0.n).toBe(0); expect(Array.from(p0.a)).toEqual(Array.from(base));
  });
  it('child table: the same for children (row 0 colour bits, row 1 hidden mask), and out-of-range entries are skipped', () => {
    const R = 1024, base = new Float32Array(256 * 12);
    for (let j = 0; j < 3; j++) { base[(j + 1) * 4 + 3] = 1; base[R + (j + 1) * 4 + 2] = 5; }
    const a = base.slice(), out = new Float32Array(256 * 12);
    expect(patchChildLutMany(a, out, [{ j: 0, mask: 1, colorOn: true }, { j: 2, mask: 2, colorOn: false }, { j: 300, mask: 1, colorOn: true }])).toBe(2);
    expect(a[R + 4 * 1 + 3]).toBe(1); expect(a[4 * 1 + 3]).toBe(0); expect(out[R + 4 * 1 + 3]).toBe(0); expect(out[4 * 1 + 3]).toBe(1);
    expect(out[4 * 3 + 3]).toBe(0); expect(a[R + 4 * 3 + 3]).toBe(2); expect(a[R + 4 * 2 + 3]).toBe(0); // child 1 untouched
    expect(a[R + 4 * 1 + 2]).toBe(5); // other rows are as they were
  });
  it('the single-part functions are the many-part ones with one target', () => {
    const a1 = new Float32Array(256 * 4), o1 = new Float32Array(256 * 4), a2 = a1.slice(), o2 = o1.slice();
    patchRegionLut(a1, o1, 3, 5, true); patchRegionLutMany(a2, o2, [{ i: 3, mask: 5, colorShown: true }]);
    expect(Array.from(a1)).toEqual(Array.from(a2)); expect(Array.from(o1)).toEqual(Array.from(o2));
  });
  it('every part has its own bounding box: the voxels of ITS id only', () => {
    const dims = [16, 16, 16], ids = new Uint8Array(16 * 16 * 16), at = (x, y, z) => x + 16 * (y + 16 * z);
    for (let z = 2; z < 5; z++) for (let y = 3; y < 6; y++) for (let x = 1; x < 4; x++) ids[at(x, y, z)] = 1;
    for (let z = 10; z < 14; z++) for (let y = 8; y < 12; y++) for (let x = 9; x < 15; x++) ids[at(x, y, z)] = 2;
    const he = [8, 8, 8], b1 = partBoundsOf(ids, dims, 1, he, 0), b2 = partBoundsOf(ids, dims, 2, he, 0);
    expect(b1.count).toBe(27); expect(b2.count).toBe(96);
    expect(b1.h).toEqual([1.5, 1.5, 1.5]); expect(b2.h[0]).toBeCloseTo(3, 12); expect(b2.h[1]).toBeCloseTo(2, 12); expect(b2.h[2]).toBeCloseTo(2, 12);
    expect(b1.c[0]).not.toBeCloseTo(b2.c[0], 3);
    const k1 = partKeepVoxelOf({ ids, idims: dims, cdims: dims, id: 1, mask: 1, chan: [0, -1, -1, -1] }), k2 = partKeepVoxelOf({ ids, idims: dims, cdims: dims, id: 2, mask: 1, chan: [0, -1, -1, -1] });
    expect(k1(2, 4, 3, 0)).toBe(false); expect(k2(2, 4, 3, 0)).toBe(true); expect(k2(10, 9, 11, 0)).toBe(false); expect(k1(10, 9, 11, 0)).toBe(true);
  });
  it('the proxy box (what the GPU rasterises) is the content box grown by a few voxels, clamped to the data box: far smaller than the whole box for a small part', () => {
    const he = [4, 4, 4], dims = [64, 64, 64], box = { c: [0, 0, 0], h: [0.25, 0.25, 0.25] };
    const p = partProxyBox(box, he, dims, 4), v = 2 * 4 / 64;
    expect(p.h[0]).toBeCloseTo(0.25 + 4 * v, 12); expect(p.c).toEqual([0, 0, 0]);
    const edge = partProxyBox({ c: [3.8, 0, 0], h: [0.2, 0.2, 0.2] }, he, dims, 4);
    expect(edge.c[0] + edge.h[0]).toBeCloseTo(4, 12); // clamped at the data box's face
    // the rays a part runs: the proxy's silhouette is a tiny share of the full box's
    const share = (p.h[0] * p.h[1]) / (he[0] * he[1]); expect(share).toBeLessThan(0.05);
    expect(partProxyBox({ c: [0, 0, 0], h: [4, 4, 4] }, he, dims, 4).h).toEqual([4, 4, 4]); // a part as big as the data: the full box
  });
  it('the laser march of a part runs only inside its box: partRayRange', () => {
    const box = { c: [1, 0, 0], h: [0.5, 0.5, 0.5] };
    expect(partRayRange({ x: -5, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, box)).toEqual([5.5, 6.5]);
    expect(partRayRange({ x: -5, y: 2, z: 0 }, { x: 1, y: 0, z: 0 }, box)).toBeNull(); // misses
    expect(partRayRange({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, box)).toEqual([0, 0.5]); // starts inside
    expect(partRayRange({ x: 3, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, box)).toEqual([1.5, 2.5]);
    expect(partRayRange({ x: -5, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, box)).toBeNull(); // pointing away
  });
  it('the part\'s box is its own: the proxy geometry is made per part from its box, never the body\'s box; its programs are shared', () => {
    expect(src).toContain('const geo=new THREE.BoxGeometry(2*prox.h[0]/he[0],2*prox.h[1]/he[1],2*prox.h[2]/he[2]);geo.translate(prox.c[0]/he[0],prox.c[1]/he[1],prox.c[2]/he[2]);');
    expect(src).toContain('const m=new THREE.Mesh(geo,mats.vars[partFull()])');
    expect(src).toContain('const r=new THREE.Mesh(geo,mats.rays[partFull()])');
    expect(src).not.toMatch(/new THREE\.Mesh\(meshObj\.geometry,(mats|res\.|q\.)/); // no part is drawn on the body's box
    expect(src).toContain('u.boxEntry'.slice(0, 0) + 'boxEntry:{value:1}'); // the march starts at the content box
    expect(src).toContain('partFree=q=>{partWaitFree(q);partRehomeFrames(q);partHide(q);q.held=null;'); expect(src).toContain('q.geo.dispose()');
    expect(src).toContain('partMaterials=own=>'); // one material set per part, the compiled programs shared (template compiled once)
    expect((src.match(/compileVariantPrograms\(renderer,wanted/g) || []).length).toBe(1);
  });
  it('every part has its own grip: a hand holds one part; the laser takes the NEAREST part that is not held and is nearer than the body', () => {
    expect(src).toContain('const u=c.userData,ph=partHitOf(c,true);if(!ph)return false;');
    expect(src).toContain('if(vh&&vh.distance<=ph.distance)return false;');
    expect(src).toContain('partHold(ph.part,c);pulse(c);return true;');
    expect(src).toContain('if(hi&&(!best||hi.t<best.distance)){');
    expect(src).toContain('partGripEnd=c=>{let r=false;for(const q of parts)if(q.held?.c===c){q.held=null;');
  });
  it('the laser stops on a part (also a held one, the holding hand\'s too): its hit reads like the body\'s (target id / childKey, key, local, voxel) and the nearer of it and the body / partner hit ends the laser', () => {
    expect(src).toContain('partHitOf=(c,skipHeld=false)=>{');
    expect(src).toContain("best={part:q,distance:hi.t,key:gpuSegmentOrder()[si]||'',id:isR?(regionCountedVr(tg.rid)?tg.id:0):idC,childKey:isR?'':tg.key,voxel,local:new THREE.Vector3(");
    expect(src).toContain('if(parts.length){const ph=partHitOf(c);if(ph){const vb=surfaceActive()||labelMode()||anyOk?vh:volumeHit(c),'); // the loop meets held parts too; only the grip's start (partGripStart: partHitOf(c,true)) leaves a held part out
    expect(src).toContain('if(!v0||ph.distance<v0.distance)pth=ph}}');
    expect(src).toContain('c.userData.partHit=pth;c.userData.volHit=vh;');
    expect(src).toContain('const vx=pth||(vp2&&(!vh||vp2.distance<vh.distance)?vp2:vh),sx=');
  });
  it('a child part\'s hit carries the result at the hit voxel, found as volumeHitRay finds it (R, the hide index G where R is hidden, a hidden shape not picked)', () => {
    const ph = src.slice(src.indexOf('   partHitOf=(c,skipHeld=false)=>{'), src.indexOf('   partGripStart=c=>{'));
    expect(ph).toContain('idR=vp.rg?vp.rg[2*hk]:0,idG=vp.rg?vp.rg[2*hk+1]:0,id0=idR&&regionHiddenVr(regionList[idR-1]?.rid)&&idG!==idR?idG:idR,idC=id0&&!regionCountedVr(regionList[id0-1]?.rid)?0:id0;');
    expect(ph).toContain('const sk=partSkipOf(q);');
  });
  it('断面 mode too: the part hit carries the surface voxel, and a laser on a part nearer than the selected plane records on the part (the surface rule), not on the plane', () => {
    const ph = src.slice(src.indexOf('   partHitOf=(c,skipHeld=false)=>{'), src.indexOf('   partGripStart=c=>{'));
    expect(ph).toContain('voxel=vrHalfExt&&vrDims?surfaceVoxelFromHit(hi,o,d,');
    expect(ph).not.toContain('surfaceActive()?surfaceVoxelFromHit');
    expect(src).toContain("const partRec=!!pth&&vx===pth&&!!pth.voxel&&vrPointMode!=='surface'&&!analysisOn()&&!(sx&&sx.distance<=pth.distance+occEps);");
    expect(src).toContain('mode:partRec?\'surface\':vrPointMode,');
    expect(src).toContain('curSurf=cur&&(surfaceActive()||!!ref.part),curSec=cur&&!curSurf;');
    expect(src).toContain('const placement=surfaceActive()||partRec?(vx&&vx.voxel?vx:null):'); // a point being moved lands on a part in 断面 mode too
    expect(src).toContain('&&!res.ref?.part,selected:section.selected}'); // a record on a part never starts a drag of the selected section
  });
  it('a point on a part: the part\'s voxel is recorded as the body\'s (the part\'s local space is the body\'s grid), the cursor sits on the part, and the marker follows the part (the part that owns the voxel, a child before a result)', () => {
    expect(src).toContain('vx&&vx.voxel?vx:null');
    expect(src).toContain('cur=!busy&&rec&&!!ref?.voxel,');
    expect(src).toContain('if(!hit?.voxel||!(X?X.fp:vrFp))return null;');
    expect(src).not.toContain('hit.part||!(X?X.fp:vrFp)');
    expect(src).toContain('m=X?X.mesh:sf.part?.mesh.parent?sf.part.mesh:mesh,');
    expect(src).toContain('localToWorld:v=>{if(!pmCentre)pmCentre=v;if(v===pmCentre)pmPart=partOfLocal(v);return (pmPart?pmPart.mesh:mesh).localToWorld(v)}};'); // the foot of the perpendicular goes through the mesh chosen for its centre
    expect(src).toContain('mesh:mesh?.parent?parts.length?partMarkMesh:mesh:null,head,hidden:vpHidden,');
    const po = src.slice(src.indexOf(' const partOfLocal=l=>{'), src.indexOf(' // the part that is out for a card\'s target'));
    expect(po.indexOf("target.kind==='child'")).toBeGreaterThan(-1);
    expect(po.indexOf("target.kind==='child'")).toBeLessThan(po.indexOf("target.kind==='region'"));
    expect(src).toContain('const partMeshOfLocal=l=>partOfLocal(l)?.mesh||null;'); // the distance lines / labels follow the part (vr-measure.js partMeshOf)
    expect(src).toContain('mesh:mesh?.parent?mesh:null,partMeshOf:mesh?.parent&&parts.length?partMeshOfLocal:null,head,');
    expect(src).toContain('pts=gpuOcc?[]:vpMarkers.centres(),'); // 案A: a point on a part is judged too (hiddenFor: its own part's tissue, then the body and the other parts as occluders)
    expect(src).toContain('const own=partPtOwn.get(p.id)||null;'); expect(src).not.toContain('partOffPoint');
    expect(src).toContain('ids,idims:dims.slice(),'); // the part's own index plane: which voxel is the part\'s
  });
  it('a card of a part taken out stands in the part\'s space (it moves with the part); without the part it is the body\'s again', () => {
    expect(src).toContain('const lbMesh=lb=>lb.pmesh&&lb.pmesh.parent?lb.pmesh:mesh;');
    expect(src).toContain("pinAnchor(lb,reg);pinFrame(lb,'region',reg.id);");
    expect(src).toContain("pinAnchor(lb,reg);pinFrame(lb,'child',reg.key);");
    expect(src).toContain('const pinFrame=(lb,kind,k)=>{const q=partOfLocal(lb.anchor)||partOfTarget(kind,k);lb.pq=q;lb.pmesh=q?q.mesh:null};');
    expect(src).toContain("const partOfTarget=(kind,k)=>{for(const q of parts){const t=q.target;if(q.on&&q.mesh.parent&&t.kind===kind&&(kind==='child'?t.key===k:t.rid===k))return q}return null};");
    const pl = src.slice(src.indexOf(' const placeLabel=lb=>{'), src.indexOf(' const hideLabel='));
    expect(pl).toContain('const fm=lbMesh(lb);');
    expect(pl).not.toMatch(/[^f]mesh\.localToWorld/); // every world conversion of a pinned card goes through its own frame (fm)
    const dp = src.slice(src.indexOf(' const dragPin=(rid,P)=>{'), src.indexOf(' const resetPin='));
    expect(dp).toContain('fm.worldToLocal(tmpPl)');
  });
  it('a card of a part is judged by the part\'s OWN shape (partSkipOf: partKeepVoxelOf / q.skip, in the part\'s local space): embedded, covered, pulled into the tissue, anchor hidden', () => {
    expect(src).toContain('const partSkipOf=q=>{const kids=q.target.kind===\'region\'?parts.filter(k=>k!==q&&k.target.kind===\'child\'&&k.skip&&!k.wait):[];');
    const pc = src.slice(src.indexOf(' const partCtxOf=q=>{'), src.indexOf(' // two judgements'));
    expect(pc).toContain('skip=partSkipOf(q)');
    expect(pc).toContain('classifiedAt(p,he,dm,vp.cls,chs,skip)');
    expect(pc).toContain('q.u.cutPlanes.value.slice(0,np)'); // the part\'s own sections cut its tissue away, as the body\'s do (a snapshot per judgement)
    expect(pc).toContain('!clippedAt(p,planes,np,cut)&&classifiedAt(p,he,dm,vp.cls,chs,skip)');
    // embedLabel: the card's frame and the part's context
    expect(src).toContain('if(!occ||held||lb.hid||!vrHalfExt||!vrDims||!mesh){lb.ref=null;');
    expect(src).toContain('const fm=lbMesh(lb),pq=fm!==mesh?lb.pq:null;');
    expect(src).toContain('if(lb.fq!==pq){lb.fq=pq;lb.ref=null;lb.emb=null}'); // a judgement of another frame (the body\'s before the part came out, or the reverse) is not kept
    expect(src).toContain('fm===mesh?embedCtx():pq?partCtxOf(pq):null,lineOf);');
    expect(src).toContain("lineM=lbMesh(lb);"); // the leader's length is measured in the card's own frame
    expect(src).toContain('applyMatrix4((lineM||mesh).matrixWorld)');
    // thinning: covered by the part's tissue, head and card in the part's space
    expect(src).toContain('if(cov&&!lb.trans&&coveredBy(lb.m.position,null,true)){lb.cov=true;lb.thin=false;continue}');
    expect(src).toContain('const cx=partCtxOf(q);if(!cx)continue;q.mesh.updateWorldMatrix(true,false);add(q,cx,q.mesh.matrixWorld)'); // each part that is out is an occluder: its own tissue, its own box
    // pulled into the tissue; the parts that are out are an input of the judgement
    expect(src).toContain('pinPulledIntoTissue(pp,fm===mesh?embedCtx():lb.pq?partCtxOf(lb.pq):null)');
    expect(src).toContain("+'|p'+parts.map(q=>q.on&&q.mesh.parent?q.uid:0).join(',')");
    // the anchor's dot: behind the part's own tissue, from the eye in the part's space, no planes
    expect(src).toContain('filter(lb=>!lb.hid);');
    expect(src).toContain('pointIsHidden(pl,covEyeP,{...opt,planes:own.u.cutPlanes.value,count:own.u.planeCount.value,cut:own.u.planeCut.value,skip:partSkipOf(own)})');
    expect(src).not.toContain('filter(lb=>!lb.hid&&!lb.pmesh)');
  });
  it('the hover cards and the pin tap read the part\'s hit (the nearest of it, the partner\'s and the body\'s)', () => {
    expect(src).toContain('hit=on?(u.partHit||ph||u.volHit):null;');
    expect(src).toContain('ph=on&&!u.partHit&&u.pairHit&&');
    const tp = src.slice(src.indexOf(' const togglePin=(c,hit)=>{'), src.indexOf(' const hovR='));
    expect(tp).toContain('voxelFromLocalVr(hit.local,vrHalfExt,vrDims)'); // the part mesh\'s local space is the body\'s object space: the same voxel
  });
  it('a part that was cut out starts where the target is, comes PART_OUT_M toward the viewer and glides there; a grip stops the glide', () => {
    expect(PART_OUT_M).toBeGreaterThan(0); expect(PART_OUT_M).toBeLessThanOrEqual(0.1); expect(PART_ANIM_MS).toBeGreaterThan(0);
    expect(src).toContain('const to=apos.clone().addScaledVector(partV.subVectors(head,apos).normalize(),PART_OUT_M);');
    expect(src).toContain('anim:{from:apos.clone(),to,t0:performance.now()}');
    expect(src).toContain('const partHold=(q,c)=>{const a=holdOf(c);q.anim=null;');
  });
  it('a second cut-out of the same target is refused; one at a time while the programs prepare; none while a pair is shown', () => {
    expect(src).toContain('if(parts.some(q=>partSame(q.target,tg)))return false;');
    expect(src).toContain('if(partBusy){flashMsg(PT.busy,2500);return false}');
    expect(src).toContain("if(pair?.on||pairLoading){flashMsg(PT.pairBusy,3000);return false}"); // n736: nor while the pair is loading (one board)
  });
  it('個別の戻し / 全部戻し: one part back = its own free + a re-patch of the tables; all back = every part freed, the tables are the normal ones', () => {
    expect(src).toContain('parts.splice(i,1);partFree(q);');
    expect(src).toContain('const all=parts.splice(0);for(const q of all)partFree(q);');
    const one = src.slice(src.indexOf('const partRestoreOne=q=>{'), src.indexOf('   partRestoreAll=()=>{'));
    expect(one).toContain('refreshRegionLut();refreshChildLut()');
    const all = src.slice(src.indexOf('   partRestoreAll=()=>{'), src.indexOf('   // an earlier change: すべて切り出す'));
    expect(all).toContain('refreshRegionLut();refreshChildLut()');
  });
});

describe('the ring: 切り出す on the laser\'s target, 戻す on a part', () => {
  const ringSrc = readFileSync(new URL('../../docs/region-ring.js', import.meta.url), 'utf8');
  it('a long press on a part opens its ring BEFORE the body\'s rules (a part nearer than the body\'s hit); the point ring and the body\'s region ring are as before', () => {
    const up = src.slice(src.indexOf(' const updatePress=(c,now)=>{'), src.indexOf(' const updatePress=(c,now)=>{') + 1500);
    expect(up.indexOf('partRingStart(c,pr.res)')).toBeGreaterThan(0);
    expect(up.indexOf('partRingStart(c,pr.res)')).toBeLessThan(up.indexOf("else if(pr.res.kind==='point')"));
    expect(up).toContain("else if(pr.res.kind==='record'||pr.res.kind==='label'||pr.res.kind==='tissue'){");
    const rs = src.slice(src.indexOf('partRingStart=(c,res)=>{'), src.indexOf('partBackPress=uid=>'));
    expect(rs).toContain("if(k!=='record'&&k!=='label'&&k!=='tissue'&&k!=='empty'&&k!=='none')return false;");
    expect(rs).toContain('if(Number.isFinite(bd)&&bd<ph.distance)return false;'); // the body's hit is nearer: the body's ring
  });
  it('切り出す is the target the laser was on, as it is: the ring was opened on it, nothing is chosen again, no arm', () => {
    expect(src).toContain('detachRegion:g=>{partDetachRing(g,null);return true},detachChild:key=>{partDetachRing(null,childByKey(key));return true}');
    expect(src).toContain('partDetachRing=(reg,child)=>{void partDetach(partTargetOfRing(reg,child))};');
    expect(src).toContain('const i=regionList.findIndex(e=>e.rid===reg.id);');
    // region = the region's own item (top half), child = the child's (bottom half)
    const calls = [];
    const ops = { detachRegion: r => { calls.push(['r', r.id]); return true; }, detachChild: k => { calls.push(['c', k]); return true; } };
    expect(applyRingItem('rdetach', { reg: { id: 7 }, child: { key: 'k1' } }, ops)).toBe(true);
    expect(applyRingItem('cdetach', { reg: { id: 7 }, child: { key: 'k1' } }, ops)).toBe(true);
    expect(calls).toEqual([['r', 7], ['c', 'k1']]);
    expect(applyRingItem('rdetach', { reg: null, child: { key: 'k1' } }, ops)).toBe(false); // no region there
    expect(applyRingItem('cdetach', { reg: { id: 7 }, child: null }, ops)).toBe(false);
    expect(applyRingItem('rdetach', { reg: { id: 7 } }, {})).toBe(false); // an old caller without the op
  });
  it('the part\'s ring has one item, 戻す; it puts back that part only', () => {
    const items = partRingItems({ back: '戻す' });
    expect(items).toEqual([{ id: 'pback', label: '戻す', on: false, enabled: true }]);
    let n = 0; expect(applyRingItem('pback', {}, { partBack: () => { n++; return true; } })).toBe(true); expect(n).toBe(1);
    expect(src).toContain('const partUid=pw.partUid;closePointWheel();');
    expect(src).toContain('partBack:()=>partBackPress(partUid)');
    expect(src).toContain("pw={c,kind:'region',id:null,rid:0,childKey:'',partUid:ph.part.uid,mode:'main',items,name:''};");
    expect(src).toContain('partBackPress=uid=>{const q=parts.find(x=>x.uid===uid);return q?partRestoreOne(q):false};');
  });
  it('切り出す is dark while a pair is shown (the ring item is disabled and the stick skips it)', () => {
    const text = { color: 'c', shape: 's', detach: 'd', regionColor: 'rc', regionShape: 'rs', regionDetach: 'rd', childColor: 'cc', childShape: 'cs', childDetach: 'cd' };
    for (const st of [ringState({ id: 1 }, null), ringState(null, { key: 'a' }), ringState({ id: 1 }, { key: 'a' })]) {
      expect(regionRingItems(st, text, false).filter(i => /detach/.test(i.id)).every(i => i.enabled === false)).toBe(true);
      expect(regionRingItems(st, text, false).filter(i => !/detach/.test(i.id)).every(i => i.enabled === true)).toBe(true);
      expect(regionRingItems(st, text).every(i => i.enabled === true)).toBe(true);
    }
    expect(src).toContain('ringText(),!pair?.on,planes.length<MAX_PLANES);');
    expect(src).toContain("pw.kind==='region'?pw.items.map(i=>i.enabled!==false):pwIds().map(()=>true),pw.kind==='region'&&(pw.items.length===3||pw.items.length===4||pw.items.length===6)");
  });
  it('the existing 色 / 表示 items act as before (the two flags, the stick press); 切り出す writes no flag', () => {
    const calls = [];
    const ops = { setRegionVisible: (r, on) => { calls.push(['rv', on]); return true; }, setRegionHidden: (r, on) => { calls.push(['rh', on]); return true; }, setChildLook: (k, o) => { calls.push(['cl', k, o]); return true; }, detachRegion: () => true, detachChild: () => true };
    applyRingItem('rcolor', { reg: { id: 1, visible: true } }, ops); applyRingItem('rshape', { reg: { id: 1 } }, ops); applyRingItem('cshape', { child: { key: 'a', visible: true } }, ops);
    applyRingItem('rdetach', { reg: { id: 1 } }, ops); applyRingItem('cdetach', { child: { key: 'a' } }, ops);
    expect(calls).toEqual([['rv', false], ['rh', true], ['cl', 'a', { visible: false }]]);
  });
  it('the words: 切り出す / 戻す in both languages, no emoji', () => {
    for (const l of ['ja', 'en']) for (const k of ['ringDetach', 'ringRegionDetach', 'ringChildDetach', 'ringBack']) { expect(PART_TEXT[l][k]).toBeTruthy(); expect(PART_TEXT[l][k]).not.toMatch(/\p{Extended_Pictographic}/u); }
    expect([PART_TEXT.ja.ringDetach, PART_TEXT.ja.ringRegionDetach, PART_TEXT.ja.ringChildDetach, PART_TEXT.ja.ringBack]).toEqual(['切り出す', '領域の切り出す', '子の切り出す', '戻す']);
    expect(ringSrc).toContain("'pback'");
  });
});

// n731 perf 案②: the parts' rays leave out the 8^3 blocks of the field texture where no point is in the part (partOccOf -> the shader's partOcc). Conservative: every point the shader would keep is in a block marked 1.
describe('n731 perf: the occupancy of a part field (partOccOf)', () => {
  // the shader's test of a point at texel coordinates p (= u * size - 0.5), ClampToEdge LINEAR: min over the channels of a * T + b >= 0.5 on some slot (an R8 / RG8 texture reads 0 in the missing channels, 1 in the fourth)
  const keeps = (pf, p) => {
    const [w, h, d] = pf.size, C = pf.C, at = (x, y, z, c) => { if (c >= C) return c === 3 ? 1 : 0; x = Math.min(w - 1, Math.max(0, x)); y = Math.min(h - 1, Math.max(0, y)); z = Math.min(d - 1, Math.max(0, z)); return pf.data[(x + w * (y + h * z)) * C + c] / 255; };
    const f = p.map(Math.floor), r = p.map((v, k) => v - f[k]);
    const T = [0, 1, 2, 3].map(c => { let s = 0; for (let k = 0; k < 8; k++) { const dx = k & 1, dy = (k >> 1) & 1, dz = k >> 2; s += (dx ? r[0] : 1 - r[0]) * (dy ? r[1] : 1 - r[1]) * (dz ? r[2] : 1 - r[2]) * at(f[0] + dx, f[1] + dy, f[2] + dz, c); } return s; });
    return [0, 1, 2, 3].some(s => Math.min(...[0, 1, 2, 3].map(c => pf.a[s][c] * T[c] + pf.b[s][c])) >= 0.5);
  };
  const blockOf = (pf, occ, p) => { const b = p.map((v, k) => Math.min(occ.dims[k] - 1, Math.min(pf.size[k] - 1, Math.max(0, Math.floor(v))) >> 3)); return occ.data[b[0] + occ.dims[0] * (b[1] + occ.dims[1] * b[2])]; };
  let seed = 7; const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  const blob = (size, C, cx) => { const [w, h, d] = size, data = new Uint8Array(w * h * d * C); for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < C; c++) { const r = Math.hypot(x - cx[c][0], y - cx[c][1], z - cx[c][2]); data[(x + w * (y + h * z)) * C + c] = Math.max(0, Math.min(255, Math.round(255 * (0.5 + (cx[c][3] - r) / 6)))); } return data; };
  const cases = [
    { size: [29, 23, 19], C: 1, a: [[1, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b: [[0, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]] }, // a part alone on slot 0
    { size: [33, 17, 26], C: 2, a: [[1, -1, 0, 0], [1, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b: [[0, 1, 1, 1], [0, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]] }, // J and the seam of an earlier part (1 - S) on slot 0, J alone on slot 1
    { size: [18, 30, 21], C: 4, a: [[1, 1, -1, 0], [0, 0, 0, 0], [0, 0, 0, 1], [0, 0, 0, 0]], b: [[0, -(2 ** -24), 1, 1], [0, 0, 0, 0], [1, 1, 1, 0], [0, 0, 0, 0]] }, // its own seam (tie), a channel of another slot
  ];
  it('every point the shader keeps lies in a block marked 1, and blocks without a point are 0', () => {
    for (const cs of cases) {
      const centers = [0, 1, 2, 3].map(() => [rnd() * cs.size[0], rnd() * cs.size[1], rnd() * cs.size[2], 3 + rnd() * 5]);
      const pf = { ...cs, data: blob(cs.size, cs.C, centers) }, occ = PV.partOccOf(pf);
      expect(occ.dims).toEqual(cs.size.map(v => Math.ceil(v / 8)));
      let kept = 0, zero = 0; for (const v of occ.data) if (!v) zero++;
      for (let k = 0; k < 40000; k++) { const p = cs.size.map(v => -0.5 + rnd() * v); if (keeps(pf, p)) { kept++; expect(blockOf(pf, occ, p)).toBe(255); } }
      expect(kept).toBeGreaterThan(100); expect(zero).toBeGreaterThan(0); // the test means something: points kept, blocks left out
    }
  });
  it('a field with no point in the part leaves every block out; a slot without a limit keeps every block', () => {
    const pf = { size: [20, 20, 20], C: 1, data: new Uint8Array(8000), a: [[1, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b: [[0, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]] };
    expect([...PV.partOccOf(pf).data].every(v => v === 0)).toBe(true);
    expect([...PV.partOccOf({ ...pf, a: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b: [[1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]] }).data].every(v => v === 255)).toBe(true);
  });
  it('the shader leaves a block out only for a part ray, reads the block of the clamped cell, and the host gives every part its occupancy with its field', () => {
    expect(PART_GLSL).toContain('uniform sampler3D partOcc;');
    expect(src).toContain('bool pfOn=true;');
    expect(src).toContain('ivec3 bk=min(clamp(ivec3(floor(pp)),ivec3(0),ivec3(pfD)-1)>>3,textureSize(partOcc,0)-1);');
    expect(src).toContain('q.u.partOcc.value=q.otex');
  });
});

describe('partBodyOccOf (n731 perf ③, the body without a distance field): the blocks wholly inside the cut', () => {
  it('a block is full only where every texel it reads passes on the slot; edge blocks and slots nothing cuts never are', async () => {
    const { partBodyOccOf } = await import('../../docs/vr-part-view.js');
    const n = 40, data = new Uint8Array(n * n * n).fill(255);
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (x >= 30) data[x + n * (y + n * z)] = 0; // the cut ends at x = 30
    const a = [[1, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b = [[0, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    const o = partBodyOccOf({ data, size: [n, n, n], C: 1, a, b }), [bw, bh] = o.dims, at = (i, j, k, s) => o.data[(i + bw * (j + bh * k)) * 4 + s];
    expect(at(1, 2, 2, 0)).toBe(255);   // x 8..16 (texels 7..17 read) inside the cut, off the edges
    expect(at(0, 2, 2, 0)).toBe(0);     // an edge block
    expect(at(3, 2, 2, 0)).toBe(0);     // reads texels up to 33 > 30: not wholly in
    expect(at(1, 2, 2, 1)).toBe(0);     // a slot nothing cuts
    expect(at(1, 0, 2, 0)).toBe(0);     // y edge
  });
});

// ---- n734: the cut baked into the combined texture's box (partBakeBoxOf / partBakeCls / partBakeAlpha, run in the part-set worker too) ----
import { buildClsData } from '../../docs/point-cls.js';
import { buildDistanceBytes, combineClassificationDistance, euclideanDistanceBytes } from '../../docs/distance-field.js';
import { buildSkipOccupancy } from '../../docs/vr-skip-occupancy.js';
import { makePhantom, SEGMENTS, CALIB } from '../../tools/lib/vr-phantom.mjs';
import { partFieldOf, partFieldSet, partGroupFieldsOf, partBakeBoxOf, partBakeCls, partBakeAlpha, partBakeRun, partBakeCrop, partBakeSlots, createPartSetRunner, partSetWorkerSource, bakeRegionLut, bakeChildLut, bakeRegionAnyHidden, bakeChildAnyHidden, PART_FIELD } from '../../docs/vr-part-view.js';
import vm from 'node:vm';

describe('n734: the cut baked into the data the ordinary program reads', () => {
  const N = 32, S3 = 0b111;
  const mk = (n, complex) => { const hu = makePhantom(n, { complex }), vol = new Uint8Array(n ** 3 * 2); for (let i = 0; i < n ** 3; i++) { const q = hu[i] + 1024; vol[i * 2] = q & 255; vol[i * 2 + 1] = q >> 8; } return buildClsData({ dims: [n, n, n], data: vol }, CALIB, { data: null, dims: [n, n, n], active: 0, maskOnly: 0 }, SEGMENTS); };
  // a part: a ball of `rad` voxels at c on the index grid [idim]^3; its body set (one part: one channel, a = (1, 0, 0, 0), b = (0, 1, 1, 1) on the slots of mask)
  const ballSet = async (idim, c, rad, mask = S3) => {
    const lo = c.map(v => Math.max(0, Math.floor(v - rad - 5))), hi = c.map(v => Math.min(idim - 1, Math.ceil(v + rad + 5))), size = [0, 1, 2].map(a => hi[a] - lo[a] + 1), codes = new Uint8Array(size[0] * size[1] * size[2]);
    for (let z = 0, i = 0; z < size[2]; z++) for (let y = 0; y < size[1]; y++) for (let x = 0; x < size[0]; x++, i++) if (Math.hypot(lo[0] + x - c[0], lo[1] + y - c[1], lo[2] + z - c[2]) <= rad) codes[i] = 1;
    const field = { data: partFieldOf(codes, size, PART_FIELD), lo, size, mask, kind: 'region' };
    return (await partFieldSet([field], async (lab, sz, nn, opt) => partGroupFieldsOf(lab, sz, nn, opt))).body;
  };
  const comboOf = async (cls, n, mask) => { const dist = await buildDistanceBytes(cls, [n, n, n]); return { dist, combo: combineClassificationDistance(cls, dist, mask, null, {}) }; };
  const trilin = (data, C, dims, ch, p) => { // the GPU's trilinear read, clamp to edge: p = texel coordinate
    const f = p.map(Math.floor), t = p.map((v, k) => v - f[k]); let acc = 0;
    for (let k = 0; k < 8; k++) { const o = [k & 1, (k >> 1) & 1, (k >> 2) & 1], q = o.map((v, a) => Math.min(dims[a] - 1, Math.max(0, f[a] + v))); const w = o.reduce((m, v, a) => m * (v ? t[a] : 1 - t[a]), 1); acc += w * data[(q[0] + dims[0] * (q[1] + dims[1] * q[2])) * C + ch]; }
    return acc;
  };
  const chan = [0, 1, 2, -1];

  it('the box: every voxel whose centre is inside the field box (and one voxel more) lies in it, nothing else; grids of different size', () => {
    const body = { lo: [4, 5, 6], size: [10, 8, 9] };
    expect(partBakeBoxOf(body, [32, 32, 32], [32, 32, 32], 0)).toEqual({ lo: [4, 5, 6], size: [10, 8, 9] });
    expect(partBakeBoxOf(body, [32, 32, 32], [32, 32, 32], 1)).toEqual({ lo: [3, 4, 5], size: [12, 10, 11] });
    expect(partBakeBoxOf(body, [32, 32, 32], [16, 16, 16], 0)).toEqual({ lo: [2, 2, 3], size: [5, 5, 5] }); // the centres (X + 0.5) * 2 of the half grid that lie in 4..14, 5..13, 6..15 of the index grid
    expect(partBakeBoxOf({ lo: [0, 0, 0], size: [32, 32, 32] }, [32, 32, 32], [32, 32, 32], 1)).toEqual({ lo: [0, 0, 0], size: [32, 32, 32] }); // clamped
    expect(partBakeBoxOf(null, [1, 1, 1], [1, 1, 1])).toBe(null);
  });
  it('same grid: the byte is min(byte, 255 - field texel) inside the field box, as it was outside; where the field is >= 128 the byte is below 128 (not tissue)', async () => {
    const cls = mk(N, false), { combo } = await comboOf(cls, N, S3), body = await ballSet(N, [16, 16, 14], 6);
    const box = partBakeBoxOf(body, [N, N, N], [N, N, N]), rgba = partBakeCrop(combo, [N, N, N], box, 4), orig = rgba.slice();
    const r = partBakeCls({ rgba, c4: null, box, cdims: [N, N, N], idims: [N, N, N], chan, body });
    expect(r.slots).toBe(S3); expect(r.lowered).toBeGreaterThan(50);
    let cut = 0, kept = 0;
    for (let z = 0; z < box.size[2]; z++) for (let y = 0; y < box.size[1]; y++) for (let x = 0; x < box.size[0]; x++) {
      const vi = x + box.size[0] * (y + box.size[1] * z), gx = box.lo[0] + x - body.lo[0], gy = box.lo[1] + y - body.lo[1], gz = box.lo[2] + z - body.lo[2];
      const inB = gx >= 0 && gy >= 0 && gz >= 0 && gx < body.size[0] && gy < body.size[1] && gz < body.size[2], tex = inB ? body.data[gx + body.size[0] * (gy + body.size[1] * gz)] : 0;
      for (const c of [0, 1, 2]) {
        expect(rgba[vi * 4 + c]).toBe(Math.min(orig[vi * 4 + c], 255 - tex));
        if (tex >= 128 && orig[vi * 4 + c] >= 128) { expect(rgba[vi * 4 + c]).toBeLessThan(128); cut++; }
        if (tex < 128 && orig[vi * 4 + c] >= 128) { expect(rgba[vi * 4 + c]).toBeGreaterThanOrEqual(128); kept++; }
      }
      expect(rgba[vi * 4 + 3]).toBe(orig[vi * 4 + 3]); // partBakeCls does not touch the alpha
    }
    expect(cut).toBeGreaterThan(100); expect(kept).toBeGreaterThan(100);
  });
  it('only the box is baked: cropping the whole volume and baking it changes no voxel outside the box', async () => {
    const cls = mk(N, false), { combo } = await comboOf(cls, N, S3), body = await ballSet(N, [16, 16, 14], 6);
    const whole = { lo: [0, 0, 0], size: [N, N, N] }, all = combo.slice(), box = partBakeBoxOf(body, [N, N, N], [N, N, N]);
    partBakeCls({ rgba: all, c4: null, box: whole, cdims: [N, N, N], idims: [N, N, N], chan, body });
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const inBox = [x, y, z].every((v, a) => v >= box.lo[a] && v < box.lo[a] + box.size[a]), i = (x + N * (y + N * z)) * 4;
      if (!inBox) for (let c = 0; c < 4; c++) expect(all[i + c]).toBe(combo[i + c]);
    }
  });
  it('another grid (the combined texture is half the index grid): the cut lies within one voxel of the field\'s 0.5 level along lines through the part', async () => {
    const Nc = 16, cls = mk(Nc, false), { combo } = await comboOf(cls, Nc, S3), body = await ballSet(N, [16, 16, 14], 6);
    // make the tissue solid in the box so that the class is 255 there: only the cut decides (the test is about where the cut is)
    for (let i = 0; i < Nc ** 3; i++) for (const c of [0, 1, 2]) combo[i * 4 + c] = 255;
    const box = partBakeBoxOf(body, [N, N, N], [Nc, Nc, Nc]), rgba = partBakeCrop(combo, [Nc, Nc, Nc], box, 4);
    partBakeCls({ rgba, c4: null, box, cdims: [Nc, Nc, Nc], idims: [N, N, N], chan, body });
    const full = combo.slice(); // the baked box back into the volume
    for (let z = 0; z < box.size[2]; z++) for (let y = 0; y < box.size[1]; y++) for (let x = 0; x < box.size[0]; x++) { const vi = x + box.size[0] * (y + box.size[1] * z), gi = (box.lo[0] + x + Nc * (box.lo[1] + y + Nc * (box.lo[2] + z))) * 4; for (let c = 0; c < 3; c++) full[gi + c] = rgba[vi * 4 + c]; }
    let worst = 0, lines = 0;
    for (const [oy, oz] of [[8, 7], [7.5, 6.5], [8.5, 7.5], [8, 6], [7, 8]]) { // along x through the ball's centre (16, 16, 14) -> combined voxel (8, 8, 7)
      const crossField = [], crossBake = [];
      let prevF = null, prevT = null;
      for (let xs = 0; xs <= Nc * 10; xs++) {
        const xc = xs / 10, pc = [xc - 0.5, oy - 0.5, oz - 0.5]; // combined texel coordinates
        const T = trilin(full, 4, [Nc, Nc, Nc], 0, pc) / 255; // the baked class of channel 0 (the soft / bone solid)
        const pf = [(xc + 0) * 2 - body.lo[0] - 0.5, (oy) * 2 - body.lo[1] - 0.5, (oz) * 2 - body.lo[2] - 0.5], F = trilin(body.data, 1, body.size, 0, pf) / 255;
        const inField = pf.every((v, a) => (v + 0.5) / body.size[a] >= 0 && (v + 0.5) / body.size[a] <= 1);
        const f = inField ? F : 0;
        if (prevF !== null) { if ((prevF >= 0.5) !== (f >= 0.5)) crossField.push(xc); if ((prevT >= 0.5) !== (T >= 0.5)) crossBake.push(xc); }
        prevF = f; prevT = T;
      }
      expect(crossField.length).toBe(crossBake.length); expect(crossField.length).toBe(2);
      crossField.forEach((v, k) => { worst = Math.max(worst, Math.abs(v - crossBake[k]) * 2); }); lines++; // in INDEX-grid voxels (the combined voxel is 2 of them)
    }
    expect(lines).toBe(5);
    expect(worst).toBeLessThanOrEqual(1.0 + 1e-9); // within one voxel of the index grid
  });
  it('the cut in 3D: wherever the baked bytes and the field\'s rule (tissue and field < 0.5) disagree on a point, the point is within one voxel of the combined grid of the field\'s 0.5 level (|f - 0.5| / |grad f|, in index voxels), on the same grid and on a half grid', async () => {
    for (const Nc of [N, N / 2]) {
      const cls = mk(Nc, true), { combo } = await comboOf(cls, Nc, S3), body = await ballSet(N, [16, 16, 14], 6);
      const box = partBakeBoxOf(body, [N, N, N], [Nc, Nc, Nc]), rgba = partBakeCrop(combo, [Nc, Nc, Nc], box, 4);
      partBakeCls({ rgba, c4: null, box, cdims: [Nc, Nc, Nc], idims: [N, N, N], chan, body });
      const baked = combo.slice(); for (let z = 0; z < box.size[2]; z++) for (let y = 0; y < box.size[1]; y++) for (let x = 0; x < box.size[0]; x++) { const vi = x + box.size[0] * (y + box.size[1] * z), gi = (box.lo[0] + x + Nc * (box.lo[1] + y + Nc * (box.lo[2] + z))) * 4; for (let c = 0; c < 4; c++) baked[gi + c] = rgba[vi * 4 + c]; }
      let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; let worst = 0, worstEdge = 0, mism = 0, tested = 0; const ds = [];
      for (let k = 0; k < 40000; k++) {
        const pc = [0, 1, 2].map(a => (box.lo[a] + rnd() * box.size[a]) - 0.5), pi = pc.map(v => (v + 0.5) * (N / Nc)), pf = pi.map((v, a) => v - body.lo[a] - 0.5);
        if (!pf.every((v, a) => v >= -0.5 && v <= body.size[a] - 0.5)) continue;
        const f = trilin(body.data, 1, body.size, 0, pf) / 255; tested++;
        for (const c of [0, 1, 2]) {
          const cur = trilin(combo, 4, [Nc, Nc, Nc], c, pc) >= 127.5 && f < 0.5, bk = trilin(baked, 4, [Nc, Nc, Nc], c, pc) >= 127.5;
          if (cur !== bk) { // the point's distance to the field's 0.5 level along the gradient (index voxels): |f - 0.5| / |grad f|, the gradient by central differences over one voxel
            const fAt = q => trilin(body.data, 1, body.size, 0, q) / 255, g = [0, 1, 2].map(a => { const u = pf.slice(), d = pf.slice(); u[a] += 0.5; d[a] -= 0.5; return fAt(u) - fAt(d); }), gl = Math.hypot(...g);
            const dist = Math.abs(f - 0.5) / Math.max(gl, 1e-3); mism++; ds.push(dist);
            if (trilin(combo, 4, [Nc, Nc, Nc], c, pc) >= 140) worst = Math.max(worst, dist); else worstEdge = Math.max(worstEdge, dist); // a point whose own tissue is a ramp (a tissue edge, class 128..139 here) is the edge case: the min of the bytes lowers a ramp
          }
          if (bk && f >= 0.5 + (N / Nc) / 6) throw new Error('baked tissue inside the cut at f ' + f); // no tissue deeper in the cut than one voxel of the combined grid
        }
      }
      expect(tested).toBeGreaterThan(5000); expect(mism).toBeGreaterThan(0); ds.sort((a, b) => a - b); console.log('cut 3D, grid', Nc, 'distance to the 0.5 level (index voxels): p50', ds[ds.length >> 1].toFixed(2), 'p90', ds[Math.floor(ds.length * 0.9)].toFixed(2), 'max in the tissue', worst.toFixed(2), 'max at a tissue edge', worstEdge.toFixed(2), 'mismatches', mism, 'of', tested * 3); expect(worst).toBeLessThanOrEqual(1.25 * N / Nc); // measured 1.14 index voxels on the same grid (the gradient is a one-voxel difference: its error is part of it); a tissue edge up to 2.05, logged above, not asserted // one voxel of the combined grid (two index voxels on the half grid)
    }
  });
  it('the alpha: never above the old one, and a lower bound of the distance to every surface of the baked volume (the whole-volume reference), inside the box', async () => {
    for (const [mask, setMask] of [[S3, S3], [0b011, S3], [0b101, 0b001]]) {
      const cls = mk(N, true), { dist, combo } = await comboOf(cls, N, mask), body = await ballSet(N, [16, 16, 14], 6, setMask);
      const box = partBakeBoxOf(body, [N, N, N], [N, N, N]), rgba = partBakeCrop(combo, [N, N, N], box, 4), old = rgba.slice();
      const r = partBakeCls({ rgba, c4: null, box, cdims: [N, N, N], idims: [N, N, N], chan, body, mask });
      const low = partBakeAlpha({ rgba, c4: null, box, cdims: [N, N, N], chan, mask, slots: r.slots });
      expect(low).toBeGreaterThan(0);
      // the reference: the exact distance bytes of the baked classification of the WHOLE volume, min over the shown slots (what a rebuild of the baked volume would give)
      const bakedAll = combo.slice(); for (let z = 0; z < box.size[2]; z++) for (let y = 0; y < box.size[1]; y++) for (let x = 0; x < box.size[0]; x++) { const vi = x + box.size[0] * (y + box.size[1] * z), gi = (box.lo[0] + x + N * (box.lo[1] + y + N * (box.lo[2] + z))) * 4; for (let c = 0; c < 4; c++) bakedAll[gi + c] = rgba[vi * 4 + c]; }
      const ref = new Uint8Array(N ** 3).fill(255);
      for (let s = 0; s < 3; s++) { if (!((mask >> s) & 1)) continue; const inside = new Uint8Array(N ** 3); for (let i = 0; i < N ** 3; i++) inside[i] = bakedAll[i * 4 + s] >= 128 ? 1 : 0; const d = euclideanDistanceBytes(inside, [N, N, N]); for (let i = 0; i < N ** 3; i++) if (d[i] < ref[i]) ref[i] = d[i]; }
      let checked = 0, shorter = 0;
      for (let z = 0; z < box.size[2]; z++) for (let y = 0; y < box.size[1]; y++) for (let x = 0; x < box.size[0]; x++) {
        const vi = x + box.size[0] * (y + box.size[1] * z), gi = box.lo[0] + x + N * (box.lo[1] + y + N * (box.lo[2] + z));
        expect(rgba[vi * 4 + 3]).toBeLessThanOrEqual(old[vi * 4 + 3]);
        expect(rgba[vi * 4 + 3], `mask ${mask} voxel ${x},${y},${z}`).toBeLessThanOrEqual(ref[gi]); checked++; if (rgba[vi * 4 + 3] < old[vi * 4 + 3]) shorter++;
      }
      expect(checked).toBeGreaterThan(500); expect(shorter).toBe(low);
      void dist;
    }
  });
  it('the alpha is capped by the distance to a box face that has volume beyond it, and not by a face on the volume\'s edge', async () => {
    const cls = mk(N, false), { combo } = await comboOf(cls, N, S3), body = await ballSet(N, [16, 16, 14], 6);
    const box = partBakeBoxOf(body, [N, N, N], [N, N, N]), rgba = partBakeCrop(combo, [N, N, N], box, 4);
    for (let i = 0; i < rgba.length / 4; i++) rgba[i * 4 + 3] = 255; // a huge old alpha everywhere: only the new bounds are left
    const r = partBakeCls({ rgba, c4: null, box, cdims: [N, N, N], idims: [N, N, N], chan, body });
    partBakeAlpha({ rgba, c4: null, box, cdims: [N, N, N], chan, mask: S3, slots: r.slots });
    const [bw, bh] = box.size; let atFace = 0;
    for (let z = 0; z < box.size[2]; z++) for (let y = 0; y < box.size[1]; y++) for (let x = 0; x < bw; x++) if (x === 0 || y === 0 || z === 0 || x === bw - 1 || y === bh - 1 || z === box.size[2] - 1) { expect(rgba[(x + bw * (y + bh * z)) * 4 + 3], 'a voxel on a face of the box').toBe(0); atFace++; }
    expect(atFace).toBeGreaterThan(100);
    const whole = { lo: [0, 0, 0], size: [N, N, N] }, all = combo.slice(); for (let i = 0; i < N ** 3; i++) all[i * 4 + 3] = 255;
    const r2 = partBakeCls({ rgba: all, c4: null, box: whole, cdims: [N, N, N], idims: [N, N, N], chan, body }); partBakeAlpha({ rgba: all, c4: null, box: whole, cdims: [N, N, N], chan, mask: S3, slots: r2.slots });
    expect(all[3]).toBeGreaterThan(0); // the corner of a box that is the whole volume: no face with anything beyond it, no cap
  });
  it('the creep-skip bits of the original stay valid for the baked bytes (the bake only lowers the classes and the alpha: a set bit stays set)', async () => {
    const cls = mk(N, true), { combo } = await comboOf(cls, N, S3), body = await ballSet(N, [16, 16, 14], 6);
    const box = partBakeBoxOf(body, [N, N, N], [N, N, N]), rgba = partBakeCrop(combo, [N, N, N], box, 4), baked = combo.slice();
    partBakeRun({ rgba, c4: null, box, cdims: [N, N, N], idims: [N, N, N], chan, body, mask: S3 });
    for (let z = 0; z < box.size[2]; z++) for (let y = 0; y < box.size[1]; y++) for (let x = 0; x < box.size[0]; x++) { const vi = x + box.size[0] * (y + box.size[1] * z), gi = (box.lo[0] + x + N * (box.lo[1] + y + N * (box.lo[2] + z))) * 4; for (let c = 0; c < 4; c++) baked[gi + c] = rgba[vi * 4 + c]; }
    const a = buildSkipOccupancy({ data: combo, cls4: null, dims: [N, N, N], chan, mask: S3 }), b = buildSkipOccupancy({ data: baked, cls4: null, dims: [N, N, N], chan, mask: S3 });
    let setA = 0, setB = 0; for (let i = 0; i < a.length; i++) { expect((a[i] & ~b[i]) >>> 0, 'a bit of the original that is not set in the baked bits').toBe(0); for (let k = 0; k < 32; k++) { setA += (a[i] >>> k) & 1; setB += (b[i] >>> k) & 1; } }
    expect(setA).toBeGreaterThan(0); expect(setB).toBeGreaterThanOrEqual(setA);
  });
  it('the fourth slot: its bytes are in the R8 texture (c4) and are baked and given the distance too', async () => {
    const cls = mk(N, false); // a fourth stored channel from a copy of the fat channel
    const body = await ballSet(N, [16, 16, 14], 6, 0b1000), n3 = N ** 3, c4 = new Uint8Array(n3); for (let i = 0; i < n3; i++) c4[i] = cls.data[i * 4 + 1];
    const combo = new Uint8Array(n3 * 4); for (let i = 0; i < n3; i++) { combo[i * 4] = cls.data[i * 4]; combo[i * 4 + 1] = cls.data[i * 4 + 1]; combo[i * 4 + 2] = cls.data[i * 4 + 2]; combo[i * 4 + 3] = 255; }
    const box = partBakeBoxOf(body, [N, N, N], [N, N, N]), rgba = partBakeCrop(combo, [N, N, N], box, 4), b4 = partBakeCrop(c4, [N, N, N], box, 1), o4 = b4.slice(), o = rgba.slice();
    const r = partBakeRun({ rgba, c4: b4, box, cdims: [N, N, N], idims: [N, N, N], chan: [0, 1, 2, 3], body, mask: 0b1000 });
    expect(r.slots).toBe(0b1000); expect(r.lowered).toBeGreaterThan(20); expect(r.alphaLowered).toBeGreaterThan(0);
    for (let i = 0; i < b4.length; i++) { expect(b4[i]).toBeLessThanOrEqual(o4[i]); for (let c = 0; c < 3; c++) expect(rgba[i * 4 + c]).toBe(o[i * 4 + c]); } // the RGB channels are not a baked slot's
    expect(partBakeCls({ rgba: o.slice(), c4: null, box, cdims: [N, N, N], idims: [N, N, N], chan: [0, 1, 2, 3], body }).lowered).toBe(0); // no R8 texture: that slot is skipped, never a crash
  });
  it('partBakeSlots: the slots with a field; a slot no part has (a = b = 0), without a channel or not in the mask is not baked', () => {
    const body = { a: [[1, 0, 0, 0], [0, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]], b: [[0, 1, 1, 1], [0, 0, 0, 0], [0, 1, 1, 1], [0, 1, 1, 1]] };
    expect(partBakeSlots(body, [0, 1, 2, -1], 15)).toBe(0b0101);
    expect(partBakeSlots(body, [0, 1, 2, 3], 0b0100)).toBe(0b0100);
  });
  it('the worker: its source text bakes what partBakeRun does, and the runner without a Worker is the same function', async () => {
    const cls = mk(N, false), { combo } = await comboOf(cls, N, S3), body = await ballSet(N, [16, 16, 14], 6), box = partBakeBoxOf(body, [N, N, N], [N, N, N]);
    const job = () => ({ rgba: partBakeCrop(combo, [N, N, N], box, 4), c4: null, box, cdims: [N, N, N], idims: [N, N, N], chan, body, mask: S3 });
    const want = partBakeRun(job()), out = [], ctx = { postMessage: m => out.push(m), console };
    vm.runInNewContext(partSetWorkerSource(), ctx); // partBakeRun of the worker's own scope (the job its message handler runs for a bake; as hidden-neighbour.test.js / thin-keep.test.js)
    expect(ctx.partBakeRun).not.toBe(partBakeRun); const r = ctx.partBakeRun(job());
    expect(out.length).toBe(0);
    expect(Array.from(new Uint8Array(r.rgba))).toEqual(Array.from(want.rgba)); expect(r.lowered).toBe(want.lowered); expect(r.alphaLowered).toBe(want.alphaLowered); expect(r.slots).toBe(want.slots);
    const runner = createPartSetRunner(); // no Worker here: the thread's own
    try { const got = await runner.bake(job()); expect(Array.from(got.rgba)).toEqual(Array.from(want.rgba)); expect(got.slots).toBe(want.slots); } finally { runner.dispose(); }
    await expect(runner.bake(job())).rejects.toThrow(/closed/);
  }, 60000);
  it('the creep-skip bits of the baked bytes (job.skip): the box\'s cells from the baked bytes, the rest from skipBase (none: zero); the worker\'s text makes the same', async () => {
    const cls = mk(N, true), { combo } = await comboOf(cls, N, S3), body = await ballSet(N, [16, 16, 14], 6), box = partBakeBoxOf(body, [N, N, N], [N, N, N]), dims = [N, N, N];
    const put = rgba => { const all = combo.slice(); for (let z = 0; z < box.size[2]; z++) for (let y = 0; y < box.size[1]; y++) for (let x = 0; x < box.size[0]; x++) { const vi = x + box.size[0] * (y + box.size[1] * z), gi = (box.lo[0] + x + N * (box.lo[1] + y + N * (box.lo[2] + z))) * 4; for (let c = 0; c < 4; c++) all[gi + c] = rgba[vi * 4 + c]; } return all; };
    const orig = buildSkipOccupancy({ data: combo, cls4: null, dims, chan, mask: S3 });
    // the body: the original's bits as the rest give the bits of the whole baked volume (the bake changes nothing outside the box)
    const job = (extra = {}) => ({ rgba: partBakeCrop(combo, dims, box, 4), c4: null, box, cdims: dims, idims: dims, chan, body, mask: S3, ...extra });
    const r = partBakeRun(job({ skip: true, skipBase: orig.slice() }));
    expect(Array.from(r.skip)).toEqual(Array.from(buildSkipOccupancy({ data: put(r.rgba), cls4: null, dims, chan, mask: S3 })));
    expect(partBakeRun(job()).skip).toBe(null); // not asked: none
    // a part (own): no rest given: the cells of the box from its bytes, zero elsewhere
    const own = partBakeRun(job({ own: true, skip: true })), whole = buildSkipOccupancy({ data: put(own.rgba), cls4: null, dims, chan, mask: S3 });
    const gs = Math.ceil(N / 4), bit = (b, x, y, z) => { const k = (x & 3) + 4 * (y & 3) + 16 * (z & 3), i = (((z >> 2) * gs + (y >> 2)) * gs + (x >> 2)) * 2 + (k >> 5); return (b[i] >>> (k & 31)) & 1; };
    let inSet = 0;
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const inside = [x, y, z].every((v, a) => v >= box.lo[a] && v + 1 <= box.lo[a] + box.size[a] - 1);
      expect(bit(own.skip, x, y, z)).toBe(inside ? bit(whole, x, y, z) : 0); if (inside) inSet += bit(own.skip, x, y, z);
    }
    expect(inSet).toBeGreaterThan(0);
    // the worker: the same bits from partBakeRun of its own source text (the skip helpers are defined in it)
    const out = [], ctx = { postMessage: m => out.push(m), console, performance };
    vm.runInNewContext(partSetWorkerSource(), ctx);
    expect(ctx.partBakeRun).not.toBe(partBakeRun);
    expect(Array.from(ctx.partBakeRun(job({ skip: true, skipBase: orig.slice() })).skip)).toEqual(Array.from(r.skip)); expect(out.length).toBe(0);
    const runner = createPartSetRunner(); // no Worker here: the thread's own
    try { const got = await runner.bake(job({ own: true, skip: true })); expect(Array.from(got.skip)).toEqual(Array.from(own.skip)); } finally { runner.dispose(); }
  }, 60000);
  it('the GPU tables of the baked body: every target\'s entry is empty (no colour, no hidden bits, no cut bit), the others and the source table stay; the any-hidden flags come from the copy', () => {
    const a = new Float32Array(256 * 4); a[1 * 4 + 3] = PV.PART_CUT_REGION_BIT | (3 << 8); a[2 * 4 + 3] = 3; a[3 * 4 + 3] = (1 << 8); const keep = a.slice(), out = new Float32Array(a.length);
    expect(bakeRegionLut(a, out, [0])).toBe(1); expect(out[1 * 4 + 3]).toBe(0); expect(out[2 * 4 + 3]).toBe(3); expect(out[3 * 4 + 3]).toBe(1 << 8); expect(Array.from(a)).toEqual(Array.from(keep)); // the CPU table (the laser's rule) is not touched
    expect(bakeRegionAnyHidden(out, 3)).toBe(1); out[3 * 4 + 3] = 0; expect(bakeRegionAnyHidden(out, 3)).toBe(0); expect(bakeRegionAnyHidden(a, 3)).toBe(1);
    const c = new Float32Array(1024 * 3); c[1 * 4 + 3] = 3; c[1024 + 1 * 4 + 3] = 3; c[1024 + 2 * 4 + 3] = 0; const co = new Float32Array(c.length);
    expect(bakeChildLut(c, co, [0])).toBe(1); expect(co[1 * 4 + 3]).toBe(0); expect(co[1024 + 1 * 4 + 3]).toBe(0); expect(c[1024 + 4 + 3]).toBe(3);
    expect(bakeChildAnyHidden(c, 2)).toBe(1); expect(bakeChildAnyHidden(co, 2)).toBe(0);
  });

  describe('すべて切り出す (every target at once)', () => {
    it('partBoundsAllOf gives, in one scan, the box partBoundsOf gives for each id', () => {
      const dims = [9, 7, 6], ids = new Uint8Array(9 * 7 * 6), he = [2, 1.5, 1];
      for (let i = 0; i < ids.length; i++) ids[i] = (i * 7 + (i >> 3)) % 11 < 3 ? ((i % 5) + 1) : 0;
      const all = PV.partBoundsAllOf(ids, dims, he, 2);
      expect(all.size).toBeGreaterThan(1);
      for (let id = 1; id < 256; id++) { const one = partBoundsOf(ids, dims, id, he, 2); if (!one) { expect(all.has(id)).toBe(false); continue; } expect(all.get(id)).toEqual(one); }
      expect(PV.partBoundsAllOf(null, dims, he).size).toBe(0);
    });
    it('the spread distance grows with the distance from the body\'s centre and with the part\'s own size, and is never less than PART_OUT_M', () => {
      expect(PV.partSpreadDist(0, 0)).toBe(PART_OUT_M);
      expect(PV.partSpreadDist(0.2, 0)).toBeGreaterThan(PV.partSpreadDist(0.1, 0));
      expect(PV.partSpreadDist(0.1, 0.05)).toBeGreaterThan(PV.partSpreadDist(0.1, 0));
      expect(PV.partSpreadDist(0.1, 0)).toBeCloseTo(PART_OUT_M + PV.PART_SPREAD_K * 0.1, 9);
    });
    it('the texts: 切り出す ones exist in both languages; the menu has the button beside すべて元に戻す, disabled while busy or when nothing is left to cut', () => {
      expect(PART_TEXT.ja.cutAll).toBe('すべて切り出す'); expect(PART_TEXT.en.cutAll).toBeTruthy();
      expect(src).toContain('btn(PART_ALL_X,18,PART_ALL_W,dm.text.all,false,()=>partAllPress(),{size:24,disabled:!dm.canAll||dm.busy})');
      expect(src).toContain('partAllPress=()=>{void partDetachAll()};');
    });
    it('partDetachAll: the same targets as the ring (list positions < 255, regions and children), no upper number, ONE set of fields for all of them (partApply once), shown together, the log has its start and its end', () => {
      const d = src.slice(src.indexOf('   const partAllTargets='), src.indexOf('   partDispose=()=>{'));
      expect(d).toContain("if(i<255)t.push({kind:'region'"); expect(d).toContain("if(j<255)t.push({kind:'child'");
      expect(d).toContain("!parts.some(q=>partSame(q.target,tg))");
      expect(d.match(/partApply\(/g)).toHaveLength(1);
      expect(d.match(/partFieldCodesAsync\(/g)).toHaveLength(1);
      expect(d).toContain('partBoundsAllOf(idsOf.region');
      expect(d).not.toMatch(/MAX_|\.slice\(0,\s*\d|length>\d+\)/);
      expect(d).toContain('partSpreadDist(rr,');
      expect(d.indexOf("partLogEv('cutStart','partDetachAll n='")).toBeGreaterThan(-1);
      expect(d.indexOf("partLogEv('cutStart'")).toBeLessThan(d.indexOf("partLogEv(wait?'waitAll':'shownAll'")); // they wait together (tests/unit/vr-part-wait.test.js) or are shown together
      expect(d).toContain("partLogEv('cutAllDone'");
      expect(d).toContain('if(pair?.on||pairLoading)'); expect(d).toContain('if(partBusy)');
      expect(d).toContain('partBusy=false;partCutEnd(cutInfo)');
    });
  });
});

describe('the sections of the parts (each frame belongs to the body or to ONE part; only that holder is cut)', () => {
  it('PART_OWN has the part\'s own cutPlanes (not the body\'s array) beside planeCount / planeCut', () => {
    for (const k of ['cutPlanes', 'planeCount', 'planeCut']) expect(PART_OWN).toContain(k);
    expect(src).toContain('boxEntry:{value:1},cutPlanes:{value:Array.from({length:MAX_SECTION_PLANES},()=>new THREE.Vector4(1,0,0,PLANE_PARK_W))},planeCount:{value:0},planeCut:{value:0}');
  });
  it('partBoxHas: the box {c, h} in the part\'s space', () => {
    const box = { c: [1, 2, 3], h: [0.5, 1, 2] };
    expect(PV.partBoxHas({ x: 1, y: 2, z: 3 }, box)).toBe(true);
    expect(PV.partBoxHas({ x: 1.5, y: 3, z: 5 }, box)).toBe(true);
    for (const p of [{ x: 1.51, y: 2, z: 3 }, { x: 1, y: 3.01, z: 3 }, { x: 1, y: 2, z: -0.01 }]) expect(PV.partBoxHas(p, box)).toBe(false);
    // a frame clamped onto the face (up to rounding) is still inside: its holder does not flip
    expect(PV.partBoxHas({ x: 1.5 + PV.PART_BOX_EPS / 2, y: 2, z: 3 }, box)).toBe(true);
    expect(PV.partBoxHas({ x: 1, y: 2 - 1 - PV.PART_BOX_EPS / 2, z: 3 }, box)).toBe(true);
    expect(PV.partBoxHas({ x: 1.5 + PV.PART_BOX_EPS * 4, y: 2, z: 3 }, box)).toBe(false);
  });
  it('partScrollKeeps: a scroll never changes the holder, but a frame already lying in another holder\'s box still scrolls', () => {
    const A = { n: 'A' }, B = { n: 'B' };
    expect(PV.partScrollKeeps(A, A, A)).toBe(true); // inside its own box
    expect(PV.partScrollKeeps(null, null, null)).toBe(true);
    expect(PV.partScrollKeeps(A, A, B)).toBe(false); // would cross into another box
    expect(PV.partScrollKeeps(null, null, A)).toBe(false); // a body frame slides into a part's box
    expect(PV.partScrollKeeps(null, A, A)).toBe(true); // a body frame whose centre is already in A's box (a part cut out over it): the box test does not change, it scrolls
    expect(PV.partScrollKeeps(null, A, null)).toBe(true); // and out of it
    expect(PV.partScrollKeeps(null, A, B)).toBe(false); // but not into another part's box
    expect(PV.partScrollKeeps(undefined, undefined, null)).toBe(true);
  });
  it('partSectionHolderOf: one part\'s box holds the centre -> that part (over the body\'s box); none -> the body in its box, else the earlier holder; several -> the earlier holder', () => {
    const A = { n: 'A' }, B = { n: 'B' };
    expect(PV.partSectionHolderOf(null, true, 1, A)).toBe(A); // a part's box over the body's hole
    expect(PV.partSectionHolderOf(B, false, 1, A)).toBe(A);
    expect(PV.partSectionHolderOf(A, true, 0, null)).toBe(null); // only the body's box
    expect(PV.partSectionHolderOf(A, false, 0, null)).toBe(A); // in none: stays
    expect(PV.partSectionHolderOf(null, false, 0, null)).toBe(null);
    expect(PV.partSectionHolderOf(B, true, 2, A)).toBe(B); // touching parts: stays
    expect(PV.partSectionHolderOf(null, true, 2, A)).toBe(null);
    expect(PV.partSectionHolderOf(undefined, false, 0, null)).toBe(null);
  });
  it('partSectionStartOf: a new frame takes the part whose box holds it, else the body in its box, else the nearest centre', () => {
    const A = { n: 'A' }, B = { n: 'B' };
    expect(PV.partSectionStartOf(true, A, B)).toBe(A);
    expect(PV.partSectionStartOf(true, null, B)).toBe(null);
    expect(PV.partSectionStartOf(false, null, B)).toBe(B);
    expect(PV.partSectionStartOf(false, null, null)).toBe(null);
  });
  it('partSectionCount / partSectionPark: a holder with no frame has count 0 (no section code); one with frames covers up to its highest number and parks the numbers that are not its', () => {
    expect(PV.partSectionCount(0)).toBe(0);
    expect(PV.partSectionCount(0b1)).toBe(1);
    expect(PV.partSectionCount(0b100)).toBe(3);
    expect(PV.partSectionCount(1 << 9)).toBe(10);
    const mk = () => Array.from({ length: 10 }, (_, i) => ({ v: [i, i, i, i], set(x, y, z, w) { this.v = [x, y, z, w]; } }));
    const a = mk();
    expect(PV.partSectionPark(a, 0b101, 1e6)).toBe(3);
    expect(a[0].v).toEqual([0, 0, 0, 0]); expect(a[2].v).toEqual([2, 2, 2, 2]); // its own: untouched
    expect(a[1].v).toEqual([1, 0, 0, 1e6]); // not its: parked
    expect(a[3].v).toEqual([3, 3, 3, 3]); // above the count: never read
    const b = mk();
    expect(PV.partSectionPark(b, 0, 1e6)).toBe(0);
    expect(b.every((p, i) => p.v[0] === i)).toBe(true);
  });
  it('the frame loop writes a part\'s frame to that part (its own space, its own eye for the near side), parks the body\'s entry, and finishes the counts; nothing without a part', () => {
    const f = src.slice(src.indexOf('     if(parts.length){ // an earlier change: the holder of a frame'), src.indexOf('     const own=pOn&&planeOwnerPair(pl)'));
    expect(f).toContain('?partHolderNow(pl):planePart(pl);'); // judged again only when the frame has moved
    expect(f).toContain('pl.px=po.x;pl.py=po.y;pl.pz=po.z;pl.part=hq;');
    expect(f).toContain('hq.mesh.worldToLocal(tmpP);hq.mesh.worldToLocal(tmpQ)');
    expect(f).toContain('tmpEq.copy(head);hq.mesh.worldToLocal(tmpEq);');
    expect(f).toContain('if(settings.cut===2){if(pl.side<0)tmpN.negate()}else if(tmpN.dot(tmpEq)-tmpN.dot(tmpP)>0)tmpN.negate();'); // the body's rule for the sides
    expect(f).toContain('u.cutPlanes.value[n].set(1,0,0,PLANE_PARK_W);if(pOn)pairPl[n].set(1,0,0,PLANE_PARK_W);hq.u.cutPlanes.value[n].set(tmpN.x,tmpN.y,tmpN.z,tmpN.dot(tmpP));hq.secBits|=1<<n;if(pl.cut&&settings.cut)hq.secCut|=1<<n;');
    expect(f).toContain('n++;continue;');
    expect(src).toContain('for(const q of parts){q.secBits=0;q.secCut=0}');
    expect(src).toContain('if(parts.length)n=partSecFinish(n,bench.noSection);');
    const fin = src.slice(src.indexOf(' const partSecFinish=(n,off)=>{'), src.indexOf(' const tmpEq='));
    expect(fin).toContain('partSectionPark(u.cutPlanes.value,b,PLANE_PARK_W)');
    expect(fin).toContain('if(!b){if(u.planeCount.value)u.planeCount.value=0;'); // a part that holds none: count 0, no write per frame
    expect(fin).toContain('if(!planes[i].part)bodyN=i+1'); // the body's count: up to the last frame it holds
  });
  it('the holder is decided by the box the centre is in (no allocation per part, stops at the second box), a new / restored frame by partStartHolder; a scroll never changes it', () => {
    const h = src.slice(src.indexOf(' const partHolderNow=pl=>{'), src.indexOf(' const partStartHolder='));
    expect(h).toContain('if(++cnt>1)break');
    expect(h).toContain('partSectionHolderOf(planePart(pl),');
    expect(src.match(/pl\.part=partStartHolder\(pl\)/g).length).toBe(2); // addPlane, restoreSection
    const sc = src.slice(src.indexOf('const hOld=parts.length?partHolderNow(sp):null,ps='), src.indexOf('// frame: own colour; a glow band'));
    expect(sc).toContain('const hNew=partHolderNow(sp),own=planePart(sp);if(!partScrollKeeps(own,hOld,hNew))sp.obj.position.set(sx0,sy0,sz0);');
    expect(sc).toContain('else if(hNew!==own){sp.px=sp.obj.position.x;');
  });
  it('the clamp / snap of a frame held by a part goes into that part\'s box', () => {
    expect(src).toContain('const fq=partOfFrame(pos);if(fq)return intoPart(fn,pos,n,fq);');
    const ip = src.slice(src.indexOf(' const intoPart=(fn,pos,n,q)=>{'), src.indexOf(' // after the frame loop wrote the planes'));
    expect(ip).toContain('.sub(q.c)'); expect(ip).toContain('q.box.h'); expect(ip).toContain('.add(q.c)');
  });
  it('a part without a section keeps the noEvents program; one that holds a section is drawn by the section variant (combined; full while it compiles), baked or not', () => {
    expect(src).toContain("const partVariantKey=(u,np=0)=>{const k=!(u.distInCls.value>0&&u.useCls.value>0)||(settings.diag|0)?'full':np>0?'combined':'noEvents';return cls4On?k+'4':k};");
    const r = src.slice(src.indexOf('partRender=low=>{'), src.indexOf('partLogSnap=()=>{'));
    expect(r).toContain('if(q.u.planeCount.value>0){');
    expect(r).toContain('partVariantKey(unifs,1)');
    expect(r).toContain('q.nmats.rays[kns]:q.mats.rays[ks]');
    expect(r).toContain('q.nmats.vars[kns]:q.mats.vars[ks]');
    expect(src).toContain('kn=partVariantKey(unifs,q.u.planeCount.value)'); // nEnsure: the part's own variant
    expect(src).toContain('if(parts.some(q=>q.u.planeCount.value>0)&&!res.compiled.has(ks)&&!wanted.includes(ks))wanted.push(ks)'); // no extra compile without a part section
  });
  it('no new uniform and no section plane in the part block (a part\'s sections are the body\'s uniform names, per part)', () => {
    expect(PART_GLSL).not.toContain('cutPlanes');
    expect(PART_EXTRA).not.toContain('cutPlanes');
  });
  it('the laser, the points, the cards\' tissue, the section point and the markers read the part\'s own sections', () => {
    expect(src).toContain('marchClassificationHitInfo(o,d,vp.halfExt,vp.dims,vp.cls,chs,q.u.cutPlanes.value,q.u.planeCount.value,q.u.planeCut.value,rg[0],rg[1],sk)');
    const sp = src.slice(src.indexOf(' const sectionPointOf=c=>{'), src.indexOf(' // record the place a laser points at'));
    expect(sp).toContain('const hq=planePart(section.selected),u=hq?hq.u:material.uniforms,M=hq?hq.mesh:mesh');
    expect(sp).toContain('if(r&&hq&&!partBoxHas(r.point,hq.box))return null;');
    expect(src).toContain('if(hit.part)return classifiedAt(hit.point,vp.halfExt,vp.dims,vp.cls,chs,partSkipOf(hit.part));');
    expect(src).toContain('if(parts.length&&section.on&&section.selected&&planePart(section.selected))secPl=null;'); // no part plane is given to the markers (they would read it for the body\'s points too)
    expect(src).toContain("pl+='|P'+q.uid+'|'+q.u.planeCut.value;"); // the cards are judged again when a part's section moves
  });
});

describe('the frames a part holds go with it', () => {
  it('partPose carries them by the change of the part\'s matrix (new * old^-1), only for the parts that hold one, and rewrites nothing when the part did not move', () => {
    const pp = src.slice(src.indexOf('   partPose=()=>{'), src.indexOf('   partFrame=()=>{'));
    expect(pp).toContain('for(const pl of planes){const k=pl.part;if(k)k.carry=true}');
    expect(pp).toContain('const carry=q.carry===true;q.carry=false;if(carry)partCa.copy(q.mesh.matrix);');
    expect(pp).toContain('if(carry)partCarryFrames(q);');
    const cf = src.slice(src.indexOf(' const partCarryFrames=q=>{'), src.indexOf(' // after the frame loop wrote the planes'));
    expect(cf).toContain('if(still)return;');
    expect(cf).toContain('partCb.copy(partCa).invert().premultiply(q.mesh.matrix)');
    expect(cf).toContain('pl.part!==q||pl.obj.parent!==holder||draggedBy(pl,null)'); // a frame a hand holds follows that hand
    expect(cf).toContain('o.scale.setScalar(sc)');
  });
});

describe('the cut face (cap) of a part is only on the part\'s own tissue', async () => {
  const { shaderTemplate, preprocess } = await import('../helpers/glsl-preprocess.js');
  const t = shaderTemplate(src);
  it('both cap sites ask partCapVis after regionVis, before the child block, only under VRL_PART', () => {
    expect(src.match(/#ifdef VRL_PART\n {4}ci=partCapVis\(cp,ci\);/g)).toHaveLength(2);
    const i = src.indexOf('ci=partCapVis(cp,ci);');
    expect(src.lastIndexOf('ci=regionVis(cp,ci);', i)).toBeGreaterThan(i - 700);
    expect(src.indexOf('ci=childVis(cp,ci);', i)).toBeGreaterThan(i);
    expect(src.slice(i, src.indexOf('ci=childVis(cp,ci);', i))).not.toContain('ci=regionVis(');
  });
  it('partCapVis reads the part\'s own tests (not regionVis / childVis, which are defined before the block); the body (partKind 0) is untouched', () => {
    const f = PART_GLSL.slice(PART_GLSL.indexOf('int partCapVis('), PART_GLSL.indexOf('// ==== end of DETACHED PART'));
    expect(f).toContain('if(s<0||partKind==0)return s;');
    expect(f).toContain('if(regionHiddenAtP(tc,s))return -1;');
    expect(f).toContain('if(childHiddenAtP(tc,s))return -1;');
    expect(f).not.toMatch(/regionVis|childVis/);
    expect(PART_GLSL.indexOf('int partCapVis(')).toBeGreaterThan(PART_GLSL.indexOf('bool childHiddenAtP('));
  });
  it('compiled only with VRL_PART, and (the cap code being outside VRL_NO_EVENTS) not in the noEvents variant', () => {
    const base = ['VRL_REGIONS', 'VRL_CHILDREN'];
    expect(preprocess(t, new Set(base))).not.toContain('partCapVis');
    const full = preprocess(t, new Set([...base, 'VRL_PART']));
    expect(full.match(/ci=partCapVis\(cp,ci\);/g)).toHaveLength(2);
    expect(full).toContain('int partCapVis(vec3 p,int s){');
    const ne = preprocess(t, new Set([...base, 'VRL_PART', 'VRL_NO_GENERAL', 'VRL_NO_EVENTS', 'VRL_OPAQUE']));
    expect(ne).not.toContain('ci=partCapVis');
  });
});

describe('the frames a part held when it goes back into the body, and the other places that read the holder', () => {
  it('partFree hands the frames back first (partRehomeFrames): the holder is the body again, the same place seen from the body\'s box, inside it; a frame a hand holds only changes holder', () => {
    expect(src).toContain('const partFree=q=>{partWaitFree(q);partRehomeFrames(q);partHide(q);');
    const f = src.slice(src.indexOf(' const partRehomeFrames=q=>{'), src.indexOf(' // after the frame loop wrote the planes'));
    expect(f).toContain('if(pl.part!==q)continue;');
    expect(f).toContain('pl.part=null;');
    expect(f).toContain('if(pl.obj.parent!==holder||draggedBy(pl,null))continue;');
    expect(f).toContain('partLocalOf(q,o.position,tmpPv);o.quaternion.premultiply(tmpPq);');
    expect(f).toContain('snapPlaneCenterIntoBox(c,');
    expect(f).toContain('vrHalfExt');
    // every way a part leaves goes through partFree (restore one / all, the pair, a data switch, a failed cut)
    const rest = src.slice(src.indexOf('   const partRestoreOne=q=>{'), src.indexOf('   // an earlier change: すべて切り出す'));
    expect((rest.match(/partFree\(q\)/g) || []).length).toBe(2);
    expect(src).toContain("partRestoreAll(); // an earlier change: a part taken out and a pair are not shown together");
    expect(src).toContain('bakeDrop();partRestoreAll();partRunner?.dispose();');
  });
  it('a part\'s frame is parked in the partner\'s array too (as the body\'s own entry in the frame loop)', () => {
    expect(src).toContain('u.cutPlanes.value[n].set(1,0,0,PLANE_PARK_W);if(pOn)pairPl[n].set(1,0,0,PLANE_PARK_W);hq.u.cutPlanes.value[n].set(');
  });
  it('the HU line started on a part\'s section is drawn in that part\'s space (the voxels are shown there), chosen at the start only; the body when the part is gone', () => {
    expect(src).toContain('mesh:()=>huPart&&huPart.on&&!huPart.freed&&huPart.mesh.parent?huPart.mesh:mesh,');
    expect(src).toContain("if(!huLine.isDragging())huPart=src==='section'&&sh.part?sh.part:null;");
  });
});

describe('the slice fill / tint of a part is only on the part\'s own tissue', async () => {
  const { shaderTemplate, preprocess } = await import('../helpers/glsl-preprocess.js');
  const t = shaderTemplate(src);
  const sliceFns = (txt, fn) => txt.slice(txt.indexOf('vec4 ' + fn + '('), txt.indexOf('#define sliceColor(p,rd,ro) ' + fn));
  it('with VRL_PART both slice functions ask partCapVis (after regionVis, before childVis); the grey CT image path is not touched', () => {
    const r = sliceFns(preprocess(t, new Set(['VRL_REGIONS', 'VRL_PART'])), 'sliceColorR');
    expect(r.match(/partCapVis\(p,regionVis\(p,segmentIndexAt\(texCoord\(p\)\)\)\)/g)).toHaveLength(2);
    expect(r).toContain('return vec4(vec3(g),a);');
    const c = sliceFns(preprocess(t, new Set(['VRL_REGIONS', 'VRL_CHILDREN', 'VRL_PART'])), 'sliceColorC');
    expect(c.match(/childVis\(p,partCapVis\(p,CHILD_REG_VIS\(p,segmentIndexAt\(texCoord\(p\)\)\)\)\)/g)).toHaveLength(2);
    expect(c).toContain('return vec4(vec3(g),a);');
  });
  it('without VRL_PART the slice functions are the original lines (the body\'s programs and the other programs are unchanged)', () => {
    const x = sliceFns(preprocess(t, new Set(['VRL_REGIONS'])), 'sliceColorR');
    expect(x).not.toContain('partCapVis');
    expect(x).toContain('?regionVis(p,segmentIndexAt(texCoord(p))):-1;');
    const y = sliceFns(preprocess(t, new Set(['VRL_REGIONS', 'VRL_CHILDREN'])), 'sliceColorC');
    expect(y).not.toContain('partCapVis');
    expect(y).toContain('?childVis(p,CHILD_REG_VIS(p,segmentIndexAt(texCoord(p)))):-1;');
  });
  it('partCapVis is declared before the slice functions, and the body (partKind 0) keeps its value', () => {
    expect(PART_GLSL.includes('int partCapVis(vec3 p,int s){')).toBe(true);
    expect(src.indexOf('${PART_GLSL}')).toBeLessThan(src.indexOf('vec4 sliceColorR('));
    expect(PART_GLSL).toContain('if(s<0||partKind==0)return s;');
  });
});
