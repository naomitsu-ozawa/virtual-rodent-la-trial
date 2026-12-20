import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [vendor,viewer]=process.argv.slice(2);assert(vendor&&viewer);
const three=await import(pathToFileURL(resolve(dirname(vendor),'three.core.js')));
assert.equal(three.REVISION,'186');
const third=readFileSync(vendor,'utf8'),next=readFileSync(viewer,'utf8');
const range=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert(i>=0&&j>i,a);return s.slice(i,j);};
const vendorMethods=[
 ['function WebGLProperties()', 'function painterSortStable'],
 ['\tfunction onTextureDispose(', '\tfunction onRenderTargetDispose('],
 ['\tfunction deallocateTexture(', '\tfunction deallocateRenderTarget('],
 ['\tfunction getTextureCacheKey(', '\tfunction setTexture2D('],
 ['\tfunction initTexture(', '\tfunction getRow(']
].map(([a,b])=>range(third,a,b)).join('\n');
const viewerMethods=range(next,'  const checkedResumeStorage=','  const sectionUploadQueue=');
const sourceUpload=range(third,'function uploadTexture(', 'function uploadCubeTexture(');
assert(sourceUpload.includes('texture.onUpdate( texture );'),'real r186 upload delivery exists');
const build=Function('THREE','assert',`
let serial=0,nativeMode='ok';
const live=new Set(),retired=[],events=[],partLogEv=(kind,msg)=>events.push(msg),_sources=new WeakMap(),_videoTextures=new WeakMap(),info={memory:{textures:0}};
const _gl={createTexture(){if(nativeMode==='null')return null;if(nativeMode==='throw')throw Error('native create failed');const n={id:++serial};live.add(n);return n},deleteTexture(n){retired.push(n?.id??null);live.delete(n)}};
`+vendorMethods+`
const properties=WebGLProperties(),renderer={properties},scS={tex:null,upTex:null,upKey:''};
`+viewerMethods+`
function run(which){
 function upload(tex){const force=initTexture(properties.get(tex),tex);if(force)tex.onUpdate?.(tex);return properties.get(tex).__webglTexture}
 function newTex(){const tex=new THREE.Data3DTexture(null,8,8,8);tex.minFilter=tex.magFilter=THREE.LinearFilter;return tex;}

 const foreign=newTex(),firstForeign=upload(foreign);
 const tex=newTex();
 if(which==='null'||which==='throw')nativeMode=which;
 let initial,initError=false;
 try{initial=upload(tex)}catch(e){assert.equal(e.message,'native create failed');initError=true}
 nativeMode='ok';
 const p=segCutStorageReceipt(tex);
 if(which==='null'||which==='throw'){
  const accepted=segCutStorageCurrent(tex,p);
  disposeSegCutStorage(tex,p);
  return {which,initError,accepted,id:initial?.id??null,allocated:info.memory.textures,live:[...live].map(x=>x.id),retired,events};
 }
 const receipt=observeSegCutStorage(tex,p);
 checkedResumeStorage.set(tex,{...receipt,key:'owner',canResume:true});
 function change(f){tex.minFilter=tex.magFilter=f;tex.needsUpdate=true;return upload(tex)}
 if(which.includes('cycle')){change(THREE.NearestFilter);change(THREE.LinearFilter)}
 else if(which.includes('rotate'))change(THREE.NearestFilter);
 const mapped=properties.get(tex).__webglTexture;
 if(which.includes('alias'))properties.get(tex).__webglTexture=firstForeign;
 if(which==='missing')delete properties.get(tex).__webglTexture;
 if(which.includes('keymissing'))delete properties.get(tex).__cacheKey;
 if(which==='registry')renderer.properties=WebGLProperties();
 if(which==='evicted')properties.remove(tex);
 const rejected=segCutStorageChanged(tex,'owner');
 disposeSegCutUploadTex(tex,'owner');
 const first={live:[...live].map(x=>x.id),allocated:info.memory.textures,retired:retired.slice(),props:properties.has(tex),observer:!!tex.onUpdate};
 if(which!=='registry'&&which!=='evicted')tex.dispose();
 return {which,initial:initial.id,mapped:mapped.id,foreign:firstForeign.id,rejected,first,afterDuplicate:[...live].map(x=>x.id),allocated:info.memory.textures,retired:retired.slice(),events};
}
return run;
`);
for(const which of ['unchanged','rotate','cycle','alias','missing','rotate+alias','cycle+alias','rotate+keymissing','cycle+alias+keymissing','registry','evicted','null','throw']){
 const x=build(three,assert)(which);
 if(which==='null'||which==='throw'){
  assert.equal(x.initError,which==='throw');assert.equal(x.accepted,false);
  assert.deepEqual(x.live,[1]);assert.equal(x.allocated,1);
  assert.deepEqual(x.retired,which==='null'?[null]:[]);
  assert.deepEqual(x.events,which==='null'?[]:['release quarantined: unproven Three cache entry']);
 }else{
  assert.equal(!!x.rejected,which!=='unchanged');
  assert.equal(x.first.observer,false);
  if(which==='registry'||which==='evicted'){
   assert.deepEqual(x.first.live,[1,2],'cannot delete either unknown allocation after provenance loss');
   assert.equal(x.first.allocated,2);assert.deepEqual(x.retired,[]);
   assert.deepEqual(x.events,['release quarantined: owner changed']);
  }else{
   assert.deepEqual(x.first.live,[1]);assert.equal(x.first.allocated,1);assert.equal(x.first.props,false);
   const expected=which.includes('cycle')?[2,3,4]:which.includes('rotate')?[2,3]:[2];
   assert.deepEqual(x.first.retired,expected);
   assert.deepEqual(x.afterDuplicate,[1]);assert.equal(x.allocated,1);assert.deepEqual(x.retired,expected);
   assert.deepEqual(x.events,[]);
  }
 }
 console.log(JSON.stringify(x));
}
