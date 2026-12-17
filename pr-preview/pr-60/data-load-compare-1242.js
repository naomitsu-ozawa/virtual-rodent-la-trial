// 1242: same public loader objects, with guarded practice project compatibility.
// The original loader still owns pendingProject, the dataset listener and manual DICOM/project opens.
export * from './data-load.js?v=20261215-build9022';
import { loadSampleDemo as openManualDemo, selectSeries as selectManualSeries, busy, loadPhase, keepSampleLocalCopy,
 clear3DForSeriesChange, resetDatasetState, requestIPadSettingsTab, openSourceBackedVolume, configure, enableProcessingControls, scheduleGpuPrewarm,
 gpuVolumeProfileLabel, updateRenderModeControl, ensureVolumeTransformProxy, setThreeVolumeOverlay,
 pendingProject, filterLegacyNotes } from './data-load.js?v=20261215-build9022';
import { applyGuardedSampleProject } from './apply-project-compare-1242.js?v=compare-1242';
import { defaultSampleId } from './sample-registry.js?v=20261215-build9022';
import { SAMPLE_CACHE, sampleIndexUrl, sampleSliceUrl, sampleCacheKey, sampleSliceFileName } from './sample-sets.js?v=20261215-build9022';
import { mark3DStale, mark3DCurrent } from './three-state.js?v=20261215-build9022';
import { set3DBusy, gpuVolumeRefresh } from './three-status.js?v=20261215-build9022';
import { childSegments, three3DIsReady, waitThree3DReady, currentLanguage, current3DVolume, volume, activeSeries, threeRenderMode, sceneState, sourceVolume,
 setActiveId, setActiveSeries, activeId, setSourceVolume, setVolume, setThreeRenderMode, setResidentGpuUploadSeriesId,
 setResidentMprReadbackDisabled, residentGpuUploadSeriesId } from './state.js?v=20261215-build9022';
import { footer, list, selected, prog, volumeAnalysisToggle, threeLabel, progLabel, bar } from './ui-shell.js?v=20261215-build9022';
import { compareFingerprints, datasetFingerprint, legacySpacingUpgrade, resolveProjectMatchAsync } from './project-file.js?v=20261215-build9022';
import { SEGMENT_PRESET_ORDER, segmentState, segmentNeedsVoxelMask, requestShadeAuto } from './segments.js?v=20261215-build9022';
import { CHILD_PARENT_KEYS } from './child-segments.js?v=20261215-build9022';
import { invalidateSourceFilters, formatHU, applyFilterUnitRanges } from './filter-pipeline.js?v=20261215-build9022';
import { spacingWarningHtml as spacingHtml } from './slice-spacing.js?v=20261215-build9022';
import { sizeWarningHtml } from './vr-real-scale.js?v=20261215-build9022';
import { applyDeviceSmoothing } from './settings.js?v=20261215-build9022';
import { syncGpuVolumeEdits, gpuVolumeTarget, gpuVolumePlanOptions, updateVolumeCacheControl } from './gpu-volume-data.js?v=20261215-build9022';
import { renderAll, cancelSourceMprWarmup } from './mpr-render.js?v=20261215-build9022';
import { request3DRender } from './scene3d.js?v=20261215-build9022';
import { esc, fmt, isTabletRuntime, withTimeout } from './utils.js?v=20261215-build9022';
import { prepareSourceMprCache, getDicomCodecModule, releaseDicomCodecWorkers, dicomCodecPoolSize } from './volume-io.js?v=20261215-build9022';
import { seriesNeedsNormalization, createFrameReader, normalizeSeries, NormalizeError, NORMALIZED_CAP_SMALL_DEVICE } from './dicom-normalize.js?v=20261215-build9022';
import { progress } from './rebuild-3d.js?v=20261215-build9022';
import { ensureMpr3DPreviewCache, syncMpr3DSliceSliders, syncMpr3DOverlayPresentation } from './mpr3d-overlay.js?v=20261215-build9022';
import { tr } from './i18n.js?v=20261215-build9022';
import { setGpuComputeBackend } from './gpu-compute.js?v=20261215-build9022';
import { loadStat, loadStatTime } from './load-stats.js?v=20261215-build9022';
import { ensureSegmentBaseRuns } from './segment-runs.js?v=20261215-build9022';
import { setBusySlot } from './progress-modal.js?v=20261215-build9022';

