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
const base='5e13c6704cad50d35572bdec85385f9118d23cd6';
function original(){
 if(mode==='--emit')return read(join(site,'vr-view-compare-1223.js'),base);
 const c=json('tools/pr60-canonical1218/spec.json'),hz=json('tools/pr60-hz1219/edits.json'),g=json('tools/pr60-grab1220/edits.json'),fr=json('tools/pr60-frame1221/edits.json'),n=json('tools/pr60-noise1222/edits.json');
 const prior=pin([c.viewer,hz,g.hover,g.grab,fr,n.viewer.replacements].reduce(apply,read('docs/vr-view.js','d9ccdcc4acdb55633510315d66023df0306fdfd1')),'552769c5b1b768bd89711c550564112d5e933376');
 // Reuse the JSON recipe from the immutable 1223 emitter without changing that alias.
 const prep=read('tools/pr60-bounds1223/prepare.mjs','f17efaad6339fcd163826a5715b173cb7bca2e3b');
 const edits=prep.split('\nconst edits='); assert.equal(edits.length,2);
 const recipe=edits[1].split(';\nconst viewer='); assert.equal(recipe.length,2);
 return pin(apply(prior,JSON.parse(recipe[0])),base);
}
const edits=[
 [
  "const segCutProgramKey=(set,nh,limit,shared)=>set+(nh?'N':'')+(limit||'')+(shared?'S':'');\nconst segCutMaterials=(set,nh,limit,u,plane,shared)=>{\n const uniforms=limit?{...u,segPlane:plane}:u;\n const vars=materialVariants(makeVolumeBase({...definesOfKey(set),...(nh?{VRL_NOHIDE:''}:{}),VRL_SEGCUT:'',...(limit?{VRL_SEGCUT_LIMIT:limit}:{}),...(shared?{VRL_SHARED_INTERVAL:''}:{})},uniforms));\n return {vars,rays:rayVariantsOf(vars)};\n",
  "const segCutProgramKey=(set,nh,limit,shared)=>set+(nh?'N':'')+(limit||'')+(shared?'S':'');\nconst segCutMaterials=(set,nh,limit,u,plane,shared,part=false)=>{\n const uniforms=limit?{...u,segPlane:plane}:u;\n const vars=materialVariants(makeVolumeBase({...definesOfKey(set),...(nh?{VRL_NOHIDE:''}:{}),...(part?{VRL_PART:''}:{}),VRL_SEGCUT:'',...(limit?{VRL_SEGCUT_LIMIT:limit}:{}),...(shared?{VRL_SHARED_INTERVAL:''}:{})},uniforms));\n return {vars,rays:rayVariantsOf(vars)};\n"
 ],
 [
  " const partLocalOf=(q,pos,out)=>out.set(pos.x,pos.y,pos.z).sub(q.mesh.position).applyQuaternion(tmpPq.copy(q.mesh.quaternion).invert()); // a point of the holder's space in the part mesh's space (= the body's object space); the mesh has no scale\n const partHolderNow=pl=>{ // the holder of a frame from where its centre is now: no per-part allocation, the walk stops at the second box that holds it\n  const pos=pl.obj.position;let cnt=0,first=null;\n",
  " const partLocalOf=(q,pos,out)=>out.set(pos.x,pos.y,pos.z).sub(q.mesh.position).applyQuaternion(tmpPq.copy(q.mesh.quaternion).invert()); // a point of the holder's space in the part mesh's space (= the body's object space); the mesh has no scale\n const partHolderNow=pl=>{if(pl.target)return null; // the holder of a frame from where its centre is now: no per-part allocation, the walk stops at the second box that holds it\n  const pos=pl.obj.position;let cnt=0,first=null;\n"
 ],
 [
  " };\n const partStartHolder=pl=>{ // a new / restored frame: the part whose box holds the centre (the nearest of them), else the body when the centre is in its box, else the nearest box centre (the body's: the holder's origin)\n  if(!parts.length)return null;\n",
  " };\n const partStartHolder=pl=>{if(pl.target)return null; // a new / restored frame: the part whose box holds the centre (the nearest of them), else the body when the centre is in its box, else the nearest box centre (the body's: the holder's origin)\n  if(!parts.length)return null;\n"
 ],
 [
  "  try{\n   hidden.forEach(o=>{o.visible=false});{const fk=cls4On?'full4':'full',pb=partBodySet(fk);mesh.material=pb?pb.vars[pb.k]:(segCutSet(fk,true)?.vars||variants)[fk]}; /* an earlier change: while a part is out, its cut as on screen */pairRender(false);partRender(false);/* the partner draws directly too (the next frame sets its own material again) */ // the full variant of the data in use (VRL_CLS4 with four stored segments)\n   renderer.xr.enabled=false;renderer.setRenderTarget(rt);renderer.setClearColor(vt.passthrough?0x000000:BG,vt.passthrough?0:1);renderer.clear();renderer.render(scene,sub);\n",
  "  try{\n   hidden.forEach(o=>{o.visible=false});{const fk=cls4On?'full4':'full',sc=segCutSet(fk,true),pb=sc?null:partBodySet(fk);mesh.material=pb?pb.vars[pb.k]:(sc?.vars||variants)[fk]}; /* an earlier change: while a part is out, its cut as on screen */pairRender(false);partRender(false);/* the partner draws directly too (the next frame sets its own material again) */ // the full variant of the data in use (VRL_CLS4 with four stored segments)\n   renderer.xr.enabled=false;renderer.setRenderTarget(rt);renderer.setClearColor(vt.passthrough?0x000000:BG,vt.passthrough?0:1);renderer.clear();renderer.render(scene,sub);\n"
 ],
 [
  "   material.uniforms.diag.value=5;renderer.xr.enabled=false;renderer.setRenderTarget(probeTarget);renderer.setClearColor(0x000000,0);renderer.clear();\n   scene.updateMatrixWorld();rayMesh.matrixWorld.copy(mesh.matrixWorld);{const vk0=variantKey(),pb=diagAn.noRegion?null:partBodySet(vk0);rayMesh.material=pb?pb.rays[pb.k]:(diagAn.noRegion?plainSets().ray:segCutSet(vk0)?.rays||rayVariants)[vk0]}\n   // The probe measures the primary's volume only.\n",
  "   material.uniforms.diag.value=5;renderer.xr.enabled=false;renderer.setRenderTarget(probeTarget);renderer.setClearColor(0x000000,0);renderer.clear();\n   scene.updateMatrixWorld();rayMesh.matrixWorld.copy(mesh.matrixWorld);{const vk0=variantKey(),sc=diagAn.noRegion?null:segCutSet(vk0),pb=diagAn.noRegion||sc?null:partBodySet(vk0);rayMesh.material=pb?pb.rays[pb.k]:(diagAn.noRegion?plainSets().ray:sc?.rays||rayVariants)[vk0]}\n   // The probe measures the primary's volume only.\n"
 ],
 [
  "     if(parts.length){ // an earlier change: the holder of a frame is the body or a part that is out (decided here, every frame, from the frame's centre); a part's frame is written to that part's own uniforms in its own space, the body's entry is parked, as a partner's frame is\n      const po=pl.obj.position,hq=pl.px!==undefined&&(pl.px!==po.x||pl.py!==po.y||pl.pz!==po.z)?partHolderNow(pl):planePart(pl); // judged again only when the frame has moved (a drag, a scroll, a part carrying it); a part cut out over a frame does not take it\n      pl.px=po.x;pl.py=po.y;pl.pz=po.z;pl.part=hq;\n",
  "     if(parts.length){ // an earlier change: the holder of a frame is the body or a part that is out (decided here, every frame, from the frame's centre); a part's frame is written to that part's own uniforms in its own space, the body's entry is parked, as a partner's frame is\n      const po=pl.obj.position,hq=pl.target?null:pl.px!==undefined&&(pl.px!==po.x||pl.py!==po.y||pl.pz!==po.z)?partHolderNow(pl):planePart(pl); // judged again only when the frame has moved (a drag, a scroll, a part carrying it); a part cut out over a frame does not take it\n      pl.px=po.x;pl.py=po.y;pl.pz=po.z;pl.part=hq;\n"
 ],
 [
  "    partRender(true); // an earlier change: the part's ray mesh joins the same volume pass (nothing without a part)\n    if(!diagAn.noRegion){const sc=segCutSet(vk);if(sc){rayMesh.material=sc.rays[vk];drawnCutLimit=sc.limit}} // PROTOTYPE (selective section): the VRL_SEGCUT copy of the program while 断面1 cuts soft only (segCutSet: null otherwise, and while a part is out)\n    // The offscreen pass must not leak app-owned XR state when a draw fails.\n",
  "    partRender(true); // an earlier change: the part's ray mesh joins the same volume pass (nothing without a part)\n    if(!diagAn.noRegion){const sc=segCutSet(vk);if(sc){rayMesh.material=sc.rays[vk];drawnCutLimit=sc.limit}} // PROTOTYPE (selective section): the VRL_SEGCUT copy of the program while 断面1 cuts soft only (segCutSet: includes the live part field on an unbaked body)\n    // The offscreen pass must not leak app-owned XR state when a draw fails.\n"
 ],
 [
  "  const scEnsure=(vk,compile=true,limit=0)=>{\n   const st=msets.get(setKey),nh=!!hideFreeOf(st,material.uniforms,vk,true),shared=limit>1&&segCut.shared,k=segCutProgramKey(setKey,nh,limit,shared);let e=scS.sets.get(k);\n   if(!e){\n",
  "  const scEnsure=(vk,compile=true,limit=0)=>{\n   // Match the body, not the detached meshes. A baked body already has the removed tissue in clsTex.\n   const pb=parts.length&&!diagAn.noRegion?partBodySet(vk):null,body=pb?.vars[pb.k].uniforms;\n   const st=msets.get(setKey),nh=!body&&!!hideFreeOf(st,material.uniforms,vk,true),shared=limit>1&&segCut.shared,k=segCutProgramKey(setKey,nh,limit,shared)+(body?'|part':'');let e=scS.sets.get(k);\n   // A later detach may own fresh uniform objects. All variants share this dictionary.\n   if(body&&e&&e.vars.full.uniforms.partField!==body.partField)Object.assign(e.vars.full.uniforms,body,unifs);\n   if(!e){\n"
 ],
 [
  "    // Three.js trims the vector array to the GLSL declaration, but uploads integer arrays as supplied.\n    e={...segCutMaterials(setKey,nh,limit,unifs,scFixedPlanes[limit],shared),limit,compiled:new Set(),busy:'',failed:new Set(),unavailable:new Set()};scS.sets.set(k,e);\n   }\n",
  "    // Three.js trims the vector array to the GLSL declaration, but uploads integer arrays as supplied.\n    e={...segCutMaterials(setKey,nh,limit,body?{...body,...unifs}:unifs,scFixedPlanes[limit],shared,!!body),limit,compiled:new Set(),busy:'',failed:new Set(),unavailable:new Set()};scS.sets.set(k,e);\n   }\n"
 ],
 [
  "    let why='';\n    if(parts.length)why=ja?'部位の切り出し中は使えません（専用断面は通常の断面として切ります）':'not while a part is out (the sections with a target cut everything)';\n    else if(!t||!(u.distInCls.value>0)||!(u.useCls.value>0)||!P?.cls||!P?.dist)why=ja?'この表示では使えません（距離場なし）':'not with this display (no distance field)';\n    else if(P.cls.data.length!==t.dims[0]*t.dims[1]*t.dims[2]*P.cls.C)why=ja?'使えません（格子が合いません）':'grid mismatch';\n",
  "    let why='';\n    if(!t||!(u.distInCls.value>0)||!(u.useCls.value>0)||!P?.cls||!P?.dist)why=ja?'この表示では使えません（距離場なし）':'not with this display (no distance field)';\n    else if(P.cls.data.length!==t.dims[0]*t.dims[1]*t.dims[2]*P.cls.C)why=ja?'使えません（格子が合いません）':'grid mismatch';\n"
 ],
 [
  "    const count=u.planeCount.value;\n    segCut.limit=slot>=0&&count<=4&&ded.length===count&&(!setKey.includes('C')||(setKey==='C'&&count===1))&&ded.every(i=>planes[i].target.kind==='preset')?count:0;\n    segCut.shared=segCut.limit>1&&sharedSectionInterval(planes,ded,count,slotKeys[slot]);\n",
  "    const count=u.planeCount.value;\n    segCut.limit=!parts.length&&slot>=0&&count<=4&&ded.length===count&&(!setKey.includes('C')||(setKey==='C'&&count===1))&&ded.every(i=>planes[i].target.kind==='preset')?count:0;\n    segCut.shared=segCut.limit>1&&sharedSectionInterval(planes,ded,count,slotKeys[slot]);\n"
 ],
 [
  "      // During hide-free preparation a matching general program can still draw every plane.\n      const normal=scS.sets.get(segCutProgramKey(setKey,false,0,false));\n      if(normal?.compiled.has(vk))scS.ready=normal;\n      else if(setKey==='C'&&count===2&&ded.length===2&&!pair?.on&&slot>=0&&\n         slotOf(planes[0].target)===slot&&planes[1].target.kind==='preset'){\n",
  "      // During hide-free preparation a matching general program can still draw every plane.\n      const normal=parts.length?null:scS.sets.get(segCutProgramKey(setKey,false,0,false));\n      if(normal?.compiled.has(vk))scS.ready=normal;\n      else if(!parts.length&&setKey==='C'&&count===2&&ded.length===2&&!pair?.on&&slot>=0&&\n         slotOf(planes[0].target)===slot&&planes[1].target.kind==='preset'){\n"
 ],
 [
  "     // precompiled pair when its entire opacity/visibility proof holds.\n     if(scS.ready===e&&e.limit===0&&setKey==='C'&&vk==='combined4'&&\n        count===2&&ded.length===2&&slot>=0&&!pair?.on&&!diagAn.noRegion&&\n",
  "     // precompiled pair when its entire opacity/visibility proof holds.\n     if(!parts.length&&scS.ready===e&&e.limit===0&&setKey==='C'&&vk==='combined4'&&\n        count===2&&ded.length===2&&slot>=0&&!pair?.on&&!diagAn.noRegion&&\n"
 ],
 [
  "     visibleCuts=!!(segCut.shared&&drawLimit&&(vk==='combined'||vk==='combined4'));\n    }else if(!parts.length){\n     // Preserve an ordinary clip, a partner's plane and the documented detached-part behavior.\n     for(const i of ded){\n      u.planeCut.value&=~(1<<i);\n      if(!diagAn.noRegion)u.cutPlanes.value[i].set(1,0,0,PLANE_PARK_W);\n     }\n",
  "     visibleCuts=!!(segCut.shared&&drawLimit&&(vk==='combined'||vk==='combined4'));\n    }else{\n     // Never widen a pending target to a whole-body clip or slice. Keep ordinary clips.\n     for(const i of ded){\n      u.planeCut.value&=~(1<<i);\n      u.cutPlanes.value[i].set(1,0,0,PLANE_PARK_W);\n     }\n"
 ]
];
const viewer=pin(apply(original(),edits),'e1849f127b08d7ec65b84df0d6e8e7f9778778c4');
execFileSync(process.execPath,['--input-type=module','--check'],{input:viewer});
if(mode==='--emit'){
 const nav=apply(read(join(site,'index.html'),'29873331bf62fcae7c4da07338c72e49c7116c90'),[
  ['href="./1223.html"','href="./1224.html"'],['>1223：断面の軽量化版を開く</a>','>1224：比較版を開く</a>']]);
 const html=apply(read(join(site,'1223.html'),'456386bfaa76eed409fed3a5409ba94a9d387790'),[
  ['compare-1223','compare-1224',3],['1223：断面の軽量化候補。','1224：断面表示の比較候補。'],['./1222.html','./1223.html'],['1222に戻る','1223に戻る']]);
 const app=replace(read(join(site,'app-compare-1223.js'),'42fd5a7c99f9d96ba7eb5c85ef2632ddd620aae5'),'./vr-view-compare-1223.js?v=compare-1223','./vr-view-compare-1224.js?v=compare-1224');
 execFileSync(process.execPath,['--input-type=module','--check'],{input:app});
 const out=[['1224.html',html],['app-compare-1224.js',app],['vr-view-compare-1224.js',viewer]];
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
 console.log(JSON.stringify(Object.fromEntries([...out,['index.html',nav]].map(([p,b])=>[p,hash(b)]))));
}
