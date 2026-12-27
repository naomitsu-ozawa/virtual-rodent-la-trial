import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { shaderTemplate, preprocess } from '../helpers/glsl-preprocess.js';
import { segCutFieldBytes, segCutMultiBytes, createSegCutField, SEGCUT_KIDS_MULTI_MAX_VOXELS, segCutMultiFits, segCutFieldKey, segCutTexUsable, segCutNeedsRequest, segCutAcceptAnswer, segCutFieldPhase } from '../../docs/vr-segcut-field.js';

// the per-slot fields of the fixed-size selective-section program (several presets with a plane of their own, no child index): the bytes, the manager that feeds / asks for them, the shader text and the jump rule
const rnd = seed => () => (seed = (seed * 1103515245 + 12345) >>> 0) >>> 24;
const dims = [7, 6, 5], n = 7 * 6 * 5;
const dists = (k, seed) => Array.from({ length: k }, (_, j) => { const r = rnd(seed + j); return Uint8Array.from({ length: n }, () => r()); });

describe('segCutMultiBytes', () => {
  it('one channel: the bytes of the one-field formula without a child index', () => {
    const d = dists(3, 1);
    for (const g of [[], [d[0]], [d[0], d[2]]]) {
      const { out, pri } = segCutMultiBytes([g], dims);
      expect(pri).toBe(null);
      expect(out).toEqual(segCutFieldBytes(null, null, g, dims, {}));
    }
  });
  it('two channels: interleaved, stride 2, each the minimum of its own group (255 for an empty one); pri = channel 0', () => {
    const d = dists(3, 2), { out, pri } = segCutMultiBytes([[d[1], d[2]], [d[0], d[2]]], dims);
    expect(out.length).toBe(n * 2);
    const a = segCutFieldBytes(null, null, [d[1], d[2]], dims, {}), b = segCutFieldBytes(null, null, [d[0], d[2]], dims, {});
    for (let i = 0; i < n; i++) { expect(out[i * 2]).toBe(a[i]); expect(out[i * 2 + 1]).toBe(b[i]); }
    expect(pri).toEqual(a);
    const e = segCutMultiBytes([[d[0]], []], dims);
    for (let i = 0; i < n; i++) expect(e.out[i * 2 + 1]).toBe(255);
  });
  it('three and four channels use stride 4; an unused channel stays 0 (no jump)', () => {
    const d = dists(4, 3), g = [[d[1], d[2], d[3]], [d[0], d[2], d[3]], [d[0], d[1], d[3]], [d[0], d[1], d[2]]];
    const four = segCutMultiBytes(g, dims), three = segCutMultiBytes(g.slice(0, 3), dims);
    expect(four.out.length).toBe(n * 4); expect(three.out.length).toBe(n * 4);
    for (let k = 0; k < 4; k++) { const ref = segCutFieldBytes(null, null, g[k], dims, {}); for (let i = 0; i < n; i++) expect(four.out[i * 4 + k]).toBe(ref[i]); }
    for (let i = 0; i < n; i++) { expect(three.out[i * 4 + 3]).toBe(0); expect(three.out[i * 4]).toBe(four.out[i * 4]); expect(three.out[i * 4 + 2]).toBe(four.out[i * 4 + 2]); }
  });
});

