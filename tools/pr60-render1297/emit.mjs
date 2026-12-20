import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
const site=process.argv[2];
assert(process.argv.length===3&&site&&process.env.PR_NUMBER==='60','PR 60 only');
const spec=JSON.parse(readFileSync(new URL('./spec.json',import.meta.url),'utf8'));
assert.equal(spec.comparison,1297);
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const pin=(s,h,key)=>{assert.equal(blob(s),h,key);return s;};
const read=name=>readFileSync(join(site,name),'utf8');
const out=new Map();
for(const [file,hash] of Object.entries(spec.pinnedDeps))pin(read(file),hash,file);
for(const f of spec.sources){
 const old=pin(read(f.src),f.old,f.src),lines=old.match(/[^\n]*\n|[^\n]+$/g);
 for(const [from,to,text] of [...f.edits].reverse())lines.splice(from,to-from,text);
 const src=pin(lines.join(''),f.new,f.dst);
 if(f.dst.endsWith('.js'))execFileSync(process.execPath,['--input-type=module','--check'],{input:src});
 assert(!out.has(f.dst)&&!existsSync(join(site,f.dst)),'preview already exists: '+f.dst);
 out.set(f.dst,src);
}
// The existing build-number selector notices the new number. Nothing here
// modifies any previous version, PR landing, sample catalogue or sample data.
for(const [file,src] of out)writeFileSync(join(site,file),src,{flag:'wx'});
console.log('VRL comparison 1297: one page, reuse same-point slice and guarded march child reads, older editions pinned');
