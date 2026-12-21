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
const syntax=source=>execFileSync(process.execPath,['--input-type=module','--check'],{input:source});
for(const x of spec.sources){
 const old=pin(read(x.src),x.old),lines=old.match(/[^\n]*\n|[^\n]+$/g);
 for(const [from,to,src] of [...x.edits].reverse())lines.splice(from,to-from,src);
 const body=pin(lines.join(''),x.new);syntax(body);write(x.dst,body);
}
const app=pin(pin(read('app-compare-1261.js'),spec.oldApp).replace('vr-view-compare-1261.js?v=compare-1261','vr-view-compare-1262.js?v=compare-1262'),spec.app);
syntax(app);
execFileSync(process.execPath,[new URL('./bench.test.mjs',import.meta.url).pathname,join(site,'vr-view-compare-1262.js')],{stdio:'inherit'});
execFileSync(process.execPath,[new URL('./worker.test.mjs',import.meta.url).pathname,site],{stdio:'inherit'});
const index=read('index.html'),anchor=/<a style="color:#cce8ff;margin-right:12px" href="\.\/1261\.html">[^<]*<\/a>/;
assert(anchor.test(index)&&!index.includes('href="./1254.html"'),'expected safe index');
write('app-compare-1262.js',app);
write('1262.html',pin(spec.html,spec.htmlHash));
writeFileSync(join(site,'index.html'),index.replace(anchor,'<a style="color:#cce8ff;margin-right:12px" href="./1262.html">1262：複数断面の負荷削減と計測の修正</a>'));
