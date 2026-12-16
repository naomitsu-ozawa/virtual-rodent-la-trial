import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { mk } from '../helpers/segcut-rules.js';
import { plainScene, ordRay6, holderScene, sceneResult } from '../helpers/segcut-stage6.js';
import { shaderSource, expandShader } from '../helpers/glsl-preprocess-if.js';

// Stage 6: dedicated sections while a part is taken out. Pure-JavaScript mirrors of the rules in docs/vr-view.js (no GPU): the shader text is read for its lines, the rules are run on random rays and every
// difference is counted.
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const SEEDS = [1, 7, 2026, 31337, 99], PER = 11000, RAYS = SEEDS.length * PER; // 55000 rays per block
const cmp = (a, b) => JSON.stringify(a) === JSON.stringify(b) ? 0 : 1;

describe('1: a holder with no dedicated section keeps the ordinary sections of the program without dedicated sections (route a, the part programs)', () => {
  const run = (opt, seeds = SEEDS, per = PER) => {
    let rays = 0, bad = 0, discards = 0, caps = 0, dupes = 0, slices = 0;
    for (const seed of seeds) {
      const r = mk(seed);
      for (let i = 0; i < per; i++) {
        const sc = plainScene(r); rays++;
        const a = ordRay6(sc, 'before'), b = ordRay6(sc, 'now', opt);
        if (cmp(a, b)) bad++;
        if (a.discard) { discards++; continue; }
        if (a.capT >= 0) caps++; slices += a.slices.length;
        if (a.slices.some((s, k) => k > 0 && s[0] === a.slices[k - 1][0])) dupes++;
      }
    }
    return { rays, bad, discards, caps, dupes, slices };
  };
  it('start, end, cap, cap plane, discard and the slices (equal crossings twice, as the plane loop lists them) are the same on 55000 rays', () => {
    const x = run({});
    expect(x.rays).toBe(RAYS);
    expect(x.discards).toBeGreaterThan(300); expect(x.caps).toBeGreaterThan(5000); expect(x.slices).toBeGreaterThan(20000); expect(x.dupes).toBeGreaterThan(300);
    expect(x.bad).toBe(0);
  });
  it('the comparison can fail: equal crossings taken as one slice (the lane form of a holder with dedicated sections) differ', () => {
    const x = run({ dedupe: true }, [1, 7], 10000);
    expect(x.bad).toBeGreaterThan(50);
  });
  it('the shader text: the lanes of a part program are worked out under one uniform test; the take of an ordinary slice counts the lanes holding the value', () => {
    for (const set of [['VRL_REGIONS'], ['VRL_CHILDREN'], ['VRL_REGIONS', 'VRL_CHILDREN']]) {
      for (const extra of [['VRL_NO_GENERAL', 'VRL_OPAQUE'], []]) { // the combined-texture programs and the 'full' ones: both carry the form
        const t = expandShader(shaderSource(src), [...set, 'VRL_PART', ...extra]);
        expect(t, set.join() + extra.join()).toContain('if(segLaneG[0]!=0){\nsegLane(segLaneP[0],o,dir,sgLC.x,laA.x,laB.x,laN.x);');
        expect(t, set.join() + extra.join()).toContain('ordLeft=segLaneG[0]!=0?1.0:ordCount(ordHead);');
        expect(t, set.join() + extra.join()).toContain('if(d<c){sliceWhole=true;ordLeft-=1.0;if(ordLeft>0.5)return d;');
        expect(t.includes('float sliceT[SECTION_PLANES]'), 'the plane loop\'s list is gone').toBe(false);
      }
      // the part program without events (a holder with no section at all) keeps its text: none of the form
      {
        const t = expandShader(shaderSource(src), [...set, 'VRL_PART', 'VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_NO_EVENTS']);
        for (const w of ['segLaneG', 'segCutField', 'ordLeft', 'laneSlice']) expect(t.includes(w), set.join() + ' ' + w).toBe(false);
      }
      // the twin (VRL_SEGCUT without a part) has no gate and no counting: its text is the one of stage 5
      const tw = expandShader(shaderSource(src), [...set, 'VRL_SEGCUT', 'VRL_NO_GENERAL', 'VRL_OPAQUE']);
      expect(tw.includes('ordLeft') || tw.includes('if(segLaneG[0]!=0){')).toBe(false);
    }
  });
});

