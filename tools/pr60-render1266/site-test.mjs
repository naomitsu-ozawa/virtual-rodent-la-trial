import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const site=process.argv[2];assert(site);
const read=name=>import(pathToFileURL(join(site,name)).href);
const {comboWorkerSource,createComboRebuild}=await read('vr-combo-rebuild-compare-1266.js');
const {createSegCutField,segCutFieldBytes}=await read('vr-segcut-field-compare-1266.js');
const {segCutFieldBytes:oldField}=await read('vr-segcut-field-compare-1262.js');
const dims=[12,10,8],n=dims.reduce((a,b)=>a*b,1),C=4,chan=[2,0,3,1];
const mk=(len,fn)=>Uint8Array.from({length:len},(_,i)=>fn(i));
const cls={C,data:mk(n*C,i=>((i*13+(i>>4)*7)%11<7)?225:15)};
const dist={C,data:mk(n*C,i=>i%4===3?1:i%7<3?i%3:(i*17)%240)};
const rg=mk(2*n,i=>i%2?(i%199===0?1:0):0);
const kids=mk(n,i=>rg[i*2+1]);
const expected=(slot,mask)=>oldField(mk(n,i=>cls.data[i*C+chan[slot]]),kids,
 chan.flatMap((v,j)=>j!==slot&&((mask>>j)&1)?[mk(n,i=>dist.data[i*C+v])]:[]),dims,{});
function setup({resident,fault}){
 let incoming=[],outgoing=[],posts=[],wk,clock=0,actualScope;
 function makeWorker(){
  wk={postMessage:(m)=>{posts.push(m);incoming.push(m)},onmessage:null,terminate(){}};
  actualScope={postMessage:m=>outgoing.push(m)};
  runInNewContext(comboWorkerSource(),{self:actualScope,setTimeout,performance,Date,Uint8Array,Math});
  return wk;
 }
 const rb=createComboRebuild({dist,chan,dims,data:new Uint8Array(4*n),mask:0,upload(){},makeWorker,slabBytes:n*C+1,budgetMs:.1,now:()=>++clock});
 async function drain(){
  while(incoming.length){
   const m=incoming.shift();
   if(fault?.enabled&&m.t==='scbuild'&&m.resident&&m.kids){
    outgoing.push({t:'scerror',id:m.id,message:'test shared data invalidated'});fault.enabled=false;
   }else await actualScope.onmessage({data:m});
  }
  while(outgoing.length)wk.onmessage({data:outgoing.shift()});
 }
 async function init(){
  if(resident){rb.request(15);for(let i=0;i<32&&rb.busy;i++){rb.tick();await drain()}}
 }
 return {rb,posts,drain,init};
}
async function trial(resident,fault){
 const ctx=setup({resident,fault});await ctx.init();
 let mgr;const port=ctx.rb.segCutPort(m=>mgr.answer(m));let before=ctx.posts.length;
 for(const [slot,mask] of [[0,14],[0,6],[1,13]]){
  if(!mgr||slot===1)mgr=createSegCutField({cls,dist,chan,slot,kidsRg:rg,dims,port,now:()=>Date.now(),slabBytes:128});
  mgr.request(mask);
  let result;
  for(let t=0;t<80&&!result;t++){result=mgr.tick();await ctx.drain()}
  assert.ok(result,JSON.stringify(ctx.posts.slice(before).map(o=>[o.t,o.name])));
  assert.equal(result.mask,mask);
  assert.deepEqual([...result.bytes],[...expected(slot,mask)]);
  before=ctx.posts.length;
 }
 // The C3 reader uses the same immutable original D columns too.
 const cells=[];
 const base=ctx.rb.segCutPort(m=>{if(m.t==='sccells')cells.push(m)});
 base.post({t:'sccells',id:1,chans:[chan[0],chan[2],chan[3]]});await ctx.drain();
 assert.equal(cells.length,1);assert.ok(Number.isInteger(cells[0].count));
 return {posts:ctx.posts,cell:cells[0],bytes:ctx.posts.filter(o=>o.t==='scslab'&&/^d/.test(o.name)).reduce((a,x)=>a+x.buf.byteLength,0)};
}
const cold=await trial(false),warm=await trial(true),fallback=await trial(true,{enabled:true});
assert.equal(warm.bytes,0);
assert.ok(cold.bytes>0&&fallback.bytes>0);
assert.equal(warm.cell.count,cold.cell.count);assert.ok(warm.cell.count>0);
assert.deepEqual([...new Uint8Array(warm.cell.buf||0)],[...new Uint8Array(cold.cell.buf||0)]);
assert.ok(warm.posts.some(p=>p.t==='scbuild'&&p.resident&&p.kids));
assert.ok(fallback.posts.some(p=>p.t==='scbuild'&&!p.resident&&p.kids));
console.log(JSON.stringify({passed:'lossless shared, cold, forced fallback, target changes, G carry, C3',coldDistanceBytes:cold.bytes,warmDistanceBytes:warm.bytes,forcedFailureDistanceBytes:fallback.bytes,cellCount:warm.cell.count}));