describe('createSegCutField with more slots', () => {
  const mk = (extra = {}) => {
    const posts = [], port = { gen: 1, ready: () => true, post: m => { posts.push(m); return true; } };
    const cls = { data: new Uint8Array(n * 3), C: 3 }, dist = { data: new Uint8Array(n * 3), C: 3 };
    const f = createSegCutField({ cls, dist, chan: [0, 1, 2, -1], dims, port, now: () => 0, budgetMs: 1, slabBytes: 1 << 20, ...extra });
    return { f, posts, builds: () => posts.filter(m => m.t === 'scbuild'), slabs: () => posts.filter(m => m.t === 'scslab').map(m => m.name) };
  };
  const run = (f, k = 10) => { for (let i = 0; i < k; i++) f.tick(); };
  it('one slot (or no slots): the message and the feed are those of the one-field build', () => {
    for (const slots of [0, [0], [0, 0]]) {
      const { f, builds, slabs } = mk();
      f.request(0b110, slots); run(f);
      expect(builds().length).toBe(1);
      expect(builds()[0].groups).toBe(undefined);
      expect(builds()[0].chans).toEqual([1, 2]);
      expect(slabs()).toEqual(['d1', 'd2']); // without a child index the class bytes are not needed (no P)
    }
  });
  it('more slots: the main slot\'s distance bytes are fed too, the build carries one group per channel (its shown slots but the slot itself)', () => {
    const { f, builds, slabs } = mk();
    f.request(0b110, [0, 2, 1]); run(f);
    expect(slabs()).toEqual(['d1', 'd2', 'd0']);
    expect(builds().length).toBe(1);
    expect(builds()[0].groups).toEqual([[1, 2], [0, 1], [0, 2], []]); // slot 0: slots 1, 2; slot 2: slots 0, 1; slot 1: slots 0, 2 (in the order of the request);: the all-cut channel, no shown slot but these
    expect(builds()[0].chans).toEqual([1, 2]);
    f.answer({ t: 'scfield', id: builds()[0].id, dims, buf: new Uint8Array(n * 4).buffer, pri: new Uint8Array(n).fill(7).buffer, ms: 1 });
    const r = f.tick();
    expect(r.layout).toEqual([0, 2, 1]); expect(r.cut).toBe(true); expect(r.mask).toBe(0b110); expect(r.bytes.length).toBe(n * 4); expect(r.pri[0]).toBe(7);
  });
  it('a request that adds slots after the build of one slot: only the main slot\'s bytes are fed in addition; a slot without a stored channel is left out', () => {
    const { f, builds, slabs } = mk();
    f.request(0b110, [0]); run(f);
    f.answer({ t: 'scfield', id: builds()[0].id, dims, buf: new Uint8Array(n).buffer, ms: 1 });
    expect(f.tick().layout).toEqual([0]);
    f.request(0b110, [0, 1, 3]); run(f);
    expect(slabs()).toEqual(['d1', 'd2', 'd0']);
    expect(builds()[1].groups).toEqual([[1, 2], [0, 2], [2]]); // + the all-cut channel (slot 2: shown, none of 0, 1)
  });
  it('with a child index the extra slots get a field of their own too: their class bytes are fed (their P), each channel names its class input', () => {
    const { f, builds, slabs } = mk({ kidsRg: new Uint8Array(n * 2) });
    f.request(0b110, [0, 1]); run(f);
    expect(slabs()).toEqual(['c0', 'kids', 'd1', 'd2', 'd0', 'c1']);
    expect(builds()[0].groups).toEqual([[1, 2], [0, 2], [2]]); expect(builds()[0].kids).toBe(true); expect(builds()[0].ps).toEqual([['c0', 'c1'], ['c0', 'c1'], ['c0', 'c1']]); // every channel (the all-cut one too) takes the P of both
    f.answer({ t: 'scfield', id: builds()[0].id, dims, buf: new Uint8Array(n * 4).buffer, /* 3 channels: stride 4 */ pri: new Uint8Array(n).buffer, skip: new Uint8Array(n).fill(9).buffer, ms: 1 });
    const r = f.tick(); expect(r.layout).toEqual([0, 1]); expect(r.cut).toBe(true); expect(r.skip[0]).toBe(9);
    f.request(0b110, [0, 1, 2]); run(f); // only the new slot's class bytes are added
    expect(slabs().slice(6)).toEqual(['c2']); const l3 = ['c0', 'c1', 'c2']; expect(builds().at(-1).ps).toEqual([l3, l3, l3, l3]);
  });
  it('pMask names the slots whose P goes into every field (the slots with a section whose children the shader keeps): their class bytes only, the same list in p, in each channel and in the all-cut one', () => {
    const { f, builds, slabs } = mk({ kidsRg: new Uint8Array(n * 2) });
    f.request(0b110, [0, 1], null, 0b10); run(f); // slot 1 keeps its children, slot 0 does not
    expect(slabs()).toEqual(['kids', 'd1', 'd2', 'd0', 'c1']);
    expect(builds()[0].p).toEqual(['c1']); expect(builds()[0].ps).toEqual([['c1'], ['c1'], ['c1']]);
    f.answer({ t: 'scfield', id: builds()[0].id, dims, buf: new Uint8Array(n * 4).buffer, pri: new Uint8Array(n).buffer, skip: new Uint8Array(n).buffer, ms: 1 });
    expect(f.tick().cut).toBe(true);
    f.request(0b110, [1, 0], null, 0); run(f); // no slot keeps children: no P at all (no class bytes more)
    expect(slabs().length).toBe(5); expect(builds().at(-1).p).toEqual([]); expect(builds().at(-1).ps).toEqual([[], [], []]);
    f.answer({ t: 'scfield', id: builds().at(-1).id, dims, buf: new Uint8Array(n * 4).buffer, pri: new Uint8Array(n).buffer, skip: new Uint8Array(n).buffer, ms: 1 }); f.tick();
    f.request(0b110, [0], null, 0b11); run(f); // a one-field build (one slot) still takes the P of every slot in pMask
    expect(slabs().slice(5)).toEqual(['c0']); expect(builds().at(-1).p).toEqual(['c0', 'c1']);
    f.answer({ t: 'scfield', id: builds().at(-1).id, dims, buf: new Uint8Array(n).buffer, skip: new Uint8Array(n).buffer, ms: 1 }); f.tick();
    f.request(0b110, [0, 1]); run(f); // no pMask: the request's slots
    expect(builds().at(-1).ps).toEqual([['c0', 'c1'], ['c0', 'c1'], ['c0', 'c1']]);
  });
  it('a new main slot keeps the builder: no new scinit, only the inputs it lacks are sent (inputs by stored channel), the main slot goes with the request', () => {
    for (const kids of [false, true]) {
      const { f, posts, builds, slabs } = mk(kids ? { kidsRg: new Uint8Array(n * 2) } : {});
      f.request(0b110, [0]); run(f);
      f.answer({ t: 'scfield', id: builds()[0].id, dims, buf: new Uint8Array(n).buffer, skip: kids ? new Uint8Array(n).buffer : undefined, ms: 1 }); expect(f.tick().layout).toEqual([0]);
      const before = slabs().length;
      f.request(0b101, [1]); run(f);
      expect(posts.filter(m => m.t === 'scinit').length).toBe(1);
      expect(slabs().slice(before)).toEqual(kids ? ['c1', 'd0'] : ['d0']);
      expect(builds()[1].chans).toEqual([0, 2]); expect(builds()[1].p).toEqual(kids ? ['c1'] : ['c1']);
      f.answer({ t: 'scfield', id: builds()[1].id, dims, buf: new Uint8Array(n).buffer, skip: kids ? new Uint8Array(n).buffer : undefined, ms: 1 });
      const r = f.tick(); expect(r.layout).toEqual([1]); expect(r.mask).toBe(0b101);
      f.request(0b110, [0]); run(f); // back: nothing more to send
      expect(slabs().length).toBe(before + (kids ? 2 : 1)); expect(builds().length).toBe(3);
    }
  });
});

