import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const v=readFileSync(process.argv[2]||0,'utf8');
assert(!/VRL_TERMINAL_CT|childOpaqueForSections|count===2|SECTION_PLANES == 2/.test(v));
const m=v.match(/const requestedVariant=variantKey\(\);\n\s+const guardedVariant=.*\n\s+const vk=.*?;/)?.[0];
assert(m);
const choose=new Function('segCut','diagAn','variantGuard','variantKey','benchOn','nowG',m+'\nreturn vk;');
for(const k of ['combined','combined4','full'])for(const f of [true,false]){
 assert.equal(choose({active:true},{noRegion:false},{step:()=> 'full'},()=>k,f,0),k);
 assert.equal(choose({active:false},{noRegion:false},{step:()=> 'full'},()=>k,f,0),f?k:'full');
}
const b=v.match(/int keptSectionSlot\([\s\S]*?\n\}/)?.[0];assert(b);
const js=b.replace(/\bint (?=keptSectionSlot|first|s\))/g,'').replace(/float tt,vec3 tc,vec3 p/,'tt,tc,p').replace(/for\(int s=/,'for(let s=');
const kept=new Function('segCutAt','segShownW','segValue',js.replace(/^keptSectionSlot/,'function keptSectionSlot')+'\nreturn keptSectionSlot;');
for(let shown=0;shown<16;shown++)for(let cut=0;cut<16;cut++)for(let classified=0;classified<16;classified++){
 const first=[0,1,2,3].find(s=>shown&classified&(1<<s))??-1;
 const expected=[0,1,2,3].find(s=>shown&classified&~cut&(1<<s))??-1;
 const actual=kept(s=>Boolean(cut&(1<<s)),s=>shown>>s&1,s=>classified&(1<<s)?1:-1)(first,0,0,0);
 assert.equal(actual,expected);
}
assert.equal((v.match(/const sc=segCutSet\(vk\)/g)||[]).length,2);
assert.match(v,/segFace\(capAt,crossT,segEntering,pi\)/);
console.log('PASS common kept-slot order (4096 visibility/cut/class cases), both draw routes, no two-only route');
