import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const [dir,viewerPath,tracePath]=process.argv.slice(2);
const read=p=>readFileSync(p,'utf8');
const v=read(viewerPath), stock=read(resolve(dir,'vr-data-switch-compare-1264.js'));
const start='  const makeSectionUploadQueue=',endSection='  const scS=';
const block=(s,a,b)=>{
 const i=s.indexOf(a),j=s.indexOf(b,i+a.length);
 assert(i>=0&&j>i,'expected exact source: '+a);return s.slice(i,j);
};
const original=Function(block(stock,'export function createUploadQueue','// The page is quiet').replace('export ','')+'\nreturn createUploadQueue')();
const section=Function('createUploadQueue','env',`
 let now=0;const performance={now:()=>now};
 const scS={trialTransfer:{k:'a',firstCopy:null}};
 const segCutStorageChanged=(tex,key)=>env.changed(tex,key);
 const xyz=()=>({set(...where){this.at=where;}});
 const slabBox={min:xyz(),max:xyz()},slabAt=xyz();
 const renderer={copyTextureToTexture(src,dst,rect,at){env.copy(src,dst,rect.min.at,rect.max.at,at.at);}};
 `+block(v,start,endSection)+`
 return {q:sectionUploadQueue,observed:()=>scS.trialTransfer.firstCopy};
 `)(o=>original({...o,now:()=>0}),{copy:(...a)=>section.copy(...a),changed:(...a)=>section.changed(...a)});
