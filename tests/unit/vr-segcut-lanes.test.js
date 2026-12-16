import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// The general dedicated-section program (VRL_SEGCUT without a limit) used to walk the planes: crossT[10] / sliceT[10] arrays, a sort per ray, a plane loop for the child test of every candidate sample.
// It now works the dedicated planes (4 at most) in four fixed lanes, once per ray (segLane, laneMax / laneMin, laneSlice in the fragment shader of vr-view.js), and a sample only compares intervals.
// OLD = the previous rule written as the shader had it (loops over the planes); LANE = the new one written as the shader has it. They are pure functions on one ray; every sample's cut / kept result, the first kept
// sample, the dedicated cut faces and the slice order must be the same, for every scene.

import { PREC, mk, dot3, posAt, oldRay, oldKidCut, oldCutAt, oldFace, oldSlices, segLane, laneMax, laneMin, oneHot, dot4, laneRay, laneKidCut, laneCutAt, laneFace, lanePairCut, laneOtherCut, laneSlice, laneInsert, laneSlices, unit, randomScene } from '../helpers/segcut-rules.js';

function compareRay(sc, lane = laneRay) {
  const { planes, o, dir, children, kidsMask, segCutMask } = sc, r = mk(Math.floor(sc.seed * 4e9));
  const A = oldRay(planes, o, dir, segCutMask), B = lane(planes, o, dir, segCutMask);
  let bad = 0;
  const same = (a, b) => (Object.is(a, b) || a === b); const tell = (a, b) => { if (!same(a, b)) bad++; };
  tell(A.sgM, B.sgM); tell(A.sgK, B.sgK); tell(A.sgKS, B.sgKS); tell(A.sgKE, B.sgKE); tell(A.sgKF, B.sgKF); tell(A.dlT, B.dlT); tell(A.dlE, B.dlE); tell(A.cutS, B.cutS); tell(A.cutE, B.cutE); tell(A.sgOn, B.sgOn);
  for (let s = 0; s < 4; s++) { tell(A.sgS[s], B.sgS[s]); tell(A.sgE[s], B.sgE[s]); }
  const t = sc.t, endT = sc.t + sc.len, step = sc.step;
  // every sample of the march: kept / cut, and the first kept one
  let firstA = -1, firstB = -1;
  for (let k = 0; k < 48; k++) {
    const tt = t + k * step, s = Math.floor(r() * 4), j = r() < 0.5 ? 0 : 1 + Math.floor(r() * 3), pos = posAt(o, dir, tt);
    if (!A.sgOn) continue; // the shader tests a sample only while sgOn
    const ca = oldCutAt(A, s, tt, pos, j, kidsMask, children), cb = laneCutAt(B, s, tt, pos, j, kidsMask, children);
    if (ca !== cb) bad++; if (!ca && firstA < 0) firstA = k; if (!cb && firstB < 0) firstB = k;
  }
  if (firstA !== firstB) bad++;
  // the same test at the sides of a crossing (the cut face / the slice: segCutAt at capT -+ dl)
  for (let q = 0; q < 6; q++) { const cr = A.crossT[Math.floor(r() * planes.length)], dl = 0.01 * step; if (!(Math.abs(cr) < 1e9)) continue; const s = Math.floor(r() * 4), j = Math.floor(r() * 4); for (const d of [-dl, 0, dl]) if (A.sgOn && oldCutAt(A, s, cr + d, posAt(o, dir, cr + d), j, kidsMask, children) !== laneCutAt(B, s, cr + d, posAt(o, dir, cr + d), j, kidsMask, children)) bad++; }
  // the dedicated cut faces in order (segFace chain)
  let ta = (r() < 0.5 ? t : -1e30), tb = ta;
  for (let n = 0; n < 6; n++) { const [fa, pa] = oldFace(A, ta), [fb, pb] = laneFace(B, tb); if (fa !== fb || pa !== pb) { bad++; break; } if (pa < 0) break; ta = fa + 0.01 * step; tb = ta; }
  // the slices in order
  const la = oldSlices(A, t, endT, o, dir), lb = laneSlices(B, t, endT, o, dir);
  if (la.length !== lb.length || la.some((v, i) => v !== lb[i])) bad++;
  return bad;
}

