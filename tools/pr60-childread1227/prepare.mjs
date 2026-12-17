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
const base='de8b3c9faee3a7385ff093c086de484f24da1fff';
function original(){
 if(mode==='--emit')return read(join(site,'vr-view-compare-1225.js'),base);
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
 return pin(apply(from1224,JSON.parse(recipe25[0])),base);
}
const applyLineEdits=(s,edits)=>{
 const lines=s.split(/(?<=\n)/);
 for(let i=edits.length-1;i>=0;i--){const [from,to,repl]=edits[i];lines.splice(from,to-from,...repl)}
 return lines.join('')
};

const edits=[
 [
  344,
  344,
  [
   "#ifndef VRL_PART\n",
   "ivec2 childIdsAt(vec3 tc){return ivec2(texture(childTex,clamp(tc,vec3(0.0),vec3(0.999999))).rg*255.0+vec2(0.5));}\n",
   "#endif\n"
  ]
 ],
 [
  389,
  389,
  [
   "#ifndef VRL_PART\n",
   "void childHitAt(vec3 tc,int slot,inout ivec2 ids,out bool hidden,inout bool simple){\n",
   " if(ids.x<0)ids=childIdsAt(tc);\n",
   " int r=ids.x,g=ids.y;\n",
   " vec4 re=r<1?vec4(0.0):texelFetch(childLut,ivec2(r,1),0);\n",
   " vec4 ge=vec4(0.0);bool haveG=false;\n",
   " hidden=false;\n",
   "#ifndef VRL_NOHIDE\n",
   " if(g>=1){\n",
   "  ge=g==r?re:texelFetch(childLut,ivec2(g,1),0);haveG=true;\n",
   "  hidden=((int(ge.a+0.5)>>slot)&1)==1;\n",
   " }\n",
   "#endif\n",
   " if(!hidden&&((int(re.a+0.5)>>slot)&1)==1){\n",
   "  if(!haveG)ge=g<1?vec4(0.0):g==r?re:texelFetch(childLut,ivec2(g,1),0);\n",
   "  r=g;re=ge;\n",
   " }\n",
   " if(((int(re.b+0.5)>>slot)&1)==1)simple=true;\n",
   " childLook(r,slot);\n",
   "}\n",
   "#endif\n"
  ]
 ],
 [
  643,
  644,
  [
   "vec4 sliceColorC(vec3 p,vec3 rd,vec3 ro,int rawSlot){\n",
   " #define SLICE_RAW_SLOT (rawSlot>=-1?rawSlot:segmentIndexAt(texCoord(p)))\n"
  ]
 ],
 [
  646,
  647,
  [
   " if(sliceSegOnly>0.5){int si=(ctShade>0.5||sliceTint>0.0)?childVis(p,partCapVis(p,CHILD_REG_VIS(p,SLICE_RAW_SLOT))):-1;if(si<0)return vec4(0.0);vec4 sr=vec4(regionColor(p,segC[si].rgb,si)*ctLumAt(p,hu,si),ctShade>0.5?SEG_ALPHA:sliceTint);sr.rgb=sliceLook(p,sr.rgb,si,rd,ro);return sr;} // 0 % opacity: the segments' region only, no air floor, no grey CT image\n"
  ]
 ],
 [
  648,
  649,
  [
   " if(sliceSegOnly>0.5){int si=(ctShade>0.5||sliceTint>0.0)?childVis(p,CHILD_REG_VIS(p,SLICE_RAW_SLOT)):-1;if(si<0)return vec4(0.0);vec4 sr=vec4(regionColor(p,segC[si].rgb,si)*ctLumAt(p,hu,si),ctShade>0.5?SEG_ALPHA:sliceTint);sr.rgb=sliceLook(p,sr.rgb,si,rd,ro);return sr;} // 0 % opacity: the segments' region only, no air floor, no grey CT image\n"
  ]
 ],
 [
  653,
  654,
  [
   " if(sliceTint>0.0){int si=childVis(p,partCapVis(p,CHILD_REG_VIS(p,SLICE_RAW_SLOT)));if(si>=0)return vec4(mix(vec3(g),regionColor(p,segC[si].rgb,si)*ctLumAt(p,hu,si),sliceTint),a);}\n"
  ]
 ],
 [
  655,
  656,
  [
   " if(sliceTint>0.0){int si=childVis(p,CHILD_REG_VIS(p,SLICE_RAW_SLOT));if(si>=0)return vec4(mix(vec3(g),regionColor(p,segC[si].rgb,si)*ctLumAt(p,hu,si),sliceTint),a);}\n"
  ]
 ],
 [
  659,
  660,
  [
   "#undef SLICE_RAW_SLOT\n",
   "#define sliceColor(p,rd,ro) sliceColorC(p,rd,ro,-2)\n"
  ]
 ],
 [
  769,
  769,
  [
   "#if defined(VRL_CHILDREN) && !defined(VRL_PART) && !defined(VRL_SHARED_INTERVAL)\n",
   "// Reuse the same packed R/G cell if the surviving sample also takes a\n",
   "// child material. Position, exact plane dot, and child masks are unchanged.\n",
   "bool segCutAtHit(int slot,float tt,vec3 tc,vec3 pos,inout ivec2 ids){\n",
   " bool cut=((sgM>>slot)&1)==1&&(tt<sgS[slot]||tt>sgE[slot]);\n",
   " bool ko=sgK&&(tt<sgKS||tt>sgKE),kk=cut&&((segCutKids>>slot)&1)==1;\n",
   " if(kk||ko){ids=childIdsAt(tc);int j=ids.y;if(kk&&j>=1)cut=false;if(!cut&&ko&&j>=1)cut=segKidCut(j,pos);}\n",
   " return cut;\n",
   "}\n",
   "#endif\n"
  ]
 ],
 [
  790,
  791,
  [
   "bool segSliceShown(float ts,vec3 o,vec3 dir,float dl,float ct[SECTION_PLANES],out int rawSlot){\n",
   " rawSlot=-2; // ordinary plane or a route without a sampled crossing\n"
  ]
 ],
 [
  794,
  795,
  [
   " int ci=segmentIndexAt(texCoord(o+dir*ts));rawSlot=ci;\n"
  ]
 ],
 [
  797,
  798,
  [
   " for(int i=0;i<SECTION_PLANES;i++){if(i>=planeCount)break;if(segPlane[i]==0&&ct[i]==ts)return true;}vec3 p=o+dir*ts;int ci=segmentIndexAt(texCoord(p));rawSlot=ci;return ci>=0&&segCutAt(ci,ts-dl,texCoord(p),o+dir*(ts-dl))!=segCutAt(ci,ts+dl,texCoord(p),o+dir*(ts+dl));\n"
  ]
 ],
 [
  805,
  806,
  [
   " int rawSlot;bool showSlice=segSliceShown(ts,o,dir,dl,ct,rawSlot);\n"
  ]
 ],
 [
  809,
  810,
  [
   " vec4 color=sliceColorC(o+dir*ts,dir,o,rawSlot);\n"
  ]
 ],
 [
  1207,
  1207,
  [
   "#if defined(VRL_CHILDREN) && !defined(VRL_PART)\n",
   "   ivec2 childIds=ivec2(-1);\n",
   "#endif\n"
  ]
 ],
 [
  1208,
  1209,
  [
   "#if defined(VRL_CHILDREN) && !defined(VRL_PART) && !defined(VRL_SHARED_INTERVAL)\n",
   "   if(idx>=0&&sgOn&&segCutAtHit(idx,t,tcO+tcD*t,o+dir*t,childIds)){idx=-1;curF=-1.0;}\n",
   "#else\n",
   "   if(idx>=0&&sgOn&&segCutAt(idx,t,tcO+tcD*t,o+dir*t)){idx=-1;curF=-1.0;}\n",
   "#endif\n"
  ]
 ],
 [
  1228,
  1228,
  [
   "#ifndef VRL_PART\n",
   "     childHitAt(tcO+tcD*t,idx,childIds,passH,simple);\n",
   "#else\n"
  ]
 ],
 [
  1229,
  1229,
  [
   "#endif\n"
  ]
 ],
 [
  1412,
  1413,
  [
   "     vec3 capColor=mix(regionColor(cp,segC[ci].rgb,ci),vec3(1.0),0.22);\n",
   "     float capDepth01=vrlDepth01(capAt,o,halfExt);\n",
   "     VRL_MP vec3 lit;\n"
  ]
 ],
 [
  1414,
  1415,
  [
   "     // A detached/dedicated cap's existing flat term needs no directional lighting.\n"
  ]
 ],
 [
  1416,
  1418,
  [
   "      lit=capColor*(1.0-${DEPTH_FADE}*capDepth01)*${CUT_GAIN};\n",
   "     }else\n"
  ]
 ],
 [
  1419,
  1419,
  [
   "     lit=vrlRealCut(capColor,n,viewDir,vLightOff,capDepth01);\n"
  ]
 ],
 [
  1509,
  1509,
  [
   "#if defined(VRL_CHILDREN) && !defined(VRL_PART)\n",
   "   ivec2 childIds=ivec2(-1);\n",
   "#endif\n"
  ]
 ],
 [
  1510,
  1511,
  [
   "#if defined(VRL_CHILDREN) && !defined(VRL_PART) && !defined(VRL_SHARED_INTERVAL)\n",
   "   if(idx>=0&&sgOn&&segCutAtHit(idx,t,tcO+tcD*t,o+dir*t,childIds)){idx=-1;curF=-1.0;}\n",
   "#else\n",
   "   if(idx>=0&&sgOn&&segCutAt(idx,t,tcO+tcD*t,o+dir*t)){idx=-1;curF=-1.0;}\n",
   "#endif\n"
  ]
 ],
 [
  1530,
  1530,
  [
   "#ifndef VRL_PART\n",
   "     childHitAt(tcO+tcD*t,idx,childIds,passH,simple);\n",
   "#else\n"
  ]
 ],
 [
  1531,
  1531,
  [
   "#endif\n"
  ]
 ],
 [
  1773,
  1774,
  [
   "    vec3 capColor=mix(regionColor(cp,segC[ci].rgb,ci),vec3(1.0),0.22);\n",
   "     float capDepth01=vrlDepth01(capAt,o,halfExt);\n",
   "     VRL_MP vec3 lit;\n"
  ]
 ],
 [
  1775,
  1776,
  [
   "     // A detached/dedicated cap's existing flat term needs no directional lighting.\n"
  ]
 ],
 [
  1777,
  1779,
  [
   "      lit=capColor*(1.0-${DEPTH_FADE}*capDepth01)*${CUT_GAIN};\n",
   "     }else\n"
  ]
 ],
 [
  1780,
  1780,
  [
   "     lit=vrlRealCut(capColor,n,viewDir,vLightOff,capDepth01);\n"
  ]
 ]
];
const viewer=pin(applyLineEdits(original(),edits),'4a183d01ecc146d0af8a0556b690faece1f03377');
execFileSync(process.execPath,['--input-type=module','--check'],{input:viewer});
if(mode==='--emit'){
 const nav=apply(read(join(site,'index.html'),'fe27f7315411c4dcbfe12482b87f05563a8e3242'),[
  ['href="./1226.html"','href="./1227.html"'],['>1226：比較版を開く</a>','>1227：断面の軽量化版を開く</a>']]);
 const html=apply(read(join(site,'1225.html'),'fd353c64e211e9ca0b1646fa10740f4b7fdfa3c1'),[
  ['compare-1225','compare-1227',3],['1225：断面表示の比較候補。','1227：断面の軽量化候補。'],['./1224.html','./1225.html'],['1224に戻る','1225に戻る']]);
 const app=replace(read(join(site,'app-compare-1225.js'),'5065fdd43d2eb5b0b866e08c2e2bf92ea6b329f9'),'./vr-view-compare-1225.js?v=compare-1225','./vr-view-compare-1227.js?v=compare-1227');
 execFileSync(process.execPath,['--input-type=module','--check'],{input:app});
 const out=[['1227.html',html],['app-compare-1227.js',app],['vr-view-compare-1227.js',viewer]];
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
 console.log(JSON.stringify(Object.fromEntries([...out,['index.html',nav]].map(([p,b])=>[p,hash(b)]))));
}