section.changed=()=>false;
const CAP=256<<10;
function log(s){console.log(JSON.stringify(s));}
function stockWitness(){
 const dims=[256,255,8], per=dims[0]*dims[1], calls=[];
 const q=original({bytesPerTick:CAP,budgetMs:1,now:()=>0,copy:(j,a,b)=>calls.push([a,b])});
 q.add({key:'stock',dims,depth:dims[2],bytesPerSlice:per});assert.equal(q.tick(CAP),2);
 assert.deepEqual(calls,[[0,4],[4,5]]);
 const bytes=calls.reduce((n,[a,b])=>n+(b-a)*per,0);
 assert.equal(bytes,326400);
 log({stockBug:true,dims,calls,firstCallbackBytes:bytes,cap:CAP});
}
stockWitness();
// The emitted cadence caller must gate every use of this queue: no repeated
// spending in one frame even if apply/render asks before and after other work.
const gates=Function(`
 let frameNo=8,t=1000,normal=true,near=true,quiet=true,mild=true;const limits=[];
 const src={},scS={src,upSource:src,upDemand:'same',upStageFrame:7,upTickFrame:-1,t0:0};
 const session={frameRate:72},performance={now:()=>t};
 const sectionUploadQueue={pending:1,tick:(cap)=>limits.push(cap)};
 const sectionCadence={allow:()=>normal,nearRate:()=>near,allowCopy:()=>mild};
 const segCutQuiet=()=>quiet;
 `+block(v,'  const tickSegCutUpload=','  // A stock ordinary allocation')+`
 return {limits,state:(n,strict,atRate,idle,wait)=>{frameNo=n;normal=strict;near=atRate;quiet=idle;mild=wait},tick:()=>tickSegCutUpload('same',{})};
`)();
gates.tick();gates.tick();
gates.state(9,true,false,true,true);gates.tick();gates.tick();
gates.state(10,false,true,true,true);gates.tick();
gates.state(11,false,true,true,false);gates.tick();
gates.state(12,true,true,false,true);gates.tick();
assert.deepEqual(gates.limits,[CAP,1,1],'one actual eligible viewer callback, same near/mild policy');
log({viewerCadence:true,callbackLimits:gates.limits});
const modes=[];
async function transfer(name,dims,{mild=false,expect,physical=true}={}){
 const [w,h,d]=dims,n=w*h*d;
 assert(n<=20<<20);
 const src=Uint8Array.from({length:n},(_,i)=>(Math.imul(i,103)^i>>>9^i>>>23)&255);
 const dst=new Uint8Array(n), touched=new Uint8Array(n);
 let budget=0,written=0,calls=[],frames=[],settled=false,canonical=-1;
 section.copy=(input,output,min,max,to)=>{
  assert.equal(input,src);assert.equal(output,dst);assert.deepEqual(min,to);
  const [x0,y0,z0]=min,[x1,y1,z1]=max;
  assert(x0>=0&&x1<=w&&y0>=0&&y1<=h&&z0>=0&&z1<=d);
  assert(x1>x0&&y1>y0&&z1>z0);
  const seq=(z0*h+y0)*w+x0;assert(seq>canonical,'forward z/y/x start');canonical=seq;
  const plus=(x1-x0)*(y1-y0)*(z1-z0);
  budget+=plus; assert(budget<=CAP,'hard cumulative byte cap per frame');
  calls.push([...min,...max]);written+=plus;
  for(let z=z0;z<z1;z++)for(let y=y0;y<y1;y++){
   const off=(z*h+y)*w;
   assert(!touched.subarray(off+x0,off+x1).some(Boolean),'no byte uploaded twice');
   touched.fill(1,off+x0,off+x1);
   output.set(input.subarray(off+x0,off+x1),off+x0);
  }
 };
 const q=section.q;assert.equal(q.pending,0);
 q.add({key:name,dims,depth:d,bytesPerSlice:w*h,tex:dst,src});
 const done=q.whenDone(name).then(x=>{settled=x;return x});
 while(q.pending){
  assert.equal(q.bytesLeft,n-written);
  calls=[];budget=0;
  const mode=mild===true||mild==='alternate'&&frames.length%2;
  assert(q.tick(mode?1:CAP)>0,'every eligible callback must advance');
  assert(calls.length>0);
  assert.equal(calls.length,1,'one actual GL upload per eligible callback');
  if(mode)assert(calls[0][5]-calls[0][2]===1,'mild: at most one layer');
  frames.push({bytes:budget,boxes:calls});
  await Promise.resolve();
  if(q.pending)assert(!settled,'partial field published');
 }
 assert.equal(await done,true);assert.equal(q.bytesLeft,0);assert.equal(written,n);
 assert.deepEqual(dst,src,'all target R8 bytes reconstructed exactly');
 if(expect)assert.deepEqual(frames.map(x=>x.bytes),expect);
 const sha=createHash('sha256').update(src).digest('hex');
 log({name,dims,callbacks:frames.length,first:frames[0],last:frames.at(-1),total:written,max:Math.max(...frames.map(x=>x.bytes)),sha,mild});
 if(physical)modes.push({name,dims,sha,frames});
}
await transfer('codex fast odd budget',[256,255,8],{expect:[261120,261120]});
await transfer('whole normal 256 cube',[256,256,256],{expect:Array(64).fill(CAP)});
await transfer('mild odd near common',[256,255,8],{mild:true,expect:Array(8).fill(65280)});
await transfer('mild 64 KiB exact',[256,256,8],{mild:true,expect:Array(8).fill(65536)});
await transfer('mild nonstandard fitting plane remains whole',[512,300,3],{mild:true,expect:Array(3).fill(153600)});
await transfer('mild exact cap remains whole',[512,512,3],{mild:true,expect:Array(3).fill(CAP)});
await transfer('layer larger than cap',[513,512,2],{expect:[262143,513,262143,513]});
await transfer('oversize mixed cadence, odd terminal rows',[1000,531,3],{mild:'alternate'});
await transfer('cap plus one, virtual width',[5,52429,1],{mild:true,expect:[262140,5],physical:false});
await transfer('oversize row requires horizontal partial strips, virtual width',[262145,2,1],{mild:true,expect:[CAP,1,CAP,1],physical:false});
const q=section.q, put=(key,d=[513,512,2])=>q.add({key,dims:d,depth:d[2],bytesPerSlice:d[0]*d[1],tex:{},src:{}});
put('cancel');let end=q.whenDone('cancel');
assert.throws(()=>put('unrelated'),/invalid section upload job/);
section.copy=()=>{};q.tick(CAP);q.drop(k=>k==='cancel');assert.equal(await end,false);assert.equal(q.bytesLeft,0);
put('failure');end=q.whenDone('failure').catch(e=>e.message);q.tick(CAP);
section.changed=()=>true;assert.equal(q.tick(CAP),0);assert.equal(await end,'selective section upload storage changed');assert.equal(q.pending,0);
section.changed=()=>false;
put('clear');end=q.whenDone('clear');q.clear();assert.equal(await end,false);
if(tracePath){
 const {writeFileSync}=await import('node:fs');writeFileSync(tracePath,JSON.stringify(modes));
}
log({result:'PASS',scope:'actual edited 1294 section queue + inherited generic executor, byte reconstruction and per-callback cap',payloadCases:10,negativeControls:['reject extra owner','drop while partial','native owner changed','clear while pending']});