describe('createSegCutField with a child index on a grid above the voxel limit', () => {
  it('one field only (the main slot\'s), and the worker keeps only the inputs of the current build', () => {
    const big = [256, 256, 273], nb = big[0] * big[1] * big[2];
    expect(nb).toBeGreaterThan(SEGCUT_KIDS_MULTI_MAX_VOXELS); expect(segCutMultiFits(true, nb)).toBe(false); expect(segCutMultiFits(false, nb)).toBe(true); expect(segCutMultiFits(true, SEGCUT_KIDS_MULTI_MAX_VOXELS)).toBe(true);
    expect(segCutMultiFits(true, 256 * 256 * 256)).toBe(true); expect(segCutMultiFits(true, 256 * 256 * 272)).toBe(true); // a 256^3 grid (and a few more slices) keeps the per-slot field with child segments
    const posts = [], port = { gen: 1, ready: () => true, post: m => { posts.push(m); return true; } };
    const f = createSegCutField({ cls: { data: new Uint8Array(nb * 2), C: 2 }, dist: { data: new Uint8Array(nb * 2), C: 2 }, chan: [0, 1, -1, -1], kidsRg: new Uint8Array(nb), dims: big, port, now: () => 0, budgetMs: 1, slabBytes: 1 << 25 });
    const slabs = () => posts.filter(m => m.t === 'scslab' && m.at === 0).map(m => m.name), builds = () => posts.filter(m => m.t === 'scbuild');
    expect(f.multiOk).toBe(false);
    f.request(0b10, [0, 1]); for (let i = 0; i < 20; i++) f.tick();
    expect(slabs()).toEqual(['c0', 'kids', 'd1']); expect(builds()[0].groups).toBe(undefined);
    f.answer({ t: 'scfield', id: builds()[0].id, dims: big, buf: new Uint8Array(nb).buffer, skip: new Uint8Array(nb).buffer, ms: 1 });
    expect(f.tick().layout).toEqual([0]);
    f.request(0b01, [1]); for (let i = 0; i < 20; i++) f.tick();
    expect(posts.filter(m => m.t === 'scdrop').map(m => m.names)).toEqual([['c0', 'd1']]);
    expect(slabs().slice(3)).toEqual(['c1', 'd0']);
  });
});

