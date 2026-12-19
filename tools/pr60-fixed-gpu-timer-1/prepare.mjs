import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [mode, site] = process.argv.slice(2);
assert(mode === '--check' || (mode === '--emit' && site && process.env.PR_NUMBER === '60'));
const id='fixed-gpu-timer-1';
const [htmlName,appName,viewName,logName]=[
  'compare-'+id+'.html','app-compare-'+id+'.js','vr-view-compare-'+id+'.js','vr-part-log-compare-'+id+'.js',
];
const hash=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const pin=(s,sha,name)=>{assert.equal(hash(s),sha,name); return s;};
const input=(p,sha)=>pin(readFileSync(p,'utf8'),sha,p);
const local=p=>readFileSync(new URL('./'+p,import.meta.url),'utf8');
const one=(s,old,next)=>{
  const i=s.indexOf(old);
  assert(i>=0&&s.indexOf(old,i+old.length)<0,'expected one occurrence of: '+old);
  return s.slice(0,i)+next+s.slice(i+old.length);
};
const baseHtml=input('docs/index.html','afb4894c1225f41f8475f323e8ff16b28b73dc62');
const baseApp=input('docs/app.js','b4d023cea6d10134342cc7ee56cb8e81f34ea8fb');
const baseView=input('docs/vr-view.js','d9ccdcc4acdb55633510315d66023df0306fdfd1');
const baseLog=input('docs/vr-part-log.js','5d749e8b748873b6b6a853a66c84071d5ad48f5d');
input('docs/version.js','4dc5cd0bb49b8557d04c614c8f54098be95703a4');
input('docs/version.json','c86ac39381a3ac2e8be6de3252189272711eadd8');
const anchors=JSON.parse(local('candidate-anchors.json'));
assert.deepEqual(Object.keys(anchors),['docs/vr-view.js','docs/vr-part-log.js']);
assert.equal(anchors['docs/vr-view.js'].length,13);
assert.equal(anchors['docs/vr-part-log.js'].length,1);
const apply=(s,p)=>anchors[p].reduce((acc,[a,b])=>one(acc,a,b),s);
const rawView=pin(apply(baseView,'docs/vr-view.js'),'5042a796ab121f2b48c00a9ddf4c35a550cc9dfe','reviewed candidate viewer');
const log=pin(apply(baseLog,'docs/vr-part-log.js'),'fe7b486c8278210df8103e114ef0ed3a5fc313b2','reviewed candidate log');
const view=one(rawView,"from './vr-part-log.js?v=20261215-build9022';","from './"+logName+"?v="+id+"';");
const app=one(baseApp,"import('./vr-view.js?v=20261215-build9022-gpufixes1')","import('./"+viewName+"?v="+id+"')");
const mount='    <div id="app"></div>\n';
const notice='    <aside aria-label="VRL 実験版" style="position:fixed;right:8px;bottom:8px;z-index:2147483647;background:#111;color:#fff;padding:6px 9px;border-radius:5px;font:12px system-ui">実験版：固定画質時のGPU計測を間引く試作（Questでの改善は未確認）。違和感があればVR/ARを終了してください。 <a href="./?preview=gpufixes1&amp;commit=cccb9d56eef57f8db46582380254d422e2057f05" style="color:#afe1ff">通常の #60 に戻る</a></aside>\n';
const html=one(one(one(baseHtml,'data-vrl-preview-edition="gpufixes1"','data-vrl-preview-edition="compare-'+id+'"'),
  'src="./app.js?v=20261215-build9022-gpufixes1"','src="./'+appName+'?v='+id+'"'),mount,mount+notice);
