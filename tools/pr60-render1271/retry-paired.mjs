import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [oldStage,newStage=oldStage]=process.argv.slice(2);
const read=(stage,file)=>import(pathToFileURL(resolve(stage,file)).href);
const vanilla=await read(oldStage,'vr-segcut-field-compare-1270.js');
const fixed=await read(newStage,'vr-segcut-field-compare-1271.js');
const {comboWorkerSource,createComboRebuild}=await read(oldStage,'vr-combo-rebuild-compare-1270.js');
const {segCutFieldBytes:oldField}=await read(oldStage,'vr-segcut-field-compare-1262.js');
const dims=[12,10,8],n=dims.reduce((a,b)=>a*b,1),C=4,chan=[2,0,3,1];
const mk=(len,fn)=>Uint8Array.from({length:len},(_,i)=>fn(i));
const cls={C,data:mk(n*C,i=>((i*13+(i>>4)*7)%11<7)?225:15)};
const dist={C,data:mk(n*C,i=>i%4===3?1:i%7<3?i%3:(i*17)%240)};
const rg=mk(2*n,i=>i%2?(i%199===0?1:0):0);
const expected=(mask)=>oldField(mk(n,i=>cls.data[i*C+chan[0]]),mk(n,i=>rg[2*i+1]),
 chan.flatMap((v,j)=>j>0&&((mask>>j)&1)?[mk(n,i=>dist.data[i*C+v])]:[]),dims,{});
const maskOf=cs=>cs.reduce((m,c)=>m|(1<<chan.indexOf(c)),0);
async function trial(api,{last14Success=false}={}){
 let clock=0, pending=[], sent=[], replies=[], wk, scope, dropName='d3', dropBuildOnce=false;
 const rb=createComboRebuild({dist,chan,dims,data:new Uint8Array(4*n),mask:0,upload(){},makeWorker(){
  scope={postMessage:m=>replies.push(m)};
  runInNewContext(comboWorkerSource(),{self:scope,setTimeout,performance,Date,Uint8Array,Math});
  wk={postMessage:m=>{sent.push(m);pending.push(m)},terminate(){}};return wk;
 }});
 const m=api.createSegCutField({cls,dist,chan,slot:0,kidsRg:rg,dims,port:rb.segCutPort(a=>m.answer(a)),now:()=>clock,budgetMs:2,slabBytes:n+1});
 const builds=()=>sent.filter(m=>m.t==='scbuild');
 const trace=()=>builds().map(({chans})=>maskOf(chans));
 async function flush(deliver=true){
  while(pending.length){const msg=pending.shift();
   if(msg.t==='scslab'&&msg.name===dropName)continue;
   if(msg.t==='scbuild'&&dropBuildOnce&&maskOf(msg.chans)===14){
    dropBuildOnce=false;replies.push({t:'scerror',input:msg.input,id:msg.id,cutInputIncomplete:true});continue;
   }
   await scope.onmessage({data:msg});
  }
  if(deliver)while(replies.length)wk.onmessage({data:replies.shift()});
 }
 const tick=()=>assert.equal(m.tick(),null);
 m.request(6);tick();await flush();assert.equal(m.state,'feeding');
 clock=749;tick();await flush();assert.deepEqual(trace(),[6]);
 clock=750;tick();await flush();assert.equal(m.state,'error');assert.deepEqual(trace(),[6,6]);
 dropName=last14Success?null:'d1';dropBuildOnce=last14Success;
 m.request(14);tick();await flush();assert.equal(m.state,'feeding');
 clock=1500;tick();await flush(false);
 assert.equal(replies.length,1);const held=replies[0];assert.equal(held.t,last14Success?'scfield':'scerror');
 assert.deepEqual(trace(),[6,6,14,14]);
 const exhaustedInput=builds()[3].input;
 m.request(6);assert.equal(m.state,'error');tick();
 m.request(12);dropName=null;tick();
 const beforeDelivery=trace();
 await flush();
 if(m.state==='feeding'||m.state==='building'){tick();await flush();}
 const r=m.tick();assert.equal(r?.mask,12);assert.deepEqual(r?.bytes,expected(12));
 const inputAfter=builds()[4].input;
 m.request(14);const returnState=m.state;tick();await flush();
 const afterReturn=m.tick();
 return {trace:trace(),beforeDelivery,returnState,inputWasRenewed:inputAfter!==exhaustedInput,afterReturn:afterReturn?.mask??null};
}
const bad=await trial(vanilla);assert.deepEqual(bad.trace,[6,6,14,14,12,14]);assert.equal(bad.afterReturn,14);
const good=await trial(fixed);assert.deepEqual(good,{trace:[6,6,14,14,12],beforeDelivery:[6,6,14,14],returnState:'error',inputWasRenewed:true,afterReturn:null});
const goodLateSuccess=await trial(fixed,{last14Success:true});
assert.deepEqual(goodLateSuccess,{trace:[6,6,14,14,12,14],beforeDelivery:[6,6,14,14],returnState:'building',inputWasRenewed:false,afterReturn:14});
console.log(JSON.stringify({bad,good,goodLateSuccess}));