describe('2: a part is out and a dedicated section is on a holder: the picture rule on both routes (first kept sample, cap faces, exit)', () => {
  const run = (rule, opt, seeds = SEEDS, per = PER, sceneOpt = {}) => {
    let rays = 0, bad = 0, skipped = 0, hits = 0, caps = 0, cutSome = 0, both = 0;
    for (const seed of seeds) {
      const r = mk(seed);
      for (let i = 0; i < per; i++) {
        const sc = holderScene(r, sceneOpt); rays++;
        const ref = sceneResult(sc, 'ref'), x = sceneResult(sc, rule, opt);
        if (ref.some(v => v.bad)) { skipped++; continue; } // a sample within 1e-7 of a frame's plane: not compared
        const d = ref.map((v, h) => cmp({ ...v, bad: 0 }, { ...x[h], bad: 0 }));
        if (d[0] + d[1] > 0) bad++;
        for (const v of ref) { if (v.first >= 0) hits++; caps += v.caps.length; }
        if (ref.some(v => v.first >= 0 && v.last > v.first)) cutSome++;
        if (sc.frames.some(f => f.holder === 0) && sc.frames.some(f => f.holder === 1)) both++;
      }
    }
    return { rays, bad, skipped, hits, caps, cutSome, both };
  };
  const spread = x => { expect(x.rays).toBe(RAYS); expect(x.skipped).toBeLessThan(20); expect(x.hits).toBeGreaterThan(30000); expect(x.caps).toBeGreaterThan(2000); expect(x.cutSome).toBeGreaterThan(20000); expect(x.both).toBeGreaterThan(8000); };
  it('route a (the part programs): the same first kept sample, last kept sample and cap faces as the rule from the geometry, body and part, on 55000 rays', () => {
    const x = run('a'); spread(x); expect(x.bad).toBe(0);
  }, 60000);
  it('route b (the ordinary programs on the baked classification): the same, body and part, on 55000 rays', () => {
    const x = run('b'); spread(x); expect(x.bad).toBe(0);
  }, 60000);
  it('the comparison can fail: a frame cutting every segment of its holder (the target ignored) differs on both routes', () => {
    expect(run('a', { ignoreTarget: true }, [1, 7], 10000).bad).toBeGreaterThan(500);
    expect(run('b', { ignoreTarget: true }, [1, 7], 10000).bad).toBeGreaterThan(500);
  });
  it('the comparison can fail: a frame cutting the tissue of both holders (the holder ignored: the lanes of every frame) differs on both routes', () => {
    expect(run('a', { allFrames: true }, [1, 7], 10000).bad).toBeGreaterThan(500);
    expect(run('b', { allFrames: true }, [1, 7], 10000).bad).toBeGreaterThan(500);
  });
  it('the comparison can fail: the baked route reading the original classification (tissue of the other holder not left out) differs', () => {
    expect(run('b', { leak: true }, [1, 7], 10000).bad).toBeGreaterThan(500);
  });
  it('without any dedicated section every sample is decided as before (the tissue of the holder, nothing cut) on both routes, 55000 rays', () => {
    for (const rule of ['a', 'b']) { const x = run(rule, {}, SEEDS, PER, { noFrames: true }); expect(x.rays).toBe(RAYS); expect(x.hits).toBeGreaterThan(30000); expect(x.bad).toBe(0); }
  }, 60000);
});

