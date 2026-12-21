import {join} from 'node:path';
import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const BASE=process.argv[2];
assert(BASE,'site required');
const load=n=>readFileSync(join(BASE,n),'utf8');
const candidate=load('vr-view-compare-1293.js').replace('vr-segcut-field-compare-1293-resume.js?v=compare-1293-resume','vr-segcut-field-compare-1290.js?v=compare-1290').replace('vr-combo-rebuild-compare-1293-resume.js?v=compare-1293-resume','vr-combo-rebuild-compare-1290.js?v=compare-1290');
const stock=load('vr-view-compare-1292.js');
const f=s=>s.indexOf('const fragmentShader='), g=s=>s.indexOf('// brick min/max in HU',f(s));
const next=candidate.slice(0,f(candidate))+stock.slice(f(stock),g(stock))+candidate.slice(g(candidate));
function block(s,a,b){const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert(x>=0&&y>x,a);return s.slice(x,y)}
const pre=x=>x.slice(0,x.indexOf('  const sectionUploadQueue='));
assert.equal(pre(next),pre(stock),'shader, startup and material path identical');
assert.equal(block(next,'  const tickSegCutUpload=','  // A stock ordinary allocation'),block(stock,'  const tickSegCutUpload=','  const trackSegCutPosts='),'copy gate unchanged');
assert.equal(block(next,'  const segCutQuiet=','  const tickSegCutUpload=').replace('(t,retainedOwnershipOnly=false)=>','t=>').replace('(!retainedOwnershipOnly&&t.rb?.busy)','t.rb?.busy'),block(stock,'  const segCutQuiet=','  const tickSegCutUpload='));
assert.equal((next.match(/segCutQuiet\(t,true\)/g)||[]).length,1,'only ownership check can omit rb busy');
assert.equal(block(next,'  }else if(resumeExact){','partLogEv'.trim()).includes('scS.t0=performance.now()'),true,'stock return age reset unchanged');
const memfn=Function(block(load('vr-data-switch-compare-1264.js'),'export function createUploadQueue','// The page is quiet').replace('export ','')+'\nreturn createUploadQueue')();
const core=block(next,'  const tickSegCutUpload=','  // Under identical source');
const sliced=block(next,'  const slicedTexture=','  // a small texture');
const dis=block(next,'  const dropSegCutReservation=','  const segCutFarOnly=');
const failure=block(next,'  const segCutUploadFailed=','  const segCutQuiet=');
function make(){
 return Function('createUploadQueue',` const stash=[],allocs=[],copied=[],msgs=[],partLogEv=()=>{};
 let tms=1000,frameNo=1,strict=true,mild=false,quiet=true,near=true,receipt=1,allocMode="ok",postOk=true,liveCtx=true,stopCopy=false,silentLost=false,resumed=0,hardError=false;
 const performance={now:()=>tms},session={frameRate:72},sectionCadence={allow:()=>strict,allowCopy:()=>mild,nearRate:()=>near};
 const segCutQuiet=(t,only=false)=>quiet&&liveCtx&&(!t.rb.busy||only),segCutRetryIdle=t=>strict&&segCutQuiet(t);
 const gl={TEXTURE_3D:0x806f,TEXTURE_IMMUTABLE_LEVELS:0x82df,isContextLost:()=>!liveCtx,getTexParameter(){if(allocMode==="query")throw Error("query");return receipt}};
 const THREE={RedFormat:1,UnsignedByteType:2,LinearFilter:3,ClampToEdgeWrapping:4,Data3DTexture:class {
  constructor(data,...d){const [width,height,depth]=d;this.id=stash.length;this.image={data,width,height,depth};this.source={};this.disposed=0;this.bytes=new Uint8Array(width*height*depth);stash.push(this)}
  dispose(){this.disposed++;}
 }};
 const renderer={properties:{get:x=>({__webglTexture:x.handle})},initTexture(x){allocs.push(x.id);if(allocMode!=="noHandle")x.handle={};if(allocMode==="throw")throw Error("alloc");if(allocMode!=="skip")x.onUpdate?.(x);if(allocMode==="lost")liveCtx=false;}};
 const dims=[256,256,8],t={dims,rb:{}},srcPort={gen:3,post:(m,tr)=>{msgs.push(m);return postOk}};
 const source={dims,cellPort:srcPort,slotKey:"a",postedJob:null};
 let managerState="building";
 const scS={reserve:null,reserveFailKey:"",want:"1|6",src:source,tex:null,texKey:"",upKey:"",upTex:null,upSource:null,seq:0,
  ready:null,pendingField:null,trialTransfer:null,trialPublication:null,mgr:{get state(){return managerState},dispose(){},resumeUpload(){if(hardError)return false;resumed++;return true}},t0:0,skip:null};
 const section={on:true},bench={},settings={cut:true};
 let planes=[{cut:true,target:{kind:"preset",key:"a"}}],unifs=null;
 const disposeSegCutSkip=()=>{scS.skip=null},dropCellUpload=()=>{},skipDummy=()=>{},dummyEdit=null,segCutDispose0=null;
 let segCutDispose,dropUnsubmittedSegCutStorage;
 const sectionUploadQueue=createUploadQueue({now:()=>tms,bytesPerTick:256<<10,budgetMs:1,copy:(j,z0,z1)=>{
  if(stopCopy){stopCopy=false;throw Error('copy aborted')}
  if(silentLost){liveCtx=false;return}
  const n=j.dims[0]*j.dims[1],bytes=j.src.image.data.subarray(z0*n,z1*n);
  j.tex.bytes.set(bytes,z0*n);copied.push(bytes.byteLength);
 }});
 `+sliced+dis+failure+core+`
 trackSegCutPosts(source,srcPort);
 const bytes=Uint8Array.from({length:256*256*8},(_,i)=>i*31+i/117|0);
 const r={bytes,mask:6,workerMs:25,totalMs:75,fieldJob:7,input:5};
 return {r,scS,stash,allocs,copied,srcPort,source,set(options){
  ({strict=strict,mild=mild,quiet=quiet,near=near,receipt=receipt,allocMode=allocMode,postOk=postOk,liveCtx=liveCtx,managerState=managerState,stopCopy=stopCopy,silentLost=silentLost,hardError=hardError}=options);},
  post:(id=7,input=5)=>srcPort.post({t:"scbuild",id,input}),
  setKey:k=>{scS.want=k;source.postedJob=null;dropSegCutReservation();},
  reserve:()=>reserveSegCutStorage(scS.want,t),
  reservation:r=>segCutReservationFor(scS.want,t,r),
  allowed:r=>canAdoptSegCutResult(scS.want,t,r),
  stage:(r,place)=>stageSegCutUpload(r,t,true,place),
  frame:()=>{frameNo++;tms+=1000/72;tickSegCutUpload(scS.want,t)},
  tick:()=>tickSegCutUpload(scS.want,t),
  resume:k=>resumeSegCutUpload(k,t), bodyBusy:x=>{t.rb.busy=x},
  resumed:()=>resumed,
  replaceSource(){scS.src={...source};},
  shape(){scS.upTex.image.height--;},
  handle(){scS.upTex.handle={};},
  parked:k=>{scS.want=k;},
  pending:()=>sectionUploadQueue.pending,
  cancel(){planes=[];segCutDropUnused()}, hideStorage(){dropUnsubmittedSegCutStorage()},
  dispose:()=>segCutDispose(),
 };`)(memfn);
}
let totals=0;
const yes=(x,n)=>{assert(x,n);totals++},eq=(x,y,n)=>{assert.deepEqual(x,y,n);totals++};
const setup=(known=true)=>{const z=make();if(known){z.post();z.reserve()}eq(z.stage(z.r,1),true);z.frame();eq(z.copied,[262144]);eq(z.scS.tex,null);return z};
const eu=()=>Promise.resolve();
{
 const z=setup();z.setKey('1|2');z.frame();eq(z.copied,[262144]);z.parked('1|6');yes(z.resume('1|6'));eq(z.resumed(),1);
 z.frame();await eu();eq(z.copied,[262144,262144]);eq(z.scS.tex.bytes,z.r.bytes);eq(z.allocs.length,1);
}
for(const [id,stop] of [['unverified',null],['new source',z=>z.replaceSource()],['wrong queue key',z=>{z.scS.upKey='wrong-tick'}],['stale shape',z=>z.shape()],['stale handle',z=>z.handle()],['dirty',z=>z.set({quiet:false})],['lost context',z=>z.set({liveCtx:false})],['manager broken',z=>z.set({hardError:true})]]){
 const z=setup(!!stop);stop?.(z);
 eq(z.resume('1|6'),false,id);eq(z.resumed(),0);
 if(id==='dirty'||id==='lost context'){z.frame();eq(z.copied,[262144]);eq(z.scS.tex,null);}
 if(id==='new source')z.frame();
 if(id==='new source')eq(z.copied,[262144]);
 z.dispose();eq(z.scS.tex,null);
}
{
 const z=setup();z.setKey('1|2');const r={...z.r,bytes:Uint8Array.from(z.r.bytes,x=>255-x),mask:2,fieldJob:8};z.stage(r,1);
 eq(z.resume('1|6'),false,'old key cannot resume after B took same storage');
 eq(z.resume('1|2'),false,'new key reused old storage, does not inherit original receipt directly');
 // Such replacement may legally retain the immutable handle; adopting this would need a separate test.
 z.frame();await eu();eq(z.scS.tex,null);z.frame();await eu();eq(z.scS.tex.bytes,r.bytes);eq(z.allocs.length,1);
}
{
 const z=setup();z.set({stopCopy:true});z.frame();await eu();
 eq(z.scS.tex,null);eq(z.scS.upFailKey,'1|6');eq(z.resume('1|6'),false);eq(z.stash[0].disposed,1);
 yes(z.stage(z.r,1));z.frame();z.frame();await eu();
 eq(z.scS.tex.bytes,z.r.bytes);eq(z.allocs.length,2);
}
{
 const z=setup();z.frame();eq(z.pending(),0,'callback is deferred after the last copy');
 eq(z.resume('1|6'),false);z.cancel();await eu();eq(z.scS.tex,null);eq(z.stash[0].disposed,1);
}
{
 const z=setup();z.setKey('1|2');z.parked('1|6');yes(z.resume('1|6'));z.frame();z.setKey('1|2');await eu();eq(z.scS.tex,null,'late completion cannot publish old mask');eq(z.stash[0].disposed,1);
}
{
 const z=setup();z.setKey('1|2');z.parked('1|6');yes(z.resume('1|6'));z.set({silentLost:true});z.frame();await eu();
 eq(z.pending(),0);eq(z.scS.tex,null,'nonthrowing last slice lost its context; never publish incomplete R8');
 eq(z.scS.upFailKey,'1|6');eq(z.stash[0].disposed,1);eq(z.copied,[262144]);
}
{
 const z=setup();z.setKey('1|2');z.bodyBusy(true);z.parked('1|6');
 yes(z.resume('1|6'),'matching verified owner during ordinary rebuild');
 for(let i=0;i<3;i++)z.frame();eq(z.copied,[262144]);eq(z.scS.tex,null);
 z.bodyBusy(false);z.frame();await eu();eq(z.scS.tex.bytes,z.r.bytes);eq(z.allocs.length,1);
}
{
 const z=setup();z.setKey('1|2');z.bodyBusy(true);z.parked('1|6');yes(z.resume('1|6'));
 z.frame();z.cancel();await eu();eq(z.scS.tex,null);eq(z.stash[0].disposed,1);
}
console.log(JSON.stringify({scope:'actual emitted viewer block + stock queue fixture',assertions:totals}));
