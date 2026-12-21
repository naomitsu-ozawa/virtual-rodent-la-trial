import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const [baseDir, viewerPath, expected='fixed']=process.argv.slice(2);
const read=p=>readFileSync(p,'utf8');
const stock=read(resolve(baseDir,'vr-view-compare-1293.js'));
const next=viewerPath?read(viewerPath):stock;
const block=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert(i>=0&&j>i,'missing '+a);return s.slice(i,j);};
const queueFn=Function(block(read(resolve(baseDir,'vr-data-switch-compare-1264.js')),'export function createUploadQueue','// The page is quiet').replace('export ','')+'\nreturn createUploadQueue')();
const sliced=block(next,'  const slicedTexture=','  // a small texture');
const release=block(next,'  const dropSegCutReservation=','  // With neither another');
const core=block(next,'  const segCutUploadFailed=','  // Under identical source');
const transfer=block(next,next.includes('  const segCutStorageReceipt=')?'  // The receipt belongs':'  const sectionUploadQueue=','  const scS=');
const visibility=block(next,"      const key=scS.gen+'|'+other;","      if(scS.mgr.state==='error')dropSegCutReservation();");
function make(){
 return Function('createUploadQueue','assert',`
 let time=1000,frameNo=0,alive=true,context=true,replaceDuringCopy=null,textureId=0,handleId=0,batch=0,propsReads=0,glQueries=0,ctxEvents=0,emptyNext=null,lateFirst=false;
 const copies=[],requests=[],allocations=[],removedHandles=[],logs=[];
 const gl={TEXTURE_3D:0x806f,TEXTURE_IMMUTABLE_LEVELS:0x82df,isContextLost:()=>!context,
  getTexParameter(){glQueries++;return 1}};
 const THREE={RedFormat:1,UnsignedByteType:2,LinearFilter:3,ClampToEdgeWrapping:4,Data3DTexture:class {
  constructor(data,width,height,depth){this.id=++textureId;this.image={data,width,height,depth};this.source={};this.properties={};}
  dispose(){this.disposed=(this.disposed||0)+1;if(this.properties.__webglInit&&!this.properties.__cacheKey)throw Error('missing native source cache key');if(this.properties.__webglTexture)removedHandles.push(this.properties.__webglTexture.id);}
 }};
 const dims=[256,256,8],n=dims[0]*dims[1]*dims[2];
 const toHandle=()=>({id:++handleId,bytes:new Uint8Array(n)});
 const handle=tex=>tex.properties.__webglTexture;
 const replace=(tex,kind)=>{if(kind==='missing')delete tex.properties.__webglTexture;else tex.properties.__webglTexture=toHandle();return handle(tex);};
 const renderer={properties:{get(tex){propsReads++;return tex.properties}},initTexture(tex){allocations.push(tex);tex.properties.__webglInit=true;tex.properties.__cacheKey='R8';if(emptyNext){const mode=emptyNext;emptyNext=null;if(mode==='throw'){delete tex.properties.__cacheKey;throw Error('native create failed');}tex.properties.__webglTexture=mode==='null'?null:undefined;}else replace(tex);tex.onUpdate?.(tex)},
  copyTextureToTexture(src,tex){const z0=slabBox.min.at,z1=slabBox.max.at,h=handle(tex);
   if(!h&&lateFirst){lateFirst=false;replace(tex);return}
   assert(h,'copy attempted with no handle');
   const size=dims[0]*dims[1],start=z0*size,end=z1*size;
   copies.push({batch,id:h.id,z0,z1,count:end-start});
   h.bytes.set(src.image.data.subarray(start,end),start);
   if(replaceDuringCopy&&replaceDuringCopy.at===z1){replace(tex,replaceDuringCopy.kind);replaceDuringCopy=null}
  }
 };
 const slabBox={min:{set(x,y,z){this.at=z}},max:{set(x,y,z){this.at=z}}},slabAt={set(){}};
 const sectionCadence={allow:()=>strict,allowFeed:()=>false,allowCopy:()=>false,nearRate:()=>true};
 let strict=true,frameFault=false,shotRequested=false;
 const uploadQueue={pending:0},session={frameRate:72,visibilityState:'visible'},ui={},hist={},bench={},anBench={},selfCheck={},pending=[],maxPendingTimers=5;
 const performance={now:()=>time},partLogEv=(...x)=>logs.push(x),sectionAlive=()=>alive,cellInputBusy=()=>false;
 const t={dims,rb:{busy:false}},port={gen:3,post:()=>true};
 const source={dims,cellPort:port,postedJob:null,slotKey:'a'};
 const discard=()=>{manager.dispose();alive=false};
 let waiting=null,received=null,resumes=0;
 const manager={state:'ready',kids:true,dispose(){this.state='error';waiting=null;received=null},
  resumeUpload(){this.state='ready';waiting=null;received=null;resumes++;return true},
  request(mask){this.state='building';received=null;waiting=mask;requests.push(mask)},
  tick(){if(!received)return null;const result=received;received=null;return result;}};
 const bits=new Map();
 const bytes=m=>{if(!bits.has(m))bits.set(m,Uint8Array.from({length:n},(_,i)=>1+((i*17+((i/dims[0])|0)*13+m*41) % 254)));return bits.get(m);};
 const result=m=>({bytes:bytes(m),mask:m,workerMs:11,totalMs:25,fieldJob:8,input:5});
 const scS={mgr:manager,src:source,gen:1,seq:0,want:'1|6',t0:time,upTex:null,upKey:'',upSource:null,upDemand:'',upStageFrame:-1,upTickFrame:-1,
  tex:null,texKey:'',texSource:null,texOthers:0,skip:null,upFailKey:'',upRetryKey:'',upRetryAt:0,upRetryUsed:0,trialDemand:null,
  trialTransfer:null,trialPublication:null,pendingField:null,reserve:null,reserveFailKey:''};
 const settings={cut:true},section={on:true},planes=[{cut:true,target:{kind:'preset',key:'a'}}];
 const disposeSegCutSkip=()=>{scS.skip=null},dropCellUpload=()=>{},skipDummy=()=>null,unifs=null;
 let segCutDispose,segCutDropUnused,dropUnsubmittedSegCutStorage;
 `+sliced+transfer+release+core+`
 trackSegCutPosts(source,port);
 const view=(other)=>{const slot=0,kids=true;++batch;++frameNo;time+=1000/72;`+visibility+`};
 const waits=(count,current)=>{for(let k=0;k<count;k++)view(current);};
 return {scS,bytes,copies,requests,allocations,removedHandles,logs,
  stage(m,known=true){if(known){manager.state='building';port.post({t:'scbuild',id:8,input:5});reserveSegCutStorage(scS.want,t);assert(scS.reserve);manager.state='ready'}return stageSegCutUpload(result(m),t,true,1)},
  view,waits,makeMissing(kind){emptyNext=kind;},enableLate(){lateFirst=true;},replace(kind){return replace(scS.upTex,kind)},
  missingKey(){delete scS.upTex.properties.__cacheKey;},
  registryLost(){const foreign=toHandle();renderer.properties={get(){return {__webglTexture:foreign,__cacheKey:'foreign',__webglInit:true}}};return foreign;},
  replaceDuringCopy(at,kind){replaceDuringCopy={at,kind}},
  snapshot(){return handle(scS.tex)?.bytes;}, currentHandle(){return handle(scS.upTex);},props:()=>propsReads,gls:()=>glQueries,events:()=>ctxEvents,
  response(m){assert.equal(waiting,m);manager.state='ready';received=result(m);waiting=null;},
  cancel(){planes.length=0;segCutDropUnused()}, retarget(){scS.src={...source};}, close(){segCutDispose();discard()},
  body(x){t.rb.busy=x}, strict(x){strict=x}, lose(){context=false;ctxEvents++}, addTime(ms){time+=ms}, resumes:()=>resumes,
  pending:()=>sectionUploadQueue.pending, remaining:()=>sectionUploadQueue.bytesLeft
 };
 `)(queueFn,assert);
}
const flush=async()=>{await Promise.resolve();await Promise.resolve()};
const initial=(known=true)=>{const z=make();assert(z.stage(6,known));z.view(6);assert.deepEqual(z.copies.map(c=>[c.z0,c.z1]),[[0,4]]);assert.equal(z.scS.tex,null);return z};
if(expected==='reproduce'){
 const z=make();z.makeMissing('null');z.enableLate();assert(z.stage(6,false));z.view(6);z.view(6);await flush();
 assert(z.scS.tex,'Stock ordinary must publish the damaged transfer');
 assert.deepEqual(z.copies.map(c=>[c.z0,c.z1]),[[4,8]]);
 assert.equal(z.events(),0,'no generated context loss');
 assert.equal(z.resumes(),0,'Resume test denied but existing transfer still advanced');
 const missed=z.snapshot().reduce((n,x,i)=>n+(x!==z.bytes(6)[i]),0);
 assert.equal(missed,262144);
 console.log(JSON.stringify({published:!!z.scS.tex,incorrectR8Bytes:missed,bytesExpected:z.bytes(6).byteLength,contextEvents:z.events(),logicalResumes:z.resumes(),copies:z.copies,requests:z.requests}));process.exit(0);
}
assert.notEqual(next,stock,'pass actual fixed viewer or run explicit reproduce mode');
assert.equal(next.slice(0,next.indexOf('  // The receipt belongs')),stock.slice(0,stock.indexOf('  const sectionUploadQueue=')),'everything before the section queue byte-identical');
const tail=s=>s.slice(s.indexOf("      // One retry per exact mask and source"));
assert.equal(tail(next),tail(stock),'remaining viewer (quiet retry, all frame loops) byte-identical');
assert.equal(block(next,'  const segCutQuiet=','  // A stock ordinary allocation'),block(stock,'  const segCutQuiet=','  // A stock ordinary allocation'),'all time, graphics and copy budgets byte-identical');
let count=0;
function done(z,m,before=0){
 assert(z.scS.tex,'a valid fresh transfer must become visible');
 assert.equal(z.scS.texKey,'1|'+m);
 assert.deepEqual(z.snapshot(),z.bytes(m),'all R8 bytes in published native storage');
 assert.deepEqual(z.copies.slice(before).map(c=>[c.z0,c.z1]),[[0,4],[4,8]],'exact complete z=0 base transfer');
 assert(z.copies.every(c=>c.count<=256<<10),'transfer cap unchanged');
 assert.equal(z.copies[before].id,z.copies[before+1].id,'same native storage from first to final slice');
 assert.equal(z.pending(),0);
 count++;
}
async function restart(z,m,{retry=false}={}){
 if(retry){z.addTime(750);z.view(m)}
 z.response(m);
 z.view(m); // receipt frame
 assert.equal(z.scS.tex,null);
 z.view(m); // stage frame
 assert.equal(z.scS.tex,null);
 z.view(m); // first fresh copy
 assert.equal(z.scS.tex,null);
 z.view(m); // last fresh copy
 await flush();
}
for(const kind of ['replace','missing']){
 const z=initial();z.view(2);const foreign=z.replace(kind);
 z.view(6);await flush();
 assert.equal(z.scS.tex,null);
 assert.equal(z.pending(),0);
 assert.equal(z.resumes(),0);
 assert.equal(z.events(),0);
 assert.equal(z.copies.length,1);
 assert.deepEqual(z.requests,[2,6]);
 assert.deepEqual(z.removedHandles,[z.copies[0].id],'Only original managed handle may be deleted');
 await restart(z,6);
 assert.notEqual(z.copies[1].id,foreign?.id);
 done(z,6,1);
}
for(const phase of ['between slabs', 'inside last copy', 'after last copy']){
 const z=initial();
 if(phase==='between slabs')z.replace('replace');
 else if(phase==='inside last copy')z.replaceDuringCopy(8,'replace');
 z.view(6);
 if(phase==='after last copy')z.replace('missing');
 await flush();
 assert.equal(z.scS.tex,null,phase);
 assert.equal(z.events(),0,phase);
 assert.equal(z.pending(),0,phase);
 assert.equal(z.scS.upFailKey,'1|6',phase);
 assert.deepEqual(z.removedHandles,[z.copies[0].id],phase);
 const before=phase==='between slabs'?1:2;
 assert.equal(z.copies.length,before,phase);
 await restart(z,6,{retry:true});
 done(z,6,before);
}
{
 const z=initial();
 z.view(2);z.body(true);z.view(6);
 assert.equal(z.resumes(),1);
 assert.equal(z.pending(),1);
 assert.equal(z.remaining(),262144);
 z.waits(5,6);await flush();assert.equal(z.scS.tex,null);assert.equal(z.copies.length,1);
 z.body(false);z.view(6);await flush();assert.equal(z.allocations.length,1);
 assert.equal(z.gls(),1,'only prior speculative allocation queries the GL implementation');
 done(z,6);
}
{
 const z=initial();z.view(2);z.replace('replace');z.body(true);z.view(6);z.waits(4,6);await flush();
 assert.equal(z.pending(),0);assert.equal(z.resumes(),0);assert.equal(z.scS.tex,null);assert.equal(z.copies.length,1);
 z.body(false);await restart(z,6);done(z,6,1);
}
{
 const z=initial(false);z.view(2);z.view(6);await flush();
 assert.equal(z.resumes(),0);assert.equal(z.gls(),0);assert.equal(z.allocations.length,1);done(z,6);
}
{
 const z=initial();z.view(2);const foreign=z.replace();
 z.response(2);z.view(2);z.view(2);await flush();
 assert.equal(z.scS.tex,null);assert.equal(z.allocations.length,2);
 assert.notEqual(z.currentHandle(),foreign);
 assert.equal(z.removedHandles.includes(foreign.id),false);
 z.waits(2,2);await flush();done(z,2,1);
}
{
 const z=initial();z.view(2);const reused=z.currentHandle();
 z.response(2);z.view(2);z.view(2);await flush();
 assert.equal(z.allocations.length,1,'verified storage can still be overwritten by B from z=0');
 assert.equal(z.currentHandle(),reused);assert.equal(z.removedHandles.length,0,'old waiter cannot dispose the newer owner');
 z.waits(2,2);await flush();done(z,2,1);
}
{
 const z=initial();z.view(2);const reused=z.currentHandle();z.response(2);z.view(2);z.view(2);await flush();
 z.view(2);assert.equal(z.currentHandle(),reused);assert.deepEqual(z.copies.map(c=>[c.z0,c.z1]),[[0,4],[0,4]]);
 const foreign=z.replace('replace');
 z.view(2);await flush();
 assert.equal(z.scS.tex,null,'fresh z=0 handover with inherited handle may not publish after a later remap');
 assert.equal(z.copies.length,2);assert.equal(z.removedHandles.includes(foreign.id),false);
 await restart(z,2,{retry:true});done(z,2,2);
}
{
 const z=initial(false);z.replace('replace');z.view(6);await flush();
 assert.equal(z.scS.tex,null,'ordinary copy may not publish if its observed handle is remapped');
 assert.equal(z.copies.length,1);assert.equal(z.gls(),0);assert.deepEqual(z.removedHandles,[z.copies[0].id]);
 await restart(z,6,{retry:true});done(z,6,1);
}
for(const stop of ['cancel half','cancel after last','shutdown half','shutdown after last','context loss after last','retarget after last']){
 const z=initial(),last=stop.includes('after last');
 if(last)z.view(6);
 if(stop.startsWith('retarget'))z.retarget();
 else if(stop.startsWith('context loss'))z.lose();
 else{
  const foreign=z.replace('replace');
  if(stop.startsWith('cancel'))z.cancel();else z.close();
  assert.equal(z.removedHandles.includes(foreign.id),false,stop);
 }
 await flush();assert.equal(z.scS.tex,null,stop);assert.equal(z.pending(),0,stop);count++;
}
for(const kind of ['null','undefined']){
 const z=make();z.makeMissing(kind);assert(z.stage(6,false));await flush();
 assert.equal(z.pending(),0,'null destination must be removed synchronously before any tick');
 assert.equal(z.scS.tex,null);assert.equal(z.scS.upTex,null);assert.equal(z.scS.upFailKey,'1|6');
 z.waits(3,6);assert.deepEqual(z.copies,[]);assert.deepEqual(z.requests,[]);
 assert.equal(z.allocations[0].disposed,1,'r186 may own a cache entry even when native object null');
 await restart(z,6,{retry:true});assert.equal(z.gls(),0);done(z,6);
}
{
 const z=initial();z.missingKey();z.view(6);await flush();
 assert.equal(z.scS.tex,null);assert.equal(z.scS.upFailKey,'1|6');
 assert.deepEqual(z.removedHandles,[z.copies[0].id],'restore verified registry key to dispose own handle');
 await restart(z,6,{retry:true});done(z,6,1);
}
{
 const z=initial();const foreign=z.registryLost();z.view(6);await flush();
 assert.equal(z.scS.tex,null);assert.equal(z.scS.upFailKey,'1|6');assert.equal(z.pending(),0);
 assert.deepEqual(z.removedHandles,[],'no deletion through an unknown new registry');
 assert.equal(z.logs.some(a=>a[1]==='release quarantined: owner changed'),true);
 assert(!z.removedHandles.includes(foreign.id));assert(!z.allocations[0].onUpdate);
 count++;
}

