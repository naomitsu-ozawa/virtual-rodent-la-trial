import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const [mode,site]=process.argv.slice(2);
assert(mode==='--check'||(mode==='--emit'&&site&&process.env.PR_NUMBER==='60'));
const spec=JSON.parse(readFileSync(new URL('./spec.json',import.meta.url),'utf8'));
const hash=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const pin=(s,h,p)=>{assert.equal(hash(s),h,p);return s};
const read=(p,h)=>pin(readFileSync(p,'utf8'),h,p);
const replace=(s,a,b)=>{assert.equal(s.split(a).length,2,'ambiguous or absent anchor '+a.slice(0,70));return s.replace(a,()=>b)};
const apply=(s,a)=>a.reduce((x,[y,z])=>replace(x,y,z),s);
const [baseHtml,baseApp,baseView,baseMode,baseLauncher]=['index.html','app.js','vr-view.js','event-mode-ui.js','event-launcher.js'].map((p,i)=>read(join('docs',p),spec.bases[i]));
const id='1218',viewName='vr-view-compare-'+id+'.js',appName='app-compare-'+id+'.js',modeName='event-mode-ui-compare-'+id+'.js',launcherName='event-launcher-compare-'+id+'.js',htmlName=id+'.html';
const url=n=>'./'+n+'?v=compare-'+id;
const viewer=pin(apply(baseView,spec.viewer),'72055488b5c2b9720d0d295676ed8a037cb566f4','quality-preserving resident reuse');
const launcher=pin(apply(baseLauncher,spec.launcher),'3fc0766d0119ce99ff19573a1785d087decc3c29','early progress reporter');
const app=replace(replace(baseApp,'./event-mode-ui.js?v=20261215-build9022',url(modeName)),'./vr-view.js?v=20261215-build9022-gpufixes1',url(viewName));
const eventMode=replace(baseMode,'./event-launcher.js?v=20261215-build9022',url(launcherName));
const mount='    <div id="app"></div>\n';
const badge='    <aside aria-label="VRL 比較版" style="position:fixed;right:8px;bottom:8px;z-index:2147483647;background:#111;color:#fff;padding:6px 9px;border-radius:5px;font:12px system-ui">1218：早い進捗表示と、同じ断面の再転送削減。Questでの明滅解消は未確認。 <a href="./" style="color:#afe1ff">通常版に戻る</a></aside>\n';
const html=replace(replace(replace(baseHtml,'data-vrl-preview-edition="gpufixes1"','data-vrl-preview-edition="compare-'+id+'"'),'src="./app.js?v=20261215-build9022-gpufixes1"','src="'+url(appName)+'"'),mount,mount+badge);
const outputs=[[htmlName,html],[appName,app],[viewName,viewer],[modeName,eventMode],[launcherName,launcher]];
if(mode==='--check'){
 for(const [,s] of outputs.slice(1))execFileSync(process.execPath,['--input-type=module','--check'],{input:s});
}else{
 read(join(site,'1217.html'),spec.previous.old);
 read(join(site,'app.js'),spec.bases[1]);read(join(site,'vr-view.js'),spec.bases[2]);read(join(site,'event-launcher.js'),spec.bases[4]);
 const oldHome=read(join(site,'index.html'),spec.previous.nav);
 const newHome=replace(replace(oldHome,'href="./compare-morning-combined-1.html"','href="./1218.html"'),'>今日の統合版を開く</a>','>画質を維持した比較版を開く</a>');
 for(const [p,b] of outputs)writeFileSync(join(site,p),b,{flag:'wx'});
 writeFileSync(join(site,'index.html'),newHome);
}
console.log(JSON.stringify(Object.fromEntries(outputs.map(([p,b])=>[p,hash(b)]))));
