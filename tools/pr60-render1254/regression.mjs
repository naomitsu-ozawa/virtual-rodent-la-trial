import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const code=readFileSync(process.argv[2] ?? 0,'utf8');
const selection = code.match(/int hiddenRecoverySlot\(VRL_MP vec4 f,float tt,vec3 tc,vec3 p\)\{([\s\S]*?)\n\}/)?.[1];
assert.ok(selection, 'find shader helper');
assert.ok(code.includes('inside=hiddenRecoverySlot(f,mid,tcO+tcD*mid,o+dir*mid)>=0;'), 'bisection uses same predicate');
assert.ok(code.includes('int sb=hiddenRecoverySlot(f,hi,tb,o+dir*hi);'), 'final slot uses same predicate');
assert.ok(code.includes('if(needFourth||hitHid)'), 'recovery can reach fourth channel independently of original hit');
const noSectionTest = selection.replace(/#ifdef VRL_SEGCUT[\s\S]*?#endif/g, '');
const sectionTest = selection.replace(/^#(?:ifdef VRL_SEGCUT|endif)$/gm, '');
const compile = body => new Function('f', 'tt', 'tc', 'p', 'segCutAt', 'hideAt', body.replace(/for\(int s=/g, 'for(let s='));
const sec = compile(sectionTest), ordinary = compile(noSectionTest);

function classify(fn, values, cut, h, tt=0, tc='tc', p='p') {
  return fn(values, tt, tc, p, s => cut.includes(s), (tc,s) => h.includes(s));
}
assert.equal(classify(sec,[1,1,-1,-1],[0],[]),1, 'clipped front tissue must not replace lower kept tissue');
assert.equal(classify(sec,[1,1,1,1],[0,1,2],[]),3, 'supports all four visible slots');
assert.equal(classify(sec,[1,1,1,1],[0,1,2,3],[]),-1, 'all clipped produces no hit');
assert.equal(classify(sec,[1,-1,-1,-1],[0],[]),-1, 'clipped sole slot never reappears');
assert.equal(classify(sec,[1,1,1,1],[0],[1]),-1, 'hide first surviving slot, as the marcher does; no visibility bypass');
assert.equal(classify(sec,[1,1,1,1],[],[1]),0, 'hidden lower priority cannot remove kept first');
assert.equal(classify(sec,[0,1,1,1],[],[]),0, 'exact isosurface threshold is included');
assert.equal(classify(sec,[NaN,0,1,1],[],[]),1, 'use the same non-negative predicate as the marcher');
assert.equal(classify(ordinary,[1,1,1,1],[0,1,2,3],[]),0,'non-section variant same priority');
assert.equal(classify(ordinary,[1,1,1,1],[],[0]),-1,'non-section variant visibility unchanged');
// Exercise every combination of four classified, clipped and hidden slots.
const slots=[0,1,2,3], has=(mask,s)=>(mask&(1<<s))!==0;
for(let cls=0;cls<16;cls++)for(let clip=0;clip<16;clip++)for(let hidden=0;hidden<16;hidden++){
  const slot=slots.find(s=>has(cls,s)&&!has(clip,s));
  const plainSlot=slots.find(s=>has(cls,s));
  const f=slots.map(s=>has(cls,s)?1:-1);
  const cut=s=>has(clip,s), hide=(tc,s)=>has(hidden,s);
  assert.equal(sec(f,0,0,0,cut,hide),slot===undefined||has(hidden,slot)?-1:slot);
  assert.equal(ordinary(f,0,0,0,cut,hide),plainSlot===undefined||has(hidden,plainSlot)?-1:plainSlot);
}
const resolve=(t,cut)=>sec([1,1,-1,-1],t,t,t,cut,(tc,s)=>s===1&&tc<.5);
let lo=.25,hi=.75;
for(let i=0;i<6;i++){
  const mid=(lo+hi)*.5;
  if(resolve(mid,(s,t,tc,p)=>{assert.deepEqual([t,tc,p],[mid,mid,mid]);return s===0;})>=0)hi=mid;else lo=mid;
}
assert.equal(hi,.5,'find the crossing where lower-priority surviving tissue becomes visible');
assert.equal(resolve(hi,s=>s===0),1,'refined shade and depth come from the same surviving tissue');
assert.match(code,/#endif \/\/ VRL_SEGCUT\n\n\/\/ Ordinary-only and selective draws/);
assert.match(code,/#if defined\(VRL_ORDERED_CUT\) && !defined\(VRL_SEGCUT\)\n\s+float drainedCap;/);
assert.ok((code.match(/drainSectionEvents\(min\(previousT,t\),endT/g)||[]).length>=2);
assert.ok((code.match(/drainSectionEvents\(hi,endT/g)||[]).length>=3);
console.log('Hidden recovery: all assertions passed (source-bound CPU checks, no device timing).');
