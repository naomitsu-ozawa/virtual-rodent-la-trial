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
const base='36b12ae0e6b22d2f6c8432ce4b6cf41302953d0f';
function original(){
 if(mode==='--emit')return read(join(site,'vr-view-compare-1228.js'),base);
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
 return pin(applyLineEdits(from1227,JSON.parse(recipe28[0])),base);
}
const applyLineEdits=(s,edits)=>{
 const lines=s.split(/(?<=\n)/);
 for(let i=edits.length-1;i>=0;i--){const [from,to,repl]=edits[i];lines.splice(from,to-from,...repl)}
 return lines.join('')
};

const edits=[
 [
  8240,
  8240,
  [
   "   // Fuse G extraction and bounds calculation: exactly one read of each\n",
   "   // tag, and no second full-grid pass before the smooth-field worker starts.\n",
   "   const preparePartIndex=async(rg,dims,he,live)=>{\n",
   "    const [w,h,d]=dims,n=w*h*d;if(!Number.isSafeInteger(n)||n<1||rg.length!==2*n)return null;\n",
   "    if(!live())return null;\n",
   "    const ids=new Uint8Array(n),boxes=new Map(),x0=new Int32Array(256).fill(w),x1=new Int32Array(256).fill(-1),y0=new Int32Array(256).fill(h),y1=new Int32Array(256).fill(-1),z0=new Int32Array(256).fill(d),z1=new Int32Array(256).fill(-1),count=new Float64Array(256);\n",
   "    // Use a task (not a microtask) so the XR loop can draw while scanning.\n",
   "    // A channel avoids a nested timer's 4 ms minimum on supported browsers.\n",
   "    let ch=null,resume=null,yields=0;\n",
   "    const breathe=()=>new Promise(resolve=>{\n",
   "     // Periodically use a timer to avoid monopolizing a channel's task queue.\n",
   "     if((++yields&3)===0||typeof MessageChannel!=='function'){setTimeout(resolve,0);return}\n",
   "     if(!ch){ch=new MessageChannel();ch.port1.onmessage=()=>{const cb=resume;resume=null;cb?.()}}\n",
   "     resume=resolve;ch.port2.postMessage(0);\n",
   "    });\n",
   "    try{\n",
   "     let next=performance.now()+2,k=0;\n",
   "     for(let z=0;z<d;z++)for(let y=0;y<h;y++){\n",
   "      for(let x=0;x<w;x++,k++){\n",
   "       const v=ids[k]=rg[2*k+1];if(!v)continue;\n",
   "       count[v]++;if(x<x0[v])x0[v]=x;if(x>x1[v])x1[v]=x;\n",
   "       if(y<y0[v])y0[v]=y;if(y>y1[v])y1[v]=y;if(z<z0[v])z0[v]=z;if(z>z1[v])z1[v]=z;\n",
   "      }\n",
   "      // At most a few rows more than the budget, never publish partial IDs.\n",
   "      if((y&7)===7||y===h-1){if(performance.now()>=next&&k<n){await breathe();if(!live())return null;next=performance.now()+2}}\n",
   "     }\n",
   "     if(!live())return null;\n",
   "     for(let v=1;v<256;v++)if(count[v]){\n",
   "      const lo=[Math.max(0,x0[v]-2)/w,Math.max(0,y0[v]-2)/h,Math.max(0,z0[v]-2)/d],hi=[Math.min(w,x1[v]+3)/w,Math.min(h,y1[v]+3)/h,Math.min(d,z1[v]+3)/d];\n",
   "      const b=boxFromRange(he,lo,hi,{c:[0,0,0],h:[0,0,0]});\n",
   "      boxes.set(v,{c:b.c,h:b.h,count:count[v],full:!!b.full,vox:{lo:[x0[v],y0[v],z0[v]],hi:[x1[v],y1[v],z1[v]]}});\n",
   "     }\n",
   "     return {ids,boxes};\n",
   "    }finally{ch?.port1.close();ch?.port2.close()}\n",
   "   };\n"
  ]
 ],
 [
  8241,
  8242,
  [
   "   const partBoxesOf=async(src,live)=>{\n",
   "    const rg=src?.rg,he=vrHalfExt;if(!rg||!src.dims||!he||!live())return null;\n",
   "    const cached=partBoxMemo.get(rg);if(cached)return cached;\n",
   "    const m=await preparePartIndex(rg,src.dims,he,live);\n",
   "    if(m&&live())partBoxMemo.set(rg,m);\n",
   "    return live()?m:null;\n",
   "   };\n"
  ]
 ],
 [
  8252,
  8253,
  [
   "     const isReg=tg.kind==='region',src=isReg?P.region:P.child,dims=src?.dims,ent=isReg?regionList[tg.index]:childList[tg.index];\n",
   "     const sameTargetSource=()=>!!running&&P===P0&&!!material&&!ui.swapBusy&&src===(isReg?P.region:P.child);\n",
   "     const tbl=await partBoxesOf(src,sameTargetSource);if(!sameTargetSource())return false;\n",
   "     const ids=tbl?.ids||null;\n"
  ]
 ],
 [
  8257,
  8258,
  [
   "     const fbox=partFieldBoxOf(box.vox,dims),vp=volPick;\n",
   "     if(!fbox)throw new Error('the target has no voxel');\n",
   "     // Compile/reuse existing part programs while preparing the exact codes,\n",
   "     // rather than starting that work after walking the whole part box.\n",
   "     const partPrograms=partEnsure();partPrograms.catch(()=>{});\n",
   "     const fcodes=await partFieldCodesAsync(ids,dims,tg.id,fbox,vp?partAirOf(vp.cls,vp.dims,dims,mask):null);\n",
   "     if(!sameTargetSource())return false;\n"
  ]
 ],
 [
  8260,
  8261,
  [
   "     ltMark('runPartField');const res=await partPrograms;ltMark('partEnsure');cutStage('calc'); // the programs are in place (compiled before the session: nothing to wait for here); the fields are made now\n"
  ]
 ],
 [
  8262,
  8263,
  [
   "     ltMark('fieldJob');if(!sameTargetSource()||partRes!==res)return false;\n"
  ]
 ],
 [
  8443,
  8445,
  [
   "     const he=vrHalfExt,vp=volPick,srcRegion=P.region,srcChild=P.child;\n",
   "     const still=()=>!!running&&P===P0&&partRes===res&&!!material&&!ui.swapBusy&&P.region===srcRegion&&P.child===srcChild;\n",
   "     const ri=tgs.some(t=>t.kind==='region')?await partBoxesOf(srcRegion,still):null;\n",
   "     const ci=tgs.some(t=>t.kind==='child')?await partBoxesOf(srcChild,still):null;\n",
   "     if(!still())return false;\n",
   "     const idsOf={region:ri?.ids,child:ci?.ids},dimsOf={region:srcRegion?.dims,child:srcChild?.dims};\n",
   "     const boxOf={region:ri?.boxes,child:ci?.boxes};\n"
  ]
 ],
 [
  8449,
  8450,
  [
   "      const tg=tgs[n],isReg=tg.kind==='region',ids=idsOf[tg.kind],dims=dimsOf[tg.kind],ent=isReg?regionList[tg.index]:childList[tg.index],box=boxOf[tg.kind]?.get(tg.id);\n"
  ]
 ],
 [
  8455,
  8456,
  [
   "      if(!still())return false;\n"
  ]
 ]
];
const viewer=pin(applyLineEdits(original(),edits),'6698496ca99292ec4fcc33bc919697ae675c0c96');
execFileSync(process.execPath,['--input-type=module','--check'],{input:viewer});
if(mode==='--emit'){
 const nav=apply(read(join(site,'index.html'),'e6e64a98d65285ea602ffc25b18217bb485f40bc'),[
  ['href="./1228.html"','href="./1229.html"'],['>1228：断面の軽量化版を開く</a>','>1229：断面・切り出しの軽量化版を開く</a>']]);
 const html=apply(read(join(site,'1228.html'),'d28bb6acb1495504e00ad932f2bb91f92eb20cfb'),[
  ['compare-1228','compare-1229',3],['1228：断面の軽量化候補。','1229：断面と切り出しの軽量化候補。'],['./1227.html','./1228.html'],['1227に戻る','1228に戻る']]);
 const app=replace(read(join(site,'app-compare-1228.js'),'f745af04a5fbf821d2b9b1784bdbf1159fda7d8e'),'./vr-view-compare-1228.js?v=compare-1228','./vr-view-compare-1229.js?v=compare-1229');
 execFileSync(process.execPath,['--input-type=module','--check'],{input:app});
 const out=[['1229.html',html],['app-compare-1229.js',app],['vr-view-compare-1229.js',viewer]];
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
 console.log(JSON.stringify(Object.fromEntries([...out,['index.html',nav]].map(([p,b])=>[p,hash(b)]))));
}
