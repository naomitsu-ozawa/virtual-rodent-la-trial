import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const v=readFileSync(process.argv[2]||0,'utf8');
const p=v.match(/bool intervalCutsSide\([\s\S]*?\n\}/)?.[0];
const f=new Function(p.replace('bool intervalCutsSide(float tt,float enterT,float exitT,bool after)','function intervalCutsSide(tt,enterT,exitT,after)')+'\nreturn intervalCutsSide;')();
let cases=0;
const gap=[Math.fround(.50000006),.505,.51,.6];
for(const b of gap){
 const a=.5;
 assert.equal(f(a,b,2,false),true);assert.equal(f(a,b,2,true),true);
 assert.equal(f(b,b,2,false),true);assert.equal(f(b,b,2,true),false);
 assert.equal(f(a,-2,b,false),false);assert.equal(f(a,-2,b,true),false);
 assert.equal(f(b,-2,b,false),false);assert.equal(f(b,-2,b,true),true);
 assert.equal(f(a,a,b,false),true);assert.equal(f(a,a,b,true),false);
 assert.equal(f(b,a,b,false),false);assert.equal(f(b,a,b,true),true);
 assert.equal(f(a,a,a,false),true);assert.equal(f(a,a,a,true),true);
 cases+=12;
}
assert.match(v,/sectionSideSlot\(ci,ts,tc,o,dir,ct,false\)/);
assert.match(v,/sectionSideSlot\(ci,ts,tc,o,dir,ct,true\)/);
assert.match(v,/sectionCapSlot\(cp,capAt,o,dir,crossing,/);
console.log('PASS exact one-sided limits, '+cases+' boundary cases (including one Float32 ULP and exact ties)');
