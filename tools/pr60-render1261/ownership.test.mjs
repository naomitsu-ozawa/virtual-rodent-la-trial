import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const [old,next]=process.argv.slice(2);
const gitBlob=f=>{const b=fs.readFileSync(f);return createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')};
assert.equal(gitBlob(old),'16014c151234f06a4430332e7cea5bb4fdf124cb');
const get=(s,l,r)=>{const a=s.indexOf(l),b=s.indexOf(r,a+l.length);assert(a>=0&&b>a);return s.slice(a,b)};
const extracted=f=>{
 const src=fs.readFileSync(f,'utf8');
 return [
  get(src,'const segCutProgramKey=','const segCutMaterials='),
  get(src,'const sectionWarmKey=','let gpuPrepared='),
  get(src,'  const scSelect=','  // Optional 1-byte/4^3 proof'),
  get(src,'  segCutTick=()=>{','  // the coarse step of a switch:')
 ].join('\n');
};
const setup=`
const ja=false, MAX_SECTION_PLANES=10, PLANE_PARK_W=9999;
const a=()=>[0,0,-1,0.23], ordinary=()=>[0,1,0,-0.6];
const vec=vals=>({v:vals.slice(),set(...xs){this.v=xs}});
const targets=[{kind:'preset',key:'A'},{kind:'child',key:'childA'},null];
const planes=targets.map(target=>({target}));
const full={v:{dim:512},b:{brick:'full'}};
const val=value=>({value});
const settings={data:2}; const fullReady=true;
const P={half:{dim:256},cls:{chan:[0,1,-1,-1]},child:{rg:new Uint8Array(2)}};
const diagAn={noRegion:false};
const u={vol:val(full.v),sliceVol:val(full.v),bricks:val(full.b),
 texDims:val({x:512,y:512,z:512}),stepSize:val(1/512),
 segA:val([{w:1},{w:1},{w:0},{w:0}]),
 useCls:val(0),distInCls:val(0),useDist:val(0),capOn:val(1),
 planeCount:val(3),planeCut:val(7),cutPlanes:val([vec(a()),vec(a()),vec(ordinary())])};
const unifs=u,material={uniforms:u},comboT=null,pair=null;
const gpuSegmentOrder=()=>['A','B','x','y'],childList=[{key:'childA',segMask:1},{key:'C',segMask:2}];
const gl={lost:false,isContextLost(){return this.lost}};
const renderer={atlas:false,getContext:()=>gl};
const sectionDirectTarget=r=>!r.atlas;
const parts=[], scWarm=new Map(),msets=new Map(), scS={sets:new Map()};
const segCut={status:'',active:false}; let segCutTick,segCutSet;
const segCutDropUnused=()=>{},segCutDispose=()=>{},variantKey=()=> 'full';
const scUni=u=>{if(u.segPlane)return;for(const [k,v] of Object.entries({
   segPlane:new Array(MAX_SECTION_PLANES).fill(0),segKidsAll:0,segCutMask:0,
   segCutKids:0,segCutField:null,segCutSkip:0,segCutSkipTex:null}))u[k]=val(v)};
const hideFreeOf=()=>true,skipDummy=()=>null,dummyEdit={},partLogEv=()=>{},ui={open:false};
let stage='none',field=null;const marks=[];
const partBodySet=k=>stage==='live'?{vars:{[k]:{uniforms:{partField:field}}},k}:null;
let liveToken, compileCount=0;
const withTimeout=p=>p;
const segCutMaterials=(set,nh,limit,uniforms,plane,shared,part)=>{
 const m=(k,role)=>({defines:{...(part?{VRL_PART:''}:{}),VRL_SEGCUT:''},uniforms,k,set,nh,part,role,dispose(){}});
 return {vars:Object.fromEntries(['full','combined','combined4'].map(k=>[k,m(k,'direct')])),
  rays:Object.fromEntries(['full','combined','combined4'].map(k=>[k,m(k,'atlas')]))};
};
const compileLinkedSectionPair=async(r,d,a,alive)=>{
 if(!alive())return null;
 compileCount++;assert.equal(d.k,a.k);assert.equal(d.part,a.part);assert.equal(d.role,'direct');assert.equal(a.role,'atlas');
 const key=sectionWarmKey(d.set,d.nh,d.part)+'|'+d.k;marks.push(key);
 return {mats:[d,a],retained:()=>!(liveToken===key)};
};
`;
const check=`
let out=[];
for(const four of [false,true]){
 let expected=!!($AFTER);
 scWarm.clear();scS.sets.clear();marks.length=0;const keep=[];
 await prepareSectionLayouts(renderer,scWarm,keep,setKey,four,()=>true,true);
 const c4=four?'combined4':'combined';
 const existing=setKey==='-'?[setKey+'|'+c4,setKey+'|full']:[
  setKey+'|'+c4,setKey+'N|'+c4,setKey+'|part|'+c4,setKey+'|full',...(expected?[setKey+'|part|full']:[])];
 assert.deepEqual(marks,existing);
 assert.deepEqual([...scWarm.keys()],existing);
 assert.equal(keep.length,existing.length*2);
 marks.length=0;
 await prepareSectionLayouts(renderer,scWarm,keep,setKey,four,()=>true,true);
 assert.equal(marks.length,0,'no recompilation of kept direct/atlas programs');
 const coldKeep=[],cold=new Map();
 await prepareSectionLayouts(renderer,cold,coldKeep,setKey,four,()=>true,false);
 assert.equal([...cold.keys()].filter(k=>k.endsWith('|full')).length,0);
 if(setKey==='-')continue;
 if(setKey==='R'){P.child=null;planes[1].target={kind:'preset',key:'A'}}
 const reset=()=>{u.planeCut.value=7;u.cutPlanes.value[0].v=a();u.cutPlanes.value[1].v=a();u.cutPlanes.value[2].v=ordinary()};
 const preserve=()=>{
  assert.equal(u.planeCut.value,4);
  assert.deepEqual(u.cutPlanes.value[0].v,a());assert.deepEqual(u.cutPlanes.value[2].v,ordinary());
  assert.deepEqual(u.segPlane.value.slice(0,3),[1,setKey==='R'?1:17,0]);
  assert.equal(u.segCutMask.value,0);
  assert.equal(u.vol.value,full.v);assert.equal(u.sliceVol.value,full.v);
  assert.equal(u.texDims.value.x,512);assert.equal(u.stepSize.value,1/512);
 };
 // C's hole may not be bound until the async set is ready. While pending the A draw remains.
 stage='none';parts.length=0;parts.push({target:{kind:setKey==='R'?'region':'child',key:'C'}});
 let comp=compileCount;
 reset();segCutTick();assert.equal(segCut.active,true);preserve();
 assert.equal(Object.hasOwn(segCutSet('full').vars.full.defines,'VRL_PART'),false);
 // Existing A must survive when the detached C field (same selected full HU grid) is bound.
 stage='live';field=val({ref:'one'});
 reset();segCutTick();
 assert.equal(segCut.active,expected);
 assert.equal(segCut.requestedMask,3);
 if(expected){
  preserve();const e=segCutSet('full');
  assert(e);assert.equal(e.vars.full.uniforms.partField,field);assert.equal(e.rays.full.uniforms.partField,field);
  assert.equal(Object.hasOwn(e.vars.full.defines,'VRL_PART'),true);
  assert.equal(e.vars.full.uniforms.segA.value[1].w,1,'spectator B remains visible');
  field=val({ref:'two'});reset();segCutTick();preserve();
  assert.equal(segCutSet('full').vars.full.uniforms.partField,field,'rebind replaced C field');
  assert.equal(segCutSet('full').rays.full.uniforms.partField,field);
  // A lost/replaced warm pair is not treated as valid and never widens A to clip B.
  liveToken=setKey+'|part|full';reset();segCutTick();
  assert.equal(segCut.active,false);assert.equal(u.planeCut.value,4);
  liveToken=undefined;reset();segCutTick();assert.equal(segCut.active,true);preserve();
 }else{
  assert.match(segCut.status,/programs are not ready/);
  assert.deepEqual(u.cutPlanes.value[0].v,[1,0,0,PLANE_PARK_W]);
  assert.equal(u.planeCut.value,4);
 }
 assert.equal(compileCount,comp,'draw loop links nothing');
 // No lingering body field after returning the detached C or when the existing bake takes over.
 stage='none';parts.length=0;
 reset();segCutTick();assert.equal(segCut.active,true);preserve();
 assert.equal(Object.hasOwn(segCutSet('full').vars.full.defines,'VRL_PART'),false);
 out.push({set:setKey,four,fixed:expected});
}
return out;
`;
for(const [f,after] of [[old,false],[next,true]]){
 for(const k of ['-','R','C','RC']){
  const run=new (Object.getPrototypeOf(async()=>{}).constructor)('assert','setKey',setup+extracted(f)+check.replace('$AFTER',after));
  const result=await run(assert,k);console.log(f,k,JSON.stringify(result));
 }
}
console.log('PASS: shipped 1260 parks existing dedicated targets when part field goes live; candidate keeps exact full-grid targets, B and other clip, direct/atlas, hot-swapped C mask and invalid receipt guard; no frame-loop compile.')
