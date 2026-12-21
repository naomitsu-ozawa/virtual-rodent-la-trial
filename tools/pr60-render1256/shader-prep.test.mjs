import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const s=readFileSync(process.argv[2],'utf8');
const cut=(a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
const helper=cut('function sectionDirectTarget','let gpuPrepared=null;');
const shared=new Function('deps',
'const {THREE,restoreCompileTarget,compileVariantPrograms,segCutProgramKey,segCutMaterials,withTimeout,console}=deps;'+helper+'return {prepareSectionLayouts,sectionWarmKey,sectionDirectTarget};');
const ms=()=>new Promise(r=>setTimeout(r,0));
let jobs=0,parallel=0,maxParallel=0,restores=0,startTargets=[],linkReads=0,seq=0,warnings=[],reflections=0;
let pause=null,fail=null;
function fakeProg(r,m){const p={program:{id:++seq,ok:!(fail&&fail(m))},cacheKey:'p'+seq,isReady:()=>true,getUniforms(){reflections++}};r.properties.set(m,{currentProgram:p,programs:new Map([[p.cacheKey,p]])})}
const THREE={ColorManagement:{workingColorSpace:'linear'}};
const deps={THREE,restoreCompileTarget(r,t){restores++;r.setRenderTarget(t)},async compileVariantPrograms(r,[d],[a],extra,alive,remember){
 jobs++;parallel++;maxParallel=Math.max(maxParallel,parallel);startTargets.push(r.getRenderTarget());
 fakeProg(r,d);fakeProg(r,a);remember([d]);
 try{
  if(pause)await pause;
  else await ms();
  if(!alive())return[d,a];
  fakeProg(r,a);remember([a]);return[d,a];
 }finally{parallel--}
},segCutProgramKey:(k,nh)=>k+(nh?'N':''),segCutMaterials:(k,nh,l,u,sp,sh,part)=>{
 const mk=(v,t)=>({k,nh,part,v,t,disposed:false,dispose(){this.disposed=true;}});
 return {vars:{combined:mk('combined','direct'),combined4:mk('combined4','direct')},rays:{combined:mk('combined','atlas'),combined4:mk('combined4','atlas')}};
},withTimeout:async p=>p,console:{warn:(...m)=>warnings.push(m)}};
const {prepareSectionLayouts,sectionDirectTarget}=shared(deps);
function renderer(){let current={isXRRenderTarget:true,texture:{colorSpace:'linear'}}; const gl={lost:false, LINK_STATUS:35714,isContextLost(){return this.lost;},getProgramParameter(p,which){assert.equal(which,this.LINK_STATUS);linkReads++;return p.ok;}};
 return {properties:new Map(),getRenderTarget:()=>current,setRenderTarget:t=>{current=t},getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,getContext:()=>gl,outputColorSpace:'sRGB'};}
const r=renderer(),reg=new Map(),keep=[];
let alive=true;
const orig=r.getRenderTarget();assert.equal(sectionDirectTarget(r),false);
await prepareSectionLayouts(r,reg,keep,'C',false,()=>alive);assert.equal(r.getRenderTarget(),orig);assert.equal(sectionDirectTarget(r),false);
assert.deepEqual([...reg.keys()],['C|combined','CN|combined','C|part|combined']);assert.equal(keep.length,6);assert.equal(jobs,3);assert.equal(linkReads,6);assert.equal(restores,3);assert.ok(startTargets.every(x=>x===null));
alive=false;assert.ok([...reg.values()].every(v=>v())); // a completed receipt is renderer/program owned, not loading generation owned
await prepareSectionLayouts(r,reg,keep,'C',false);assert.equal(jobs,3);
await prepareSectionLayouts(r,reg,keep,'C',true);assert.deepEqual([...reg.keys()].slice(3),['C|combined4','CN|combined4','C|part|combined4']);assert.equal(jobs,6);
await prepareSectionLayouts(r,reg,keep,'-',true);assert.deepEqual([...reg.keys()].slice(6),['-|combined4']);assert.equal(jobs,7);
const stale=reg.get('CN|combined');r.properties=new Map();assert.equal(stale(),false);
await prepareSectionLayouts(r,reg,keep,'C',false);assert.equal(jobs,10);assert.equal(reg.get('CN|combined')(),true);
let release;
pause=new Promise(x=>{release=x});alive=true;
const staleLoad=prepareSectionLayouts(r,reg,keep,'R',true,()=>alive);
await ms();assert.equal(parallel,1);alive=false;
const currentLoad=prepareSectionLayouts(r,reg,keep,'RC',false);
await ms();assert.equal(parallel,1);
pause=null;release();
await Promise.all([staleLoad,currentLoad]);assert.equal(maxParallel,1);
assert.equal(reg.has('R|combined4'),false);assert.deepEqual([...reg.keys()].slice(-3),['RC|combined','RCN|combined','RC|part|combined']);
fail=m=>m.k==='R'&&!m.nh&&!m.part;
await prepareSectionLayouts(r,reg,keep,'R',false);
assert.equal(reg.has('R|combined'),false);assert.ok(reg.get('RN|combined')?.());assert.ok(reg.get('R|part|combined')?.());assert.equal(warnings.length,1);
fail=null;r.getContext().lost=true;
const n=jobs;await prepareSectionLayouts(r,reg,keep,'R',false);assert.equal(jobs,n);assert.equal(reg.has('R|combined'),false);
r.getContext().lost=false;
await prepareSectionLayouts(r,reg,keep,'R',false);assert.equal(jobs,n+1);assert.ok(reg.get('R|combined')?.());
assert.ok(reflections>0);
const frame=cut('  const scSelect=(vk,capture=false)=>{','  // Optional 1-byte/4^3 proof');
assert.doesNotMatch(frame,/compileLinkedSectionPair|compileAsync|prepareSectionLayouts|warmSectionLayouts/);
assert.match(s,/compile:async Pn=>\{const st=getSet\(Pn\);await compileSet\(Pn,st,\(\)=>live\(gen\)\)\}/);
assert.match(s,/await compileSet\(Pn,st,live\);if\(!live\(\)\)return/);
assert.match(s,/await prepareSectionLayouts\(renderer,scWarm,gpuWarm,setKeyOf\(P\),P4\(P\),sectionAlive\);\s+if\(!ownsSession\(\)\)return;\s+\}\s+install/);
const comp=cut('  const compileSet=','  const P4='), precompiled=new Function('calls','alive','parallel',
'const sectionAlive=()=>true, P4=()=>false, VARIANT_KEYS=["combined"], VARIANT_KEYS4=["combined4"],renderer={},unifs={},scWarm=new Map(),gpuWarm=[],settings={}, parallelCompile=()=>parallel, hideFreeCompile=async()=>{calls.push("ordinary-nh")}, compileVariantPrograms=async()=>{calls.push("ordinary")},prepareSectionLayouts=async()=>{calls.push("section")};'+comp+';return compileSet({cls:{},dist:{}},{k:"RC",compiled:new Set(["combined"])},alive)');
for(const [p,ok,want] of [[true,true,['section']],[false,true,['ordinary-nh','section']],[true,false,[]]]){
 const calls=[];await precompiled(calls,()=>ok,p);assert.deepEqual(calls,want);
}
console.log(JSON.stringify({layouts:['-', 'R','C','RC'],combinedLayouts:[3,4],directAndAtlasLinkReadCount:linkReads,rootStageHooks:3,warmJobs:jobs,maxConcurrentWarmPairs:maxParallel,failedAndCancelledBatchesRecovered:true,cachedOrdinarySetStillPreparesDedicatedShaders:true}));

