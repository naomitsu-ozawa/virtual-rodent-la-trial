import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
const [mode,site]=process.argv.slice(2);
assert(mode==='--check'||mode==='--emit'&&site&&process.env.PR_NUMBER==='60');
const hash=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const pin=(s,h)=>{assert.equal(hash(s),h);return s};
const read=(p,h)=>pin(readFileSync(p,'utf8'),h);
const replace=(s,a,b,n=1)=>{const parts=s.split(a);assert.equal(parts.length,n+1,'invalid anchor '+a.slice(0,70));return parts.join(b)};
const apply=(s,edits)=>edits.reduce((x,[y,z,n])=>replace(x,y,z,n),s);
const json=p=>JSON.parse(readFileSync(p,'utf8'));
const base='f6cad0c327f32c5abc979015a8b2ba0e40fed917';
function original(){
 const c=json('tools/pr60-canonical1218/spec.json'),hz=json('tools/pr60-hz1219/edits.json'),g=json('tools/pr60-grab1220/edits.json'),fr=json('tools/pr60-frame1221/edits.json'),n=json('tools/pr60-noise1222/edits.json');
 const prior=pin([c.viewer,hz,g.hover,g.grab,fr,n.viewer.replacements].reduce(apply,read('docs/vr-view.js','d9ccdcc4acdb55633510315d66023df0306fdfd1')),'552769c5b1b768bd89711c550564112d5e933376');
 // Reuse the JSON recipe from the immutable 1223 emitter without changing that alias.
 const prep=read('tools/pr60-bounds1223/prepare.mjs','f17efaad6339fcd163826a5715b173cb7bca2e3b');
 const edits=prep.split('\nconst edits='); assert.equal(edits.length,2);
 const recipe=edits[1].split(';\nconst viewer='); assert.equal(recipe.length,2);
 const from1223=pin(apply(prior,JSON.parse(recipe[0])),'5e13c6704cad50d35572bdec85385f9118d23cd6');
 const prep24=read('tools/pr60-detach1224/prepare.mjs','710541c302371fe69cd773666d51aa3773a10217');
 const edits24=prep24.split('\nconst edits='); assert.equal(edits24.length,2);
 const recipe24=edits24[1].split(';\nconst viewer='); assert.equal(recipe24.length,2);
 const from1224=pin(apply(from1223,JSON.parse(recipe24[0])),'e1849f127b08d7ec65b84df0d6e8e7f9778778c4');
 const prep25=read('tools/pr60-settle1225/prepare.mjs','127dd34808fdc5f275457f8d88b57cf55dd62142');
 const edits25=prep25.split('\nconst edits='); assert.equal(edits25.length,2);
 const recipe25=edits25[1].split(';\nconst viewer='); assert.equal(recipe25.length,2);
 const from1225=pin(apply(from1224,JSON.parse(recipe25[0])),'de8b3c9faee3a7385ff093c086de484f24da1fff');
 const prep27=read('tools/pr60-childread1227/prepare.mjs','682f718af6abb3013e875aa0618d0a18937a3a6b');
 const edits27=prep27.split('\nconst edits='); assert.equal(edits27.length,2);
 const recipe27=edits27[1].split(';\nconst viewer='); assert.equal(recipe27.length,2);
 const from1227=pin(applyLineEdits(from1225,JSON.parse(recipe27[0])),'4a183d01ecc146d0af8a0556b690faece1f03377');
 const prep28=read('tools/pr60-draw1228/prepare.mjs','9048a1eab3614bad2787bbc7ea236006edf8c84a');
 const edits28=prep28.split('\nconst edits='); assert.equal(edits28.length,2);
 const recipe28=edits28[1].split(';\nconst viewer='); assert.equal(recipe28.length,2);
 const from1228=pin(applyLineEdits(from1227,JSON.parse(recipe28[0])),'36b12ae0e6b22d2f6c8432ce4b6cf41302953d0f');
 const prep29=read('tools/pr60-cut1229/prepare.mjs','c93751e0641a9718633f15a5f7aa94dda27167bd');
 const edits29=prep29.split('\nconst edits=');assert.equal(edits29.length,2);
 const recipe29=edits29[1].split(';\nconst viewer=');assert.equal(recipe29.length,2);
 const from1229=pin(applyLineEdits(from1228,JSON.parse(recipe29[0])),'6698496ca99292ec4fcc33bc919697ae675c0c96');
 const prep30=read('tools/pr60-opt1230/prepare.mjs','e4e8a27a1bc54450df883967cdf16b96b95de7b5');
 const parts=prep30.split('\nconst edits=');assert.equal(parts.length,2);
 const priorEdits=parts[1].split(';\nconst viewer=');assert.equal(priorEdits.length,2);
 const from1230=pin(applyLineEdits(from1229,JSON.parse(priorEdits[0])),'b46f91fd74988c970f257f9ac3af4a1d55dc882b');
 const prep31=read('tools/pr60-review1231/prepare.mjs','84192914b3f10457bb2d650a30a0048a039b3274');
 const prev31=prep31.split('\nconst edits=');assert.equal(prev31.length,2);
 const recipe31=prev31[1].split(';\nconst viewer=');assert.equal(recipe31.length,2);
 const from1231=pin(applyLineEdits(from1230,JSON.parse(recipe31[0])),'8531ab753c68fc553c8fa5c7c5c51dfb9d74fc6f');
 const prep32=read('tools/pr60-mixed1232/prepare.mjs','38f086ec0430d7dc06f87de12b40bb7401469e10');
 const prev32=prep32.split('\nconst edits=');assert.equal(prev32.length,2);
 const recipe32=prev32[1].split(';\nconst viewer=');assert.equal(recipe32.length,2);
 return pin(applyLineEdits(from1231,JSON.parse(recipe32[0])),base);
}
const applyLineEdits=(s,edits)=>{
 const lines=s.split(/(?<=\n)/);
 for(let i=edits.length-1;i>=0;i--){const [from,to,repl]=edits[i];lines.splice(from,to-from,...repl)}
 return lines.join('')
};

