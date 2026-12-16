import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { mk } from '../helpers/segcut-rules.js';
import { mixedScene, ordRay } from '../helpers/segcut-stage4.js';
import { shaderSource, expandShader } from '../helpers/glsl-preprocess-if.js';

// Stage 4 of the single dedicated-section program. Each block: the rule before (written as the shader had it) against the rule now (written as the shader has it), on random rays; every difference is counted.
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const SEEDS = [1, 7, 2026, 31337], PER = 15000, RAYS = SEEDS.length * PER; // 60000 rays

describe('1: the ordinary sections of a ray with dedicated planes: three groups of four lanes, no array, no sort', () => {
  const cmp = (a, b) => JSON.stringify(a) === JSON.stringify(b) ? 0 : 1;
  const run = (opt, seeds = SEEDS, per = PER) => {
    let rays = 0, bad = 0, discards = 0, caps = 0, ties = 0, slices = 0, whole = 0, many = 0, ordN9 = 0, startMoved = 0;
    for (const seed of seeds) {
      const r = mk(seed);
      for (let i = 0; i < per; i++) {
        const sc = mixedScene(r); rays++;
        const a = ordRay(sc, 'before'), b = ordRay(sc, 'after', opt);
        if (cmp(a, b)) bad++;
        if (a.discard) { discards++; continue; }
        if (a.capT >= 0) caps++; if (a.t !== sc.t0) startMoved++; slices += a.slices.length; whole += a.slices.filter(x => x[1]).length;
        if (a.slices.length >= 4) many++; if (sc.planes.filter(p => p.g === 0).length >= 7) ordN9++;
        const cs = sc.planes.filter(p => p.g === 0 && p.clip); if (cs.length > 1 && a.capPlane >= 0) ties++;
      }
    }
    return { rays, bad, discards, caps, ties, slices, whole, many, ordN9, startMoved };
  };
  it('start, end, cap, cap plane, discard and the slices in order with the whole-slice flag are the same on 60000 rays (ordinary sections up to 9, up to 4 dedicated; equal planes, parallel planes, ordinary sections on dedicated planes included)', () => {
    const x = run({});
    expect(x.rays).toBe(RAYS);
    expect(x.discards).toBeGreaterThan(500); expect(x.caps).toBeGreaterThan(5000); expect(x.startMoved).toBeGreaterThan(5000); expect(x.slices).toBeGreaterThan(20000); expect(x.whole).toBeGreaterThan(8000); expect(x.many).toBeGreaterThan(400); expect(x.ordN9).toBeGreaterThan(3000);
    expect(x.bad).toBe(0);
  });
  it('the comparison can fail: the last plane instead of the first one at a tie of the cap differs', () => {
    const x = run({ pick: 'last' }, [1, 7], 10000);
    expect(x.bad).toBeGreaterThan(100);
  });
  it('the comparison can fail: ordinary lanes that keep only the crossings inside the kept interval (a lane slice on another crossing is lost) differ', () => {
    const x = run({ keepWhole: false }, [1, 7], 10000);
    expect(x.bad).toBeGreaterThan(50);
  });
  it('the program has no per-ray array, loop or sort for the ordinary sections: the shader text', () => {
    const DEFS = ['VRL_SEGCUT', 'VRL_NO_GENERAL', 'VRL_OPAQUE'];
    for (const set of [[], ['VRL_REGIONS'], ['VRL_CHILDREN'], ['VRL_REGIONS', 'VRL_CHILDREN']]) {
      const t = expandShader(shaderSource(src), [...DEFS, ...set]);
      for (const bad of ['crossT', 'sliceT', 'nSlice', 'nextSlice', 'wholeQ', 'while(j>=0']) expect(new RegExp('\\b' + bad.replace(/[()>=]/g, '\\$&') + '(?!\\w)').test(t), set.join() + ' ' + bad).toBe(false);
      const main = t.slice(t.indexOf('void main(){'), t.indexOf('for(int iter=0;iter<4096;iter++){'));
      // the section precomputation of main: the only loops are the four slots' (s < 4) ones
      for (const m of main.matchAll(/for\(int (\w+)=0;\1<(\w+);/g)) expect(m[2], set.join()).toBe('4');
    }
    // stage 5: the lane form of this stage (ordLanes / ordKeep / ordHas, groups of four) is replaced by plane-by-plane blocks (vr-segcut-stage5.test.js holds their lines); what stays here is what the new form keeps
    for (const line of [
      'vec4 ordA=vec4(1e30),ordB=vec4(1e30),ordC=vec4(1e30);float ordHead=1e30;', // stage 4: vec4(-1e30) for the three
      'if(d<c){sliceWhole=true;ordHead=ordAfter(d);return d;}',
      'float lo=max(t,dlT)-1e-5,hi=min(endT,dlE)+1e-5;bvec4 lw=bvec4(false);', // stage 4: float lo=max(t,dlT),hi=min(endT,dlE); and the ordHas / ordKeep lines
      'float ordAfter(float d){',
    ]) expect(src, line).toContain(line);
    for (const gone of ['ordLanes(', 'ordKeep(', 'ordHas(']) expect(src.includes(gone), gone).toBe(false);
  });
  it('the programs without dedicated sections keep the plane loop and the sorted list', () => {
    for (const set of [[], ['VRL_REGIONS'], ['VRL_CHILDREN'], ['VRL_REGIONS', 'VRL_CHILDREN']]) {
      const t = expandShader(shaderSource(src), ['VRL_NO_GENERAL', 'VRL_OPAQUE', ...set]);
      expect(t.includes('crossT[i]=-1e30;bool clip=((planeCut>>i)&1)==1;'), set.join()).toBe(true);
      expect(t.includes('sliceT[j+1]=sliceT[j];j--;'), set.join()).toBe(true);
      expect(t.includes('ordLanes') || t.includes('ordA'), set.join()).toBe(false);
    }
  });
});

import { kidScene, kidRay, kidOld, kidNew, kidSamples, kidMarch, KIDVARIANTS } from '../helpers/segcut-stage4.js';
describe('2: the child planes\' test of a sample: the interval per ray, the plane test itself near its ends', () => {
  const run = (rule, seeds, per, eps = {}) => {
    let rays = 0, samples = 0, bad = 0, badRays = 0, marchBad = 0, marchRays = 0, firstKept = 0, capAccepted = 0; const st = { cut: 0, kept: 0, zone: 0 };
    for (const seed of seeds) {
      const r = mk(seed);
      for (let i = 0; i < per; i++) {
        const sc = kidScene(r); rays++; const Vr = KIDVARIANTS[sc.vr], Vs = KIDVARIANTS[sc.vs], ray = kidRay(sc.lanes, sc.o, sc.dir, Vr, eps), rs = mk(Math.floor(sc.seed * 4e9) + 1);
        let rb = false;
        for (const tt of kidSamples(sc, ray, rs)) for (let c = 1; c <= sc.kids; c++) { samples++; if (kidOld(ray, Vs, c, sc.o, sc.dir, tt) !== rule(ray, Vs, c, sc.o, sc.dir, tt, st)) { bad++; rb = true; } }
        if (rb) badRays++;
        const m1 = kidMarch(sc, ray, Vs, kidOld, mk(Math.floor(sc.seed * 1e9))), m2 = kidMarch(sc, ray, Vs, rule, mk(Math.floor(sc.seed * 1e9))); marchRays++;
        if (m1 !== m2) marchBad++; const x = JSON.parse(m1); if (x[1] >= 0) firstKept++; if (x[2]) capAccepted++;
      }
    }
    return { rays, samples, bad, badRays, marchBad, marchRays, firstKept, capAccepted, st };
  };
  it('every sample of 60000 rays (next to each crossing, along the march lattice, through a crossing on some rays) and the whole march (every candidate\'s decision, first kept sample, cut face, exit) are the same as the plane test per sample, in float32 and four evaluation orders', () => {
    const x = run(kidNew, [1, 7, 2026, 31337], 15000);
    expect(x.rays).toBe(60000); expect(x.samples).toBeGreaterThan(8e6);
    expect(x.st.zone).toBeGreaterThan(20000); expect(x.st.cut).toBeGreaterThan(1e6); expect(x.st.kept).toBeGreaterThan(1e6); // all three outcomes happen, the zone often enough next to a crossing
    expect(x.firstKept).toBeGreaterThan(20000); expect(x.capAccepted).toBeGreaterThan(2000);
    expect(x.bad).toBe(0); expect(x.marchBad).toBe(0);
  }, 300000);
  it('the comparison can fail: a margin one hundredth of the right one (and none) differs', () => {
    for (const scale of [0.01, 0]) {
      const x = run(kidNew, [1, 7], 6000, { scale });
      expect(x.bad, 'scale ' + scale).toBeGreaterThan(20);
    }
  }, 300000);
  it('the comparison can fail: the interval alone (the earlier attempt: no plane test near the ends) differs on many rays', () => {
    const intervalOnly = (ray, V, c, o, dir, tt) => { const g = 16 + c; let k = -1; for (let i = 0; i < 4; i++) if (ray.L[i].g === g) { k = i; break; } return k >= 0 && (tt < ray.kzS[k] || tt > ray.kzE[k]); };
    const x = run(intervalOnly, [1, 7], 6000);
    expect(x.badRays).toBeGreaterThan(1000);
  }, 300000);
  it('the shader has the lines the test writes: the zone width and the merged interval once per ray, the plane test as before near the ends, the position made there only', () => {
    for (const line of [
      'vec4 kzS=vec4(-1e30),kzE=vec4(1e30);float kzEps=3e38;',
      'return (abs(sl)>1e-8&&abs(sl)>=2.44e-4*b1)?4e-6*(b0+b1*abs(cr))/abs(sl)+4e-7*abs(cr):3e38;',
      'bool segKidCut(int c,float tt,vec3 o,vec3 dir){int g=16+c;',
      ' if(tt<kS-kzEps||tt>kE+kzEps)return true;',
      ' if(tt>kS+kzEps&&tt<kE-kzEps)return false;',
      ' vec3 pos=o+dir*tt;',
      ' return (segLaneG[0]==g&&dot(segLaneP[0].xyz,pos)-segLaneP[0].w<0.0)||(segLaneG[1]==g&&dot(segLaneP[1].xyz,pos)-segLaneP[1].w<0.0)||(segLaneG[2]==g&&dot(segLaneP[2].xyz,pos)-segLaneP[2].w<0.0)||(segLaneG[3]==g&&dot(segLaneP[3].xyz,pos)-segLaneP[3].w<0.0);}',
      'bool segCutKept(float kS,float kE,int s,float tt,vec3 tc,vec3 o,vec3 dir){',
      'cut=segKidCut(j,tt,o,dir);}',
      'kzS=vec4(laneMax(laA,equal(lg,ivec4(lg.x))),',
    ]) expect(src, line).toContain(line);
    expect(/segCutAt\([^)]*o\+dir\*/.test(src)).toBe(false);
  });
});
