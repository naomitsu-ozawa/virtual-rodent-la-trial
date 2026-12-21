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
 if(mode==='--emit')return read(join(site,'vr-view-compare-1232.js'),base);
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

const edits=[
 [
  21,
  22,
  [
   "import { PART_GLSL, PART_OWN, partBoxHas, partScrollKeeps, partSectionHolderOf, partSectionStartOf, partSectionPark, PART_OUT_M, PART_ANIM_MS, partUniforms, partSame, regionSlotMask, patchRegionLutMany, patchChildLutMany, anyHiddenIn, partBoundsOf, partBoundsAllOf, partSpreadDist, PART_ALL_X, PART_ALL_W, partProxyBox, partRayRange, partKeepVoxelOf, hideIndexPlane, partOwnRegionLut, partOwnChildLut, partHideOnlyRegionLut, partHideOnlyChildLut, PART_TEXT, PART_BTN_X, PART_RESTORE_W, runPartField, partFieldPlain, partFieldBoxOf, PART_FIELD, partFieldCodesAsync, createPartSetRunner, partPoolWorkersOf, partOccOf, partBodyHidOf, partFieldNeedsOwn, partFieldMap, markCutRegionLut, markCutChildLut, partBakeBoxOf, partBakeSlots, partBakeCrop, partBakeRewrite, partBakeRewriteMoved, bakeRegionLut, bakeChildLut, bakeRegionAnyHidden, bakeChildAnyHidden } from './vr-part-view.js?v=20261215-build9022'; // an earlier change: regions / child segments taken out of the body (the rules; the GPU side is the `part` block of startVrView)\n",
   "import { partBakeStep } from './vr-part-bake-step-compare-1233.js?v=compare-1233';\n"
  ]
 ],
 [
  809,
  809,
  [
   "#ifdef VRL_C3_CELLS\n",
   "// A group only certifies the uncut visible parent and the nearest child\n",
   "// index. Every other visible parent must be cut throughout this tile.\n",
   "bool localParentsCut(float nearT,float farT){\n",
   " for(int s=0;s<4;s++){\n",
   "  if(((sgM>>s)&1)==0||segShownW(s)<=0.5)continue;\n",
   "  if(!(farT<sgS[s]||nearT>sgE[s]))return false;\n",
   " }\n",
   " return true;\n",
   "}\n",
   "#endif\n"
  ]
 ],
 [
  877,
  878,
  [
   "vec4 segSliceColorWithSlot(float ts,vec3 o,vec3 dir,float dl,float ct[SECTION_PLANES],out int rawSlot){\n",
   " rawSlot=-2;\n"
  ]
 ],
 [
  881,
  882,
  [
   " bool showSlice=segSliceShown(ts,o,dir,dl,ct,rawSlot);\n"
  ]
 ],
 [
  893,
  893,
  [
   "}\n",
   "vec4 segSliceColor(float ts,vec3 o,vec3 dir,float dl,float ct[SECTION_PLANES]){\n",
   " int rawSlot;return segSliceColorWithSlot(ts,o,dir,dl,ct,rawSlot);\n"
  ]
 ],
 [
  970,
  970,
  [
   " int localUncut=0;\n"
  ]
 ],
 [
  971,
  971,
  [
   "  if(((sgM>>s)&1)==0)localUncut|=1<<s;\n"
  ]
 ],
 [
  979,
  979,
  [
   " float c3span=1e30;\n"
  ]
 ],
 [
  980,
  981,
  [
   "  c3span=step+5.0/rate;\n",
   " if(segCutSkip==1&&c3span<1e29)recess.y-=c3span;\n"
  ]
 ],
 [
  982,
  982,
  [
   " // This certificate names exactly one absent parent. Refuse it if a\n",
   " // later visibility or auxiliary draw changed the actual shader slots.\n",
   " bool localOn=(segCutSkip&3)==2&&localUncut!=0&&(localUncut&(localUncut-1))==0&&\n",
   "              localUncut==(segCutSkip>>2);\n"
  ]
 ],
 [
  1208,
  1208,
  [
   "#ifdef VRL_C3_CELLS\n",
   "  highp uint skObserver=256u;\n",
   "#endif\n"
  ]
 ],
 [
  1274,
  1274,
  [
   "#ifdef VRL_C3_CELLS\n",
   "   highp int localGroup=-1;\n",
   "#endif\n"
  ]
 ],
 [
  1297,
  1298,
  [
   "      skBlk=sb;skBits=texelFetch(skipTex,sb,0).rg;skObserver=256u;\n"
  ]
 ],
 [
  1308,
  1308,
  [
   "     }\n",
   "     if(localOn&&scF&&t>faceT&&skObserver!=0u){\n",
   "      highp ivec3 group=(sc>>1)&1;\n",
   "      localGroup=group.x+2*group.y+4*group.z;\n"
  ]
 ],
 [
  1351,
  1351,
  [
   "   // Consult the local certificate only AFTER R8 declined to jump.\n",
   "   // Its bits do not certify the step length. One read per live tile.\n",
   "   bool localEmpty=false;\n",
   "   if(localGroup>=0){\n",
   "    if(skObserver==256u)skObserver=c3span<1e29&&localParentsCut(t,t+c3span)?texelFetch(segCutSkipTex,skBlk,0).r:0u;\n",
   "    localEmpty=((skObserver>>uint(localGroup))&1u)!=0u;\n",
   "   }\n"
  ]
 ],
 [
  1354,
  1357,
  [
   "   if(scF&&(localEmpty||(t>parentVoid.x&&t<parentVoid.y))){\n",
   "    if(!localEmpty)childIds=childIdsAt(tcO+tcD*t);\n",
   "    if(localEmpty||childIds.y==0){prevValid=true;prevSkip=true;lastIndex=-1;prevHid=false;previousT=t;t+=step;continue;}\n"
  ]
 ],
 [
  1500,
  1500,
  [
   "   int tiedSlot=-2;\n"
  ]
 ],
 [
  1516,
  1516,
  [
   "#elif defined(VRL_C3_CELLS)\n",
   "    int sliceSlot;\n",
   "    VRL_MP vec4 sc=segSliceColorWithSlot(sliceAt,o,dir,0.01*step,crossT,sliceSlot);\n",
   "    if(sliceAt==capT)tiedSlot=sliceSlot;\n"
  ]
 ],
 [
  1559,
  1559,
  [
   "#elif defined(VRL_C3_CELLS)\n",
   "    // Only the exactly coincident slice shares this raw classification.\n",
   "    // The cap retains its own cut tests, child material and depth.\n",
   "    int ci=tiedSlot>=-1?tiedSlot:segmentIndexAt(texCoord(cp));\n"
  ]
 ],
 [
  1640,
  1640,
  [
   "#ifdef VRL_C3_CELLS\n",
   "   highp int localGroup=-1;\n",
   "#endif\n"
  ]
 ],
 [
  1663,
  1664,
  [
   "      skBlk=sb;skBits=texelFetch(skipTex,sb,0).rg;skObserver=256u;\n"
  ]
 ],
 [
  1674,
  1674,
  [
   "     }\n",
   "     if(localOn&&scF&&t>faceT&&skObserver!=0u){\n",
   "      highp ivec3 group=(sc>>1)&1;\n",
   "      localGroup=group.x+2*group.y+4*group.z;\n"
  ]
 ],
 [
  1717,
  1717,
  [
   "   // Consult the local certificate only AFTER R8 declined to jump.\n",
   "   // Its bits do not certify the step length. One read per live tile.\n",
   "   bool localEmpty=false;\n",
   "   if(localGroup>=0){\n",
   "    if(skObserver==256u)skObserver=c3span<1e29&&localParentsCut(t,t+c3span)?texelFetch(segCutSkipTex,skBlk,0).r:0u;\n",
   "    localEmpty=((skObserver>>uint(localGroup))&1u)!=0u;\n",
   "   }\n"
  ]
 ],
 [
  1720,
  1721,
  [
   "   if(scF&&(localEmpty||(t>parentVoid.x&&t<parentVoid.y))\n"
  ]
 ],
 [
  1722,
  1724,
  [
   "    if(!localEmpty)childIds=childIdsAt(tcO+tcD*t);\n",
   "    if(localEmpty||childIds.y==0){prevValid=true;prevSkip=true;lastIndex=-1;prevHid=false;previousT=t;t+=step;continue;}\n"
  ]
 ],
 [
  7260,
  7264,
  [
   "  // Optional 1-byte/4^3 proof for the existing hide-free C3 reader.\n",
   "  // All targets: certify an exact single step with the distance bytes.\n",
   "  // One uncut parent: certify absent tissue and G, not the step length.\n"
  ]
 ],
 [
  7282,
  7283,
  [
   "   if(spectator&&(!(observer>=0&&observer<=3)||!rgb))return null;\n",
   "   const stride=observer===3?1:4,offset=observer===3?0:observer;\n"
  ]
 ],
 [
  7289,
  7291,
  [
   "    if(spectator&&(!(colors instanceof Uint8Array)||colors.length!==stride*n)){invalid=true;return true}\n",
   "    const ok=spectator?i=>rg[2*i+1]===0&&colors[i*stride+offset]<124:clear;\n"
  ]
 ],
 [
  7296,
  7297,
  [
   "     // Incomplete edge groups and uncertain G or class never qualify.\n"
  ]
 ],
 [
  7366,
  7367,
  [
   "   let rgb=null,observerTex=null;\n"
  ]
 ],
 [
  7368,
  7377,
  [
   "    const slot=31-Math.clz32(spectator),c=s.chan[slot],four=c===3;\n",
   "    const t3=observerTex=four?t.cls4:t.combo,img=t3?.image;\n",
   "    rgb=stale?null:q.rgb;\n",
   "    // Classification bytes are immutable (body alpha alone may rebuild).\n",
   "    // This proof is never carried over to a baked body or detached part.\n",
   "    if(typeof WeakRef!=='function'||!img||!(img.data instanceof Uint8Array)||\n",
   "       img.data.length!==(four?1:4)*im.width*im.height*im.depth||\n",
   "       img.width!==im.width||img.height!==im.height||img.depth!==im.depth||\n",
   "       t3.format!==(four?THREE.RedFormat:THREE.RGBAFormat)||t3.type!==THREE.UnsignedByteType||\n"
  ]
 ],
 [
  7378,
  7379,
  [
   "       !Number.isInteger(c)||c<0||c>3||u.clsChan.value.getComponent(slot)!==c||\n",
   "       u.clsTex.value!==t.combo||(four&&(!cls4On||u.cls4Tex.value!==t3))){\n"
  ]
 ],
 [
  7380,
  7380,
  [
   "     return null;\n",
   "    }\n",
   "    if(rgb&&(rgb.tex.deref()!==t3||rgb.colors.deref()!==img.data||rgb.ver!==t3.version)){\n",
   "     dropCellUpload(q);q.texture?.dispose();q.texture=null;\n",
   "     q.build=null;q.complete=false;q.rgb=null;q.sparse=(q.sparse||0)&~(1<<spectator);\n"
  ]
 ],
 [
  7418,
  7419,
  [
   "    q.build=null;q.complete=false;q.spectator=spectator;q.rgb=null;\n"
  ]
 ],
 [
  7428,
  7429,
  [
   "     if(spectator&&!rgb){const t3=observerTex;rgb=q.rgb={tex:new WeakRef(t3),colors:new WeakRef(t3.image.data),ver:t3.version}}\n"
  ]
 ],
 [
  7461,
  7463,
  [
   "        (spectator&&((observerTex!==t.combo&&observerTex!==t.cls4)||rgb.tex.deref()!==observerTex||\n",
   "         rgb.colors.deref()!==observerTex.image?.data||rgb.ver!==observerTex.version))){dropCellUpload(q);return}\n"
  ]
 ],
 [
  7663,
  7664,
  [
   "      if(!spectator||((spectator&(spectator-1))===0&&aim!==0&&parts.length===0&&u.clsTex.value===t.combo)){\n"
  ]
 ],
 [
  7666,
  7667,
  [
   "       if(tex){u.segCutSkip.value=spectator?2|(spectator<<2):1;u.segCutSkipTex.value=tex}\n"
  ]
 ],
 [
  7677,
  7678,
  [
   "   const skipBound=segCut.active&&(u.segCutSkip?.value>0);\n"
  ]
 ]
];
const viewer=pin(applyLineEdits(original(),edits),"42eb7fd13bb591377b33d4fb9f6ef7f6ea899a88");
execFileSync(process.execPath,['--input-type=module','--check'],{input:viewer});
const assets=[["vr-part-bake-step-compare-1233.js", "export function partBakeStep(b, t, budget, ops) {\n  const [W, H, D] = t.dims;\n  if (b.z < D) { // the original from its bytes in memory (t.combo.image.data, the path uploadCombo takes), not by a GPU-to-GPU copy of t.combo (framebuffer layer + copyTexSubImage3D)\n    if (!b.origTex) { b.origTex = ops.wrap(t.combo.image.data, t.dims, 4); if (b.cls4Tex && t.cls4) b.orig4Tex = ops.wrap(t.cls4.image.data, t.dims, 1); }\n    const k = Math.max(1, Math.floor(budget / (W * H * 4))), z1 = Math.min(D, b.z + k);\n    // The body is not shown until the patch has overwritten b.box. Skip\n    // this region on slabs whose untouched bytes fit in one rectangular\n    // upload. A small/interior box must not multiply the WebGL copy calls.\n    let lo=[0,0,b.z],hi=[W,H,z1];\n    const [x,y,z]=b.box.lo,[bw,bh,bd]=b.box.size;\n    if (x===0 && bw===W && y===0 && bh===H) {\n      if (z<=b.z) lo[2]=Math.max(b.z,Math.min(z1,z+bd));\n      else if (z+bd>=z1) hi[2]=Math.max(b.z,Math.min(z1,z));\n    } else if (z<=b.z && z+bd>=z1) {\n      if (x===0 && bw===W) {\n        if (y===0) lo[1]=bh;\n        else if (y+bh===H) hi[1]=y;\n      } else if (y===0 && bh===H) {\n        if (x===0) lo[0]=bw;\n        else if (x+bw===W) hi[0]=x;\n      }\n    }\n    if (lo[0]<hi[0] && lo[1]<hi[1] && lo[2]<hi[2]) {\n      ops.copy(b.origTex,b.tex,lo,hi,lo); if (b.orig4Tex) ops.copy(b.orig4Tex,b.cls4Tex,lo,hi,lo);\n    }\n    b.z = z1;\n    if (z1 >= D) { ops.drop(b.origTex); b.origTex = null; if (b.orig4Tex) ops.drop(b.orig4Tex); b.orig4Tex = null; }\n    return false;\n  }\n  if (!b.patch) return false;\n  const [bw, bh, bd] = b.box.size;\n  if (!b.srcTex) { b.srcTex = ops.wrap(b.patch.rgba, [bw, bh, bd], 4); if (b.patch.c4 && b.cls4Tex) b.src4Tex = ops.wrap(b.patch.c4, [bw, bh, bd], 1); }\n  const og = b.org || [0, 0, 0]; // the texture's own origin on the combined grid (a part's box-sized texture, vr-view.js pbStart); none: the texture is the combined grid itself\n  const k = Math.max(1, Math.floor(budget / (bw * bh * 4))), z1 = Math.min(bd, b.pz + k), at = [b.box.lo[0] - og[0], b.box.lo[1] - og[1], b.box.lo[2] + b.pz - og[2]];\n  ops.copy(b.srcTex, b.tex, [0, 0, b.pz], [bw, bh, z1], at); if (b.src4Tex) ops.copy(b.src4Tex, b.cls4Tex, [0, 0, b.pz], [bw, bh, z1], at);\n  b.pz = z1;\n  if (z1 >= bd) { b.ready = true; b.patch = null; ops.drop(b.srcTex); b.srcTex = null; if (b.src4Tex) ops.drop(b.src4Tex); b.src4Tex = null; }\n  return b.ready;\n}\n", "6d44ec216ad791e93625f9407cd24beb849d79d9"]];
for(const [,source,sha] of assets)execFileSync(process.execPath,['--input-type=module','--check'],{input:pin(source,sha)});
if(mode==='--emit'){
 const nav=apply(read(join(site,'index.html'),'f14fee13c36e02015cc4aa16b188edb518318419'),[
  ['href="./1232.html"','href="./1233.html"'],['>1232：通常・専用断面の混在修正版を開く</a>','>1233：追加軽量化版を開く</a>']]);
 const html=apply(read(join(site,'1232.html'),'f30bd3b6c8baf720f8dd11d46f48424335783056'),[
  ['compare-1232','compare-1233',3],['1232：通常断面と専用断面を併用したときの濃淡表示の修正版。','1233：断面と切り出しの追加軽量化候補。'],['./1231.html','./1232.html'],['1231に戻る','1232に戻る']]);
 const app=replace(read(join(site,'app-compare-1232.js'),'52efbc5c15c51f8360dbfd1e7691d3bb4b5bb506'),'./vr-view-compare-1232.js?v=compare-1232','./vr-view-compare-1233.js?v=compare-1233');
 execFileSync(process.execPath,['--input-type=module','--check'],{input:app});
 const out=[['1233.html',html],['app-compare-1233.js',app],['vr-view-compare-1233.js',viewer],...assets.map(([name,v])=>[name,v])];
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
 console.log(JSON.stringify(Object.fromEntries([...out,['index.html',nav]].map(([p,b])=>[p,hash(b)]))));
}
