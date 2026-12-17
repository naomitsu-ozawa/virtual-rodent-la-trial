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
const replace=(s,a,b)=>{assert.equal(s.split(a).length,2,'invalid anchor '+a.slice(0,70));return s.replace(a,()=>b)};
const apply=(s,edits)=>edits.reduce((x,[y,z])=>replace(x,y,z),s);
const canonical=JSON.parse(readFileSync('tools/pr60-canonical1218/spec.json','utf8'));
const edits=JSON.parse(readFileSync(new URL('./edits.json',import.meta.url),'utf8'));
const baseView=pin(apply(read('docs/vr-view.js','d9ccdcc4acdb55633510315d66023df0306fdfd1'),canonical.viewer),'72055488b5c2b9720d0d295676ed8a037cb566f4');
const viewer=pin(apply(baseView,edits),'73354fd48859955890ae81ca4130c6cf8b41acdd');
const baseApp=read('docs/app.js','b4d023cea6d10134342cc7ee56cb8e81f34ea8fb');
let app=replace(replace(baseApp,'./event-mode-ui.js?v=20261215-build9022','./event-mode-ui-compare-1218.js?v=compare-1218'),'./vr-view.js?v=20261215-build9022-gpufixes1','./vr-view-compare-1219.js?v=compare-1219');
app=replace(app,'await m.startVrView({language:currentLanguage,mode,','await m.startVrView({language:currentLanguage,mode,rate90to72:true,');
const mount='    <div id="app"></div>\n';
const badge='    <aside aria-label="VRL 比較版" style="position:fixed;right:8px;bottom:8px;z-index:2147483647;background:#111;color:#fff;padding:6px 9px;border-radius:5px;font:12px system-ui">1219：固定画質で90→72 Hzを試す版。両方に対応する場合のみ。暗転・不快感があれば中止。 <a href="./1218.html" style="color:#afe1ff">1218に戻る</a></aside>\n';
const html=replace(replace(replace(read('docs/index.html','afb4894c1225f41f8475f323e8ff16b28b73dc62'),'data-vrl-preview-edition="gpufixes1"','data-vrl-preview-edition="compare-1219"'),'src="./app.js?v=20261215-build9022-gpufixes1"','src="./app-compare-1219.js?v=compare-1219"'),mount,mount+badge);
const out=[['1219.html',html],['app-compare-1219.js',app],['vr-view-compare-1219.js',viewer]];
if(mode==='--check'){
 for(const [,s] of out.slice(1))execFileSync(process.execPath,['--input-type=module','--check'],{input:s});
}else{
 const oldNav=read(join(site,'index.html'),'7c2606aed6cabf4ef7fe93d3eceb52d677f7cc00');
 read(join(site,'1218.html'),'6c2102896ea2dad3b8a650ef4093c64da9dc4fc6');
 read(join(site,'vr-view-compare-1218.js'),'72055488b5c2b9720d0d295676ed8a037cb566f4');
 read(join(site,'event-mode-ui-compare-1218.js'),'25d1979b37d6ce9629278948424fe1591ae9a1c3');
 read(join(site,'event-launcher-compare-1218.js'),'3fc0766d0119ce99ff19573a1785d087decc3c29');
 const nav=replace(replace(oldNav,'href="./1218.html"','href="./1219.html"'),'>画質を維持した比較版を開く</a>','>90→72 Hzの比較版を開く</a>');
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
}
console.log(JSON.stringify(Object.fromEntries(out.map(([p,b])=>[p,hash(b)]))));
