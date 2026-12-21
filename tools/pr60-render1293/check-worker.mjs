import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {Worker} from 'node:worker_threads';
import {performance} from 'node:perf_hooks';

const p=resolve(process.argv[2]),read=n=>readFileSync(join(p,n+'.js'),'utf8');
function block(s,a,b){const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert(x>=0&&y>x,a);return s.slice(x,y)}
const strip=s=>s.replace(/^import .*;.*$/gm,'').replace(/^export /gm,'');
const code=['vr-hide-field','distance-field-compare-1290','vr-segcut-field-compare-1293-resume','vr-combo-rebuild-compare-1293-resume'].map(n=>strip(read(n))).join('\n');
const lib=Function(code+'\nreturn {worker:comboWorkerSource(),rebuild:createComboRebuild,makeCut:createSegCutField}')();
const stock=['vr-hide-field','distance-field-compare-1290','vr-segcut-field-compare-1290','vr-combo-rebuild-compare-1290'].map(n=>strip(read(n))).join('\n');
assert.equal(lib.worker,Function(stock+'\nreturn comboWorkerSource()')(),'ordinary/section Worker Blob executable bytes changed');


const dims=[8,8,8],n=dims.reduce((x,y)=>x*y),chan=[0,1,-1,-1];
const c=new Uint8Array(n*4),g=new Uint8Array(n*2),distance=new Uint8Array(n*2),cl=new Uint8Array(n*2);
for(let i=0;i<n;i++){
 c[4*i]=cl[2*i]=(i&7)<3?255:0;c[4*i+1]=cl[2*i+1]=(i&7)>4?255:0;
 distance[2*i]=i&7;distance[2*i+1]=7-(i&7);
}
const cls={C:2,chan,data:cl},dist={C:2,data:distance};

// Exercise the actual emitted manager's logical hand-off; an older
// asynchronous result must still release the Worker serialization.
{
 const posts=[],port={gen:1,ready:()=>true,post:(m,tr)=>{posts.push(m);return true}};
 const m=lib.makeCut({cls,dist,chan,slot:0,kidsRg:g,dims,port,budgetMs:10,slabBytes:n});
 const pending=()=>posts.filter(x=>x.t==='scbuild');
 const push=mask=>{m.request(mask);for(let i=0;i<8;i++)m.tick();};
 push(2);assert.equal(pending().length,1);
 const one=pending()[0];
 const forged={t:'scfield',input:one.input,id:one.id,buf:Uint8Array.from({length:n},()=>19).buffer,ms:2};
 m.answer(forged);assert.equal(m.tick().bytes[0],19);
 push(0);assert.equal(pending().length,2);
 const superseded=pending()[1];assert(m.resumeUpload());
 push(2);assert.equal(pending().length,2,'superseded Worker may not be bypassed');
 m.answer({...forged,id:superseded.id,input:superseded.input});
 for(let i=0;i<8;i++)m.tick();assert.equal(pending().length,3);
 const fresh=pending()[2];assert.notEqual(fresh.id,superseded.id);
 m.answer({...forged,id:superseded.id,input:superseded.input});assert.equal(m.tick(),null);
 m.answer({...forged,id:fresh.id,input:fresh.input});assert.equal(m.tick().mask,2);assert.equal(m.tick(),null);
 port.ready=()=>false;m.request(0);m.tick();assert.equal(m.state,'error');assert(!m.resumeUpload());
}

