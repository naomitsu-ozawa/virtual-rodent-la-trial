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
const base='e1849f127b08d7ec65b84df0d6e8e7f9778778c4';
function original(){
 if(mode==='--emit')return read(join(site,'vr-view-compare-1224.js'),base);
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
 return pin(apply(from1223,JSON.parse(recipe24[0])),base);
}
const edits=[
 [
  "    const count=u.planeCount.value;\n    segCut.limit=!parts.length&&slot>=0&&count<=4&&ded.length===count&&(!setKey.includes('C')||(setKey==='C'&&count===1))&&ded.every(i=>planes[i].target.kind==='preset')?count:0;\n    segCut.shared=segCut.limit>1&&sharedSectionInterval(planes,ded,count,slotKeys[slot]);\n",
  "    const count=u.planeCount.value;\n    const bakedSoloCut=parts.length>0&&partBakeOn()&&setKey==='C'&&(settings.diag|0)===0&&count===1&&ded.length===1;\n    // The same single-plane program can read the settled body's baked\n    // classification. The detached part keeps its own section-free draw.\n    segCut.limit=bakedSoloCut?1:(!parts.length&&slot>=0&&count<=4&&ded.length===count&&(!setKey.includes('C')||(setKey==='C'&&count===1))&&ded.every(i=>planes[i].target.kind==='preset')?count:0);\n    segCut.shared=segCut.limit>1&&sharedSectionInterval(planes,ded,count,slotKeys[slot]);\n"
 ],
 [
  "      // During hide-free preparation a matching general program can still draw every plane.\n      const normal=parts.length?null:scS.sets.get(segCutProgramKey(setKey,false,0,false));\n      if(normal?.compiled.has(vk))scS.ready=normal;\n",
  "      // During hide-free preparation a matching general program can still draw every plane.\n      const normal=parts.length?(bakedSoloCut?scEnsure(vk,false):null):scS.sets.get(segCutProgramKey(setKey,false,0,false));\n      if(normal?.compiled.has(vk))scS.ready=normal;\n"
 ]
];
const viewer=pin(apply(original(),edits),'de8b3c9faee3a7385ff093c086de484f24da1fff');
execFileSync(process.execPath,['--input-type=module','--check'],{input:viewer});
if(mode==='--emit'){
 const nav=apply(read(join(site,'index.html'),'8762a21b61670899287e8dd24d74d839416f729f'),[
  ['href="./1224.html"','href="./1225.html"'],['>1224：比較版を開く</a>','>1225：比較版を開く</a>']]);
 const html=apply(read(join(site,'1224.html'),'b701e8db678651966ecff9586978ca00c3a1ba9f'),[
  ['compare-1224','compare-1225',3],['1224：断面表示の比較候補。','1225：断面表示の比較候補。'],['./1223.html','./1224.html'],['1223に戻る','1224に戻る']]);
 const app=replace(read(join(site,'app-compare-1224.js'),'2b1c7bd22fc2de77ff0f4ae52df48157cab422ab'),'./vr-view-compare-1224.js?v=compare-1224','./vr-view-compare-1225.js?v=compare-1225');
 execFileSync(process.execPath,['--input-type=module','--check'],{input:app});
 const out=[['1225.html',html],['app-compare-1225.js',app],['vr-view-compare-1225.js',viewer]];
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
 console.log(JSON.stringify(Object.fromEntries([...out,['index.html',nav]].map(([p,b])=>[p,hash(b)]))));
}