// ---- the shader text (docs/vr-view.js is a WebXR file, not run in node) ----
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const count = (text, part) => text.split(part).length - 1;
describe('vr-view.js: the per-slot field program and the ray end of the fixed-size programs', () => {
  it('the program key and the define: only limit > 1 without a shared interval gets the M program', () => {
    expect(src).toContain("const segCutProgramKey=(set,nh,limit,shared,multi=false,map=false)=>set+(nh?'N':'')+(limit||'')+(shared?'S':'')+(multi?'M':'')+(map?'P':'');");
    expect(src).toContain("...(multi?{VRL_SEGCUT_MULTI:''}:{})");
    expect(src).toContain('multi=multi&&limit>1&&!shared;');
    expect(src).toContain("for(const [shared,multi,map] of [[false,false],...(limit>1?[[false,true]]:[]),...(nh&&!hides&&limit?[[false,false,true],...(limit>1?[[false,true,true]]:[])]:[])])"); // and the copies that read the pictures of the CT image, for the hide-free programs only
  });
  it('the shader reads the field per slot only with VRL_FIELD_SLOTS (fixed size, not shared; with or without children); every other program keeps its lines', () => {
    expect(src).toContain('#if defined(VRL_SEGCUT_MULTI)&&defined(VRL_SEGCUT_LIMIT)&&!defined(VRL_SHARED_INTERVAL)\n');
    expect(src).not.toContain('defined(VRL_SEGCUT)&&!defined(VRL_CHILDREN)'); // the creep skip of the cut side with children too
    expect(count(src, '#define VRL_FIELD_SLOTS')).toBe(1);
    expect(count(src, 'FCH scCb=min(FCH(lessThan(FCH(t),fS))+FCH(greaterThan(FCH(t),fE)),FCH(1.0))*fH;')).toBe(2); // both tight loops, per channel
    expect(count(src, 'bool scF=FCH_SUM(scCb)>0.5;')).toBe(2);
    expect(count(src, 'bool scA=segCutMask!=0&&(t<cutS||t>cutE);')).toBe(2);
    expect(count(src, 'bool cutSkip=segCutSkip>0&&scA;')).toBe(2); // the creep-skip bits describe the cut side of the main slot only
    expect(count(src, 'bool cutSkip=segCutSkip>0&&scF;')).toBe(2); // the other programs
    expect(count(src, 'bool scF=segCutMask!=0&&(t<cutS||t>cutE);')).toBe(2);
    expect(count(src, 'vec4 sft=texture(segCutField,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999)))*255.0;FCH sah=FCH(greaterThan(fS,FCH(t))),lim=sah*(1.8+clamp(fS-FCH(t),0.0,1e9)/jkA)+(1.0-sah)*1e9;dd=FCH_MAX(min(FCH(sft),lim)*scCb);')).toBe(2); // the texel once (the all-cut channel reads it too)
    expect(count(src, 'vec4 sfv=segCutMap*texture(segCutField,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999)))*255.0;')).toBe(2); // four planes keep the per-slot form
    expect(count(src, '.r*255.0;if(dd>=2.7&&cutS>t)dd=min(dd,1.8+(cutS-t)/jkA);')).toBe(2); // the one-field line, unchanged
    expect(count(src, 'chk=')).toBe(3); // the creep gate test counts it: no new assignment
  });
  it('the ray end: the fixed-size programs (SECTION_PLANES > 1) without a shared interval; the shared one keeps its own', () => {
    const a = src.indexOf('#if defined(VRL_SEGCUT_LIMIT)&&SECTION_PLANES>1'), shared = src.indexOf('#ifdef VRL_SHARED_INTERVAL\n // Advance only if no other visible slot'), els = src.indexOf('#else\n if(sgOn){float ts=1e30;');
    expect(shared).toBeGreaterThan(-1); expect(els).toBeGreaterThan(shared); expect(a).toBeGreaterThan(els); // inside the #else of the shared interval, after the start of the march
    const blk = src.slice(a, src.indexOf('#endif', a));
    expect(blk).toContain('if(((sgM>>s)&1)==0||((segCutKids>>s)&1)==1)allCut=false;else te=max(te,sgE[s]);');
    expect(blk).toContain('if(allCut&&te>-1e29&&te<1e29&&te+step<endT)endT=te+step;');
    expect(src.slice(els, a)).not.toContain('\n#endif');
    expect(src.slice(a, a + 900)).toMatch(/endT=te\+step;\}\n#endif\n#endif\n if\(sgOn\)\{int pi;/); // closes its own #if, then the #else; the cut face lines follow as before
  });
  it('the host: the decisions go through the tested helpers, the layout and the shown set are kept apart', () => {
    expect(src).toContain('segCutNeedsRequest({tex:stex,want:scS.want,base,fields})');
    expect(src).toContain('if(r&&(!segCutAcceptAnswer(r.tag.base,base)||r.tag.dgen!==scS.dgen)){scS.want=\'\';scS.wantSeq++}');
    expect(src).toContain('scS.mgr.request(other,fields,{');
    expect(src).toContain('if(segCut.limit>1&&!segCut.shared&&multiFit){for(let k=0;k<fieldSlots.length&&k<4;k++)fields.push(fieldSlots[k])}else if(slot>=0)fields.push(slot);');
    expect(src).toContain('distance:r.skip||r.pri||r.bytes');
    expect(src).toContain('segCut.multi=segCut.limit>1&&!segCut.shared&&chanN>=2;');
    expect(src).not.toContain('scS.texKey===key'); // nothing compares the texture with the full key (layout included) any more
  });
});

