import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const site=process.argv[2];assert(process.argv.length===3&&site);
const read=x=>readFileSync(join(site,x),'utf8');
const stock=read('vr-view-compare-1290.js'),next=read('vr-view-compare-1292.js');
const app=read('app-compare-1292.js'),page=read('1292.html');
const hash=x=>createHash('sha1').update('blob '+Buffer.byteLength(x)+'\0').update(x).digest('hex');
const spec=JSON.parse(readFileSync(new URL('./spec.json',import.meta.url),'utf8'));
for(const f of spec.sources){assert.equal(hash(read(f.src)),f.old);assert.equal(hash(read(f.dst)),f.new)}
for(const [f,h] of Object.entries(spec.pinnedDeps))assert.equal(hash(read(f)),h,f);
function block(s,a,b){const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert(x>=0&&y>x,a);return s.slice(x,y)}
const same=(a,b)=>assert.equal(block(stock,a,b),block(next,a,b),a);
const imports=s=>s.split('\n').filter(x=>/^import /.test(x));
assert.deepEqual(imports(stock),imports(next),'runtime imports differ');
const anchors=[
 ['function createSectionCadence(){','// r186 compileAsync waits'],
 ['function sectionDirectTarget','const sectionWarmKey='],
 ['function prepareSectionLayouts','let gpuPrepared=null'],
 ['  const segCutFarOnly=','  const segCutUploadFailed='],
 ['  const segCutQuiet=','  const tickSegCutUpload='],
 ['  const slicedTexture=','  // a small texture'],
 ['  // the coarse step of a switch:','  // the partner'],
];
for(const [a,b] of anchors.slice(0,-1))same(a,b);
assert.equal(block(stock,'  const tickSegCutUpload=','  const stageSegCutUpload='),block(next,'  const tickSegCutUpload=','  const trackSegCutPosts='));
const top=x=>x.slice(0,x.indexOf('  const sectionUploadQueue='));
const vstart=next.indexOf(' let dropUnsubmittedSegCutStorage='),vend=next.indexOf('\n }};',vstart)+5;
assert(vstart>0&&vend>vstart);const visibility=next.slice(vstart,vend);
assert(visibility.includes('dropUnsubmittedSegCutStorage();partCutEnd()'));
const stockVis=block(stock,' const partCutVis=','\n');
assert.equal(top(next).replace(visibility,stockVis),top(stock),'shader sources/material factory/startup changed');

