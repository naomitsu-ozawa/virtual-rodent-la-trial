import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
const site=process.argv[2];assert.ok(site);
const code=name=>pathToFileURL(join(site,name));
const {comboWorkerSource,createComboRebuild}=await import(code('vr-combo-rebuild-compare-1262.js'));
const {createSegCutField,segCutFieldBytes}=await import(code('vr-segcut-field-compare-1262.js'));
const dims=[12,10,8],n=dims.reduce((a,b)=>a*b,1),C=4,chan=[2,0,3,1];
const mk=(len,fn)=>Uint8Array.from({length:len},(_,i)=>fn(i));
const cls={C,data:mk(n*C,i=>((i*13+(i>>4)*7)%11<7)?225:15)};
const dist={C,data:mk(n*C,i=>i%4===3?1:i%7<3?i%3:(i*17)%240)};
const rg=mk(2*n,i=>i%2?(i%199===0?1:0):0);
const kids=mk(n,i=>rg[i*2+1]);
const expected=(slot,mask)=>segCutFieldBytes(mk(n,i=>cls.data[i*C+chan[slot]]),kids,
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
