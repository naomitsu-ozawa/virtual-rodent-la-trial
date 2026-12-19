import assert from 'node:assert/strict';
import fs from 'node:fs';
const s=fs.readFileSync(process.argv[2],'utf8'), lib=fs.readFileSync(process.argv[3],'utf8');
const queue=lib.slice(lib.indexOf('export function createUploadQueue('),lib.indexOf('// The page is quiet')).replace('export ','');
const actual=s.slice(s.indexOf('  const sectionUploadQueue='),s.indexOf('  const scS='));
const gate=s.slice(s.indexOf('  const tickSegCutUpload='),s.indexOf('  const stageSegCutUpload='));
const env=new Function('env',`
 const scS=env.scS,segCutRetryIdle=()=>env.quiet;
 const slabBox={min:{set(){ }},max:{set(...a){env.end=a[2]}}};
 const slabAt={set(...a){env.start=a[2]}};
 const renderer={copyTextureToTexture(){env.copies.push([env.start,env.end]);if(env.error)throw Error("copy failed");}};
 ${queue}${actual}${gate}
 return {sectionUploadQueue,tickSegCutUpload};
`);
const src={},envState={quiet:false,copies:[],scS:{src,upSource:src,upDemand:'test'}};
const {sectionUploadQueue:q,tickSegCutUpload:tick}=env(envState);
for (const d of [256,512]){
 envState.copies=[];
 q.add({key:'test',dims:[d,d,3],depth:3,bytesPerSlice:d*d});
 let done=false;const p=q.whenDone('test').then(x=>done=x);
 tick('test',{});assert.equal(envState.copies.length,0);
 envState.quiet=true;tick('new',{});assert.equal(envState.copies.length,0);
 envState.scS.src={};tick('test',{});assert.equal(envState.copies.length,0);
 envState.scS.src=src;
 tick('test',{}); assert.deepEqual(envState.copies,[[0,1]]);
 envState.quiet=false;tick('test',{});assert.equal(envState.copies.length,1);
 envState.quiet=true;tick('test',{});assert.equal(done,false);tick('test',{});
 await p;assert.equal(done,true);assert.deepEqual(envState.copies,[[0,1],[1,2],[2,3]]);
 envState.quiet=false;
}
q.add({key:'cancel',dims:[1,1,1],depth:1,bytesPerSlice:1});
const cancelled=q.whenDone('cancel');q.clear();assert.equal(await cancelled,false);
q.add({key:'error',dims:[1,1,1],depth:1,bytesPerSlice:1});
const err=q.whenDone('error');
envState.quiet=true;envState.error=true;tick('test',{});await assert.rejects(err,/copy failed/);
assert.match(s,/slicedTexture\(k,bytes,d,1,THREE.RedFormat,THREE.UnsignedByteType,THREE.LinearFilter,made,reuse,sectionUploadQueue\)/);
assert.ok(s.indexOf('tickSegCutUpload(key,t);')<s.indexOf('stageSegCutUpload(pendingField.r'));
console.log('PASS: 256/512 R8 slabs limited to one, pauses for input, rejects stale demand/source, full-only completion, cancellation and copy failure');