const approved1233=read('tools/pr60-render1233/prepare.mjs','ec9c4a43dbb8b7412555bd64b3fa0c3dc23f5f4b');
function existingViewer(){
 const p=approved1233.split('\nconst edits='); assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer='); assert.equal(recipe.length,2);
 return pin(applyLineEdits(original(),JSON.parse(recipe[0])),'42eb7fd13bb591377b33d4fb9f6ef7f6ea899a88');
}
const deployed124='b663af5412e35b265cd47cfd52992a60e924c5b8';
function existing124(){
 const prev=read('tools/pr60-render1234/prepare.mjs','b8575c165fe81eaa846e2b3eacd56b3c74a0c0be');
 const p=prev.split('\nconst edits=');assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer=');assert.equal(recipe.length,2);
 return pin(applyLineEdits(existingViewer(),JSON.parse(recipe[0])),deployed124);
} 
const deployed125='60242fab620abffda8145304b26cfa2050aefb5b';
function existing125(){
 const prev=read('tools/pr60-render1235/prepare.mjs','109aaaa1a17ec11247d266bd20aa1b398067f9dd');
 const p=prev.split('\nconst edits=');assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer=');assert.equal(recipe.length,2);
 return pin(applyLineEdits(existing124(),JSON.parse(recipe[0])),deployed125);
} 
const deployed126='28d7bb206354bd3f76db0f15147d2e5330a49e50';
function existing126(){
 const prev=read('tools/pr60-render1236/prepare.mjs','f88660e49e0d6750dd9c01104733678d084a4576');
 const p=prev.split('\nconst edits=');assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer=');assert.equal(recipe.length,2);
 return pin(applyLineEdits(existing125(),JSON.parse(recipe[0])),deployed126);
} 
const deployed127='e3c9b0122f9fbbb8346bcf48e3a66616aa541b96';
function existing127(){
 const prev=read('tools/pr60-render1237/prepare.mjs','707b4a7690fceac3c6066b90ce0a1ad3679cbe38');
 const p=prev.split('\nconst edits=');assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer=');assert.equal(recipe.length,2);
 return pin(applyLineEdits(existing126(),JSON.parse(recipe[0])),deployed127);
} 
const deployed128='eb41260f68af0d518803291aef4655964b03070e';
function existing128(){
 const prev=read('tools/pr60-render1238/prepare.mjs','dc37a23df201521fb60755337f8760da1fe4f3b4');
 const p=prev.split('\nconst edits=');assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer=');assert.equal(recipe.length,2);
 return pin(applyLineEdits(existing127(),JSON.parse(recipe[0])),deployed128);
} 
const deployed129='cd0d43d7635263452d490f76643a997d4239e8a7';
function existing129(){
 const prev=read('tools/pr60-render1239/prepare.mjs','85fbdc5317a364f5d6f4bb0a1862e89295563af1');
 const p=prev.split('\nconst edits=');assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer=');assert.equal(recipe.length,2);
 return pin(applyLineEdits(existing128(),JSON.parse(recipe[0])),deployed129);
}
const deployed140='c8778bcb25e2467780136c5d91e98b6c117d16bb';
function existing140(){
 if(mode==='--emit')return read(join(site,'vr-view-compare-1240.js'),deployed140);
 const prev=read('tools/pr60-render1240/prepare.mjs','f8d9d3ebeda21fafd008b0f8ddd33803f957e5f7');
 const p=prev.split('\nconst edits=');assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer=');assert.equal(recipe.length,2);
 return pin(applyLineEdits(existing129(),JSON.parse(recipe[0])),deployed140);
}
const edits=[
 [
  24,
  25,
  [
   "import { findSamplePartners, loadSamplePartnerFiles, loadSamplePartnerProject, loadSamplePairs } from './data-load-compare-1241.js?v=compare-1241';\n"
  ]
 ],
 [
  2252,
  2253,
  [
   "async function buildVolumeData(inp,maxDim,onProgress,{noBricks=false,sliceMs=0,allowPageBody=false,reusePageBricks=false,isCancelled=null}={}){\n",
   " const alive=()=>{if(isCancelled?.())throw new Error('VR preparation cancelled')};\n",
   " alive();\n"
  ]
 ],
 [
  2263,
  2264,
  [
   " alive();let pageData=null,pageBricks=null;\n"
  ]
 ],
 [
  2274,
  2275,
  [
   " alive();const data=copied?.data||pageData||new Uint8Array(tw*th*td*2),sliceSize=tw*th*2;\n"
  ]
 ],
 [
  2281,
  2282,
  [
   "  alive();const packed=await sliceBytes(plan.reduced?zMap[z]:z);alive();const out=data.subarray(z*sliceSize,(z+1)*sliceSize);\n"
  ]
 ],
 [
  2285,
  2286,
  [
   " alive();const calibration=calib0;\n"
  ]
 ],
 [
  2862,
  2862,
  [
   " if(!vrBodyReady(P?.vd))throw new Error('VR: full volume is not ready');\n"
  ]
 ],
 [
  2988,
  2989,
  [
   "function abortVrPrepare(){stopCtCacheRecovery();prepareGen++;preparing=null;if(prepared&&!vrBodyReady(prepared.vd))prepared=null;try{activePrep?.dispose()}catch{}activePrep=null}\n"
  ]
 ],
 [
  2993,
  2994,
  [
   "const vrBodyReady=(vd,data=vd?.data)=>{const d=vd?.dims;return data instanceof Uint8Array&&data.byteLength>0&&data.byteLength===2*d?.[0]*d?.[1]*d?.[2]};\n",
   "const vrDeferredBody=P=>!P?.vd?.data&&!!P?.half&&typeof P.vd?.loadBody==='function';\n",
   "export function vrReady(){return !!prepared&&prepared.key===vrDataKey()&&vrBodyReady(prepared.vd)}\n"
  ]
 ],
 [
  3240,
  3240,
  [
   " const deferredOwner=deferBody?running:null;\n"
  ]
 ],
 [
  3241,
  3241,
  [
   " if(deferredOwner&&deferredOwner!==running)throw new Error('VR preparation cancelled');\n",
   " deferBody=!!deferredOwner;\n"
  ]
 ],
 [
  3244,
  3246,
  [
   " // A progressive in-session switch can use the 256 copy while its 512 body\n",
   " // is absent. A normal launch / GPU preparation must not reuse that result.\n",
   " if(prepared?.key===key&&(vrBodyReady(prepared.vd)||deferBody&&vrDeferredBody(prepared))){startCtCacheRecovery(prepared,prepareGen);return prepared}\n",
   " const pending=preparing;\n",
   " if(pending?.key===key){\n",
   "  if(deferBody)return pending.promise;\n",
   "  const P=await pending.promise;\n",
   "  if(pending.gen!==prepareGen||key!==vrDataKey())throw new Error('VR preparation cancelled');\n",
   "  if(vrBodyReady(P.vd))return P;\n",
   "  return prepareVrData(onProgress,{sliceMs,prefetch,fresh:freshOpen});\n",
   " }\n"
  ]
 ],
 [
  3247,
  3249,
  []
 ],
 [
  3250,
  3251,
  [
   " const promise=prepareVrDataFrom(pageInputs,{key,fresh,aliasId:globalThis.__vrlOpenSample||null,track:true,onProgress,sliceMs,prefetch,deferBody}).then(P=>{\n",
   "  if(!deferBody&&gen!==prepareGen)throw new Error('VR preparation cancelled');\n",
   "  if(!vrBodyReady(P.vd)&&!(deferBody&&vrDeferredBody(P)))throw new Error('VR: full volume is not ready');\n",
   "  return P;\n",
   " });\n",
   " preparing={key,promise,gen};\n",
   " try{\n",
   "  const P=await promise;\n",
   "  if(!deferBody&&(gen!==prepareGen||key!==vrDataKey()))throw new Error('VR preparation cancelled');\n",
   "  if(gen===prepareGen){prepared=P;startCtCacheRecovery(P,gen)}\n",
   "  return P;\n",
   " }finally{if(preparing?.promise===promise)preparing=null}\n"
  ]
 ],
 [
  3277,
  3278,
  [
   "      else if(!isCancelled()){const bd=await buildVolumeData(inp,maxDim,quiet?null:(a,n,src)=>onProgress({phase:src==='gpu'?'copy':'read',done:a,total:n}),{noBricks:true,sliceMs,allowPageBody,isCancelled});times[bd.source==='gpu'?'copy':'read']=performance.now()-tb;b=bd.data;log.push(bd.source==='gpu'?'gpu':'files')}\n"
  ]
 ],
 [
  3286,
  3287,
  []
 ],
 [
  3288,
  3288,
  [
   "    if(!body&&loadBody){ // The session shows the 256 level before waiting for the 512 body.\n",
   "     let pend=null;\n",
   "     vd.loadBody=({isCancelled=()=>false}={})=>{\n",
   "      const stopped=()=>isCancelled()||(track&&cgen!==prepareGen);\n",
   "      if(stopped())return Promise.resolve(null);\n",
   "      if(vrBodyReady(vd))return Promise.resolve(vd.data);\n",
   "      return pend||(pend=loadBody({isCancelled:stopped,quiet:true}).then(b=>{\n",
   "       if(stopped())return null;\n",
   "       if(!vrBodyReady(vd,b))throw new Error('VR: full volume is not ready');\n",
   "       vd.data=b;delete vd.loadBody;return b;\n",
   "      },e=>{if(stopped())return null;throw e}).finally(()=>{pend=null}));\n",
   "     };\n",
   "    }\n"
  ]
 ],
 [
  3576,
  3576,
  [
   " // Own only acquired resources until the normal session end handler is complete.\n",
   " const startupStops=[],startupAdd=fn=>{startupStops.push(fn);return fn},startupSafe=fn=>{try{fn()}catch{}};\n",
   " let startupRenderer=null,startupSession=null,startupGpu=null,startupHanded=false,startupEmitted=false,resumeStartupCache=false;\n",
   " try{\n"
  ]
 ],
 [
  3581,
  3581,
  [
   " startupRenderer=renderer;startupGpu=gpu;\n"
  ]
 ],
 [
  3596,
  3597,
  [
   " let ltN=0,ltMs=0,ltObs=null;try{if(globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')){ltObs=new PerformanceObserver(l=>{for(const e of l.getEntries()){ltN++;ltMs+=e.duration;if(e.duration>=100)partLogEv('long','ms='+Math.round(e.duration)+ltWhere(e.startTime,e.startTime+e.duration))}});const obs=ltObs;startupAdd(()=>obs.disconnect());ltObs.observe({type:'longtask'})}}catch{ltObs=null}\n"
  ]
 ],
 [
  3608,
  3610,
  [
   " ctCacheImmersiveRequests++;\n"
  ]
 ],
 [
  3611,
  3612,
  [
   "  try{stopCtCacheRecovery();step('session');session=startupSession=await navigator.xr.requestSession(ar?'immersive-ar':'immersive-vr',{optionalFeatures:['local-floor','hand-tracking']})}\n"
  ]
 ],
 [
  3614,
  3618,
  [
   "  if(gpu){gpuPrepared=gpu;startupRenderer=null;startupGpu=null}\n",
   "  resumeStartupCache=true;throw e\n"
  ]
 ],
 [
  3621,
  3622,
  [
   " running={session};setShadeAutoPageHeld(true);vrHold(true);step('in-session');startupEmitted=true;if(ar)emit('ar-start');else emit('vr-start');\n"
  ]
 ],
 [
  3655,
  3657,
  [
   " const menu=makeMenu(MENU_W,MENU_H,MENU_WIDTH);startupAdd(()=>menu.dispose());menu.mesh.visible=evMenu;scene.add(menu.mesh);\n",
   " vrCacheNotify=()=>{if(running)menu.refresh()};const startupNotify=vrCacheNotify;startupAdd(()=>{if(vrCacheNotify===startupNotify)vrCacheNotify=null});void refreshVrCapacity(); // the 詳細 tab shows the state of the VR data cache (a store's progress, the storage numbers)\n"
  ]
 ],
 [
  3668,
  3669,
  [
   " const segCut={active:false,limit:0,shared:false,status:''};let segCutTick=()=>{},segCutSet=()=>null,segCutDispose=()=>{},segCutDropUnused=()=>{};\n"
  ]
 ],
 [
  3809,
  3809,
  [
   " let swapPageAbort=null;\n"
  ]
 ],
 [
  3868,
  3869,
  [
   " let handsDisposed=false;\n",
   " const disposeHandIn=()=>{if(handsDisposed)return;handsDisposed=true;handIn.dispose()};\n",
   " startupAdd(()=>{startupSafe(()=>session.removeEventListener('end',disposeHandIn));disposeHandIn()});\n",
   " session.addEventListener('end',disposeHandIn,{once:true});\n"
  ]
 ],
 [
  3899,
  3900,
  [
   " const help=makeMenu(820,PAGE_H+TAB_H,HELP_WIDTH,HELP_RES);startupAdd(()=>help.dispose());help.mesh.visible=false;scene.add(help.mesh);\n"
  ]
 ],
 [
  3946,
  3946,
  [
   " startupAdd(unsubLabelHist);\n"
  ]
 ],
 [
  4013,
  4013,
  [
   " startupAdd(unsubHist);\n"
  ]
 ],
 [
  4015,
  4015,
  [
   " startupAdd(unsubRegionVis);\n"
  ]
 ],
 [
  4017,
  4017,
  [
   " startupAdd(unsubRegionHid);\n"
  ]
 ],
 [
  4019,
  4019,
  [
   " startupAdd(unsubLook);\n"
  ]
 ],
 [
  4020,
  4020,
  [
   " startupAdd(unsubShade);\n"
  ]
 ],
 [
  4021,
  4021,
  [
   " startupAdd(unsubShadeKids);\n"
  ]
 ],
 [
  4040,
  4041,
  [
   " const loadBoard=makeMenu(820,300,0.46,HELP_RES);startupAdd(()=>loadBoard.dispose());loadBoard.mesh.visible=false;scene.add(loadBoard.mesh);\n"
  ]
 ],
 [
  4589,
  4589,
  [
   " startupAdd(unsubComments);\n"
  ]
 ],
 [
  4644,
  4644,
  [
   " startupAdd(()=>{if(ownsSession())setHuLineDeferred(false)});\n"
  ]
 ],
 [
  6242,
  6242,
  [
   " startupAdd(()=>document.removeEventListener('visibilitychange',cancelHiddenDetailsProbe));\n"
  ]
 ],
 [
  6243,
  6243,
  [
   " startupAdd(()=>session.removeEventListener('visibilitychange',cancelHiddenDetailsProbe));\n"
  ]
 ],
 [
  6262,
  6263,
  [
   " const tickVrUploads=()=>{const tq=performance.now();segCutDropUnused();uploadQueue.tick();if(swapOwn&&uploadQueue.pending)ownNote('uploadTick',tq)};\n"
  ]
 ],
 [
  6881,
  6882,
  [
   "  vrCacheNotify=null;vrSaveGate.frame.live=false;vrSaveGate.frame.fast=0;vrSaveGate.frame.slow=0;vrHold(false);uploadQueue.clear();frameGaps.stop();for(const t of swapMade)t.dispose();swapMade.length=0;loadBoard.dispose();sliceToast.dispose();probeTarget.dispose();volTex?.dispose();brickTex?.dispose();comboT?.combo?.dispose();comboTs.forEach(t=>{t.rb.dispose();t.rb=null});comboTs.length=0;disposeExtra();disposeEdits();for(const st of msets.values()){Object.values(st.variants).forEach(m=>m.dispose());Object.values(st.rays).forEach(m=>m.dispose())}gpuWarm.forEach(m=>m.dispose());compMaterial?.dispose();lowTarget?.dispose();periTarget?.dispose();limTarget?.dispose();limPeri?.dispose();mesh?.geometry.dispose();scaleTag.dispose();menu.dispose();help.dispose();ev?.dispose();unsubHist();unsubLabelHist();labelHist.dispose();hist.dispose();shadeAuto.reset();shadeHist.dispose();unsubShade();unsubRegionVis();unsubRegionHid();unsubLook();unsubShadeKids();clearTimeout(childSyncTimer);regionLut.dispose();childLutTex?.dispose();badge.userData.dispose();\n"
  ]
 ],
 [
  6890,
  6891,
  [
   "  ended=true;swapGuard.cancel();swapPageAbort?.abort();swapPageAbort=null;if(ownsSession())abortVrPrepare();\n",
   "  signalEnd();session.removeEventListener('end',finishSession);\n"
  ]
 ],
 [
  6910,
  6910,
  [
   " startupHanded=true;startupStops.length=0;\n"
  ]
 ],
 [
  7568,
  7568,
  [
   "  // Before the queue advances, cancel only an unpublished child-bearing\n",
   "  // field whose last possible parent cut has gone. The exact old field,\n",
   "  // sidecar and worker columns/kept-child distance remain reusable.\n",
   "  segCutDropUnused=()=>{\n",
   "   const k=scS.upKey,source=scS.upSource;\n",
   "   if(!k||!source?.kids)return;\n",
   "   if(section.on&&!bench.noSection&&settings.cut){\n",
   "    for(let i=0;i<planes.length;i++){\n",
   "     const pl=planes[i],tg=pl.target;\n",
   "     if(pl.cut&&tg?.kind==='preset'&&tg.key===source.slotKey)return;\n",
   "    }\n",
   "   }\n",
   "   const tex=scS.upTex;\n",
   "   scS.upKey='';scS.upTex=null;scS.upSource=null;\n",
   "   // Set no demand before drop resolves its waiter. Restoring the same\n",
   "   // cut can use the resident field or request the same mask again.\n",
   "   scS.want='';scS.upFailKey='';scS.upRetryKey='';scS.upRetryAt=0;\n",
   "   uploadQueue.drop(x=>x===k);\n",
   "   if(tex&&tex!==scS.tex)tex.dispose();\n",
   "  };\n"
  ]
 ],
 [
  7663,
  7663,
  [
   "   // Controller input can remove the last cut after this frame's queue tick.\n",
   "   segCutDropUnused();\n"
  ]
 ],
 [
  7682,
  7684,
  [
   "      if(!scS.mgr||scS.src.cls!==P.cls||scS.src.dist!==P.dist||scS.src.kids!==kids||scS.src.slot!==slot||scS.src.slotKey!==slotKeys[slot]||scS.src.dims!==t.dims||scS.src.rb!==t.rb){\n",
   "       segCutDispose();scS.gen++;const cellPort=getRb(t).segCutPort(cellAnswer);scS.mgr=createSegCutField({cls:P.cls,dist:P.dist,chan:P.cls.chan,slot,kidsRg:kids,dims:t.dims,port:cellPort});scS.src={cls:P.cls,dist:P.dist,kids,slot,slotKey:slotKeys[slot],dims:t.dims,rb:t.rb,cellPort,cells:cellSource(t,kids)}}\n"
  ]
 ],
 [
  9107,
  9110,
  [
   "     if(!live(gen))return;\n",
   "     swapPageAbort?.abort();\n",
   "     const ac=new AbortController();swapPageAbort=ac;\n",
   "     const detail={sampleSet:id,done:null,signal:ac.signal,isCurrent:()=>live(gen),requireProject:!!lv};\n",
   "     try{\n",
   "      document.dispatchEvent(new CustomEvent('vrl-event-sample',{detail}));\n",
   "      if(!detail.done)throw new Error('the page did not open the data');\n",
   "      const stopped=new Promise((_,reject)=>{if(ac.signal.aborted)reject(ac.signal.reason);else ac.signal.addEventListener('abort',()=>reject(ac.signal.reason),{once:true})});\n",
   "      await withTimeout(Promise.race([detail.done,stopped]),LOAD_TIMEOUT_MS,'opening the data');\n",
   "     }catch(e){ac.abort();throw e}\n",
   "     finally{if(swapPageAbort===ac)swapPageAbort=null}\n"
  ]
 ],
 [
  9168,
  9168,
  [
   " }catch(e){\n",
   "  if(!startupHanded){\n",
   "   while(startupStops.length)startupSafe(startupStops.pop());\n",
   "   if(startupSession)startupSafe(()=>{void Promise.resolve(startupSession.end()).catch(()=>{})});\n",
   "   if(startupGpu){\n",
   "    for(const t of [startupGpu.full,startupGpu.half])if(t)for(const x of [t.vThin,t.v,t.b,t.combo,t.cls4])startupSafe(()=>x?.dispose());\n",
   "    for(const x of [startupGpu.edit,startupGpu.region,startupGpu.child,...(startupGpu.warm||[]),...(startupGpu.warmMore||[])])startupSafe(()=>x?.dispose());\n",
   "   }\n",
   "   if(startupRenderer){\n",
   "    startupSafe(()=>startupRenderer.dispose());startupSafe(()=>startupRenderer.forceContextLoss?.());startupSafe(()=>startupRenderer.domElement.remove());\n",
   "   }\n",
   "   if(startupSession&&running?.session===startupSession){\n",
   "    vrSaveGate.flushToken=null;vrSaveGate.flushing=false;const f=vrSaveGate.frame;\n",
   "    f.live=false;f.fast=f.slow=f.last=f.n=0;\n",
   "    running=null;startupSafe(()=>vrHold(false));startupSafe(()=>setShadeAutoPageHeld(false));\n",
   "    if(startupEmitted)startupSafe(()=>emit('session-end'));\n",
   "    resumeStartupCache=true;step('ended','session-init-failed');\n",
   "   }\n",
   "   if(resumeStartupCache)startupSafe(()=>startCtCacheRecovery(prepared,prepareGen));\n",
   "  }\n",
   "  throw e;\n",
   " }\n"
  ]
 ]
];
const viewer=pin(applyLineEdits(existing140(),edits),"72d93887de053572351a32449364a885e6b231ad");
const appBaseline=[
 [
  8,
  9,
  [
   "import { initEventModeUi } from './event-mode-ui-compare-1218.js?v=compare-1218';\n"
  ]
 ],
 [
  409,
  410,
  [
   "{const vrModule=()=>import('./vr-view-compare-1240.js?v=compare-1240');\n"
  ]
 ],
 [
  411,
  412,
  [
   "document.addEventListener('vrl-event-prepare',e=>{e.detail.done=runEventPrepare({getVr:vrModule,openLevel:id=>startVrSample(id),onStatus:e.detail.onStatus,onPhase:e.detail.onPhase})}); // the settings > cache button; the page opens each practice level, the VR module builds and saves its data\n"
  ]
 ],
 [
  417,
  418,
  [
   "let xrBlocked=false;\n",
   "const xrFail=e=>{if(xrBlocked)return;xrFb.clear();console.error(e);footer.textContent=tr('vrFailed')+': '+String(e.message||e)};\n"
  ]
 ],
 [
  420,
  423,
  [
   "const xrStart=mode=>async()=>{if(xrFb.step||xrBlocked)return;const button=mode==='ar'?arViewBtn:vrViewBtn;if(button.hidden||button.disabled)return;xrFb.set('loading',{button,mode});\n",
   " try{const m=await vrModule(),go=async()=>{if(xrBlocked||xrFb.step==='starting'||xrFb.step==='running')return;xrFb.set('starting',{button,mode});let inSession=false;\n",
   "   try{await m.startVrView({language:currentLanguage,mode,rate90to72:true,zoomNoiseLog:true,onStep:(s,fault)=>{\n"
  ]
 ],
 [
  426,
  427,
  [
   "     if(fault==='context-lost'||fault==='render-failed'){\n",
   "      xrBlocked=true;\n",
   "      for(const b of [vrViewBtn,arViewBtn,...document.querySelectorAll('[data-event-go-vr],[data-event-go-ar]')])b.disabled=true;\n",
   "      footer.textContent=currentLanguage==='ja'\n"
  ]
 ],
 [
  429,
  429,
  [
   "     }\n"
  ]
 ],
 [
  492,
  493,
  [
   "const startSample=async setId=>{resetLoadStats();const tStart=performance.now();if(freshForEventSelection())pendingProject.value=null;sampleProjectNow.value=null;setOpenSample(setId);busy(true);resetVolume();list.replaceChildren();state.classList.remove('is-hidden');prog.classList.remove('is-hidden');state.innerHTML='<strong>'+sampleLoadingTextFor(setId,tr)+'</strong>';try{const files=await loadSampleDemo(setId),bundled=await loadSampleProject(setId);loadStatTime('sampleFetchMs',tStart);const tInspect=performance.now();const opened=await inspect(files,true);loadStatTime('inspectMs',tInspect);if(bundled&&pendingProject.value===bundled){pendingProject.value=null;console.warn('Sample project ignored: it does not match the practice data')}\n",
   " return !!opened&&opened===memState.activeSeries&&openSample.id===setId&&globalThis.__vrlVolumeReady===true;\n",
   " }catch(e){console.error(e);state.innerHTML='<strong>'+tr('demoFailed')+'</strong><span>'+esc(e.message||e)+'</span>';footer.textContent='Demo error: '+String(e.message||e)}finally{busy(false);prog.classList.add('is-hidden')}};\n"
  ]
 ],
 [
  501,
  502,
  [
   "const startVrSample=async id=>{\n",
   " if(!await startSample(id)){\n",
   "  if(openSample.id===id&&globalThis.__vrlVolumeReady!==true&&!footer.textContent.startsWith('Demo error:'))footer.textContent=tr('demoFailed');\n",
   "  throw new Error(tr('demoFailed'));\n",
   " }\n",
   "};\n",
   "document.addEventListener('vrl-event-sample',e=>{const id=e.detail?.sampleSet;if(isSampleId(id))e.detail.done=startVrSample(id)});\n"
  ]
 ],
 [
  693,
  694,
  [
   " try{const slices=await parseFiles(files,(a,b)=>progress(a,b));const series=groupSeries(slices);{const pn=practiceSeriesName(openSample.id,currentLanguage);if(pn)for(const s of series)if(s.description===UNNAMED_SERIES){s.description=pn;s.nameFromRegistry=true}} /* a practice dataset without a series description is named by its sample.json name (the visitor's own DICOM: openSample.id is null, nothing changes) */if(!series.length){state.innerHTML='<strong>'+tr('noSeries')+'</strong>';return}state.classList.add('is-hidden');renderSeries(series);if(auto){const ct=series.find(s=>s.modality.toUpperCase()==='CT')||series[0];await selectSeries(ct);return ct}}finally{busy(false);prog.classList.add('is-hidden')}\n"
  ]
 ]
];
const appEdits=[
 [
  76,
  77,
  [
   "import { syncProcessedSegmentsToVolume, loadSampleDemo, activateMedicalVolume, applyPendingProject, busy, loadPhase, detectedSeries, enableProcessingControls, refreshSpacingWarning, pendingProject, requestIPadSettingsTab, selectSeries, setThreeVolumeOverlay, updateRenderModeControl, restoreProjectAnnotations, keepSampleLocalCopy, sampleLocalCopy } from './data-load-compare-1241.js?v=compare-1241';\n"
  ]
 ],
 [
  82,
  83,
  [
   "import { eventModeOn, sampleHasLevel } from './event-mode.js?v=20261215-build9022';\n"
  ]
 ],
 [
  409,
  410,
  [
   "{const vrModule=()=>import('./vr-view-compare-1241.js?v=compare-1241');\n"
  ]
 ],
 [
  442,
  443,
  [
   "// revalidated so the developer can update it; missing files are allowed only for optional samples.\n"
  ]
 ],
 [
  448,
  448,
  [
   "let activeSampleLoad=null;\n"
  ]
 ],
 [
  451,
  452,
  [
   "function setOpenSample(id){if(id==null)activeSampleLoad?.revoke();openSample.id=id;globalThis.__vrlOpenSample=id;globalThis.__vrlVolumeReady=false;try{document.dispatchEvent(new CustomEvent('vrl-event-sample-open',{detail:{id}}))}catch{}}\n"
  ]
 ],
 [
  453,
  456,
  [
   "async function sampleProjectBytes(setId,{signal,isCurrent=()=>true}={}){\n",
   " if(!isCurrent())return null;\n",
   " let res=null;try{res=await fetch(sampleProjectUrl(setId),{credentials:'omit',cache:'no-cache',signal})}catch{return null}\n",
   " if(!isCurrent()||!res.ok)return null;\n"
  ]
 ],
 [
  457,
  458,
  [
   " if(!isCurrent())return null;\n",
   " void keepSampleLocalCopy(setId,'project.vrlab',bytes);\n"
  ]
 ],
 [
  462,
  466,
  [
   "const missingSampleProject=()=>new Error(currentLanguage==='ja'?'練習データのプロジェクトを読み込めませんでした':'Could not load the practice dataset project');\n",
   "async function loadSampleProject(setId,job,required){\n",
   " if(!job.isCurrent())return null;\n",
   " if(pendingProject.value){if(required)throw missingSampleProject();return null}\n",
   " const bytes=await sampleProjectBytes(setId,job);\n",
   " if(!job.isCurrent())return null;\n",
   " if(!bytes||pendingProject.value){if(required)throw missingSampleProject();return null}\n",
   " try{\n",
   "  const bundle=unpackProject(bytes);if(!bundle?.project)throw missingSampleProject();\n",
   "  job.bundled=bundle;return pendingProject.value=bundle;\n",
   " }catch(e){if(required)throw e;console.warn('Sample project ignored:',e);return null}\n"
  ]
 ],
 [
  497,
  500,
  [
   "const appLoadBusy=()=>{\n",
   " let owned=true;busy(true);\n",
   " return()=>{if(owned){owned=false;busy(false)}};\n",
   "};\n",
   "const startSample=async(setId,request={})=>{\n",
   " const requestLive=()=>!request.signal?.aborted&&request.isCurrent?.()!==false;\n",
   " if(!requestLive())return false;\n",
   " const ac=new AbortController(),previous=activeSampleLoad,leases=new Set();\n",
   " const job={signal:ac.signal,bundled:null,selecting:null,isCurrent:()=>activeSampleLoad===job&&!ac.signal.aborted&&requestLive()};\n",
   " job.acquireBusy=()=>{\n",
   "  const drop=appLoadBusy(),release=()=>{leases.delete(release);drop()};\n",
   "  leases.add(release);if(!job.isCurrent())release();return release;\n",
   " };\n",
   " const discardBundle=()=>{\n",
   "  const p=job.bundled;if(p&&pendingProject.value===p)pendingProject.value=null;\n",
   "  if(p&&sampleProjectNow.value===p)sampleProjectNow.value=null;\n",
   " };\n",
   " const discardSelection=()=>{\n",
   "  if(activeSampleLoad!==job)return;\n",
   "  globalThis.__vrlVolumeReady=false;\n",
   "  if(job.selecting&&memState.activeSeries===job.selecting)resetVolume();\n",
   " };\n",
   " job.revoke=()=>{\n",
   "  if(!ac.signal.aborted)ac.abort();\n",
   "  for(const release of leases)release();\n",
   "  discardBundle();discardSelection();\n",
   "  if(activeSampleLoad===job){activeSampleLoad=null;prog.classList.add('is-hidden')}\n",
   " };\n",
   " activeSampleLoad=job;previous?.revoke();\n",
   " request.signal?.addEventListener('abort',job.revoke,{once:true});\n",
   " let opened=false;\n",
   " try{\n",
   "  if(!job.isCurrent())return false;\n",
   "  resetLoadStats();const tStart=performance.now();\n",
   "  if(freshForEventSelection())pendingProject.value=null;\n",
   "  sampleProjectNow.value=null;setOpenSample(setId);if(!job.isCurrent())return false;\n",
   "  job.acquireBusy();if(!job.isCurrent())return false;resetVolume();if(!job.isCurrent())return false;\n",
   "  list.replaceChildren();state.classList.remove('is-hidden');prog.classList.remove('is-hidden');state.innerHTML='<strong>'+sampleLoadingTextFor(setId,tr)+'</strong>';\n",
   "  const files=await loadSampleDemo(setId,job);if(!job.isCurrent())return false;\n",
   "  const required=sampleHasLevel(setId)||request.requireProject===true;\n",
   "  const bundle=await loadSampleProject(setId,job,required);if(!job.isCurrent())return false;\n",
   "  loadStatTime('sampleFetchMs',tStart);const tInspect=performance.now();\n",
   "  const selectedSeries=await inspect(files,true,job,bundle);if(!job.isCurrent())return false;\n",
   "  loadStatTime('inspectMs',tInspect);\n",
   "  opened=!!selectedSeries&&selectedSeries===memState.activeSeries&&openSample.id===setId&&globalThis.__vrlVolumeReady===true;\n",
   "  if(opened&&bundle&&pendingProject.value!==bundle)sampleProjectNow.value=bundle;\n",
   "  if(!opened&&request.showFailure&&!footer.textContent.startsWith('Demo error:'))footer.textContent=tr('demoFailed');\n",
   "  return opened;\n",
   " }catch(e){\n",
   "  if(job.isCurrent()){console.error(e);state.innerHTML='<strong>'+tr('demoFailed')+'</strong><span>'+esc(e.message||e)+'</span>';footer.textContent='Demo error: '+String(e.message||e)}\n",
   "  return false;\n",
   " }finally{\n",
   "  request.signal?.removeEventListener('abort',job.revoke);\n",
   "  if(!job.isCurrent())job.revoke();\n",
   "  else{\n",
   "   for(const release of leases)release();\n",
   "   if(!opened){discardBundle();discardSelection()}\n",
   "   if(activeSampleLoad===job){activeSampleLoad=null;prog.classList.add('is-hidden')}\n",
   "  }\n",
   " }\n",
   "};\n"
  ]
 ],
 [
  508,
  513,
  [
   "const startVrSample=async(id,request={})=>{\n",
   " if(!await startSample(id,{...request,requireProject:request.requireProject??sampleHasLevel(id),showFailure:true}))throw new Error(tr('demoFailed'));\n"
  ]
 ],
 [
  514,
  515,
  [
   "document.addEventListener('vrl-event-sample',e=>{const d=e.detail,id=d?.sampleSet;if(isSampleId(id))d.done=startVrSample(id,d)});\n"
  ]
 ],
 [
  704,
  707,
  [
   "async function inspect(files,auto,job=null,bundle=null){\n",
   " const isCurrent=job?.isCurrent||(()=>true);\n",
   " if(!isCurrent())return;\n",
   " setActiveId(null);resetVolume();if(!isCurrent())return;\n",
   " list.replaceChildren();state.classList.remove('is-hidden');state.innerHTML='<strong>'+tr('dicomChecking')+'</strong><span>'+tr('pixelDeferred')+'</span>';prog.classList.remove('is-hidden');\n",
   " const drop=job?job.acquireBusy():appLoadBusy();\n",
   " try{\n",
   "  if(!isCurrent())return;\n",
   "  loadPhase('DICOMを確認中','checking DICOM');\n",
   "  const slices=await parseFiles(files,(a,b)=>{if(isCurrent())progress(a,b)});if(!isCurrent())return;\n",
   "  const series=groupSeries(slices),pn=practiceSeriesName(openSample.id,currentLanguage);\n",
   "  if(pn)for(const s of series)if(s.description===UNNAMED_SERIES){s.description=pn;s.nameFromRegistry=true}\n",
   "  if(!series.length){state.innerHTML='<strong>'+tr('noSeries')+'</strong>';return}\n",
   "  state.classList.add('is-hidden');renderSeries(series);\n",
   "  if(auto&&isCurrent()){\n",
   "   const ct=series.find(s=>s.modality.toUpperCase()==='CT')||series[0];\n",
   "   if(job)job.selecting=ct;\n",
   "   const selected=await selectSeries(ct,job?{signal:job.signal,isCurrent,requiredProject:bundle}:undefined);\n",
   "   if(isCurrent()&&selected!==false)return ct;\n",
   "  }\n",
   " }finally{drop();if(isCurrent())prog.classList.add('is-hidden')}\n"
  ]
 ],
 [
  708,
  712,
  [
   "function renderSeries(series){detectedSeries.list=series;list.replaceChildren();for(const s of series){const b=document.createElement('button');b.className='series-card';b.innerHTML='<div class=\"series-card-header\"><div><span class=\"modality-badge\">'+esc(s.modality)+'</span><strong>'+esc(s.description)+'</strong>'+(s.spacingCheck?.warn?'<span class=\"spacing-mark\" title=\"'+esc(spacingWarningText(s.spacingCheck)?.[currentLanguage==='ja'?'ja':'en']||'')+'\" aria-label=\"スライス間隔に不整合 / slice spacing issue\"> ⚠</span>':'')+'</div><strong class=\"memory-estimate\">'+fmt(s.bytes)+'</strong></div><dl class=\"series-meta-grid\"><div><dt>Slices</dt><dd>'+s.slices.length+'</dd></div><div><dt>Matrix</dt><dd>'+s.columns+' × '+s.rows+'</dd></div><div><dt>Voxel</dt><dd>'+s.spacingX.toFixed(4)+' × '+s.spacingY.toFixed(4)+' × '+s.spacingZ.toFixed(4)+' mm</dd></div><div><dt>Stored</dt><dd>'+s.bits+'-bit</dd></div></dl><p class=\"series-note\">推定展開サイズ: '+fmt(s.decodedBytes)+' · '+(s.sourceBacked?'フル解像度・ストリーミング':(s.compact?'Int16':'Float32'))+'</p>';b.onclick=()=>{activeSampleLoad?.revoke();return selectSeries(s)};b.dataset.id=s.id;list.appendChild(b)}}\n"
  ]
 ]
];
const appOld=mode==='--emit'?read(join(site,'app-compare-1240.js'),'f29f3d32b38729205c8da52fe0c5be0b7660d548'):pin(applyLineEdits(read('docs/app.js','b4d023cea6d10134342cc7ee56cb8e81f34ea8fb'),appBaseline),'f29f3d32b38729205c8da52fe0c5be0b7660d548');
const app=pin(applyLineEdits(appOld,appEdits),"326916e4fe4f8f9168720cc8a6861916402350bd");
const aliases=[
 [
  "data-load",
  "2443b73792bdfa6e906a80e3b3adb7f2336a944d",
  [
   [
    0,
    2,
    [
     "// 1241: same public 1240 helpers and shared objects, one guarded sample path.\n",
     "// The original loader still owns pendingProject, the dataset listener and manual DICOM/project opens.\n",
     "export * from './data-load.js?v=20261215-build9022';\n",
     "import { loadSampleDemo as openManualDemo, selectSeries as selectManualSeries, busy, loadPhase, keepSampleLocalCopy,\n",
     " clear3DForSeriesChange, resetDatasetState, requestIPadSettingsTab, openSourceBackedVolume, configure, enableProcessingControls, scheduleGpuPrewarm,\n",
     " gpuVolumeProfileLabel, updateRenderModeControl, ensureVolumeTransformProxy, setThreeVolumeOverlay,\n",
     " pendingProject, applyProject, filterLegacyNotes } from './data-load.js?v=20261215-build9022';\n"
    ]
   ],
   [
    3,
    5,
    [
     "import { SAMPLE_CACHE, sampleIndexUrl, sampleSliceUrl, sampleCacheKey, sampleSliceFileName } from './sample-sets.js?v=20261215-build9022';\n"
    ]
   ],
   [
    6,
    21,
    [
     "import { set3DBusy, gpuVolumeRefresh } from './three-status.js?v=20261215-build9022';\n",
     "import { childSegments, three3DIsReady, waitThree3DReady, currentLanguage, current3DVolume, volume, activeSeries, threeRenderMode, sceneState, sourceVolume,\n",
     " setActiveId, setActiveSeries, activeId, setSourceVolume, setVolume, setThreeRenderMode, setResidentGpuUploadSeriesId,\n",
     " setResidentMprReadbackDisabled, residentGpuUploadSeriesId } from './state.js?v=20261215-build9022';\n",
     "import { footer, list, selected, prog, volumeAnalysisToggle, threeLabel, progLabel, bar } from './ui-shell.js?v=20261215-build9022';\n",
     "import { compareFingerprints, datasetFingerprint } from './project-file.js?v=20261215-build9022';\n",
     "import { SEGMENT_PRESET_ORDER, segmentState, segmentNeedsVoxelMask, requestShadeAuto } from './segments.js?v=20261215-build9022';\n",
     "import { CHILD_PARENT_KEYS } from './child-segments.js?v=20261215-build9022';\n",
     "import { invalidateSourceFilters, formatHU, applyFilterUnitRanges } from './filter-pipeline.js?v=20261215-build9022';\n",
     "import { spacingWarningHtml as spacingHtml } from './slice-spacing.js?v=20261215-build9022';\n"
    ]
   ],
   [
    22,
    26,
    [
     "import { applyDeviceSmoothing } from './settings.js?v=20261215-build9022';\n",
     "import { syncGpuVolumeEdits, gpuVolumeTarget, gpuVolumePlanOptions, updateVolumeCacheControl } from './gpu-volume-data.js?v=20261215-build9022';\n"
    ]
   ],
   [
    27,
    28,
    []
   ],
   [
    29,
    34,
    [
     "import { esc, fmt, isTabletRuntime, withTimeout } from './utils.js?v=20261215-build9022';\n",
     "import { prepareSourceMprCache, getDicomCodecModule, releaseDicomCodecWorkers, dicomCodecPoolSize } from './volume-io.js?v=20261215-build9022';\n",
     "import { seriesNeedsNormalization, createFrameReader, normalizeSeries, NormalizeError, NORMALIZED_CAP_SMALL_DEVICE } from './dicom-normalize.js?v=20261215-build9022';\n",
     "import { progress } from './rebuild-3d.js?v=20261215-build9022';\n",
     "import { ensureMpr3DPreviewCache, syncMpr3DSliceSliders, syncMpr3DOverlayPresentation } from './mpr3d-overlay.js?v=20261215-build9022';\n"
    ]
   ],
   [
    35,
    42,
    [
     "import { setGpuComputeBackend } from './gpu-compute.js?v=20261215-build9022';\n",
     "import { loadStat, loadStatTime } from './load-stats.js?v=20261215-build9022';\n"
    ]
   ],
   [
    43,
    60,
    [
     "import { setBusySlot } from './progress-modal.js?v=20261215-build9022';\n",
     "\n",
     "function current(job,s){\n",
     " return !job.signal?.aborted && (!job.isCurrent||job.isCurrent()) && (!s||activeSeries===s);\n"
    ]
   ],
   [
    61,
    64,
    [
     "function check(job,s){\n",
     " if(!current(job,s))throw new DOMException('Sample load superseded','AbortError');\n"
    ]
   ],
   [
    65,
    76,
    [
     "// A stale job releases only its own counted slot. Abort may arrive while a browser or codec promise is still outstanding.\n",
     "let codecOwner=null,phaseOwner=null;\n",
     "function beginPhase(job,s,codec=false){\n",
     " busy(true);\n",
     " let done=false;\n",
     " const release=()=>{\n",
     "  if(done)return;done=true;job.signal?.removeEventListener('abort',release);\n",
     "  busy(false);\n",
     "  if(codec&&codecOwner===release){codecOwner=null;setBusySlot('dicom-normalize',false);releaseDicomCodecWorkers()}\n",
     "  if(phaseOwner===release){\n",
     "   phaseOwner=null;\n",
     "   if(current(job,s))prog.classList.add('is-hidden');\n",
     "   if(activeSeries===s){\n",
     "    if(job.signal?.aborted&&residentGpuUploadSeriesId===s.id)setResidentGpuUploadSeriesId(null);\n",
     "    set3DBusy(false);\n",
     "   }\n"
    ]
   ],
   [
    77,
    78,
    [
     " };\n",
     " phaseOwner=release;if(codec)codecOwner=release;\n",
     " job.signal?.addEventListener('abort',release,{once:true});\n",
     " return release;\n"
    ]
   ],
   [
    79,
    136,
    [
     "\n",
     "async function fetchSampleIndex(url,job){\n",
     " const r=await fetch(url,{credentials:'omit',signal:job.signal});\n",
     " check(job);if(!r.ok)throw new Error('Sample index: HTTP '+r.status);\n"
    ]
   ],
   [
    139,
    140,
    [
     "async function fetchSliceFiles(src,names,job){\n"
    ]
   ],
   [
    148,
    149,
    [
     " const lane=async()=>{while(next<names.length){check(job);const i=next++,url=new URL(src.sliceUrl(names[i]),location.href).href,key=src.cacheKey(names[i]);\n"
    ]
   ],
   [
    150,
    154,
    [
     "  check(job);if(res)cached++;\n",
     "  else{res=await fetch(url,{credentials:'omit',signal:job.signal});check(job);if(!res.ok)throw new Error(names[i]+': HTTP '+res.status);if(cache)puts.push(cache.put(key,res.clone()).catch(()=>{}))}\n",
     "  const b=await res.blob();check(job);bytes+=b.size;out[i]=new File([b],src.fileName(names[i]));done++;progress(done,names.length)}};\n",
     " await Promise.all(Array.from({length:6},lane));check(job);await Promise.all(puts);check(job);\n"
    ]
   ],
   [
    156,
    184,
    [
     "export async function loadSampleDemo(setId=defaultSampleId(),job){\n",
     " if(!job)return openManualDemo(setId);\n",
     " check(job);\n"
    ]
   ],
   [
    185,
    186,
    [
     " const names=await fetchSampleIndex(sampleIndexUrl(setId),job);check(job);\n"
    ]
   ],
   [
    187,
    188,
    [
     " const {files:out,bytes,cached,tSample}=await fetchSliceFiles({sliceUrl:n=>sampleSliceUrl(setId,n),cacheKey:n=>sampleCacheKey(location.origin,setId,n),fileName:sampleSliceFileName},names,job);check(job);\n"
    ]
   ],
   [
    192,
    201,
    [
     "function spacingWarningHtml(s){return spacingHtml(s.spacingCheck,currentLanguage,esc)+sizeWarningHtml(s,currentLanguage,esc)} // + the >30 cm note (item 3)\n",
     "\n",
     "function syncSampleSegments(job){\n",
     " if(threeRenderMode!=='volume')return;\n",
     " const v=current3DVolume||volume,keys=SEGMENT_PRESET_ORDER.filter(key=>{const s=segmentState[key];return s?.active&&s.enabled&&segmentNeedsVoxelMask(key)});\n",
     " if(!v||!keys.length)return;\n",
     " setTimeout(async()=>{\n",
     "  for(const key of keys){\n",
     "   if(job.signal?.aborted||(current3DVolume||volume)!==v||!segmentState[key]?.active)return;\n",
     "   try{await ensureSegmentBaseRuns(key,v);if(job.signal?.aborted||(current3DVolume||volume)!==v)return;syncGpuVolumeEdits(sourceVolume||volume)}\n",
     "   catch(e){if(String(e.message||e)!=='__SUPERSEDED__')console.warn('Segment post-processing for the volume view failed for '+key,e);return}\n",
     "  }\n",
     " },0);\n"
    ]
   ],
   [
    202,
    221,
    [
     "async function activateSampleVolume(job,s){\n",
     " const mv=sceneState?.medicalVolume,target=gpuVolumeTarget();if(!mv||!target)return;\n",
     " gpuVolumeRefresh.token++;gpuVolumeRefresh.running=null;\n",
     " const planOptions=gpuVolumePlanOptions(),support=mv.support(target,planOptions);if(!support.ok){footer.textContent='GPU Volume: '+support.reason;updateRenderModeControl(target);return}\n",
     " set3DBusy(true,currentLanguage==='ja'?'GPUボリューム準備中…':'Preparing GPU volume…');\n",
     " try{\n",
     "  const tEnsure=performance.now();await mv.ensure(target,planOptions);check(job,s);loadStat('volumeCacheHit',!!mv.lastCacheHit);loadStatTime('volumeMs',tEnsure);if(mv.lastCacheHit)footer.textContent=tr('volumeCacheLoaded');void updateVolumeCacheControl();ensureVolumeTransformProxy();setThreeRenderMode('volume');mv.setActive(true);syncGpuVolumeEdits(target);syncSampleSegments(job);setThreeVolumeOverlay(true);syncMpr3DOverlayPresentation();volumeAnalysisToggle.disabled=false;\n",
     "  const reduced=!!mv.isReduced?.(target),dims=mv.textureDims||[],profile=gpuVolumeProfileLabel();\n",
     "  threeLabel.textContent=(sceneState.backend||'3D')+(reduced?' · '+profile+' GPU volume':' · GPU volume');const gpuName=mv.drawsInScene?'WEBGL':'WEBGPU';setGpuComputeBackend(reduced?gpuName+' '+profile.toUpperCase()+' VOLUME RAYCAST · LINEAR':gpuName+' VOLUME RAYCAST');updateRenderModeControl(target);request3DRender();\n",
     "  footer.textContent=reduced?(profile+' GPUボリューム · '+dims.join('×')+' · '+fmt(mv.textureBytes)+' · MPR/元データはフル解像度'):(currentLanguage==='ja'?'GPUボリューム · '+(target?.series?.bits||16)+'-bit CTを3D textureから直接描画':'GPU Volume · direct '+(target?.series?.bits||16)+'-bit CT 3D-texture ray casting');\n",
     " }catch(e){check(job,s);console.error(e);mv.setActive(false);setThreeRenderMode('surface');setGpuComputeBackend('GPU VOLUME ERROR',e?.message||e);footer.textContent='GPU Volume error: '+String(e.message||e);updateRenderModeControl(target)}\n",
     " finally{if(current(job,s))set3DBusy(false)}\n"
    ]
   ],
   [
    222,
    361,
    [
     "\n",
     "async function prepareSampleGpuVolume(v,job,s){\n"
    ]
   ],
   [
    366,
    367,
    [
     "  await mv.ensure(v,{prepareBricks:false,previewSide,...planOptions});check(job,s);\n"
    ]
   ],
   [
    375,
    376,
    [
     "  check(job,s);console.warn('GPU resident volume unavailable; using source-backed MPR fallback.',e);setResidentMprReadbackDisabled(true);setGpuComputeBackend('GPU VOLUME FALLBACK',e?.message||e);return false;\n"
    ]
   ],
   [
    377,
    379,
    [
     "  if(current(job,s)&&residentGpuUploadSeriesId===seriesId)setResidentGpuUploadSeriesId(null);\n",
     "  if(current(job,s))set3DBusy(false);\n"
    ]
   ],
   [
    381,
    393,
    [
     "\n",
     "async function normalizeCompressedSeries(s,job){\n",
     " const nameHtml='<strong>'+esc(s.description)+'</strong><span>'+esc(s.modality)+' · '+s.slices.length+' slices · '+s.columns+'×'+s.rows+'</span>';\n",
     " selected.innerHTML=nameHtml+'<span class=\"ready-badge\">'+esc(tr('dcmNormalizing'))+'</span>';\n",
     " prog.classList.remove('is-hidden');const release=beginPhase(job,s,true);\n",
     " let stopped=false;\n",
     "\n",
     " const codec={decode:async(ts,frame,pixelData)=>(await getDicomCodecModule()).decode(ts,frame,pixelData)}; // the codec workers start only for a codec syntax (not for RLE / deflate)\n",
     " try{\n",
     "  loadPhase('圧縮DICOMを展開中','decompressing DICOM');\n",
     "  setBusySlot('dicom-normalize',true,{label:tr('dcmNormalizing'),cancel:()=>{stopped=true}});\n",
     "  await normalizeSeries(s,{readFrame:createFrameReader(s,codec),capBytes:isTabletRuntime()?NORMALIZED_CAP_SMALL_DEVICE:Infinity,concurrency:Math.min(4,dicomCodecPoolSize()),onProgress:(x,y)=>{if(current(job,s))progress(x,y)},isCancelled:()=>stopped||!current(job,s)});\n",
     "  check(job,s);\n",
     "  return true;\n",
     " }catch(e){\n",
     "  check(job,s);\n",
     "  console.error(e);\n",
     "  const msg=e instanceof NormalizeError?tr(e.key).replace('{size}',fmt(e.params.size||0)).replace('{limit}',fmt(e.params.limit||0)).replace('{detail}',e.params.detail||''):tr('dcmErrFailed').replace('{detail}',String(e?.message||e));\n",
     "  selected.innerHTML=nameHtml+'<span class=\"ready-badge\">'+esc(msg)+'</span>';footer.textContent=msg;\n",
     "  return false;\n",
     " }finally{release()}\n"
    ]
   ],
   [
    394,
    498,
    [
     "\n",
     "// A practice bundle must belong to this very selection. Never fall through to a different\n",
     "// detected series, a pending user project or the manual loader's nonfatal error handling.\n",
     "async function applyBundle(job,s){\n",
     " check(job,s);\n",
     " const expected=job.requiredProject;\n",
     " if(!expected)return;\n",
     " if(!volume||pendingProject.value!==expected||!expected.project?.dataset||\n",
     "    !compareFingerprints(expected.project.dataset,datasetFingerprint(s)).ok)\n",
     "  throw new Error(currentLanguage==='ja'?'練習データとプロジェクトが一致しません':'Practice project does not match this dataset');\n",
     " for(const entry of expected.project.treeSegments||[]){\n",
     "  if(!CHILD_PARENT_KEYS.includes(entry?.parentKey))throw new Error('Invalid child segment parent');\n"
    ]
   ],
   [
    500,
    502,
    [
     " await applyProject(expected);\n",
     " check(job,s);\n",
     " // Older/manual loaders may drop empty masks or entries beyond the hardware index limit.\n",
     " // A declared child must be present before a practice dataset can claim readiness.\n",
     " if(childSegments.length!==(expected.project.treeSegments?.length??0))\n",
     "  throw new Error(currentLanguage==='ja'?'子セグメントをすべて復元できませんでした':'Incomplete practice project: missing child segments');\n",
     " const ja=currentLanguage==='ja',ns=filterLegacyNotes.value;\n",
     " const list=ns.map(n=>n.label+' '+formatHU(n.value)+' HU'+(n.fallback?(ja?'（範囲不明のため既定値）':' (range unknown: default)'):'')).join(', ');\n",
     " footer.textContent=(ja?'プロジェクトを適用しました':'Project applied')+(ns.length?(ja?' · 互換値: '+list+'（古いプロジェクト）':' · Compatibility values: '+list+' (old project)'):'');\n"
    ]
   ],
   [
    503,
    592,
    [
     "export async function selectSeries(s,job){\n",
     " if(!job)return selectManualSeries(s);\n",
     " check(job);\n",
     " // per-dataset reset only for another series (the same card again re-decodes the same data and keeps its edits, as before)\n",
     " globalThis.__vrlVolumeReady=false; // the tutorial's guidance (tutorial-ui.js sampleReady) waits for this: true only when this function has finished preparing the volume (below)\n",
     " if(!three3DIsReady)await waitThree3DReady(); // the GPU volume renderer is created after the 3D renderer starts: a series opened earlier would miss it (no GPU residency); waits a few seconds at most, then goes on as before\n",
     " check(job);\n",
     " const prevSeries=activeSeries;setActiveId(s.id);setActiveSeries(s);clear3DForSeriesChange();if(s!==prevSeries)resetDatasetState();\n",
     "\n",
     " // a compressed / deflated series is decoded once into 16-bit slices (dicom-normalize.js) BEFORE the GPU volume support is asked: from here on every reader sees plain uncompressed slices\n",
     " if(seriesNeedsNormalization(s)&&!await normalizeCompressedSeries(s,job))return false;\n",
     " check(job,s);\n",
     " const sourceBacked=true; // ONE_OPEN_PATH in the pinned loader\n",
     " requestIPadSettingsTab('display');\n",
     " for(const n of list.children)n.classList.toggle('is-selected',n.dataset.id===activeId);\n",
     " selected.innerHTML='<strong>'+esc(s.description)+'</strong><span>'+esc(s.modality)+' · '+s.slices.length+' slices · '+s.columns+'×'+s.rows+(sourceBacked?' · full resolution':'')+'</span>'+spacingWarningHtml(s)+'<span class=\"ready-badge\">CT volume loading…</span>';\n",
     " prog.classList.remove('is-hidden');const release=beginPhase(job,s);let phase='decode';\n",
     " try{\n",
     "  loadPhase('スライスを展開中','decoding slices');\n",
     "  invalidateSourceFilters();\n",
     "  setSourceVolume(openSourceBackedVolume(s));\n",
     "  setVolume(sourceVolume);phase='configure';configure(volume);applyDeviceSmoothing();enableProcessingControls(true);scheduleGpuPrewarm();\n",
     "  let gpuResident=false,residentMpr=false;\n",
     "  if(sourceBacked){\n",
     "   const badge=selected.querySelector('.ready-badge');if(badge)badge.textContent='GPU volume…';loadPhase('GPUボリュームを準備中','GPU volume');\n",
     "   gpuResident=await prepareSampleGpuVolume(sourceVolume,job,s);check(job,s);\n",
     "   // the WebGL volume (webgl-volume.js) draws the 3D view only: the MPR planes come from the MPR cache, as without a resident volume\n",
     "   residentMpr=gpuResident&&!sceneState?.medicalVolume?.drawsInScene;\n",
     "   if(!residentMpr){\n",
     "    if(badge)badge.textContent='MPR cache…';loadPhase('MPRキャッシュを作成中','MPR cache');\n",
     "    await prepareSourceMprCache(sourceVolume,(x,y)=>{if(!current(job,s))return;progress(x,y);const b=selected.querySelector('.ready-badge');if(b)b.textContent='MPR cache '+x+' / '+y});check(job,s);applyFilterUnitRanges({min:sourceVolume.min,max:sourceVolume.max}); // the cache rewrote the range from the metadata one to the data's own: the filter sliders follow it (no change when the scale is the same)\n",
     "   }\n",
     "  }\n",
     "  const badge=selected.querySelector('.ready-badge');\n",
     "  if(!residentMpr){if(badge)badge.textContent='3D C/S cache…';loadPhase('3D断面キャッシュを作成中','3D section cache');await ensureMpr3DPreviewCache();check(job,s)}\n",
     "  phase='render';renderAll();mark3DStale();\n",
     "  if(gpuResident){await activateSampleVolume(job,s);check(job,s);mark3DCurrent()}\n",
     "  syncMpr3DSliceSliders();requestShadeAuto();\n",
     "  if(job.requiredProject){\n",
     "   phase='project';if(badge)badge.textContent=currentLanguage==='ja'?'プロジェクトを適用中…':'Applying project…';loadPhase('プロジェクトを適用中','applying project');\n",
     "   await applyBundle(job,s);check(job,s);\n",
     "  }\n",
     "  if(badge)badge.textContent=sourceBacked?(gpuResident?'CT source ready · GPU volume':(volume.mprData?'CT source ready · MPR cached':'CT source ready · streaming MPR')):'CT volume ready · 2D ready';\n",
     "  if(!job.requiredProject)footer.textContent=sourceBacked?(gpuResident?'Full-resolution source DICOM · GPU-resident MPR':(volume.mprData?'Full-resolution source DICOM · MPR memory cache '+fmt(volume.mprData.byteLength):'Full-resolution source-backed DICOM · streaming MPR')):'CT range: '+Math.round(volume.min)+' to '+Math.round(volume.max)+' · '+volume.data.constructor.name+' '+fmt(volume.data.byteLength);\n",
     "  globalThis.__vrlVolumeReady=true;\n",
     "  return true;\n",
     " }catch(e){\n",
     "  check(job,s);\n",
     "  const label=phase==='project'?(currentLanguage==='ja'?'プロジェクトの適用に失敗':'Project failed'):phase==='decode'?'Decode failed':phase==='configure'?'Configure failed':'Render failed';\n",
     "  const failed=selected.querySelector('.ready-badge');if(failed)failed.textContent=label;footer.textContent=label+': '+String(e?.message||e);\n",
     "  throw e;\n",
     " }finally{release()}\n"
    ]
   ],
   [
    593,
    633,
    []
   ]
  ],
  "c5b944b50a2fe6954b5eeab8549c33cd141f61d2"
 ]
];