// ---- the field texture's state across frames (the host's tick, driven by the same helpers and a stub manager) ----
// The model follows segCutTick: ask when segCutNeedsRequest, take an answer only when segCutAcceptAnswer, say what segCutFieldPhase says. mgr.job = the request in flight (the newest one only, as createSegCutField).
const hostModel = () => {
  const st = { tex: null, want: '', wantBase: '', job: null, error: false, requests: [], adopted: [] };
  return {
    st,
    frame(base, fields) {
      const tex = st.tex;
      if (segCutNeedsRequest({ tex, want: st.want, base, fields })) { st.want = segCutFieldKey(base, fields); st.wantBase = base; st.job = { base, layout: fields }; st.requests.push(st.want); }
      return segCutFieldPhase({ error: st.error, usable: segCutTexUsable(st.tex, base) });
    },
    answer(base) { // the worker answers the job in flight, the frame after takes it
      const j = st.job; st.job = null; if (!j) return;
      if (!segCutAcceptAnswer(st.wantBase, base)) { st.want = ''; return; }
      st.tex = { base: j.base, layout: j.layout }; st.adopted.push(j.base + '|' + j.layout.join(''));
    },
  };
};
describe('the host keeps the field texture of the shown set while a build for another set / more channels is in flight', () => {
  it('first build, then nothing is asked for while the set and the slots stay', () => {
    const h = hostModel();
    expect(h.frame('1|6', [0])).toBe('preparing'); h.answer('1|6');
    for (let i = 0; i < 3; i++) expect(h.frame('1|6', [0])).toBe('ok');
    expect(h.st.requests).toEqual(['1|6|0']);
  });
  it('the shown set goes B -> B2 -> B before B2 is answered: the answer for B2 is dropped, the texture of B stays usable, no "preparing" at the return', () => {
    const h = hostModel();
    h.frame('1|2', [0]); h.answer('1|2');
    expect(h.frame('1|6', [0])).toBe('preparing'); // B2 asked for: the old texture is for another set
    expect(h.frame('1|2', [0])).toBe('ok'); // back to B: the texture of B is usable again
    h.answer('1|2'); // the answer that arrives is the one asked for B2 (st.wantBase = B2): it is not adopted
    expect(h.st.tex).toEqual({ base: '1|2', layout: [0] });
    for (let i = 0; i < 3; i++) expect(h.frame('1|2', [0])).toBe('ok');
    // the next change asks again (the dropped request must not leave `want` equal to the key of that change)
    expect(h.frame('1|6', [0])).toBe('preparing');
    expect(h.st.requests.at(-1)).toBe('1|6|0');
    expect(h.st.requests.length).toBe(3);
  });
  it('a slot with a plane is added (more channels): the texture of the set keeps drawing while the layout is built, then the layout is taken', () => {
    const h = hostModel();
    h.frame('1|6', [0]); h.answer('1|6');
    expect(h.frame('1|6', [0, 1])).toBe('ok'); expect(h.st.requests.at(-1)).toBe('1|6|01');
    expect(h.frame('1|6', [0, 1])).toBe('ok'); expect(h.st.requests.length).toBe(2); // asked once
    h.answer('1|6'); expect(h.st.tex.layout).toEqual([0, 1]);
    expect(h.frame('1|6', [0])).toBe('ok'); expect(h.st.requests.length).toBe(2); // the slot is dropped again: the texture still covers it, nothing is built
    expect(h.frame('1|6', [0, 1])).toBe('ok'); expect(h.st.requests.length).toBe(2);
  });
  it('a build for more channels that fails leaves the usable texture drawing; a build for a changed shown set that fails stays "failed"', () => {
    const h = hostModel();
    h.frame('1|6', [0]); h.answer('1|6');
    h.frame('1|6', [0, 1]); h.st.error = true; // the manager reports an error for the layout build
    expect(h.frame('1|6', [0, 1])).toBe('ok'); expect(h.frame('1|6', [0])).toBe('ok');
    expect(h.st.requests.length).toBe(2); // no new ask for the same key
    expect(h.frame('1|14', [0])).toBe('failed'); // the shown set changed: no texture for it and the manager is dead
    const g = hostModel(); g.frame('1|6', [0]); g.st.error = true; expect(g.frame('1|6', [0])).toBe('failed'); // the first build fails
  });
  it('a single slot behaves as the one-field code did: a key change asks, an answer for the current key is taken', () => {
    const h = hostModel();
    for (const base of ['1|2', '1|6', '1|14']) { expect(h.frame(base, [0])).toBe('preparing'); h.answer(base); expect(h.frame(base, [0])).toBe('ok'); }
    expect(h.st.adopted).toEqual(['1|2|0', '1|6|0', '1|14|0']);
  });
});

