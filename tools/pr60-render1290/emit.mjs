import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';

const site=process.argv[2];
assert(process.argv.length===3&&site&&process.env.PR_NUMBER==='60','PR 60 only');
const spec=JSON.parse(readFileSync(new URL('./spec.json',import.meta.url),'utf8'));
assert.equal(spec.comparison,1290);
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const pin=(s,h,key)=>{assert.equal(blob(s),h,key);return s;};
const read=name=>readFileSync(join(site,name),'utf8');
const outputs=new Map();
for(const [name,sha] of Object.entries(spec.pinnedDeps))pin(read(name),sha,name);
for(const f of spec.sources){
 const old=pin(read(f.src),f.old,f.src),lines=old.match(/[^\n]*\n|[^\n]+$/g);
 for(const [from,to,txt] of [...f.edits].reverse())lines.splice(from,to-from,txt);
 const src=pin(lines.join(''),f.new,f.dst);
 if(f.dst.endsWith('.js'))execFileSync(process.execPath,['--input-type=module','--check'],{input:src});
 assert(!outputs.has(f.dst));outputs.set(f.dst,src);
}
assert.equal(outputs.size,spec.sources.length);
const index=read('index.html');
const prior=/<a style="color:#cce8ff;margin-right:12px" href="\.\/1289\.html">[^<]*<\/a>/g;
assert.equal([...index.matchAll(prior)].length,1,'expected 1289 anchor');
assert.equal(index.split('href="./1278.html"').length,2,'expected 1278 anchor retained');
assert(!index.includes('./1290.html'),'1290 already linked');
const anchor='<a style="color:#cce8ff;margin-right:12px" href="./1290.html">'+spec.badge+'</a>';
for(const [name] of outputs)assert(!existsSync(join(site,name)),'already exists: '+name);
for(const [name,src] of outputs)writeFileSync(join(site,name),src,{flag:'wx'});
writeFileSync(join(site,'index.html'),index.replace(prior,old=>anchor+old));