function current(job,s){
 return !job.signal?.aborted && (!job.isCurrent||job.isCurrent()) && (!s||activeSeries===s);
}
function check(job,s){
 if(!current(job,s))throw new DOMException('Sample load superseded','AbortError');
}
// A stale job releases only its own counted slot. Abort may arrive while a browser or codec promise is still outstanding.
let codecOwner=null,phaseOwner=null;
function beginPhase(job,s,codec=false){
 busy(true);
 let done=false;
 const release=()=>{
  if(done)return;done=true;job.signal?.removeEventListener('abort',release);
  busy(false);
  if(codec&&codecOwner===release){codecOwner=null;setBusySlot('dicom-normalize',false);releaseDicomCodecWorkers()}
  if(phaseOwner===release){
   phaseOwner=null;
   if(current(job,s))prog.classList.add('is-hidden');
   if(activeSeries===s){
    if(job.signal?.aborted&&residentGpuUploadSeriesId===s.id)setResidentGpuUploadSeriesId(null);
    set3DBusy(false);
   }
  }
 };
 phaseOwner=release;if(codec)codecOwner=release;
 job.signal?.addEventListener('abort',release,{once:true});
 return release;
}

async function fetchSampleIndex(url,job){
 const r=await fetch(url,{credentials:'omit',signal:job.signal});
 check(job);if(!r.ok)throw new Error('Sample index: HTTP '+r.status);
 const names=(await r.json()).files||[];if(!names.length)throw new Error('Sample index is empty');
 return names;
}
async function fetchSliceFiles(src,names,job){
 // slices kept in Cache Storage (like the public demo), so a
 // second open reads them from disk instead of downloading 260 MB again;
 // cache problems fall back to the network
 let cache=null;try{if('caches' in window)cache=await withTimeout(caches.open(SAMPLE_CACHE),1500,null)}catch{cache=null}
 const tSample=performance.now();const out=new Array(names.length);let next=0,done=0,bytes=0,cached=0;
 // the cache key does not contain the page path, so main and the
 // PR previews (same origin) share one copy; the write runs beside the read
 const puts=[];
 const lane=async()=>{while(next<names.length){check(job);const i=next++,url=new URL(src.sliceUrl(names[i]),location.href).href,key=src.cacheKey(names[i]);
  let res=null;try{res=cache?await cache.match(key):null}catch{res=null}
  check(job);if(res)cached++;
  else{res=await fetch(url,{credentials:'omit',signal:job.signal});check(job);if(!res.ok)throw new Error(names[i]+': HTTP '+res.status);if(cache)puts.push(cache.put(key,res.clone()).catch(()=>{}))}
  const b=await res.blob();check(job);bytes+=b.size;out[i]=new File([b],src.fileName(names[i]));done++;progress(done,names.length)}};
 await Promise.all(Array.from({length:6},lane));check(job);await Promise.all(puts);check(job);
 return{files:out,bytes,cached,tSample};
}
export async function loadSampleDemo(setId=defaultSampleId(),job){
 if(!job)return openManualDemo(setId);
 check(job);
 loadPhase('練習データを取得中','practice data');progLabel.textContent='接続中…';bar.style.width='0%';
 const names=await fetchSampleIndex(sampleIndexUrl(setId),job);check(job);
 void keepSampleLocalCopy(setId,'index.json',new TextEncoder().encode(JSON.stringify({files:names}))); // n738: for the 「データ保存済み」 mark only (sampleDataSaved)
 const {files:out,bytes,cached,tSample}=await fetchSliceFiles({sliceUrl:n=>sampleSliceUrl(setId,n),cacheKey:n=>sampleCacheKey(location.origin,setId,n),fileName:sampleSliceFileName},names,job);check(job);
 loadStat('sampleFiles',names.length);loadStat('sampleCached',cached);loadStatTime('sampleMs',tSample);
 footer.textContent=tr('sampleDone')+' · '+names.length+' · '+fmt(bytes)+(cached?' · '+tr('sampleCached')+' '+cached:'');
 return out;
}
function spacingWarningHtml(s){return spacingHtml(s.spacingCheck,currentLanguage,esc)+sizeWarningHtml(s,currentLanguage,esc)} // + the >30 cm note (item 3)

