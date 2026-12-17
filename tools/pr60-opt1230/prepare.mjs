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
const base='6698496ca99292ec4fcc33bc919697ae675c0c96';
function original(){
 if(mode==='--emit')return read(join(site,'vr-view-compare-1229.js'),base);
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
 return pin(applyLineEdits(from1228,JSON.parse(recipe29[0])),base);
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
   "import { PART_GLSL, PART_OWN, partBoxHas, partScrollKeeps, partSectionHolderOf, partSectionStartOf, partSectionPark, PART_OUT_M, PART_ANIM_MS, partUniforms, partSame, regionSlotMask, patchRegionLutMany, patchChildLutMany, anyHiddenIn, partBoundsOf, partBoundsAllOf, partSpreadDist, PART_ALL_X, PART_ALL_W, partProxyBox, partRayRange, partKeepVoxelOf, hideIndexPlane, partOwnRegionLut, partOwnChildLut, partHideOnlyRegionLut, partHideOnlyChildLut, PART_TEXT, PART_BTN_X, PART_RESTORE_W, runPartField, partFieldPlain, partFieldBoxOf, PART_FIELD, partFieldCodesAsync, createPartSetRunner, partPoolWorkersOf, partOccOf, partBodyHidOf, partFieldNeedsOwn, partFieldMap, markCutRegionLut, markCutChildLut, partBakeBoxOf, partBakeSlots, partBakeCrop, partBakeRewrite, partBakeRewriteMoved, partBakeStep, bakeRegionLut, bakeChildLut, bakeRegionAnyHidden, bakeChildAnyHidden } from './vr-part-view.js?v=20261215-build9022'; // an earlier change: regions / child segments taken out of the body (the rules; the GPU side is the `part` block of startVrView)\n"
  ]
 ],
 [
  804,
  805,
  [
   " if(kk||ko){if(ids.x<0)ids=childIdsAt(tc);int j=ids.y;if(kk&&j>=1)cut=false;if(!cut&&ko&&j>=1)cut=segKidCut(j,pos);}\n"
  ]
 ],
 [
  942,
  942,
  [
   " // A guaranteed open interval where every visible parent is cut.\n",
   " // A parent kept from the start contributes its far end; any uncut\n",
   " // visible parent empties the interval. Children are still checked.\n",
   " vec2 parentVoid=vec2(-1e30,1e30);\n",
   " for(int s=0;s<4;s++)if(segShownW(s)>0.5){\n",
   "  if(sgS[s]>t)parentVoid.y=min(parentVoid.y,sgS[s]);\n",
   "  else parentVoid.x=max(parentVoid.x,sgE[s]);\n",
   " }\n"
  ]
 ],
 [
  1314,
  1314,
  [
   "#if defined(VRL_CHILDREN) && !defined(VRL_PART)\n",
   "   ivec2 childIds=ivec2(-1);\n",
   "#endif\n"
  ]
 ],
 [
  1315,
  1315,
  [
   "#ifdef VRL_C3_CELLS\n",
   "   // Distance and all pending events above are unchanged. In this\n",
   "   // interval only a nonzero nearest G can keep any sample. Delay\n",
   "   // trilinear classification until a hit needs this step's prevF.\n",
   "   if(scF&&t>parentVoid.x&&t<parentVoid.y){\n",
   "    childIds=childIdsAt(tcO+tcD*t);\n",
   "    if(childIds.y==0){prevValid=true;prevSkip=true;lastIndex=-1;prevHid=false;previousT=t;t+=step;continue;}\n",
   "   }\n",
   "#endif\n"
  ]
 ],
 [
  1323,
  1326,
  []
 ],
 [
  1646,
  1646,
  [
   "#if defined(VRL_CHILDREN) && !defined(VRL_PART)\n",
   "   ivec2 childIds=ivec2(-1);\n",
   "#endif\n"
  ]
 ],
 [
  1647,
  1647,
  [
   "#ifdef VRL_C3_CELLS\n",
   "   // Distance and all pending events above are unchanged. In this\n",
   "   // interval only a nonzero nearest G can keep any sample. Delay\n",
   "   // trilinear classification until a hit needs this step's prevF.\n",
   "   if(scF&&t>parentVoid.x&&t<parentVoid.y\n",
   "      &&(capT<0.0||capT>t+step)&&(sgNT<0.0||sgNT>t+step)){\n",
   "    childIds=childIdsAt(tcO+tcD*t);\n",
   "    if(childIds.y==0){prevValid=true;prevSkip=true;lastIndex=-1;prevHid=false;previousT=t;t+=step;continue;}\n",
   "   }\n",
   "#endif\n"
  ]
 ],
 [
  1655,
  1658,
  []
 ],
 [
  7858,
  7858,
  [
   "   const partHolderInv=new THREE.Matrix4(),partHolderQInv=new THREE.Quaternion(),partHolderT=new THREE.Vector3(),partHolderS=new THREE.Vector3();\n"
  ]
 ],
 [
  7864,
  7865,
  [
   "   // The body and a lone extracted part use the same immutable field. An\n",
   "   // early part can also become the final part without changing its bytes.\n",
   "   // Share the actual upload only for the same byte array and texture layout;\n",
   "   // each draw keeps its own coordinate map, lighting and channel selectors.\n",
   "   const fieldByData=new WeakMap(),fieldByTex=new WeakMap();\n",
   "   const fieldTexture=(f,C=1)=>{\n",
   "    const data=f.data,[w,h,d]=f.size,hit=fieldByData.get(data);\n",
   "    if(hit&&hit.C===C&&hit.w===w&&hit.h===h&&hit.d===d){hit.refs++;return hit}\n",
   "    const key='partField'+(++fieldSeq),tex=slicedTexture(key,data,f.size,C,C===4?THREE.RGBAFormat:C===2?THREE.RGFormat:THREE.RedFormat,THREE.UnsignedByteType,THREE.LinearFilter,[]);\n",
   "    tex.wrapS=tex.wrapT=tex.wrapR=THREE.ClampToEdgeWrapping;\n",
   "    const entry={tex,key,done:uploadQueue.whenDone(key),data,C,w,h,d,refs:1};\n",
   "    fieldByData.set(data,entry);fieldByTex.set(tex,entry);return entry;\n",
   "   };\n"
  ]
 ],
 [
  7866,
  7867,
  [
   "   // A bake that is still drawn takes over its previous owner's reference.\n",
   "   // Do not drop a queued upload or free its texture until the last release.\n",
   "   const fieldDrop=(tex,key)=>{\n",
   "    if(!tex)return;\n",
   "    const entry=fieldByTex.get(tex);\n",
   "    if(entry){\n",
   "     if(--entry.refs>0)return;\n",
   "     if(fieldByData.get(entry.data)===entry)fieldByData.delete(entry.data);\n",
   "     fieldByTex.delete(tex);\n",
   "    }\n",
   "    if(key)uploadQueue.drop(k=>k===key);tex.dispose();\n",
   "   };\n"
  ]
 ],
 [
  8167,
  8168,
  [
   "      let tt=performance.now();const keepB=b.tex&&b.sig===set.body.sig,ups=[];\n",
   "      const acquire=pf=>{const t=fieldTexture(pf,pf.C);ups.push(t);return t};\n",
   "      let pts;\n",
   "      try{\n",
   "       if(!keepB)acquire(set.body);\n",
   "       pts=list.map((q,i)=>{const pf=set.parts[i];return q.ftex&&q.fsig===pf.sig&&q.fC===pf.C?null:acquire(pf)});\n",
   "      }catch(err){for(const t of ups)fieldDrop(t.tex,t.key);throw err}\n",
   "      mt.tex=performance.now()-tt;\n"
  ]
 ],
 [
  8246,
  8255,
  [
   "    const {breathe,close}=partTaskYield();\n"
  ]
 ],
 [
  8273,
  8274,
  [
   "    }finally{close()}\n",
   "   };\n",
   "   const partTaskYield=()=>{\n",
   "    // Use a task (not a microtask) so the XR loop can draw while scanning.\n",
   "    // A channel avoids a nested timer's 4 ms minimum on supported browsers.\n",
   "    let ch=null,resume=null,yields=0;\n",
   "    const breathe=()=>new Promise(resolve=>{\n",
   "     // Periodically use a timer to avoid monopolizing a channel's task queue.\n",
   "     if((++yields&3)===0||typeof MessageChannel!=='function'){setTimeout(resolve,0);return}\n",
   "     if(!ch){ch=new MessageChannel();ch.port1.onmessage=()=>{const cb=resume;resume=null;cb?.()}}\n",
   "     resume=resolve;ch.port2.postMessage(0);\n",
   "    });\n",
   "    return {breathe,close:()=>{ch?.port1.close();ch?.port2.close()}};\n",
   "   };\n",
   "   // Same codes as partFieldCodesAsync + partAirOf. Build the nearest-cell\n",
   "   // byte offsets once per axis, not once per unlabelled voxel. Bound a\n",
   "   // main-thread slice by elapsed work instead of always walking 8 planes.\n",
   "   const partCodesOf=async(ids,dims,id,box,vp,mask,live)=>{\n",
   "    const cls=vp?.cls,cd=vp?.dims,channels=[];\n",
   "    if(cls?.data&&cd&&cls.chan)for(let s=0;s<4;s++)if(((mask>>s)&1)&&cls.chan[s]>=0)channels.push(cls.chan[s]);\n",
   "    if(!channels.length)return partFieldCodesAsync(ids,dims,id,box,null);\n",
   "    const [w,h]=dims,[bw,bh,bd]=box.size,[lx,ly,lz]=box.lo,C=cls.C,bytes=cls.data;\n",
   "    const axis=(a,stride)=>{\n",
   "     const len=box.size[a],base=box.lo[a],n=cd[a],scale=n/dims[a],map=new Float64Array(len);\n",
   "     for(let i=0;i<len;i++)map[i]=Math.min(n-1,Math.floor((base+i+0.5)*scale))*stride;\n",
   "     return map;\n",
   "    };\n",
   "    const xs=axis(0,C),ys=axis(1,cd[0]*C),zs=axis(2,cd[0]*cd[1]*C);\n",
   "    const out=new Uint8Array(bw*bh*bd),c0=channels[0],{breathe,close}=partTaskYield();\n",
   "    try{\n",
   "     let next=performance.now()+2,o=0;\n",
   "     for(let z=0;z<bd;z++)for(let y=0;y<bh;y++){\n",
   "      const k=lx+w*(ly+y+h*(lz+z)),row=zs[z]+ys[y];\n",
   "      if(channels.length===1){\n",
   "       for(let x=0;x<bw;x++,o++){const v=ids[k+x];out[o]=v===id?1:v===0&&!(bytes[row+xs[x]+c0]>=128)?2:0}\n",
   "      }else{\n",
   "       for(let x=0;x<bw;x++,o++){\n",
   "        const v=ids[k+x];if(v===id){out[o]=1;continue}if(v!==0)continue;\n",
   "        const p=row+xs[x];let i=0;while(i<channels.length&&!(bytes[p+channels[i]]>=128))i++;\n",
   "        if(i===channels.length)out[o]=2;\n",
   "       }\n",
   "      }\n",
   "      if(((y&7)===7||y===bh-1)&&o<out.length&&performance.now()>=next){\n",
   "       await breathe();if(!live())return null;next=performance.now()+2;\n",
   "      }\n",
   "     }\n",
   "     return live()?out:null;\n",
   "    }finally{close()}\n"
  ]
 ],
 [
  8306,
  8307,
  [
   "     const fcodes=await partCodesOf(ids,dims,tg.id,fbox,vp,mask,sameTargetSource);if(!fcodes)return false;\n"
  ]
 ],
 [
  8368,
  8368,
  [
   "    // Pure Three transform readback: while the holder is a direct child of\n",
   "    // the scene, updating part/plane descendants cannot change its matrix.\n",
   "    // Keep the existing path when a tracked controller owns the holder.\n",
   "    const sharedHolder=parts.length>1&&holder.parent===scene&&ordinaryVolumeAncestry(holder);\n",
   "    if(sharedHolder){\n",
   "     partHolderInv.copy(holder.matrixWorld).invert();\n",
   "     holder.matrixWorld.decompose(partHolderT,partHolderQInv,partHolderS);\n",
   "     partHolderQInv.invert();\n",
   "    }\n"
  ]
 ],
 [
  8373,
  8374,
  [
   "     partV.copy(q.apos);\n",
   "     if(sharedHolder){partV.applyMatrix4(partHolderInv);partQ.copy(partHolderQInv).multiply(q.aquat)}\n",
   "     else{holder.worldToLocal(partV);holder.getWorldQuaternion(partQ).invert().multiply(q.aquat)}\n"
  ]
 ],
 [
  8509,
  8510,
  [
   "      const fcodes=await partCodesOf(ids,dims,tg.id,fbox,vp,mask,still);if(!fcodes)return false; // the codes only: the set smooths the fields of all of them (the own field of one that is alone too)\n"
  ]
 ],
 [
  8555,
  8556,
  [
   "    if(r.body){for(const m of Object.values(r.body.vars))m.dispose();for(const m of Object.values(r.body.rays))m.dispose();fieldDrop(r.body.tex,r.body.texKey)}r.fieldDummy.dispose();r.occDummy.dispose();r.occBodyDummy.dispose();r.body?.otex?.dispose();\n"
  ]
 ]
];
const viewer=pin(applyLineEdits(original(),edits),'b46f91fd74988c970f257f9ac3af4a1d55dc882b');
execFileSync(process.execPath,['--input-type=module','--check'],{input:viewer});
if(mode==='--emit'){
 const nav=apply(read(join(site,'index.html'),'7bd77bfd301ab0a909ec9ce04d7ac787938d267f'),[
  ['href="./1229.html"','href="./1230.html"'],['>1229：断面・切り出しの軽量化版を開く</a>','>1230：断面・切り出しの追加軽量化版を開く</a>']]);
 const html=apply(read(join(site,'1229.html'),'3a614f32528a554feaa538780c3abf9d35b82909'),[
  ['compare-1229','compare-1230',3],['1229：断面と切り出しの軽量化候補。','1230：断面と切り出しの追加軽量化候補。'],['./1228.html','./1229.html'],['1228に戻る','1229に戻る']]);
 const app=replace(read(join(site,'app-compare-1229.js'),'7222cab6fe8a9f2adf15122894724fc645e07f42'),'./vr-view-compare-1229.js?v=compare-1229','./vr-view-compare-1230.js?v=compare-1230');
 execFileSync(process.execPath,['--input-type=module','--check'],{input:app});
 const out=[['1230.html',html],['app-compare-1230.js',app],['vr-view-compare-1230.js',viewer]];
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
 console.log(JSON.stringify(Object.fromEntries([...out,['index.html',nav]].map(([p,b])=>[p,hash(b)]))));
}
