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
 if(mode==='--emit')return read(join(site,'vr-view-compare-1235.js'),deployed125);
 const prev=read('tools/pr60-render1235/prepare.mjs','109aaaa1a17ec11247d266bd20aa1b398067f9dd');
 const p=prev.split('\nconst edits=');assert.equal(p.length,2);
 const recipe=p[1].split(';\nconst viewer=');assert.equal(recipe.length,2);
 return pin(applyLineEdits(existing124(),JSON.parse(recipe[0])),deployed125);
}
const edits=[
 [
  7257,
  7258,
  [
   "    tex.source.dataReady=false;tex.needsUpdate=true;sink.push(tex);renderer.initTexture(tex);\n"
  ]
 ],
 [
  7274,
  7275,
  [
   "  const scS={mgr:null,src:null,gen:0,want:'',seq:0,tex:null,texKey:'',farFailed:false,upTex:null,upKey:'',upSource:null,upFailKey:'',upRetryKey:'',upRetryAt:0,upRetryUsed:0,t0:0,lastMs:-1,sets:new Map(),ready:null,wasActive:false,cap:-1,skip:null,skipBound:false,mode:''};\n"
  ]
 ],
 [
  7392,
  7392,
  [
   "  const cellInputBusy=()=>!!(dragging||grabbing.size||wheelOwner||pw||menuHeld||helpHeld||evHeld||huHeld||huLine.isDragging()||\n",
   "      controllers.some(({userData:c})=>c.drag||c.press||c.lblDrag||c.moving||c.wristScroll||c.bDown||c.menuHold||\n",
   "       Math.abs(c.source?.gamepad?.axes?.[2]||0)>.15||\n",
   "       Math.abs(c.source?.gamepad?.axes?.[3]||0)>.15));\n"
  ]
 ],
 [
  7407,
  7411,
  [
   "      cellInputBusy()){\n"
  ]
 ],
 [
  7467,
  7467,
  [
   "     if(cellInputBusy())return null;\n"
  ]
 ],
 [
  7483,
  7486,
  [
   "       cellInputBusy()||\n"
  ]
 ],
 [
  7555,
  7556,
  [
   "  segCutDispose=()=>{scS.ready=null;scS.mgr?.dispose();scS.mgr=null;scS.src=null;scS.want='';if(scS.upKey)uploadQueue.drop(x=>x===scS.upKey);scS.upTex?.dispose();scS.tex?.dispose();scS.upTex=null;scS.tex=null;scS.texKey='';scS.upKey='';scS.upSource=null;scS.upFailKey='';scS.upRetryKey='';scS.upRetryAt=0;scS.upRetryUsed=0;disposeSegCutSkip();if(unifs?.segCutField){unifs.segCutField.value=dummyEdit;unifs.segCutSkip.value=0;unifs.segCutSkipTex.value=skipDummy()}};\n"
  ]
 ],
 [
  7577,
  7577,
  [
   "  const segCutUploadFailed=(key,source)=>{\n",
   "   if(scS.want!==key||scS.src!==source)return false;\n",
   "   scS.upFailKey=key;scS.upRetryAt=performance.now()+750;scS.upRetryKey='';\n",
   "   return true;\n",
   "  };\n",
   "  const segCutRetryIdle=t=>{\n",
   "   if(!sectionAlive()||frameFault||session.visibilityState==='hidden'||\n",
   "      uploadQueue.pending||t.rb?.busy||ui.swapBusy||shotRequested||hist.isOpen||\n",
   "      bench.active||anBench.active||selfCheck.active||selfCheck.measuring||\n",
   "      cellInputBusy()||pending.length>=maxPendingTimers-1)return false;\n",
   "   const f=vrSaveGate.frame,budget=1000/(targetRate()||72);\n",
   "   return f.live&&f.fast>0&&f.fast<=budget*1.2&&performance.now()-f.last<=budget*.45&&!gl.isContextLost();\n",
   "  };\n"
  ]
 ],
 [
  7579,
  7579,
  [
   "   const kk=scS.want,t0=scS.t0,tu=performance.now();\n"
  ]
 ],
 [
  7590,
  7595,
  [
   "   const made=[];\n",
   "   let tex,skip=null;\n",
   "   try{\n",
   "    tex=slicedTexture(k,bytes,d,1,THREE.RedFormat,THREE.UnsignedByteType,THREE.LinearFilter,made,reuse);\n",
   "    tex.wrapS=tex.wrapT=tex.wrapR=THREE.ClampToEdgeWrapping;\n",
   "    if(!kids&&t.combo)skip={field:tex,mask:r.mask,jobArgs:{data:t.combo.image.data,cls4:t.cls4?.image?.data,dims:Array.from(d),chan:Array.from(P.cls.chan),mask:r.mask,distance:bytes},job:null,texture:null};\n",
   "   }catch(e){\n",
   "    // Initializing a new texture may fail before slicedTexture returns.\n",
   "    uploadQueue.drop(x=>x===k);\n",
   "    const failed=tex||reuse||made[0];\n",
   "    if(failed&&failed!==scS.tex){if(scS.skip?.field===failed)disposeSegCutSkip();failed.dispose()}\n",
   "    if(segCutUploadFailed(kk,source))console.warn('[VR] selective section field setup:',e);\n",
   "    return;\n",
   "   }\n",
   "   scS.upTex=tex;scS.upKey=k;scS.upSource=source;\n"
  ]
 ],
 [
  7597,
  7600,
  [
   "   if(kids)dropCellUpload(scS.skip);else{disposeSegCutSkip();scS.skip=skip}\n"
  ]
 ],
 [
  7607,
  7608,
  [
   "     if(!ok&&current)segCutUploadFailed(kk,source);\n"
  ]
 ],
 [
  7612,
  7613,
  [
   "    scS.upFailKey='';scS.upRetryAt=0;\n"
  ]
 ],
 [
  7655,
  7656,
  [
   "       scS.want=key;scS.upFailKey='';scS.upRetryKey='';scS.upRetryAt=0;\n"
  ]
 ],
 [
  7669,
  7673,
  [
   "      // One retry per exact mask and source, using the worker's retained inputs,\n",
   "      // not the failed full-size upload buffer. Only resume in a quiet frame.\n",
   "      const retryBit=1<<other,canRetry=scS.upFailKey===key&&!(scS.upRetryUsed&retryBit)&&scS.mgr.state==='ready';\n",
   "      const retryDue=!childResident&&canRetry&&performance.now()>=scS.upRetryAt,retrying=scS.upRetryKey===key&&scS.mgr.state!=='error';\n",
   "      const retryQuiet=(retryDue||retrying)&&segCutRetryIdle(t);\n",
   "      if(retryDue&&retryQuiet){\n",
   "       scS.upRetryUsed|=retryBit;scS.upFailKey='';scS.upRetryKey=key;scS.upRetryAt=0;\n",
   "       scS.t0=performance.now();scS.mgr.request(other);\n",
   "       partLogEv('segCutField','retry slot='+slot+' others='+other);\n",
   "      }\n",
   "      // Delay the retry result's GPU allocation until a quiet frame too.\n",
   "      const r=childResident||(retrying&&!retryQuiet)?null:scS.mgr.tick();\n",
   "      if(r&&r.mask===other&&scS.want===key){scS.upRetryKey='';stageSegCutUpload(r,t,kids)}\n"
  ]
 ],
 [
  7674,
  7676,
  [
   "      if((skip?.job||skip?.jobArgs)&&skip.field===scS.tex&&scS.texKey===key&&(settings.skipDiag|0)!==0&&!cellInputBusy()){\n",
   "       try{\n",
   "        if(!skip.job){const args=skip.jobArgs;skip.jobArgs=null;skip.job=createSkipBuild(args)}\n",
   "        if(skip.job.tick(1.5)){\n",
   "         const proof=makeSkipTexture(skip.job.bits,skipGrid(t.dims));skip.texture=proof;skip.job=null;\n",
   "         // Do not let a never-rendered proof start its lazy upload mid-input.\n",
   "         proof.onUpdate=()=>{skip.uploaded=true;proof.onUpdate=null};\n",
   "        }\n",
   "       }catch(e){skip.jobArgs=null;skip.job=null;console.warn('[VR] optional section proof:',e)}\n"
  ]
 ],
 [
  7678,
  7679,
  [
   "      if((st==='error'||scS.upFailKey===key&&!canRetry)&&!childResident)why=ja?'使えません（場の作成に失敗）':'failed to build the field';\n",
   "      else if(scS.upFailKey===key&&!childResident)why=ja?'準備中：操作が落ち着いたら再試行します':'preparing: will retry when idle';\n"
  ]
 ],
 [
  7763,
  7764,
  [
   "     if(slot>=0&&!kids&&skip?.texture&&skip.field===scS.tex&&u.clsTex.value===t.combo&&(settings.skipDiag|0)!==0&&(vis&~(skip.mask|(1<<slot)))===0&&(skip.uploaded||!cellInputBusy())){\n"
  ]
 ]
];
const viewer=pin(applyLineEdits(existing125(),edits),"28d7bb206354bd3f76db0f15147d2e5330a49e50");
execFileSync(process.execPath,['--input-type=module','--check'],{input:viewer});
if(mode==='--emit'){
 read(join(site,'vr-part-bake-step-compare-1234.js'),'85028744ef2c0b778e1504a75ea21da94e2d08d3');
 const nav=apply(read(join(site,'index.html'),'083bd9c6c0be9320c5e5e6562a841ff69676c19c'),[
  ['href="./1235.html"','href="./1236.html"'],['>1235：操作優先と転送切り替えの改善版を開く</a>','>1236：断面準備と転送の復帰を改善した版を開く</a>']]);
 const html=apply(read(join(site,'1235.html'),'fd4572f89e50479843b86209688e129324f1e669'),[
  ['compare-1235','compare-1236',3],['1235：操作を優先し、断面準備の切り替え時のやり直しを防ぐ比較版。','1236：操作中の裏処理を抑え、転送の一時失敗から復帰する比較版。'],['./1234.html','./1235.html'],['1234に戻る','1235に戻る']]);
 const app=replace(read(join(site,'app-compare-1235.js'),'0fe61c54981d53f9cf668fb0cb23ce088371cea7'),'./vr-view-compare-1235.js?v=compare-1235','./vr-view-compare-1236.js?v=compare-1236');
 execFileSync(process.execPath,['--input-type=module','--check'],{input:app});
 const out=[['1236.html',html],['app-compare-1236.js',app],['vr-view-compare-1236.js',viewer]];
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
 console.log(JSON.stringify(Object.fromEntries([...out,['index.html',nav]].map(([p,b])=>[p,hash(b)]))));
}