function syncSampleSegments(job){
 if(threeRenderMode!=='volume')return;
 const v=current3DVolume||volume,keys=SEGMENT_PRESET_ORDER.filter(key=>{const s=segmentState[key];return s?.active&&s.enabled&&segmentNeedsVoxelMask(key)});
 if(!v||!keys.length)return;
 setTimeout(async()=>{
  for(const key of keys){
   if(job.signal?.aborted||(current3DVolume||volume)!==v||!segmentState[key]?.active)return;
   try{await ensureSegmentBaseRuns(key,v);if(job.signal?.aborted||(current3DVolume||volume)!==v)return;syncGpuVolumeEdits(sourceVolume||volume)}
   catch(e){if(String(e.message||e)!=='__SUPERSEDED__')console.warn('Segment post-processing for the volume view failed for '+key,e);return}
  }
 },0);
}
async function activateSampleVolume(job,s){
 const mv=sceneState?.medicalVolume,target=gpuVolumeTarget();if(!mv||!target)return;
 gpuVolumeRefresh.token++;gpuVolumeRefresh.running=null;
 const planOptions=gpuVolumePlanOptions(),support=mv.support(target,planOptions);if(!support.ok){footer.textContent='GPU Volume: '+support.reason;updateRenderModeControl(target);return}
 set3DBusy(true,currentLanguage==='ja'?'GPUボリューム準備中…':'Preparing GPU volume…');
 try{
  const tEnsure=performance.now();await mv.ensure(target,planOptions);check(job,s);loadStat('volumeCacheHit',!!mv.lastCacheHit);loadStatTime('volumeMs',tEnsure);if(mv.lastCacheHit)footer.textContent=tr('volumeCacheLoaded');void updateVolumeCacheControl();ensureVolumeTransformProxy();setThreeRenderMode('volume');mv.setActive(true);syncGpuVolumeEdits(target);syncSampleSegments(job);setThreeVolumeOverlay(true);syncMpr3DOverlayPresentation();volumeAnalysisToggle.disabled=false;
  const reduced=!!mv.isReduced?.(target),dims=mv.textureDims||[],profile=gpuVolumeProfileLabel();
  threeLabel.textContent=(sceneState.backend||'3D')+(reduced?' · '+profile+' GPU volume':' · GPU volume');const gpuName=mv.drawsInScene?'WEBGL':'WEBGPU';setGpuComputeBackend(reduced?gpuName+' '+profile.toUpperCase()+' VOLUME RAYCAST · LINEAR':gpuName+' VOLUME RAYCAST');updateRenderModeControl(target);request3DRender();
  footer.textContent=reduced?(profile+' GPUボリューム · '+dims.join('×')+' · '+fmt(mv.textureBytes)+' · MPR/元データはフル解像度'):(currentLanguage==='ja'?'GPUボリューム · '+(target?.series?.bits||16)+'-bit CTを3D textureから直接描画':'GPU Volume · direct '+(target?.series?.bits||16)+'-bit CT 3D-texture ray casting');
 }catch(e){check(job,s);console.error(e);mv.setActive(false);setThreeRenderMode('surface');setGpuComputeBackend('GPU VOLUME ERROR',e?.message||e);footer.textContent='GPU Volume error: '+String(e.message||e);updateRenderModeControl(target)}
 finally{if(current(job,s))set3DBusy(false)}
}