// ---- a CPU model of the per-slot jump rule (the lines of the shader above) on a line of voxels ----
// slots 0..3 have voxels at given positions; dist[s][x] = whole voxels to the nearest voxel of slot s (0 inside); the kept interval of a slot is [S[s], E[s]] (voxel units); a sample at x is cut for slot s outside it.
// field[X][x] = min over the other slots of dist[s][x] (a slot X with a field). The model takes dd = max over the cut slots with a field of min(field, 1.8 + (S - x) when S > x), and jumps (dd - 1.8) voxels from x.
describe('the jump of a sample on the cut side never passes a voxel that can be a hit', () => {
  const run = seed => {
    const r = rnd(seed), L = 120, vox = Array.from({ length: 4 }, () => new Set()), shown = [0, 1, 2, 3].filter(() => r() > 40);
    for (const s of shown) { const k = 2 + (r() % 4); for (let j = 0; j < k; j++) { const a = r() % L, w = 1 + (r() % 4); for (let x = a; x < Math.min(L, a + w); x++) vox[s].add(x); } }
    const dist = s => Array.from({ length: L }, (_, x) => { let b = 255; for (const v of vox[s]) b = Math.min(b, Math.abs(v - x)); return Math.min(255, b); });
    const D = shown.map(dist), S = [0, 1, 2, 3].map(() => -1e30), E = [0, 1, 2, 3].map(() => 1e30);
    for (const s of shown) if (r() > 60) { const a = r() % L, b = a + (r() % L); S[s] = a - 0.5; E[s] = b + 0.5; }
    const withField = [0, 1, 2, 3].filter(s => shown.includes(s) && r() > 80), cutAt = (s, x) => x < S[s] || x > E[s];
    const field = X => Array.from({ length: L }, (_, x) => { let b = 255; shown.forEach((s, i) => { if (s !== X) b = Math.min(b, D[i][x]); }); return b; });
    const F = Object.fromEntries(withField.map(X => [X, field(X)]));
    // the all-cut channel (two or three slots with a field): the minimum over the shown slots that are none of them; read where every one of them is cut, up to the nearest kept side ahead
    const FA = Array.from({ length: L }, (_, x) => { let b = 255; shown.forEach((s, i) => { if (!withField.includes(s)) b = Math.min(b, D[i][x]); }); return b; }), allOn = withField.length >= 2 && withField.length <= 3;
    let bad = 0, jumps = 0;
    for (let x = 0; x < L; x++) {
      let dd = 0, any = false;
      for (const X of withField) if (cutAt(X, x)) { any = true; let v = F[X][x]; if (S[X] > x) v = Math.min(v, 1.8 + (S[X] - x)); dd = Math.max(dd, v); }
      if (allOn && withField.every(X => cutAt(X, x))) { let v = FA[x]; for (const X of withField) if (S[X] > x) v = Math.min(v, 1.8 + (S[X] - x)); dd = Math.max(dd, v); allJ++; }
      if (!any || dd < 2.7) continue;
      const to = x + Math.max(1, Math.floor(dd - 1.8)); jumps++;
      for (let y = x + 1; y < Math.min(L, to); y++) for (const s of shown) if (!cutAt(s, y) && vox[s].has(y)) bad++; // a kept voxel passed
    }
    return { bad, jumps };
  };
  let allJ = 0;
  it('random lines: no kept voxel is skipped, and jumps do happen', () => {
    let jumps = 0;
    for (let seed = 1; seed <= 300; seed++) { const { bad, jumps: j } = run(seed); expect(bad, 'seed ' + seed).toBe(0); jumps += j; }
    expect(jumps).toBeGreaterThan(100); expect(allJ).toBeGreaterThan(50); // the all-cut channel was read
  });
  it('the ray end of the fixed-size programs: the plane arithmetic of the shader, then the same first hit with and without the cut', () => {
    // model of the ray's start: per slot with planes, [sgS, sgE] from the planes' crossings (the shader's loop); endT cut = max sgE + step when every shown slot has planes and no kept children
    const interval = (planes, o, dir) => { let a = -1e30, b = 1e30; for (const [n, w] of planes) { const side = n[0] * o[0] + n[1] * o[1] + n[2] * o[2] - w, slope = n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2]; if (Math.abs(slope) > 1e-8) { const cr = -side / slope; if (slope > 0) a = Math.max(a, cr); else b = Math.min(b, cr); } else if (side < 0) a = 1e30; } return [a, b]; };
    let cut = 0, same = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const r = rnd(seed), rf = () => r() / 255, step = 0.05, T = 4, o = [0, 0, 0], dir = [1, 0.3 * rf(), 0.2 * rf()];
      const shown = [0, 1, 2, 3].filter(() => rf() > 0.3), kids = [0, 1, 2, 3].map(() => rf() > 0.85);
      const planes = [0, 1, 2, 3].map(() => rf() > 0.25 ? Array.from({ length: 1 + (r() % 2) }, () => [[(rf() - 0.5) * 2, (rf() - 0.5) * 0.4, 0], (rf() - 0.3) * 3]) .map(([n, w]) => [n, w]) : []);
      const sg = planes.map(p => (p.length ? interval(p, o, dir) : [-1e30, 1e30]));
      const voxels = Array.from({ length: 4 }, () => new Set(Array.from({ length: 12 }, () => r() % Math.round(T / step)))); // sample indices that lie in a voxel of the slot
      const cutAt = (s, t) => planes[s].length > 0 && (t < sg[s][0] || t > sg[s][1]);
      const firstHit = endT => { for (let k = 0; ; k++) { const t = k * step; if (t > endT) return -1; for (const s of shown) if (voxels[s].has(k) && !cutAt(s, t)) return k; } };
      let endT = T, te = -1e30, all = shown.length > 0;
      for (const s of shown) { if (!planes[s].length || kids[s]) all = false; else te = Math.max(te, sg[s][1]); }
      if (all && te > -1e29 && te < 1e29 && te + step < endT) { endT = te + step; cut++; }
      expect(firstHit(endT), 'seed ' + seed).toBe(firstHit(T)); same++;
    }
    expect(cut).toBeGreaterThan(20); expect(same).toBe(300);
  });
});

