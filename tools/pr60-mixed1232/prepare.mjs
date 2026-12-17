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
const base='8531ab753c68fc553c8fa5c7c5c51dfb9d74fc6f';
function original(){
 if(mode==='--emit')return read(join(site,'vr-view-compare-1231.js'),base);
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
 return pin(applyLineEdits(from1230,JSON.parse(recipe31[0])),base);
}
const applyLineEdits=(s,edits)=>{
 const lines=s.split(/(?<=\n)/);
 for(let i=edits.length-1;i>=0;i--){const [from,to,repl]=edits[i];lines.splice(from,to-from,...repl)}
 return lines.join('')
};

const edits=[
 [
  847,
  848,
  [
   " bool ordinary=false;\n",
   " for(int i=0;i<SECTION_PLANES;i++){if(i>=planeCount)break;if(segPlane[i]==0&&ct[i]==ts){ordinary=true;break;}}\n"
  ]
 ],
 [
  849,
  850,
  [
   " vec3 p=o+dir*ts;vec3 tc=texCoord(p);int ci=segmentIndexAt(tc);rawSlot=ci;\n",
   " #ifndef VRL_FIXED_CUT_QUEUE\n",
   " if(ordinary){\n",
   "  // A dedicated section can remove its own tissue at an ordinary\n",
   "  // crossing, not the ordinary CT of any untargeted tissue on that ray.\n",
   "  if(ci<0||!segCutAt(ci,ts,tc,p))return true;\n",
   "  // Exact coincident crossings remain one queue entry. If the ordinary\n",
   "  // fill is inadmissible, the dedicated boundary may still own it.\n",
   "  bool tied=false;\n",
   "  for(int i=0;i<SECTION_PLANES;i++){if(i>=planeCount)break;if(ct[i]==ts&&segPlane[i]>0&&segPlane[i]!=16){tied=true;break;}}\n",
   "  if(!tied)return false;\n",
   " }\n",
   " #endif\n"
  ]
 ],
 [
  855,
  857,
  [
   " bool before=segCutAtHit(ci,ts-dl,tc,o+dir*(ts-dl),ids);\n",
   " bool after=segCutAtHit(ci,ts+dl,tc,o+dir*(ts+dl),ids);\n"
  ]
 ],
 [
  859,
  860,
  [
   " return ci>=0&&segCutAt(ci,ts-dl,tc,o+dir*(ts-dl))!=segCutAt(ci,ts+dl,tc,o+dir*(ts+dl));\n"
  ]
 ],
 [
  919,
  920,
  [
   " float cutS=-1e30,cutE=1e30;\n"
  ]
 ],
 [
  944,
  945,
  []
 ],
 [
  1093,
  1094,
  [
   "  for(int i=0;i<SECTION_PLANES;i++){if(i>=planeCount)break;int g=segPlane[i];float lo=t,hi=endT;if(g>=1&&g<16){lo=max(lo,sgS[g-1]);hi=min(hi,sgE[g-1]);}\n"
  ]
 ]
];
const viewer=pin(applyLineEdits(original(),edits),'f6cad0c327f32c5abc979015a8b2ba0e40fed917');
execFileSync(process.execPath,['--input-type=module','--check'],{input:viewer});
if(mode==='--emit'){
 const nav=apply(read(join(site,'index.html'),'a859f925a1244d316e572958e6274f6630a8b452'),[
  ['href="./1231.html"','href="./1232.html"'],['>1231：レビュー修正版を開く</a>','>1232：通常・専用断面の混在修正版を開く</a>']]);
 const html=apply(read(join(site,'1231.html'),'215ee31aa69e7d96eff5e2126e140c8044fe598e'),[
  ['compare-1231','compare-1232',3],['1231：断面・切り出し・起動と読み込みのレビュー修正版。','1232：通常断面と専用断面を併用したときの濃淡表示の修正版。'],['./1230.html','./1231.html'],['1230に戻る','1231に戻る']]);
 const app=replace(read(join(site,'app-compare-1231.js'),'ed2a4e0f8cdaed450be06389081db7697efe784b'),'./vr-view-compare-1231.js?v=compare-1231','./vr-view-compare-1232.js?v=compare-1232');
 execFileSync(process.execPath,['--input-type=module','--check'],{input:app});
 const out=[['1232.html',html],['app-compare-1232.js',app],['vr-view-compare-1232.js',viewer]];
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
 console.log(JSON.stringify(Object.fromEntries([...out,['index.html',nav]].map(([p,b])=>[p,hash(b)]))));
}