const v=new Uint8Array(n);
for(const [stride,offset] of [[1,0],[21,3],[80,0],[500,2],[100000,1]]){
 for(let i=0;i<n;i++)v[i]=(i%stride===offset||i===0||i===n-1)?1:0;
 for(const soft of [mk(n,i=>i%9===0?128:32),mk(n,i=>i%9===0?0:225)]){
  const d=mk(n,i=>i%251);
  assert.deepEqual(segCutFieldBytes(soft,v,[d],dims,{}),oldField(soft,v,[d],dims,{}));
 }
}
console.log('sparse, dense and boundary field bytes match baseline');

async function incompleteTrial({drops=1,switchMask=false,hardError=false,dropCol='soft'}={}){
 let clock=100, future=[], replies=[], events=[], worker, handle;
 let m;
 const makeWorker=()=>{
  const scope={postMessage:a=>replies.push(a)};
  runInNewContext(comboWorkerSource(),{self:scope,setTimeout,performance,Date,Uint8Array,Math});
  handle=scope.onmessage;
  worker={terminate(){},postMessage:a=>{events.push([clock,a]);future.push(a)}};
  return worker;
 };
 const rb=createComboRebuild({dist,chan,dims,data:new Uint8Array(n*C),mask:0,upload(){},makeWorker});
 m=createSegCutField({cls,dist,chan,slot:0,kidsRg:rg,dims,port:rb.segCutPort(a=>m.answer(a)),now:()=>clock,budgetMs:2,slabBytes:n+1});
 async function flush(){
  while(future.length){
   const a=future.shift();
   if(a.t==='scinit'&&dropCol==='init'&&drops>0){drops--;continue}
   if(a.t==='scslab'&&a.name===dropCol&&drops>0){drops--;continue}
   if(a.t==='scbuild'&&hardError){replies.push({t:'scerror',id:a.id,message:'unclassified worker error'});continue}
   await handle({data:a});
  }
  while(replies.length)worker.onmessage({data:replies.shift()});
 }
 const builds=()=>events.filter(([,a])=>a.t==='scbuild');
 const reinitializations=()=>events.filter(([,a])=>a.t==='scinit');
 m.request(14);assert.equal(m.tick(),null);await flush();
 assert.equal(builds().length,1);assert.equal(reinitializations().length,1);
 if(hardError){assert.equal(m.state,'error');clock+=1000;m.tick();await flush();assert.equal(builds().length,1);return}
 assert.equal(m.state,'feeding');
 clock=849;assert.equal(m.tick(),null);await flush();
 assert.equal(reinitializations().length,1);
 if(switchMask)m.request(6); // only the latest exact request can produce a result
 clock=850;assert.equal(m.tick(),null);await flush();
 assert.equal(builds().length,2);assert.equal(reinitializations().length,2);
 if(drops===0&&m.state==='ready'){
  const r=m.tick();assert.equal(r.mask,switchMask?6:14);
  assert.deepEqual([...r.bytes],[...expected(0,r.mask)]);
 }else assert.equal(m.state,'error');
 return {state:m.state,count:builds().length,retryTime:reinitializations()[1][0]};
}
assert.deepEqual(await incompleteTrial(),{state:'ready',count:2,retryTime:850});
assert.deepEqual(await incompleteTrial({switchMask:true}),{state:'ready',count:2,retryTime:850});
assert.deepEqual(await incompleteTrial({drops:2}),{state:'error',count:2,retryTime:850});
assert.deepEqual(await incompleteTrial({dropCol:'d0'}),{state:'ready',count:2,retryTime:850});
assert.deepEqual(await incompleteTrial({dropCol:'kids'}),{state:'ready',count:2,retryTime:850});
assert.deepEqual(await incompleteTrial({dropCol:'init'}),{state:'ready',count:2,retryTime:850});
await incompleteTrial({hardError:true});
console.log('incomplete exact input: lost class/distance/child, delayed bounded retry, supersession, persistent and unclassified faults');
