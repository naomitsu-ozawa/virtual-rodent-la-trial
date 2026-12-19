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
const syntax=src=>execFileSync(process.execPath,['--input-type=module','--check'],{input:src});
for(const x of spec.sources){
 const old=pin(read(x.src),x.old),lines=old.match(/[^\n]*\n|[^\n]+$/g);
 for(const [from,to,src] of [...x.edits].reverse())lines.splice(from,to-from,src);
 const body=pin(lines.join(''),x.new);syntax(body);write(x.dst,body);
}
execFileSync(process.execPath,[new URL('./grid-test.mjs',import.meta.url).pathname,site],{stdio:'inherit'});
execFileSync(process.execPath,[new URL('./site-test.mjs',import.meta.url).pathname,site],{stdio:'inherit'});
execFileSync(process.execPath,[new URL('./retry-paired.mjs',import.meta.url).pathname,site],{stdio:'inherit'});
const app=pin(pin(read('app-compare-1270.js'),spec.oldApp).replace('vr-view-compare-1270.js?v=compare-1270','vr-view-compare-1271.js?v=compare-1271'),spec.app);
syntax(app);
const html=pin(pin(read('1270.html'),spec.oldHtml).replaceAll('compare-1270','compare-1271')
 .replace('1270：意図しない高精細描画を防ぎ、断面の再試行を制限。Quest実機は未確認です。',spec.badge+'。Quest実機は未確認です。'),spec.html);
const index=read('index.html'),anchor=/<a style="color:#cce8ff;margin-right:12px" href="\.\/1270\.html">[^<]*<\/a>/;
assert(anchor.test(index),'expected 1270 link');
write('app-compare-1271.js',app);
write('1271.html',html);
writeFileSync(join(site,'index.html'),index.replace(anchor,'<a style="color:#cce8ff;margin-right:12px" href="./1271.html">'+spec.badge+'</a>'));
