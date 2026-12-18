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
const old=pin(read('vr-view-compare-1262.js'),spec.old),lines=old.match(/[^\n]*\n|[^\n]+$/g);
for(const [from,to,src] of [...spec.edits].reverse())lines.splice(from,to-from,src);
const viewer=pin(lines.join(''),spec.new);syntax(viewer);
const app=pin(pin(read('app-compare-1262.js'),spec.oldApp).replace('vr-view-compare-1262.js?v=compare-1262','vr-view-compare-1263.js?v=compare-1263'),spec.app);
syntax(app);
const html=pin(pin(read('1262.html'),spec.oldHtml)
 .replace('app-compare-1262.js?v=compare-1262','app-compare-1263.js?v=compare-1263')
 .replace('1262：複数断面の描画・準備の負荷と計測判定を改善。Quest実機は未確認です。','1263：高解像度の専用断面でマスクの重複読み込みを削減。Quest実機は未確認です。'),spec.html);
const index=read('index.html'),anchor=/<a style="color:#cce8ff;margin-right:12px" href="\.\/1262\.html">[^<]*<\/a>/;
assert(anchor.test(index)&&!index.includes('href="./1254.html"'),'expected safe index');
write('vr-view-compare-1263.js',viewer);
write('app-compare-1263.js',app);
write('1263.html',html);
writeFileSync(join(site,'index.html'),index.replace(anchor,'<a style="color:#cce8ff;margin-right:12px" href="./1263.html">1263：高解像度の専用断面を軽量化</a>'));