assert.equal(next.slice(next.indexOf('  // the coarse step of a switch:')),stock.slice(stock.indexOf('  // the coarse step of a switch:')),'unrelated code changed');
assert.equal(next.includes('VRL_COMPARE_1291'),false);
assert(!block(next,'  const trackSegCutPosts=','  // Under identical source').includes('getError('));
const select=block(app,"{const useTrial=","\ndocument.addEventListener('vrl-vr-module'");
const normalized=select.replaceAll('import(','mock(').slice(1)+'\nreturn vrModule();';
const pathFor=q=>Function('location','mock',normalized)({search:q},x=>x);
for(const [q,id] of [['',1290],['?trial=child-look',1290],['?trial=initial-section',1292],['?trial=initial-section&trial=initial-section',1290],['?trial=initial-section&trial=other',1290],['?trial=INITIAL-SECTION',1290]])assert.equal(pathFor(q),'./vr-view-compare-'+id+'.js?v=compare-'+id,q);
assert(page.includes('OFF：1290 基準')&&page.includes('ON：1292 断面の先行確保')&&page.includes('1292.html?trial=initial-section')&&page.includes('vrl-1292-section-timing'));
assert(!page.includes('?trial=child-look'));
const memfn=Function(block(read('vr-data-switch-compare-1264.js'),'export function createUploadQueue','// The page is quiet').replace('export ','')+'\nreturn createUploadQueue')();
const core=block(next,'  const tickSegCutUpload=','  // Under identical source');
const sliced=block(next,'  const slicedTexture=','  // a small texture');
const dis=block(next,'  const dropSegCutReservation=','  const segCutFarOnly=');
const failure=block(next,'  const segCutUploadFailed=','  const segCutQuiet=');
function make(){
 return Function('createUploadQueue',` const stash=[],allocs=[],copied=[],msgs=[],partLogEv=()=>{};
 let tms=1000,frameNo=1,strict=true,mild=false,quiet=true,near=true,receipt=1,allocMode="ok",postOk=true,liveCtx=true;
 const performance={now:()=>tms},session={frameRate:72},sectionCadence={allow:()=>strict,allowCopy:()=>mild,nearRate:()=>near};
 const segCutQuiet=()=>quiet&&liveCtx,segCutRetryIdle=()=>strict&&segCutQuiet();
 const gl={TEXTURE_3D:0x806f,TEXTURE_IMMUTABLE_LEVELS:0x82df,isContextLost:()=>!liveCtx,getTexParameter(){if(allocMode==="query")throw Error("query");return receipt}};
 const THREE={RedFormat:1,UnsignedByteType:2,LinearFilter:3,ClampToEdgeWrapping:4,Data3DTexture:class {
  constructor(data,...d){const [width,height,depth]=d;this.id=stash.length;this.image={data,width,height,depth};this.source={};this.disposed=0;this.bytes=new Uint8Array(width*height*depth);stash.push(this)}
  dispose(){this.disposed++;}
 }};
 const renderer={properties:{get:x=>({__webglTexture:x.handle})},initTexture(x){allocs.push(x.id);if(allocMode!=="noHandle")x.handle={};if(allocMode==="throw")throw Error("alloc");if(allocMode!=="skip")x.onUpdate?.(x);if(allocMode==="lost")liveCtx=false;}};
 const dims=[256,256,4],t={dims,rb:{}},srcPort={gen:3,post:(m,tr)=>{msgs.push(m);return postOk}};
 const source={dims,cellPort:srcPort,slotKey:"a",postedJob:null};
 let managerState="building";
 const scS={reserve:null,reserveFailKey:"",want:"1|6",src:source,tex:null,texKey:"",upKey:"",upTex:null,upSource:null,seq:0,
  ready:null,pendingField:null,trialTransfer:null,trialPublication:null,mgr:{get state(){return managerState},dispose(){}},t0:0,skip:null};
 const section={on:true},bench={},settings={cut:true};
 let planes=[{cut:true,target:{kind:"preset",key:"a"}}],unifs=null;
 const disposeSegCutSkip=()=>{scS.skip=null},dropCellUpload=()=>{},skipDummy=()=>{},dummyEdit=null,segCutDispose0=null;
 let segCutDispose,dropUnsubmittedSegCutStorage;
 const sectionUploadQueue=createUploadQueue({now:()=>tms,bytesPerTick:256<<10,budgetMs:1,copy:(j,z0,z1)=>{
  const n=j.dims[0]*j.dims[1],bytes=j.src.image.data.subarray(z0*n,z1*n);
  j.tex.bytes.set(bytes,z0*n);copied.push(bytes.byteLength);
 }});
 `+sliced+dis+failure+core+`
 trackSegCutPosts(source,srcPort);
 const bytes=Uint8Array.from({length:256*256*4},(_,i)=>i*31+i/117|0);
 const r={bytes,mask:6,workerMs:25,totalMs:75,fieldJob:7,input:5};
 return {r,scS,stash,allocs,copied,srcPort,source,set(options){
  ({strict=strict,mild=mild,quiet=quiet,near=near,receipt=receipt,allocMode=allocMode,postOk=postOk,liveCtx=liveCtx,managerState=managerState}=options);},
  post:(id=7,input=5)=>srcPort.post({t:"scbuild",id,input}),
  setKey:k=>{scS.want=k;source.postedJob=null;dropSegCutReservation();},
  reserve:()=>reserveSegCutStorage(scS.want,t),
  reservation:r=>segCutReservationFor(scS.want,t,r),
  allowed:r=>canAdoptSegCutResult(scS.want,t,r),
  stage:(r,place)=>stageSegCutUpload(r,t,true,place),
  frame:()=>{frameNo++;tms+=1000/72;tickSegCutUpload(scS.want,t)},
  tick:()=>tickSegCutUpload(scS.want,t),
  cancel(){planes=[];segCutDropUnused()}, hideStorage(){dropUnsubmittedSegCutStorage()},
  dispose:()=>segCutDispose(),
 };`)(memfn);
}
let assertions=0;
function ok(x,n){assert(x,n);assertions++}
function eq(a,b,n){assert.deepEqual(a,b,n);assertions++}
{
 const z=make();
 z.reserve();eq(z.allocs.length,0,'manager building with no posted current job must not allocate');
 z.set({postOk:false});eq(z.post(),false);z.reserve();eq(z.allocs.length,0);
 z.set({postOk:true,near:false});eq(z.post(),true);z.reserve();eq(z.allocs.length,0,'not near device Hz');
 z.set({near:true,managerState:'feeding'});z.reserve();eq(z.allocs.length,0);
 z.set({managerState:'building',strict:false,mild:true});z.reserve();eq(z.allocs.length,0);
 z.set({strict:true,quiet:false});z.reserve();eq(z.allocs.length,0);
 z.set({strict:true,quiet:true});z.reserve();eq(z.allocs.length,1);ok(z.scS.reserve?.job.id===7,'exact worker receipt');
 eq(z.stash[0].image.data,null);eq(z.stash[0].source.dataReady,false);eq(z.stash[0].onUpdate,null);
 z.set({strict:false,mild:true});
 eq(z.allowed({...z.r,fieldJob:8}),0,'older worker result');
 eq(z.allowed({...z.r,input:6}),0,'wrong worker input');
 eq(z.stage({...z.r,fieldJob:8},2),false,'stale field must not allocate or stage');
 eq(z.allowed(z.r),2);eq(z.stage(z.r,2),true);
 eq(z.scS.tex,null);eq(z.allocs.length,1);
 z.tick();eq(z.copied.length,0,'no copy on staging frame');
 for(let i=0;i<3;i++){z.frame();await Promise.resolve();eq(z.scS.tex,null,'no partial publication')}
 z.frame();await Promise.resolve();
 eq(z.copied,[65536,65536,65536,65536],'mild exact ordinary one-slice gate');
 eq(z.scS.tex.bytes,z.r.bytes,'same output bytes, every slice');eq(z.scS.trialPublication.early,true);
 z.dispose();eq(z.stash[0].disposed,1);
}
{
 const z=make();z.post();z.reserve();z.srcPort.gen++;z.set({strict:false,mild:true});
 eq(z.allowed(z.r),0,'worker generation changed');z.cancel();
 eq(z.stash[0].disposed,1);eq(z.copied.length,0);eq(z.scS.reserve,null);eq(z.stage(z.r,2),false);
}
{
 const z=make();z.post();z.reserve();z.setKey('1|2');z.reserve();
 eq(z.allocs.length,1,'new key, old post must not allocate');
 eq(z.stash[0].disposed,1);z.post(8,9);z.reserve();
 eq(z.allocs.length,2);eq(z.stash.filter(x=>!x.disposed).length,1,'retiring has at most one empty live texture');
 z.set({strict:false,mild:true});eq(z.allowed(z.r),0,'retarget before old result');
 const r={...z.r,fieldJob:8,input:9};eq(z.stage(r,2),true);z.cancel();await Promise.resolve();
 eq(z.stash[1].disposed,1);eq(z.scS.tex,null);eq(z.scS.trialTransfer,null);eq(z.copied.length,0);
}
for(const [mode,levels] of [['throw',1],['query',1],['ok',0],['ok',2],['skip',1],['lost',1],['noHandle',1]]){
 const z=make();z.post();z.set({allocMode:mode,receipt:levels});z.reserve();
 eq(z.scS.reserve,null,mode+': not accepted');eq(z.allocs.length,1);
 eq(z.stash[0].disposed,1);eq(z.stash[0].onUpdate,null);
 z.set({allocMode:'ok',receipt:1,liveCtx:true});z.reserve();eq(z.allocs.length,1,'failed reservation not retried');
 z.set({mild:true,strict:false});eq(z.allowed(z.r),0);
 z.set({mild:false,strict:true});eq(z.allowed(z.r),1);eq(z.stage(z.r,1),true);eq(z.allocs.length,2,'ordinary fallback on strict frame');
 z.frame();await Promise.resolve();eq(z.copied,[262144],'nominal cap unchanged');eq(z.scS.tex.bytes,z.r.bytes);
}
{
 const z=make();z.post();z.reserve();z.set({mild:true,strict:false});const r={...z.r,bytes:new Uint8Array(1)};
 eq(z.stage(r,2),true);eq(z.scS.upTex,null);eq(z.stash[0].disposed,1);eq(z.scS.reserve,null);eq(z.copied.length,0);
}
{
 const z=make();z.post();z.reserve();z.set({mild:false,strict:false});eq(z.allowed(z.r),0);
 z.tick();eq(z.copied.length,0);z.set({mild:true,strict:false,quiet:false});eq(z.allowed(z.r),0);
 z.dispose();eq(z.stash[0].disposed,1);
}

{
 const z=make();z.post();z.reserve();z.hideStorage();
 eq(z.scS.reserve,null);eq(z.copied.length,0);eq(z.stash[0].disposed,1);
}
{
 const z=make();z.source.dims[0]=4097;z.source.dims[1]=4097;z.post();z.reserve();
 eq(z.allocs.length,0,'oversized speculative allocation suppressed');
}
{
 const z=make();z.post();z.reserve();eq(z.stage(z.r,1),true);
 z.frame();z.cancel();await Promise.resolve();
 eq(z.scS.tex,null,'last-copy resolved before cancellation must remain unpublished');
 eq(z.scS.trialTransfer,null);
 eq(z.stash[0].disposed,1);
}

console.log(JSON.stringify({assertions,gate:'emitted 1292, original shader sources/imports/cadence unchanged, exact post and immutable storage receipts, delayed/stale/failure/ownership controls'}));
