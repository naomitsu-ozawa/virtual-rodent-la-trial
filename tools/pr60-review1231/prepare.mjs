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
const base='b46f91fd74988c970f257f9ac3af4a1d55dc882b';
function original(){
 if(mode==='--emit')return read(join(site,'vr-view-compare-1230.js'),base);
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
 return pin(applyLineEdits(from1229,JSON.parse(priorEdits[0])),base);
}
const applyLineEdits=(s,edits)=>{
 const lines=s.split(/(?<=\n)/);
 for(let i=edits.length-1;i>=0;i--){const [from,to,repl]=edits[i];lines.splice(from,to-from,...repl)}
 return lines.join('')
};

const edits=[
 [
  15,
  16,
  [
   "import { CHUNK as VR_PACK_CHUNK, packEntry, storeEntry, loadEntry, pruneSiblings, removeOldBuilds, storeStatus, noteStore, partsOf, keyOfParts, explainMiss, isStandardOpen, copyPackedSlice } from './vr-prep-cache.js?v=20261215-build9022';\n"
  ]
 ],
 [
  76,
  77,
  [
   "import { MAX_SECTION_PLANES, MAX_DEDICATED_SECTIONS, canAddDedicatedSection, sharedSectionInterval, nextPlaneColor, frameDepthTest, ARROW_LEN, ARROW_FLASH_MS, arrowFade, arrowShown, tagBehindTissue, sectionPage, pageOfPlane, SECTION_ROWS_PER_PAGE, FLING_UNDO_MS, FLING_DEBUG_MS, createVelocityTracker, flingDecision, frameOutOfView, outOfViewNow, createOutOfViewTracker, outOfViewRelease, flingDebugLines, capVelocity, flyStep, makeSectionSnapshot, restorePlan, createSectionUndo, undoButtonPlace } from './vr-section-frame.js?v=20261215-build9022';\n"
  ]
 ],
 [
  849,
  850,
  [
   " vec3 p=o+dir*ts;int ci=segmentIndexAt(texCoord(p));rawSlot=ci;\n",
   "#if defined(VRL_CHILDREN) && !defined(VRL_PART)\n",
   " // Classify the same nearest child cell on both sides of a crossing;\n",
   " // each side still uses its own exact space position for child planes.\n",
   " if(ci<0)return false;\n",
   " ivec2 ids=ivec2(-1);\n",
   " bool before=segCutAtHit(ci,ts-dl,texCoord(p),o+dir*(ts-dl),ids);\n",
   " bool after=segCutAtHit(ci,ts+dl,texCoord(p),o+dir*(ts+dl),ids);\n",
   " return before!=after;\n",
   "#else\n",
   " return ci>=0&&segCutAt(ci,ts-dl,texCoord(p),o+dir*(ts-dl))!=segCutAt(ci,ts+dl,texCoord(p),o+dir*(ts+dl));\n",
   "#endif\n"
  ]
 ],
 [
  859,
  863,
  [
   " // Rejected cuts contribute no tint, HU or material. Every subsequent\n",
   " // surface/cap sets childLook for its own slot before reading the material;\n",
   " // terminal CT is host-gated to sliceSegOnly == 0.\n",
   " if(!showSlice)return vec4(0.0);\n",
   " return sliceColorC(o+dir*ts,dir,o,rawSlot);\n"
  ]
 ],
 [
  1456,
  1456,
  [
   "#ifdef VRL_C3_CELLS\n",
   "   // A jump can leave the sampled interval after crossing the last cap.\n",
   "   // Process only that pending event; do not sample beyond endT.\n",
   "   if((t>endT&&capT<0.0)||acc.a>ACC_STOP)break;\n",
   "#else\n"
  ]
 ],
 [
  1457,
  1457,
  [
   "#endif\n"
  ]
 ],
 [
  1465,
  1465,
  [
   "#ifdef VRL_C3_CELLS\n",
   "   // A tied fill and cap form one event. Do not paint a future cap's\n",
   "   // fill early: 0.95 rounds above ACC_STOP in an FP16 accumulator.\n",
   "   // Only overdue caps advance the loop, one crossing per iteration.\n",
   "   for(int phase=0;phase<=SECTION_PLANES;phase++){\n",
   "   while(HAS_SLICE&&SLICE_HEAD<=horizon&&!(t<capT&&SLICE_HEAD==capT)){\n",
   "#else\n"
  ]
 ],
 [
  1467,
  1467,
  [
   "#endif\n"
  ]
 ],
 [
  1583,
  1583,
  [
   "#ifdef VRL_C3_CELLS\n",
   "   // A rejected crossing must not allow a later sample to get in front\n",
   "   // of a second, already due cap. Keep exact tie and distance ordering.\n",
   "   if(sgNT>=0.0&&capOn!=0&&sgNT<=endT){capT=sgNT;capPlane=sgNP;}\n",
   "   sgNT=-1.0;\n",
   "   horizon=capT>=0.0?min(sliceEnd,capT):sliceEnd;\n",
   "   if((capT<0.0||t<capT)&&(!HAS_SLICE||SLICE_HEAD>horizon))break;\n",
   "   }\n",
   "   if(t>endT)break;\n",
   "#else\n"
  ]
 ],
 [
  1586,
  1586,
  [
   "#endif\n"
  ]
 ],
 [
  2456,
  2456,
  [
   "const previewSource=/^vr-view-compare-([0-9]{4})\\.js$/.exec(new URL(import.meta.url).pathname.split('/').pop())?.[1]||APP_BUILD;\n",
   "const previewLogBuild=previewSource===APP_BUILD?APP_BUILD:APP_BUILD+'-pr60-'+previewSource;\n"
  ]
 ],
 [
  2486,
  2487,
  [
   "   return {schema:'vrl-zoom-noise-1',source:previewSource,appBuild:APP_BUILD,mode,end:{ms:endMs,marker:'exit-proxy-not-noise-onset',reason:fault|| (nearEnd?'app-exit-requested':'session-ended'),appExitRequestMs:nearEnd?round(exitAt-t0):null},spanMs:span,lastDrawMs,capacity:ring.length,overwritten:Math.max(0,total-ring.length),\n"
  ]
 ],
 [
  2500,
  2501,
  [
   " save.onclick=()=>{try{const url=URL.createObjectURL(new Blob([log.text()],{type:'text/plain'})),a=document.createElement('a');a.href=url;a.download=partLogFileName(previewLogBuild,new Date());document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)}catch(e){console.warn(e)}};\n"
  ]
 ],
 [
  2505,
  2506,
  [
   "  z.onclick=()=>{try{const url=URL.createObjectURL(new Blob([JSON.stringify(zoomResult,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='vrl-noise-'+previewSource+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)}catch(e){console.warn(e)}};\n"
  ]
 ],
 [
  2748,
  2748,
  [
   " if(P.combo&&changedCombo.has(P.combo.data)){\n",
   "  try{await restorePreparedCombo(P,()=>{if(gen!==prepareGen||running)throw new Error('VR preparation cancelled')})}\n",
   "  catch(e){if(gen!==prepareGen||running)return null;console.warn('VR cache: rebuilding combo',e);P.combo=null}\n",
   "  if(gen!==prepareGen||running)return null;\n",
   " }\n"
  ]
 ],
 [
  2953,
  2953,
  [
   "// Visibility rebuilds write only the fourth byte of a live, shared combo.\n",
   "// The archive (including old entries) and the next session must see the\n",
   "// original mask's distance, even during a partially completed rebuild.\n",
   "const changedCombo=new WeakSet();\n",
   "const restoreAlphaOf=(dist,chan,mask,n)=>{\n",
   " const C=dist?.C,d=dist?.data;\n",
   " if(!(d instanceof Uint8Array)||![1,2,4].includes(C)||d.length!==n*C||!chan||chan.length!==4||\n",
   "    !Number.isInteger(mask)||mask<0||mask>15)throw new Error('VR cache: invalid combo inputs');\n",
   " const used=[];\n",
   " for(let s=0;s<4;s++){\n",
   "  const c=chan[s];if(!Number.isInteger(c)||c< -1||c>=C)throw new Error('VR cache: invalid combo channel');\n",
   "  if(c>=0&&(mask&(1<<s)))used.push(c);\n",
   " }\n",
   " const [a=-1,b=-1,c=-1,e=-1]=used;\n",
   " return (rgba,offset)=>{\n",
   "  if(!(rgba instanceof Uint8Array)||rgba.length%4||offset<0||offset+rgba.length/4>n)throw new Error('VR cache: invalid combo slice');\n",
   "  for(let j=3,i=offset*C;j<rgba.length;j+=4,i+=C){\n",
   "   let m=a<0?255:d[i+a];if(b>=0&&d[i+b]<m)m=d[i+b];if(c>=0&&d[i+c]<m)m=d[i+c];if(e>=0&&d[i+e]<m)m=d[i+e];rgba[j]=m;\n",
   "  }\n",
   " };\n",
   "};\n",
   "// packEntry retains the arrays and slices them later. Repair only a copy\n",
   "// already made by sliceOf, never the live texture or a full-size duplicate.\n",
   "const comboStoreTarget=(cache,packed,m)=>{\n",
   " if(!m.combo)return cache;\n",
   " const ai=packed.list.findIndex(([k])=>k==='combo'),data=packed.list[ai]?.[1];\n",
   " const n=prod(m.dims);if(!data||data.length!==n*4)throw new Error('VR cache: missing combo data');\n",
   " const fix=restoreAlphaOf({C:m.dist?.C,data:packed.list.find(([k])=>k==='distData')?.[1]},m.cls?.chan,m.combo.mask,n);\n",
   " return {async begin(...args){\n",
   "  const w=await cache.begin(...args);\n",
   "  return {abort:()=>w.abort(),commit:()=>w.commit(),write(i,bytes){\n",
   "   const e=packed.index[i];if(e.ai===ai&&changedCombo.has(data))fix(bytes,e.c*(VR_PACK_CHUNK/4));\n",
   "   return w.write(i,bytes);\n",
   "  }};\n",
   " }};\n",
   "};\n",
   "const repairComboBytes=async(data,dist,chan,mask,n,alive)=>{\n",
   " const fix=restoreAlphaOf(dist,chan,mask,n);\n",
   " let start=performance.now();\n",
   " for(let i=0;i<n;i+=65536){\n",
   "  alive();fix(data.subarray(i*4,Math.min(n,i+65536)*4),i);\n",
   "  if(i+65536<n&&performance.now()-start>=2){await yieldMain();start=performance.now()}\n",
   " }\n",
   "};\n",
   "const restoreStoredCombo=async(D,small,alive)=>{\n",
   " const {meta:m,arrays:a}=D;\n",
   " if(m.combo&&m.combo.canonical!==1)await repairComboBytes(a.combo,{C:m.dist.C,data:a.distData},m.cls.chan,m.combo.mask,prod(small.dims),alive);\n",
   "};\n",
   "const restorePreparedCombo=async(P,alive)=>{\n",
   " const x=P.combo;if(!x||!changedCombo.has(x.data))return;\n",
   " await repairComboBytes(x.data,P.dist,P.cls.chan,x.mask,prod(x.dims),alive);\n",
   " changedCombo.delete(x.data);\n",
   "};\n"
  ]
 ],
 [
  2959,
  2960,
  [
   " if(m.edit.hasData&&(!a.editData||a.editData.length!==n*4))return false;if((a.regionRg&&a.regionRg.length!==n*2)||(a.childRg&&a.childRg.length!==n*2))return false;if((m.thin||[]).some(t=>!a['thinIdx'+t.si]))return false;if(m.combo&&(!m.dist||!m.cls||!a.combo||a.combo.length!==n*4||m.combo.dims.join()!==m.dims.join()))return false;return true}catch{return false}};\n"
  ]
 ],
 [
  3008,
  3009,
  [
   "const vrSaveGate={hold:false,flushing:false,flushToken:null,holdTimer:0,frame:{live:false,fast:0,slow:0,last:0,target:1000/72,n:0}};\n"
  ]
 ],
 [
  3017,
  3018,
  [
   "  region:{colors:P.region.colors,segs:P.region.segs,list:P.region.list},...(P.child?{child:{list:P.child.list}}:{}),combo:P.combo?{mask:P.combo.mask,dims:P.combo.dims,canonical:1}:null,thin:(P.thin||[]).map(t=>({si:t.si,lo:t.lo,hi:t.hi}))},arrays:[...(P.thin||[]).map(t=>['thinIdx'+t.si,t.idx]),['editData',P.edit.data],['clsData',P.cls?.data],['distData',P.dist?.data],['regionData',P.region.data],['regionRg',P.region.rg],['childRg',P.child?.rg],['combo',P.combo?.data],['cls4',P.cls4],['occFull',P.occFull],['occHalf',P.occHalf]]});\n"
  ]
 ],
 [
  3032,
  3033,
  [
   "     ok=await storeEntry(comboStoreTarget(vc.cache,packed,t.meta),t.key,info,packed,{isCancelled:cancelled,onProgress,pause:async ms=>{await new Promise(r=>setTimeout(r,ms+vrStoreSlowMs));await calm()}});\n"
  ]
 ],
 [
  3050,
  3052,
  [
   " const token=vrSaveGate.flushToken={};vrSaveGate.flushing=true;\n",
   " try{onWait();await withTimeout(vrStoreChain.p,maxMs,'save')}catch(e){console.warn('VR data cache: the saves did not finish before the switch',e)}finally{if(vrSaveGate.flushToken===token){vrSaveGate.flushToken=null;vrSaveGate.flushing=false}}\n"
  ]
 ],
 [
  3151,
  3152,
  [
   "    if(D&&(!vrDerivedEntryOk(D,small)||(D.meta.combo&&D.meta.combo.mask!==comboMask))){D=null;cinfo.derivedWhy={code:'damaged'}}\n",
   "    else if(D){await restoreStoredCombo(D,small,alive);alive()}\n"
  ]
 ],
 [
  3400,
  3401,
  [
   " if(running||ctCacheImmersiveRequests)return;\n"
  ]
 ],
 [
  3413,
  3414,
  [
   " const partLog=createPartLog();partLog.setMeta({build:previewLogBuild,startedAt:Date.now(),ua:globalThis.navigator?.userAgent||'',mode,language});\n"
  ]
 ],
 [
  3439,
  3440,
  [
   " }catch(e){\n",
   "  // Permission rejected before the ordinary XR end handler can run.\n",
   "  try{ltObs?.disconnect()}catch{}\n",
   "  if(gpu)gpuPrepared=gpu;else{renderer.dispose();try{renderer.forceContextLoss?.()}catch{}renderer.domElement.remove()}\n",
   "  startCtCacheRecovery(prepared,prepareGen);throw e\n",
   " }\n",
   " const ownsSession=()=>running?.session===session;\n"
  ]
 ],
 [
  3890,
  3891,
  [
   "  if(r.fire){ui.swapArm=null;void swapData(setId)}else{ui.swapArm={id:setId,until:r.armedUntil};setTimeout(()=>{if(ownsSession())menu.refresh()},RESET_ARM_MS+80)}\n"
  ]
 ],
 [
  3951,
  3952,
  [
   "  const o=bhOut;o.bodyPick=undefined;o.menu=menuHit(c);o.help=helpHit(c);o.hist=histHit(c);o.wheel=ringHit(c,wheel);o.pwheel=ringHit(c,pointWheel);o.undoBtn=undoBtn.mesh.visible?(setRay(c),undoBtn.hit(raycaster)):null; // drawn without a depth test, like the rings: not hidden by tissue\n"
  ]
 ],
 [
  3957,
  3958,
  [
   "  if(o.menu||o.help||o.hist||o.ev){const tv=(o.bodyPick=volumeHit(c))?.distance;if(!boardVisible(o.menu,tv))o.menu=null;if(!boardVisible(o.help,tv))o.help=null;if(!boardVisible(o.hist,tv))o.hist=null;if(!boardVisible(o.ev,tv))o.ev=null}\n"
  ]
 ],
 [
  4354,
  4355,
  [
   "  if(r.fire)resetToStart();else{resetTimer=setTimeout(()=>{if(ownsSession())menu.refresh()},RESET_ARM_MS+80)}\n"
  ]
 ],
 [
  4854,
  4855,
  [
   "  if(planes.length>=MAX_PLANES||(opt?.target&&!canAddDedicatedSection(planes,opt.target)))return null;\n"
  ]
 ],
 [
  4896,
  4896,
  [
   "  if(e.snap.target&&!canAddDedicatedSection(planes,e.snap.target)){\n",
   "   flashMsg(ja?'専用断面は最大'+MAX_DEDICATED_SECTIONS+'枚です。':'Up to '+MAX_DEDICATED_SECTIONS+' targeted sections.',3000);\n",
   "   if(c)pulse(c,0.15,30);return false;\n",
   "  }\n"
  ]
 ],
 [
  5798,
  5801,
  []
 ],
 [
  5805,
  5806,
  [
   " const gl=renderer.getContext();let timerExt=null; // request the extension only after makeXRCompatible\n"
  ]
 ],
 [
  6069,
  6070,
  [
   " // Register only on Three's XR loop once setSession succeeds: the r186\n"
  ]
 ],
 [
  6087,
  6088,
  []
 ],
 [
  6096,
  6098,
  [
   " const renderXrFrame=xrTs=>{\n",
   "  if(frameFault||!ownsSession())return;\n"
  ]
 ],
 [
  6157,
  6157,
  [
   "    const cachedBody=bd.bodyPick;\n"
  ]
 ],
 [
  6164,
  6165,
  [
   "    if(surfaceActive()||labelMode()||anyOk){vh=cachedBody===undefined?volumeHit(c):cachedBody;c.userData.vhFrame=frameNo} // in 断面 mode too, to tell \"laser on the 3D object\" (no section grab) from empty space\n"
  ]
 ],
 [
  6166,
  6167,
  [
   "    if(parts.length){const ph=partHitOf(c);if(ph){const vb=surfaceActive()||labelMode()||anyOk?vh:cachedBody===undefined?volumeHit(c):cachedBody,v0=vp2&&(!vb||vp2.distance<vb.distance)?vp2:vb;if(!v0||ph.distance<v0.distance)pth=ph}} // an earlier change: the laser meets a part taken out (also one a hand holds, the holding hand's laser too: only the grip's start, partGripStart, leaves a held part out); where it is nearer than the body's / the partner's hit (the partner's rule: the nearer one wins) the laser ends on it\n"
  ]
 ],
 [
  6577,
  6577,
  [
   "        // The copy target supplies only depth. Its unused color attachment\n",
   "        // is R8; neither volume atlas nor D24 format/coordinates change.\n",
   "        dst.texture.format=THREE.RedFormat;\n"
  ]
 ],
 [
  6579,
  6580,
  [
   "        if(fresh&&!touchTarget(dst,true)){\n",
   "         // Preserve the existing allocation on implementations rejecting R8.\n",
   "         dst.dispose();dst=newLowTarget(src.width,src.height);touchTarget(dst);\n",
   "        }\n"
  ]
 ],
 [
  6606,
  6607,
  [
   "     // Abort the broken frame and stop the queued XR loop just as for a\n",
   "     // main draw failure. A successful frame takes the same path as before.\n",
   "     stopForFrameFault('render-failed',e);return;\n"
  ]
 ],
 [
  6676,
  6677,
  [
   " };\n"
  ]
 ],
 [
  6678,
  6678,
  [
   "  clearTimeout(resetTimer);pairInfoGen++;\n"
  ]
 ],
 [
  6684,
  6686,
  []
 ],
 [
  6687,
  6689,
  [
   " let ended=false,signalEnd;\n",
   " const endSignal=new Promise(resolve=>{signalEnd=resolve});\n",
   " const finishSession=()=>{\n",
   "  if(ended)return;\n",
   "  ended=true;signalEnd();session.removeEventListener('end',finishSession);\n",
   "  const zoomResult=zoomTrace?.finish(performance.now(),frameFault);\n",
   "  try{\n",
   "   if(activeSwapPf)activeSwapPf.cancelled=true;\n",
   "   partLogEv('sessionEnd','');emit('session-end');cleanup(zoomResult);\n",
   "  }finally{\n",
   "   // A throwing disposer must not strand the GPU, save gate or launch button.\n",
   "   try{renderer.dispose()}catch(e){console.warn('[VR] renderer disposal:',e)}\n",
   "   try{renderer.forceContextLoss?.()}catch{}\n",
   "   renderer.domElement.remove();\n",
   "   if(ownsSession()){\n",
   "    // Invalidate a previous swap's pending save before another session starts.\n",
   "    vrSaveGate.flushToken=null;vrSaveGate.flushing=false;\n",
   "    vrSaveGate.frame.last=0;vrSaveGate.frame.n=0;\n",
   "    running=null;vrHold(false);setShadeAutoPageHeld(false);\n",
   "   }\n",
   "   try{partLogFinish();showShotsPanel(ja);showBenchPanel(ja);showPartLogPanel(ja,zoomResult)}\n",
   "   finally{step('ended',frameFault)}\n",
   "  }\n",
   " };\n",
   " try{\n",
   "  // r186 attaches its own 'end' handler synchronously. Attach ours next,\n",
   "  // before awaiting either makeXRCompatible or the reference space.\n",
   "  const binding=renderer.xr.setSession(session);\n",
   "  session.addEventListener('end',finishSession,{once:true});\n",
   "  await Promise.race([binding,endSignal]);\n",
   "  if(ended||!ownsSession())return;\n",
   "  renderer.domElement.addEventListener('webglcontextlost',onRenderContextLost);\n",
   "  timerExt=gl.getExtension('EXT_disjoint_timer_query_webgl2');\n",
   "  rateProbe?.start();applyQuality();menu.refresh();\n",
   "  document.addEventListener('visibilitychange',partCutVis);session.addEventListener('visibilitychange',partCutVis);\n",
   "  renderer.xr.setAnimationLoop(renderXrFrame);\n",
   " }catch(e){\n",
   "  if(ended)return;\n",
   "  frameFault='session-init-failed';\n",
   "  try{await Promise.race([session.end(),endSignal])}catch(err){console.warn('[VR] session setup cleanup:',err)}\n",
   "  finally{finishSession()}\n",
   "  throw e;\n",
   " }\n"
  ]
 ],
 [
  6691,
  6692,
  [
   "  P=await prepareVrData(({phase,done,total})=>{if(!ownsSession())return;ui.status=L.preparing+(phase==='read'?done+' / '+total:phase);menu.refresh()});\n",
   "  if(!ownsSession())return;\n"
  ]
 ],
 [
  6693,
  6694,
  []
 ],
 [
  6697,
  6698,
  [
   "  if(!(gpu&&gpu.key===P.key&&gpu.full)){ui.status=L.uploading;menu.refresh();await nextFrames(session);if(!ownsSession())return}\n"
  ]
 ],
 [
  6849,
  6850,
  [
   "  comboTick=()=>{const t=comboT;if(!t?.rb?.busy)return;changedCombo.add(t.combo.image.data);const done=t.rb.tick();t.comboMask=t.rb.contentMask;if(done)applyCombo(t)};\n"
  ]
 ],
 [
  6933,
  6934,
  [
   "    childSyncBusy=true;const P0=P,seq=++childSyncSeq,pending=[];\n",
   "    const live=()=>running?.session===session&&P===P0&&!!material&&!ui.swapBusy;\n"
  ]
 ],
 [
  6937,
  6940,
  [
   "     await compileSet(Pn,st);if(!live())return;\n",
   "     // Only the current child texture is owned by the session. A dropped\n",
   "     // queue entry must not replace the old index with incomplete storage.\n",
   "     let tex=null;if(child){\n",
   "      const k='child'+seq;\n",
   "      tex=slicedTexture(k,child.rg,child.dims,2,THREE.RGFormat,THREE.UnsignedByteType,THREE.NearestFilter,pending);\n",
   "      const ok=await uploadQueue.whenDone(k);if(!live())return;\n",
   "      if(!ok)throw new Error('VR child index upload did not finish');\n",
   "     }\n",
   "     if(childSyncAgain&&childItemsOf(pageInputs).map(e=>e.key+':'+e.segMask+':'+e.hash).join('|')!==want)return;\n"
  ]
 ],
 [
  6941,
  6942,
  [
   "     const old=childTex;P.child=child;childList=child?child.list:[];childTex=tex;pending.length=0;hideSourcesChanged(); // the visible-content field was built from the old child index\n"
  ]
 ],
 [
  6944,
  6944,
  [
   "     const i=swapMade.indexOf(old);if(i>=0)swapMade.splice(i,1);\n"
  ]
 ],
 [
  6947,
  6948,
  [
   "    finally{for(const t of pending)t.dispose();childSyncBusy=false;if(childSyncAgain){childSyncAgain=false;if(running?.session===session)syncChildSegments()}}\n"
  ]
 ],
 [
  7525,
  7526,
  [
   "   if((await Promise.all(keys.map(k=>uploadQueue.whenDone(k)))).includes(false))throw new Error('VR coarse upload did not finish');\n"
  ]
 ],
 [
  7626,
  7627,
  [
   "   if(t.rb?.busy){changedCombo.add(t.combo.image.data);const done=t.rb.tick();t.comboMask=t.rb.contentMask;if(done)pairApplyCombo(pt)}\n"
  ]
 ],
 [
  7831,
  7832,
  [
   "    // The archive corrects changed alpha per slice, including a later change of the partner mask.\n"
  ]
 ],
 [
  8196,
  8197,
  [
   "   const partApply=(listOf,done=()=>{},upStage=()=>{},hold=false,current=()=>true)=>{\n"
  ]
 ],
 [
  8204,
  8205,
  [
   "      const r=partRes;if(!r?.body||!running||!current())return false;\n",
   "      // The worker's indices belong to this snapshot. A second restore may\n",
   "      // splice the live list during the worker run or during the uploads.\n",
   "      const b=r.body,list=listOf()?.slice();\n"
  ]
 ],
 [
  8211,
  8211,
  [
   "      if(partRes!==r||!running||!current())return false;\n"
  ]
 ],
 [
  8212,
  8213,
  [
   "      if(list.some(q=>q.freed))continue;\n"
  ]
 ],
 [
  8227,
  8229,
  [
   "      const stale=partRes!==r||!running||!current()||list.some(q=>q.freed);\n",
   "      if(stale||oks.some(x=>!x)){for(const t of ups)fieldDrop(t.tex,t.key);if(stale&&partRes===r&&running&&current()&&!listOf()?.some(q=>q.freed))continue;return false}\n"
  ]
 ],
 [
  8573,
  8574,
  [
   "   let restoreTicket=0;\n",
   "   const partApplyLeft=()=>{\n",
   "    const r=partRes,ticket=++restoreTicket,current=()=>r===partRes&&ticket===restoreTicket;\n",
   "    // A later restore owns the result, including failure fallback. An older\n",
   "    // queued job must neither install its fields nor invalidate the new body.\n",
   "    const bad=()=>{if(current()&&r?.body)r.body.ok=false};\n",
   "    partApply(()=>parts,undefined,undefined,false,current).then(ok=>{if(!ok)bad()},e=>{console.warn('[VR] part fields (restore):',e);bad()});\n",
   "   };\n"
  ]
 ],
 [
  8691,
  8692,
  [
   "   const live=g=>ownsSession()&&swapGuard.isCurrent(g);\n"
  ]
 ],
 [
  8702,
  8703,
  [
   "    releaseCpu:async()=>{await flushVrStores(()=>{if(live(gen)&&loadInfo&&!loadInfo.error){loadInfo.text=L.sw.saving;loadBoard.refresh()}});if(!live(gen))return;releaseVrForSwap();pfSwap=activeSwapPf=startVrPrefetch(setId)}, // the old data is gone: the finished VR data of the new level (if the device has it) is read beside the page's load\n"
  ]
 ],
 [
  8720,
  8721,
  [
   "     console.warn('VR data switch: the data changed while it was converted, converting again');stageLog.push(['prepare:again',Math.round(performance.now()-t0)]);swapOwn.reprepare=(swapOwn.reprepare||0)+1;gate.reset();await env.settle();if(!live(gen))return Pn}},\n"
  ]
 ],
 [
  8737,
  8738,
  [
   "   try{r=await runDataSwap(env,setId,gen)}finally{if(activeSwapPf===pfSwap)activeSwapPf=null;if(pfSwap){pfSwap.cancelled=true;pfSwap.V=null;pfSwap.D=null}if(live(gen)){ui.swapBusy=false;vrHold(false,3000)}}\n",
   "   if(!live(gen))return false;\n"
  ]
 ],
 [
  8764,
  8765,
  [
   "  ui.status=L.compiling;menu.refresh();await nextFrames(session);if(!ownsSession())return; // the first volume frame compiles the shaders; the menu says so first\n"
  ]
 ],
 [
  8770,
  8770,
  [
   "  if(!ownsSession())return;\n"
  ]
 ]
];
const viewer=pin(applyLineEdits(original(),edits),"8531ab753c68fc553c8fa5c7c5c51dfb9d74fc6f");
execFileSync(process.execPath,['--input-type=module','--check'],{input:viewer});
if(mode==='--emit'){
 const nav=apply(read(join(site,'index.html'),'606d9477ae2d97f2aafcddff5198ef2a4864ab86'),[
  ['href="./1230.html"','href="./1231.html"'],['>1230：断面・切り出しの追加軽量化版を開く</a>','>1231：レビュー修正版を開く</a>']]);
 const html=apply(read(join(site,'1230.html'),'4d1157fd2e06f3b3459b0168a0e6b8a2cd50e49d'),[
  ['compare-1230','compare-1231',3],['1230：断面と切り出しの追加軽量化候補。','1231：断面・切り出し・起動と読み込みのレビュー修正版。'],['./1229.html','./1230.html'],['1229に戻る','1230に戻る']]);
 const app=pin(applyLineEdits(read(join(site,'app-compare-1230.js'),'3c201ae6b790c1b783a4ce71893701f5ac5e530f'),[
 [
  409,
  410,
  [
   "{const vrModule=()=>import('./vr-view-compare-1231.js?v=compare-1231');\n"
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
  422,
  [
   "const xrStart=mode=>async()=>{if(xrFb.step||xrBlocked)return;const button=mode==='ar'?arViewBtn:vrViewBtn;if(button.hidden||button.disabled)return;xrFb.set('loading',{button,mode});\n",
   " try{const m=await vrModule(),go=async()=>{if(xrBlocked||xrFb.step==='starting'||xrFb.step==='running')return;xrFb.set('starting',{button,mode});let inSession=false;\n"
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
]),"ed2a4e0f8cdaed450be06389081db7697efe784b");
 execFileSync(process.execPath,['--input-type=module','--check'],{input:app});
 const out=[['1231.html',html],['app-compare-1231.js',app],['vr-view-compare-1231.js',viewer]];
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
 console.log(JSON.stringify(Object.fromEntries([...out,['index.html',nav]].map(([p,b])=>[p,hash(b)]))));
}
