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
const app=pin(pin(read('app-compare-1263.js'),spec.oldApp).replace('vr-view-compare-1263.js?v=compare-1263','vr-view-compare-1264.js?v=compare-1264'),spec.app);
syntax(app);
const html=pin(pin(read('1263.html'),spec.oldHtml).replace('data-vrl-preview-edition="compare-1262"','data-vrl-preview-edition="compare-1264"')
 .replace('app-compare-1263.js?v=compare-1263','app-compare-1264.js?v=compare-1264')
 .replace('1263：高解像度の専用断面でマスクの重複読み込みを削減。Quest実機は未確認です。','1264：専用断面の表示待ちと切替時の消失を改善。Quest実機は未確認です。'),spec.html);
const index=read('index.html'),anchor=/<a style="color:#cce8ff;margin-right:12px" href="\.\/1263\.html">[^<]*<\/a>/;
assert(anchor.test(index)&&!index.includes('href="./1254.html"'),'expected safe index');
write('app-compare-1264.js',app);
write('1264.html',html);
writeFileSync(join(site,'index.html'),index.replace(anchor,'<a style="color:#cce8ff;margin-right:12px" href="./1264.html">1264：専用断面の表示待ちと切替を改善</a>'));