const generated=aliases.map(([name,old,changes,expected])=>[
 name+'-compare-1241.js',pin(applyLineEdits(read(join(mode==='--emit'?site:'docs',name+'.js'),old),changes),expected)
]);
const compare142=[
 ["app","326916e4fe4f8f9168720cc8a6861916402350bd",app,[
 [
  76,
  77,
  [
   "import { syncProcessedSegmentsToVolume, loadSampleDemo, activateMedicalVolume, applyPendingProject, busy, loadPhase, detectedSeries, enableProcessingControls, refreshSpacingWarning, pendingProject, requestIPadSettingsTab, selectSeries, resolveSampleSeries, setThreeVolumeOverlay, updateRenderModeControl, restoreProjectAnnotations, keepSampleLocalCopy, sampleLocalCopy } from './data-load-compare-1242.js?v=compare-1242';\n"
  ]
 ],
 [
  409,
  410,
  [
   "{const vrModule=()=>import('./vr-view-compare-1242.js?v=compare-1242');\n"
  ]
 ],
 [
  516,
  516,
  [
   " job.releaseBusy=()=>{for(const release of leases)release()};\n"
  ]
 ],
 [
  531,
  532,
  [
   "  job.releaseBusy();\n"
  ]
 ],
 [
  562,
  563,
  [
   "   job.releaseBusy();\n"
  ]
 ],
 [
  769,
  769,
  [
   "// Use the same legacy question text/buttons in a top-layer, job-owned host: the\n",
   "// standard data drawer is hidden in event mode. A later load removes the old prompt.\n",
   "async function askSampleSpacing(text,job){\n",
   " if(!job.isCurrent())return false;\n",
   " const panel=document.createElement('dialog');\n",
   " panel.setAttribute('aria-label',currentLanguage==='ja'?'旧形式のスライス間隔':'Legacy slice spacing');\n",
   " panel.style.maxWidth='min(32rem, 90vw)';\n",
   " panel.style.padding='0';panel.style.border='0';panel.style.borderRadius='10px';\n",
   " const cancel=()=>panel.querySelector('.ws-ask-actions .secondary-button')?.click();\n",
   " const stop=e=>{e.preventDefault();cancel()};\n",
   " document.body.append(panel);\n",
   " try{\n",
   "  panel.showModal();\n",
   "  const answer=askInline(text,{host:panel});\n",
   "  panel.addEventListener('cancel',stop);\n",
   "  job.signal.addEventListener('abort',cancel,{once:true});\n",
   "  if(!job.isCurrent())cancel();\n",
   "  return await answer;\n",
   " }finally{\n",
   "  job.signal.removeEventListener('abort',cancel);\n",
   "  panel.removeEventListener('cancel',stop);\n",
   "  panel.remove();\n",
   " }\n",
   "}\n",
   "\n"
  ]
 ],
 [
  774,
  775,
  [
   " let drop=job?job.acquireBusy():appLoadBusy();\n"
  ]
 ],
 [
  785,
  788,
  [
   "   const request=job?{signal:job.signal,isCurrent,requiredProject:bundle}:undefined;\n",
   "   const match=job&&bundle?await resolveSampleSeries(ct,series,request,async text=>{\n",
   "    if(!isCurrent())return false;\n",
   "    job.releaseBusy();prog.classList.add('is-hidden');\n",
   "    try{return await askSampleSpacing(text,job)}\n",
   "    finally{if(isCurrent()){drop=job.acquireBusy();prog.classList.remove('is-hidden')}}\n",
   "   }):null;\n",
   "   if(!isCurrent())return;\n",
   "   const target=match?.series||ct;\n",
   "   if(job){job.selecting=target;request.match=match}\n",
   "   const selected=await selectSeries(target,request);\n",
   "   if(isCurrent()&&selected!==false)return target;\n"
  ]
 ]
],"15bf7a65b78cd60fac67df1cab6031b8b74021f1"],
 ["vr-view","72d93887de053572351a32449364a885e6b231ad",viewer,[
 [
  24,
  25,
  [
   "import { findSamplePartners, loadSamplePartnerFiles, loadSamplePartnerProject, loadSamplePairs } from './data-load-compare-1242.js?v=compare-1242';\n"
  ]
 ],
 [
  3957,
  3957,
  [
   " if(tutVr){const startupTutorial=tutVr;startupAdd(()=>startupTutorial.dispose())}\n"
  ]
 ],
 [
  4693,
  4693,
  [
   " startupAdd(()=>huLine.dispose());\n"
  ]
 ],
 [
  7625,
  7626,
  [
   "  // Before the queue advances, cancel only an unpublished\n"
  ]
 ],
 [
  7630,
  7631,
  [
   "   if(!k||!source)return;\n"
  ]
 ]
],"ed841266d498af90014572934f0cb8de04560205"],
 ["data-load","c5b944b50a2fe6954b5eeab8549c33cd141f61d2",generated.find(([n])=>n==='data-load-compare-1241.js')[1],[
 [
  0,
  1,
  [
   "// 1242: same public loader objects, with guarded practice project compatibility.\n"
  ]
 ],
 [
  6,
  7,
  [
   " pendingProject, filterLegacyNotes } from './data-load.js?v=20261215-build9022';\n",
   "import { applyGuardedSampleProject } from './apply-project-compare-1242.js?v=compare-1242';\n"
  ]
 ],
 [
  15,
  16,
  [
   "import { compareFingerprints, datasetFingerprint, legacySpacingUpgrade, resolveProjectMatchAsync } from './project-file.js?v=20261215-build9022';\n"
  ]
 ],
 [
  171,
  173,
  [
   "const sampleProjectMismatch=()=>new Error(currentLanguage==='ja'?'練習データとプロジェクトが一致しません':'Practice project does not match this dataset');\n",
   "function bundleFingerprint(expected){\n",
   " const saved=expected?.project?.dataset;\n",
   " if(!saved||pendingProject.value!==expected||!Array.isArray(saved.spacing)||saved.spacing.length!==3||!saved.spacing.every(Number.isFinite))\n",
   "  throw sampleProjectMismatch();\n",
   " return saved;\n",
   "}\n",
   "\n",
   "// Follow the original match order before decoding anything: exact initial series,\n",
   "// exact alternate from this import, then an explicitly confirmed legacy Z for the initial series.\n",
   "export async function resolveSampleSeries(initial,series,job,ask){\n",
   " check(job);\n",
   " const expected=job.requiredProject,saved=bundleFingerprint(expected),fp=datasetFingerprint(initial);\n",
   " if(compareFingerprints(saved,fp).ok)return{series:initial};\n",
   " const match=series.find(s=>s!==initial&&compareFingerprints(saved,datasetFingerprint(s)).ok);\n",
   " if(match)return{series:match};\n",
   " const preaccepted=expected.legacyAccepted!=null&&expected.legacyAccepted===initial.id&&legacySpacingUpgrade(saved,fp);\n",
   " const result=preaccepted?{action:'apply'}:await resolveProjectMatchAsync(saved,fp,ask,currentLanguage);\n",
   " check(job);bundleFingerprint(expected); // a cancelled question cannot act on a subsequent load\n",
   " if(result.action==='cancel')throw new Error(currentLanguage==='ja'?'プロジェクトの適用をキャンセルしました（スライス間隔が保存時と異なります）':'Project not applied (the slice spacing differs from the saved one)');\n",
   " if(result.action!=='apply')throw sampleProjectMismatch();\n",
   " return{series:initial,legacy:expected};\n",
   "}\n",
   "\n"
  ]
 ],
 [
  177,
  180,
  [
   " const saved=bundleFingerprint(expected),allowLegacy=job.match?.series===s&&job.match.legacy===expected;\n",
   " if(!volume||!compareFingerprints(saved,datasetFingerprint(s),{legacyZ:allowLegacy}).ok)\n",
   "  throw sampleProjectMismatch();\n"
  ]
 ],
 [
  184,
  185,
  [
   " await applyGuardedSampleProject(expected,()=>current(job,s));\n"
  ]
 ]
],"db56326b19f0f9b3c3d5df171258f0a1856c7266"],
];
const extra142=[
 [
  "analysis-ops",
  null,
  "// Scoped project restoration for guarded preview sample loads; canonical scene/state/helpers are shared.\nimport { buildAnalysisRunsGroup, ensureAnalysisRoot, volumeAnalysisOverlayActive, syncVolumeAnalysisOverlay } from './analysis-ops.js?v=20261215-build9022';\nimport { activeSeries, sourceVolume, current3DVolume, volume, analysisRegions, setAnalysisFilterSignature, incNextAnalysisRegionId, setNextAnalysisColorIndex } from './state.js?v=20261215-build9022';\nimport { normalizeAnalysisLabel } from './analysis-label.js?v=20261215-build9022';\nimport { normalizeRegionName, normalizeRegionAtlasId, regionNameFromEntry } from './region-name.js?v=20261215-build9022';\nimport { currentFilterSignature } from './source-filters.js?v=20261215-build9022';\nimport { analysisRunsVoxelCount } from './run-length.js?v=20261215-build9022';\nimport { analysisRegionShown } from './segments.js?v=20261215-build9022';\nimport { dispose } from './surface-mesh.js?v=20261215-build9022';\nimport { renderAnalysisResults } from './analysis-results.js?v=20261215-build9022';\nimport { renderAll } from './mpr-render.js?v=20261215-build9022';\nimport { request3DRender } from './scene3d.js?v=20261215-build9022';\nconst regionExtras=r=>{const o={},n=normalizeRegionName(r?.name),a=normalizeRegionAtlasId(r?.atlasId);if(n)o.name=n;if(a!==undefined)o.atlasId=a;return o};\nconst applyRegionExtras=(region,src)=>{Object.assign(region,regionExtras(src))};\nasync function attachProjectRegion(region,v,live){\n if(!live())return;\n if(volumeAnalysisOverlayActive()){request3DRender();return}\n const group=await buildAnalysisRunsGroup(v,region.runsBySlice,region.key,region.id,region.color);\n if(!live()){if(group)dispose(group);return}\n region.meshGroup=group;\n if(group){group.visible=analysisRegionShown(region);ensureAnalysisRoot().add(group)}\n request3DRender();\n}\nexport async function restoreGuardedAnalysisRegions(list,isCurrent,v=current3DVolume||volume){\n if(!v||!list?.length||!isCurrent())return;\n const vox=v.spacing[0]*v.spacing[1]*v.spacing[2],series=activeSeries,registry=analysisRegions,src=sourceVolume||volume;\n const live=()=>isCurrent()&&activeSeries===series&&analysisRegions===registry&&(sourceVolume||volume)===src;\n // the project's filters are already replayed: the results belong to them. Set before the first region goes in: the awaits below let a pending vrl-filters-changed (app.js) run, which clears the list when the signature differs\n setAnalysisFilterSignature(currentFilterSignature());\n for(const e of list){\n  if(!live())return;\n  const voxels=analysisRunsVoxelCount(e.runsBySlice);if(!voxels)continue;\n  const id=incNextAnalysisRegionId(false),region={id,regionId:'r'+id,groupId:e.groupId||null,key:e.key,segmentKeys:e.segmentKeys,runsBySlice:e.runsBySlice,voxels,mm3:voxels*vox,merged:!!e.merged,selected:!!e.selected,focused:false,visible:e.visible!==false,hidden:e.hidden===true,meshGroup:null,color:e.color};\n  {const lb=normalizeAnalysisLabel(e.label);if(lb)region.label=lb}\n  applyRegionExtras(region,{name:regionNameFromEntry(e),atlasId:e.atlasId});\n  region.meshPending=true;registry.push(region);\n  try{await attachProjectRegion(region,v,()=>live()&&registry.includes(region))}\n  finally{region.meshPending=false}\n  if(!live())return;\n }\n // the project's filters are already replayed: the results belong to them\n setAnalysisFilterSignature(currentFilterSignature());\n setNextAnalysisColorIndex(registry.length);\n renderAnalysisResults();syncVolumeAnalysisOverlay();renderAll();request3DRender();\n}\n",
  "3f451fc3926e148dbd8d2db57ed2be785a0719ef"
 ],
 [
  "apply-project",
  null,
  "// Canonical project application, scoped to guarded preview sample loads at the only async boundary.\nimport { filterLegacyNotes, FILTER_PARAM_INPUTS } from './data-load.js?v=20261215-build9022';\nimport { setAtlasProvenance } from './analysis-ops.js?v=20261215-build9022';\nimport { restoreGuardedAnalysisRegions } from './analysis-ops-compare-1242.js?v=compare-1242';\nimport { activeSeries, volume, threeRenderMode, sceneState, sourceVolume } from './state.js?v=20261215-build9022';\nimport { resetFilterBtn, wc, ww, surfaceSmoothEnabled, surfaceSmoothStrength, planes } from './ui-shell.js?v=20261215-build9022';\nimport { loadProjectComments } from './comments.js?v=20261215-build9022';\nimport { normalizeAnalysisLabel } from './analysis-label.js?v=20261215-build9022';\nimport { loadProjectMeasurements } from './measurements.js?v=20261215-build9022';\nimport { datasetFingerprint, decodeRuns } from './project-file.js?v=20261215-build9022';\nimport { SEGMENT_PRESET_ORDER, segmentState, segmentEditState, segmentEditGen, segmentExclusive, commitExclusiveRanges, segmentShadeRanges, clearSegmentShadeRanges } from './segments.js?v=20261215-build9022';\nimport { shadeRangesFromProject } from './cap-shade.js?v=20261215-build9022';\nimport { materialKey } from './lighting.js?v=20261215-build9022';\nimport { FILTER_CATALOG_ORDER, addFilter, applyVolumeAfterFilterRebuild, setFilterUnitControl } from './filter-pipeline.js?v=20261215-build9022';\nimport { sourceRangeFromMetadata } from './dicom.js?v=20261215-build9022';\nimport { FILTER_UNITS, filterLegacyRange, resolveFilterParams } from './filter-units.js?v=20261215-build9022';\nimport { smoothingSync } from './settings.js?v=20261215-build9022';\nimport { setControlValue, applyCtRangeMode, removeSegmentPreset, addSegmentPreset, segmentControl, setControlChecked, clearAnalysisHighlight, scheduleSegment3D, updateSegmentOutputs, renderSegmentPresets } from './segment-ui.js?v=20261215-build9022';\nimport { syncGpuVolumeEdits, gpuVolumeApplied } from './gpu-volume-data.js?v=20261215-build9022';\nimport { renderAll } from './mpr-render.js?v=20261215-build9022';\nimport { updateAnalysisEditorControls } from './edit-tools.js?v=20261215-build9022';\nimport { surfaceEditsPending } from './rebuild-3d.js?v=20261215-build9022';\nimport { currentFilterSignature } from './source-filters.js?v=20261215-build9022';\nimport { updateVolumeFilterBadge } from './three-status.js?v=20261215-build9022';\nimport { regionNameFromEntry, normalizeRegionAtlasId } from './region-name.js?v=20261215-build9022';\nimport { CHILD_PARENT_KEYS, childSrcFromEntry } from './child-segments.js?v=20261215-build9022';\nimport { installChildSegments } from './child-segments-ui.js?v=20261215-build9022';\nexport async function applyGuardedSampleProject({project,files},isCurrent){\n if(!isCurrent())return;\n filterLegacyNotes.value=[];\n // validate and decode edits first, so a broken file changes nothing\n const dims={slices:activeSeries.slices.length,columns:activeSeries.columns,rows:activeSeries.rows},edits={};\n for(const[key,entry]of Object.entries(project.edits||{})){\n  if(!SEGMENT_PRESET_ORDER.includes(key))continue;edits[key]={};\n  for(const kind of['keep','exclude'])if(entry?.[kind]){const bytes=files[entry[kind]];if(!bytes)throw new Error('missing '+entry[kind]);edits[key][kind]=decodeRuns(bytes,dims)}\n }\n // analysis results (projects before 408 have none)\n const analysis=[],childSrcs=[];\n // the child segments of the tree come ONLY from project.treeSegments (their own array: the analysis regions below load exactly as before)\n for(const e of project.treeSegments||[]){\n  if(!e||!CHILD_PARENT_KEYS.includes(e.parentKey))continue;const bytes=files[e.runs];if(!bytes)throw new Error('missing '+e.runs);\n  childSrcs.push(childSrcFromEntry(e,decodeRuns(bytes,dims)));\n }\n for(const e of project.analysis?.regions||[]){\n  const keys=(e.segmentKeys||[]).filter(k=>SEGMENT_PRESET_ORDER.includes(k));if(!keys.length)continue;\n  const bytes=files[e.runs];if(!bytes)throw new Error('missing '+e.runs);\n  analysis.push({key:e.key,segmentKeys:keys,color:Number(e.color),visible:e.visible!==false,hidden:e.hidden===true,selected:e.selected===true,merged:!!e.merged,groupId:e.groupId||null,label:normalizeAnalysisLabel(e.label)||undefined,name:regionNameFromEntry(e)||undefined,atlasId:normalizeRegionAtlasId(e.atlasId),runsBySlice:decodeRuns(bytes,dims)}); // the pinned label (projects before 523 have none)\n }\n setAtlasProvenance(project.atlasProvenance);\n // filters (replayed through the filter controls)\n resetFilterBtn.click();\n const legacyRange=filterLegacyRange(!!activeSeries.sourceBacked,sourceRangeFromMetadata(activeSeries.slices),{min:sourceVolume?.min,max:sourceVolume?.max});\n for(const{key,params}of project.filters?.order||[]){\n  if(!FILTER_CATALOG_ORDER.includes(key))continue;addFilter(key);\n  // the HU parameters are set from resolveFilterParams below; a saved HU value is used as it is, an older project (only the\n  // old strength / ratio parameters, which have no control any more) gets old parameter x the range the old code used\n  for(const[name,value]of Object.entries(params||{}))if(!(name in (FILTER_UNITS[key]?.params||{})))setControlValue(FILTER_PARAM_INPUTS[key]?.[name],value);\n  const r=resolveFilterParams(key,params,legacyRange);\n  for(const[name,value]of Object.entries(r.values))setFilterUnitControl(key,name,value);\n  for(const d of r.derived)filterLegacyNotes.value.push({key,...d});\n }\n // display\n const display=project.display||{};\n if(display.ctRangeMode)applyCtRangeMode(display.ctRangeMode);\n setControlValue(wc,display.windowCenter);setControlValue(ww,display.windowWidth);\n // segments;: projects saved before 438 have no overlap rule: they keep overlaps ('off'), so their results stay\n const so=project.segmentOptions||{};segmentExclusive.mode=['off','priority'].includes(so.exclusive)?so.exclusive:'off';\n if(Array.isArray(so.order)&&so.order.length)segmentExclusive.order=[...so.order.filter(k=>SEGMENT_PRESET_ORDER.includes(k)),...['bone','fat','soft','lung','contrast'].filter(k=>!so.order.includes(k))];\n renderSegmentPresets();\n for(const key of SEGMENT_PRESET_ORDER){\n  const g=project.segments?.[key];\n  setControlValue(segmentControl('material',key),materialKey(g?.material)); // also for inactive / missing segments; projects saved before 620 have no material: standard\n  if(!g)continue;\n  if(!g.active){if(segmentState[key].active)removeSegmentPreset(key);continue}\n  if(!segmentState[key].active)addSegmentPreset(key);\n  setControlValue(segmentControl('color',key),g.color);\n  // the range sliders follow the data's window (ctRangeMode 'auto' narrows them around the current value; a source-backed series, now every series, has the metadata window): widen them to hold the saved range first, or the slider clamps the shown value\n  for(const kind of ['min','max']){const el=segmentControl(kind,key);if(!el)continue;for(const x of [+g.min,+g.max])if(Number.isFinite(x)){if(x<+el.min)el.min=String(Math.floor(x));if(x>+el.max)el.max=String(Math.ceil(x))}}\n  setControlValue(segmentControl('max',key),g.max);setControlValue(segmentControl('min',key),g.min);setControlValue(segmentControl('max',key),g.max);\n  setControlValue(segmentControl('opacity',key),g.opacity);setControlValue(segmentControl('opening',key),g.opening);\n  setControlValue(segmentControl('closing',key),g.closing);setControlValue(segmentControl('min-component',key),g.minComponent);\n  setControlValue(segmentControl('surface-mm',key),g.surfaceMm??0);setControlValue(segmentControl('thickness-mm',key),g.thicknessMm??0);\n  setControlChecked(segmentControl('hole-fill',key),g.holeFill);setControlChecked(segmentControl('enabled',key),g.enabled);\n  // the saved range exactly: the slider snaps a value to its step grid, which moves with the slider's\n  // range, so each save → load moved a range by a step (measured on main: fat −249…82 → −245…86 → −241…90)\n  if(Number.isFinite(+g.min)&&Number.isFinite(+g.max)){const s=segmentState[key];s.userMin=+g.min;s.userMax=+g.max}\n }\n commitExclusiveRanges();for(const key of SEGMENT_PRESET_ORDER)updateSegmentOutputs(key);\n // the saved cut-face shading ranges replace whatever was set (a project without the field: every segment follows its own range)\n clearSegmentShadeRanges();Object.assign(segmentShadeRanges,shadeRangesFromProject(project.shadeRanges,SEGMENT_PRESET_ORDER));\n // surface smoothing\n if(project.surfaceSmoothing){smoothingSync.busy=true;try{setControlChecked(surfaceSmoothEnabled,project.surfaceSmoothing.enabled);setControlValue(surfaceSmoothStrength,project.surfaceSmoothing.strength)}finally{smoothingSync.busy=false}}\n // 3D edits (voxel masks at original resolution)\n for(const key of SEGMENT_PRESET_ORDER){\n  const st=segmentEditState[key],e=edits[key]||{};\n  st.keepRuns=e.keep||null;st.excludeRuns=e.exclude||null;st.cutRuns=null;st.finalRuns=null;st.undo=[];st.redo=[];st.revision++;\n  segmentEditGen[key]=(segmentEditGen[key]|0)+1;\n }\n // the restored edits make their segments voxel takers: the segments below follow\n commitExclusiveRanges();\n if(threeRenderMode==='volume'&&sceneState?.medicalVolume?.active){syncGpuVolumeEdits(sourceVolume||volume);for(const key of SEGMENT_PRESET_ORDER){const st=segmentEditState[key];if(st.keepRuns||st.excludeRuns||st.surfaceGroup)surfaceEditsPending.add(key)}}\n // position comments: just stored (no view is moved)\n let commentIdMap={};\n if(Array.isArray(project.comments))commentIdMap=loadProjectComments(project.comments,datasetFingerprint(activeSeries)); // merged, never replaced (unsaved / other-series comments stay)\n // distances (after the points: entries whose points are missing are dropped; the other fields are never touched)\n if(Array.isArray(project.measurements))loadProjectMeasurements(project.measurements,commentIdMap);\n // slice positions\n for(const[p,idx]of Object.entries(display.slices||{}))if(planes[p]&&Number.isFinite(+idx))planes[p].slider.value=String(Math.max(0,Math.min(+planes[p].slider.max,+idx)));\n // 3D: projects without the flag (saved before) count as applied\n const applied=project.threeD?.filtersApplied??!!(project.filters?.order||[]).length;\n if(applied&&currentFilterSignature()&&(sourceVolume||volume)?.sourceBacked){\n  gpuVolumeApplied.seriesId=(sourceVolume||volume)?.series?.id??null;gpuVolumeApplied.signature=currentFilterSignature();\n  applyVolumeAfterFilterRebuild.value=true; // see rebuildActiveFilters\n }\n clearAnalysisHighlight();renderAll();scheduleSegment3D();updateAnalysisEditorControls();updateVolumeFilterBadge();\n installChildSegments(childSrcs); // (child-segments-ui.js: the list is replaced, the parents are rebuilt without them, the rows / surfaces follow)\n if(analysis.length&&isCurrent())await restoreGuardedAnalysisRegions(analysis,isCurrent);\n}\n",
  "f8d00737ba4f40ed41b7007fd1ebccbfc5a22df0"
 ]
];