async function prepareSampleGpuVolume(v,job,s){
 const mv=sceneState?.medicalVolume;if(!mv||!v?.sourceBacked)return false;
 const planOptions=gpuVolumePlanOptions(),support=mv.support(v,planOptions);if(!support.ok)return false;
 const seriesId=v?.series?.id||null;setResidentGpuUploadSeriesId(seriesId);cancelSourceMprWarmup();
 try{
  const previewSide=(planOptions.maxTextureBytes||planOptions.targetInPlane)?0:384;
  await mv.ensure(v,{prepareBricks:false,previewSide,...planOptions});check(job,s);
  setResidentMprReadbackDisabled(!!mv.isReduced?.(v));
  if(mv.isReduced?.(v)){
   const dims=mv.textureDims||[],profile=gpuVolumeProfileLabel();
   setGpuComputeBackend('WEBGPU '+profile.toUpperCase()+' VOLUME · LINEAR');
   footer.textContent=profile+' GPUボリューム · '+dims.join('×')+' · '+fmt(mv.textureBytes)+' / 2D MPRは原寸ソース';
  }else setGpuComputeBackend('WEBGPU VOLUME RESIDENT');
  return true;
 }catch(e){
  check(job,s);console.warn('GPU resident volume unavailable; using source-backed MPR fallback.',e);setResidentMprReadbackDisabled(true);setGpuComputeBackend('GPU VOLUME FALLBACK',e?.message||e);return false;
 }finally{
  if(current(job,s)&&residentGpuUploadSeriesId===seriesId)setResidentGpuUploadSeriesId(null);
  if(current(job,s))set3DBusy(false);
 }
}

async function normalizeCompressedSeries(s,job){
 const nameHtml='<strong>'+esc(s.description)+'</strong><span>'+esc(s.modality)+' · '+s.slices.length+' slices · '+s.columns+'×'+s.rows+'</span>';
 selected.innerHTML=nameHtml+'<span class="ready-badge">'+esc(tr('dcmNormalizing'))+'</span>';
 prog.classList.remove('is-hidden');const release=beginPhase(job,s,true);
 let stopped=false;

 const codec={decode:async(ts,frame,pixelData)=>(await getDicomCodecModule()).decode(ts,frame,pixelData)}; // the codec workers start only for a codec syntax (not for RLE / deflate)
 try{
  loadPhase('圧縮DICOMを展開中','decompressing DICOM');
  setBusySlot('dicom-normalize',true,{label:tr('dcmNormalizing'),cancel:()=>{stopped=true}});
  await normalizeSeries(s,{readFrame:createFrameReader(s,codec),capBytes:isTabletRuntime()?NORMALIZED_CAP_SMALL_DEVICE:Infinity,concurrency:Math.min(4,dicomCodecPoolSize()),onProgress:(x,y)=>{if(current(job,s))progress(x,y)},isCancelled:()=>stopped||!current(job,s)});
  check(job,s);
  return true;
 }catch(e){
  check(job,s);
  console.error(e);
  const msg=e instanceof NormalizeError?tr(e.key).replace('{size}',fmt(e.params.size||0)).replace('{limit}',fmt(e.params.limit||0)).replace('{detail}',e.params.detail||''):tr('dcmErrFailed').replace('{detail}',String(e?.message||e));
  selected.innerHTML=nameHtml+'<span class="ready-badge">'+esc(msg)+'</span>';footer.textContent=msg;
  return false;
 }finally{release()}
}

const sampleProjectMismatch=()=>new Error(currentLanguage==='ja'?'練習データとプロジェクトが一致しません':'Practice project does not match this dataset');
function bundleFingerprint(expected){
 const saved=expected?.project?.dataset;
 if(!saved||pendingProject.value!==expected||!Array.isArray(saved.spacing)||saved.spacing.length!==3||!saved.spacing.every(Number.isFinite))
  throw sampleProjectMismatch();
 return saved;
}

