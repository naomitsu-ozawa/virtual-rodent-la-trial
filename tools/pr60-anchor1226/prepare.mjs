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
const edits=[
 [
  "   for(int phase=0;phase<2;phase++){\n   while(HAS_SLICE&&SLICE_HEAD<=horizon){\n",
  "   for(int phase=0;phase<2;phase++){\n   bool forceThisCap=false; // only the coincident cap found in this phase\n   while(HAS_SLICE&&SLICE_HEAD<=horizon){\n"
 ],
 [
  "    VRL_MP float contribution=(1.0-acc.a)*sliceOpacity*sc.a;acc=vec4(acc.rgb+sc.rgb*contribution,acc.a+contribution);\n#ifdef VRL_SINGLE_PLAIN_CUT\n",
  "    VRL_MP float contribution=(1.0-acc.a)*sliceOpacity*sc.a;acc=vec4(acc.rgb+sc.rgb*contribution,acc.a+contribution);\n#if defined(VRL_SEGCUT) && !defined(VRL_SINGLE_PLAIN_CUT)\n    // A solid target slice must resolve its coincident cap before saturation\n    // can finish the ray. This is independent of the distance field's jump.\n    if(sliceSegOnly>0.5&&contribution>0.0&&acc.a>ACC_STOP&&capOn!=0){\n     if(capT<0.0&&sgNT>=0.0&&sgNT<=endT&&sliceAt==sgNT){capT=sgNT;capPlane=sgNP;sgNT=-1.0;}\n     if(capT>=0.0&&sliceAt==capT)forceThisCap=true;\n    }\n#endif\n#ifdef VRL_SINGLE_PLAIN_CUT\n"
 ],
 [
  "#if defined(VRL_SEGCUT) && !defined(VRL_SINGLE_PLAIN_CUT)\n   if(capT<0.0||t<capT)break;\n#elif defined(VRL_SEGCUT)\n",
  "#if defined(VRL_SEGCUT) && !defined(VRL_SINGLE_PLAIN_CUT)\n   if(capT<0.0||(t<capT&&!forceThisCap))break;\n#elif defined(VRL_SEGCUT)\n"
 ],
 [
  "  };\n  segCutTick=()=>{\n",
  "  };\n  // A small, dataset-cached occupancy estimate, sampled across the volume.\n  // This only plans which exact distance field we build; it never culls pixels.\n  const anchorStats=new WeakMap();\n  const anchorWeights=(cls,kids)=>{\n   const known=anchorStats.get(cls);\n   if(known?.kids===kids)return known.weights;\n   const weights=[0,0,0,0],voxels=cls.data.length/cls.C,n=Math.min(voxels,2048);\n   for(let i=0;i<n;i++){\n    const phase=((Math.imul(i+1,2654435761)>>>0)&1023)/1024;\n    const v=Math.floor((i+phase)*voxels/n);\n    if(kids?.[2*v+1])continue; // a parent field keeps the children, not their parent mask\n    for(let s=0;s<4;s++){const c=cls.chan[s];if(c>=0&&cls.data[v*cls.C+c]>=128)weights[s]++}\n   }\n   anchorStats.set(cls,{kids,weights});return weights;\n  };\n  segCutTick=()=>{\n"
 ],
 [
  "    const t=comboT,kids=P?.child?.rg||null,slotKeys=gpuSegmentOrder(),slotOf=tg=>tg.kind==='preset'?slotKeys.indexOf(tg.key):-1;\n    let slot=-1;for(const i of ded){const s=slotOf(planes[i].target);if(s>=0&&s<4&&P?.cls&&P.cls.chan[s]>=0&&((vis>>s)&1)){slot=s;break}} // the field's slot (segCutMask): the first shown parent preset with a section of its own; none (only child segments): no field\n    let why='';\n",
  "    const t=comboT,kids=P?.child?.rg||null,slotKeys=gpuSegmentOrder(),slotOf=tg=>tg.kind==='preset'?slotKeys.indexOf(tg.key):-1;\n    let slot=-1,slotMask=0,fieldNote='';\n    for(const i of ded){const s=slotOf(planes[i].target);if(s>=0&&s<4&&P?.cls&&P.cls.chan[s]>=0&&((vis>>s)&1)){if(slot<0)slot=s;slotMask|=1<<s}}\n    let retainedAnchor=false;\n    if(setKey==='C'&&!parts.length&&!cls4On&&!pair?.on&&kids&&(slotMask&(slotMask-1))!==0){\n     const weights=anchorWeights(P.cls,kids);let best=slot;\n     for(let i=0;i<4;i++)if((slotMask&(1<<i))&&weights[i]>weights[best])best=i;\n     if(best!==slot&&weights[best]>=2*Math.max(weights[slot],1)){\n      const old=scS.src;\n      retainedAnchor=old?.slot===best&&old.cls===P.cls&&old.dist===P.dist&&old.kids===kids&&old.dims===t?.dims&&old.rb===t?.rb;\n      // Start the new field only after an exact all-plane program is ready;\n      // otherwise the existing one-plane fallback must keep its first anchor.\n      const vk0=variantKey(),nh=!!hideFreeOf(msets.get(setKey),u,vk0,true);\n      const general=scS.sets.get(segCutProgramKey(setKey,nh,0,false));\n      const normal=scS.sets.get(segCutProgramKey(setKey,false,0,false));\n      if(retainedAnchor||vk0==='combined'&&(general?.compiled.has(vk0)||normal?.compiled.has(vk0)))slot=best;\n     }\n    }\n    // Count and physical plane ownership stay unchanged.\n    let why='';\n"
 ],
 [
  "      else if(!(scS.tex&&scS.texKey===scS.want))why=ja?(scS.upTex?'準備中：場をGPUへ転送中':st==='feeding'?'準備中：場の入力を送っています '+Math.floor(scS.mgr.fed*10)*10+'%':'準備中：場を作っています'):'preparing the field';\n     }\n",
  "      else if(!(scS.tex&&scS.texKey===scS.want))why=ja?(scS.upTex?'準備中：場をGPUへ転送中':st==='feeding'?'準備中：場の入力を送っています '+Math.floor(scS.mgr.fed*10)*10+'%':'準備中：場を作っています'):'preparing the field';\n      // While switching anchors, keep every exact plane on the ordinary\n      // march. An incomplete optional field must not hide a section.\n      if(why&&setKey==='C'){fieldNote=why;why=''}\n     }\n"
 ],
 [
  "      else if(!parts.length&&setKey==='C'&&count===2&&ded.length===2&&!pair?.on&&slot>=0&&\n         slotOf(planes[0].target)===slot&&planes[1].target.kind==='preset'){\n       // C1 -> C: keep the first live parent, deferring only the newly added suffix.\n",
  "      else if(!parts.length&&setKey==='C'&&count===2&&ded.length===2&&!pair?.on&&slot>=0&&\n         (slotOf(planes[0].target)===slot||retainedAnchor)&&planes[1].target.kind==='preset'){\n       // C1 -> C: keep the first live parent, deferring only the newly added suffix.\n"
 ],
 [
  "       if(one?.compiled.has(vk)){\n        scS.ready=one;ded.length=1;u.planeCount.value=1;u.planeCut.value=0;\n       }\n",
  "       if(one?.compiled.has(vk)){\n        scS.ready=one;\n        // The current field can be retained, but it does not match this\n        // fallback's single remaining target. Read the ordinary field instead.\n        if(slot!==slotOf(planes[0].target))fieldNote=why;\n        ded.length=1;u.planeCount.value=1;u.planeCut.value=0;\n       }\n"
 ],
 [
  "     let all=0;for(let s=0;s<4;s++)if(((kidsM>>s)&1)&&childList.every(e=>!(((e.segMask|0)>>s)&1)||own.has(e.key)))all|=1<<s;\n     u.segCutKids.value=kidsM;u.segKidsAll.value=all;u.segCutMask.value=slot>=0?1<<slot:0;u.segCutField.value=slot>=0?scS.tex:dummyEdit;\n     const skip=scS.skip;\n",
  "     let all=0;for(let s=0;s<4;s++)if(((kidsM>>s)&1)&&childList.every(e=>!(((e.segMask|0)>>s)&1)||own.has(e.key)))all|=1<<s;\n     u.segCutKids.value=kidsM;u.segKidsAll.value=all;u.segCutMask.value=slot>=0&&!fieldNote?1<<slot:0;u.segCutField.value=slot>=0&&!fieldNote?scS.tex:dummyEdit;\n     const skip=scS.skip;\n"
 ],
 [
  "    }\n    segCut.status=segCut.active?(ja?'専用断面 '+ded.length+' 枚：対象のセグメントだけを切っています':ded.length+' section(s) with a target: each cuts its own segment only')+(slot>=0&&scS.lastMs>=0?(ja?'（場の作成 ':' (field ')+(scS.lastMs/1000).toFixed(1)+(ja?' 秒）':' s)'):'')+(why?' / '+why:''):why;\n   }\n",
  "    }\n    segCut.status=segCut.active?(ja?'専用断面 '+ded.length+' 枚：対象のセグメントだけを切っています':ded.length+' section(s) with a target: each cuts its own segment only')+(slot>=0&&scS.lastMs>=0?(ja?'（場の作成 ':' (field ')+(scS.lastMs/1000).toFixed(1)+(ja?' 秒）':' s)'):'')+((why||fieldNote)?' / '+(why||fieldNote):''):why;\n   }\n"
 ]
];
const viewer=pin(apply(original(),edits),'9b36ac872500a08dbefc67ec65c5397bdbc6c454');
execFileSync(process.execPath,['--input-type=module','--check'],{input:viewer});
if(mode==='--emit'){
 const nav=apply(read(join(site,'index.html'),'9fc11b8a2e5c311c18d5be79fd5fc1398f4b2b89'),[
  ['href="./1225.html"','href="./1226.html"'],['>1225：比較版を開く</a>','>1226：比較版を開く</a>']]);
 const html=apply(read(join(site,'1225.html'),'fd353c64e211e9ca0b1646fa10740f4b7fdfa3c1'),[
  ['compare-1225','compare-1226',3],['1225：断面表示の比較候補。','1226：断面表示の比較候補。'],['./1224.html','./1225.html'],['1224に戻る','1225に戻る']]);
 const app=replace(read(join(site,'app-compare-1225.js'),'5065fdd43d2eb5b0b866e08c2e2bf92ea6b329f9'),'./vr-view-compare-1225.js?v=compare-1225','./vr-view-compare-1226.js?v=compare-1226');
 execFileSync(process.execPath,['--input-type=module','--check'],{input:app});
 const out=[['1226.html',html],['app-compare-1226.js',app],['vr-view-compare-1226.js',viewer]];
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
 console.log(JSON.stringify(Object.fromEntries([...out,['index.html',nav]].map(([p,b])=>[p,hash(b)]))));
}