const files142=compare142.map(([n,prior,fallback,changes,expected])=>[
 n+'-compare-1242.js',pin(applyLineEdits(mode==='--emit'?read(join(site,n+'-compare-1241.js'),prior):pin(fallback,prior),changes),expected)
]);
for(const [n,prior,changes,expected] of extra142)files142.push([
 n+'-compare-1242.js',pin(prior?applyLineEdits(read(join(mode==='--emit'?site:'docs',n+'.js'),prior),changes):changes,expected)
]);
const changes143=[
 [
  "app",
  "15bf7a65b78cd60fac67df1cab6031b8b74021f1",
  [
   [
    409,
    410,
    [
     "{const vrModule=()=>import('./vr-view-compare-1243.js?v=compare-1243');\n"
    ]
   ]
  ],
  "ce4785b736fa6488f3a64491eed976df9c6a64fc"
 ],
 [
  "vr-view",
  "ed841266d498af90014572934f0cb8de04560205",
  [
   [
    63,
    64,
    [
     "import { NORM_LONG, physicalExtentsMm, longestMm, realMagnification, realHolderScale, startHolderScale, tutorialHolderScale, smallForTutorial, TUT_VOLUME_FWD, TUT_VOLUME_DOWN, magnificationText, createScaleTag, clampScale, pinchScale, scaleLimits, oversizeNote, planeFrameLocalScale, planeTagLocalScale, scaleLineText, scalePosOf, posToScale, scaleStep, viewTabScaleLayout } from './vr-real-scale-compare-1243.js?v=compare-1243';\n"
    ]
   ],
   [
    4167,
    4168,
    [
     " // The only samples with a measured zoom threshold. State is never saved.\n",
     " const zoomScoped=()=>globalThis.__vrlOpenSample==='sample3'||globalThis.__vrlOpenSample==='mouse-head-anatomy';\n",
     " let zoomConsent=null,zoomWarning=false,zoomWaitRelease=false;\n",
     " const zoomExtended=()=>zoomScoped()&&zoomConsent===globalThis.__vrlOpenSample;\n",
     " const zoomLimit=()=>zoomScoped()?(zoomExtended()?0.30:0.125):undefined;\n",
     " const zoomClamp=(s,lm=realLongMm())=>clampScale(s,lm,zoomLimit());\n",
     " const stopZoomInput=()=>{\n",
     "  if(grabbing.size)zoomWaitRelease=true;\n",
     "  twoHand=null;dragging=null;\n",
     "  for(const c of controllers)c.userData.menuHold=null;\n",
     " };\n",
     " const requestZoomOverride=()=>{if(!zoomScoped()||zoomExtended())return;stopZoomInput();zoomWarning=true};\n",
     " const acceptZoomOverride=()=>{\n",
     "  if(!zoomWarning||!zoomScoped()||zoomExtended())return;\n",
     "  zoomWarning=false;stopZoomInput();zoomConsent=globalThis.__vrlOpenSample; // no size write on acceptance\n",
     " };\n",
     " const restoreZoomLimit=()=>{\n",
     "  if(!zoomExtended())return;\n",
     "  stopZoomInput();zoomConsent=null;holder.scale.setScalar(zoomClamp(holder.scale.x));\n",
     " };\n",
     " const setRealSize=()=>{const s=realHolderScale(realLongMm());if(!s)return;holder.scale.setScalar(zoomClamp(s));if(twoHand){twoHand.s0=s;twoHand.d0=Math.max(handDist(),1e-3)}};\n"
    ]
   ],
   [
    4170,
    4171,
    [
     " const scaleSlide=pos=>{if(zoomWaitRelease&&zoomScoped())return;const lm=realLongMm(),max=zoomLimit();if(scaleLimits(lm,max).locked)return;const s=posToScale(pos,lm,max);holder.scale.setScalar(s);if(twoHand){twoHand.s0=s;twoHand.d0=Math.max(handDist(),1e-3)}};\n"
    ]
   ],
   [
    4173,
    4174,
    [
     " const scaleNudge=(dir,steps=1)=>{if(zoomWaitRelease&&zoomScoped())return;const lm=realLongMm(),max=zoomLimit();if(scaleLimits(lm,max).locked)return;const s=scaleStep(holder.scale.x,dir,lm,steps,max);holder.scale.setScalar(s);if(twoHand){twoHand.s0=s;twoHand.d0=Math.max(handDist(),1e-3)}}; // the − / ＋ of the 拡大率: ×1/1.1, ×1.1 per press (held: one step per repeat of value-step.js), clamped to the limits; locked: nothing. Re-bases a running pinch like scaleSlide\n"
    ]
   ],
   [
    4175,
    4176,
    [
     " const scaleView=()=>{const lm=realLongMm(),max=zoomLimit(),lim=scaleLimits(lm,max),m=realMagnification(holder.scale.x,lm);return{pos:scalePosOf(holder.scale.x,lm,max),text:lim.locked?L.realSizeNo:magnificationText(m,language),locked:lim.locked}};\n"
    ]
   ],
   [
    4229,
    4230,
    [
     " const setMenuOpen=open=>{if(open)emit('menu-open');else{zoomWarning=false;emit('menu-close')}ui.open=open;menu.mesh.visible=open;if(open){placeMenuNow();ui.probeOnOpen=true}menu.refresh()}; // the 詳細 numbers are measured on the next frame after opening (not measured while closed)\n"
    ]
   ],
   [
    4231,
    4232,
    [
     "  holder.position.copy(head).addScaledVector(headFwd,tut?TUT_VOLUME_FWD:VOLUME_FWD).add(new THREE.Vector3(0,-(tut?TUT_VOLUME_DOWN:VOLUME_DOWN),0));holder.quaternion.identity();holder.scale.setScalar(zoomClamp(tut?tutorialHolderScale(realLongMm(),vrInitialScaleOf(TUT_SAMPLE)):startHolderScale(realLongMm(),baseScale,vrInitialScaleOf(globalThis.__vrlOpenSample))));if(pair?.on){holder.position.x-=holder.scale.x*pair.delta[0]/2;pairAnchorReset()}}; // stage 3: with a partner the PAIR is put in front: the middle of the two boxes (the holder's origin is the primary's centre, the partner is delta along x) // the open dataset's sample.json vrInitialScale (Lv0 bone: 4), x1 without one //: starts at 1x (real size); oversize: fitted to 0.30 m; unknown size: the old default fit\n"
    ]
   ],
   [
    4248,
    4249,
    [
     "   if(plan.scale&&!zoomWaitRelease)twoHand={d0:Math.max(handDist(),1e-3),s0:holder.scale.x,sg:holder.scale.x}; // two hands on the SAME dataset: the one magnification of the pair (real size) changes\n"
    ]
   ],
   [
    4254,
    4255,
    [
     "  else if(grabbing.size===2&&!zoomWaitRelease)twoHand={d0:Math.max(handDist(),1e-3),s0:holder.scale.x,sg:holder.scale.x};\n"
    ]
   ],
   [
    5637,
    5638,
    [
     "  if(bench.active||!mesh||zoomScoped())return;\n"
    ]
   ],
   [
    5650,
    5651,
    [
     "  bringVolumeFront();holder.scale.setScalar(zoomScoped()?zoomClamp(ph.s/3.3):ph.s/3.3);bench.noSection=!ph.sec;\n"
    ]
   ],
   [
    5689,
    5690,
    [
     "   info:()=>{if(!mesh||!material||zoomScoped())return null;const lim=scaleLimits(lm());return{maxMag:lim.max/s1(),locked:lim.locked}},\n"
    ]
   ],
   [
    5691,
    5692,
    [
     "   set:(mag,close)=>{if(zoomScoped())return;holder.scale.setScalar(clampScale(s1()*mag,lm()));if(close){readHead();holder.position.copy(head).addScaledVector(headFwd,0.75*holder.scale.x*NORM_LONG)}}, // close-up: the longest side 0.75 x its length in front of the eyes (about 60 degrees of view)\n"
    ]
   ],
   [
    5718,
    5718,
    [
     "  const zoomButton=(x,y,width)=>btn(x,y,width,zoomExtended()?(ja?'通常上限に戻す':'Restore limit'):(ja?'30 cmまで拡大…':'Allow 30 cm…'),false,zoomExtended()?restoreZoomLimit:requestZoomOverride,{size:width<220?20:26});\n",
     "  const zoomStatus=()=>zoomExtended()?(ja?'今回の上限 30 cm':'This session: 30 cm'):(ja?'通常上限 12.5 cm':'Normal limit: 12.5 cm');\n",
     "  if(zoomWarning&&!zoomScoped())zoomWarning=false;\n",
     "  if(zoomWarning){\n",
     "   label(X,120,ja?'拡大上限を広げますか？':'Allow a larger size?',{bold:true,size:39,color:'#fff'});\n",
     "   label(X,218,ja?'大きく表示すると、ちらつき・ノイズが出たり、':'Larger sizes can cause flicker, visual noise',{size:31,color:'#ffd27a'});\n",
     "   label(X,267,ja?'動作が重くなったりすることがあります。':'or slower movement.',{size:31,color:'#ffd27a'});\n",
     "   label(X,343,ja?'許可しても現在のサイズは変わりません。':'Allowing this will not change the current size.',{size:28,color:'#cfe3f0'});\n",
     "   btn(X,405,410,ja?'12.5 cmのまま':'Keep 12.5 cm',false,()=>{zoomWarning=false},{size:29});\n",
     "   btn(470,405,510,ja?'今回だけ30 cmまで許可':'Allow up to 30 cm this time',false,acceptZoomOverride,{size:28});\n",
     "   btn(MENU_W-X-260,MENU_H-110,260,L.exit,true,requestNormalExit,{color:'#b33'});\n",
     "   return w;\n",
     "  }\n"
    ]
   ],
   [
    5763,
    5765,
    [
     "    if(it.type==='label')label(it.x,it.y,it.text,{bold:it.bold,size:it.size,color:it.color,maxW:zoomScoped()&&(it.id==='scale:text'||it.id==='scale:name')?174:it.maxW});\n",
     "    else if(it.id==='scale'){\n",
     "     w.push({...it,set:scaleSlide});\n",
     "     if(zoomScoped()){label(230,it.y+22,zoomStatus(),{size:17,maxW:194,color:'#ffd27a'});zoomButton(230,it.y+28,188);const b=w.at(-1);b.h=42}\n",
     "    } // 拡大率\n"
    ]
   ],
   [
    5815,
    5818,
    [
     "   const zoomRowOffset=zoomScoped()?80:0;\n",
     "   choice(yb-400-zoomRowOffset,L.helpT,L.helpModes.map((t,i)=>({label:t,value:i})),settings.help|0,v=>{settings.help=v;saveSettings(settings);if(v===1)helpMoving=true});\n",
     "   const vs=viewTabScaleLayout(yb-zoomRowOffset,MENU_W,X);\n",
     "   {const hy=yb-480-zoomRowOffset;btn(X,hy,230,L.hist,hist.isOpen,()=>setHistOpen(!hist.isOpen),{size:28}); // the board counts the VR data itself (フィルター後 / 元の値 no longer apply to it)\n"
    ]
   ],
   [
    5820,
    5821,
    [
     "   {const sv=scaleView(),lk=sv.locked;label(vs.label.x,vs.label.y,L.scaleL);label(vs.text.x,vs.text.y,sv.text,{size:24,maxW:vs.text.maxW,color:lk?'#6b7885':'#cfe3f0'});w.push({type:'slider',x:vs.slider.x,y:vs.slider.y,w:vs.slider.w,h:vs.slider.h,value:sv.pos,text:'',knob:KNOB_GRAB_PX,set:scaleSlide,...(lk?{disabled:true}:{})});\n"
    ]
   ],
   [
    5824,
    5824,
    [
     "   if(zoomScoped()){label(X,yb-275,zoomStatus(),{size:28,color:'#ffd27a'});zoomButton(340,yb-320,350)}\n"
    ]
   ],
   [
    5904,
    5905,
    [
     "   btn(X,y0+640,460,zoomScoped()?(ja?'拡大を伴うベンチは対象外':'Zoom benchmark unavailable'):L.bench,bench.active,()=>startBench(),{size:zoomScoped()?22:28,disabled:zoomScoped()});btn(X+480,y0+640,440,L.anBench,anBench.active,()=>startAnBench(),{size:28});if(ui.benchLine)label(X,y0+740,ui.benchLine,{size:26,color:'#9fb3c3'});label(X,y0+780,L.benchHelp,{size:22,color:'#9fb3c3'});\n"
    ]
   ],
   [
    6363,
    6364,
    [
     "   if(!zoomScoped()&&oversizeNote(realLongMm(),language))flashMsg(ja?'30cm超のため30cmに縮小・固定（拡大縮小不可）':'Over 30 cm: fitted to 30 cm, locked',12000);ui.placeLine=(ja?'初期配置: 姿勢取得 フレーム ':'placed: pose at frame ')+poseAt+(ja?' / 配置 フレーム ':' / placed at frame ')+frameNo+(ja?' / 頭の高さ ':' / head height ')+head.y.toFixed(2)+' m';if(ui.tab===4)menu.refresh()}\n"
    ]
   ],
   [
    6382,
    6383,
    [
     "  if(zoomWaitRelease&&!grabbing.size)zoomWaitRelease=false;\n",
     "  if(twoHand&&!zoomWaitRelease&&!zoomWarning)holder.scale.setScalar(pinchScale(twoHand.s0,twoHand.d0,handDist(),realLongMm(),zoomLimit()));\n"
    ]
   ],
   [
    6387,
    6389,
    [
     "  {const lm=realLongMm(),max=zoomLimit(),lim=scaleLimits(lm,max);\n",
     "   if(max!==undefined||(lm>0&&!bench.active&&!anBench.active)){const cs=clampScale(holder.scale.x,lm,max);if(cs!==holder.scale.x)holder.scale.setScalar(cs)} // initial placement, restored or any other out-of-range scale\n"
    ]
   ],
   [
    6390,
    6392,
    [
     "   if(scaleTag.mesh.visible){scaleTag.setText(magnificationText(realMagnification(holder.scale.x,lm),language)+(lim.locked?'\\n'+(ja?((max||0.30)*100)+' cmに縮小・固定':'fitted to '+((max||0.30)*100)+' cm, locked'):''));readHead();scaleTag.place(holder,vrHalfExt,head);scaleTag.setOcclusion(occlusionGpu(),GHOST_ALPHA)}\n",
     "   if(ui.open&&(ui.tab===10||ui.tab===0)){const k=holder.scale.x+'|'+lm+'|'+lim.locked+'|'+max,now=performance.now();if(k!==scaleMenuKey&&now-scaleMenuAt>90){scaleMenuKey=k;scaleMenuAt=now;menu.refresh()}}} // the 拡大率 slider (knob and text) follows a scale changed by the pinch, 実寸, 正面に戻す or a data switch // the tag follows 「ラベルの隠れ方」: 実際に隠す = hidden behind the volume (faint ghost), 薄くする = on top as before\n"
    ]
   ],
   [
    7261,
    7261,
    [
     "   if(zoomScoped())holder.scale.setScalar(zoomClamp(holder.scale.x));\n"
    ]
   ],
   [
    9161,
    9161,
    [
     "   if(zoomScoped()){stopZoomInput();zoomConsent=null;zoomWarning=false}\n"
    ]
   ],
   [
    9238,
    9238,
    [
     "   zoomConsent=null;zoomWarning=false;\n"
    ]
   ]
  ],
  "c0f675f864cf1bf8cf9baa05cd0a759defb6a158"
 ]
];
const scale143=[
 "5e5f492f1c1c30f2952bf4c3128847f39d7424b6",
 [
  [
   36,
   37,
   [
    "export function scaleLimits(longMm, maxM) {\n",
    "  // Only a scoped preview passes an override; preserve normal unknown-size and oversize behavior.\n",
    "  if(maxM>0&&maxM<=MAX_LONG_M){\n",
    "    const max=maxM/NORM_LONG;\n",
    "    if(!(longMm>0))return {min:Math.min(FALLBACK_MIN,max),max,locked:false};\n",
    "    const min=Math.min(realScaleOf(longMm),max);\n",
    "    return {min,max,locked:min===max};\n",
    "  }\n"
   ]
  ],
  [
   42,
   44,
   [
    "export function clampScale(s, longMm, maxM) {\n",
    "  const l = scaleLimits(longMm, maxM);\n"
   ]
  ],
  [
   79,
   81,
   [
    "export function pinchScale(s0, d0, d, longMm, maxM) {\n",
    "  const l = scaleLimits(longMm, maxM);\n"
   ]
  ],
  [
   82,
   83,
   [
    "  return clampScale(s0 * d / Math.max(d0, 1e-3), longMm, maxM);\n"
   ]
  ],
  [
   88,
   90,
   [
    "export function scalePosOf(s, longMm, maxM) {\n",
    "  const l = scaleLimits(longMm, maxM);\n"
   ]
  ],
  [
   93,
   95,
   [
    "export function posToScale(pos, longMm, maxM) {\n",
    "  const l = scaleLimits(longMm, maxM);\n"
   ]
  ],
  [
   99,
   100,
   [
    "  return clampScale(l.min * Math.pow(l.max / l.min, p), longMm, maxM);\n"
   ]
  ],
  [
   108,
   111,
   [
    "export function scaleStep(s, dir, longMm, steps = 1, maxM) { // steps: how many 1.1 steps at once (1 for a press and for every repeat of a hold)\n",
    "  const l = scaleLimits(longMm, maxM);\n",
    "  if (l.locked || !(s > 0)) return clampScale(s, longMm, maxM);\n"
   ]
  ],
  [
   112,
   113,
   [
    "  return clampScale(s * Math.pow(SCALE_STEP, d * n), longMm, maxM);\n"
   ]
  ]
 ],
 "f6c8770256403af152aa284b5be3697edd3a70de"
];

const files143=changes143.map(([n,prior,changes,expected])=>{
 const before=n+'-compare-1242.js';
 return [n+'-compare-1243.js',pin(applyLineEdits(mode==='--emit'?read(join(site,before),prior):pin(files142.find(([f])=>f===before)[1],prior),changes),expected)];
});
files143.push(['vr-real-scale-compare-1243.js',pin(applyLineEdits(read(join(mode==='--emit'?site:'docs','vr-real-scale.js'),scale143[0]),scale143[1]),scale143[2])]);
const changes144=[
 [
  "app",
  "ce4785b736fa6488f3a64491eed976df9c6a64fc",
  [
   [
    409,
    410,
    [
     "{const vrModule=()=>import('./vr-view-compare-1244.js?v=compare-1244');\n"
    ]
   ]
  ],
  "1b1d756baf30a758f77a9e29472890b040dbb832"
 ],
 [
  "vr-view",
  "c0f675f864cf1bf8cf9baa05cd0a759defb6a158",
  [
   [
    4097,
    4098,
    [
     " const partCutVis=()=>{invalidateZoomWarning();partResetHeldTrack();if(document.visibilityState==='hidden'||session?.visibilityState==='hidden')partCutEnd()};\n"
    ]
   ],
   [
    4169,
    4170,
    [
     " let zoomConsent=null,zoomWarning=0,zoomWaitRelease=false,zoomMainDraw=false,zoomWarningDrawn=false;\n",
     " const zoomSelectHeld=new Set(),zoomSqueezeHeld=new Set();\n",
     " const zoomInputsNeutral=(except=null)=>{\n",
     "  if(grabbing.size||zoomSqueezeHeld.size)return false;\n",
     "  for(const c of controllers){\n",
     "   if(c===except)continue;\n",
     "   const hs=c.userData.hs;\n",
     "   if(isHand(c.userData.source)){if(hs?.pinch?.pressed||hs?.pinch?.pinched||hs?.grab?.active)return false}\n",
     "   else if(zoomSelectHeld.has(c))return false;\n",
     "  }\n",
     "  return true;\n",
     " };\n"
    ]
   ],
   [
    4178,
    4179,
    [
     " const requestZoomOverride=()=>{if(!zoomScoped()||zoomExtended())return;stopZoomInput();zoomWarning=1};\n"
    ]
   ],
   [
    4180,
    4182,
    [
     "  if(zoomWarning!==2||session.visibilityState!=='visible'||!zoomScoped()||zoomExtended())return;\n",
     "  zoomWarning=0;stopZoomInput();zoomWaitRelease=true;zoomConsent=globalThis.__vrlOpenSample; // no size write on acceptance\n",
     " };\n",
     " // Only a draw of this board in the main XR scene can qualify. No-pose,\n",
     " // hidden and offscreen draws cannot arm confirmation.\n",
     " menu.mesh.onAfterRender=()=>{if(zoomMainDraw&&zoomWarning===1)zoomWarningDrawn=true};\n",
     " const invalidateZoomWarning=()=>{if(zoomWarning===2){zoomWarning=1;menu.refresh()}};\n",
     " const zoomWarningSubmitted=()=>{\n",
     "  if(zoomWarning!==1||!zoomWarningDrawn||session.visibilityState!=='visible'||!ui.open||!menu.mesh.visible||!zoomInputsNeutral())return;\n",
     "  zoomWarning=2;menu.refresh();\n"
    ]
   ],
   [
    5263,
    5263,
    [
     "   zoomSelectHeld.delete(c);zoomSqueezeHeld.delete(c);\n"
    ]
   ],
   [
    5279,
    5280,
    [
     "   zoomSqueezeHeld.add(c);gripStart(c);\n"
    ]
   ],
   [
    5283,
    5284,
    [
     "   zoomSqueezeHeld.delete(c);gripEnd(c);\n"
    ]
   ],
   [
    5290,
    5290,
    [
     "   const handZoomPress=isHand(c.userData.source),freshZoomPress=handZoomPress||!zoomSelectHeld.has(c);if(!handZoomPress)zoomSelectHeld.add(c);\n"
    ]
   ],
   [
    5292,
    5293,
    [
     "   if(h){const i=menu.hit(h.uv);if(i<0)return;const w=menu.widget(i);if(w.zoomConfirm&&(!freshZoomPress||!zoomInputsNeutral(c)))return;if(w.zoomControl&&zoomWaitRelease)return;if(w.set){dragging={c,i};if(!menu.beginDrag(i,h.uv))menu.drag(i,h.uv)}else{menu.press(i);if(w.hold){const st=createStepHold();st.press(performance.now());c.userData.menuHold={i,st}}}pulse(c);return} // a ＋ / − of a data-value slider (hold: set by the menu) repeats while it is held (value-step.js)\n"
    ]
   ],
   [
    5330,
    5330,
    [
     "   zoomSelectHeld.delete(c);\n"
    ]
   ],
   [
    5640,
    5641,
    [
     " const startAnBench=()=>{if(anBench.active||bench.active||selfCheck.active||ui.swapBusy||!mesh)return;anBench.results=[];anBench.i=-1;anBench.active=true;anBenchNext()};\n"
    ]
   ],
   [
    5657,
    5658,
    [
     "  if(bench.active||anBench.active||selfCheck.active||ui.swapBusy||!mesh||zoomScoped())return;\n"
    ]
   ],
   [
    5663,
    5664,
    [
     "  bench.tempPlane=planes.length<MAX_PLANES?addPlane(null,planes.length===0):null;bench.plane=bench.tempPlane||planes[0];if(!bench.plane)return;bench.planeBase=bench.plane.obj.position.clone();bench.noSection=false;bench.t0=performance.now();\n"
    ]
   ],
   [
    5685,
    5687,
    [
     " const finishBench=(report=true)=>{\n",
     "  const sv=bench.saved;if(!bench.active||!sv)return;bench.saved=null;bench.active=false;bench.noSection=false;if(bench.plane&&!bench.tempPlane)bench.plane.obj.position.copy(bench.planeBase);if(bench.tempPlane){if(planes.includes(bench.tempPlane))removePlane(bench.tempPlane);bench.tempPlane=null}bench.plane=null;\n"
    ]
   ],
   [
    5688,
    5689,
    [
     "  holder.position.copy(sv.pos);holder.quaternion.copy(sv.quat);holder.scale.setScalar(zoomScoped()?zoomClamp(sv.scale):sv.scale);\n",
     "  if(!report){bench.results.length=0;ui.benchLine='';return}\n"
    ]
   ],
   [
    5706,
    5707,
    [
     "  begin:()=>{endAllDrags();const sv={pos:holder.position.clone(),quat:holder.quaternion.clone(),scale:holder.scale.x,sm:{...segMode}};bringVolumeFront();return()=>{holder.position.copy(sv.pos);holder.quaternion.copy(sv.quat);holder.scale.setScalar(zoomScoped()?zoomClamp(sv.scale):sv.scale);Object.assign(segMode,sv.sm)}},\n"
    ]
   ],
   [
    5712,
    5713,
    [
     "   end:()=>{if(sv){holder.position.copy(sv.pos);holder.scale.setScalar(zoomScoped()?zoomClamp(sv.scale):sv.scale);sv=null}}}})(),\n"
    ]
   ],
   [
    5747,
    5748,
    [
     "   btn(470,405,510,ja?'今回だけ30 cmまで許可':'Allow up to 30 cm this time',false,acceptZoomOverride,{size:28,disabled:zoomWarning!==2,zoomConfirm:true});\n",
     "   if(zoomWarning!==2)label(X,535,ja?'手を離すと許可を選べます。':'Release the controls to enable confirmation.',{size:26,color:'#cfe3f0'});\n"
    ]
   ],
   [
    5798,
    5799,
    [
     "     w.push({...it,zoomControl:zoomScoped(),set:scaleSlide});\n"
    ]
   ],
   [
    5801,
    5803,
    [
     "    else if(it.id==='scale:minus')w.push({...it,zoomControl:zoomScoped(),...scaleHold(-1)}); // × 1 / 1.1 (hold: repeats)\n",
     "    else if(it.id==='scale:plus')w.push({...it,zoomControl:zoomScoped(),...scaleHold(1)}); // × 1.1\n"
    ]
   ],
   [
    5857,
    5859,
    [
     "   {const sv=scaleView(),lk=sv.locked;label(vs.label.x,vs.label.y,L.scaleL);label(vs.text.x,vs.text.y,sv.text,{size:24,maxW:vs.text.maxW,color:lk?'#6b7885':'#cfe3f0'});w.push({type:'slider',x:vs.slider.x,y:vs.slider.y,w:vs.slider.w,h:vs.slider.h,value:sv.pos,text:'',knob:KNOB_GRAB_PX,zoomControl:zoomScoped(),set:scaleSlide,...(lk?{disabled:true}:{})});\n",
     "    btn(vs.minus.x,vs.minus.y,vs.minus.w,'−',false,scaleHold(-1).action,{size:44,zoomControl:zoomScoped(),hold:scaleHold(-1).hold,...(lk?{disabled:true}:{})});btn(vs.plus.x,vs.plus.y,vs.plus.w,'＋',false,scaleHold(1).action,{size:44,zoomControl:zoomScoped(),hold:scaleHold(1).hold,...(lk?{disabled:true}:{})}); // − / ＋ at the slider's ends\n"
    ]
   ],
   [
    6391,
    6392,
    [
     "  if(!hasViewerPose){invalidateZoomWarning();frameNo++;lastT=performance.now();tickVrUploads();return}\n"
    ]
   ],
   [
    6420,
    6421,
    [
     "  if(zoomWaitRelease&&zoomInputsNeutral())zoomWaitRelease=false;\n"
    ]
   ],
   [
    6943,
    6944,
    [
     "  zoomMainDraw=zoomWarning===1;zoomWarningDrawn=false;\n",
     "  try{timed('main',renderMain)}catch(e){if(!frameFault)throw e;return}finally{zoomMainDraw=false}\n",
     "  if(zoomWarning===1)zoomWarningSubmitted();\n"
    ]
   ],
   [
    9200,
    9201,
    [
     "   if(!running||ui.swapBusy||selfCheck.active)return false;\n",
     "   // Restore the old scene before unbinding, never publish a mixed-data result.\n",
     "   if(bench.active)finishBench(false);\n",
     "   if(anBench.active){anBench.active=false;anBench.results.length=0;diagAn.noRegion=false;diagAn.noLabels=false;ui.benchLine=''}\n"
    ]
   ]
  ],
  "3b3bf2ddea000925b07dd181a27a72baa5912ddb"
 ]
];

