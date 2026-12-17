import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import * as THREE from '../../docs/vendor/three@0.186.0/build/three.module.js';

const view = readFileSync(new URL('../../docs/vr-view.js',import.meta.url),'utf8');
const vendor = readFileSync(new URL('../../docs/vendor/three@0.186.0/build/three.module.js',import.meta.url),'utf8');
const span=(source,a,b)=>{
 const i=source.indexOf(a),j=source.indexOf(b,i+a.length);
 assert(i>=0&&j>i,a);return source.slice(i,j);
};
const compileAsync=span(vendor,'this.compileAsync = function','// Animation Loop');
const isReady=span(vendor,'let programReady = ( parameters.rendererExtensionParallelShaderCompile','// free resource');
const completion=Number(vendor.match(/const COMPLETION_STATUS_KHR = (0x[0-9A-F]+);/)[1]);
const createReady=new Function('parameters','gl','program','COMPLETION_STATUS_KHR',isReady);
const restoreAt=view.includes('function restoreCompileTarget(')?'function restoreCompileTarget(':'async function compileVariantPrograms(';
const helpers=span(view,restoreAt,'let gpuPrepared=null;');
const build=new Function('THREE','setTimeout','performance',helpers+'return compileLinkedSectionPair;');

function fixture({reject=null,skip=null,replaced=null,parallel=true,deadline=false}={}){
 const direct=new THREE.ShaderMaterial(),ray=new THREE.ShaderMaterial();
 const cache=new WeakMap(),attrs={get(m){if(!cache.has(m))cache.set(m,{});return cache.get(m);}};
 const jobs=[],polls=[],pins={};let time=0,finished=true,live=true,switched=false;
 const dispatch=fn=>jobs.push(fn);
 const gl={LINK_STATUS:'link', getProgramParameter(p,query){
  polls.push([p.key,query]);
  if(query===completion)return p.ready;
  assert(query===this.LINK_STATUS&&p.ready,'must not synchronously query an unfinished link');
  return p.linked;
 }};
 const makeProgram=(key,ready=finished,linked=key!==reject)=>{
  const p={program:{key,ready,linked},cacheKey:key};
  createReady.call(p,{rendererExtensionParallelShaderCompile:parallel},gl,p.program,completion);
  return p;
 };
 const renderer={properties:attrs,outputColorSpace:THREE.SRGBColorSpace, getContext:()=>gl,
  xr:{getFrame:()=>null,getSession:()=>null,getReferenceSpace:()=>null},
  target:null,getRenderTarget(){return this.target},setRenderTarget(t){this.target=t},
  getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0};
 renderer.compile=(sc)=>{
  const materials=new Set();
  for(const {material:m} of sc.children){
   materials.add(m);
   const key=renderer.target?'atlas':m===direct?'direct':'rayCanvas';
   if(key===skip)continue;
   const p=pins[key]??(pins[key]=makeProgram(key));
   const props=attrs.get(m);
   props.programs??=new Map();
   props.programs.set(key,p);props.currentProgram=p;
   props.programs.set('unrelated-stale',makeProgram('unrelated-stale',true,false));
  }
  return materials;
 };
 new Function('properties','extensions','setTimeout',compileAsync).call(renderer,attrs,{get:()=>parallel?{}:null},dispatch);
 async function invoke(){
  finished=replaced===null;const compile=build(THREE,dispatch,{now:()=>time});
  const outcome=compile(renderer,direct,ray,()=>live).then(value=>({value}),error=>({error}));
  for(let i=0;i<500;i++){
   await Promise.resolve();
   if(pins.direct&&replaced&&!switched){
    switched=true;
    for(const m of [ray,direct]){
     const props=cache.get(m);if(props)props.currentProgram=makeProgram('switched-ready',true,true);
    }
    if(replaced==='ended')live=false;
    if(replaced==='cache')renderer.properties={get:()=>undefined};
    if(replaced==='disposed')cache.delete(direct);
    finished=true;
   }
   const job=jobs.shift();
   if(job){
    time+=10;
    if(pins.direct&&time>=35&&!deadline)pins.direct.program.ready=true;
    if(pins.rayCanvas&&time>=35&&!deadline)pins.rayCanvas.program.ready=true;
    job();
   }
  }
  assert.equal(jobs.length,0,'remaining async readiness checks');
  return outcome;
 }
 return {renderer,direct,ray,polls,pins,invoke};
}
const linked=f=>f.polls.filter(([,query])=>query==='link').map(([key])=>key);
describe('selective-section program publication using r186 completion',()=>{
 it('reproduces r186 completion resolving despite a failed link before the VRL guard',async()=>{
  const f=fixture({reject:'direct'}),sc=new THREE.Scene(),cam=new THREE.PerspectiveCamera();
  sc.add(new THREE.Mesh(new THREE.BoxGeometry(),f.direct));
  assert.equal(await f.renderer.compileAsync(sc,cam),sc);
  assert.equal(f.pins.direct.program.linked,false);assert.deepEqual(linked(f),[]);
 });
 it('accepts known direct and atlas only, not failed stale or ray-on-canvas entries',async()=>{
  for(const parallel of [true,false]){
   const f=fixture({reject:'rayCanvas',parallel}),r=await f.invoke();
   assert.equal(r.value.cache,f.renderer.properties);
   assert.deepEqual(linked(f),['direct','atlas']);
  }
 });
 it('rejects a finished failure on either exact live route',async()=>{
  for(const reject of ['direct','atlas']){
   const f=fixture({reject}),r=await f.invoke();
   assert.equal(r.error.code,'VRL_SECTION_LINK_FAILED');assert(linked(f).includes(reject));
  }
 });
 it('an absent, disposed or stale-cache program cannot publish or cause a blocking link query',async()=>{
  for(const opts of [{skip:'direct'},{skip:'atlas'},{replaced:'disposed'},{replaced:'cache'},{replaced:'ended'}]){
   const f=fixture(opts),r=await f.invoke();assert.equal(r.value,null,JSON.stringify(opts));assert.deepEqual(linked(f),[]);
  }
 });
 it('a mutable currentProgram change cannot certify an unfinished captured program',async()=>{
  const f=fixture({replaced:'screenshot'}),r=await f.invoke();
  assert.ok(r.value);assert.deepEqual(linked(f),['direct','atlas']);
  assert.equal(f.pins.direct.program.ready,true);
  const t=fixture({replaced:'screenshot',deadline:true}),miss=await t.invoke();
  assert.equal(miss.value,null);assert.deepEqual(linked(t),[]);
 });
 it('matches default and XR direct color spaces, rejects a non-XR framebuffer before compilation',async()=>{
  const f=fixture();f.renderer.target=new THREE.WebGLRenderTarget(4,4);f.renderer.target.isXRRenderTarget=true;
  f.renderer.target.texture.colorSpace=f.renderer.outputColorSpace;
  // Simulated class regards XR as the regular output space, not the temporary atlas.
  const compile=f.renderer.compile;
  f.renderer.compile=sc=>{
   const old=f.renderer.target;
   if(old?.isXRRenderTarget)f.renderer.target=null;
   try{return compile(sc)}finally{f.renderer.target=old}
  };
  assert.ok((await f.invoke()).value);
  const r=fixture();r.renderer.target=new THREE.WebGLRenderTarget(4,4);
  assert.equal((await r.invoke()).value,null);assert.deepEqual(linked(r),[]);
 });
});
