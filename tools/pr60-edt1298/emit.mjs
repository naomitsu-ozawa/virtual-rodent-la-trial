import assert from 'node:assert/strict';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
const [site]=process.argv.slice(2);
assert(process.argv.length===3&&site&&process.env.PR_NUMBER==='60','PR 60 only');
const spec=JSON.parse(readFileSync(new URL('./spec.json',import.meta.url),'utf8'));
assert.equal(spec.comparison,1298);
assert.equal(spec.basis,1297);
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const read=n=>readFileSync(join(site,n),'utf8'),out=new Map();
for(const [f,h]of Object.entries(spec.pinnedDeps))assert.equal(blob(read(f)),h,'unexpected old preview asset: '+f);
for(const row of spec.sources){
 const old=read(row.src);assert.equal(blob(old),row.old,row.src);
 const lines=old.match(/[^\n]*\n|[^\n]+$/g);
 for(const [a,b,t]of [...row.edits].reverse())lines.splice(a,b-a,t);
 const next=lines.join('');assert.equal(blob(next),row.new,row.dst);
 assert(!out.has(row.dst)&&!existsSync(join(site,row.dst)),'existing preview path: '+row.dst);
 if(row.dst.endsWith('.js'))execFileSync(process.execPath,['--input-type=module','--check'],{input:next});
 out.set(row.dst,next);
}
for(const [n,s]of out)writeFileSync(join(site,n),s,{flag:'wx'});
console.log('VRL comparison 1298: exact section distance CPU only; prior editions intact');