const files144=changes144.map(([n,prior,changes,expected])=>{
 const before=n+'-compare-1243.js';
 return [n+'-compare-1244.js',pin(applyLineEdits(mode==='--emit'?read(join(site,before),prior):pin(files143.find(([f])=>f===before)[1],prior),changes),expected)];
});
const changes145=[
 [
  "app",
  "1b1d756baf30a758f77a9e29472890b040dbb832",
  [
   [
    409,
    410,
    [
     "{const vrModule=()=>import('./vr-view-compare-1245.js?v=compare-1245');\n"
    ]
   ]
  ],
  "d5871b513a2bad48e840cf1c8de3fc6693020409"
 ],
 [
  "vr-view",
  "3b3bf2ddea000925b07dd181a27a72baa5912ddb",
  [
   [
    4166,
    4170,
    [
     " const realLongMm=()=>{\n",
     "  const a=activeSeries;if(!a)return 0;\n",
     "  const x=a.columns*a.spacingX,y=a.rows*a.spacingY,z=a.slices.length*a.spacingZ;\n",
     "  return Number.isFinite(x)&&x>0&&Number.isFinite(y)&&y>0&&Number.isFinite(z)&&z>0?Math.max(x,y,z):0;\n",
     " };\n",
     " // Shared display-size policy, including local DICOM. Consent is for this installed dataset / pair only.\n",
     " const normalZoomM=mm=>Math.min(.30,Math.max(.125,Number.isFinite(mm)&&mm>0?mm/1000:0));\n",
     " let zoomEpoch=0,zoomConsent=null,zoomWarning=0,zoomWarningEpoch=null,zoomWaitRelease=false,zoomMainDraw=false,zoomWarningDrawn=false;\n",
     " let zoomHandFrame=-1,zoomRawHand=null;\n",
     " const zoomTracked=(c,e)=>{\n",
     "  if(!c.visible||!c.userData.source||e.data!==c.userData.source)return false;\n",
     "  if(!isHand(c.userData.source))return true;\n",
     "  const h=c.userData.hs;\n",
     "  return !!(e.handPinch&&h?.has&&!h.held&&!h.carryLost&&handIn.rayOn(c)&&(h.rayAt===zoomHandFrame||zoomRawHand===c));\n",
     " };\n"
    ]
   ],
   [
    4181,
    4183,
    [
     " const zoomBound=(extended,lm=realLongMm(),other=pair?.on?pair:null)=>{\n",
     "  const main=extended ? .30 :normalZoomM(lm),n=other?.longUnits;\n",
     "  return n>0?Math.min(main,(extended ? .30 :normalZoomM(other.longMm))*NORM_LONG/n):main;\n",
     " };\n",
     " const zoomExtended=()=>zoomConsent===zoomEpoch;\n",
     " const zoomLimit=()=>zoomBound(zoomExtended());\n",
     " const zoomCanExtend=()=>!!mesh?.parent&&!ui.swapBusy&&zoomBound(true)>zoomBound(false)+1e-9;\n",
     " const resetZoomContext=()=>{stopZoomInput();zoomEpoch++;zoomConsent=null;zoomWarning=0;zoomWarningEpoch=null};\n",
     " const zoomCapLabel=m=>Number((m*100).toFixed(1))+' cm';\n"
    ]
   ],
   [
    4189,
    4190,
    [
     " const requestZoomOverride=()=>{if(!zoomCanExtend()||zoomExtended())return;stopZoomInput();zoomWarningEpoch=zoomEpoch;zoomWarning=1};\n"
    ]
   ],
   [
    4191,
    4193,
    [
     "  if(zoomWarning!==2||zoomWarningEpoch!==zoomEpoch||session.visibilityState!=='visible'||!zoomCanExtend()||zoomExtended())return;\n",
     "  zoomWarning=0;stopZoomInput();zoomWaitRelease=true;zoomConsent=zoomEpoch; // no size write on acceptance\n"
    ]
   ],
   [
    4199,
    4200,
    [
     "  if(zoomWarning!==1||zoomWarningEpoch!==zoomEpoch||!zoomWarningDrawn||session.visibilityState!=='visible'||!ui.open||!menu.mesh.visible||!zoomInputsNeutral())return;\n"
    ]
   ],
   [
    4209,
    4210,
    [
     " const scaleSlide=pos=>{if(zoomWaitRelease)return;const lm=realLongMm(),max=zoomLimit();if(scaleLimits(lm,max).locked)return;const s=posToScale(pos,lm,max);holder.scale.setScalar(s);if(twoHand){twoHand.s0=s;twoHand.d0=Math.max(handDist(),1e-3)}};\n"
    ]
   ],
   [
    4212,
    4213,
    [
     " const scaleNudge=(dir,steps=1)=>{if(zoomWaitRelease)return;const lm=realLongMm(),max=zoomLimit();if(scaleLimits(lm,max).locked)return;const s=scaleStep(holder.scale.x,dir,lm,steps,max);holder.scale.setScalar(s);if(twoHand){twoHand.s0=s;twoHand.d0=Math.max(handDist(),1e-3)}}; // the − / ＋ of the 拡大率: ×1/1.1, ×1.1 per press (held: one step per repeat of value-step.js), clamped to the limits; locked: nothing. Re-bases a running pinch like scaleSlide\n"
    ]
   ],
   [
    4214,
    4215,
    [
     " const scaleView=()=>{const lm=realLongMm(),max=zoomLimit(),lim=scaleLimits(lm,max),m=realMagnification(holder.scale.x,lm);return{pos:scalePosOf(holder.scale.x,lm,max),text:lim.locked?(lm>max*1000+1e-6?zoomCapLabel(max)+(ja?'で固定':' locked'):(ja?'実寸で固定':'Actual size, locked')):(m?magnificationText(m,language):zoomCapLabel(holder.scale.x*NORM_LONG)),locked:lim.locked}};\n"
    ]
   ],
   [
    5279,
    5280,
    [
     "  for(const t of ['selectstart','selectend'])c.addEventListener(t,e=>{\n",
     "   if(!zoomWarning||e.handPinch||!isHand(c.userData.source))return handIn.eventPose(c,e);\n",
     "   zoomRawHand=c.visible&&e.data===c.userData.source?c:null;\n",
     "   try{handIn.eventPose(c,e)}finally{zoomRawHand=null}\n",
     "  }); // first: a hand's select handlers see its filtered / delayed ray (three just wrote the raw pose); nothing for a controller.: a hand's system select feeds its pinch (vr-hand-view.js), which dispatches the hand's own selectstart / selectend ({handPinch:true})\n"
    ]
   ],
   [
    5282,
    5283,
    [
     "   zoomSelectHeld.delete(c);zoomSqueezeHeld.delete(c);invalidateZoomWarning();\n"
    ]
   ],
   [
    5313,
    5314,
    [
     "   if(h){const i=menu.hit(h.uv);if(i<0)return;const w=menu.widget(i);if(w.zoomConfirm&&(!freshZoomPress||!zoomInputsNeutral(c)||!zoomTracked(c,e))){invalidateZoomWarning();return;}if(w.zoomControl&&zoomWaitRelease)return;if(w.set){dragging={c,i};if(!menu.beginDrag(i,h.uv))menu.drag(i,h.uv)}else{menu.press(i);if(w.hold){const st=createStepHold();st.press(performance.now());c.userData.menuHold={i,st}}}pulse(c);return} // a ＋ / − of a data-value slider (hold: set by the menu) repeats while it is held (value-step.js)\n"
    ]
   ],
   [
    5657,
    5657,
    [
     " const benchDatasetLabel=()=>{const id=globalThis.__vrlOpenSample;return id?(practiceSeriesName(id,language)||id):(ja?'持ち込みデータ':'Imported data')};\n",
     " const benchReceipt=()=>({dataset:benchDatasetLabel(),build:previewLogBuild,targetHz:targetRate(),displayM:holder.scale.x*NORM_LONG,epoch:zoomEpoch});\n",
     " const benchTitle=(label,receipt)=>label+receipt.build+' · '+receipt.dataset+' · '+receipt.targetHz+' Hz · '+zoomCapLabel(receipt.displayM);\n"
    ]
   ],
   [
    5662,
    5663,
    [
     " const startAnBench=()=>{if(anBench.active||bench.active||selfCheck.active||ui.swapBusy||!mesh)return;anBench.results=[];anBench.i=-1;anBench.receipt=benchReceipt();anBench.active=true;anBenchNext()};\n"
    ]
   ],
   [
    5665,
    5666,
    [
     "  if(!anBench.active)return;if(anBench.receipt.epoch!==zoomEpoch||Math.abs(anBench.receipt.displayM-holder.scale.x*NORM_LONG)>1e-6){anBench.active=false;diagAn.noRegion=false;diagAn.noLabels=false;ui.benchLine='';return}const now=performance.now();\n"
    ]
   ],
   [
    5674,
    5677,
    [
     "  const headLine=benchTitle(ja?'XR 解析ベンチ ':'XR analysis benchmark ',anBench.receipt);\n",
     "  lastBench={head:headLine,lines:[line],receipt:anBench.receipt,when:Date.now()};try{localStorage.setItem('vrl-vr-bench',JSON.stringify(lastBench))}catch{}\n",
     "  console.log('[VR analysis bench]',headLine,line);ui.benchLine=headLine+' · '+line;menu.refresh();\n"
    ]
   ],
   [
    5679,
    5680,
    [
     "  if(bench.active||anBench.active||selfCheck.active||ui.swapBusy||pairLoading||!mesh)return;\n"
    ]
   ],
   [
    5684,
    5685,
    [
     "  const measured=zoomClamp(holder.scale.x)*NORM_LONG;bench.phases=[];for(const s of [measured])for(const g of ['cur','bonefat','bone'])for(const r of [1,3]){if(g==='bonefat'&&!(canShow('bone')&&canShow('fat')))continue;bench.phases.push({s,g,r,sec:1})}\n"
    ]
   ],
   [
    5686,
    5687,
    [
     "  bench.saved={receipt:benchReceipt(),scale:holder.scale.x,vres:settings.vres,segMode:{...segMode},pos:holder.position.clone(),quat:holder.quaternion.clone()};\n"
    ]
   ],
   [
    5692,
    5693,
    [
     "  bringVolumeFront();holder.scale.setScalar(zoomClamp(ph.s/NORM_LONG));bench.noSection=!ph.sec;\n"
    ]
   ],
   [
    5699,
    5700,
    [
     "  if(!bench.active)return;if(bench.saved.receipt.epoch!==zoomEpoch||bench.phases[bench.i].s>zoomLimit()+1e-9||Math.abs(bench.phases[bench.i].s-holder.scale.x*NORM_LONG)>1e-6){finishBench(false);return}const now=performance.now();\n"
    ]
   ],
   [
    5710,
    5711,
    [
     "  holder.position.copy(sv.pos);holder.quaternion.copy(sv.quat);holder.scale.setScalar(zoomClamp(sv.scale));\n"
    ]
   ],
   [
    5712,
    5716,
    [
     "  const cur=shownLabel(sv.segMode),f=(s,g,r)=>{const x=bench.results.find(e=>e.s===s&&e.g===g&&e.r===r);return x?Math.round(x.fps):'-'};\n",
     "  const lines=[];for(const sz of [...new Set(bench.phases.map(ph=>ph.s))])lines.push((sz*100).toFixed(1).replace('.0','')+' cm '+(ja?'断面を動かしながら: ':'moving section: ')+cur+' 100% '+f(sz,'cur',1)+' / 50% '+f(sz,'cur',3)+' · '+tr('bone')+'+'+tr('fat')+' 100% '+f(sz,'bonefat',1)+' / 50% '+f(sz,'bonefat',3)+' · '+tr('bone')+' 100% '+f(sz,'bone',1)+' / 50% '+f(sz,'bone',3)+' fps');\n",
     "  const head=benchTitle(ja?'XR ベンチ ':'XR benchmark ',sv.receipt);\n",
     "  lastBench={head,lines,receipt:sv.receipt,when:Date.now()};\n"
    ]
   ],
   [
    5718,
    5719,
    [
     "  ui.benchLine=head+' · '+lines.join(' | ');menu.refresh();\n"
    ]
   ],
   [
    5728,
    5730,
    [
     "  ready:()=>ui.swapBusy||!mesh||!material?(ja?'ボリュームがありません':'No volume'):bench.active||anBench.active?(ja?'ベンチ実行中です':'A benchmark is running'):'',\n",
     "  begin:()=>{endAllDrags();const sv={pos:holder.position.clone(),quat:holder.quaternion.clone(),scale:holder.scale.x,sm:{...segMode}};bringVolumeFront();return()=>{holder.position.copy(sv.pos);holder.quaternion.copy(sv.quat);holder.scale.setScalar(zoomClamp(sv.scale));Object.assign(segMode,sv.sm)}},\n"
    ]
   ],
   [
    5732,
    5733,
    [
     "   info:()=>null, // the scripted zoom scenarios must not auto-enlarge a dataset\n"
    ]
   ],
   [
    5734,
    5736,
    [
     "   set:()=>{}, // only explicit manual XR inputs increase display size // close-up: the longest side 0.75 x its length in front of the eyes (about 60 degrees of view)\n",
     "   end:()=>{if(sv){holder.position.copy(sv.pos);holder.scale.setScalar(zoomClamp(sv.scale));sv=null}}}})(),\n"
    ]
   ],
   [
    5761,
    5764,
    [
     "  const zoomButton=(x,y,width,height=72)=>{\n",
     "   if(!zoomCanExtend())return;\n",
     "   const cap=zoomCapLabel(zoomBound(true));\n",
     "   btn(x,y,width,zoomExtended()?(ja?'通常上限に戻す':'Restore limit'):(ja?cap+'まで拡大…':'Allow '+cap+'…'),false,zoomExtended()?restoreZoomLimit:requestZoomOverride,{size:width<220?20:26,h:height});\n",
     "  };\n",
     "  const zoomStatus=()=>{const cap=zoomCapLabel(zoomLimit()),ext=zoomExtended();return (ja?(ext?'今回の上限 ':'通常上限 '):(ext?'This session: ':'Normal limit: '))+cap};\n",
     "  if(zoomWarning&&(!zoomCanExtend()||zoomWarningEpoch!==zoomEpoch))zoomWarning=0;\n"
    ]
   ],
   [
    5769,
    5771,
    [
     "   btn(X,405,410,ja?'通常上限のまま':'Keep normal limit',false,()=>{zoomWarning=false},{size:29});\n",
     "   btn(470,405,510,ja?'今回だけ'+zoomCapLabel(zoomBound(true))+'まで許可':'Allow up to '+zoomCapLabel(zoomBound(true))+' this time',false,acceptZoomOverride,{size:28,disabled:zoomWarning!==2,zoomConfirm:true});\n"
    ]
   ],
   [
    5820,
    5821,
    [
     "    if(it.type==='label')label(it.x,it.y,it.text,{bold:it.bold,size:it.size,color:it.color,maxW:(it.id==='scale:text'||it.id==='scale:name')?174:it.maxW});\n"
    ]
   ],
   [
    5822,
    5824,
    [
     "     w.push({...it,zoomControl:true,set:scaleSlide});\n",
     "     label(230,it.y+22,zoomStatus(),{size:17,maxW:194,color:'#ffd27a'});zoomButton(230,it.y+28,188,42);\n"
    ]
   ],
   [
    5825,
    5827,
    [
     "    else if(it.id==='scale:minus')w.push({...it,zoomControl:true,...scaleHold(-1)}); // × 1 / 1.1 (hold: repeats)\n",
     "    else if(it.id==='scale:plus')w.push({...it,zoomControl:true,...scaleHold(1)}); // × 1.1\n"
    ]
   ],
   [
    5875,
    5876,
    [
     "   const zoomRowOffset=80;\n"
    ]
   ],
   [
    5881,
    5883,
    [
     "   {const sv=scaleView(),lk=sv.locked;label(vs.label.x,vs.label.y,L.scaleL);label(vs.text.x,vs.text.y,sv.text,{size:24,maxW:vs.text.maxW,color:lk?'#6b7885':'#cfe3f0'});w.push({type:'slider',x:vs.slider.x,y:vs.slider.y,w:vs.slider.w,h:vs.slider.h,value:sv.pos,text:'',knob:KNOB_GRAB_PX,zoomControl:true,set:scaleSlide,...(lk?{disabled:true}:{})});\n",
     "    btn(vs.minus.x,vs.minus.y,vs.minus.w,'−',false,scaleHold(-1).action,{size:44,zoomControl:true,hold:scaleHold(-1).hold,...(lk?{disabled:true}:{})});btn(vs.plus.x,vs.plus.y,vs.plus.w,'＋',false,scaleHold(1).action,{size:44,zoomControl:true,hold:scaleHold(1).hold,...(lk?{disabled:true}:{})}); // − / ＋ at the slider's ends\n"
    ]
   ],
   [
    5885,
    5886,
    [
     "   label(X,yb-275,zoomStatus(),{size:28,color:'#ffd27a'});zoomButton(340,yb-320,350);\n"
    ]
   ],
   [
    5966,
    5967,
    [
     "   btn(X,y0+640,460,L.bench,bench.active,()=>startBench(),{size:28});btn(X+480,y0+640,440,L.anBench,anBench.active,()=>startAnBench(),{size:28});if(ui.benchLine)label(X,y0+740,ui.benchLine,{size:26,color:'#9fb3c3'});label(X,y0+780,L.benchHelp,{size:22,color:'#9fb3c3'});\n"
    ]
   ],
   [
    6425,
    6426,
    [
     "   if(oversizeNote(realLongMm(),language))flashMsg(ja?'30cm超のため30cmに縮小・固定（拡大縮小不可）':'Over 30 cm: fitted to 30 cm, locked',12000);ui.placeLine=(ja?'初期配置: 姿勢取得 フレーム ':'placed: pose at frame ')+poseAt+(ja?' / 配置 フレーム ':' / placed at frame ')+frameNo+(ja?' / 頭の高さ ':' / head height ')+head.y.toFixed(2)+' m';if(ui.tab===4)menu.refresh()}\n"
    ]
   ],
   [
    6443,
    6444,
    [
     "  zoomHandFrame=js0;handIn.frame(js0);zoomHandFrame=-1; // hands only: the filtered / delayed ray, tracking loss, wrist menu, fingertips.: before the two-hand scale (it reads the palm anchors: this frame's, not last frame's)\n"
    ]
   ],
   [
    6453,
    6454,
    [
     "   if(scaleTag.mesh.visible){scaleTag.setText(magnificationText(realMagnification(holder.scale.x,lm),language)+(lim.locked?'\\n'+(lm<=max*1000+1e-6?(ja?'実寸で固定':'Actual size, locked'):zoomCapLabel(max)+(ja?'で固定':' locked')):''));readHead();scaleTag.place(holder,vrHalfExt,head);scaleTag.setOcclusion(occlusionGpu(),GHOST_ALPHA)}\n"
    ]
   ],
   [
    7326,
    7327,
    [
     "   resetZoomContext();holder.scale.setScalar(zoomClamp(holder.scale.x));\n"
    ]
   ],
   [
    8039,
    8040,
    [
     "  const pairShow=pt=>{if(!pt.mesh.parent)holder.add(pt.mesh);if(!pt.rayMesh.parent)volScene.add(pt.rayMesh);pt.rayMesh.visible=true;pt.on=true;resetZoomContext();holder.scale.setScalar(Math.min(holder.scale.x,zoomLimit()/NORM_LONG));menu.refresh()};\n"
    ]
   ],
   [
    8338,
    8339,
    [
     "     longUnits:2*Math.max(...vdN.halfExt),longMm:longestMm(physicalExtentsMm({columns:series.columns,rows:series.rows,slices:series.slices.length},[series.spacingX,series.spacingY,series.spacingZ])),fp:datasetFingerprint(series),srcDims:{columns:series.columns,rows:series.rows,slices:series.slices.length},halfExt:vdN.halfExt,spacing:seriesSpacing(series),\n"
    ]
   ],
   [
    9230,
    9231,
    [
     "   resetZoomContext();ui.benchLine='';\n"
    ]
   ],
   [
    9308,
    9309,
    [
     "   zoomWarning=0;\n"
    ]
   ]
  ],
  "88fac027a70602a00316e60ef50a464ef1818497"
 ]
];