// the march reads the field per channel (FCH = as many as the program has planes), the slot data once per ray (fS / fE / fH = one-hot dots of segCutMap's columns)
describe('the per-channel cut-side jump equals the per-slot one', () => {
  const tpl = shaderTemplate(src);
  const text = limit => preprocess(tpl, new Set(['VRL_SEGCUT', 'VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_NOHIDE', 'VRL_SEGCUT_MULTI', 'VRL_SEGCUT_LIMIT ' + limit, 'SECTION_PLANES ' + limit]));
  it('FCH is vec2 / vec3 for 2 / 3 planes (the slot data made once per ray, after the planes); four planes keep the per-slot lines', () => {
    for (const [n, v] of [[2, 'vec2'], [3, 'vec3']]) {
      const t = text(n);
      expect(t).toContain('#define FCH ' + v);
      expect(t.match(/#define FCH vec\d/g)).toHaveLength(1);
      expect(t).toContain('FCH fS=FCH(fS4),fE=FCH(fE4),fH=FCH(fH4);');
      expect(t.indexOf('bool sgOn=sgM!=0||sgK;')).toBeLessThan(t.indexOf('FCH fS=FCH(fS4)'));
    }
    const four = text(4); // VRL_FCH (a bare define, for #ifdef) only with FCH
    expect(four).not.toContain('#define FCH'); expect(four).not.toContain('#define VRL_FCH');
    expect(four).not.toContain('fS4'); expect(four).not.toContain('vec4 sft=');
    expect(four.split('vec4 sfv=segCutMap*texture(segCutField,').length - 1).toBe(2); expect(four.split('vec4 scCb=min(vec4(lessThan(vec4(t),sgS))').length - 1).toBe(2);
    for (const n of [2, 3]) { const t2 = text(n); expect(t2).toContain('#define VRL_FCH'); expect(t2).not.toContain('segCutMap*texture('); expect(t2.split('vec4 sft=texture(segCutField,').length - 1).toBe(1); expect(t2.split('FCH scCb=').length - 1).toBe(1); } // one march (by runs), not two copies of the loop; the field per channel is read on its cut side
    expect(preprocess(tpl, new Set(['VRL_SEGCUT', 'VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_SEGCUT_LIMIT 2', 'SECTION_PLANES 2']))).not.toContain('FCH'); // the one-field program keeps its lines
  });
  // the shader's two forms in JS: per slot (before: segCutMap * texel, vec4 per slot) and per channel (now)
  const jkA = 0.667, BIG = 1e9;
  const perSlot = ({ t, sgS, sgE, has, map, tex }) => { // map[j] = the slot of channel j or -1
    let any = false, dd = 0;
    const sfvS = [0, 0, 0, 0];
    for (let j = 0; j < 4; j++) if (map[j] >= 0) sfvS[map[j]] = tex[j] * 255;
    for (let x = 0; x < 4; x++) {
      const cb = Math.min((t < sgS[x] ? 1 : 0) + (t > sgE[x] ? 1 : 0), 1) * has[x];
      if (cb > 0.5) any = true;
      const sah = sgS[x] > t ? 1 : 0, v = Math.min(sfvS[x], sah * (1.8 + Math.min(Math.max(sgS[x] - t, 0), 1e9) / jkA) + (1 - sah) * BIG) * cb;
      dd = Math.max(dd, v);
    }
    return { any, dd };
  };
  const perChannel = ({ t, sgS, sgE, has, map, tex }, N) => {
    let any = false, dd = 0;
    for (let j = 0; j < N; j++) {
      const x = map[j], fS = x >= 0 ? sgS[x] : 0, fE = x >= 0 ? sgE[x] : 0, fH = x >= 0 ? has[x] : 0;
      const cb = Math.min((t < fS ? 1 : 0) + (t > fE ? 1 : 0), 1) * fH;
      if (cb > 0.5) any = true;
      const sah = fS > t ? 1 : 0, v = Math.min(tex[j] * 255, sah * (1.8 + Math.min(Math.max(fS - t, 0), 1e9) / jkA) + (1 - sah) * BIG) * cb;
      dd = Math.max(dd, v);
    }
    return { any, dd };
  };
  const r = (seed => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)(17);
  const caseOf = (chans, N) => {
    const slots = [0, 1, 2, 3].sort(() => r() - 0.5).slice(0, chans), map = [-1, -1, -1, -1], has = [0, 0, 0, 0], sgS = [-1e30, -1e30, -1e30, -1e30], sgE = [1e30, 1e30, 1e30, 1e30];
    slots.forEach((x, j) => { map[j] = x; has[x] = r() < 0.9 ? 1 : 0; const a = r() * 10 - 2, b = a + r() * 8; sgS[x] = r() < 0.2 ? -1e30 : a; sgE[x] = r() < 0.2 ? 1e30 : b; });
    return { t: r() * 12 - 3, sgS, sgE, has, map, tex: [r(), r(), r(), r()], N };
  };
  it('as many channels as planes (every case the host makes): the same cut side (scF) and the same jump distance', () => {
    let cut = 0;
    for (const N of [2, 3, 4]) for (let i = 0; i < 3000; i++) {
      const c = caseOf(1 + Math.floor(r() * N), N), a = perSlot(c), b = perChannel(c, N);
      expect(b.any).toBe(a.any); expect(b.dd).toBe(a.dd); if (a.any) cut++;
    }
    expect(cut).toBeGreaterThan(2000);
  });
  it('a channel past FCH (a field built for more planes, still bound) is read as a slot without a field (has 0): exact, as the per-slot form with that slot without a field', () => {
    for (let i = 0; i < 2000; i++) {
      const c = caseOf(3 + Math.floor(r() * 2), 2), off = { ...c, has: c.has.slice() };
      for (let j = 2; j < 4; j++) if (c.map[j] >= 0) off.has[c.map[j]] = 0;
      const a = perSlot(off), b = perChannel(c, 2);
      expect(b.any).toBe(a.any); expect(b.dd).toBe(a.dd);
    }
  });
});

// the all-cut channel's bytes and its reading
describe('the all-cut channel (two or three slots with a field)', () => {
  it('segCutMultiBytes: a list of P fields for a channel gives their minimum (with the channel\'s group)', () => {
    const d = dists(4, 9), pa = d[0], pb = d[1], g = [[d[2]], [d[3]], [d[2], d[3]]];
    const { out } = segCutMultiBytes(g, dims, [pa, pb, [pa, pb]]);
    for (let i = 0; i < n; i++) expect(out[i * 4 + 2]).toBe(Math.min(pa[i], pb[i], d[2][i], d[3][i]));
    for (let i = 0; i < n; i++) { expect(out[i * 4]).toBe(Math.min(pa[i], d[2][i])); expect(out[i * 4 + 1]).toBe(Math.min(pb[i], d[3][i])); }
    const one = segCutMultiBytes([[], [d[2]], []], dims, [null, null, [pa]]); // a list of one: that P
    for (let i = 0; i < n; i++) expect(one.out[i * 4 + 2]).toBe(pa[i]);
  });
  it('four slots get no all-cut channel (no channel left); one slot neither', () => {
    const posts = [], port = { gen: 1, ready: () => true, post: m => { posts.push(m); return true; } };
    const f = createSegCutField({ cls: { data: new Uint8Array(n * 4), C: 4 }, dist: { data: new Uint8Array(n * 4), C: 4 }, chan: [0, 1, 2, 3], dims, port, now: () => 0, budgetMs: 1, slabBytes: 1 << 20 });
    f.request(0b1110, [0, 1, 2, 3]); for (let i = 0; i < 10; i++) f.tick();
    const b = posts.filter(m => m.t === 'scbuild'); expect(b[0].groups.length).toBe(4);
    f.answer({ t: 'scfield', id: b[0].id, dims, buf: new Uint8Array(n * 4).buffer, pri: new Uint8Array(n).buffer, ms: 1 });
    expect(f.tick().cut).toBe(false);
  });
  it('the shader: the per-channel programs read it where every slot with a field is cut, up to the nearest kept side; the host sets it only when every slot of the layout is safe and fits', () => {
    expect(src).toContain('uniform vec4 segCutAll;');
    expect(src).toContain('FCH fS=FCH(fS4),fE=FCH(fE4),fH=FCH(fH4);bool fAll=dot(segCutAll,vec4(1.0))>0.5;');
    expect(count(src, 'if(fAll&&FCH_SUM(scCb)>FCH_SUM(fH)-0.5)dd=max(dd,min(dot(sft,segCutAll),FCH_MIN(lim+(1.0-fH)*1e9)));')).toBe(2);
    expect(count(src, 'vec4 sft=texture(segCutField,clamp(tcO+tcD*t,vec3(0.0),vec3(0.999999)))*255.0;FCH sah=FCH(greaterThan(fS,FCH(t))),lim=sah*(1.8+clamp(fS-FCH(t),0.0,1e9)/jkA)+(1.0-sah)*1e9;dd=FCH_MAX(min(FCH(sft),lim)*scCb);')).toBe(2);
    expect(src).toContain('const ca=u.segCutAll.value;ca.set(0,0,0,0);if(drawMulti&&scS.tex&&scS.texCut&&drawLimit>=2&&drawLimit<=3){const lay=scS.texLayout;let ok=lay.length>=2&&lay.length<=drawLimit;for(const x of lay)if(!((safeHas>>x)&1))ok=false;if(ok)ca.setComponent(lay.length,1)}');
    expect(src).toContain('const nK=r.layout.length+(r.cut?1:0),nCh=nK<=1?1:nK===2?2:4;');
    expect(src).toContain('scS.texCut=!!r.cut;');
    expect(src).toContain('u.segCutAll={value:new THREE.Vector4()};');
    const four = preprocess(shaderTemplate(src), new Set(['VRL_SEGCUT', 'VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_NOHIDE', 'VRL_SEGCUT_MULTI', 'VRL_SEGCUT_LIMIT 4', 'SECTION_PLANES 4']));
    expect(four).not.toContain('fAll'); // four planes: the per-slot lines as before
    // every FCH_* macro wraps its argument: the programs pass expressions (an unwrapped v.x on min(a,b)*c reads c.x only: a vec2 where a float is needed, the program failed to link on the Quest)
    const macros = src.match(/#define FCH_[A-Z]+\(v\)[^\n]*/g);
    expect(macros.length).toBe(6);
    for (const m of macros) { expect(m, m).not.toMatch(/[^)]v\.[xyz]/); expect(m, m).toMatch(/\(v\)\.x/); }
  });
});