describe('3: the host: every holder has its own dedicated-section uniforms, each frame; the routes while a part is out (the source of docs/vr-view.js)', () => {
  const has = (text, line) => expect(text, line).toContain(line);
  const declared = defs => new Set([...expandShader(shaderSource(src), defs).matchAll(/\buniform\s+(?:highp\s+|mediump\s+)?\w+\s+(\w+)/g)].map(m => m[1]));
  it('the uniforms the dedicated-section form reads are all made by segDedUniforms (the body in volumeUniforms, each part in ownOf), with a texture of the sampler\'s type for the two samplers', () => {
    const mk1 = src.slice(src.indexOf('const segDedUniforms='), src.indexOf('\n', src.indexOf('const segDedUniforms=')));
    const made = new Set([...mk1.matchAll(/(seg\w+):\{value/g)].map(m => m[1]));
    for (const set of [[], ['VRL_REGIONS'], ['VRL_CHILDREN'], ['VRL_REGIONS', 'VRL_CHILDREN']]) {
      const twin = declared([...set, 'VRL_SEGCUT', 'VRL_NO_GENERAL', 'VRL_OPAQUE']), plain = declared([...set, 'VRL_NO_GENERAL', 'VRL_OPAQUE']);
      const form = [...twin].filter(n => !plain.has(n));
      expect(form.length).toBeGreaterThan(8);
      for (const n of form) expect(made.has(n), set.join() + ' ' + n).toBe(true);
      const kidSet = set.includes('VRL_CHILDREN');
      if (kidSet) for (const n of ['segCutSkip', 'segCutSkipTex']) expect(twin.has(n), 'child program ' + set.join() + ' ' + n).toBe(true);
      if (set.length) {
        const part = declared([...set, 'VRL_PART', 'VRL_NO_GENERAL', 'VRL_OPAQUE']);
        for (const n of form) if (n !== 'segTermOn' && !(kidSet && (n === 'segCutSkip' || n === 'segCutSkipTex'))) expect(part.has(n), 'part program ' + set.join() + ' ' + n).toBe(true);
        if (kidSet) for (const n of ['segCutSkip', 'segCutSkipTex']) expect(part.has(n), 'part program with children keeps its sampler count: ' + n).toBe(false);
      }
    }
    has(mk1, 'segCutField:{value:field}'); has(mk1, 'segCutSkipTex:{value:skipDummy()}');
    has(src, 'limOn:{value:0},limTex:{value:null},...segDedUniforms(null)})');
    has(src, '...fieldOwn(),...segDedUniforms(dummyEdit)})');
    has(src, 'unifs=volumeUniforms(vd,full,settings);unifs.segCutField.value=dummyEdit;');
  });
  it('segCutTick does not stop the dedicated sections while a part is out: the old reason is gone, the per-holder tick takes over, one entry per holder', () => {
    expect(src.includes('not while a part is out')).toBe(false);
    has(src, 'if(parts.length){segCutPartsTick(u,vis);return}');
    has(src, 'const hs=[{q:null,hu:u,ded:[],on:false}];for(const q of parts)hs.push({q,hu:q.u,ded:[],on:false});');
    has(src, '(planes[i].part||null)===h.q)h.ded.push(i)');
    has(src, 'if(h.q){h.q.segOn=!!h.on;holderLanes(h.hu,h.ded,kidsM,h.on,slotOf)}');
    // a holder with no dedicated section is written too (segOrdN = its planes: the part programs carry the ordinary sections in the lanes)
    has(src, 'if(!on||!ded.length){segLanesSet(hu,[]);return}');
    has(src, 'hu.segCutMask.value=0;'); // no field of the cut side while a part is out
    has(src, 'if(scS.mgr||scS.tex||scS.upTex||scS.upKey)segCutDispose();');
  });
  it('the body: the twin programs only while the bake is bound and they are compiled; the bake is not bound without them and is unbound in one step when a section appears; neither route: the frame is parked (no cut), as without a part', () => {
    has(src, 'if(!segCut.twin||!material)return null;');
    has(src, 'segCut.twin=segCut.active; // no part: the twin draws the body whenever the dedicated state is applied');
    has(src, 'if(bound&&!twinOk){partBakeRelease();hold=true}');
    has(src, 'else if(!bound&&!twinOk)hold=true;');
    has(src, 'if(partBakeOn()){if(twinOk){twin=true;scS.ready=e}}');
    has(src, 'else if(!partBodyDraws(vk))pending=true;');
    has(src, 'for(const i of h.ded){u.planeCut.value&=~(1<<i);u.cutPlanes.value[i].set(1,0,0,PLANE_PARK_W)}');
    has(src, 'if(segCut.holdBake)return;');
    has(src, 'partBakeRelease=()=>{if(partRes?.bakeBound)bakeSet(false)};');
    // never linked on the spot while a part is out: only where the link is async, or warmed by the page
    has(src, '&&(!parts.length||parallelCompile(renderer))){');
    has(src, 'const e=scEnsure(vk,partBakeMade()||bound),twinOk=!e.failed&&e.compiled.has(vk);');
  });
  it('a part: its part programs carry the section; an ordinary program on its bake only in the dedicated-section form, in the defines of the flavours of partNm with VRL_SEGCUT last, compiled only where the link is async', () => {
    has(src, 'const sd=q.segOn?partSCDraw(q,kns):null,nbs=!q.segOn&&nOkS&&q.nmats&&!!pbBoundOf(q),nxs=q.segOn?null:partNDraw(q,kns);');
    has(src, "if(sd){if(low)q.rayMesh.material=sd.rays[kns];else q.mesh.material=sd.vars[kns]}");
    has(src, "defs={...definesOfKey(setKey),...(fl.startsWith('h')?{VRL_NOHIDE:''}:{}),...(bx?{VRL_CLSBOX:''}:{}),VRL_SEGCUT:''}");
    has(src, "if(!clsBoxFragment()||!parallelCompile(renderer))return;");
    has(src, "if(fl===''||fl==='h'){scEnsureE(scEntry(fl==='h'),kn,true);return}");
    has(src, 'const partDedHit=(q,o,d,vp,chs,rg,sk)=>{');
    has(src, 'const hi=q.segOn?partDedHit(q,o,d,vp,chs,rg,sk):marchClassificationHitInfo(');
    // the same defines, in the same order, as the body's twin (segCutMaterials) and the ordinary flavours (partNm): the programs are the same by their text
    has(src, "const vars=materialVariants(makeVolumeBase({...definesOfKey(set),...(nh?{VRL_NOHIDE:''}:{}),VRL_SEGCUT:''},u));");
  });
});