const files145=changes145.map(([n,prior,changes,expected])=>{
 const before=n+'-compare-1244.js';
 return [n+'-compare-1245.js',pin(applyLineEdits(mode==='--emit'?read(join(site,before),prior):pin(files144.find(([f])=>f===before)[1],prior),changes),expected)];
});
const changes146=[
 [
  "app",
  "d5871b513a2bad48e840cf1c8de3fc6693020409",
  [
   [
    409,
    410,
    [
     "{const vrModule=()=>import('./vr-view-compare-1246.js?v=compare-1246');\n"
    ]
   ]
  ],
  "abffdb8e03658fee2fc50e5dc734968a0077ba29"
 ],
 [
  "vr-view",
  "88fac027a70602a00316e60ef50a464ef1818497",
  [
   [
    4149,
    4150,
    [
     "  if(ui.swapBusy||pairLoading||selfCheck.active||loadInfo?.cut||!pairRowOn())return; // n736: not while the board says a part is being cut out (one board)\n"
    ]
   ],
   [
    4175,
    4175,
    [
     " const zoomPresentedInputs=new Map();\n"
    ]
   ],
   [
    4176,
    4177,
    [
     "  if(!c.visible||!c.userData.source||e.data!==c.userData.source||zoomPresentedInputs.get(c)!==e.data)return false;\n"
    ]
   ],
   [
    4199,
    4200,
    [
     " const resetZoomContext=()=>{stopZoomInput();zoomEpoch++;zoomConsent=null;zoomWarning=0;zoomWarningEpoch=null;zoomPresentedInputs.clear()};\n"
    ]
   ],
   [
    4207,
    4208,
    [
     " const requestZoomOverride=()=>{if(!zoomCanExtend()||zoomExtended())return;stopZoomInput();zoomPresentedInputs.clear();zoomWarningEpoch=zoomEpoch;zoomWarning=1};\n"
    ]
   ],
   [
    4214,
    4216,
    [
     " menu.mesh.onAfterRender=()=>{if(zoomMainDraw&&zoomWarning)zoomWarningDrawn=true};\n",
     " const rememberZoomInputs=now=>{\n",
     "  zoomPresentedInputs.clear();\n",
     "  if(!zoomWarningDrawn||!ui.open||!menu.mesh.visible||session.visibilityState!=='visible')return;\n",
     "  for(const c of controllers){\n",
     "   const source=c.userData.source,h=c.userData.hs;\n",
     "   if(c.visible&&source&&(!isHand(source)||(h?.has&&!h.held&&!h.carryLost&&h.rayAt===now&&handIn.rayOn(c))))zoomPresentedInputs.set(c,source);\n",
     "  }\n",
     " };\n",
     " const invalidateZoomWarning=()=>{if(zoomWarning)zoomPresentedInputs.clear();if(zoomWarning===2){zoomWarning=1;menu.refresh()}};\n"
    ]
   ],
   [
    5333,
    5333,
    [
     "   if(zoomWarning){\n",
     "    if(!zoomTracked(c,e)){invalidateZoomWarning();return}\n",
     "    // Three sets the local controller pose on the XR select event; the\n",
     "    // last render's world matrix must not determine where this press lands.\n",
     "    c.updateWorldMatrix(true,false,true);\n",
     "   }\n"
    ]
   ],
   [
    5335,
    5336,
    [
     "   if(zoomWarning&&!h)return;\n",
     "   if(h){const i=menu.hit(h.uv);if(i<0)return;const w=menu.widget(i);if(w.zoomConfirm&&(!freshZoomPress||!zoomInputsNeutral(c))){invalidateZoomWarning();return;}if(w.zoomControl&&zoomWaitRelease)return;if(w.set){dragging={c,i};if(!menu.beginDrag(i,h.uv))menu.drag(i,h.uv)}else{menu.press(i);if(w.hold){const st=createStepHold();st.press(performance.now());c.userData.menuHold={i,st}}}pulse(c);return} // a ＋ / − of a data-value slider (hold: set by the menu) repeats while it is held (value-step.js)\n"
    ]
   ],
   [
    5680,
    5682,
    [
     " const benchReceipt=()=>{\n",
     "  const pt=pair?.on?pair:null;\n",
     "  const partner=pt?{dataset:pt.benchName,displayM:holder.scale.x*pt.longUnits}:null;\n",
     "  return {dataset:benchDatasetLabel(),partner,build:previewLogBuild,targetHz:targetRate(),displayM:holder.scale.x*NORM_LONG,epoch:zoomEpoch};\n",
     " };\n",
     " const benchTitle=(label,r)=>label+r.build+' · '+r.dataset+' ('+zoomCapLabel(r.displayM)+')'+(r.partner?' + '+r.partner.dataset+' ('+zoomCapLabel(r.partner.displayM)+')':'')+' · '+r.targetHz+' Hz';\n"
    ]
   ],
   [
    5687,
    5688,
    [
     " const startAnBench=()=>{if(anBench.active||bench.active||selfCheck.active||ui.swapBusy||pairLoading||!mesh)return;anBench.results=[];anBench.i=-1;anBench.receipt=benchReceipt();anBench.active=true;anBenchNext()};\n"
    ]
   ],
   [
    5745,
    5745,
    [
     " const stopSceneBench=()=>{\n",
     "  if(bench.active)finishBench(false);\n",
     "  if(anBench.active){anBench.active=false;anBench.results.length=0;diagAn.noRegion=false;diagAn.noLabels=false;anBench.receipt=null}\n",
     "  ui.benchLine='';\n",
     " };\n"
    ]
   ],
   [
    5753,
    5754,
    [
     "  ready:()=>ui.swapBusy||pairLoading||!mesh||!material?(ja?'ボリュームがありません':'No volume'):bench.active||anBench.active?(ja?'ベンチ実行中です':'A benchmark is running'):'',\n"
    ]
   ],
   [
    6996,
    6997,
    [
     "  zoomMainDraw=!!zoomWarning;zoomWarningDrawn=false;\n"
    ]
   ],
   [
    6998,
    6999,
    [
     "  if(zoomWarning){rememberZoomInputs(js0);if(zoomWarning===1)zoomWarningSubmitted()}\n"
    ]
   ],
   [
    8068,
    8069,
    [
     "  const pairShow=pt=>{if(pt.on)return;stopSceneBench();if(!pt.mesh.parent)holder.add(pt.mesh);if(!pt.rayMesh.parent)volScene.add(pt.rayMesh);pt.rayMesh.visible=true;pt.on=true;resetZoomContext();holder.scale.setScalar(Math.min(holder.scale.x,zoomLimit()/NORM_LONG));menu.refresh()};\n"
    ]
   ],
   [
    8070,
    8070,
    [
     "  const clearPairZoom=()=>{resetZoomContext();holder.scale.setScalar(Math.min(holder.scale.x,zoomLimit()/NORM_LONG));menu.refresh()};\n"
    ]
   ],
   [
    8131,
    8132,
    [
     "   if(!material||!mesh?.parent){if(pt.on){stopSceneBench();pairHide(pt);clearPairZoom()}return}\n"
    ]
   ],
   [
    8302,
    8302,
    [
     "   const wasShown=pair===pt&&pt.on;\n",
     "   if(wasShown)stopSceneBench(); // restore the old plane pose before remapping partner sections\n"
    ]
   ],
   [
    8313,
    8313,
    [
     "   if(wasShown)clearPairZoom();\n"
    ]
   ],
   [
    8367,
    8368,
    [
     "     benchName:job.id===pairInfo.id&&job.dir===pairInfo.dir&&pairInfo.id?pairNameOf():(ja?'持ち込みの比較データ':'Imported comparison data'),longUnits:2*Math.max(...vdN.halfExt),longMm:longestMm(physicalExtentsMm({columns:series.columns,rows:series.rows,slices:series.slices.length},[series.spacingX,series.spacingY,series.spacingZ])),fp:datasetFingerprint(series),srcDims:{columns:series.columns,rows:series.rows,slices:series.slices.length},halfExt:vdN.halfExt,spacing:seriesSpacing(series),\n"
    ]
   ],
   [
    9257,
    9260,
    [
     "   stopSceneBench();\n",
     "   resetZoomContext();\n"
    ]
   ]
  ],
  "20c758e605c853f46bd137e0b3b031b22e7c1c5e"
 ]
];

const files146=changes146.map(([n,prior,changes,expected])=>{
 const before=n+'-compare-1245.js';
 return [n+'-compare-1246.js',pin(applyLineEdits(mode==='--emit'?read(join(site,before),prior):pin(files145.find(([f])=>f===before)[1],prior),changes),expected)];
});
const changes147=[
 [
  "app",
  "abffdb8e03658fee2fc50e5dc734968a0077ba29",
  [
   [
    409,
    410,
    [
     "{const vrModule=()=>import('./vr-view-compare-1247.js?v=compare-1247');\n"
    ]
   ]
  ],
  "7ba6498ae09ca00bb36f6396316340670b905921"
 ],
 [
  "vr-view",
  "20c758e605c853f46bd137e0b3b031b22e7c1c5e",
  [
   [
    81,
    82,
    [
     "import { createHandInput, HAND_LABEL_MOVE_M } from './vr-hand-view-compare-1247.js?v=compare-1247'; // the hand's ray, wrist menu, fingertips\n"
    ]
   ],
   [
    4180,
    4181,
    [
     "  return !!(e.handPinch&&h?.has&&!h.held&&!(h.carry?.active&&h.carryLost)&&handIn.rayOn(c)&&(h.mode==='point'?(zoomRawHand===c?e.pointFresh===true:h.pointRayAt===zoomHandFrame):h.rayAt===zoomHandFrame||zoomRawHand===c));\n"
    ]
   ],
   [
    4221,
    4222,
    [
     "   if(c.visible&&source&&(!isHand(source)||(h?.has&&!h.held&&!(h.carry?.active&&h.carryLost)&&h.rayAt===now&&(h.mode!=='point'||h.pointRayAt===now)&&handIn.rayOn(c))))zoomPresentedInputs.set(c,source);\n"
    ]
   ],
   [
    5173,
    5174,
    [
     "  holder.attach(pl.obj);pl.obj.scale.setScalar(planeFrameLocalScale(holder.scale.x));pl.own=planeStartOwner(pl);pl.part=partStartHolder(pl);chooseSide(pl);section.on=true;section.selected=pl;planes.forEach(p=>{p.obj.visible=true});refreshHandles();menu.refresh();if(!sweepOn&&!opt?.diagnostic)emit('section-add');return pl;\n"
    ]
   ],
   [
    5309,
    5310,
    [
     "   try{handIn.eventPose(c,e,zoomRawHand===c)}finally{zoomRawHand=null}\n"
    ]
   ],
   [
    5724,
    5725,
    [
     "  if(bench.active||anBench.active||selfCheck.active||ui.swapBusy||pairLoading||!mesh||!sliceReady())return;\n"
    ]
   ],
   [
    5730,
    5732,
    [
     "  const shown=section.on,selected=section.selected,priorPlanes=planes.map(pl=>({pl,parent:pl.obj.parent,pos:pl.obj.position.clone(),quat:pl.obj.quaternion.clone(),scale:pl.obj.scale.clone(),visible:pl.obj.visible}));\n",
     "  // Rotating in place avoids the Home action's reset of the companion's world pose.\n",
     "  const pt=pair?.on?pair:null,priorPair=pt?{pt,pos:pt.apos.clone(),quat:pt.aquat.clone()}:null;\n",
     "  bench.tempPlane=planes.length<MAX_PLANES?addPlane(null,planes.length===0,{diagnostic:true}):null;\n",
     "  bench.plane=bench.tempPlane||planes.find(pl=>!pl.own&&!pl.part)||planes[0];if(!bench.plane)return;\n",
     "  bench.planeBase=bench.plane.obj.position.clone();\n",
     "  bench.planePair=pt&&bench.plane.own&&bench.plane.obj.parent===holder?pt:null;\n",
     "  if(bench.planePair)bench.planeBase.applyMatrix4(tmpIm.copy(pt.mesh.matrix).invert());\n",
     "  bench.noSection=false;bench.t0=performance.now();\n",
     "  bench.saved={receipt:benchReceipt(),scale:holder.scale.x,vres:settings.vres,segMode:{...segMode},pos:holder.position.clone(),quat:holder.quaternion.clone(),shown,selected,priorPlanes,priorPair};\n",
     "  section.on=true;planes.forEach(pl=>{pl.obj.visible=true});refreshHandles();\n"
    ]
   ],
   [
    5737,
    5738,
    [
     "  holder.scale.setScalar(zoomClamp(ph.s/NORM_LONG));bench.noSection=!ph.sec;\n"
    ]
   ],
   [
    5739,
    5740,
    [
     "  settings.vres=ph.r;applyQuality(false,false);\n"
    ]
   ],
   [
    5747,
    5748,
    [
     "  if(bench.plane){const pl=bench.plane,paired=bench.planePair&&pair===bench.planePair;if(paired)pairPose();tmpB.set(1,0,0).applyQuaternion(pl.obj.quaternion);const pos=pl.obj.position.copy(bench.planeBase);if(paired)pos.applyMatrix4(pair.mesh.matrix);pos.addScaledVector(tmpB,0.5*Math.sin(2*Math.PI*0.4*tt))}\n"
    ]
   ],
   [
    5753,
    5754,
    [
     "  const sv=bench.saved;if(!bench.active||!sv)return;bench.saved=null;bench.active=false;bench.noSection=false;\n",
     "  if(bench.tempPlane){if(planes.includes(bench.tempPlane))removePlane(bench.tempPlane);bench.tempPlane=null}bench.plane=null;bench.planePair=null;\n"
    ]
   ],
   [
    5756,
    5756,
    [
     "  const savedPair=sv.priorPair;\n",
     "  if(savedPair&&pair===savedPair.pt){\n",
     "   pairHeld=null;pair.apos.copy(savedPair.pos);pair.aquat.copy(savedPair.quat);pairPose();\n",
     "  }\n",
     "  for(const snap of sv.priorPlanes){\n",
     "   const {pl,parent,pos,quat,scale,visible}=snap;if(!planes.includes(pl))continue;\n",
     "   if(pl.obj.parent===parent){pl.obj.position.copy(pos);pl.obj.quaternion.copy(quat);pl.obj.scale.copy(scale)}\n",
     "   pl.obj.visible=visible;\n",
     "  }\n",
     "  section.on=sv.shown;section.selected=planes.includes(sv.selected)?sv.selected:null;\n",
     "  for(const pl of planes)if(!sv.priorPlanes.some(h=>h.pl===pl))pl.obj.visible=section.on;\n",
     "  refreshHandles();menu.refresh();\n"
    ]
   ],
   [
    5770,
    5771,
    [
     " const applyQuality=(viewOnly=false,persist=true)=>{\n"
    ]
   ],
   [
    5774,
    5775,
    [
     "  if(persist)saveSettings(settings);frames=0;fpsAt=performance.now();\n"
    ]
   ],
   [
    7053,
    7054,
    [
     " const cleanup=zoomResult=>{try{stopSceneBench()}catch(e){console.warn('[VR] benchmark restore:',e)}renderer.domElement.removeEventListener('webglcontextlost',onRenderContextLost);ringScene=null;try{ltObs?.disconnect()}catch{}document.removeEventListener('visibilitychange',partCutVis);try{session.removeEventListener('visibilitychange',partCutVis)}catch{}stopPair();pairHost=null;try{tutVr?.dispose()}catch(e){console.warn('[tutorial] dispose',e)}for(const g of [glowHelp,glowMenu]){try{g.geometry.dispose();g.material.dispose()}catch{}}try{ctlHints.dispose();edgeArrow.dispose();boardArrow.dispose()}catch(e){console.warn('[tutorial] 3D guides dispose',e)}\n"
    ]
   ]
  ],
  "a288cc122cae38e6d06fb5ad7dcb289890110d0d"
 ]
];
const extra147=[
 [
  "vr-hand",
  "3688773b6bf0c9882c73b45af247ed3738fd1c80",
  [
   [
    214,
    215,
    [
     " let freshPoint=false,near=false,wasNear=false,fzSet=false,hasFz=false,relAt=-Infinity,wf=0,tPrev=null,validAt=-Infinity,hasJq=false,wOk=false;\n"
    ]
   ],
   [
    236,
    236,
    [
     "   freshPoint=false;\n"
    ]
   ],
   [
    284,
    285,
    [
     "     hasJq=true;validAt=now;freshPoint=true;\n"
    ]
   ],
   [
    291,
    292,
    [
     "  reset(){clear();tPrev=null;validAt=-Infinity;relAt=-Infinity;freshPoint=false},\n",
     "  get freshPoint(){return freshPoint},\n"
    ]
   ]
  ],
  "c0cdd23caa975bed305a462d6abae6e0f9855d67"
 ],
 [
  "vr-hand-view",
  "07b3fcdabd03bef44d16884d603026451e89e48e",
  [
   [
    19,
    20,
    [
     "import { isHand, handAlive, fistForming, FIST_GUARD, createGrabHysteresis, grabScore, fingerCurl, GRAB_JOINT_NAMES, GRAB, palmPoint, createPoseFilter, createPinchFusion, createDragCarry, blendPose, DRAG_CARRY, parsePinchTune, parseDragTune, createTrackingLoss, createWristMenuGate, wristMenuMetrics, createOneEuro, PALM_FILTER, parseFilterTune, parseGrabTune, WRIST_ITEMS, WRIST_GRID, wristSlotFromUv, handTexts, RAY_HOLD_MS, palmFacesHead, createPointRay, createPointGate, POINT_JOINTS, pinchDotScale, parsePointTune, normalizeHandRay } from './vr-hand-compare-1247.js?v=compare-1247';\n"
    ]
   ],
   [
    69,
    70,
    [
     "  rayAt:-Infinity,pointRayAt:-Infinity,held:false,\n"
    ]
   ],
   [
    81,
    82,
    [
     "   wristPose(hs,hs.wp7);hs.pr.update(r,hs.fj,hs.wp7,hs.pd,hs.pinch.pressed,now);hs.pointRayAt=hs.pr.freshPoint?now:-Infinity;\n"
    ]
   ],
   [
    123,
    124,
    [
     " const pinchEdge=(c,hs,ev,now,pointFresh=false)=>{\n"
    ]
   ],
   [
    126,
    127,
    [
     "   show(c,hs);c.dispatchEvent({type:'selectstart',handPinch:true,pointFresh,data:c.userData.source});\n"
    ]
   ],
   [
    173,
    175,
    [
     "  eventPose(c,e,checkPoint=false){\n",
     "   if(!isHand(c.userData.source))return;const hs=c.userData.hs;if(!hs)return;\n",
     "   const raw=e&&!e.handPinch&&(e.type==='selectstart'||e.type==='selectend'),down=raw&&e.type==='selectstart',now=raw?performance.now():0;\n",
     "   let pointFresh=false;\n",
     "   if(checkPoint&&down&&hs.mode==='point'&&c.visible){\n",
     "    // Three has already supplied the event-frame joints. Refit instead of\n",
     "    // treating an available system ray as a fresh point ray.\n",
     "    c.matrix.decompose(tP,tQ,tS);const r=hs.out;\n",
     "    r[0]=tP.x;r[1]=tP.y;r[2]=tP.z;r[3]=tQ.x;r[4]=tQ.y;r[5]=tQ.z;r[6]=tQ.w;\n",
     "    const tip=joint(hs,'index-finger-tip'),thumb=joint(hs,'thumb-tip');hs.pd=tip&&thumb?tip.position.distanceTo(thumb.position):NaN;\n",
     "    handRay(c,hs,r,now);pointFresh=hs.pr.freshPoint;\n",
     "    if(pointFresh){\n",
     "     hs.held=false;hs.has=true;hs.shown=null;hs.carry.stop();hs.carryLost=false;palm(hs,now);\n",
     "    }\n",
     "   }\n",
     "   if(hs.has)show(c,hs);if(!raw)return;\n",
     "   const ev=hs.pinch.os(down,now,down&&!hs.pinch.pressed&&guardNow(c,hs));\n",
     "   if(ev)pinchEdge(c,hs,ev,now,pointFresh);\n",
     "  },\n"
    ]
   ]
  ],
  "74c8a9b63a4ba976f02955daf517c10a8d1a35e1"
 ]
];

const files147=changes147.map(([n,prior,changes,expected])=>{
 const before=n+'-compare-1246.js';
 return [n+'-compare-1247.js',pin(applyLineEdits(mode==='--emit'?read(join(site,before),prior):pin(files146.find(([f])=>f===before)[1],prior),changes),expected)];
});
for(const [n,prior,changes,expected] of extra147)files147.push([
 n+'-compare-1247.js',pin(applyLineEdits(read(join(mode==='--emit'?site:'docs',n+'.js'),prior),changes),expected)
]);
const changes148=[
 [
  "app",
  "7ba6498ae09ca00bb36f6396316340670b905921",
  [
   [
    409,
    410,
    [
     "{const vrModule=()=>import('./vr-view-compare-1248.js?v=compare-1248');\n"
    ]
   ]
  ],
  "a14b89fdc05bc066c778be7d68aa99cb414f9735"
 ],
 [
  "vr-view",
  "a288cc122cae38e6d06fb5ad7dcb289890110d0d",
  [
   [
    4296,
    4297,
    [
     " let cancelSceneBenchOnPoseChange=()=>{};\n",
     " const bringVolumeFront=()=>{cancelSceneBenchOnPoseChange();readHead();scene.attach(holder);grabbing.clear();twoHand=null;grabN=0;grab1=null;grabKind.clear();pairHeld=null;const tut=!!tutVr&&!tutBad; // while the tutorial runs the volume is within reach and large enough to grab (vr-real-scale.js tutorialHolderScale); every other start is as before\n"
    ]
   ],
   [
    4306,
    4306,
    [
     "  // Restore in the original coordinate space before a hand can reparent the holder.\n",
     "  cancelSceneBenchOnPoseChange();\n"
    ]
   ],
   [
    5725,
    5725,
    [
     "  if(grabbing.size||holder.parent!==scene||parts.some(q=>q.held||q.anim)){\n",
     "   flashMsg(ja?'モデルを手放し、動きが止まってから計測してください。':'Release the models and let them settle before starting the benchmark.');\n",
     "   return;\n",
     "  }\n"
    ]
   ],
   [
    5730,
    5731,
    [
     "  const shown=section.on,selected=section.selected,priorPlanes=planes.map(pl=>({pl,parent:pl.obj.parent,pos:pl.obj.position.clone(),quat:pl.obj.quaternion.clone(),scale:pl.obj.scale.clone(),visible:pl.obj.visible,own:pl.own,ownFlash:pl.ownFlash,part:planePart(pl),px:pl.px,py:pl.py,pz:pl.pz}));\n"
    ]
   ],
   [
    5739,
    5740,
    [
     "  bench.saved={receipt:benchReceipt(),scale:holder.scale.x,vres:settings.vres,segMode:{...segMode},pos:holder.position.clone(),quat:holder.quaternion.clone(),holderParent:holder.parent,shown,selected,priorPlanes,priorPair};\n"
    ]
   ],
   [
    5765,
    5766,
    [
     "  if(holder.parent===sv.holderParent){holder.position.copy(sv.pos);holder.quaternion.copy(sv.quat);holder.scale.setScalar(zoomClamp(sv.scale))}\n",
     "  // Restore ownership before pose carry; never reattach an already removed part.\n",
     "  for(const snap of sv.priorPlanes){\n",
     "   const {pl,own,ownFlash,part,px,py,pz}=snap;if(!planes.includes(pl))continue;\n",
     "   pl.own=own;pl.ownFlash=ownFlash;pl.part=part&&parts.includes(part)&&part.on&&part.mesh.parent?part:null;\n",
     "   pl.px=px;pl.py=py;pl.pz=pz;\n",
     "  }\n",
     "  partPose();\n"
    ]
   ],
   [
    5772,
    5773,
    [
     "   if(pl.obj.parent===parent&&(!snap.part||pl.part===snap.part)){pl.obj.position.copy(pos);pl.obj.quaternion.copy(quat);pl.obj.scale.copy(scale)}\n"
    ]
   ],
   [
    5787,
    5787,
    [
     " cancelSceneBenchOnPoseChange=()=>{if(bench.active)finishBench(false)};\n"
    ]
   ],
   [
    6688,
    6689,
    [
     "     if(pOn&&!bench.active){const o=planeOwnerNow(pl);if(o!==!!pl.own)setPlaneOwner(pl,o)} // the ONE place the holder of a section is decided (from the earlier holder and which box the frame's centre is in)\n"
    ]
   ],
   [
    6690,
    6692,
    [
     "      const po=pl.obj.position,hq=pl.target?null:!bench.active&&pl.px!==undefined&&(pl.px!==po.x||pl.py!==po.y||pl.pz!==po.z)?partHolderNow(pl):planePart(pl); // judged again only when the frame has moved (a drag, a scroll, a part carrying it); a part cut out over a frame does not take it\n",
     "      if(!bench.active){pl.px=po.x;pl.py=po.y;pl.pz=po.z;pl.part=hq;}\n"
    ]
   ],
   [
    9026,
    9027,
    [
     "   const partHold=(q,c)=>{cancelSceneBenchOnPoseChange();const a=holdOf(c);q.anim=null;scene.updateMatrixWorld();a.updateWorldMatrix(true,false);partM2.compose(q.apos,q.aquat,partS.set(1,1,1));q.held={c,rel:partM1.copy(a.matrixWorld).invert().multiply(partM2).clone()};const s=c.userData.source;if(s?.targetRayMode==='tracked-pointer'&&s.targetRaySpace&&(s.gamepad||s.gripSpace)&&!isHand(s))q.held.xrSource=s};\n"
    ]
   ],
   [
    9196,
    9197,
    [
     "    cancelSceneBenchOnPoseChange();parts.splice(i,1);partFree(q);partApplyLeft(); // the fields of the parts left (until they are in place the body keeps the old ones: its hole stays a moment, nothing is drawn twice)\n"
    ]
   ],
   [
    9202,
    9203,
    [
     "    cancelSceneBenchOnPoseChange();const all=parts.splice(0);for(const q of all)partFree(q);partApplyLeft(); // no part: the body draws as before at once (partBodySet), its field goes\n"
    ]
   ]
  ],
  "54428f1df13ccb5f7bec2dcd71c68ed2b87633a2"
 ]
];

const files148=changes148.map(([n,prior,changes,expected])=>{
 const before=n+'-compare-1247.js';
 return [n+'-compare-1248.js',pin(applyLineEdits(mode==='--emit'?read(join(site,before),prior):pin(files147.find(([f])=>f===before)[1],prior),changes),expected)];
});
const changes149=[
 [
  "app",
  "a14b89fdc05bc066c778be7d68aa99cb414f9735",
  [
   [
    409,
    410,
    [
     "{const vrModule=()=>import('./vr-view-compare-1249.js?v=compare-1249');\n"
    ]
   ]
  ],
  "52f12697e3cd294e85bad4e7e6b8b361d8281270"
 ],
 [
  "vr-view",
  "54428f1df13ccb5f7bec2dcd71c68ed2b87633a2",
  [
   [
    4462,
    4462,
    [
     "  if(bench.active){\n",
     "   cancelSceneBenchOnPoseChange();\n",
     "   if(!planes.includes(pl)){pr.dragPl=null;pr.consumed=true;return}\n",
     "   hp=handInHolder(c); // the holder was restored to its pre-benchmark pose\n",
     "  }\n"
    ]
   ],
   [
    5167,
    5167,
    [
     "  if(!opt?.diagnostic&&!sweepOn)cancelSceneBenchOnPoseChange();\n"
    ]
   ],
   [
    5194,
    5194,
    [
     "  if(!planes.includes(pl))return false;\n",
     "  const temporary=bench.active&&pl===bench.tempPlane;\n",
     "  cancelSceneBenchOnPoseChange();\n",
     "  // Cancelling disposed this diagnostic plane. Never put it in user undo history.\n",
     "  if(temporary)return true;\n"
    ]
   ],
   [
    5209,
    5209,
    [
     "  cancelSceneBenchOnPoseChange();\n"
    ]
   ],
   [
    5263,
    5264,
    [
     "  if(!pl)return;cancelSceneBenchOnPoseChange();if(!planes.includes(pl))return;scene.updateMatrixWorld();\n"
    ]
   ],
   [
    5275,
    5275,
    [
     "  cancelSceneBenchOnPoseChange();\n"
    ]
   ],
   [
    5443,
    5443,
    [
     "  cancelSceneBenchOnPoseChange();\n",
     "  if(!planes.includes(pl))return true; // the temporary plane was removed; consume this grab\n"
    ]
   ],
   [
    5476,
    5477,
    [
     " const togglePlaneCut=pl=>{if(!pl)return;cancelSceneBenchOnPoseChange();if(!planes.includes(pl))return;pl.cut=!pl.cut;if(pl.cut&&settings.cut===2)chooseSide(pl);menu.refresh()};\n",
     " const flipPlane=pl=>{if(canFlipPlane(pl)){cancelSceneBenchOnPoseChange();if(!planes.includes(pl))return;pl.side=-pl.side;pl.aFlash=performance.now()+ARROW_FLASH_MS}}; // the arrow shows for a moment after 「切り口反転」 (the laser is on the menu then, so the plane is not lit)\n"
    ]
   ],
   [
    5593,
    5594,
    [
     "   case'section-clip':togglePlaneCut(section.selected);break;\n"
    ]
   ],
   [
    5728,
    5730,
    [
     "  if(grabbing.size||holder.parent!==scene||partCutLive()||parts.some(q=>q.held||q.anim)){\n",
     "   flashMsg(ja?'モデルを手放し、移動や切り出しが終わってから計測してください。':'Release the models and wait for movement or extraction to finish before starting the benchmark.');\n"
    ]
   ],
   [
    5743,
    5745,
    [
     "  const inHolder=bench.plane.obj.parent===holder;\n",
     "  bench.planePart=inHolder?planePart(bench.plane):null;\n",
     "  bench.planePair=inHolder&&!bench.planePart&&pt&&bench.plane.own?pt:null;\n",
     "  const anchor=bench.planePart||bench.planePair;\n",
     "  if(anchor)bench.planeBase.applyMatrix4(tmpIm.copy(anchor.mesh.matrix).invert());\n",
     "  bench.sweepUp=bench.sweepDown=0.5;\n",
     "  if(bench.planePart){\n",
     "   // Bound the sweep in the part's own box, including rotated/off-centre sections.\n",
     "   const n=tmpB.set(1,0,0).applyQuaternion(bench.plane.obj.quaternion).applyQuaternion(tmpQa.copy(anchor.mesh.quaternion).invert());\n",
     "   const h=anchor.box.h,c=anchor.c,b=bench.planeBase;\n",
     "   const reach=0.96*(Math.abs(n.x)*h[0]+Math.abs(n.y)*h[1]+Math.abs(n.z)*h[2]);\n",
     "   const d=(b.x-c.x)*n.x+(b.y-c.y)*n.y+(b.z-c.z)*n.z;\n",
     "   const centre=Math.max(-reach,Math.min(reach,d));\n",
     "   b.addScaledVector(n,centre-d);\n",
     "   bench.sweepUp=Math.min(0.5,reach-centre);bench.sweepDown=Math.min(0.5,reach+centre);\n",
     "  }\n"
    ]
   ],
   [
    5759,
    5759,
    [
     " const benchTurn=()=>{\n",
     "  if(!bench.active)return false;\n",
     "  const pb=bench.planePart,pr=bench.planePair;\n",
     "  if(bench.saved.receipt.epoch!==zoomEpoch||bench.phases[bench.i].s>zoomLimit()+1e-9||\n",
     "     Math.abs(bench.phases[bench.i].s-holder.scale.x*NORM_LONG)>1e-6||holder.parent!==bench.saved.holderParent||\n",
     "     !planes.includes(bench.plane)||(pb&&planePart(bench.plane)!==pb)||(pr&&(!pr.on||pair!==pr))){\n",
     "   finishBench(false);return false;\n",
     "  }\n",
     "  const tt=(performance.now()-bench.t0)/1000;\n",
     "  holder.quaternion.copy(bench.saved.quat);holder.rotateY(0.5*tt);\n",
     "  const wave=Math.sin(2*Math.PI*0.4*tt);bench.sweep=wave*(wave>=0?bench.sweepUp:bench.sweepDown);\n",
     "  return true;\n",
     " };\n",
     " const benchPlacePlane=()=>{\n",
     "  // The ordinary pose updates have just expressed the anchor in the newly rotated holder.\n",
     "  const pl=bench.plane,anchor=bench.planePart||bench.planePair;\n",
     "  tmpB.set(1,0,0).applyQuaternion(pl.obj.quaternion);\n",
     "  const pos=pl.obj.position.copy(bench.planeBase);\n",
     "  if(anchor)pos.applyMatrix4(anchor.mesh.matrix);\n",
     "  pos.addScaledVector(tmpB,bench.sweep);\n",
     " };\n"
    ]
   ],
   [
    5760,
    5764,
    [
     "  if(!bench.active)return;const now=performance.now();\n"
    ]
   ],
   [
    5770,
    5771,
    [
     "  if(bench.tempPlane){if(planes.includes(bench.tempPlane))removePlane(bench.tempPlane);bench.tempPlane=null}bench.plane=null;bench.planePair=null;bench.planePart=null;\n"
    ]
   ],
   [
    6000,
    6001,
    [
     "    btn(250,y,190,pl.cut?L.clipOn:L.clipOff,pl.cut,()=>togglePlaneCut(pl),{color:col,size:26});\n"
    ]
   ],
   [
    6537,
    6537,
    [
     "  const benchMotion=benchTurn();\n"
    ]
   ],
   [
    6539,
    6539,
    [
     "  if(benchMotion)benchPlacePlane();\n"
    ]
   ],
   [
    6666,
    6666,
    [
     "  if(bench.active&&section.on&&section.selected&&scroll&&dt)cancelSceneBenchOnPoseChange();\n"
    ]
   ],
   [
    8965,
    8966,
    [
     "    cancelSceneBenchOnPoseChange();partBusy=true;flashMsg(PT.preparing,5000);menu.refresh();const P0=P;partLogEv('cutStart','partDetach '+tg.kind+' id='+tg.id+' parts='+parts.length);\n"
    ]
   ],
   [
    9229,
    9230,
    [
     "    cancelSceneBenchOnPoseChange();partBusy=true;flashMsg(PT.preparing,5000);menu.refresh();const P0=P,t0=performance.now();partLogEv('cutStart','partDetachAll n='+tgs.length+' parts='+parts.length);\n"
    ]
   ]
  ],
  "e1f3dd0e94b3e5403bfa1cf600c14e77a46e5b2c"
 ]
];

