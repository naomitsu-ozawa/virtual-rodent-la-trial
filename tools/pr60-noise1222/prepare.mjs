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
const e=JSON.parse(readFileSync(new URL('./edits.json',import.meta.url),'utf8'));
const c=json('tools/pr60-canonical1218/spec.json'),hz=json('tools/pr60-hz1219/edits.json'),g=json('tools/pr60-grab1220/edits.json'),fr=json('tools/pr60-frame1221/edits.json');
const baseView=pin([c.viewer,hz,g.hover,g.grab,fr].reduce(apply,read('docs/vr-view.js','d9ccdcc4acdb55633510315d66023df0306fdfd1')),e.viewer.base);
const viewer=pin(apply(baseView,e.viewer.replacements),e.viewer.candidate);
let baseApp=replace(replace(read('docs/app.js','b4d023cea6d10134342cc7ee56cb8e81f34ea8fb'),'./event-mode-ui.js?v=20261215-build9022','./event-mode-ui-compare-1218.js?v=compare-1218'),'./vr-view.js?v=20261215-build9022-gpufixes1','./vr-view-compare-1221.js?v=compare-1221');
baseApp=pin(replace(baseApp,'await m.startVrView({language:currentLanguage,mode,','await m.startVrView({language:currentLanguage,mode,rate90to72:true,'),e.app.base);
const app=replace(pin(apply(baseApp,e.app.replacements),e.app.candidate),'./vr-view-compare-1221.js?v=compare-1221','./vr-view-compare-1222.js?v=compare-1222');
const mount='    <div id="app"></div>\n';
const badge='    <aside aria-label="VRL 診断版" style="position:fixed;right:8px;bottom:8px;z-index:2147483647;background:#111;color:#fff;padding:6px 9px;border-radius:5px;font:12px system-ui">1222：ノイズ診断ログ版。ノイズや不快感が出たらVR/ARを終了してください。 <a href="./1221.html" style="color:#afe1ff">1221に戻る</a></aside>\n';
const html=replace(replace(replace(read('docs/index.html','afb4894c1225f41f8475f323e8ff16b28b73dc62'),'data-vrl-preview-edition="gpufixes1"','data-vrl-preview-edition="compare-1222"'),'src="./app.js?v=20261215-build9022-gpufixes1"','src="./app-compare-1222.js?v=compare-1222"'),mount,mount+badge);
const out=[['1222.html',html],['app-compare-1222.js',app],['vr-view-compare-1222.js',viewer]];
if(mode==='--check'){
 for(const [,s] of out.slice(1))execFileSync(process.execPath,['--input-type=module','--check'],{input:s});
}else{
 const oldNav=read(join(site,'index.html'),'72b82b786fbe923332e3fc3395d3d46208973552');
 read(join(site,'1221.html'),'e750ec6844c57c14c6206695093989f0cdd27ae9');
 read(join(site,'vr-view-compare-1221.js'),e.viewer.base);read(join(site,'app-compare-1221.js'),e.app.base);
 read(join(site,'event-mode-ui-compare-1218.js'),'25d1979b37d6ce9629278948424fe1591ae9a1c3');
 const nav=replace(replace(oldNav,'href="./1221.html"','href="./1222.html"'),'>断面枠の比較版を開く</a>','>ノイズ診断ログ版を開く</a>');
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
}
console.log(JSON.stringify(Object.fromEntries(out.map(([p,b])=>[p,hash(b)]))));