describe('general dedicated-section program: four fixed lanes = the plane loops', () => {
  it('every sample, the first kept sample, the cut faces and the slices are the same on 60000 rays', () => {
    let rays = 0, bad = 0, withOrd = 0, withKids = 0, withGrazing = 0, slices = 0;
    for (const seed of [1, 7, 2026]) {
      const r = mk(seed);
      for (let i = 0; i < 20000; i++) {
        const sc = randomScene(r); rays++; if (sc.planes.some(p => p.g === 0)) withOrd++; if (sc.children && sc.planes.some(p => p.g >= 16)) withKids++;
        if (sc.planes.some(p => Math.abs(dot3(p.n, sc.dir)) <= 1e-7)) withGrazing++;
        const x = compareRay(sc); if (x) bad++;
        slices += oldSlices(oldRay(sc.planes, sc.o, sc.dir, sc.segCutMask), sc.t, sc.t + sc.len, sc.o, sc.dir).length;
      }
    }
    expect(rays).toBe(60000);
    expect(withOrd).toBeGreaterThan(10000); expect(withKids).toBeGreaterThan(10000); expect(withGrazing).toBeGreaterThan(5000); expect(slices).toBeGreaterThan(10000); // the scenes do exercise the cases
    expect(bad).toBe(0);
  });

  it('the comparison can fail: a lane rule that drops the child planes differs on many rays', () => {
    const broken = (planes, o, dir, m) => { const b = laneRay(planes, o, dir, m); b.sgKS = -1e30; b.sgKE = 1e30; return b; };
    const r = mk(5); let bad = 0;
    for (let i = 0; i < 4000; i++) if (compareRay(randomScene(r), broken)) bad++;
    expect(bad).toBeGreaterThan(100);
  });

  it('the shader has the lane rules the test writes (the lines are the same expressions)', () => {
    const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
    for (const line of [
      'cr=hit?-side/slope:-1e30;en=hit&&slope>0.0;',
      'a=hit?(slope>0.0?cr:-1e30):(side<0.0?1e30:-1e30);b=hit&&slope<=0.0?cr:1e30;',
      'float laneMax(vec4 v,bvec4 m){vec4 w=mix(vec4(-1e30),v,m);return max(max(w.x,w.y),max(w.z,w.w));}',
      'float laneMin(vec4 v,bvec4 m){vec4 w=mix(vec4(1e30),v,m);return min(min(w.x,w.y),min(w.z,w.w));}',
      'return segCutKept(dot(oh,sgS),dot(oh,sgE),s,tt,tc,o,dir);', // stage 4: was ...s,tt,tc,pos); // the one-hot read of the slot's interval (the per-sample test takes it from the chain: vr-segcut-stage3.test.js)
      'bool ko=tt<sgKS||tt>sgKE,kk=cut&&((segCutKids>>s)&1)==1;',
      'int g=16+c;',
      'return dot(pj.xyz,o)-pj.w+sl*cr<-1e-5*abs(sl)||(abs(sl)<=1e-8&&dot(pj.xyz,o)-pj.w<0.0);',
      'return (g!=0&&cr>=lo-1e-5&&cr<=hi+1e-5)?cr:1e30;',
      'if((sgLE&1)!=0&&sgLC.x>tmin&&sgLC.x<best){best=sgLC.x;pi=segLaneI[0];}',
      'sgK=any(mk);sgKS=laneMax(laA,mk);sgKE=laneMin(laB,mk);sgKF=laneMin(laA,mk);',
      'dlT=laneMax(laA,md);dlE=laneMin(laB,md);',
    ]) expect(src, line).toContain(line);
  });
});