// Real Worker+ordinary-alpha rebuild; borrowing logical owner recognition
// cannot move cut data while body is busy. WebGL publication separately
// covered by the extracted emitted queue/texture controls.
const next=read('vr-view-compare-1293'),base=read('vr-view-compare-1292');
const refresh=block(base,'  refreshCombo=()=>{','  // the rebuild object of a grid texture');
const tick=block(base,'  comboTick=()=>{','  // processed segments:');
const quiet=block(next,'  const segCutQuiet=','  const tickSegCutUpload=');
const resume=block(next,'  const checkedResumeStorage=','  const trackSegCutPosts=');
function make(){
 return Function('dims','c','g','cls','dist','lib','Worker','performance',`
 let refreshCombo,comboTick,comboMask=3,shown=3,frameFault=false,outsideBusy=false,stored=0,worker=null;
 const P={cls,dist},material={uniforms:{distInCls:{value:1}}},hideCur=()=>[new Uint8Array(256)];
 const scS={want:'a',mgr:{resumeUpload(){stored++;return true}}};
 const stageTex={image:{width:dims[0],height:dims[1],depth:dims[2]},handle:{}};
 const sectionUploadQueue={pending:1},renderer={properties:{get:t=>({__webglTexture:t.handle})}};
 const session={visibilityState:'visible'},maxPendingTimers=8,pending=[],sectionAlive=()=>true,ui={},bench={},anBench={},selfCheck={},shotRequested=false,hist={isOpen:false},uploadQueue={pending:false},cellInputBusy=()=>outsideBusy,gl={isContextLost:()=>false},sectionCadence={allow:()=>true};
 const comboT={dims,comboMask:3,combo:{image:{data:new Uint8Array(c)}}},changedCombo=new Set();
 const parse=r=>({busy:r.busy,content:r.contentMask,safe:r.safeMask});
 const shownMask=()=>shown,applyCombo=()=>{},bodyCopies=[];
 const makeWorker=()=>{
  const s={postMessage(m,tr){worker.postMessage(m,tr)},terminate(){}};
  worker=new Worker('const {parentPort}=require("worker_threads");const self={postMessage:(m,t)=>parentPort.postMessage(m,t)};'+lib.worker+';parentPort.on("message",data=>self.onmessage({data}));',{eval:true});
  worker.on('message',m=>s.onmessage({data:m}));return s;
 };
 const getRb=t=>{if(!t.rb)t.rb=lib.rebuild({dist,chan:cls.chan,dims,data:t.combo.image.data,mask:t.comboMask,upload:(a,b)=>bodyCopies.push([a,b]),uploadBytes:dims[0]*dims[1]*4,hide:{cls,rgs:[g]},makeWorker});return t.rb};
 `+refresh+tick+quiet+resume+`
 const body=getRb(comboT);
 scS.src={dims,rb:body};scS.upSource=scS.src;scS.upTex=stageTex;scS.upDemand='a';scS.upKey='RA';
 checkedResumeStorage.set(stageTex,{key:'RA',handle:stageTex.handle});
 return {frame(s){shown=s;comboTick();refreshCombo();return parse(body);},
  probe(k='a'){return {state:parse(body),quiet:segCutQuiet(comboT),resume:resumeSegCutUpload(k,comboT),copies:bodyCopies.length}},
  busy(x){outsideBusy=x},close(){body.dispose();return worker?.terminate();}};
 `)(dims,c,g,cls,dist,lib,Worker,performance);
}
const yieldWorker=()=>new Promise(r=>setTimeout(r,2));
{
 const before=make();
 try{
  assert(before.frame(1).busy);
  const again=before.frame(3);assert(!again.busy&&again.content===3);
  assert(before.probe().resume&&before.probe().copies===0);
 }finally{await before.close()}
 const after=make();
 try{
  after.frame(1);let bodyState;
  for(let i=0;i<1000;i++){
   bodyState=after.frame(1);
   if(after.probe('wrong').copies)break;
   await yieldWorker();
  }
  assert(after.probe('wrong').copies===1&&bodyState.busy&&bodyState.content===-1);
  const again=after.frame(3),logical=after.probe();assert(again.busy&&logical.resume&&!logical.quiet);
  after.busy(true);const dirty=after.probe();assert(!dirty.resume&&!dirty.quiet);after.busy(false);
  for(let i=0;i<1000;i++){if(!after.frame(3).busy)break;await yieldWorker()}
  const ready=after.probe();assert(!ready.state.busy&&ready.state.content===3&&ready.quiet&&ready.resume);
 }finally{await after.close()}
}
console.log(JSON.stringify({scope:'emitted field manager + real emitted ordinary Worker + existing queue condition',cases:['older worker serialization','worker hard failure','same-owner return before body upload','same-owner return after first body upload','input busy still blocks','copy gate only after body quiet']}));