const files149=changes149.map(([n,prior,changes,expected])=>{
 const before=n+'-compare-1248.js';
 return [n+'-compare-1249.js',pin(applyLineEdits(mode==='--emit'?read(join(site,before),prior):pin(files148.find(([f])=>f===before)[1],prior),changes),expected)];
});
const changes150=[
 [
  "app",
  "52f12697e3cd294e85bad4e7e6b8b361d8281270",
  [
   [
    409,
    410,
    [
     "{const vrModule=()=>import('./vr-view-compare-1250.js?v=compare-1250');\n"
    ]
   ]
  ],
  "afdf33a3678f1c8c21d9071606541a3ddc316b11"
 ],
 [
  "vr-view",
  "e1f3dd0e94b3e5403bfa1cf600c14e77a46e5b2c",
  [
   [
    4172,
    4173,
    [
     " // Reference: Mouse abdomen, 512 × 0.118 mm × 3 = 181.248 mm.\n",
     " // Round down to a millimetre. The cap is shared by every dataset.\n",
     " const NORMAL_ZOOM_M=.181;\n",
     " const normalZoomM=mm=>Math.min(.30,Math.max(NORMAL_ZOOM_M,Number.isFinite(mm)&&mm>0?mm/1000:0));\n"
    ]
   ]
  ],
  "8b5953d80388cdf2e0bd5169b462d2e618463a8f"
 ]
];

const files150=changes150.map(([n,prior,changes,expected])=>{
 const before=n+'-compare-1249.js';
 return [n+'-compare-1250.js',pin(applyLineEdits(mode==='--emit'?read(join(site,before),prior):pin(files149.find(([f])=>f===before)[1],prior),changes),expected)];
});
const changes151=[
 [
  "app",
  "afdf33a3678f1c8c21d9071606541a3ddc316b11",
  [
   [
    409,
    410,
    [
     "{const vrModule=()=>import('./vr-view-compare-1251.js?v=compare-1251');\n"
    ]
   ]
  ],
  "84be5c8d164e6fab5d5411bb04a6639f06cd84c1"
 ],
 [
  "vr-view",
  "8b5953d80388cdf2e0bd5169b462d2e618463a8f",
  [
   [
    4470,
    4470,
    [
     "  pl.undoPairGen=null; // a new manual drag may move the frame to a different model\n"
    ]
   ],
   [
    5192,
    5192,
    [
     " let scrollAfterBench; // undefined: ordinary selection; null: suppress the cancelled gesture\n"
    ]
   ],
   [
    5211,
    5212,
    [
     "  // Keep only the instance ID and numeric pose, not a reference to a detached model or its textures.\n",
     "  const part=planePart(pl),companion=!part&&planeOwnerPair(pl)?pair:null,owner=part||companion;\n",
     "  const ownerKind=part?'part':companion?'pair':'main',ownerId=part?.uid??companion?.job.gen??null;\n",
     "  const position=owner?tmpIv.set(rest.x,rest.y,rest.z).applyMatrix4(tmpIm.copy(owner.mesh.matrix).invert()):rest;\n",
     "  const quaternion=owner?tmpIq.copy(owner.mesh.quaternion).invert().multiply(pl.obj.quaternion):pl.obj.quaternion;\n",
     "  const snap=Object.freeze({...makeSectionSnapshot({index:i,color:pl.color,cut:pl.cut,side:pl.side,hand:pl.hand,position,quaternion,wasSelected:wasSel,target:pl.target}),ownerKind,ownerId});\n"
    ]
   ],
   [
    5230,
    5230,
    [
     "  const sn=e.snap;\n",
     "  const companion=sn.ownerKind==='pair'&&pair?.on&&pair.mesh.parent===holder&&pair.job.gen===sn.ownerId?pair:null;\n",
     "  const part=sn.ownerKind==='part'&&!sn.target?parts.find(q=>q.uid===sn.ownerId&&q.on&&q.mesh.parent===holder):null;\n",
     "  const owner=part||companion;\n"
    ]
   ],
   [
    5231,
    5232,
    [
     "  if(sn.ownerKind!=='main'&&!owner){\n",
     "   // Do not apply a restored cut to a different model when its original owner is gone.\n",
     "   const nx=secUndo.peek(now);readHead();if(nx&&undoAt)undoBtn.show(undoAt,head,tr('vrSecUndo'),tr('vrSecDeletedShort').replace('{n}',nx.snap.index+1));else undoBtn.hide();\n",
     "   flashMsg(ja?'元の標本や切り出しが表示されていないため、断面は復元しませんでした。':'Section was not restored because its original model is no longer shown.');\n",
     "   return false;\n",
     "  }\n",
     "  const pl=makePlane(plan.color,sn.cut);if(sn.target)setPlaneTarget(pl,sn.target); // selective section: its target comes back with it\n"
    ]
   ],
   [
    5233,
    5234,
    [
     "  if(owner){\n",
     "   pl.obj.position.applyMatrix4(owner.mesh.matrix);\n",
     "   pl.obj.quaternion.premultiply(owner.mesh.quaternion);\n",
     "  }\n",
     "  holder.add(pl.obj);pl.obj.scale.setScalar(planeFrameLocalScale(holder.scale.x));pl.own=!!companion;pl.part=part||null;pl.undoPairGen=pair?.on?pair.job.gen:null;\n",
     "  // Seed the same position used by the live owner check, before the next frame.\n",
     "  const restored=pl.obj.position;pl.px=restored.x;pl.py=restored.y;pl.pz=restored.z;\n"
    ]
   ],
   [
    5461,
    5461,
    [
     "  pl.undoPairGen=null;\n"
    ]
   ],
   [
    6599,
    6600,
    [
     "  let tutHov=-1,hover=-1,scroll=0,scrollHeld=false,undoLit=false,histHov=null;const hoverIds=new Set();\n"
    ]
   ],
   [
    6666,
    6668,
    [
     "   const ay=c.userData.source?.gamepad?.axes?.[3]||0,am=Math.abs(ay);if(am>0.15)scrollHeld=true;if(am>0.15&&!c.userData.stickLock&&wheelOwner!==c&&pw?.c!==c)scroll+=Math.sign(ay)*((am-0.15)/0.85)**2;\n",
     "   {const ws=c.userData.wristScroll;if(ws){if(!isHand(c.userData.source)||!handIn.wristShown||!section.on||!section.selected||!wristScrollKeep(ws.id,bd.wrist?handIn.wristId(bd.wrist.slot):null,handIn.grabbing(c)))c.userData.wristScroll=null;else{scrollHeld=true;scroll+=ws.sign*wristScrollGain(nowF-ws.t0)}}} // a hand holding 断面 ＋／－ on the wrist menu = the stick up / down\n"
    ]
   ],
   [
    6719,
    6721,
    [
     "  if(!scrollHeld)scrollAfterBench=undefined;\n",
     "  if(scrollAfterBench&&(!planes.includes(scrollAfterBench)||!scrollAfterBench.obj.visible))scrollAfterBench=null;\n",
     "  const sp=scrollAfterBench===undefined?section.selected:scrollAfterBench;\n"
    ]
   ],
   [
    6722,
    6722,
    [
     "   const wasBench=bench.active;\n",
     "   if(wasBench){\n",
     "    cancelSceneBenchOnPoseChange();\n",
     "    // Keep targeting the original frame until all scroll inputs are neutral.\n",
     "    // A removed diagnostic frame consumes the gesture; it never retargets to a real section.\n",
     "    scrollAfterBench=section.on&&planes.includes(sp)&&sp.obj.visible?sp:null;\n",
     "   }\n",
     "   if(!wasBench||scrollAfterBench){\n"
    ]
   ],
   [
    6726,
    6726,
    [
     "   }\n"
    ]
   ],
   [
    6757,
    6758,
    [
     "     if(pOn&&!bench.active&&pl.undoPairGen!==pair.job.gen){const o=planeOwnerNow(pl);if(o!==!!pl.own)setPlaneOwner(pl,o)} // the ONE place the holder of a section is decided (from the earlier holder and which box the frame's centre is in)\n"
    ]
   ]
  ],
  "59151eb3dfbeca273ee461c51a9bcaa385845905"
 ]
];

const files151=changes151.map(([n,prior,changes,expected])=>{
 const before=n+'-compare-1250.js';
 return [n+'-compare-1251.js',pin(applyLineEdits(mode==='--emit'?read(join(site,before),prior):pin(files150.find(([f])=>f===before)[1],prior),changes),expected)];
});
const changes152=[
 [
  "app",
  "84be5c8d164e6fab5d5411bb04a6639f06cd84c1",
  [
   [
    409,
    410,
    [
     "{const vrModule=()=>import('./vr-view-compare-1252.js?v=compare-1252');\n"
    ]
   ]
  ],
  "8ca431bdc1f1933ed48c7854d639596f9db88db6"
 ],
 [
  "vr-view",
  "59151eb3dfbeca273ee461c51a9bcaa385845905",
  [
   [
    211,
    216,
    []
   ],
   [
    619,
    620,
    []
   ],
   [
    621,
    624,
    []
   ],
   [
    625,
    630,
    [
     " #define FILLSLOT (knownSlot>=-1?knownSlot:((ctShade>0.5||sliceTint>0.0)?segmentIndexAt(texCoord(p)):-1))\n"
    ]
   ],
   [
    634,
    635,
    [
     " if(sliceTint>0.0){int si=knownSlot>=-1?knownSlot:segmentIndexAt(texCoord(p));if(si>=0)return vec4(mix(vec3(g),regionColor(p,segC[si].rgb,si)*ctLumHU(hu,si),sliceTint),a);}\n"
    ]
   ],
   [
    637,
    640,
    [
     "#define sliceColor(p,rd,ro) sliceColorOf(p,rd,ro,-2)\n"
    ]
   ],
   [
    645,
    646,
    [
     "vec4 sliceColorR(vec3 p,vec3 rd,vec3 ro,int knownSlot){\n",
     "#define REGION_SLOT (knownSlot>=-1?knownSlot:segmentIndexAt(texCoord(p)))\n"
    ]
   ],
   [
    648,
    649,
    [
     " if(sliceSegOnly>0.5){int si=(ctShade>0.5||sliceTint>0.0)?partCapVis(p,regionVis(p,REGION_SLOT)):-1;if(si<0)return vec4(0.0);vec4 sr=vec4(regionColor(p,segC[si].rgb,si)*ctLumHU(hu,si),ctShade>0.5?SEG_ALPHA:sliceTint);sr.rgb=sliceLook(p,sr.rgb,si,rd,ro);return sr;} // 0 % opacity: the segments' region only, no air floor, no grey CT image\n"
    ]
   ],
   [
    650,
    651,
    [
     " if(sliceSegOnly>0.5){int si=(ctShade>0.5||sliceTint>0.0)?regionVis(p,REGION_SLOT):-1;if(si<0)return vec4(0.0);vec4 sr=vec4(regionColor(p,segC[si].rgb,si)*ctLumHU(hu,si),ctShade>0.5?SEG_ALPHA:sliceTint);sr.rgb=sliceLook(p,sr.rgb,si,rd,ro);return sr;} // 0 % opacity: the segments' region only, no air floor, no grey CT image\n"
    ]
   ],
   [
    655,
    656,
    [
     " if(sliceTint>0.0){int si=partCapVis(p,regionVis(p,REGION_SLOT));if(si>=0)return vec4(mix(vec3(g),regionColor(p,segC[si].rgb,si)*ctLumHU(hu,si),sliceTint),a);}\n"
    ]
   ],
   [
    657,
    658,
    [
     " if(sliceTint>0.0){int si=regionVis(p,REGION_SLOT);if(si>=0)return vec4(mix(vec3(g),regionColor(p,segC[si].rgb,si)*ctLumHU(hu,si),sliceTint),a);}\n"
    ]
   ],
   [
    661,
    662,
    [
     "#undef REGION_SLOT\n",
     "#undef sliceColor\n",
     "#define sliceColor(p,rd,ro) sliceColorR(p,rd,ro,-2)\n"
    ]
   ],
   [
    689,
    689,
    [
     "#undef sliceColor\n"
    ]
   ],
   [
    809,
    809,
    [
     "// segmentIndexAt has already read the vector once. Reuse it on both\n",
     "// sides of a boundary; the side test, not a new texture sample, changes.\n",
     "int keptSectionSlot(int first,float tt,vec3 tc,vec3 p){\n",
     " if(first<0||!segCutAt(first,tt,tc,p))return first;\n",
     " for(int s=first+1;s<4;s++)if(segShownW(s)>0.5&&segValue(s)>=0.0&&!segCutAt(s,tt,tc,p))return s;\n",
     " return -1;\n",
     "}\n",
     "int sectionCapSlot(vec3 p,float tt,vec3 o,vec3 dir,float dl,bool ordinary){\n",
     " vec3 tc=texCoord(p);\n",
     " int first=segmentIndexAt(tc);\n",
     " int si=keptSectionSlot(first,ordinary?tt:tt+dl,tc,ordinary?p:o+dir*(tt+dl));\n",
     " return ordinary||si>=0&&segCutAt(si,tt-dl,tc,o+dir*(tt-dl))?si:-1;\n",
     "}\n"
    ]
   ],
   [
    865,
    870,
    [
     "  rawSlot=keptSectionSlot(ci,ts,tc,p);\n",
     "  if(ci<0||rawSlot>=0)return true;\n",
     "  // A coincident dedicated plane can own a slice even where the ordinary\n",
     "  // fill is suppressed. Otherwise keep the ordinary section's prior rule.\n"
    ]
   ],
   [
    875,
    886,
    [
     " int before=keptSectionSlot(ci,ts-dl,tc,o+dir*(ts-dl));\n",
     " int after=keptSectionSlot(ci,ts+dl,tc,o+dir*(ts+dl));\n",
     " if(before==after)return false;\n",
     " if(after>=0&&segCutAt(after,ts-dl,tc,o+dir*(ts-dl))){rawSlot=after;return true;}\n",
     " if(before>=0&&segCutAt(before,ts+dl,tc,o+dir*(ts+dl))){rawSlot=before;return true;}\n",
     " return false;\n"
    ]
   ],
   [
    897,
    899,
    [
     " // surface/cap sets childLook for its own slot before reading the material.\n"
    ]
   ],
   [
    903,
    904,
    [
     " #ifdef VRL_REGIONS\n",
     " return sliceColorR(o+dir*ts,dir,o,rawSlot);\n",
     " #else\n",
     " return sliceColorOf(o+dir*ts,dir,o,rawSlot);\n",
     " #endif\n"
    ]
   ],
   [
    1043,
    1051,
    []
   ],
   [
    1258,
    1259,
    [
     "#ifndef VRL_NO_EVENTS\n"
    ]
   ],
   [
    1264,
    1280,
    []
   ],
   [
    1410,
    1411,
    [
     "   #define SAMPLE_CUT(s) segCutAtHit((s),t,tcO+tcD*t,o+dir*t,childIds)\n"
    ]
   ],
   [
    1412,
    1413,
    [
     "   #define SAMPLE_CUT(s) segCutAt((s),t,tcO+tcD*t,o+dir*t)\n"
    ]
   ],
   [
    1414,
    1414,
    [
     "   if(idx>=0&&sgOn&&SAMPLE_CUT(idx)){\n",
     "    int first=idx;idx=-1;curF=-1.0;\n",
     "    // Strict priority among surviving slots; a rejected sample is not air\n",
     "    // when another visible slot occupies the same classification cell.\n",
     "    if(first<1&&f1>=0.0&&!SAMPLE_CUT(1)){idx=1;curF=f1;}\n",
     "    else if(first<2&&f2>=0.0&&!SAMPLE_CUT(2)){idx=2;curF=f2;}\n",
     "    else if(first<3&&f3>=0.0&&!SAMPLE_CUT(3)){idx=3;curF=f3;}\n",
     "   }\n",
     "#undef SAMPLE_CUT\n"
    ]
   ],
   [
    1518,
    1519,
    [
     "#ifndef VRL_NO_EVENTS\n"
    ]
   ],
   [
    1557,
    1558,
    [
     "    VRL_MP vec4 sc=singleCutSlot>=0?sliceColorOf(o+dir*sliceAt,dir,o,exitCt?singleCutSlot:-2):segSliceColor(sliceAt,o,dir,0.01*step,crossT);\n"
    ]
   ],
   [
    1605,
    1609,
    [
     "#elif defined(VRL_SEGCUT) && !defined(VRL_SHARED_INTERVAL)\n",
     "    int ci=sgOn?sectionCapSlot(cp,capAt,o,dir,0.01*step,segPlane[capPlane]==0):segmentIndexAt(texCoord(cp));\n"
    ]
   ],
   [
    1614,
    1615,
    [
     "    if(sgOn){float dl=0.01*step;\n"
    ]
   ],
   [
    1619,
    1621,
    [
     "#elif defined(VRL_SEGCUT_LIMIT) && !defined(VRL_CHILDREN) && !defined(VRL_PART)\n",
     "     ci=sectionCapSlot(cp,capAt,o,dir,dl,segPlane[capPlane]==0);\n"
    ]
   ],
   [
    1622,
    1625,
    [
     "     {int pi;float ft=segFace(capAt,crossT,segEntering,pi);sgNT=pi>=0?ft:-1.0;sgNP=pi;} // the next dedicated plane's face\n"
    ]
   ],
   [
    1800,
    1801,
    [
     "   #define SAMPLE_CUT(s) segCutAtHit((s),t,tcO+tcD*t,o+dir*t,childIds)\n"
    ]
   ],
   [
    1802,
    1803,
    [
     "   #define SAMPLE_CUT(s) segCutAt((s),t,tcO+tcD*t,o+dir*t)\n"
    ]
   ],
   [
    1804,
    1804,
    [
     "   if(idx>=0&&sgOn&&SAMPLE_CUT(idx)){\n",
     "    int first=idx;idx=-1;curF=-1.0;\n",
     "    // Strict priority among surviving slots; a rejected sample is not air\n",
     "    // when another visible slot occupies the same classification cell.\n",
     "    if(first<1&&f1>=0.0&&!SAMPLE_CUT(1)){idx=1;curF=f1;}\n",
     "    else if(first<2&&f2>=0.0&&!SAMPLE_CUT(2)){idx=2;curF=f2;}\n",
     "    else if(first<3&&f3>=0.0&&!SAMPLE_CUT(3)){idx=3;curF=f3;}\n",
     "   }\n",
     "#undef SAMPLE_CUT\n"
    ]
   ],
   [
    1910,
    1913,
    []
   ],
   [
    1914,
    1915,
    []
   ],
   [
    1956,
    1956,
    [
     "#if defined(VRL_SEGCUT) && !defined(VRL_SHARED_INTERVAL)\n",
     "     if(inside&&sgOn){vec3 p=o+dir*mid;int raw=segmentIndexFromQ(qm);inside=keptSectionSlot(raw,mid,texCoord(p),p)==idx;}\n",
     "     else\n",
     "#endif\n"
    ]
   ],
   [
    1970,
    1970,
    [
     "#if defined(VRL_SEGCUT) && !defined(VRL_SHARED_INTERVAL)\n",
     "     if(inside&&sgOn){vec3 p=o+dir*mid;int raw=segmentIndexFromQ(qm);inside=keptSectionSlot(raw,mid,texCoord(p),p)==idx;}\n",
     "     else\n",
     "#endif\n"
    ]
   ],
   [
    1995,
    2015,
    []
   ],
   [
    2211,
    2212,
    []
   ],
   [
    2221,
    2222,
    []
   ],
   [
    2944,
    2957,
    []
   ],
   [
    3792,
    3804,
    []
   ],
   [
    3810,
    3811,
    []
   ],
   [
    3835,
    3836,
    [
     "   let any=0;\n"
    ]
   ],
   [
    3839,
    3840,
    []
   ],
   [
    3842,
    3845,
    []
   ],
   [
    6946,
    6947,
    [
     "   const requestedVariant=variantKey();\n",
     "   const guardedVariant=benchOn?requestedVariant:variantGuard.step(requestedVariant,nowG);\n",
     "   const vk=segCut.active&&!diagAn.noRegion?requestedVariant:guardedVariant; // the prepared selective shader owns the live plane uniforms\n"
    ]
   ],
   [
    7635,
    7637,
    [
     "   const e=scSelect(vk,!any);\n"
    ]
   ],
   [
    8075,
    8084,
    []
   ],
   [
    8085,
    8098,
    []
   ]
  ],
  "242f04797f90fe85024bbf3fd739060ff002ebda"
 ]
];

