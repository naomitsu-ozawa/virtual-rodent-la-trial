import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
const site=process.argv[2];
assert(site&&process.env.PR_NUMBER==='60','PR 60 only');
const spec=JSON.parse(readFileSync(new URL('./spec.json',import.meta.url),'utf8'));
const hash=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const pin=(s,h)=>{assert.equal(hash(s),h);return s};
const read=name=>readFileSync(join(site,name),'utf8');
const write=(name,body)=>writeFileSync(join(site,name),body,{flag:'wx'});
const old=pin(read('vr-view-compare-1258.js'),spec.orig);
const lines=old.match(/[^\n]*\n|[^\n]+$/g);
for(const [from,to,src] of [...spec.edits].reverse())lines.splice(from,to-from,src);
const view=pin(lines.join(''),spec.viewHash);
const app=pin(pin(read('app-compare-1258.js'),spec.oldApp)
 .replace('vr-view-compare-1258.js?v=compare-1258','vr-view-compare-1260.js?v=compare-1260'),spec.appHash);
for(const source of [app,view])execFileSync(process.execPath,['--input-type=module','--check'],{input:source});
const index=read('index.html'),anchor=/<a style="color:#cce8ff" href="\.\/1258\.html">[^<]*<\/a>/;
assert(anchor.test(index)&&!index.includes('href="./1254.html"'),'expected safe index');
write('vr-view-compare-1260.js',view);
execFileSync(process.execPath,[new URL('./bench.test.mjs',import.meta.url).pathname,join(site,'vr-view-compare-1260.js')],{stdio:'inherit'});
write('app-compare-1260.js',app);
write('1260.html',pin(spec.html,spec.htmlHash));
// Keep the 1258 marker for historical access, and the version selector's
// own marker contract. Do not replace any old version or make this main.
writeFileSync(join(site,'index.html'),index.replace(anchor,m=>'<a style="color:#cce8ff;margin-right:12px" href="./1260.html">1260：断面表示・負荷計測（Quest未確認）</a>'+m));
