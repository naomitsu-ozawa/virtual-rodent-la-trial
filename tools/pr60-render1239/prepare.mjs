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

const approved1233=read('tools/pr60-render1233/prepare.mjs','ec9c4a43dbb8b7412555bd64b3fa0c3dc23f5f4b');
function existingViewer(){
 const p=approved1233.split('\nconst edits='); assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer='); assert.equal(recipe.length,2);
 return pin(applyLineEdits(original(),JSON.parse(recipe[0])),'42eb7fd13bb591377b33d4fb9f6ef7f6ea899a88');
}
const deployed124='b663af5412e35b265cd47cfd52992a60e924c5b8';
function existing124(){
 const prev=read('tools/pr60-render1234/prepare.mjs','b8575c165fe81eaa846e2b3eacd56b3c74a0c0be');
 const p=prev.split('\nconst edits=');assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer=');assert.equal(recipe.length,2);
 return pin(applyLineEdits(existingViewer(),JSON.parse(recipe[0])),deployed124);
} 
const deployed125='60242fab620abffda8145304b26cfa2050aefb5b';
function existing125(){
 const prev=read('tools/pr60-render1235/prepare.mjs','109aaaa1a17ec11247d266bd20aa1b398067f9dd');
 const p=prev.split('\nconst edits=');assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer=');assert.equal(recipe.length,2);
 return pin(applyLineEdits(existing124(),JSON.parse(recipe[0])),deployed125);
} 
const deployed126='28d7bb206354bd3f76db0f15147d2e5330a49e50';
function existing126(){
 const prev=read('tools/pr60-render1236/prepare.mjs','f88660e49e0d6750dd9c01104733678d084a4576');
 const p=prev.split('\nconst edits=');assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer=');assert.equal(recipe.length,2);
 return pin(applyLineEdits(existing125(),JSON.parse(recipe[0])),deployed126);
} 
const deployed127='e3c9b0122f9fbbb8346bcf48e3a66616aa541b96';
function existing127(){
 const prev=read('tools/pr60-render1237/prepare.mjs','707b4a7690fceac3c6066b90ce0a1ad3679cbe38');
 const p=prev.split('\nconst edits=');assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer=');assert.equal(recipe.length,2);
 return pin(applyLineEdits(existing126(),JSON.parse(recipe[0])),deployed127);
} 
const deployed128='eb41260f68af0d518803291aef4655964b03070e';
function existing128(){
 if(mode==='--emit')return read(join(site,'vr-view-compare-1238.js'),deployed128);
 const prev=read('tools/pr60-render1238/prepare.mjs','dc37a23df201521fb60755337f8760da1fe4f3b4');
 const p=prev.split('\nconst edits=');assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer=');assert.equal(recipe.length,2);
 return pin(applyLineEdits(existing127(),JSON.parse(recipe[0])),deployed128);
}
const edits=[
 [
  8796,
  8796,
  [
   "   let partTrackRef=null,partTrackRefReset=null;\n",
   "   const partObserveHeldRef=ref=>{\n",
   "    if(ref===partTrackRef)return;\n",
   "    const prior=partTrackRef,off=partTrackRefReset;\n",
   "    partTrackRef=ref;partTrackRefReset=null;partResetHeldTrack();\n",
   "    if(off)try{prior.removeEventListener('reset',off)}catch{}\n",
   "    if(ref!==partTrackRef||typeof ref?.addEventListener!=='function'||typeof ref?.removeEventListener!=='function')return;\n",
   "    // A reset can change the origin without replacing the reference object.\n",
   "    const onReset=()=>{if(partTrackRef===ref&&partTrackRefReset===onReset)partResetHeldTrack()};\n",
   "    partTrackRefReset=onReset;\n",
   "    try{ref.addEventListener('reset',onReset)}catch{\n",
   "     if(partTrackRefReset===onReset)partTrackRefReset=null;\n",
   "     try{ref.removeEventListener('reset',onReset)}catch{}\n",
   "    }\n",
   "   };\n"
  ]
 ],
 [
  8811,
  8811,
  [
   "     if(ref!==partTrackRef)partObserveHeldRef(ref);\n",
   "     if(!partTrackRefReset||ref!==partTrackRef){partTrackLoss.delete(held);continue}\n"
  ]
 ],
 [
  9024,
  9024,
  [
   "    partObserveHeldRef(null);\n"
  ]
 ]
];
const viewer=pin(applyLineEdits(existing128(),edits),"cd0d43d7635263452d490f76643a997d4239e8a7");
execFileSync(process.execPath,['--input-type=module','--check'],{input:viewer});
if(mode==='--emit'){
 read(join(site,'vr-part-bake-step-compare-1234.js'),'85028744ef2c0b778e1504a75ea21da94e2d08d3');
 const nav=apply(read(join(site,'index.html'),'30bf728eb582062c1372fedab9b834dfc3e6634a'),[
  ['href="./1238.html"','href="./1239.html"'],['>1238：コントローラー追跡喪失から復帰する版を開く</a>','>1239：VR原点リセット時の把持判定を改善した版を開く</a>']]);
 const html=apply(read(join(site,'1238.html'),'dcba5ef6dc84ce4f6754103801af6ccc141baa1c'),[
  ['compare-1238','compare-1239',3],['1238：長いコントローラー追跡喪失で残った部品の把持を解除する比較版。','1239：VR原点リセット後の把持判定を改善した比較版。'],['./1237.html','./1238.html'],['1237に戻る','1238に戻る']]);
 const app=replace(read(join(site,'app-compare-1238.js'),'86d162de88921b57bf625f2a0b65f7d500baa3e4'),'./vr-view-compare-1238.js?v=compare-1238','./vr-view-compare-1239.js?v=compare-1239');
 execFileSync(process.execPath,['--input-type=module','--check'],{input:app});
 const out=[['1239.html',html],['app-compare-1239.js',app],['vr-view-compare-1239.js',viewer]];
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
 console.log(JSON.stringify(Object.fromEntries([...out,['index.html',nav]].map(([p,b])=>[p,hash(b)]))));
}
