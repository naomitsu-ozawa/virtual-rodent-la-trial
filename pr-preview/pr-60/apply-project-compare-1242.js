// Canonical project application, scoped to guarded preview sample loads at the only async boundary.
import { filterLegacyNotes, FILTER_PARAM_INPUTS } from './data-load.js?v=20261215-build9022';
import { setAtlasProvenance } from './analysis-ops.js?v=20261215-build9022';
import { restoreGuardedAnalysisRegions } from './analysis-ops-compare-1242.js?v=compare-1242';
import { activeSeries, volume, threeRenderMode, sceneState, sourceVolume } from './state.js?v=20261215-build9022';
import { resetFilterBtn, wc, ww, surfaceSmoothEnabled, surfaceSmoothStrength, planes } from './ui-shell.js?v=20261215-build9022';
import { loadProjectComments } from './comments.js?v=20261215-build9022';
import { normalizeAnalysisLabel } from './analysis-label.js?v=20261215-build9022';
import { loadProjectMeasurements } from './measurements.js?v=20261215-build9022';
import { datasetFingerprint, decodeRuns } from './project-file.js?v=20261215-build9022';
import { SEGMENT_PRESET_ORDER, segmentState, segmentEditState, segmentEditGen, segmentExclusive, commitExclusiveRanges, segmentShadeRanges, clearSegmentShadeRanges } from './segments.js?v=20261215-build9022';
import { shadeRangesFromProject } from './cap-shade.js?v=20261215-build9022';
import { materialKey } from './lighting.js?v=20261215-build9022';
import { FILTER_CATALOG_ORDER, addFilter, applyVolumeAfterFilterRebuild, setFilterUnitControl } from './filter-pipeline.js?v=20261215-build9022';
import { sourceRangeFromMetadata } from './dicom.js?v=20261215-build9022';
import { FILTER_UNITS, filterLegacyRange, resolveFilterParams } from './filter-units.js?v=20261215-build9022';
import { smoothingSync } from './settings.js?v=20261215-build9022';
import { setControlValue, applyCtRangeMode, removeSegmentPreset, addSegmentPreset, segmentControl, setControlChecked, clearAnalysisHighlight, scheduleSegment3D, updateSegmentOutputs, renderSegmentPresets } from './segment-ui.js?v=20261215-build9022';
import { syncGpuVolumeEdits, gpuVolumeApplied } from './gpu-volume-data.js?v=20261215-build9022';
import { renderAll } from './mpr-render.js?v=20261215-build9022';
import { updateAnalysisEditorControls } from './edit-tools.js?v=20261215-build9022';
import { surfaceEditsPending } from './rebuild-3d.js?v=20261215-build9022';
import { currentFilterSignature } from './source-filters.js?v=20261215-build9022';
import { updateVolumeFilterBadge } from './three-status.js?v=20261215-build9022';
import { regionNameFromEntry, normalizeRegionAtlasId } from './region-name.js?v=20261215-build9022';
import { CHILD_PARENT_KEYS, childSrcFromEntry } from './child-segments.js?v=20261215-build9022';
import { installChildSegments } from './child-segments-ui.js?v=20261215-build9022';
export async function applyGuardedSampleProject({project,files},isCurrent){
 if(!isCurrent())return;
 filterLegacyNotes.value=[];
 // validate and decode edits first, so a broken file changes nothing
 const dims={slices:activeSeries.slices.length,columns:activeSeries.columns,rows:activeSeries.rows},edits={};
 for(const[key,entry]of Object.entries(project.edits||{})){
  if(!SEGMENT_PRESET_ORDER.includes(key))continue;edits[key]={};
  for(const kind of['keep','exclude'])if(entry?.[kind]){const bytes=files[entry[kind]];if(!bytes)throw new Error('missing '+entry[kind]);edits[key][kind]=decodeRuns(bytes,dims)}
 }
 // analysis results (projects before 408 have none)
 const analysis=[],childSrcs=[];
 // the child segments of the tree come ONLY from project.treeSegments (their own array: the analysis regions below load exactly as before)
 for(const e of project.treeSegments||[]){
  if(!e||!CHILD_PARENT_KEYS.includes(e.parentKey))continue;const bytes=files[e.runs];if(!bytes)throw new Error('missing '+e.runs);
  childSrcs.push(childSrcFromEntry(e,decodeRuns(bytes,dims)));
 }
 for(const e of project.analysis?.regions||[]){
  const keys=(e.segmentKeys||[]).filter(k=>SEGMENT_PRESET_ORDER.includes(k));if(!keys.length)continue;
  const bytes=files[e.runs];if(!bytes)throw new Error('missing '+e.runs);
  analysis.push({key:e.key,segmentKeys:keys,color:Number(e.color),visible:e.visible!==false,hidden:e.hidden===true,selected:e.selected===true,merged:!!e.merged,groupId:e.groupId||null,label:normalizeAnalysisLabel(e.label)||undefined,name:regionNameFromEntry(e)||undefined,atlasId:normalizeRegionAtlasId(e.atlasId),runsBySlice:decodeRuns(bytes,dims)}); // the pinned label (projects before 523 have none)
 }
 setAtlasProvenance(project.atlasProvenance);
 // filters (replayed through the filter controls)
 resetFilterBtn.click();
 const legacyRange=filterLegacyRange(!!activeSeries.sourceBacked,sourceRangeFromMetadata(activeSeries.slices),{min:sourceVolume?.min,max:sourceVolume?.max});
 for(const{key,params}of project.filters?.order||[]){
  if(!FILTER_CATALOG_ORDER.includes(key))continue;addFilter(key);
  // the HU parameters are set from resolveFilterParams below; a saved HU value is used as it is, an older project (only the
  // old strength / ratio parameters, which have no control any more) gets old parameter x the range the old code used
  for(const[name,value]of Object.entries(params||{}))if(!(name in (FILTER_UNITS[key]?.params||{})))setControlValue(FILTER_PARAM_INPUTS[key]?.[name],value);
  const r=resolveFilterParams(key,params,legacyRange);
  for(const[name,value]of Object.entries(r.values))setFilterUnitControl(key,name,value);
  for(const d of r.derived)filterLegacyNotes.value.push({key,...d});
 }
 // display
 const display=project.display||{};
 if(display.ctRangeMode)applyCtRangeMode(display.ctRangeMode);
 setControlValue(wc,display.windowCenter);setControlValue(ww,display.windowWidth);
 // segments;: projects saved before 438 have no overlap rule: they keep overlaps ('off'), so their results stay
 const so=project.segmentOptions||{};segmentExclusive.mode=['off','priority'].includes(so.exclusive)?so.exclusive:'off';
 if(Array.isArray(so.order)&&so.order.length)segmentExclusive.order=[...so.order.filter(k=>SEGMENT_PRESET_ORDER.includes(k)),...['bone','fat','soft','lung','contrast'].filter(k=>!so.order.includes(k))];
 renderSegmentPresets();
 for(const key of SEGMENT_PRESET_ORDER){
  const g=project.segments?.[key];
  setControlValue(segmentControl('material',key),materialKey(g?.material)); // also for inactive / missing segments; projects saved before 620 have no material: standard
  if(!g)continue;
  if(!g.active){if(segmentState[key].active)removeSegmentPreset(key);continue}
  if(!segmentState[key].active)addSegmentPreset(key);
  setControlValue(segmentControl('color',key),g.color);
  // the range sliders follow the data's window (ctRangeMode 'auto' narrows them around the current value; a source-backed series, now every series, has the metadata window): widen them to hold the saved range first, or the slider clamps the shown value
  for(const kind of ['min','max']){const el=segmentControl(kind,key);if(!el)continue;for(const x of [+g.min,+g.max])if(Number.isFinite(x)){if(x<+el.min)el.min=String(Math.floor(x));if(x>+el.max)el.max=String(Math.ceil(x))}}
  setControlValue(segmentControl('max',key),g.max);setControlValue(segmentControl('min',key),g.min);setControlValue(segmentControl('max',key),g.max);
  setControlValue(segmentControl('opacity',key),g.opacity);setControlValue(segmentControl('opening',key),g.opening);
  setControlValue(segmentControl('closing',key),g.closing);setControlValue(segmentControl('min-component',key),g.minComponent);
  setControlValue(segmentControl('surface-mm',key),g.surfaceMm??0);setControlValue(segmentControl('thickness-mm',key),g.thicknessMm??0);
  setControlChecked(segmentControl('hole-fill',key),g.holeFill);setControlChecked(segmentControl('enabled',key),g.enabled);
  // the saved range exactly: the slider snaps a value to its step grid, which moves with the slider's
  // range, so each save → load moved a range by a step (measured on main: fat −249…82 → −245…86 → −241…90)
  if(Number.isFinite(+g.min)&&Number.isFinite(+g.max)){const s=segmentState[key];s.userMin=+g.min;s.userMax=+g.max}
 }
 commitExclusiveRanges();for(const key of SEGMENT_PRESET_ORDER)updateSegmentOutputs(key);
 // the saved cut-face shading ranges replace whatever was set (a project without the field: every segment follows its own range)
 clearSegmentShadeRanges();Object.assign(segmentShadeRanges,shadeRangesFromProject(project.shadeRanges,SEGMENT_PRESET_ORDER));
 // surface smoothing
 if(project.surfaceSmoothing){smoothingSync.busy=true;try{setControlChecked(surfaceSmoothEnabled,project.surfaceSmoothing.enabled);setControlValue(surfaceSmoothStrength,project.surfaceSmoothing.strength)}finally{smoothingSync.busy=false}}
 // 3D edits (voxel masks at original resolution)
 for(const key of SEGMENT_PRESET_ORDER){
  const st=segmentEditState[key],e=edits[key]||{};
  st.keepRuns=e.keep||null;st.excludeRuns=e.exclude||null;st.cutRuns=null;st.finalRuns=null;st.undo=[];st.redo=[];st.revision++;
  segmentEditGen[key]=(segmentEditGen[key]|0)+1;
 }
 // the restored edits make their segments voxel takers: the segments below follow
 commitExclusiveRanges();
 if(threeRenderMode==='volume'&&sceneState?.medicalVolume?.active){syncGpuVolumeEdits(sourceVolume||volume);for(const key of SEGMENT_PRESET_ORDER){const st=segmentEditState[key];if(st.keepRuns||st.excludeRuns||st.surfaceGroup)surfaceEditsPending.add(key)}}
 // position comments: just stored (no view is moved)
 let commentIdMap={};
 if(Array.isArray(project.comments))commentIdMap=loadProjectComments(project.comments,datasetFingerprint(activeSeries)); // merged, never replaced (unsaved / other-series comments stay)
 // distances (after the points: entries whose points are missing are dropped; the other fields are never touched)
 if(Array.isArray(project.measurements))loadProjectMeasurements(project.measurements,commentIdMap);
 // slice positions
 for(const[p,idx]of Object.entries(display.slices||{}))if(planes[p]&&Number.isFinite(+idx))planes[p].slider.value=String(Math.max(0,Math.min(+planes[p].slider.max,+idx)));
 // 3D: projects without the flag (saved before) count as applied
 const applied=project.threeD?.filtersApplied??!!(project.filters?.order||[]).length;
 if(applied&&currentFilterSignature()&&(sourceVolume||volume)?.sourceBacked){
  gpuVolumeApplied.seriesId=(sourceVolume||volume)?.series?.id??null;gpuVolumeApplied.signature=currentFilterSignature();
  applyVolumeAfterFilterRebuild.value=true; // see rebuildActiveFilters
 }
 clearAnalysisHighlight();renderAll();scheduleSegment3D();updateAnalysisEditorControls();updateVolumeFilterBadge();
 installChildSegments(childSrcs); // (child-segments-ui.js: the list is replaced, the parents are rebuilt without them, the rows / surfaces follow)
 if(analysis.length&&isCurrent())await restoreGuardedAnalysisRegions(analysis,isCurrent);
}