const files152=changes152.map(([n,prior,changes,expected])=>{
 const before=n+'-compare-1251.js';
 return [n+'-compare-1252.js',pin(applyLineEdits(mode==='--emit'?read(join(site,before),prior):pin(files151.find(([f])=>f===before)[1],prior),changes),expected)];
});
const changes153=[
 [
  "app",
  "8ca431bdc1f1933ed48c7854d639596f9db88db6",
  [
   [
    409,
    410,
    [
     "{const vrModule=()=>import('./vr-view-compare-1253.js?v=compare-1253');\n"
    ]
   ]
  ],
  "ed8e7b4ec6c9ecd12a7491fadecfec378ea06294"
 ],
 [
  "vr-view",
  "242f04797f90fe85024bbf3fd739060ff002ebda",
  [
   [
    773,
    773,
    [
     "// The upper nibble of the flat-mode value is immutable slot ownership;\n",
     "// visibility and colour overrides do not change a child's parent.\n",
     "#ifdef VRL_CHILDREN\n",
     "bool sectionChildBelongs(int child,int slot){\n",
     " return child>0&&((int(texelFetch(childLut,ivec2(child,1),0).b+0.5)>>(4+slot))&1)==1;\n",
     "}\n",
     "#endif\n"
    ]
   ],
   [
    783,
    784,
    [
     " if(kk||ko){int j=childHideIdAt(tc);if(sectionChildBelongs(j,s)){if(kk)cut=false;if(!cut&&ko)cut=segKidCut(j,pos);}}\n"
    ]
   ],
   [
    794,
    795,
    [
     " if(kk||ko){if(ids.x<0)ids=childIdsAt(tc);int j=ids.y;if(sectionChildBelongs(j,slot)){if(kk)cut=false;if(!cut&&ko)cut=segKidCut(j,pos);}}\n"
    ]
   ],
   [
    909,
    909,
    [
     "\n",
     "// Ordered scheduler for the common selective shader. The march commits\n",
     "// only events no farther than its confirmed surface bracket.\n",
     "#if !defined(VRL_SEGCUT_LIMIT) && !defined(VRL_NO_EVENTS)\n",
     "#define VRL_ORDERED_CUT\n",
     "void drainSectionEvents(float through,float endT,vec3 o,vec3 dir,float dl,\n",
     " float ts[SECTION_PLANES],float crossing[SECTION_PLANES],int entering,int n,\n",
     " inout int next,inout float ct,inout int cpi,inout VRL_MP vec4 acc,\n",
     " inout int lastIndex,out float lastCap){\n",
     " lastCap=-1.0;float lastSlice=-1e30;\n",
     " for(int j=0;j<2*SECTION_PLANES+1;j++){\n",
     "  if(acc.a>ACC_STOP&&!(ct>=0.0&&ct==lastSlice))break;\n",
     "  float sliceAt=next<n?ts[next]:1e30,capAt=ct>=0.0?ct:1e30;\n",
     "  if(sliceAt<=capAt){\n",
     "   if(!(sliceAt<=min(through,endT+1e-5)))break;\n",
     "   next++;lastSlice=sliceAt;\n",
     "   VRL_MP vec4 sc=segSliceColor(sliceAt,o,dir,dl,crossing);\n",
     "   VRL_MP float a=(1.0-acc.a)*sliceOpacity*sc.a;\n",
     "   acc=vec4(acc.rgb+sc.rgb*a,acc.a+a);\n",
     "   continue;\n",
     "  }\n",
     "  if(!(capAt<=min(through,endT)))break;\n",
     "  int plane=cpi,pi;float ft=segFace(capAt,crossing,entering,pi);\n",
     "  ct=pi>=0&&ft<=endT?ft:-1.0;cpi=pi;\n",
     "  vec3 cp=o+dir*capAt;\n",
     "  int ci=sectionCapSlot(cp,capAt,o,dir,dl,segPlane[plane]==0);\n",
     "#ifdef VRL_REGIONS\n",
     "  ci=regionVis(cp,ci);\n",
     "#endif\n",
     "#ifdef VRL_PART\n",
     "  ci=partCapVis(cp,ci);\n",
     "#endif\n",
     "#ifdef VRL_CHILDREN\n",
     "  ci=childVis(cp,ci);\n",
     "  if(ci>=0)childLook(childLookIdAt(texCoord(cp),ci),ci);\n",
     "#endif\n",
     "  if(ci<0)continue;\n",
     "  vec3 col=mix(regionColor(cp,segC[ci].rgb,ci),vec3(1.0),0.22);\n",
     "  float depth=vrlDepth01(capAt,o,halfExt);\n",
     "  VRL_MP vec3 lit=segPlane[plane]>0&&segPlane[plane]!=16?col*(1.0-${DEPTH_FADE}*depth)*${CUT_GAIN}:\n",
     "    vrlRealCut(col,cutPlanes[plane].xyz,-dir,vLightOff,depth);\n",
     "  VRL_MP float a=(1.0-acc.a)*clamp(segA[ci].z,0.03,1.0);\n",
     "  acc=vec4(acc.rgb+lit*a,acc.a+a);depthMark(capAt,a);\n",
     "  lastIndex=ci;lastCap=capAt;\n",
     " }\n",
     "}\n",
     "#endif\n"
    ]
   ],
   [
    1181,
    1182,
    [
     " // When all shown parents end at EXIT planes, none can contribute\n"
    ]
   ],
   [
    1185,
    1187,
    [
     " if(diag==0&&planeCut==0&&segEntering==0&&!sgK&&\n",
     "    sgM!=0&&(sgM&segCutKids)==0&&capT<0.0&&sgNT<0.0&&sliceOpacity<=0.75){\n"
    ]
   ],
   [
    1432,
    1433,
    []
   ],
   [
    1434,
    1435,
    [
     "     hitHid=prevHid;\n"
    ]
   ],
   [
    1437,
    1437,
    [
     "#ifdef VRL_ORDERED_CUT\n",
     "     // A child's own opacity can override the stock opaque assumption.\n",
     "     if(segA[idx].z>=1.0)\n",
     "#endif\n"
    ]
   ],
   [
    1438,
    1439,
    [
     "#endif\n",
     "#if !defined(VRL_OPAQUE) || defined(VRL_ORDERED_CUT)\n"
    ]
   ],
   [
    1459,
    1459,
    [
     "#ifdef VRL_ORDERED_CUT\n",
     "       if(inside&&sgOn){vec3 pt=o+dir*mid;int raw=segmentIndexFromQ(qm);inside=keptSectionSlot(raw,mid,texCoord(pt),pt)==idx;}\n",
     "       else\n",
     "#endif\n"
    ]
   ],
   [
    1466,
    1466,
    [
     "#ifdef VRL_ORDERED_CUT\n",
     "       if(inside&&sgOn){vec3 pt=o+dir*mid;int raw=segmentIndexFromQ(qm);inside=keptSectionSlot(raw,mid,texCoord(pt),pt)==idx;}\n",
     "       else\n",
     "#endif\n"
    ]
   ],
   [
    1492,
    1493,
    [
     "#if !defined(VRL_OPAQUE) || defined(VRL_ORDERED_CUT)\n"
    ]
   ],
   [
    1505,
    1505,
    [
     "#ifdef VRL_ORDERED_CUT\n",
     "   if(t>endT||acc.a>ACC_STOP)break;\n",
     "   iters++;\n",
     "   if(capOn!=0&&capT<0.0&&sgNT>=0.0&&sgNT<=endT){capT=sgNT;capPlane=sgNP;}\n",
     "   sgNT=-1.0;\n",
     "   float drainedCap;\n",
     "   if((capT>=0.0&&capT<=previousT)||(nextSlice<nSlice&&sliceT[nextSlice]<=previousT)){\n",
     "    drainSectionEvents(min(previousT,t),endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,lastIndex,drainedCap);\n",
     "    if(acc.a>ACC_STOP)break;\n",
     "   }\n",
     "#else\n"
    ]
   ],
   [
    1667,
    1667,
    [
     "#endif // VRL_ORDERED_CUT\n",
     "\n"
    ]
   ],
   [
    1827,
    1828,
    []
   ],
   [
    1829,
    1830,
    [
     "     hitHid=prevHid;\n"
    ]
   ],
   [
    1832,
    1832,
    [
     "#ifdef VRL_ORDERED_CUT\n",
     "     // A child's own opacity can override the stock opaque assumption.\n",
     "     if(segA[idx].z>=1.0&&!(capT>=0.0&&capT<=hi))\n",
     "#endif\n"
    ]
   ],
   [
    1833,
    1834,
    [
     "#endif\n",
     "#if !defined(VRL_OPAQUE) || defined(VRL_ORDERED_CUT)\n"
    ]
   ],
   [
    1841,
    1842,
    [
     "     if((1.0-acc.a)*alpha+acc.a>ACC_STOP&&!simple\n",
     "#ifdef VRL_ORDERED_CUT\n",
     "        &&!(capT>=0.0&&capT<=hi)\n",
     "#endif\n",
     "       ){hitIdx=idx;hitLo=lo;hitHi=hi;hitF0=prevF;hitF1=f1;hitIso=iso;hitNb=nb;lastIndex=idx;break;}\n"
    ]
   ],
   [
    1854,
    1854,
    [
     "#ifdef VRL_ORDERED_CUT\n",
     "       if(inside&&sgOn){vec3 pt=o+dir*mid;int raw=segmentIndexFromQ(qm);inside=keptSectionSlot(raw,mid,texCoord(pt),pt)==idx;}\n",
     "       else\n",
     "#endif\n"
    ]
   ],
   [
    1861,
    1861,
    [
     "#ifdef VRL_ORDERED_CUT\n",
     "       if(inside&&sgOn){vec3 pt=o+dir*mid;int raw=segmentIndexFromQ(qm);inside=keptSectionSlot(raw,mid,texCoord(pt),pt)==idx;}\n",
     "       else\n",
     "#endif\n"
    ]
   ],
   [
    1866,
    1866,
    [
     "#ifdef VRL_ORDERED_CUT\n",
     "     if((capT>=0.0&&capT<=hi)||(nextSlice<nSlice&&sliceT[nextSlice]<=hi)){\n",
     "#ifdef VRL_CHILDREN\n",
     "      float keptAlpha=segAC[idx].z;vec4 keptMat=segMC[idx];\n",
     "#endif\n",
     "      float hcap;\n",
     "      drainSectionEvents(hi,endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,lastIndex,hcap);\n",
     "#ifdef VRL_CHILDREN\n",
     "      segAC[idx].z=keptAlpha;segMC[idx]=keptMat;\n",
     "#endif\n",
     "      if(acc.a>ACC_STOP)break;\n",
     "      if(lastIndex==idx&&hcap>=lo){\n",
     "       prevSkip=false;prevValid=true;prevF=curF;\n",
     "#ifdef VRL_HIDE\n",
     "       prevHid=hidNow;\n",
     "#endif\n",
     "       previousT=t;t+=step;continue;\n",
     "      }\n",
     "     }\n",
     "#endif\n"
    ]
   ],
   [
    1887,
    1888,
    [
     "#if !defined(VRL_OPAQUE) || defined(VRL_ORDERED_CUT)\n"
    ]
   ],
   [
    1995,
    1995,
    [
     "#ifdef VRL_ORDERED_CUT\n",
     "   int capOwner=-1;float orderedCap=-1.0;\n",
     "   if((capT>=0.0&&capT<=hi)||(nextSlice<nSlice&&sliceT[nextSlice]<=hi)){\n",
     "#ifdef VRL_CHILDREN\n",
     "    float keptAlpha=segAC[idx].z;vec4 keptMat=segMC[idx];\n",
     "#endif\n",
     "    drainSectionEvents(hi,endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,capOwner,orderedCap);\n",
     "#ifdef VRL_CHILDREN\n",
     "    segAC[idx].z=keptAlpha;segMC[idx]=keptMat;\n",
     "#endif\n",
     "   }\n",
     "   if(acc.a<=ACC_STOP&&!(capOwner==idx&&orderedCap>=lo)){\n",
     "#endif\n"
    ]
   ],
   [
    2006,
    2006,
    [
     "#ifdef VRL_ORDERED_CUT\n",
     "   }\n",
     "#endif\n",
     "\n"
    ]
   ],
   [
    2184,
    2184,
    [
     "#ifdef VRL_ORDERED_CUT\n",
     " if(!hitEnd&&acc.a<=ACC_STOP){\n",
     "  if(capOn!=0&&capT<0.0&&sgNT>=0.0&&sgNT<=endT){capT=sgNT;capPlane=sgNP;}\n",
     "  float finalCap;\n",
     "  drainSectionEvents(endT+1e-5,endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,lastIndex,finalCap);\n",
     " }\n",
     "#else\n"
    ]
   ],
   [
    2193,
    2193,
    [
     "#endif // VRL_ORDERED_CUT\n"
    ]
   ],
   [
    2901,
    2903,
    [
     "    {\n",
     "     const {vars,rays}=segCutMaterials(own,nh,0,u,null,false);\n"
    ]
   ],
   [
    2909,
    2910,
    [
     "      warmSec.keys.add(segCutProgramKey(own,nh,0,false)+'|'+vk);\n"
    ]
   ],
   [
    3772,
    3773,
    [
     "   a[R+o]=lo;a[R+o+1]=Math.max(hi,lo+1e-3);a[R+o+2]=((m&15)<<4)|(!hid&&(segMode[e.key]|0)===1?m&15:0);a[R+o+3]=hid?m:0});\n"
    ]
   ],
   [
    4680,
    4681,
    [
     "  const hv=anyHiddenVoxel(hiddenVoxel(),krg0?(x,y,z,chan)=>{const c=krg0[2*(x+kw0*(y+kh0*z))+1],slot=vp.cls.chan.indexOf(chan);if(c<1||slot<0||!((childList[c-1]?.segMask>>slot)&1))return false;const px=((x+0.5)/kw0-0.5)*2*he0[0],py=(0.5-(y+0.5)/kh0)*2*he0[1],pz=((z+0.5)/kd0-0.5)*2*he0[2];return kp.some(([j,pl])=>j===c&&pl.x*px+pl.y*py+pl.z*pz-pl.w<0)}:null),mh=(cs,bits,tMax=Infinity)=>cs.length?marchClassificationHitInfo(o,q,vp.halfExt,vp.dims,vp.cls,cs,u.cutPlanes.value,u.planeCount.value,bits,0,tMax,hv):null;\n"
    ]
   ],
   [
    4688,
    4690,
    [
     "   // the child segments a parent's plane keeps (segCutKids, the shader's rule: the hide index G names a child of this slot): that channel again without the plane, every voxel that is not a child skipped\n",
     "   const kc=P?.child;if(((u.segCutKids.value>>s)&1)&&kc?.rg&&kc.dims.join()===vp.dims.join()){const [kw,kh]=vp.dims,krg=kc.rg,hk=marchClassificationHitInfo(o,q,vp.halfExt,vp.dims,vp.cls,[vp.cls.chan[s]],u.cutPlanes.value,u.planeCount.value,u.planeCut.value,0,bestT(),anyHiddenVoxel(hv,(x,y,z)=>!((childList[krg[2*(x+kw*(y+kh*z))+1]-1]?.segMask>>s)&1)));if(hk&&(!hi||hk.t<hi.t))hi=hk}}\n"
    ]
   ],
   [
    6981,
    6982,
    [
     "        // Reuse the draw only for a pre-cleared solo peripheral view.\n"
    ]
   ],
   [
    6985,
    6988,
    [
     "           rayMesh.material.visible&&rayMesh.layers.test(sub.layers)&&!sub.isArrayCamera){\n"
    ]
   ],
   [
    7225,
    7226,
    [
     "   if(saved&&grid===cbGrid&&cbSame(cbSource,cbInputs()))cbResume={u,saved};\n"
    ]
   ],
   [
    7370,
    7372,
    [
     "      !parts.length&&!pair?.on&&!ui.swapBusy&&!comboT?.rb?.busy&&cbSame(cbSource,cbInputs())&&\n"
    ]
   ],
   [
    7563,
    7574,
    [
     "  const scSelect=(vk,compile=true)=>scEnsure(vk,compile);\n"
    ]
   ],
   [
    7927,
    7928,
    []
   ],
   [
    7933,
    7934,
    [
     "   const prevStatus=segCut.status;scS.ready=null;let drawLimit=0,targetMask=0,visibleCuts=false,cellsWanted=false;\n"
    ]
   ],
   [
    7941,
    7942,
    [
     "    let why='',fieldStatus='',fieldSlot=-1;\n"
    ]
   ],
   [
    7996,
    7999,
    [
     "      if((st==='error'||scS.upFailKey===key&&!canRetry)&&!childResident)fieldStatus=ja?'使えません（場の作成に失敗）':'failed to build the field';\n",
     "      else if(scS.upFailKey===key&&!childResident)fieldStatus=ja?'準備中：操作が落ち着いたら再試行します':'preparing: will retry when idle';\n",
     "      else if(!(scS.tex&&scS.texKey===scS.want))fieldStatus=ja?(scS.upTex?'準備中：場をGPUへ転送中':st==='feeding'?'準備中：場の入力を送っています '+Math.floor(scS.mgr.fed*10)*10+'%':'準備中：場を作っています'):'preparing the field';\n"
    ]
   ],
   [
    8001,
    8002,
    [
     "    if(slot>=0&&!fieldStatus&&scS.tex)fieldSlot=slot;\n"
    ]
   ],
   [
    8003,
    8008,
    [
     "    segCut.limit=0;segCut.shared=false;\n"
    ]
   ],
   [
    8015,
    8016,
    [
     "      const normal=!parts.length?scS.sets.get(segCutProgramKey(setKey,false,0,false)):null;\n"
    ]
   ],
   [
    8018,
    8032,
    []
   ],
   [
    8058,
    8059,
    [
     "     u.segCutKids.value=kidsM;u.segKidsAll.value=all;u.segCutMask.value=fieldSlot>=0?1<<fieldSlot:0;u.segCutField.value=fieldSlot>=0?scS.tex:dummyEdit;\n"
    ]
   ],
   [
    8060,
    8061,
    [
     "     if(fieldSlot>=0&&!kids&&skip?.texture&&skip.field===scS.tex&&u.clsTex.value===t.combo&&(settings.skipDiag|0)!==0&&(vis&~(skip.mask|(1<<slot)))===0&&(skip.uploaded||!cellInputBusy())){\n"
    ]
   ],
   [
    8062,
    8063,
    [
     "     }else if(kids&&skip?.cells&&fieldSlot>=0&&setKey==='C'&&(vk==='combined'||vk==='combined4')&&\n"
    ]
   ],
   [
    8076,
    8077,
    [
     "    segCut.status=segCut.active?(ja?'専用断面 '+ded.length+' 枚：対象のセグメントだけを切っています':ded.length+' section(s) with a target: each cuts its own segment only')+(slot>=0&&scS.lastMs>=0?(ja?'（場の作成 ':' (field ')+(scS.lastMs/1000).toFixed(1)+(ja?' 秒）':' s)'):'')+(why||fieldStatus?' / '+(why||fieldStatus):''):why;\n"
    ]
   ],
   [
    8079,
    8080,
    []
   ]
  ],
  "2db4694220bd9b86dee13f068bafd01cb94a6ada"
 ]
];

const files153=changes153.map(([n,prior,changes,expected])=>{
 const before=n+'-compare-1252.js';
 return [n+'-compare-1253.js',pin(applyLineEdits(mode==='--emit'?read(join(site,before),prior):pin(files152.find(([f])=>f===before)[1],prior),changes),expected)];
});
const changes154=[
 [
  "app",
  "ed8e7b4ec6c9ecd12a7491fadecfec378ea06294",
  [
   [
    409,
    410,
    [
     "{const vrModule=()=>import('./vr-view-compare-1254.js?v=compare-1254');\n"
    ]
   ]
  ],
  "8a02cc0241dc695bf6d3ae915ee1439e11ac47aa"
 ],
 [
  "vr-view",
  "2db4694220bd9b86dee13f068bafd01cb94a6ada",
  [
   [
    812,
    817,
    [
     "// Evaluate open-sided limits at this crossing, not at offset sample\n",
     "// points. Adjacent representable crossings still own separate events.\n",
     "bool intervalCutsSide(float tt,float enterT,float exitT,bool after){\n",
     " return after?(tt<enterT||tt>=exitT):(tt<=enterT||tt>exitT);\n",
     "}\n",
     "bool sectionCutsSide(int s,float tt,vec3 tc,vec3 o,vec3 dir,float crossing[SECTION_PLANES],bool after){\n",
     "#ifdef VRL_SHARED_INTERVAL\n",
     " return ((segCutMask>>s)&1)==1&&intervalCutsSide(tt,cutS,cutE,after);\n",
     "#else\n",
     " bool cut=((sgM>>s)&1)==1&&intervalCutsSide(tt,sgS[s],sgE[s],after);\n",
     "#ifdef VRL_CHILDREN\n",
     " bool childSide=sgK&&intervalCutsSide(tt,sgKS,sgKE,after);\n",
     " bool keepsChild=cut&&((segCutKids>>s)&1)==1;\n",
     " if(childSide||keepsChild){\n",
     "  int child=childHideIdAt(tc);\n",
     "  if(sectionChildBelongs(child,s)){\n",
     "   if(!childSide)return false;\n",
     "   for(int i=0;i<SECTION_PLANES;i++){\n",
     "    if(i>=planeCount)break;\n",
     "    if(segPlane[i]!=16+child)continue;\n",
     "    vec4 pl=cutPlanes[i];float slope=dot(pl.xyz,dir);\n",
     "    if(abs(slope)<=1e-8){\n",
     "     if(dot(pl.xyz,o)-pl.w<0.0)return true;\n",
     "    }else{\n",
     "     float cr=crossing[i];\n",
     "     if(slope>0.0?(after?tt<cr:tt<=cr):(after?tt>=cr:tt>cr))return true;\n",
     "    }\n",
     "   }\n",
     "   return false;\n",
     "  }\n",
     " }\n",
     "#endif\n",
     " return cut;\n",
     "#endif\n",
     "}\n",
     "int sectionSideSlot(int first,float tt,vec3 tc,vec3 o,vec3 dir,float crossing[SECTION_PLANES],bool after){\n",
     " if(first<0||!sectionCutsSide(first,tt,tc,o,dir,crossing,after))return first;\n",
     " for(int s=first+1;s<4;s++)if(segShownW(s)>0.5&&segValue(s)>=0.0&&!sectionCutsSide(s,tt,tc,o,dir,crossing,after))return s;\n",
     " return -1;\n",
     "}\n",
     "int sectionCapSlot(vec3 p,float tt,vec3 o,vec3 dir,float crossing[SECTION_PLANES],bool ordinary){\n",
     " vec3 tc=texCoord(p);int first=segmentIndexAt(tc);\n",
     " if(ordinary)return keptSectionSlot(first,tt,tc,p);\n",
     " int si=sectionSideSlot(first,tt,tc,o,dir,crossing,true);\n",
     " return si>=0&&sectionCutsSide(si,tt,tc,o,dir,crossing,false)?si:-1;\n"
    ]
   ],
   [
    862,
    863,
    [
     " bool before=intervalCutsSide(ts,cutS,cutE,false),after=intervalCutsSide(ts,cutS,cutE,true);\n"
    ]
   ],
   [
    883,
    885,
    [
     " int before=sectionSideSlot(ci,ts,tc,o,dir,ct,false);\n",
     " int after=sectionSideSlot(ci,ts,tc,o,dir,ct,true);\n"
    ]
   ],
   [
    886,
    888,
    [
     " if(after>=0&&sectionCutsSide(after,ts,tc,o,dir,ct,false)){rawSlot=after;return true;}\n",
     " if(before>=0&&sectionCutsSide(before,ts,tc,o,dir,ct,true)){rawSlot=before;return true;}\n"
    ]
   ],
   [
    917,
    920,
    [
     "#endif // VRL_SEGCUT\n",
     "\n",
     "// Ordinary-only and selective draws share the same event depth ordering.\n",
     "// Commit a slice or cap only when it is no farther than the confirmed\n",
     "// surface bracket. The no-events material never compiles the scheduler.\n",
     "#if !defined(VRL_SEGCUT_LIMIT) && !defined(VRL_NO_EVENTS) && !defined(VRL_SHARED_INTERVAL) && !defined(VRL_FIXED_CUT_QUEUE)\n"
    ]
   ],
   [
    932,
    932,
    [
     "#ifdef VRL_SEGCUT\n"
    ]
   ],
   [
    933,
    933,
    [
     "#else\n",
     "   VRL_MP vec4 sc=sliceColor(o+dir*sliceAt,dir,o);\n",
     "#endif\n"
    ]
   ],
   [
    938,
    939,
    [
     "  int plane=cpi;vec3 cp=o+dir*capAt;\n",
     "#ifdef VRL_SEGCUT\n",
     "  int pi;float ft=segFace(capAt,crossing,entering,pi);\n"
    ]
   ],
   [
    940,
    942,
    [
     "  int ci=sectionCapSlot(cp,capAt,o,dir,crossing,segPlane[plane]==0);\n",
     "#else\n",
     "  ct=-1.0;cpi=-1;\n",
     "  int ci=segmentIndexAt(texCoord(cp));\n",
     "#endif\n"
    ]
   ],
   [
    955,
    956,
    [
     "  VRL_MP vec3 lit=\n",
     "#ifdef VRL_SEGCUT\n",
     "    segPlane[plane]>0&&segPlane[plane]!=16?col*(1.0-${DEPTH_FADE}*depth)*${CUT_GAIN}:\n",
     "#endif\n"
    ]
   ],
   [
    963,
    963,
    [
     "#if defined(VRL_PART) && defined(VRL_HIDE)\n",
     "// Match the deferred march: select the first classified slot kept by its\n",
     "// dedicated planes, then test that slot's cutout/hidden state.\n",
     "int hiddenRecoverySlot(VRL_MP vec4 f,float tt,vec3 tc,vec3 p){\n",
     " for(int s=0;s<4;s++){\n",
     "  if(!(f[s]>=0.0))continue;\n",
     "#ifdef VRL_SEGCUT\n",
     "  if(segCutAt(s,tt,tc,p))continue;\n",
     "#endif\n",
     "  return hideAt(tc,s)?-1:s;\n",
     " }\n",
     " return -1;\n",
     "}\n"
    ]
   ],
   [
    983,
    983,
    [
     "#if defined(VRL_ORDERED_CUT) || defined(VRL_SEGCUT)\n",
     " int segEntering=0;\n",
     "#endif\n"
    ]
   ],
   [
    1004,
    1005,
    []
   ],
   [
    1490,
    1491,
    [
     "#if defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT)\n"
    ]
   ],
   [
    1496,
    1497,
    [
     "#if !defined(VRL_OPAQUE) || (defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT))\n"
    ]
   ],
   [
    1517,
    1518,
    [
     "#if defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT)\n"
    ]
   ],
   [
    1528,
    1529,
    [
     "#if defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT)\n"
    ]
   ],
   [
    1558,
    1559,
    [
     "#if !defined(VRL_OPAQUE) || (defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT))\n"
    ]
   ],
   [
    1574,
    1574,
    [
     "#ifdef VRL_SEGCUT\n"
    ]
   ],
   [
    1576,
    1576,
    [
     "#endif\n"
    ]
   ],
   [
    1667,
    1668,
    [
     "    int ci=sgOn?sectionCapSlot(cp,capAt,o,dir,crossT,segPlane[capPlane]==0):segmentIndexAt(texCoord(cp));\n"
    ]
   ],
   [
    1679,
    1680,
    [
     "     ci=sectionCapSlot(cp,capAt,o,dir,crossT,segPlane[capPlane]==0);\n"
    ]
   ],
   [
    1941,
    1942,
    [
     "#if defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT)\n"
    ]
   ],
   [
    1952,
    1953,
    [
     "#if defined(VRL_ORDERED_CUT) && defined(VRL_SEGCUT)\n"
    ]
   ],
   [
    2066,
    2066,
    [
     "#if defined(VRL_HIDE) && defined(VRL_PART)\n",
     "      if(needFourth||hitHid)\n",
     "#else\n"
    ]
   ],
   [
    2067,
    2067,
    [
     "#endif\n"
    ]
   ],
   [
    2070,
    2071,
    [
     "      bool inside;\n",
     "#if defined(VRL_HIDE) && defined(VRL_PART)\n",
     "      // Leave the single-slot predicate below unchanged on ordinary hits.\n",
     "      if(hitHid){VRL_MP vec4 qmc=qm-0.5;\n",
     "       VRL_MP vec4 f=vec4(dot(qmc,sel0)-off0,dot(qmc,sel1)-off1,dot(qmc,sel2)-off2,dot(qmc,sel3)-off3);\n",
     "       inside=hiddenRecoverySlot(f,mid,tcO+tcD*mid,o+dir*mid)>=0;\n",
     "      }else\n",
     "#endif\n",
     "      {inside=qm[cIdx]>=0.5;\n"
    ]
   ],
   [
    2081,
    2087,
    []
   ],
   [
    2089,
    2090,
    [
     "      }\n"
    ]
   ],
   [
    2097,
    2098,
    [
     "    VRL_MP vec4 qbc=qb-0.5;\n",
     "    VRL_MP vec4 f=vec4(dot(qbc,sel0)-off0,dot(qbc,sel1)-off1,dot(qbc,sel2)-off2,dot(qbc,sel3)-off3);\n",
     "    int sb=hiddenRecoverySlot(f,hi,tb,o+dir*hi);\n"
    ]
   ],
   [
    2150,
    2150,
    [
     "#if defined(VRL_ORDERED_CUT) && !defined(VRL_SEGCUT)\n",
     "  float drainedCap;\n",
     "  if((capT>=0.0&&capT<=previousT)||(nextSlice<nSlice&&sliceT[nextSlice]<=previousT)){\n",
     "   drainSectionEvents(min(previousT,t),endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,lastIndex,drainedCap);\n",
     "   if(acc.a>ACC_STOP)break;\n",
     "  }\n",
     "#else\n"
    ]
   ],
   [
    2151,
    2152,
    [
     "   // legacy selective/raw and bounded materials\n"
    ]
   ],
   [
    2189,
    2189,
    [
     "#endif\n"
    ]
   ],
   [
    2281,
    2281,
    [
     "#if defined(VRL_ORDERED_CUT) && !defined(VRL_SEGCUT)\n",
     "     if((capT>=0.0&&capT<=hi)||(nextSlice<nSlice&&sliceT[nextSlice]<=hi)){\n",
     "#ifdef VRL_CHILDREN\n",
     "      float keptAlpha=segAC[idx].z;vec4 keptMat=segMC[idx];\n",
     "#endif\n",
     "      float hcap;\n",
     "      drainSectionEvents(hi,endT,o,dir,0.01*step,sliceT,crossT,segEntering,nSlice,nextSlice,capT,capPlane,acc,lastIndex,hcap);\n",
     "#ifdef VRL_CHILDREN\n",
     "      segAC[idx].z=keptAlpha;segMC[idx]=keptMat;\n",
     "#endif\n",
     "      if(acc.a>ACC_STOP)break;\n",
     "      if(lastIndex==idx&&hcap>=lo){\n",
     "       prevValid=true;prevF=curF;\n",
     "#ifdef VRL_HIDE\n",
     "       prevHid=hidNow;\n",
     "#endif\n",
     "       previousT=t;t=nextT;continue;\n",
     "      }\n",
     "     }\n",
     "#endif\n"
    ]
   ],
   [
    2318,
    2318,
    [
     "#ifdef VRL_SEGCUT\n"
    ]
   ],
   [
    2319,
    2319,
    [
     "#endif\n"
    ]
   ]
  ],
  "a958901c35d5acdab74f0e064a105005a431d137"
 ]
];

const files154=changes154.map(([n,prior,changes,expected])=>{
 const before=n+'-compare-1253.js';
 return [n+'-compare-1254.js',pin(applyLineEdits(mode==='--emit'?read(join(site,before),prior):pin(files153.find(([f])=>f===before)[1],prior),changes),expected)];
});
for(const [,source] of files154)execFileSync(process.execPath,['--input-type=module','--check'],{input:source});
if(mode==='--check')for(const test of ['near-test.mjs','regression.mjs'])execFileSync(process.execPath,['tools/pr60-render1254/'+test],{input:files154.find(([f])=>f==='vr-view-compare-1254.js')[1],stdio:['pipe','inherit','inherit']});
if(mode==='--emit'){
 const nav=apply(read(join(site,'index.html'),'872badba4cfbf18fda2428ffe38c0f0f2b5e9a01'),[
  ['href="./1253.html"','href="./1254.html"'],['>1253：断面の順序と描画経路を統一した版を開く</a>','>1254：通常・近接断面と切り出し後の描画を修正した版を開く</a>']]);
 const html=apply(read(join(site,'1253.html'),'baade32a9b20fbb54da78aadb4c9c570c24305f7'),[
  ['compare-1253','compare-1254',3],['1253：断面の描画を共通化し、手前の組織に奥のCTが重なる問題を修正した比較版です。','1254：通常断面の深さ順、切り出し後の組織選択、近接断面の前後判定を修正した比較版です。'],['./1251.html','./1253.html'],['1251に戻る','1253に戻る']]);
 const out=[['1254.html',html],...files154];
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
 console.log(JSON.stringify(Object.fromEntries([...out,['index.html',nav]].map(([p,b])=>[p,hash(b)]))));
}