// Follow the original match order before decoding anything: exact initial series,
// exact alternate from this import, then an explicitly confirmed legacy Z for the initial series.
export async function resolveSampleSeries(initial,series,job,ask){
 check(job);
 const expected=job.requiredProject,saved=bundleFingerprint(expected),fp=datasetFingerprint(initial);
 if(compareFingerprints(saved,fp).ok)return{series:initial};
 const match=series.find(s=>s!==initial&&compareFingerprints(saved,datasetFingerprint(s)).ok);
 if(match)return{series:match};
 const preaccepted=expected.legacyAccepted!=null&&expected.legacyAccepted===initial.id&&legacySpacingUpgrade(saved,fp);
 const result=preaccepted?{action:'apply'}:await resolveProjectMatchAsync(saved,fp,ask,currentLanguage);
 check(job);bundleFingerprint(expected); // a cancelled question cannot act on a subsequent load
 if(result.action==='cancel')throw new Error(currentLanguage==='ja'?'プロジェクトの適用をキャンセルしました（スライス間隔が保存時と異なります）':'Project not applied (the slice spacing differs from the saved one)');
 if(result.action!=='apply')throw sampleProjectMismatch();
 return{series:initial,legacy:expected};
}

async function applyBundle(job,s){
 check(job,s);
 const expected=job.requiredProject;
 if(!expected)return;
 const saved=bundleFingerprint(expected),allowLegacy=job.match?.series===s&&job.match.legacy===expected;
 if(!volume||!compareFingerprints(saved,datasetFingerprint(s),{legacyZ:allowLegacy}).ok)
  throw sampleProjectMismatch();
 for(const entry of expected.project.treeSegments||[]){
  if(!CHILD_PARENT_KEYS.includes(entry?.parentKey))throw new Error('Invalid child segment parent');
 }
 pendingProject.value=null;
 await applyGuardedSampleProject(expected,()=>current(job,s));
 check(job,s);
 // Older/manual loaders may drop empty masks or entries beyond the hardware index limit.
 // A declared child must be present before a practice dataset can claim readiness.
 if(childSegments.length!==(expected.project.treeSegments?.length??0))
  throw new Error(currentLanguage==='ja'?'子セグメントをすべて復元できませんでした':'Incomplete practice project: missing child segments');
 const ja=currentLanguage==='ja',ns=filterLegacyNotes.value;
 const list=ns.map(n=>n.label+' '+formatHU(n.value)+' HU'+(n.fallback?(ja?'（範囲不明のため既定値）':' (range unknown: default)'):'')).join(', ');
 footer.textContent=(ja?'プロジェクトを適用しました':'Project applied')+(ns.length?(ja?' · 互換値: '+list+'（古いプロジェクト）':' · Compatibility values: '+list+' (old project)'):'');
}
export async function selectSeries(s,job){
 if(!job)return selectManualSeries(s);
 check(job);
 // per-dataset reset only for another series (the same card again re-decodes the same data and keeps its edits, as before)
 globalThis.__vrlVolumeReady=false; // the tutorial's guidance (tutorial-ui.js sampleReady) waits for this: true only when this function has finished preparing the volume (below)
 if(!three3DIsReady)await waitThree3DReady(); // the GPU volume renderer is created after the 3D renderer starts: a series opened earlier would miss it (no GPU residency); waits a few seconds at most, then goes on as before
 check(job);
 const prevSeries=activeSeries;setActiveId(s.id);setActiveSeries(s);clear3DForSeriesChange();if(s!==prevSeries)resetDatasetState();

 // a compressed / deflated series is decoded once into 16-bit slices (dicom-normalize.js) BEFORE the GPU volume support is asked: from here on every reader sees plain uncompressed slices
 if(seriesNeedsNormalization(s)&&!await normalizeCompressedSeries(s,job))return false;
 check(job,s);
 const sourceBacked=true; // ONE_OPEN_PATH in the pinned loader
 requestIPadSettingsTab('display');
 for(const n of list.children)n.classList.toggle('is-selected',n.dataset.id===activeId);
 selected.innerHTML='<strong>'+esc(s.description)+'</strong><span>'+esc(s.modality)+' · '+s.slices.length+' slices · '+s.columns+'×'+s.rows+(sourceBacked?' · full resolution':'')+'</span>'+spacingWarningHtml(s)+'<span class="ready-badge">CT volume loading…</span>';
 prog.classList.remove('is-hidden');const release=beginPhase(job,s);let phase='decode';
 try{
  loadPhase('スライスを展開中','decoding slices');
  invalidateSourceFilters();
  setSourceVolume(openSourceBackedVolume(s));
  setVolume(sourceVolume);phase='configure';configure(volume);applyDeviceSmoothing();enableProcessingControls(true);scheduleGpuPrewarm();
  let gpuResident=false,residentMpr=false;
  if(sourceBacked){
   const badge=selected.querySelector('.ready-badge');if(badge)badge.textContent='GPU volume…';loadPhase('GPUボリュームを準備中','GPU volume');
   gpuResident=await prepareSampleGpuVolume(sourceVolume,job,s);check(job,s);
   // the WebGL volume (webgl-volume.js) draws the 3D view only: the MPR planes come from the MPR cache, as without a resident volume
   residentMpr=gpuResident&&!sceneState?.medicalVolume?.drawsInScene;
   if(!residentMpr){
    if(badge)badge.textContent='MPR cache…';loadPhase('MPRキャッシュを作成中','MPR cache');
    await prepareSourceMprCache(sourceVolume,(x,y)=>{if(!current(job,s))return;progress(x,y);const b=selected.querySelector('.ready-badge');if(b)b.textContent='MPR cache '+x+' / '+y});check(job,s);applyFilterUnitRanges({min:sourceVolume.min,max:sourceVolume.max}); // the cache rewrote the range from the metadata one to the data's own: the filter sliders follow it (no change when the scale is the same)
   }
  }
  const badge=selected.querySelector('.ready-badge');
  if(!residentMpr){if(badge)badge.textContent='3D C/S cache…';loadPhase('3D断面キャッシュを作成中','3D section cache');await ensureMpr3DPreviewCache();check(job,s)}
  phase='render';renderAll();mark3DStale();
  if(gpuResident){await activateSampleVolume(job,s);check(job,s);mark3DCurrent()}
  syncMpr3DSliceSliders();requestShadeAuto();
  if(job.requiredProject){
   phase='project';if(badge)badge.textContent=currentLanguage==='ja'?'プロジェクトを適用中…':'Applying project…';loadPhase('プロジェクトを適用中','applying project');
   await applyBundle(job,s);check(job,s);
  }
  if(badge)badge.textContent=sourceBacked?(gpuResident?'CT source ready · GPU volume':(volume.mprData?'CT source ready · MPR cached':'CT source ready · streaming MPR')):'CT volume ready · 2D ready';
  if(!job.requiredProject)footer.textContent=sourceBacked?(gpuResident?'Full-resolution source DICOM · GPU-resident MPR':(volume.mprData?'Full-resolution source DICOM · MPR memory cache '+fmt(volume.mprData.byteLength):'Full-resolution source-backed DICOM · streaming MPR')):'CT range: '+Math.round(volume.min)+' to '+Math.round(volume.max)+' · '+volume.data.constructor.name+' '+fmt(volume.data.byteLength);
  globalThis.__vrlVolumeReady=true;
  return true;
 }catch(e){
  check(job,s);
  const label=phase==='project'?(currentLanguage==='ja'?'プロジェクトの適用に失敗':'Project failed'):phase==='decode'?'Decode failed':phase==='configure'?'Configure failed':'Render failed';
  const failed=selected.querySelector('.ready-badge');if(failed)failed.textContent=label;footer.textContent=label+': '+String(e?.message||e);
  throw e;
 }finally{release()}
}
