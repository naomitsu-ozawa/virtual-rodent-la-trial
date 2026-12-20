import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
const site=process.argv[2];
assert(site,'usage: check.mjs SITE');
const read=n=>readFileSync(join(site,n),'utf8');
const base=read('vr-view-compare-1290.js'), current=read('vr-view-compare-1291.js');
const app=read('app-compare-1291.js'), page=read('1291.html');
function appCheck(s){
 const start=s.indexOf('{const useTrial='),end=s.indexOf("\ndocument.addEventListener('vrl-vr-module'",start);
 assert(start>=0&&end>start,'entry route');
 const code=s.slice(start+1,end).replace(/\bimport\(/g,'mockImport(');
 for(const [qs,expect] of [['','1290'],['?foo=1','1290'],['?trial=','1290'],['?trial=child-look&trial=other','1290'],['?trial=child-look','1291'],['?trial=child-look&other=1','1291']]){
  const modules=[];
  Function('location','mockImport',code+'\nreturn vrModule();')({search:qs},p=>modules.push(p));
  assert.deepEqual(modules,['./vr-view-compare-'+expect+'.js?v=compare-'+expect],'single opt-in import '+qs);
 }
}
appCheck(app);
assert(page.includes('id="vrl-comparison-active">現在：1290 基準')&&page.includes('href="./1291.html?trial=child-look"'));
const light=await import('data:text/javascript;base64,'+Buffer.from(read('lighting.js')).toString('base64'));
const partFile=read('vr-part-view.js'), part=/^export const PART_GLSL\s*=\s*(\x60[\s\S]*?\x60);/m.exec(partFile);
assert(part,'PART_GLSL missing');
const Part=Function('return '+part[1])();
function shader(s,name='fragmentShader'){
 const key='const '+name+'=\x60',a=s.indexOf(key),b=s.indexOf('\x60;',a+key.length);
 assert(a>=0&&b>a);
 return Function('lightingGLSL','lightingVertexGLSL','CUT_GAIN','DEPTH_FADE','PART_GLSL','return '+s.slice(a+key.length-1,b+1))(light.lightingGLSL,light.lightingVertexGLSL,light.CUT_GAIN,light.DEPTH_FADE,Part);
}
function pre(s,defs){
 const source=Object.entries(defs).map(([k,v])=>'#define '+k+' '+v).join('\n')+'\n'+s;
 const p=spawnSync('cpp',['-P','-undef','-nostdinc','-x','c','-'],{input:source,encoding:'utf8',maxBuffer:16*1024*1024});
 assert.equal(p.status,0,p.stderr||p.error?.message);
 return p.stdout.replace(/\s+/g,'');
}
function hostDefs(s){
 const i=s.indexOf('const segCutMaterials='),e=s.indexOf('\n};',i);
 assert(i>=0&&e>i);
 return Function('uniforms',
  'const materialVariants=m=>m, makeVolumeBase=(defines)=>({defines}), rayVariantsOf=()=>null;'+
  'const definesOfKey=s=>({...s.includes("R")&&{VRL_REGIONS:""},...s.includes("C")&&{VRL_CHILDREN:""}});'+
  s.slice(i,e+3)+'\nreturn (...args)=>segCutMaterials(...args).vars.defines;')({});
}
function hostGate(s){
 const host=hostDefs(s);
 let seen=0;
 for(const set of ['-','R','C','RC'])for(const nh of [false,true])for(const part of [false,true])for(const lim of [0,1,4])for(const sh of [false,true])for(const fixed of [false,true]){
  const d=host(set,nh,lim,{},new Int32Array(4),sh,part,fixed);
  assert.equal(Object.hasOwn(d,'VRL_COMPARE_1291'),set==='RC'&&nh&&!part&&!lim&&!sh&&!fixed,'host mixed hide-free generic only');
  seen++;
 }
 return seen;
}
const trialDefs=hostDefs(current)('RC',true,0,{},null,false,false,false);
function localGate(s){
 const fs=shader(s);
 const combo={...trialDefs,VRL_NO_GENERAL:'',VRL_OPAQUE:''};
 const x=pre(fs,combo);
 assert(x.includes('if(prefixMissesChildren(tcO,tcD,t,endT))childInterval=vec2(1e30,-1e30);'),'proof check removed or narrowed');
 assert(x.includes('if(sgOn&&prefixChildLo.w>0.5&&diag==0&&useCls>0&&distInCls>0)'),'shader proof readiness/diagnostics');
 assert(x.includes('?ivec2(0):childIdsAt(tc)'),'known zero only');
 assert(!pre(fs,{...combo,VRL_PART:''}).includes('childIntervalIds('),'shader part fallback');
 const h={...combo};delete h.VRL_NOHIDE;
 assert(!pre(fs,h).includes('childIntervalIds('),'shader hidden fallback');
 const j={...combo};delete j.VRL_CHILDREN;
 assert(!pre(fs,j).includes('childIntervalIds('),'shader child-free fallback');
 assert(!pre(fs,{...combo,VRL_NO_EVENTS:''}).includes('childIntervalIds('),'shader no-section fallback');
}
const hostCases=hostGate(current);localGate(current);
const fs=shader(current),fb=shader(base);
let shaders=0,modified=0;
for(const set of ['-','R','C','RC'])for(const nh of [false,true])for(const part of [false,true])for(const shape of ['full','combined','noEvents'])for(const four of [false,true])for(const med of [false,true]){
 const hc=hostDefs(current)(set,nh,0,{},null,false,part,false),hb=hostDefs(base)(set,nh,0,{},null,false,part,false);
 const variant={...(shape!=='full'?{VRL_NO_GENERAL:'',VRL_OPAQUE:''}:{}),...(shape==='noEvents'?{VRL_NO_EVENTS:''}:{}),...(four?{VRL_CLS4:''}:{}),...(med?{VRL_MEDIUMP:''}:{})};
 const x=pre(fs,{...hc,...variant}),y=pre(fb,{...hb,...variant}),on=set==='RC'&&nh&&!part&&shape==='combined';
 assert.equal(x!==y,on,'unexpected preprocessed difference '+[set,nh,part,shape,four,med].join('/'));
 assert.equal(x.includes('childIntervalIds('),on,'trial reachability');
 if(on)modified++;shaders++;
}
// Stock receipt and publication rules are unchanged, including the call that
// selects the same primary/direct/atlas holders and all version/identity checks.
const receipt=/  segCutSet=\(vk,capture=false\)=>\{[\s\S]+?\n  \};/;
assert(receipt.test(base));
assert.equal(current.match(receipt)?.[0],base.match(receipt)?.[0],'stock receipt, readiness and cold fallback changed');
for(const [name,mut,fn,re] of [
 ['forced default',app.replace("==='child-look'","!=='child-look'"),appCheck,/single opt-in import/],
 ['hidden host',current.replace("set==='RC'&&nh&&!part","set==='RC'&&!part"),hostGate,/mixed hide-free/],
 ['part host',current.replace("set==='RC'&&nh&&!part","set==='RC'&&nh"),hostGate,/mixed hide-free/],
 ['diagnostic bypass',current.replace('prefixChildLo.w>0.5&&diag==0&&','prefixChildLo.w>0.5&&'),localGate,/readiness/],
 ['no-hidden shader',current.replace('defined(VRL_COMPARE_1291) && defined(VRL_ORDERED_CUT) && defined(VRL_NOHIDE)','defined(VRL_COMPARE_1291) && defined(VRL_ORDERED_CUT)'),localGate,/hidden fallback/],
 ['false empty',current.replace('?ivec2(0):childIdsAt(tc)','?ivec2(1):childIdsAt(tc)'),localGate,/known zero/]
]){
 assert.notEqual(mut,name==='forced default'?app:current,name+' mutation ineffective');assert.throws(()=>fn(mut),re,name);
}
console.log('1291: 6 entry checks, '+hostCases+' host guards, '+shaders+' preprocessed comparisons ('+modified+' intended), 6 rejected mutations');

if(process.argv.includes('--glslang')){
 const d=mkdtempSync(join(tmpdir(),'vrl1291-'));
 const vs=join(d,'volume.vert'), fpath=join(d,'volume.frag');
 const vertex=shader(current,'vertexShader');
 const prefix='precision highp float;\nin vec3 position;\nuniform mat4 modelMatrix, modelViewMatrix, projectionMatrix, viewMatrix;\nuniform vec3 cameraPosition;\n';
 let compiled=0;
 try{
  for(const med of [false,true])for(const four of [false,true]){
   const def={...trialDefs,VRL_NO_GENERAL:'',VRL_OPAQUE:'',...(four?{VRL_CLS4:''}:{}),...(med?{VRL_MEDIUMP:''}:{})};
   assert(pre(fs,def).includes('childIntervalIds('),'not a trial program');
   const head='#version 300 es\n'+Object.entries(def).map(([k,v])=>'#define '+k+' '+v+'\n').join('');
   writeFileSync(vs,head+prefix+vertex);
   writeFileSync(fpath,head+fs);
   const p=spawnSync(process.env.GLSLANG_VALIDATOR||'glslangValidator',['-l',vs,fpath],{encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024});
   assert.equal(p.status,0,'1291 active '+[med,four].join('/')+': '+(p.error??'')+p.stdout+p.stderr);
   compiled++;
  }
 }finally{rmSync(d,{recursive:true,force:true});}
 assert.equal(compiled,4);
 console.log('1291: glslang linked '+compiled+' active trial variants (precision × fourth slot)');
}
