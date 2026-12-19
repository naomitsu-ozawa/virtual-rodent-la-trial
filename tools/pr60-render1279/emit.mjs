import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';

const site=process.argv[2];
assert(process.argv.length===3&&site&&process.env.PR_NUMBER==='60','PR 60 only');
const spec=JSON.parse(readFileSync(new URL('./spec.json',import.meta.url),'utf8'));
assert.equal(spec.comparison,1279);
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const pin=(s,h,key)=>{assert.equal(blob(s),h,key);return s;};
const read=name=>readFileSync(join(site,name),'utf8');
const syntax=src=>execFileSync(process.execPath,['--input-type=module','--check'],{input:src});
const output=new Map();
// Check every deployed dependency and source before doing any writes.
for(const [name,sha] of Object.entries(spec.pinnedDeps))pin(read(name),sha,name);
for(const f of spec.sources){
 const old=pin(read(f.src),f.old,f.src),lines=old.match(/[^\n]*\n|[^\n]+$/g);
 for(const [from,to,text] of [...f.edits].reverse())lines.splice(from,to-from,text);
 const src=pin(lines.join(''),f.new,f.dst);
 if(f.dst.endsWith('.js'))syntax(src);
 assert(!output.has(f.dst),'duplicate output '+f.dst);output.set(f.dst,src);
}
for(const f of spec.added){
 const src=pin(readFileSync(new URL(f.asset,import.meta.url),'utf8'),f.hash,f.dst);
 syntax(src);assert(!output.has(f.dst),'duplicate output '+f.dst);output.set(f.dst,src);
}
assert.equal(output.size,5,'expected exactly five comparison assets');
const index=read('index.html');
const prev=/<a style="color:#cce8ff;margin-right:12px" href="\.\/1278\.html">[^<]*<\/a>/g;
assert.equal([...index.matchAll(prev)].length,1,'expected one 1278 anchor');
assert(!index.includes('./1279.html'),'1279 already linked');
const anchor='<a style="color:#cce8ff;margin-right:12px" href="./1279.html">'+spec.badge+'</a>';
const next=index.replace(prev,old=>anchor+old); // Keep 1278 directly reachable.
for(const [name] of output)assert(!existsSync(join(site,name)),'already exists: '+name);
for(const [name,src] of output)writeFileSync(join(site,name),src,{flag:'wx'});
writeFileSync(join(site,'index.html'),next);
