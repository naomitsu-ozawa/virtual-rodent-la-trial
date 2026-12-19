import assert from 'node:assert/strict';
import { it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from '../../docs/vendor/three@0.186.0/build/three.module.js';
import { createUploadQueue } from '../../docs/vr-data-switch.js';

const app=readFileSync(new URL('../../docs/vr-view.js',import.meta.url),'utf8');
const span=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert(x>=0&&y>x,a);return s.slice(x,y)};
const fixture = () => new Function('THREE','createUploadQueue',[
 'const allocated=[],released=[],writes=[],logs=[];let fail=false,failAdd=false; const memory=new Map(),d=[4,3,3],t={dims:d};',
 "const renderer={initTexture(tex){allocated.push(tex);memory.set(tex,new Uint8Array(tex.image.data.length));tex.addEventListener('dispose',()=>{released.push(tex);memory.delete(tex)})}};",
 "const uploadQueue=createUploadQueue({bytesPerTick:12,now:()=>0,copy(j,z0,z1){if(fail){fail=false;throw Error('copy failed')}const slab=j.bytesPerSlice;memory.get(j.tex).set(j.src.image.data.slice(z0*slab,z1*slab),z0*slab);writes.push([j.key,z0,z1]);}}); const realAdd=uploadQueue.add;uploadQueue.add=job=>{if(failAdd){failAdd=false;throw Error(\'queue rejected new upload\')}return realAdd(job);};",
 "const scS={tex:null,upTex:null,upKey:'',upSource:null,seq:0,src:{dims:d},want:'A',mgr:null};const unifs=null,swapMade=[];const skipDummy=()=>null;const partLogEv=(...row)=>logs.push(row);const console={warn:(...row)=>logs.push(row)};",
 span(app,'  const slicedTexture=','  // a small texture'),
 span(app,'  const disposeSegCutSkip=','  // With neither'),
 span(app,'  const stageSegCutUpload=','  segCutTick=()=>{'),
 "const put=(letter,value)=>{scS.want=letter;const bytes=new Uint8Array(36).map((_,i)=>value+i);stageSegCutUpload({bytes},t,true);return bytes};",
 "return {allocated,released,writes,logs,put,tick:()=>uploadQueue.tick(),scS,memory,segCutDispose, fail:()=>{fail=true},rejectNext:()=>{failAdd=true}};"
].join('\n').replace('  segCutDispose=', '  const segCutDispose='))(THREE,createUploadQueue);
const tick3=f=>{f.tick();f.tick();f.tick()};
it('reuses only an unpublished in-flight allocation and atomically publishes the fully rewritten fresh generation', async()=>{
 const f=fixture(),a=f.put('a',10),first=f.scS.upTex;
 f.tick();assert.equal(f.scS.tex,null);
 const b=f.put('b',40);
 assert.equal(f.scS.upTex,first);
 assert.equal(f.allocated.length,1);
 assert.equal(f.released.length,0);
 await Promise.resolve();assert.equal(f.scS.tex,null);
 f.tick();f.tick();assert.equal(f.scS.tex,null);
 f.tick();await Promise.resolve();
 assert.equal(f.scS.tex,first);assert.equal(f.scS.texKey,'b');
 assert.deepEqual(f.memory.get(first),b);assert.notDeepEqual(f.memory.get(first),a);
 assert.deepEqual(f.writes.map(([k,z])=>[k,z]),[['segCut1',0],['segCut2',0],['segCut2',1],['segCut2',2]]);
 f.put('c',80);assert.equal(f.allocated.length,2);assert.equal(f.scS.tex,first);assert.equal(f.released.length,0);
 tick3(f);await Promise.resolve();assert.equal(f.scS.texKey,'c');assert.deepEqual(f.released,[first]);
});
it('does not reuse a completed, failed, different-source or torn-down target; no old completion can publish',async()=>{
 const f=fixture();f.put('a',5);tick3(f);const complete=f.scS.upTex;
 f.put('b',25);
 assert.notEqual(f.scS.upTex,complete);await Promise.resolve();assert.equal(f.scS.tex,null);
 assert.deepEqual(f.released,[complete]);
 const bad=f.scS.upTex;f.fail();f.tick();await Promise.resolve();f.put('c',50);
 assert.notEqual(f.scS.upTex,bad);assert(f.released.includes(bad));
 const foreign=f.scS.upTex;f.scS.src={dims:f.scS.src.dims};f.put('d',100);
 assert.notEqual(f.scS.upTex,foreign);assert(f.released.includes(foreign));await Promise.resolve();
 const disposed=f.scS.upTex;f.segCutDispose();tick3(f);await Promise.resolve();
 assert.equal(f.scS.tex,null);assert(f.released.includes(disposed));
 assert.equal(f.scS.upKey,'');assert.equal(f.scS.upSource,null);
 assert.deepEqual(f.released,f.allocated);
});
it('disposes an unpublished recycled allocation if staging its new queue job throws',async()=>{
 const f=fixture();f.put('a',5);f.tick();const old=f.scS.upTex;
 f.rejectNext();assert.throws(()=>f.put('b',35),/queue rejected new upload/);
 assert.equal(f.scS.upTex,null);assert.equal(f.scS.upKey,'');
 assert.deepEqual(f.released,[old]);
 tick3(f);await Promise.resolve();assert.equal(f.scS.tex,null);
});
