// Scoped project restoration for guarded preview sample loads; canonical scene/state/helpers are shared.
import { buildAnalysisRunsGroup, ensureAnalysisRoot, volumeAnalysisOverlayActive, syncVolumeAnalysisOverlay } from './analysis-ops.js?v=20261215-build9022';
import { activeSeries, sourceVolume, current3DVolume, volume, analysisRegions, setAnalysisFilterSignature, incNextAnalysisRegionId, setNextAnalysisColorIndex } from './state.js?v=20261215-build9022';
import { normalizeAnalysisLabel } from './analysis-label.js?v=20261215-build9022';
import { normalizeRegionName, normalizeRegionAtlasId, regionNameFromEntry } from './region-name.js?v=20261215-build9022';
import { currentFilterSignature } from './source-filters.js?v=20261215-build9022';
import { analysisRunsVoxelCount } from './run-length.js?v=20261215-build9022';
import { analysisRegionShown } from './segments.js?v=20261215-build9022';
import { dispose } from './surface-mesh.js?v=20261215-build9022';
import { renderAnalysisResults } from './analysis-results.js?v=20261215-build9022';
import { renderAll } from './mpr-render.js?v=20261215-build9022';
import { request3DRender } from './scene3d.js?v=20261215-build9022';
const regionExtras=r=>{const o={},n=normalizeRegionName(r?.name),a=normalizeRegionAtlasId(r?.atlasId);if(n)o.name=n;if(a!==undefined)o.atlasId=a;return o};
const applyRegionExtras=(region,src)=>{Object.assign(region,regionExtras(src))};
async function attachProjectRegion(region,v,live){
 if(!live())return;
 if(volumeAnalysisOverlayActive()){request3DRender();return}
 const group=await buildAnalysisRunsGroup(v,region.runsBySlice,region.key,region.id,region.color);
 if(!live()){if(group)dispose(group);return}
 region.meshGroup=group;
 if(group){group.visible=analysisRegionShown(region);ensureAnalysisRoot().add(group)}
 request3DRender();
}
export async function restoreGuardedAnalysisRegions(list,isCurrent,v=current3DVolume||volume){
 if(!v||!list?.length||!isCurrent())return;
 const vox=v.spacing[0]*v.spacing[1]*v.spacing[2],series=activeSeries,registry=analysisRegions,src=sourceVolume||volume;
 const live=()=>isCurrent()&&activeSeries===series&&analysisRegions===registry&&(sourceVolume||volume)===src;
 // the project's filters are already replayed: the results belong to them. Set before the first region goes in: the awaits below let a pending vrl-filters-changed (app.js) run, which clears the list when the signature differs
 setAnalysisFilterSignature(currentFilterSignature());
 for(const e of list){
  if(!live())return;
  const voxels=analysisRunsVoxelCount(e.runsBySlice);if(!voxels)continue;
  const id=incNextAnalysisRegionId(false),region={id,regionId:'r'+id,groupId:e.groupId||null,key:e.key,segmentKeys:e.segmentKeys,runsBySlice:e.runsBySlice,voxels,mm3:voxels*vox,merged:!!e.merged,selected:!!e.selected,focused:false,visible:e.visible!==false,hidden:e.hidden===true,meshGroup:null,color:e.color};
  {const lb=normalizeAnalysisLabel(e.label);if(lb)region.label=lb}
  applyRegionExtras(region,{name:regionNameFromEntry(e),atlasId:e.atlasId});
  region.meshPending=true;registry.push(region);
  try{await attachProjectRegion(region,v,()=>live()&&registry.includes(region))}
  finally{region.meshPending=false}
  if(!live())return;
 }
 // the project's filters are already replayed: the results belong to them
 setAnalysisFilterSignature(currentFilterSignature());
 setNextAnalysisColorIndex(registry.length);
 renderAnalysisResults();syncVolumeAnalysisOverlay();renderAll();request3DRender();
}
