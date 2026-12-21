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
const base='4a183d01ecc146d0af8a0556b690faece1f03377';
function original(){
 if(mode==='--emit')return read(join(site,'vr-view-compare-1227.js'),base);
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
 return pin(applyLineEdits(from1225,JSON.parse(recipe27[0])),base);
}
const applyLineEdits=(s,edits)=>{
 const lines=s.split(/(?<=\n)/);
 for(let i=edits.length-1;i>=0;i--){const [from,to,repl]=edits[i];lines.splice(from,to-from,...repl)}
 return lines.join('')
};

const edits=[
 [
  51,
  52,
  [
   "import { createComboRebuild } from './vr-combo-rebuild-c3.js?v=c3-worker-1';\n"
  ]
 ],
 [
  213,
  214,
  [
   "#if defined(VRL_SEGCUT) && defined(VRL_SEGCUT_LIMIT) && SECTION_PLANES == 2 && defined(VRL_CHILDREN) && defined(VRL_NOHIDE) && defined(VRL_NO_GENERAL) && defined(VRL_OPAQUE) && defined(VRL_CLS4) && !defined(VRL_NO_EVENTS) && !defined(VRL_REGIONS) && !defined(VRL_PART) && !defined(VRL_SHARED_INTERVAL) && !defined(VRL_FIXED_CUT_QUEUE)\n"
  ]
 ],
 [
  236,
  237,
  [
   "#if defined(VRL_CHILDREN) && defined(VRL_NOHIDE) && defined(VRL_NO_GENERAL) && defined(VRL_OPAQUE) && (!defined(VRL_SEGCUT_LIMIT)||defined(VRL_FIXED_CUT_QUEUE)) && !defined(VRL_NO_EVENTS) && !defined(VRL_REGIONS) && !defined(VRL_PART) && !defined(VRL_SHARED_INTERVAL)\n",
   "#define VRL_C3_CELLS\n",
   "#endif\n",
   "#if (defined(VRL_OPAQUE)&&!defined(VRL_CHILDREN)) || defined(VRL_C3_CELLS)\n"
  ]
 ],
 [
  819,
  819,
  [
   "#endif\n",
   "#if defined(VRL_SHARED_INTERVAL) || defined(VRL_FIXED_CUT_QUEUE)\n"
  ]
 ],
 [
  826,
  826,
  [
   "#ifdef VRL_FIXED_CUT_QUEUE\n",
   "// Stable scalar compare/exchange, preserving the first exact tie (including signed zero).\n",
   "void insertDedicatedSlice(inout float head,inout float candidate){\n",
   " if(head>candidate){float old=head;head=candidate;candidate=old;}\n",
   " else if(head==candidate)candidate=1e30;\n",
   "}\n",
   "#endif\n"
  ]
 ],
 [
  834,
  835,
  [
   " #ifndef VRL_FIXED_CUT_QUEUE\n",
   " for(int i=0;i<SECTION_PLANES;i++){if(i>=planeCount)break;if(segPlane[i]==0&&ct[i]==ts)return true;}\n",
   " #endif\n",
   " vec3 p=o+dir*ts;int ci=segmentIndexAt(texCoord(p));rawSlot=ci;return ci>=0&&segCutAt(ci,ts-dl,texCoord(p),o+dir*(ts-dl))!=segCutAt(ci,ts+dl,texCoord(p),o+dir*(ts+dl));\n"
  ]
 ],
 [
  874,
  875,
  [
   "#if defined(VRL_SHARED_INTERVAL) || defined(VRL_FIXED_CUT_QUEUE)\n"
  ]
 ],
 [
  896,
  896,
  [
   "#ifdef VRL_C3_CELLS\n",
   " // Open interval in which every targeted halfspace is cut. The host\n",
   " // enables the mask only when these parents include every shown slot.\n",
   " vec2 recess=vec2(-1e30,1e30);\n",
   "#endif\n"
  ]
 ],
 [
  906,
  906,
  [
   "#ifdef VRL_C3_CELLS\n",
   "  if(a>-1e30)recess.y=min(recess.y,a);else recess.x=max(recess.x,b);\n",
   "#endif\n"
  ]
 ],
 [
  918,
  918,
  [
   "#ifdef VRL_C3_CELLS\n",
   " // A ray cannot remain in (or reenter) one 4^3 block for more than\n",
   " // 4 / rate. Allow an extra voxel for arithmetic, then one whole step\n",
   " // before the next cap. Extreme coordinates disable this optional test.\n",
   " vec3 c3v=abs(texDims*tcD);\n",
   " float rate=max(c3v.x,max(c3v.y,c3v.z));\n",
   " if(segCutSkip!=0&&rate>1e-8&&endT*rate<16384.0&&all(lessThan(abs(texDims*tcO),vec3(16384.0))))\n",
   "  recess.y-=step+5.0/rate;\n",
   " else recess.y=-1e30;\n",
   "#endif\n"
  ]
 ],
 [
  1037,
  1037,
  [
   "  #ifdef VRL_FIXED_CUT_QUEUE\n",
   "  vec4 fixedT=vec4(1e30);\n",
   "  #endif\n"
  ]
 ],
 [
  1039,
  1040,
  [
   "   if(crossT[i]>=lo-1e-5&&crossT[i]<=hi+1e-5){\n",
   "  #ifdef VRL_FIXED_CUT_QUEUE\n",
   "    // Compile-time plane count, no permutation/index table.\n",
   "    if(i==0)fixedT.x=crossT[0];\n",
   "    else if(i==1)fixedT.y=crossT[1];\n",
   "    #if SECTION_PLANES >= 3\n",
   "    else if(i==2)fixedT.z=crossT[2];\n",
   "    #endif\n",
   "    #if SECTION_PLANES >= 4\n",
   "    else fixedT.w=crossT[3];\n",
   "    #endif\n",
   "  #else\n",
   "    sliceT[nSlice]=crossT[i];nSlice++;\n",
   "  #endif\n",
   "   }} // PROTOTYPE: a parent preset's plane: its slice also only where its own slot is kept by its target's planes (sgS / sgE, as segCutAt)\n"
  ]
 ],
 [
  1043,
  1043,
  [
   "  #ifdef VRL_FIXED_CUT_QUEUE\n",
   "  sliceQueue.xy=fixedT.xy;\n",
   "  insertDedicatedSlice(sliceQueue.x,sliceQueue.y);\n",
   "  #if SECTION_PLANES >= 3\n",
   "  float z=fixedT.z;\n",
   "  insertDedicatedSlice(sliceQueue.x,z);insertDedicatedSlice(sliceQueue.y,z);sliceQueue.z=z;\n",
   "  #endif\n",
   "  #if SECTION_PLANES >= 4\n",
   "  float w=fixedT.w;\n",
   "  insertDedicatedSlice(sliceQueue.x,w);insertDedicatedSlice(sliceQueue.y,w);insertDedicatedSlice(sliceQueue.z,w);sliceQueue.w=w;\n",
   "  #endif\n",
   "  #else\n"
  ]
 ],
 [
  1047,
  1047,
  [
   "  #endif\n"
  ]
 ],
 [
  1200,
  1200,
  [
   "#ifdef VRL_C3_CELLS\n",
   "     if(sb!=skBlk){\n",
   "      skBlk=sb;skBits=texelFetch(skipTex,sb,0).rg;\n",
   "      if(t>recess.x&&t<recess.y){\n",
   "       // One bit certifies a 2^3 group of dual cells: all 27 support\n",
   "       // voxels have G = 0 and a cut-field byte <= 2. Expand each\n",
   "       // nibble into one stock skip word (2 rows on each of 2 slices).\n",
   "       highp uint clearCubes=texelFetch(segCutSkipTex,sb,0).r;\n",
   "       highp uvec2 c3m=uvec2(clearCubes,clearCubes>>4u)&15u;\n",
   "       c3m=(c3m|(c3m<<6u))&0x303u;\n",
   "       c3m=(c3m|(c3m<<1u))&0x505u;\n",
   "       skBits|=c3m*0x330033u;\n",
   "      }\n",
   "     }\n",
   "#else\n"
  ]
 ],
 [
  1201,
  1201,
  [
   "#endif\n"
  ]
 ],
 [
  1516,
  1516,
  [
   "#ifdef VRL_C3_CELLS\n",
   "     if(sb!=skBlk){\n",
   "      skBlk=sb;skBits=texelFetch(skipTex,sb,0).rg;\n",
   "      if(t>recess.x&&t<recess.y){\n",
   "       // One bit certifies a 2^3 group of dual cells: all 27 support\n",
   "       // voxels have G = 0 and a cut-field byte <= 2. Expand each\n",
   "       // nibble into one stock skip word (2 rows on each of 2 slices).\n",
   "       highp uint clearCubes=texelFetch(segCutSkipTex,sb,0).r;\n",
   "       highp uvec2 c3m=uvec2(clearCubes,clearCubes>>4u)&15u;\n",
   "       c3m=(c3m|(c3m<<6u))&0x303u;\n",
   "       c3m=(c3m|(c3m<<1u))&0x505u;\n",
   "       skBits|=c3m*0x330033u;\n",
   "      }\n",
   "     }\n",
   "#else\n"
  ]
 ],
 [
  1517,
  1517,
  [
   "#endif\n"
  ]
 ],
 [
  2533,
  2534,
  [
   "const segCutMaterials=(set,nh,limit,u,plane,shared,part=false,exact=false)=>{\n"
  ]
 ],
 [
  2535,
  2536,
  [
   " const vars=materialVariants(makeVolumeBase({...definesOfKey(set),...(nh?{VRL_NOHIDE:''}:{}),...(part?{VRL_PART:''}:{}),...(exact?{VRL_FIXED_CUT_QUEUE:''}:{}),VRL_SEGCUT:'',...(limit?{VRL_SEGCUT_LIMIT:limit}:{}),...(shared?{VRL_SHARED_INTERVAL:''}:{})},uniforms));\n"
  ]
 ],
 [
  5966,
  5966,
  [
   " const ordinaryVolumeAncestry=o=>{\n",
   "  for(;o;o=o.parent){if(!o.matrixAutoUpdate||!o.matrixWorldAutoUpdate)return false;if(o===scene)return !scene.parent}\n",
   "  return false;\n",
   " };\n"
  ]
 ],
 [
  6163,
  6164,
  [
   "   if(section.on){\n",
   "    // These queries already update each relevant ancestry before reading a\n",
   "    // matrix. Leave controllers with externally managed matrices on the old\n",
   "    // full update, and leave the renderer's final scene update untouched.\n",
   "    let localSectionMatrices=!pair?.on&&ordinaryVolumeAncestry(mesh);\n",
   "    for(let i=0;i<planes.length&&localSectionMatrices;i++)\n",
   "     if(!ordinaryVolumeAncestry(planes[i].obj)||(!planes[i].target&&planes[i].part))localSectionMatrices=false;\n",
   "    if(!localSectionMatrices)scene.updateMatrixWorld();\n",
   "    tmpE.copy(head);mesh.worldToLocal(tmpE);\n"
  ]
 ],
 [
  6335,
  6335,
  [
   "    }else if(parts.length&&!pair?.on&&ordinaryVolumeAncestry(mesh)&&parts.every(q=>!q.on||ordinaryVolumeAncestry(q.mesh))){\n",
   "     // The volume pass uses only these matrixWorld copies, not menus,\n",
   "     // controllers, markers or section artwork. Those update on the main draw.\n",
   "     mesh.updateWorldMatrix(true,false);\n",
   "     for(const q of parts)if(q.on)q.mesh.updateWorldMatrix(true,false);\n"
  ]
 ],
 [
  6902,
  6903,
  [
   "  const scEnsure=(vk,compile=true,limit=0,exact=false)=>{\n"
  ]
 ],
 [
  6905,
  6906,
  [
   "   const st=msets.get(setKey),nh=!body&&!!hideFreeOf(st,material.uniforms,vk,true),shared=!exact&&limit>1&&segCut.shared,k=segCutProgramKey(setKey,nh,limit,shared)+(body?'|part':'')+(exact?'|exact':'');let e=scS.sets.get(k);\n"
  ]
 ],
 [
  6911,
  6912,
  [
   "    e={...segCutMaterials(setKey,nh,limit,body?{...body,...unifs}:unifs,scFixedPlanes[limit],shared,!!body,exact),limit,exact,compiled:new Set(),busy:'',failed:new Set(),unavailable:new Set()};scS.sets.set(k,e);\n"
  ]
 ],
 [
  6947,
  6948,
  [
   "  // Optional 1-byte/4^3 proof for the existing hide-free C3 occupancy\n",
   "  // reader. Only the two-or-more-target case below starts any work. Use\n",
   "  // the other shown slots' immutable distance bytes: their min bounds\n",
   "  // segCutField from above, even if the anchor's protected EDT changes.\n",
   "  const cellSource=(t,kids)=>kids&&setKey==='C'&&childTex?{\n",
   "   child:P.child,tex:childTex,version:childTex.version,dist:P.dist.data,C:P.dist.C,\n",
   "   chan:Array.from(P.cls.chan),shape:Array.from(t.dims)\n",
   "  }:null;\n",
   "  const makeCellJob=(src,mask,spectator=0,rgb=null)=>{\n",
   "   const {shape:[w,h,d],dist,C,chan,child:{rg}}=src,wh=w*h,n=wh*d;\n",
   "   const active=chan.filter((c,s)=>c>=0&&((mask>>s)&1));\n",
   "   if(![w,h,d].every(a=>Number.isInteger(a)&&a>=3&&a<=256)||\n",
   "      !(dist instanceof Uint8Array)||!(rg instanceof Uint8Array)||\n",
   "      !Number.isInteger(C)||C<2||C>4||dist.length!==n*C||rg.length!==2*n||\n",
   "      !active.length||active.length>3||active.some(c=>!Number.isInteger(c)||c>=C))return null;\n",
   "   const [a,b=a,c=b]=active,grid=skipGrid(src.shape),[nx,ny,nz]=grid;\n",
   "   const bits=new Uint8Array(nx*ny*nz);\n",
   "   let y=0,z=0,count=0;\n",
   "   const clear=i=>!rg[2*i+1]&&(dist[i*C+a]<=2||dist[i*C+b]<=2||dist[i*C+c]<=2);\n",
   "   // The remaining shown slot has no cut. Use its exact RGB channel for a\n",
   "   // conservative < 124/255 bound over all interpolation support texels.\n",
   "   const observer=spectator?chan[31-Math.clz32(spectator)]:-1;\n",
   "   if(spectator&&(!(observer>=0&&observer<3)||!rgb))return null;\n",
   "   const maxRows=spectator?64:128;\n",
   "   let invalid=false;\n",
   "   return {grid,bits,get count(){return invalid?0:count},tick(){\n",
   "    // One weak dereference per slice, not per support check. Do not keep\n",
   "    // a second old 4-byte/voxel array alive through a scene/asset switch.\n",
   "    const colors=rgb?.deref();\n",
   "    if(spectator&&(!(colors instanceof Uint8Array)||colors.length!==4*n)){invalid=true;return true}\n",
   "    const ok=spectator?i=>clear(i)&&colors[(i<<2)+observer]<124:clear;\n",
   "    // Yield by wall time and by row count (also on a coarse timer).\n",
   "    const t0=performance.now();let rows=0;\n",
   "    while(z+2<d){\n",
   "     const base=z*wh+y*w,q=((z>>2)*ny+(y>>2))*nx,k=(y&2)+((z&2)<<1);\n",
   "     // Each 2^3 group of dual cells needs all 3^3 support voxels.\n",
   "     // Incomplete edge groups and uncertain G or distance never qualify.\n",
   "     cells:for(let x=0;x+2<w;x+=2){\n",
   "      const p=base+x;\n",
   "      if(!ok(p+wh+w+1))continue;\n",
   "      for(let j=0;j<3;j++)for(let i=0;i<3;i++){\n",
   "       const o=p+j*wh+i*w;\n",
   "       if(!ok(o)||!ok(o+1)||!ok(o+2))continue cells;\n",
   "      }\n",
   "      bits[q+(x>>2)]|=1<<(k+((x>>1)&1));count++;\n",
   "     }\n",
   "     y+=2;if(y+2>=h){y=0;z+=2}\n",
   "     if(++rows>=maxRows||performance.now()-t0>=0.20)break;\n",
   "    }\n",
   "    return z+2>=d;\n",
   "   }};\n",
   "  };\n",
   "  let cellId=0;\n",
   "  const cellAnswer=m=>{\n",
   "   if(m.t!=='sccells'){scS.mgr?.answer(m);return}\n",
   "   const q=scS.skip,j=q?.workerJob;\n",
   "   if(!j||m.id!==j.id||q.source!==scS.src||q.field!==scS.tex||scS.texKey!==scS.want)return;\n",
   "   q.workerJob=null;\n",
   "   if(q.demand!==0||j.port.gen!==j.gen){q.workerTried=false;return}\n",
   "   if(!m.grid?.every((v,i)=>v===j.grid[i])||m.grid.length!==3||\n",
   "      !Number.isInteger(m.count)||m.count<0||m.count>8*j.n){q.workerFallback=true;return}\n",
   "   if(m.count<j.n){q.sparse=(q.sparse||0)|1;return}\n",
   "   if(!(m.buf instanceof ArrayBuffer)||m.buf.byteLength!==j.n){q.workerFallback=true;return}\n",
   "   q.workerReady={grid:j.grid,bits:new Uint8Array(m.buf),count:m.count};\n",
   "  };\n",
   "  const dropCellUpload=q=>{\n",
   "   if(q?.upKey){q.queue.clear();q.queue=null;q.upKey='';q.upTex?.dispose();q.upTex=null;if(q.workerUploading){q.workerUploading=false;q.workerTried=false}}\n",
   "  };\n",
   "  const cellIdle=q=>{\n",
   "   // No new timer queries. Use callbacks and the existing JS/GPU samples;\n",
   "   // without a GPU timer, cadence still gates work. Never block drawing.\n",
   "   const f=vrSaveGate.frame,budget=1000/(targetRate()||72),dt=f.last-(q.last||0);\n",
   "   q.last=f.last;\n",
   "   const prev=q.stats||(q.stats={});\n",
   "   let gpuMs=0,jsMs=0;\n",
   "   for(const k of ['vol','main','js']){\n",
   "    const n=counts[k],v=sums[k],dn=n-(prev[k]||0),ms=dn>0?(v-(prev[k+'Ms']||0))/dn:n?v/n:0;\n",
   "    prev[k]=n;prev[k+'Ms']=v;\n",
   "    if(k==='js')jsMs=ms;else gpuMs+=ms;\n",
   "   }\n",
   "   if(!f.live||!(dt>0&&dt<=budget*1.20)||!(f.fast>0&&f.fast<=budget*1.10)||\n",
   "      jsMs>budget*.65||gpuMs>budget*.90||performance.now()-f.last>budget*.45||\n",
   "      pending.length>=maxPendingTimers-1||ui.swapBusy||shotRequested||hist.isOpen||\n",
   "      bench.active||anBench.active||selfCheck.active||selfCheck.measuring||\n",
   "      dragging||grabbing.size||wheelOwner||pw||menuHeld||helpHeld||evHeld||\n",
   "      controllers.some(({userData:c})=>c.drag||c.press||c.lblDrag||c.moving||c.wristScroll||c.bDown||\n",
   "       Math.abs(c.source?.gamepad?.axes?.[2]||0)>.15||\n",
   "       Math.abs(c.source?.gamepad?.axes?.[3]||0)>.15)){\n",
   "    q.after=frameNo+8;return false;\n",
   "   }\n",
   "   return frameNo>=(q.after||0);\n",
   "  };\n",
   "  const cellSkip=(q,t,u,spectator=0)=>{\n",
   "   if(!q?.cells||q.disabled||q.field!==scS.tex||q.source!==scS.src||scS.texKey!==scS.want)return null;\n",
   "   const s=q.cells,g=P?.child,im=childTex?.image;\n",
   "   if(s.child!==g||g?.rg!==scS.src.kids||g.list!==childList||s.tex!==childTex||childTex!==u.childTex.value||\n",
   "      childTex.version!==s.version||im?.data!==g.rg||im.width!==t.dims[0]||im.height!==t.dims[1]||im.depth!==t.dims[2]||\n",
   "      childTex.format!==THREE.RGFormat||childTex.type!==THREE.UnsignedByteType||\n",
   "      childTex.minFilter!==THREE.NearestFilter||childTex.magFilter!==THREE.NearestFilter||\n",
   "      P.dist?.data!==s.dist||P.dist.C!==s.C||s.dist?.length!==s.C*im.width*im.height*im.depth||\n",
   "      g.rg.length!==2*im.width*im.height*im.depth||s.chan.some((c,i)=>P.cls.chan[i]!==c)||\n",
   "      s.shape.some((v,i)=>v!==t.dims[i]||v!==g.dims?.[i]||v!==u.texDims.value.getComponent(i))){\n",
   "    q.disabled=true;q.build=null;dropCellUpload(q);q.texture?.dispose();q.texture=null;return null;\n",
   "   }\n",
   "   q.demand=spectator;\n",
   "   const stale=(q.spectator||0)!==spectator;\n",
   "   let rgb=null;\n",
   "   if(spectator){\n",
   "    const t3=t.combo,rgba=t3?.image,slot=31-Math.clz32(spectator);\n",
   "    rgb=q.rgb;\n",
   "    // Source's RGB is immutable (combo rebuild writes alpha only). Every\n",
   "    // proof and late transfer is pinned to this renderer's texture/bytes.\n",
   "    if(typeof WeakRef!=='function'||!rgba||(rgb&&(rgb.tex.deref()!==t3||\n",
   "       rgb.colors.deref()!==rgba.data||rgb.ver!==t3.version))||\n",
   "       !(rgba.data instanceof Uint8Array)||rgba.data.length!==4*im.width*im.height*im.depth||\n",
   "       rgba.width!==im.width||rgba.height!==im.height||rgba.depth!==im.depth||\n",
   "       t3.format!==THREE.RGBAFormat||t3.type!==THREE.UnsignedByteType||\n",
   "       t3.minFilter!==THREE.LinearFilter||t3.magFilter!==THREE.LinearFilter||\n",
   "       s.chan[slot]<0||s.chan[slot]>=3||u.clsChan.value.getComponent(slot)!==s.chan[slot]){\n",
   "     if(!stale)dropCellUpload(q);\n",
   "     return null;\n",
   "    }\n",
   "   }\n",
   "   if(!stale&&q.texture)return q.texture;\n",
   "   if((q.sparse||0)&(1<<spectator))return null;\n",
   "   if(uploadQueue.pending||t.rb?.busy)return null;\n",
   "   // No voxel buffers: only channel numbers. Proof work does not depend on\n",
   "   // headset cadence. Keep the original paused route for spectator proofs.\n",
   "   if(!stale&&!spectator&&!q.workerFallback&&!q.upKey&&!q.workerReady){\n",
   "    const port=q.source.cellPort;\n",
   "    if(q.workerJob&&q.workerJob.gen===port?.gen&&performance.now()<q.workerJob.until)return null;\n",
   "    if(q.workerJob){q.workerJob=null;q.workerFallback=true}\n",
   "    if(port&&!q.workerTried){\n",
   "     q.workerTried=true;\n",
   "     const grid=skipGrid(s.shape),n=grid[0]*grid[1]*grid[2];\n",
   "     const j={id:++cellId,port,gen:port.gen,grid,n,until:performance.now()+15000};\n",
   "     const chans=s.chan.filter((c,slot)=>c>=0&&((q.mask>>slot)&1));\n",
   "     q.workerJob=j;\n",
   "     try{if(port.post({t:'sccells',id:j.id,chans}))return null}catch{}\n",
   "     q.workerJob=null;q.workerFallback=true;\n",
   "    }\n",
   "   }\n",
   "   // Slow but currently idle headset may still stream an already computed\n",
   "   // proof. One <=16 KiB slab per eight frames; do not compete with normal uploads.\n",
   "   const workerUpload=!stale&&!spectator&&(q.workerReady||q.workerUploading);\n",
   "   if(workerUpload){\n",
   "    if(!vrSaveGate.frame.live||ui.swapBusy||shotRequested||hist.isOpen||\n",
   "       bench.active||anBench.active||selfCheck.active||selfCheck.measuring||\n",
   "       dragging||grabbing.size||wheelOwner||pw||menuHeld||helpHeld||evHeld||\n",
   "       controllers.some(({userData:c})=>c.drag||c.press||c.lblDrag||c.moving||c.wristScroll||c.bDown||\n",
   "        Math.abs(c.source?.gamepad?.axes?.[2]||0)>.15||Math.abs(c.source?.gamepad?.axes?.[3]||0)>.15)||\n",
   "       frameNo<(q.workerAfter||0))return null;\n",
   "    q.workerAfter=frameNo+8;\n",
   "   }else if(!cellIdle(q))return null;\n",
   "   if(stale){\n",
   "    // Keep the old sidecar unbound until an idle frame, then reuse the\n",
   "    // same memory allowance. Late completions also check this demand.\n",
   "    dropCellUpload(q);q.texture?.dispose();q.texture=null;\n",
   "    q.build=null;q.complete=false;q.spectator=spectator;\n",
   "    q.workerReady=null;q.workerJob=null;q.workerTried=false;q.workerUploading=false;\n",
   "    return null;\n",
   "   }\n",
   "   try{\n",
   "    if(q.upKey){q.queue.tick();return null}\n",
   "    if(workerUpload&&q.workerReady&&!q.build){\n",
   "     q.build=q.workerReady;q.workerReady=null;q.complete=true;q.workerUploading=true;\n",
   "    }\n",
   "    if(!q.build){\n",
   "     if(spectator&&!rgb){const t3=t.combo;rgb=q.rgb={tex:new WeakRef(t3),colors:new WeakRef(t3.image.data),ver:t3.version}}\n",
   "     q.build=makeCellJob(s,q.mask,spectator,rgb?.colors);\n",
   "     if(!q.build)q.disabled=true;\n",
   "     return null;\n",
   "    }\n",
   "    const job=q.build;\n",
   "    if(!q.complete){\n",
   "     q.complete=job.tick();\n",
   "     // The probe reads once per visited 4^3 tile. Avoid the upload and\n",
   "     // the fetch when even the whole grid averages <1 group per tile.\n",
   "     if(q.complete&&job.count<job.bits.length){q.build=null;q.complete=false;q.sparse=(q.sparse||0)|(1<<spectator)}\n",
   "     return null;\n",
   "    }\n",
   "    q.build=null;q.complete=false;\n",
   "    // Allocate empty R8UI storage; the same sliced queue as the field\n",
   "    // transfers the data. No read or publication before full completion.\n",
   "    // A private queue of the same kind prevents this optional transfer\n",
   "    // from delaying or cancelling the field. Copy only on later idle ticks.\n",
   "    q.queue=createUploadQueue({bytesPerTick:(workerUpload?16:64)<<10,copy:(j,z0,z1)=>{\n",
   "     slabBox.min.set(0,0,z0);slabBox.max.set(j.dims[0],j.dims[1],z1);\n",
   "     slabAt.set(0,0,z0);renderer.copyTextureToTexture(j.src,j.tex,slabBox,slabAt)\n",
   "    }});\n",
   "    const k='cutCells';q.upKey=k;\n",
   "    const tex=q.upTex=new THREE.Data3DTexture(job.bits,...job.grid);\n",
   "    tex.format=THREE.RedIntegerFormat;tex.type=THREE.UnsignedByteType;\n",
   "    tex.minFilter=tex.magFilter=THREE.NearestFilter;tex.generateMipmaps=false;tex.unpackAlignment=1;\n",
   "    tex.source.dataReady=false;tex.needsUpdate=true;renderer.initTexture(tex);\n",
   "    const src=new THREE.Data3DTexture(job.bits,...job.grid);\n",
   "    src.format=tex.format;src.type=tex.type;src.unpackAlignment=1;\n",
   "    q.queue.add({key:k,dims:job.grid,depth:job.grid[2],bytesPerSlice:job.grid[0]*job.grid[1],tex,src});\n",
   "    q.queue.whenDone(k).then(ok=>{\n",
   "     if(q.upKey!==k||q.upTex!==tex)return;\n",
   "     if(!ok||q!==scS.skip||q.demand!==spectator||q.source!==scS.src||q.field!==scS.tex||scS.texKey!==scS.want||\n",
   "        (spectator&&(rgb.tex.deref()!==t.combo||rgb.colors.deref()!==t.combo?.image?.data||\n",
   "         rgb.ver!==t.combo?.version))){dropCellUpload(q);return}\n",
   "     q.queue=null;q.upKey='';q.upTex=null;q.texture=tex;\n",
   "    },()=>{if(q.upKey===k){q.disabled=true;dropCellUpload(q)}});\n",
   "   }catch{q.disabled=true;q.build=null;dropCellUpload(q)}\n",
   "   return null;\n",
   "  };\n",
   "  const disposeSegCutSkip=()=>{dropCellUpload(scS.skip);scS.skip?.texture?.dispose();scS.skip=null};\n"
  ]
 ],
 [
  6991,
  6991,
  [
   "   if(kids&&source?.cells&&r.mask&&bytes.length===d[0]*d[1]*d[2])scS.skip={field:tex,mask:r.mask,source,cells:source.cells};\n"
  ]
 ],
 [
  6999,
  6999,
  [
   "  let queueWarmKey='',queueWarmFrames=0;\n"
  ]
 ],
 [
  7002,
  7003,
  [
   "   const prevStatus=segCut.status;scS.ready=null;let drawLimit=0,targetMask=0,visibleCuts=false,cellsWanted=false,warmKey='';\n"
  ]
 ],
 [
  7020,
  7021,
  [
   "       segCutDispose();scS.gen++;const cellPort=getRb(t).segCutPort(cellAnswer);scS.mgr=createSegCutField({cls:P.cls,dist:P.dist,chan:P.cls.chan,slot,kidsRg:kids,dims:t.dims,port:cellPort});scS.src={cls:P.cls,dist:P.dist,kids,slot,dims:t.dims,rb:t.rb,cellPort,cells:cellSource(t,kids)}}\n"
  ]
 ],
 [
  7089,
  7089,
  [
   "     // Optimize only after the complete baseline is live. No startup compile,\n",
   "     // no fallback that draws a partial plane list, and no synchronous\n",
   "     // extra compilation where parallel shader linking is unavailable.\n",
   "     if(scS.ready===e&&e.limit===0&&e.compiled.has(vk)&&\n",
   "        setKey==='C'&&(vk==='combined'||vk==='combined4')&&count>=2&&count<=4&&ded.length===count&&\n",
   "        !pair?.on&&!diagAn.noRegion&&!ui.swapBusy&&(settings.diag|0)===0&&(!parts.length||partBakeOn())&&parallelCompile(renderer)){\n",
   "      warmKey=vk+'|'+count+'|'+!!hideFreeOf(msets.get(setKey),u,vk,true);\n",
   "      if(warmKey!==queueWarmKey)queueWarmFrames=0;\n",
   "      if(++queueWarmFrames>=24){\n",
   "       const exact=scEnsure(vk,false,count,true);\n",
   "       if(exact.compiled.has(vk))scS.ready=exact;\n",
   "       else if(!sectionBlocked(exact,vk)&&!Array.from(scS.sets.values()).some(q=>q.busy))scEnsure(vk,true,count,true);\n",
   "      }\n",
   "     }\n"
  ]
 ],
 [
  7092,
  7093,
  [
   "     drawLimit=scS.ready.limit;\n",
   "     // segCut.limit continues to describe the stock selection for alternate\n",
   "     // render variants (notably full-quality screenshots).\n",
   "     segCut.limit=scS.ready.exact?0:drawLimit;\n"
  ]
 ],
 [
  7110,
  7111,
  [
   "     if(drawLimit)for(let i=0;i<drawLimit;i++)scFixedPlanes[drawLimit].value[i]=sp[i];\n"
  ]
 ],
 [
  7116,
  7116,
  [
   "     }else if(kids&&skip?.cells&&slot>=0&&setKey==='C'&&(vk==='combined'||vk==='combined4')&&\n",
   "      count>=2&&ded.length===count&&ded.every(i=>sp[i]>=1&&sp[i]<=4||sp[i]>16)&&\n",
   "      (vis&(vis-1))!==0&&(vis&~(skip.mask|(1<<slot)))===0&&\n",
   "      !pair?.on&&!diagAn.noRegion&&!ui.swapBusy&&(u.clsTex.value===t.combo||partBakeOn()&&u.clsTex.value===partBakeTex()?.tex)&&\n",
   "      u.useSkip.value>0&&(settings.skipDiag|0)!==0&&u.childAnyHidden.value===0&&u.regionAnyHidden.value===0&&\n",
   "      (scS.ready===scS.sets.get(segCutProgramKey('C',true,0,false))||scS.ready.exact&&scS.ready.vars[vk].defines?.VRL_NOHIDE!==undefined)){\n",
   "      const spectator=vis&~targetMask,aim=vis&targetMask;\n",
   "      if(!spectator||((spectator&(spectator-1))===0&&(aim&(aim-1))!==0)){\n",
   "       cellsWanted=true;\n",
   "       const tex=cellSkip(skip,t,u,spectator);\n",
   "       if(tex){u.segCutSkip.value=1;u.segCutSkipTex.value=tex}\n",
   "      }\n"
  ]
 ],
 [
  7120,
  7120,
  [
   "   if(!cellsWanted&&scS.skip?.cells)dropCellUpload(scS.skip);\n",
   "   queueWarmKey=warmKey;if(!warmKey)queueWarmFrames=0;\n"
  ]
 ]
];
const viewer=pin(applyLineEdits(original(),edits),'36b12ae0e6b22d2f6c8432ce4b6cf41302953d0f');
execFileSync(process.execPath,['--input-type=module','--check'],{input:viewer});
const worker=pin("// showing or hiding a segment in VR rebuilt the combined classification + distance texture (distance-field.js\n// combineClassificationDistance, 0.2-0.4 s at 256\u00b3) and sent all of it again (64 MB) inside one frame: a freeze of several hundred ms.\n// This rebuild runs off the frame. Only the alpha depends on the shown segments (the classification channels are the stored bytes), so\n// the new alpha (combinedAlphaRange, one byte per voxel) is computed in a worker (the distance bytes go to it once, one slab per frame;\n// without a worker: in chunks on the main thread within a time budget per frame), then written into the texture's bytes and uploaded a\n// few z slices per frame (upload(z0, z1): texSubImage3D in vr-view.js). A newer request cancels the one in flight. At the end the bytes\n// equal the one-shot combineClassificationDistance result for the mask (unit-tested).\n// Correctness while it runs (vr-view.js applyCombo): a texel's alpha is the min over the mask it was last written for, so it is a lower\n// bound of the distance to the shown surfaces (all the jump needs) whenever the shown mask is a subset of that mask.\n// safeMask = the AND of every mask whose alpha may be in the bytes or on the GPU; jumpsSafe(shown) = shown \u2286 safeMask. Hiding a segment\n// keeps the jumps; showing one draws without them (general loop, classification only) until the upload is complete.\n// vr-view.js no longer draws the interim without jumps (it cost ~20x a frame); the shader's shown set\n// is held inside safeMask instead, so a shown segment appears when its upload is complete. Every per-frame step here stays within budgetMs:\n// the distance slabs (1 MB each, several per frame while time is left), the alpha written into the bytes in chunks (an upload once its z slab\n// is complete, at most one per frame); the worker's alpha buffer goes back to it for the next build (no 16 MB allocation per change).\n// a request can carry a HIDDEN STATE (hide = one Uint8Array(256) per index source: bit s of entry i = item i is hidden on slot s). The worker then\n// also merges (min) into the alpha the distance field of the VISIBLE content of every shown slot that has a hidden part (vr-hide-field.js, which has the safety argument): the class bytes of the stored channels and the\n// hide indexes go to it once (setHideSources, one slab per frame, only when something is hidden for the first time). Every byte stays <= the ordinary field of the shown set, so the safe-mask rules below are unchanged and\n// the old shader rule (no jump from a hidden sample) is safe for any bytes in the texture; hideValid(cur, shown) says when the shader may drop that rule: no rebuild running, the bytes finished, built for exactly the hidden state\n// cur (on the shown slots; hiding MORE than was built is not safe), for a mask that contains what is shown. A change of the mask carries no state (a segment just shown must not wait for the extra pass); the state is asked for again once that job is over (requestHide). Without a worker (or when it fails) the alpha is the ordinary one and hideValid stays false: the picture is as before.\n// Pure (no DOM / GL; the worker is injected), unit-tested.\nimport { combinedAlphaRange, morph3, euclideanDistanceBytes } from './distance-field.js?v=20261215-build9022';\nimport { hiddenClassBytes, hideFieldMin, hideBitsMatch, hideBitsSame, hideBitsAny, hideBitsOn } from './vr-hide-field.js?v=20261215-build9022';\nimport { segCutFieldBytes } from './vr-segcut-field.js?v=20261215-build9022-childcarry1'; // PROTOTYPE (selective section): built by this worker too (segCutPort)\n\nexport const UPLOAD_BYTES = 2 << 20, SLAB_BYTES = 1 << 20, CHUNK = 1 << 16, WORKER_CHUNK = 1 << 20, BUDGET_MS = 2, WORKER_FRAMES = 600, HIDE_FRAMES = 36000;\n\n// the worker: keeps a copy of the distance bytes (init + slabs; a known cost: n x C bytes, up to 64 MB at 256\u00b3 with four segments, resident until the\n// session ends, so that a later change needs no copy), answers build {id, mask, chan, chunk, hide} with the alpha (transferred); a newer\n// build or a cancel stops the one running at its next chunk.: hinit + harr slabs give it the class bytes and the hide indexes (resident from then on); a build with `hide` merges the visible-content field\n// (hideFieldMin, one blocking pass of about a second per slot with a hidden part, off the main thread) and says so in its answer (hide: true). Self-contained apart from the functions listed in comboWorkerSource.\nexport function comboWorkerMain(scope) {\n  let dist = null, C = 1, distReceived = 0, latest = 0, spare = null, hcls = null, hsrc = null, hdims = null, hchan = null, sc = null; // sc: PROTOTYPE (selective section) the cut field's inputs {n, dims, arr}\n  scope.onmessage = async e => {\n    const m = e.data;\n    if (m.t === 'init') { dist = new Uint8Array(m.bytes); C = m.C; distReceived = 0; latest = 0; hcls = null; hsrc = null; }\n    else if (m.t === 'slab') {\n      const b = new Uint8Array(m.buf);\n      dist.set(b, m.at);\n      if (m.at === distReceived) distReceived += b.length;\n    }\n    else if (m.t === 'hinit') { hcls = { data: new Uint8Array(m.n * m.C), C: m.C }; hsrc = Array.from({ length: m.sources }, () => ({ ids: new Uint8Array(m.n), bits: new Uint8Array(256) })); hdims = m.dims; hchan = m.chan; }\n    else if (m.t === 'harr') { if (hcls) (m.name === 'cls' ? hcls.data : hsrc[+m.name.slice(1)].ids).set(new Uint8Array(m.buf), m.at); }\n    else if (m.t === 'cancel') latest = 0;\n    else if (m.t === 'scinit') {\n      // Only the immutable child index can cross a cut-slot change. Soft,\n      // distance columns and the derived kept-child EDT belong to the job.\n      const kids = m.carryG && m.gTag && sc?.gTag === m.gTag && sc.n === m.n && sc.kidsAt === m.n &&\n        sc.dims.length === m.dims.length && sc.dims.every((d, i) => d === m.dims[i]) && sc.arr.kids;\n      sc = { n: m.n, dims: m.dims, arr: kids ? { kids } : {}, keep: {}, gTag: m.gTag || 0, kidsAt: kids ? m.n : 0 };\n    }\n    else if (m.t === 'scslab' && sc) {\n      const b = new Uint8Array(m.buf);\n      (sc.arr[m.name] || (sc.arr[m.name] = new Uint8Array(sc.n))).set(b, m.at);\n      if (m.name === 'kids' && m.at === sc.kidsAt) sc.kidsAt += b.length;\n    }\n    else if (m.t === 'scbuild') {\n      if(sc)sc.cellId=0; // supersedes a yielding proof for the earlier field\n      try {\n        const t0 = Date.now();\n        let out;\n        if (m.kids && (!sc?.arr.kids || sc.kidsAt !== sc.n)) {\n          scope.postMessage({ t: 'scerror', id: m.id, cutGIncomplete: true, message: 'incomplete child index' });\n          return;\n        }\n        if (m.resident) {\n          // No retained child: the field is just the min of the other\n          // slots' original distance bytes, identical to a body alpha build.\n          if (m.kids || !dist || distReceived !== dist.length || dist.length !== sc.n * C ||\n              !Array.isArray(m.chans) || m.chans.length > 3 || !m.chans.every(c => Number.isInteger(c) && c >= 0 && c < C)) {\n            throw Error('incomplete shared distance columns');\n          }\n          out = new Uint8Array(sc.n);\n          combinedAlphaRange({ data: dist, C }, m.chans, (1 << m.chans.length) - 1, out, 0, sc.n);\n        } else out = segCutFieldBytes(sc.arr.soft, m.kids ? sc.arr.kids : null, m.chans.map(c => sc.arr['d' + c]), sc.dims, sc.keep);\n        scope.postMessage({ t: 'scfield', id: m.id, buf: out.buffer, ms: Date.now() - t0, gReady: m.kids ? sc.gTag : 0 }, [out.buffer]);\n      }\n      catch (err) { scope.postMessage({ t: 'scerror', id: m.id, message: String(err?.message || err) }); }\n    }\n    else if (m.t === 'sccells') {\n      // D and nearest G are already resident from the accepted field.\n      // This optional job receives no voxel data and is cancellable on a new field.\n      const cur=sc, ch=m.chans;\n      const [w,h,d]=cur?.dims||[], n=w*h*d, G=cur?.arr.kids, distCols=Array.isArray(ch)?ch.map(c=>cur?.arr['d'+c]):[];\n      if(!m.id||!cur||cur.kidsAt!==n||G?.length!==n||\n        ![w,h,d].every(v=>Number.isInteger(v)&&v>=3&&v<=256)||\n        distCols.length<1||distCols.length>3||distCols.some(v=>v?.length!==n)){\n        scope.postMessage({t:'sccells',id:m.id});return;\n      }\n      cur.cellId=m.id;\n      const grid=[(w+3)>>2,(h+3)>>2,(d+3)>>2],[nx,ny,nz]=grid;\n      const bits=new Uint8Array(nx*ny*nz),wh=w*h,[a,b=a,c=b]=distCols;\n      const ok=i=>G[i]===0&&(a[i]<=2||b[i]<=2||c[i]<=2);\n      let y=0,z=0,count=0;\n      while(z+2<d){\n        // <=16 rows before yielding, independent of clock granularity. At\n        // width 256: at most 16*127 groups and 28 support tests per group.\n        const until=performance.now()+0.75;let rows=0;\n        while(z+2<d&&rows++<16){\n          const base=z*wh+y*w,q=((z>>2)*ny+(y>>2))*nx,k=(y&2)+((z&2)<<1);\n          cells:for(let x=0;x+2<w;x+=2){\n            const p=base+x;\n            if(!ok(p+wh+w+1))continue;\n            for(let j=0;j<3;j++)for(let i=0;i<3;i++){\n              const o=p+j*wh+i*w;\n              if(!ok(o)||!ok(o+1)||!ok(o+2))continue cells;\n            }\n            bits[q+(x>>2)]|=1<<(k+((x>>1)&1));count++;\n          }\n          y+=2;if(y+2>=h){y=0;z+=2}\n          if(performance.now()>=until)break;\n        }\n        if(z+2<d){\n          await new Promise(r=>setTimeout(r,0));\n          if(sc!==cur||cur.cellId!==m.id)return;\n        }\n      }\n      scope.postMessage({t:'sccells',id:m.id,grid,count,buf:count>=bits.length?bits.buffer:null},count>=bits.length?[bits.buffer]:[]);\n    }\n    else if (m.t === 'spare') spare = new Uint8Array(m.buf); // the alpha of the last build, back from the main side once uploaded\n    else if (m.t === 'build') {\n      // an exception in this async handler would not reach Worker.onerror: it is reported (the main side then goes on by itself)\n      try {\n        const id = latest = m.id, n = dist.length / C, alpha = spare && spare.length === n ? spare : new Uint8Array(n), src = { data: dist, C }; // every voxel is written below\n        spare = null;\n        for (let i = 0; i < n; i += m.chunk) {\n          if (i > 0) { await new Promise(r => setTimeout(r, 0)); if (latest !== id) { spare = alpha; scope.postMessage({ t: 'dropped', id }); return; } }\n          combinedAlphaRange(src, m.chan, m.mask, alpha, i, Math.min(n, i + m.chunk));\n        }\n        let hid = false;\n        if (m.hide && hcls && hcls.data.length > 0 && hsrc.length === m.hide.length) { m.hide.forEach((b, k) => hsrc[k].bits.set(b)); await new Promise(r => setTimeout(r, 0)); if (latest !== id) { spare = alpha; scope.postMessage({ t: 'dropped', id }); return; } hideFieldMin(alpha, { cls: hcls, chan: hchan, dims: hdims, mask: m.mask, sources: hsrc }); hid = true; }\n        if (latest === id) scope.postMessage({ t: 'alpha', id, buf: alpha.buffer, hide: hid }, [alpha.buffer]);\n      } catch (err) { scope.postMessage({ t: 'error', id: m.id, message: String(err?.message || err) }); }\n    }\n  };\n}\nexport const comboWorkerSource = () => [combinedAlphaRange, morph3, euclideanDistanceBytes, hiddenClassBytes, hideFieldMin, segCutFieldBytes, comboWorkerMain].map(f => f.toString()).join('\\n') + '\\n(' + comboWorkerMain.name + ')(self);';\nconst blobWorker = () => {\n  if (typeof Worker === 'undefined' || typeof Blob === 'undefined') return null;\n  const url = URL.createObjectURL(new Blob([comboWorkerSource()], { type: 'text/javascript' })), w = new Worker(url);\n  setTimeout(() => URL.revokeObjectURL(url), 1000);\n  return w;\n};\n\n// dist: {data, C} (the classification's distance bytes), chan: cls.chan, dims [w, h, d], data: the combined texture's bytes (w*h*d*4, written in\n// place), mask: the mask data holds (-1: unknown / mixed), upload(z0, z1): send slices [z0, z1) of data to the GPU. tick() once per frame;\n// it returns true when a rebuild has just completed. A worker that reports an error, fails, or has not answered a build after workerFrames\n// frames is dropped and the job goes on on the main thread (the jumps never stay off for the session).\n// hide = {cls: {data, C} (the classification bytes), rgs: [the results' index, the children's] (RG bytes, G = the hide index; an entry may be null; n731 perf \u2462: a source may also be one byte a voxel, the body's cut while parts are out)} makes request(m, bits) accept a hidden state (see the top);\n// setHideSources(cls, rgs) replaces them (the child index was rebuilt: what the worker holds and what was built from it are dropped).\nexport function createComboRebuild({ dist, chan, dims, data, mask, upload, hide = null, makeWorker = blobWorker, now = () => performance.now(), budgetMs = BUDGET_MS, uploadBytes = UPLOAD_BYTES, slabBytes = SLAB_BYTES, workerFrames = WORKER_FRAMES, hideFrames = HIDE_FRAMES }) {\n  const plane = dims[0] * dims[1], depth = dims[2], n = plane * depth, C = dist.C, originalDist = dist.data, chanA = Array.from(chan);\n  let content = mask, safe = mask < 0 ? 0 : mask, job = null, seq = 0, wk = null, broken = false, sent = 0, spare = null, hideOut = 0; // hideOut: the id of a build with a hidden state posted to this worker and not answered yet: it computes it in ONE blocking pass (seconds on a headset), so for that job (and one queued behind it) no answer within workerFrames frames is not yet a failure\n  let hcls = hide ? hide.cls : null, hrgs = hide ? hide.rgs : null, hidx = [], hfeed = [], hsent = 0, hat = 0, hinit = false; // the hide inputs: what the worker has to be sent, how far it is\n  let cutG = null, cutGReady = false, cutGSeq = 0; // at most one already resident column in this worker\n  let contentHide = null, wantMask = mask, wgen = 0, scListen = null; // wgen / scListen: PROTOTYPE (selective section) the worker's generation and the cut field's answers (segCutPort)\n  // contentHide: the hidden state the finished bytes were built with (null: none, the ordinary field only); wantMask: the mask of the last request\n  const setupHide = () => { hidx = []; if (hrgs) hrgs.forEach((r, k) => { if (r && (r.length === n * 2 || r.length === n)) hidx.push(k); }); hfeed = hcls ? [['cls', hcls.data, 1, 0, n * hcls.C], ...hidx.map((k, j) => (hrgs[k].length === n ? ['s' + j, hrgs[k], 1, 0, n] : ['s' + j, hrgs[k], 2, 1, n]))] : []; hsent = 0; hat = 0; hinit = false; }; // an index source: RG bytes (G = the index) or, n731 perf \u2462, one byte a voxel (the body's cut: vr-part-view.js partBodyHidOf)\n  setupHide();\n  const bitsFor = b => b ? hidx.map(k => b[k]) : null; // the worker's tables, one per index it holds\n  const sameBits = (a, b) => hideBitsSame(a, b);\n  const copyBits = b => b ? b.map(x => Uint8Array.from(x)) : null;\n  const newJob = (mask, target, bits) => ({ id: ++seq, mask, target, hideOnly: mask >= 0 && mask === content, hide: bits ? copyBits(bits) : null, hideDone: false, alpha: null, buf: null, i: 0, z: 0, w: 0, posted: false });\n  // the alpha buffer of a job that is over: the worker's goes back to it (transferred), the main thread's is kept\n  const recycle = j => { if (j.buf) spare = j.buf; else if (j.alpha && wk && !broken) { try { wk.postMessage({ t: 'spare', buf: j.alpha.buffer }, [j.alpha.buffer]); } catch { /* dropped */ } } };\n  const fail = () => { broken = true; cutG = null; cutGReady = false; try { wk?.terminate(); } catch { /* gone */ } wk = null; if (job && !job.alpha) { job.posted = false; job.i = 0; job.hide = null; } }; // the job goes on on the main thread (without the hidden state: the ordinary field)\n  const ensure = () => {\n    if (wk || broken) return wk;\n    try {\n      wk = makeWorker();\n      if (!wk) { broken = true; return null; }\n      wgen++;\n      wk.onmessage = e => { const m = e.data; if (m && (m.t === 'scfield' || m.t === 'scerror' || m.t === 'sccells')) { scListen?.(m); return; } if (m && m.id === hideOut && (m.t === 'alpha' || m.t === 'error' || m.t === 'dropped')) hideOut = 0; if (m?.t === 'alpha' && job && job.id === m.id && !job.alpha) { job.alpha = new Uint8Array(m.buf); job.hideDone = !!m.hide; } else if (m?.t === 'error' && job && job.id === m.id) fail(); }; // an error of a cancelled build does not drop the worker\n      wk.onerror = e => { e?.preventDefault?.(); fail(); };\n      wk.postMessage({ t: 'init', bytes: dist.data.length, C }); sent = 0; hsent = 0; hat = 0; hinit = false;\n    } catch { broken = true; wk = null; }\n    return wk;\n  };\n  // one slab of the distance bytes per frame (a copy, transferred): no single large structured clone on the main thread\n  const sendSlab = () => {\n    if (sent >= dist.data.length) return true;\n    const end = Math.min(dist.data.length, sent + slabBytes), buf = dist.data.slice(sent, end).buffer;\n    wk.postMessage({ t: 'slab', at: sent, buf }, [buf]); sent = end;\n    return false;\n  };\n  // the same for the hide inputs (class bytes, then each index's G bytes): after the distance bytes, one slab per call, only for a job that carries a hidden state\n  const sendHideSlab = () => {\n    if (!hfeed.length) return true;\n    if (!hinit) { wk.postMessage({ t: 'hinit', n, C: hcls.C, dims: Array.from(dims), chan: chanA, sources: hidx.length }); hinit = true; hsent = 0; hat = 0; }\n    if (hsent >= hfeed.length) return true;\n    const [name, arr, stride, off, total] = hfeed[hsent], end = Math.min(total, hat + slabBytes);\n    let buf;\n    if (stride === 1) buf = arr.slice(hat, end).buffer;\n    else { const b = new Uint8Array(end - hat); for (let i = hat, o = 0; i < end; i++, o++) b[o] = arr[i * stride + off]; buf = b.buffer; }\n    wk.postMessage({ t: 'harr', name, at: hat, buf }, [buf]); hat = end;\n    if (hat >= total) { hsent++; hat = 0; }\n    return hsent >= hfeed.length;\n  };\n  return {\n    get busy() { return !!job; },\n    get contentMask() { return content; },\n    get safeMask() { return safe; },\n    get contentHide() { return contentHide; },\n    // a rebuild that only changes the hidden state (the mask is the one the bytes already have: job.hideOnly): the classification bytes never change, and a creep-skip bit needs only them (a skipped sample is one\n    // where every shown channel is below 0.5 at all eight corners: no hit possible whatever the alpha says; the alpha <= 2 part only means the loop would not have jumped either, and a longer jump that is not taken is\n    // slower, never wrong), so the skip bits stay valid through it (vr-view.js skipTick). skipContent = the mask the skip bits describe meanwhile.\n    get hideOnly() { return !!job && job.hideOnly; },\n    get skipContent() { return job && job.hideOnly ? job.mask : content; },\n    jumpsSafe: m => (m & ~safe) === 0,\n    // may the shader drop the no-jump rule of a hidden sample: no rebuild running (the bytes are final), built for exactly the hidden state `cur` on every shown slot, for a mask that contains `shown` (the slots the shader draws)\n    hideValid: (cur, shown) => !job && contentHide !== null && content >= 0 && (shown & ~content) === 0 && hideBitsMatch(contentHide, cur, shown),\n    // the hide inputs changed (the child index was rebuilt): the worker's copies and the bytes built from them are dropped\n    setHideSources(cls, rgs) { cutG = null; cutGReady = false; hcls = cls; hrgs = rgs; setupHide(); contentHide = null; if (job && job.hide) { job.hide = null; job.id = ++seq; if (job.posted && wk) { wk.postMessage({ t: 'cancel' }); job.posted = false; job.alpha = null; job.i = 0; } } /* a new number: the answer of the build already posted is not this job's */ if (wk && !broken) { try { wk.postMessage({ t: 'hinit', n: 0, C: 1, dims: [0, 0, 0], chan: chanA, sources: 0 }); } catch { /* dropped */ } } hinit = false; },\n    request(m, bits = null) {\n      // a hidden state matters only on a shown slot, needs the worker and the index of every item that is hidden (a hidden item whose index is not held would leave its voxels as tissue in the bytes: no state then)\n      const staticBits = bits && hfeed.length && !broken && hideBitsAny(bits) && hideBitsOn(bits, m) && bits.every((b, k) => hidx.includes(k) || !hideBitsAny([b])) ? bits : null;\n      wantMask = m;\n      if (job && job.target === m && sameBits(job.reqBits, staticBits)) return; // the job in flight is already for this mask and state (a swap's first step carries no state: finalHide is the state of its second)\n      if (job) { if (job.posted && wk) wk.postMessage({ t: 'cancel' }); recycle(job); job = null; } // slices already written / uploaded stay (safe has their mask)\n      // the state is built only when the mask does not change: a segment just shown must not wait for the extra pass (hideTick asks for the state once the mask job is over)\n      const wantBits = staticBits && m === content ? staticBits : null;\n      if (m === content && sameBits(contentHide, wantBits)) return; // nothing written yet for the cancelled one: the bytes still hold m\n      // a set disjoint from safe (a swap, bone only -> soft only) has nothing drawable with the jumps meanwhile: first the union (its alpha\n      // is a lower bound for both, safe keeps the old set through that upload), then m itself\n      const mid = m !== 0 && safe !== 0 && (m & safe) === 0 ? (m | safe) : m;\n      job = newJob(mid, m, mid === m ? wantBits : null); job.finalHide = wantBits; job.reqBits = staticBits ? copyBits(staticBits) : null;\n    },\n    // the hidden state changed with the mask the same: rebuild the bytes for it (only when it is worth it: something is hidden on a shown slot, or the bytes hold an old one)\n    requestHide(bits) { if (!hfeed.length) return; this.request(wantMask, bits); },\n    tick() {\n      if (!job) return false;\n      if (!job.alpha) {\n        const w = ensure();\n        if (w) {\n          if (!job.posted) {\n            const t0 = now(); let done = false, last = 0;\n            do { const a = now(); done = sendSlab() && (!job.hide || sendHideSlab()); last = now() - a; } while (!done && now() - t0 + last < budgetMs);\n            if (done) { w.postMessage({ t: 'build', id: job.id, mask: job.mask, chan: chanA, chunk: WORKER_CHUNK, hide: job.hide ? bitsFor(job.hide) : null }); job.posted = true; job.waited = 0; if (job.hide) hideOut = job.id; }\n          }\n          else if (++job.waited > (job.hide || hideOut ? hideFrames : workerFrames)) fail(); // the long limit only for a job that carries a hidden state, or one queued behind such a build that has not answered\n          return false;\n        }\n        if (!job.buf) { job.buf = spare && spare.length === n ? spare : new Uint8Array(n); spare = null; }\n        const t0 = now();\n        do { const e = Math.min(n, job.i + CHUNK); combinedAlphaRange(dist, chanA, job.mask, job.buf, job.i, e); job.i = e; } while (job.i < n && now() - t0 < budgetMs);\n        if (job.i >= n) job.alpha = job.buf;\n        return false; // the upload starts on the next frame\n      }\n      // the alpha of slab [z0, z1) written in chunks while time is left (job.w = next voxel), uploaded once complete: at most one upload per frame\n      const k = Math.max(1, Math.floor(uploadBytes / (plane * 4))), z0 = job.z, z1 = Math.min(depth, z0 + k), a = job.alpha, e = z1 * plane, t0 = now(), wrote = job.w < e;\n      safe &= job.mask; content = -1; contentHide = null;\n      do { const ce = Math.min(e, job.w + CHUNK); for (let i = job.w; i < ce; i++) data[i * 4 + 3] = a[i]; job.w = ce; } while (job.w < e && now() - t0 < budgetMs);\n      if (job.w < e || (wrote && now() - t0 >= budgetMs)) return false; // the budget is spent: the upload goes on the next frame\n      upload(z0, z1); job.z = z1;\n      if (z1 < depth) return false;\n      content = safe = job.mask; contentHide = job.hideDone && job.hide ? job.hide : null; recycle(job); const next = job.target, nextHide = job.finalHide; job = null;\n      if (next !== content) job = newJob(next, next, nextHide); // the second step of a swap (it carries the hidden state)\n      return true;\n    },\n    // PROTOTYPE (selective section): the same worker builds the cut side's field (vr-segcut-field.js createSegCutField's port); listen gets its answers\n    segCutPort(listen) {\n      scListen = listen;\n      return {\n        ready: () => !!ensure(),\n        get gen() { return wgen; },\n        // Slab and field messages use the same FIFO. Reusing a different\n        // volume or a partly sent body array would produce wrong jumps.\n        cutReady: (source, voxels) => !!wk && !broken && source === dist &&\n          source.data === originalDist && source.C === C && voxels === n &&\n          originalDist.length === n * C && sent === originalDist.length,\n        // source stays on the main side. A matching accepted worker reply is\n        // the receipt for a complete column, including across module versions.\n        initCutG(source, grid, stride, off, allowCarry) {\n          const w = ensure(); if (!w) return null;\n          const nn = grid[0] * grid[1] * grid[2];\n          const carry = allowCarry && cutGReady && cutG?.source === source && cutG.stride === stride &&\n            cutG.off === off && cutG.gen === wgen && cutG.grid.length === grid.length && cutG.grid.every((d, i) => d === grid[i]);\n          if (!carry) {\n            cutG = { source, stride, off, gen: wgen, grid: Array.from(grid), tag: ++cutGSeq };\n            cutGReady = false;\n          }\n          try { w.postMessage({ t: 'scinit', n: nn, dims: cutG.grid, gTag: cutG.tag, carryG: !!carry }); }\n          catch { cutG = null; cutGReady = false; return null; }\n          return !!carry;\n        },\n        acceptCutG(tag) { if (tag && cutG?.gen === wgen && cutG.tag === tag) cutGReady = true; },\n        post: (msg, tr) => {\n          const w = ensure(); if (!w) return false;\n          if (msg.t === 'scinit') { cutG = null; cutGReady = false; } // no child index, or an old caller\n          w.postMessage(msg, tr || []); return true;\n        },\n      };\n    },\n    dispose() { job = null; spare = null; cutG = null; cutGReady = false; broken = true; try { wk?.terminate(); } catch { /* gone */ } wk = null; },\n  };\n}\n","56392b7eafa80851513618cee0e24a2d850053a0");
execFileSync(process.execPath,['--input-type=module','--check'],{input:worker});
if(mode==='--emit'){
 const nav=apply(read(join(site,'index.html'),'5b8a38c6f41644ed2af326a6e200f642d7cb160d'),[
  ['href="./1227.html"','href="./1228.html"'],['>1227：断面の軽量化版を開く</a>','>1228：断面の軽量化版を開く</a>']]);
 const html=apply(read(join(site,'1227.html'),'177263fc507625e52fd7cd5c43366d26fe57ed09'),[
  ['compare-1227','compare-1228',3],['1227：断面の軽量化候補。','1228：断面の軽量化候補。'],['./1225.html','./1227.html'],['1225に戻る','1227に戻る']]);
 const app=replace(read(join(site,'app-compare-1227.js'),'9b643c7ba4b7b1a5015efff7f57625bd1cd7e343'),'./vr-view-compare-1227.js?v=compare-1227','./vr-view-compare-1228.js?v=compare-1228');
 execFileSync(process.execPath,['--input-type=module','--check'],{input:app});
 const out=[['1228.html',html],['app-compare-1228.js',app],['vr-view-compare-1228.js',viewer]];
 out.push(["vr-combo-rebuild-c3.js",worker]);
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
 console.log(JSON.stringify(Object.fromEntries([...out,['index.html',nav]].map(([p,b])=>[p,hash(b)]))));
}