{
 const z=make();z.makeMissing('throw');assert(z.stage(6,false));await flush();
 assert.equal(z.scS.upFailKey,'1|6');assert.equal(z.pending(),0);assert.equal(z.scS.tex,null);
 assert.equal(z.allocations[0].disposed,undefined,'no blind disposal of a partial native initialization');
 assert.equal(z.logs.some(a=>a[1]==='release quarantined: unproven Three cache entry'),true);
 await restart(z,6,{retry:true});assert.equal(z.gls(),0);done(z,6);
}
{
 const z=make();z.makeMissing('null');assert(z.stage(6,false));await flush();
 z.addTime(750);z.view(6);z.response(6);z.view(6);z.makeMissing('null');z.view(6);await flush();
 assert.equal(z.pending(),0);assert.equal(z.scS.tex,null);assert.deepEqual(z.copies,[]);
 z.addTime(750);z.waits(5,6);assert.deepEqual(z.requests,[6],'unchanged one quiet retry, no busy loop');
 assert.deepEqual(z.allocations.map(t=>t.disposed),[1,1]);assert.equal(z.gls(),0);
 count++;
}
console.log(JSON.stringify({result:'PASS',scenarios:count,fixture:'exact emitted viewer closures + original upload queue; a fake 3D renderer tracks all content per native handle'}));
