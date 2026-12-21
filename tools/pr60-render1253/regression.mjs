import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const v=readFileSync(process.argv[2]||0,'utf8');
assert(!/VRL_TERMINAL_CT|count===2|planeCount(?:\.value)?===2|SECTION_PLANES == 2/.test(v));
assert.match(v,/const scSelect=\(vk,compile=true\)=>scEnsure\(vk,compile\);/);
assert.match(v,/segCut.limit=0;segCut.shared=false;/);
assert.match(v,/u.segCutMask.value=fieldSlot>=0\?1<<fieldSlot:0/);
assert.match(v,/u.segCutField.value=fieldSlot>=0\?scS.tex:dummyEdit/);
assert.equal((v.match(/drainSectionEvents\(hi,endT/g)||[]).length,2);
assert.match(v,/drainSectionEvents\(min\(previousT,t\),endT/);
assert.match(v,/if\(sliceAt<=capAt\)/);
assert.match(v,/acc.a>ACC_STOP&&!?\(ct>=0.0&&ct==lastSlice\)/);
const block=v.match(/int keptSectionSlot\([\s\S]*?\n\}/)?.[0];assert(block);
const js=block.replace(/\bint (?=keptSectionSlot|first|s\))/g,'').replace(/float tt,vec3 tc,vec3 p/,'tt,tc,p').replace(/for\(int s=/,'for(let s=');
const keep=new Function('segCutAt','segShownW','segValue',js.replace(/^keptSectionSlot/,'function keptSectionSlot')+'\nreturn keptSectionSlot;');
for(let vis=0;vis<16;vis++)for(let cut=0;cut<16;cut++)for(let classified=0;classified<16;classified++){
 const slots=[0,1,2,3],first=slots.find(s=>vis&classified&(1<<s))??-1;
 assert.equal(keep(s=>Boolean(cut&(1<<s)),s=>vis>>s&1,s=>classified&(1<<s)?1:-1)(first,0,0,0),
              slots.find(s=>vis&classified&~cut&(1<<s))??-1);
}
const r=v.match(/bool sectionChildBelongs\([\s\S]*?\n\}/)?.[0],f=r.replace('bool sectionChildBelongs(int child,int slot)','function sectionChildBelongs(child,slot)');
const pred=new Function('texelFetch','childLut','ivec2','int',f+'\nreturn sectionChildBelongs;');
for(let m=0;m<16;m++)for(let flat=0;flat<16;flat++)for(let s=0;s<4;s++){
 const fn=pred(()=>({b:m*16+flat}),null,()=>[],Math.floor);
 assert.equal(fn(1,s),Boolean(m&(1<<s)));assert.equal(fn(0,s),false);
}
console.log('PASS ordered CT/cap dispatch, no per-count shader, optional field, continuity, all visibility masks and ownership bits');
