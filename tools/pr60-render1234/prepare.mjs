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
 if(mode==='--emit')return read(join(site,'vr-view-compare-1233.js'),'42eb7fd13bb591377b33d4fb9f6ef7f6ea899a88');
 const p=approved1233.split('\nconst edits='); assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer='); assert.equal(recipe.length,2);
 return pin(applyLineEdits(original(),JSON.parse(recipe[0])),'42eb7fd13bb591377b33d4fb9f6ef7f6ea899a88');
}
const edits=[
 [
  22,
  23,
  [
   "import { partBakeStep } from './vr-part-bake-step-compare-1234.js?v=compare-1234';\n"
  ]
 ],
 [
  7349,
  7350,
  [
   "   return {grid,bits,get count(){return invalid?0:count},tick(slow=false){\n"
  ]
 ],
 [
  7371,
  7372,
  [
   "     if(++rows>=(slow?16:maxRows)||performance.now()-t0>=(slow?0.10:0.20))break;\n"
  ]
 ],
 [
  7392,
  7393,
  [
   "  const cellIdle=(q,spectator)=>{\n"
  ]
 ],
 [
  7404,
  7406,
  [
   "   if(!f.live||jsMs>budget*.65||performance.now()-f.last>budget*.45||\n"
  ]
 ],
 [
  7412,
  7413,
  [
   "    q.after=q.quietAfter=frameNo+8;return 0;\n"
  ]
 ],
 [
  7414,
  7415,
  [
   "   if(!(dt>0&&dt<=budget*1.20)||!(f.fast>0&&f.fast<=budget*1.10)||gpuMs>budget*.90)q.after=frameNo+8;\n",
   "   if(frameNo>=(q.after||0))return 1;\n",
   "   // An otherwise quiet, GPU-limited session must not wait for the very\n",
   "   // acceleration it is preparing. Keep severe stalls and JS pressure out.\n",
   "   return spectator&&frameNo>=(q.quietAfter||0)&&dt>0&&dt<=budget*3.2&&\n",
   "          f.fast>0&&f.fast<=budget*3.2?2:0;\n"
  ]
 ],
 [
  7457,
  7458,
  [
   "   // headset cadence. The spectator proof reads its original CPU bytes.\n"
  ]
 ],
 [
  7475,
  7475,
  [
   "   let slowCell=false;\n"
  ]
 ],
 [
  7483,
  7484,
  [
   "   }else{\n",
   "    const pace=cellIdle(q,spectator);\n",
   "    if(!pace)return null;\n",
   "    slowCell=pace===2;\n",
   "    if(spectator&&(q.upKey||q.complete)){\n",
   "     if(slowCell&&frameNo<(q.nextSlab||0))return null;\n",
   "     q.nextSlab=frameNo+8;\n",
   "    }\n",
   "   }\n"
  ]
 ],
 [
  7505,
  7506,
  [
   "     q.complete=job.tick(slowCell);\n"
  ]
 ],
 [
  7516,
  7517,
  [
   "    // Round down to whole slabs: the shared queue otherwise sends one\n",
   "    // more slice when a non-square grid leaves a fractional budget.\n",
   "    const per=job.grid[0]*job.grid[1],budget=(workerUpload||spectator?16:64)<<10;\n",
   "    q.queue=createUploadQueue({bytesPerTick:Math.floor(budget/per)*per,copy:(j,z0,z1)=>{\n"
  ]
 ],
 [
  7579,
  7583,
  [
   "   // Keep the one resident child proof until its replacement is published.\n",
   "   // Returning during the transfer reuses it with the usual source checks.\n",
   "   if(kids)dropCellUpload(scS.skip);else disposeSegCutSkip();\n",
   "   // With no children the proof is built from the new field's own bytes.\n"
  ]
 ],
 [
  7586,
  7586,
  [
   "    // Transfer ownership only after the new field has actually landed.\n",
   "    if(kids){\n",
   "     disposeSegCutSkip();\n",
   "     if(source?.cells&&r.mask&&bytes.length===d[0]*d[1]*d[2])scS.skip={field:tex,mask:r.mask,source,cells:source.cells};\n",
   "    }\n"
  ]
 ],
 [
  7622,
  7622,
  [
   "        // A superseded worker may never answer. Rearm only the unfinished proof.\n",
   "        const prior=scS.skip;\n",
   "        if(prior?.workerJob){prior.workerJob=null;prior.workerTried=false}\n"
  ]
 ]
];
const viewer=pin(applyLineEdits(existingViewer(),edits),"b663af5412e35b265cd47cfd52992a60e924c5b8");
const bake=pin("export function partBakeStep(b, t, budget, ops) {\n  const [W, H, D] = t.dims;\n  if (b.z < D) { // the original from its bytes in memory (t.combo.image.data, the path uploadCombo takes), not by a GPU-to-GPU copy of t.combo (framebuffer layer + copyTexSubImage3D)\n    if (!b.origTex) { b.origTex = ops.wrap(t.combo.image.data, t.dims, 4); if (b.cls4Tex && t.cls4) b.orig4Tex = ops.wrap(t.cls4.image.data, t.dims, 1); }\n    const k = Math.max(1, Math.floor(budget / (W * H * 4))), z1 = Math.min(D, b.z + k);\n    // The body is not shown until the patch has overwritten b.box. Skip\n    // this region on slabs whose untouched bytes fit in one rectangular\n    // upload. A small/interior box must not multiply the WebGL copy calls.\n    let lo=[0,0,b.z],hi=[W,H,z1];\n    const [x,y,z]=b.box.lo,[bw,bh,bd]=b.box.size;\n    if (x===0 && bw===W && y===0 && bh===H) {\n      if (z<=b.z) lo[2]=Math.max(b.z,Math.min(z1,z+bd));\n      else if (z+bd>=z1) hi[2]=Math.max(b.z,Math.min(z1,z));\n    } else if (z<=b.z && z+bd>=z1) {\n      if (x===0 && bw===W) {\n        if (y===0) lo[1]=bh;\n        else if (y+bh===H) hi[1]=y;\n      } else if (y===0 && bh===H) {\n        if (x===0) lo[0]=bw;\n        else if (x+bw===W) hi[0]=x;\n      }\n    }\n    let nextZ = z1;\n    if (lo[0]<hi[0] && lo[1]<hi[1] && lo[2]<hi[2]) {\n      ops.copy(b.origTex,b.tex,lo,hi,lo); if (b.orig4Tex) ops.copy(b.orig4Tex,b.cls4Tex,lo,hi,lo);\n    } else if (x===0 && bw===W && y===0 && bh===H && z<=b.z && z1<=z+bd) {\n      // Only advance over whole zero-copy original slabs; keep the next\n      // upload rectangle and phase boundary unchanged.\n      nextZ = z+bd>=D ? D : b.z + Math.floor((z+bd-b.z)/k)*k;\n    }\n    b.z = nextZ;\n    if (nextZ >= D) { ops.drop(b.origTex); b.origTex = null; if (b.orig4Tex) ops.drop(b.orig4Tex); b.orig4Tex = null; }\n    return false;\n  }\n  if (!b.patch) return false;\n  const [bw, bh, bd] = b.box.size;\n  if (!b.srcTex) { b.srcTex = ops.wrap(b.patch.rgba, [bw, bh, bd], 4); if (b.patch.c4 && b.cls4Tex) b.src4Tex = ops.wrap(b.patch.c4, [bw, bh, bd], 1); }\n  const og = b.org || [0, 0, 0]; // the texture's own origin on the combined grid (a part's box-sized texture, vr-view.js pbStart); none: the texture is the combined grid itself\n  const k = Math.max(1, Math.floor(budget / (bw * bh * 4))), z1 = Math.min(bd, b.pz + k), at = [b.box.lo[0] - og[0], b.box.lo[1] - og[1], b.box.lo[2] + b.pz - og[2]];\n  ops.copy(b.srcTex, b.tex, [0, 0, b.pz], [bw, bh, z1], at); if (b.src4Tex) ops.copy(b.src4Tex, b.cls4Tex, [0, 0, b.pz], [bw, bh, z1], at);\n  b.pz = z1;\n  if (z1 >= bd) { b.ready = true; b.patch = null; ops.drop(b.srcTex); b.srcTex = null; if (b.src4Tex) ops.drop(b.src4Tex); b.src4Tex = null; }\n  return b.ready;\n}\n","85028744ef2c0b778e1504a75ea21da94e2d08d3");
for(const source of [viewer,bake])execFileSync(process.execPath,['--input-type=module','--check'],{input:source});
if(mode==='--emit'){
 const nav=apply(read(join(site,'index.html'),'629f8eb8cf8d5162e2b5423aa10bdbdf87b3c28f'),[
  ['href="./1233.html"','href="./1234.html"'],['>1233：追加軽量化版を開く</a>','>1234：断面準備と切り出し短縮版を開く</a>']]);
 const html=apply(read(join(site,'1233.html'),'af5408ed6633b008ea24f5c46679292cd9f3e343'),[
  ['compare-1233','compare-1234',3],['1233：断面と切り出しの追加軽量化候補。','1234：断面準備と切り出しの待ち時間を短縮する比較版。'],['./1232.html','./1233.html'],['1232に戻る','1233に戻る']]);
 const app=replace(read(join(site,'app-compare-1233.js'),'c625d470faa794c103dc1d926f8800bb072b0968'),'./vr-view-compare-1233.js?v=compare-1233','./vr-view-compare-1234.js?v=compare-1234');
 execFileSync(process.execPath,['--input-type=module','--check'],{input:app});
 const out=[['1234.html',html],['app-compare-1234.js',app],['vr-view-compare-1234.js',viewer],['vr-part-bake-step-compare-1234.js',bake]];
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
 console.log(JSON.stringify(Object.fromEntries([...out,['index.html',nav]].map(([p,b])=>[p,hash(b)]))));
}
