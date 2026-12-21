import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { shaderTemplate, preprocess } from '../helpers/glsl-preprocess.js';

// Execute the production scheduling, promotion and alpha guards. The two
// sampling stubs stand in only for texture classification and lighting.
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const packed = preprocess(shaderTemplate(src), ['VRL_SEGCUT', 'VRL_CHILDREN', 'VRL_NOHIDE', 'VRL_NO_GENERAL', 'VRL_OPAQUE']);
const head = '}else{\nfor(int iter=0;iter<4096;iter++){\nif(t>endT||acc.a>ACC_STOP)break;\niters++;';
const a = packed.indexOf(head), b = packed.indexOf('bool scF=segCutMask!=0', a);
const last = packed.indexOf('while(HAS_SLICE&&acc.a<=ACC_STOP){');
assert(a >= 0 && b > a && last > b);

function reduce(s) {
  return s.replace(/^#(?:define|undef).*$/gm, '')
    .replace(/\b(?:highp |VRL_MP )?(?:float|int|bool|vec4)\s+/g, 'let ')
    .replace(/\bHAS_SLICE\b/g, '(next < slices.length)')
    .replace(/\bSLICE_HEAD\b/g, 'slices[next].t')
    .replace(/\bTAKE_SLICE\b/g, 'slices[next++].t')
    .replace(/segSliceColor\(sliceAt,o,dir,0.01\*step,crossT\)/g, 'readSlice(sliceAt)')
    .replace(/acc=vec4\(acc\.rgb\+sc\.rgb\*contribution,acc\.a\+contribution\)/g, 'blend(sc.r,contribution)')
    .replace(/acc=vec4\(acc\.rgb\+lit\*contribution,acc\.a\+contribution\)/g, 'blend(found.r,contribution)')
    .replace(/clamp\(segA\[ci\]\.z,0\.03,1\.0\)/g, 'found.alpha')
    .replace(/\bVRL_EVENT_CAP_A\b/g, 'faceA');
}

let body = packed.slice(a + head.length, b);
const beginCap = body.indexOf('vec3 cp=o+dir*capT;float capAt=capT;');
const contribution = body.indexOf('VRL_MP float contribution=', beginCap);
assert(beginCap >= 0 && contribution > beginCap);
body = body.slice(0, beginCap) + `
  const capAt=capT, found=readCap(capAt);
  capT=-1;
  const ci=found.alpha>0 ? 0 : -1;
  if(ci>=0){
    const faceA=found.alpha;
` + body.slice(contribution);
const tail = packed.slice(last, packed.indexOf('if(diag==2)',last));
const run = Function('slices', 'ticks', 'cap', 'step', `
  const trace=[], acc={r:0,a:0}, ACC_STOP=0.95, endT=5, capOn=1, sliceOpacity=1, min=Math.min;
  let next=0, capT=cap?.t??-1, capPlane=0, sgNT=-1, sgNP=-1, previousT=0, lastIndex=-1, depth=null;
  const readSlice=t=>{trace.push('slice '+t);return slices.find(s=>s.t===t)};
  const readCap=t=>{trace.push('cap '+t);return cap};
  const depthMark=(t,c)=>{if(depth===null&&c>0.02)depth=t};
  const blend=(r,c)=>{acc.r+=r*c;acc.a+=c;};
  for(let t of ticks){
    if(t>endT||acc.a>ACC_STOP)break;
    ${reduce(body)}
    trace.push('sample '+t);
  }
  ${reduce(tail)}
  return {trace,r:acc.r,alpha:acc.a,depth};
`);

const near = { t:3, r:.25, a:.6 }, rear = { t:3.03, r:.95, a:.6 };
const face = { t:3, r:.3, alpha:1 };
const approx = (a,b)=>assert(Math.abs(a-b)<1e-12, `${a} does not match ${b}`);

describe('selective cut ray ordering', () => {
  it('holds a still-pending rear slice across a march step and retains tied CT before opaque cap', () => {
    const oldPhase = [2.995,3.031];
    const r=run([near,rear],oldPhase,face,.036);
    assert.deepEqual(r.trace,['slice 3','sample 2.995','cap 3']);
    approx(r.r,.27);assert.equal(r.depth,3);
  });
  it('visits the still-due rear slice after rejecting or painting a translucent cap', () => {
    const rejected=run([near,rear],[3.001],{...face,alpha:0},.036);
    assert.deepEqual(rejected.trace,['slice 3','cap 3','slice 3.03','sample 3.001']);
    approx(rejected.alpha,.84);assert.equal(rejected.depth,null);
    const transparent=run([near,rear],[3.001],{...face,alpha:.4},.036);
    assert.deepEqual(transparent.trace,['slice 3','cap 3','slice 3.03']);
    approx(transparent.r,.3348);approx(transparent.alpha,.904);assert.equal(transparent.depth,3);
  });
  it('preserves real cap depth when the cut shows CT-shaded fill without the CT image', () => {
    const r=run([{...near,a:.95},{...rear,a:.95}],[3.001],face,.036);
    assert.deepEqual(r.trace,['slice 3','cap 3']);
    assert.equal(r.depth,3);approx(r.r,.2525);
  });
  it('keeps a slice at the final drain even when a march jump never reaches it', () => {
    const r=run([rear],[2.9,5.1],null,.036);
    assert.deepEqual(r.trace,['sample 2.9','slice 3.03']);
    approx(r.alpha,.6);assert.equal(r.depth,null);
  });
});
