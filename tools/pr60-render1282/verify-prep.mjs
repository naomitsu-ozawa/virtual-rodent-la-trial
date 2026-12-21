import assert from 'node:assert/strict';
import vm from 'node:vm';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const site=process.argv[2];
assert(process.argv.length===3&&site&&process.env.PR_NUMBER==='60','PR 60 only');
const old=await import(pathToFileURL(resolve(site,'vr-volume-prep-compare-1281.js')).href);
const {createVolumePrep,prepWorkerSource}=await import(pathToFileURL(resolve(site,'vr-volume-prep-compare-1282.js')).href);
const vb=()=>({data:new Uint8Array(3*3*3*2).buffer,dims:[3,3,3],calib:[1,0,0],brick:8,half:false});
const cls=()=>({dims:[3,3,3],editSourceDims:[3,3,3],src:vb().data,calib:[1,0,0],editDescs:[],childItems:[{key:'example',runsBySlice:[new Uint16Array([0,0,1]),new Uint16Array(0),new Uint16Array(0)],segMask:1}],regionItems:[],order:['bone'],state:{bone:{active:true,enabled:true,min:0,max:1}},brickDimsFull:[1,1,1],mask:-1});
let checks=0;
const eq=(...args)=>{assert.equal(...args);checks++};
const deep=(...args)=>{assert.deepEqual(...args);checks++};
const count=p=>{let calls=0;const result=p.then(x=>{calls++;return {x}},e=>{calls++;return {e}});return {result,count:()=>calls}};
const withTimers=async cb=>{
 const priorSet=globalThis.setTimeout,priorClear=globalThis.clearTimeout;
 let next=0;const queued=new Map(), cleared=[];
 globalThis.setTimeout=(f,delay)=>{eq(delay,0);const id=next++;queued.set(id,f);return id};
 globalThis.clearTimeout=id=>{queued.delete(id);cleared.push(id)};
 try {await cb({queued,cleared,run(id){const f=queued.get(id);queued.delete(id);f()}})}
 finally {globalThis.setTimeout=priorSet;globalThis.clearTimeout=priorClear;}
};
await withTimers(async ({queued,cleared,run})=>{
 let gated=0;
 const p=old.createVolumePrep({makeWorker:()=>null,mayCollectLocalChildPrefix:()=>{gated++;return true;}});
 const t=count(p.cls(cls()));
 p.dispose();eq(queued.size,1);eq(cleared.length,0);
 run(0);eq(p.stats.local,1);eq(gated,1);eq((await t.result).x.t,'cls');eq(t.count(),1);
});
await withTimers(async ({queued,cleared})=>{
 let gated=0, progress=0;
 const p=createVolumePrep({makeWorker:()=>null,mayCollectLocalChildPrefix:()=>{gated++;return true;}});
 const t=count(p.cls(cls(),()=>progress++)), other=count(p.volume(vb()));
 const [ct,vt]=queued.values();
 eq(queued.size,2);p.dispose();p.dispose();
 eq(p.disposed,true);deep(cleared,[0,1]);eq(queued.size,0);
 for(const x of [t,other]){const {e}=await x.result;eq(e.message,'disposed');eq(x.count(),1);}
 ct();vt(); // a stale timer is harmless even if the scheduler had retrieved it before cancellation
 eq(gated,0);eq(progress,0);deep(p.stats,{worker:0,local:0});eq(t.count(),1);eq(other.count(),1);
 const late=await count(p.volume(vb())).result;eq(late.e.message,'disposed');eq(queued.size,0);
});
await withTimers(async ({cleared,run})=>{
 let gate=true, rows=0;
 const p=createVolumePrep({makeWorker:()=>null,mayCollectLocalChildPrefix:()=>gate});
 const a=p.cls(cls(),()=>rows++);gate=false;run(0);
 const x=await a;
 eq(x.t,'cls');eq(x.child.prefix,undefined);eq(x.child.rg[0],1);eq(x.warnings.length,0);eq(rows,2);
 const b=p.volume(vb());run(1);eq((await b).t,'volume');
 deep(p.stats,{worker:0,local:2});p.dispose();deep(cleared,[]);
});
await withTimers(async ({cleared,run})=>{
 let rows=0;
 const p=createVolumePrep({makeWorker:()=>null});
 const a=count(p.cls(cls(),()=>{rows++;p.dispose()}));
 const b=count(p.volume(vb()));
 run(0);
 eq((await a.result).e.message,'disposed');eq((await b.result).e.message,'disposed');eq(rows,1);eq(a.count(),1);eq(b.count(),1);
 deep(cleared,[0,1]);deep(p.stats,{worker:0,local:1});
});
{
 const source=prepWorkerSource(), self={}; let worker, transferred;
 self.postMessage=data=>queueMicrotask(()=>worker.onmessage({data}));
 vm.runInNewContext(source,{self,Uint8Array,Uint16Array,Int32Array,ArrayBuffer,Math,performance});
 const p=createVolumePrep({makeWorker:()=>worker={postMessage(data,tr){transferred=tr;self.onmessage({data});},terminate(){}}});
 let progress=0;const job=cls(),t=await p.cls(job,()=>progress++);
 eq(t.t,'cls');eq(t.child.prefix[3],1);eq(progress,2);deep(p.stats,{worker:1,local:0});eq(transferred[0],job.src);
}
await withTimers(async ({queued,cleared})=>{
 let worker, posted, n=0, gated=0;
 const p=createVolumePrep({makeWorker:()=>worker={postMessage(data){posted=data},terminate(){n++;}},mayCollectLocalChildPrefix:()=>{gated++;return true}});
 const a=count(p.cls(cls()));
 deep(p.stats,{worker:1,local:0});eq(queued.size,0);p.dispose();p.dispose();
 eq((await a.result).e.message,'disposed');worker.onmessage({data:{id:posted.id,t:'cls'}});
 eq(a.count(),1);eq(n,1);eq(gated,0);deep(cleared,[]);
});
await withTimers(async ({queued})=>{
 let worker;
 const p=createVolumePrep({makeWorker:()=>worker={postMessage(){},terminate(){}}});
 const a=count(p.cls(cls()));
 worker.onerror({message:'injected'});
 eq((await a.result).e.message,'prep worker: injected');
 const b=count(p.volume(vb()));eq(queued.size,1);
 p.dispose();eq((await b.result).e.message,'disposed');eq(queued.size,0);
 deep(p.stats,{worker:1,local:0});
});
console.log(checks+' assertions passed (exact published 1281 baseline reproduces; generated worker, real pack and classifier, timer/disposal controlled; no WebXR).');