const outputs=[[htmlName,html],[appName,app],[viewName,view],[logName,log]];
const imports=s=>s.split('\n').filter(l=>/^\s*(?:import |export .* from )/.test(l));
assert.deepEqual(imports(rawView),imports(baseView));
assert(!app.includes("import('./vr-view.js")&&!view.includes("from './vr-part-log.js"));
for(const src of [baseHtml,baseApp,baseView,baseLog]) for(const [name] of outputs) assert(!src.includes(name));
const template=(s,k)=>{
  const i=s.indexOf('\x60',s.indexOf('const '+k+'='));
  const j=s.indexOf('\x60;',i+1);
  assert(i>=0&&j>i);
  return s.slice(i,j+1);
};
for(const k of ['vertexShader','fragmentShader','compositeVertex','compositeFragment'])assert.equal(template(view,k),template(baseView,k),k);
const anchor=(href,label)=>'    <a id="vrl-open-comparison" href="./'+href+'" style="position:fixed;right:12px;bottom:12px;z-index:2147483647;background:#13243a;color:#fff;border:1px solid #6c8eb5;border-radius:8px;padding:10px 14px;font:14px system-ui;text-decoration:none">'+label+'</a>\n';
const oldAnchor=anchor('compare-exit-tail-1.html','断面描画の比較版を開く');
const priorHome=pin(one(baseHtml,mount,mount+oldAnchor),'8959891d64460fdab0105cf13968b20f53aec016','previous landing');
const newAnchor=anchor(htmlName,'GPU計測の比較版を開く');
const home=one(priorHome,oldAnchor,newAnchor);
assert.equal(one(home,newAnchor,oldAnchor),priorHome);
assert.equal(one(home,newAnchor,''),baseHtml);
if(mode==='--emit'){
  for(const [name,sha] of [
    [
      "index.html",
      "8959891d64460fdab0105cf13968b20f53aec016"
    ],
    [
      "compare-exit-tail-1.html",
      "b6b90e6fdf62a268c0166aaed74b4a276cfcd0db"
    ],
    [
      "app-compare-exit-tail-1.js",
      "f376f248e5759c338c62791488fdf911bc197f38"
    ],
    [
      "vr-view-compare-exit-tail-1.js",
      "2fa98d25286dfaec2637a99c4b90e7141047502f"
    ],
    [
      "compare-auto-section-window-1.html",
      "fd6885f73d014c82cdc6f156a3bfce0be404c44b"
    ],
    [
      "app-compare-auto-section-window-1.js",
      "4ed15b31465592ad5a10a21ec1363aa9aff67a32"
    ],
    [
      "vr-view-compare-auto-section-window-1.js",
      "0ee987f3fe9ff2495544afd4245f8aba3f7afe18"
    ],
    [
      "vr-auto-quality-compare-auto-section-window-1.js",
      "f8bed09646715930c9cd52012a2492c5004be06a"
    ],
    [
      "compare-gap-index-1.html",
      "f033a0c84dc5f308e2d4e0ee6d50955a5ac48181"
    ],
    [
      "app-compare-gap-index-1.js",
      "811f665032e5045449bec8df8badd0aab6cde4be"
    ],
    [
      "vr-view-compare-gap-index-1.js",
      "e2c4cd457b650d2223b959b6017193dc6235cf1a"
    ],
    [
      "vr-gap-index-compare-gap-index-1.js",
      "2d5da7bc9c7786319c7e17d05c847df605504d4b"
    ]
  ])input(join(site,name),sha);
  for(const [name] of outputs)assert(!existsSync(join(site,name)),'would overwrite '+name);
  for(const [name,bytes] of outputs)writeFileSync(join(site,name),bytes,{flag:'wx'});
  writeFileSync(join(site,'index.html'),home);
}else{
  for(const [,bytes] of outputs.slice(1))execFileSync(process.execPath,['--input-type=module','--check'],{input:bytes});
  const test=local('source-regression.txt');
  assert.equal(hash(test),'c69922b19d30ec4c951b909754ed7f311bd27b5c','reviewed exact source regression');
  // Execute the reviewed hosted V8 harness on emitted viewer bytes; no GPU or package-wide test repeats.
  const result=new Function('return ('+test+');')()(view,baseView,log);
  assert.deepEqual(result,{directGroups:8,lowGroups:8,directPollCalls:7,explicitModes:12,autoFrames:120,autoMatched:59});
  console.log('Fixed sampling regression:',JSON.stringify(result));
}
for(const [name,bytes] of outputs)console.log(hash(bytes),name);
console.log(hash(home),'index.html (existing navigation anchor label/href only)');
