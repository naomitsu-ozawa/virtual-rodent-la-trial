import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { mk } from '../helpers/segcut-rules.js';
import { mixedScene } from '../helpers/segcut-stage4.js';
import { ordRay5 } from '../helpers/segcut-stage5.js';
import { shaderSource, expandShader } from '../helpers/glsl-preprocess-if.js';

// Stage 5 of the single dedicated-section program. Each block: the rule before (written as the shader had it) against the rule now (written as the shader has it), on random rays; every difference is counted.
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const SEEDS = [1, 7, 2026, 31337, 99], PER = 12000, RAYS = SEEDS.length * PER; // 60000 rays

describe('1: the ordinary sections of a ray with dedicated planes, plane by plane (ordCross, ordSlice), the count per ray of the plane loop or below', () => {
  const cmp = (a, b) => JSON.stringify(a) === JSON.stringify(b) ? 0 : 1;
  const run = (opt, seeds = SEEDS, per = PER) => {
    let rays = 0, bad = 0, discards = 0, caps = 0, ties = 0, slices = 0, whole = 0, many = 0, ordN9 = 0, startMoved = 0, noSlice = 0;
    for (const seed of seeds) {
      const r = mk(seed);
      for (let i = 0; i < per; i++) {
        const sc = mixedScene(r); rays++;
        const a = ordRay5(sc, 'before'), b = ordRay5(sc, 'now', opt);
        if (cmp(a, b)) bad++;
        if (a.discard) { discards++; continue; }
        if (a.capT >= 0) caps++; if (a.t !== sc.t0) startMoved++; slices += a.slices.length; whole += a.slices.filter(x => x[1]).length; if (sc.sliceOpacity <= 0) noSlice++;
        if (a.slices.length >= 4) many++; if (sc.planes.filter(p => p.g === 0).length >= 7) ordN9++;
        const cs = sc.planes.filter(p => p.g === 0 && p.clip); if (cs.length > 1 && a.capPlane >= 0) ties++;
      }
    }
    return { rays, bad, discards, caps, ties, slices, whole, many, ordN9, startMoved, noSlice };
  };
  it('start, end, cap, cap plane, discard and the slices in order with the whole-slice flag are the same on 60000 rays (ordinary sections up to 9, up to 4 dedicated; equal planes, parallel planes, ordinary sections on dedicated planes, no slices at all included)', () => {
    const x = run({});
    expect(x.rays).toBe(RAYS);
    expect(x.discards).toBeGreaterThan(500); expect(x.caps).toBeGreaterThan(5000); expect(x.startMoved).toBeGreaterThan(5000); expect(x.slices).toBeGreaterThan(20000); expect(x.whole).toBeGreaterThan(8000); expect(x.many).toBeGreaterThan(400); expect(x.ordN9).toBeGreaterThan(3000); expect(x.ties).toBeGreaterThan(300); expect(x.noSlice).toBeGreaterThan(3000);
    expect(x.bad).toBe(0);
  });
  it('the comparison can fail: a cap that a crossing equal to the start replaces (>= instead of >) differs', () => {
    const x = run({ ge: true }, [1, 7], 10000);
    expect(x.bad).toBeGreaterThan(20);
  });
  it('the comparison can fail: lane slices that fall on an ordinary crossing are not taken out of the dedicated queue (the whole flag lost) differ', () => {
    const x = run({ noWhole: true }, [1, 7], 10000);
    expect(x.bad).toBeGreaterThan(50);
  });
  it('the shader text: ten static blocks of the two kinds under uniform tests, no array, no loop, no sort, the lane form of the program before is gone', () => {
    const DEFS = ['VRL_SEGCUT', 'VRL_NO_GENERAL', 'VRL_OPAQUE'];
    for (const set of [[], ['VRL_REGIONS'], ['VRL_CHILDREN'], ['VRL_REGIONS', 'VRL_CHILDREN']]) {
      const t = expandShader(shaderSource(src), [...DEFS, ...set]);
      for (const bad of ['crossT', 'sliceT', 'nSlice', 'nextSlice', 'wholeQ', 'ordLanes', 'ordKeep', 'ordHas']) expect(new RegExp('\\b' + bad + '(?!\\w)').test(t), set.join() + ' ' + bad).toBe(false);
      const main = t.slice(t.indexOf('void main(){'), t.indexOf('for(int iter=0;iter<4096;iter++){'));
      for (const m of main.matchAll(/for\(int (\w+)=0;\1<(\w+);/g)) expect(m[2], set.join()).toBe('4');
      for (let i = 0; i < 10; i++) {
        const c = ['ordA.x', 'ordA.y', 'ordA.z', 'ordA.w', 'ordB.x', 'ordB.y', 'ordB.z', 'ordB.w', 'ordC.x', 'ordC.y'][i];
        expect(main.includes(`if(segPlane[${i}]==0)${c}=ordCross(cutPlanes[${i}],(planeCut&${1 << i})!=0,${i},o,dir,t,endT,capT,capPlane);`), set.join() + ' cross ' + i).toBe(true);
        expect(main.includes(`if(segPlane[${i}]==0)${c}=ordSlice(${c},lo,hi,ls,lw);`), set.join() + ' slice ' + i).toBe(true);
        expect(main.includes(i === 0 ? 'if(planeCount>0){' : `if(planeCount>${i}){`), set.join() + ' guard ' + i).toBe(true);
      }
    }
    for (const line of [
      'vec4 ordA=vec4(1e30),ordB=vec4(1e30),ordC=vec4(1e30);float ordHead=1e30;',
      'float ordCross(vec4 pl,bool clip,int i,vec3 o,vec3 dir,inout float t,inout float endT,inout float capT,inout int capPlane){',
      ' if(!clip&&sliceOpacity<=0.0)return -1e30;',
      '  if(clip){if(slope>0.0){if(cr>t){t=cr;capT=cr;capPlane=i;}}else endT=min(endT,cr);}',
      ' if(clip&&side<0.0)discard;',
      'float ordSlice(float cr,float lo,float hi,vec4 ls,inout bvec4 lw){',
      ' return ((cr>=lo&&cr<=hi)||any(e))?cr:1e30;',
      'float lo=max(t,dlT)-1e-5,hi=min(endT,dlE)+1e-5;bvec4 lw=bvec4(false);',
      'if(d<c){sliceWhole=true;ordHead=ordAfter(d);return d;}',
    ]) expect(src, line).toContain(line);
  });
});
