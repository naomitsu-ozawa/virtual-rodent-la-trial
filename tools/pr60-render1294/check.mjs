import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
const site=resolve(process.argv[2]);
const shaderGate=process.argv[3]??new URL('../pr60-shader-ci/check.mjs',import.meta.url).pathname;
const read=n=>readFileSync(join(site,n),'utf8');
const spec=JSON.parse(readFileSync(new URL('./spec.json',import.meta.url),'utf8'));
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
assert.equal(spec.comparison,1294);
for(const [n,h] of Object.entries(spec.pinnedDeps))assert.equal(blob(read(n)),h,n);
for(const row of spec.sources)assert.equal(blob(read(row.dst)),row.new,row.dst);
assert.deepEqual(spec.sources.map(x=>x.dst),['1294.html','app-compare-1294.js','vr-view-compare-1294.js']);
const html=read('1294.html'),app=read('app-compare-1294.js'),old=read('vr-view-compare-1293.js'),now=read('vr-view-compare-1294.js');
assert(html.includes('data-vrl-preview-edition="compare-1294"'));
assert(html.includes('<strong>1294 比較版</strong>'));
assert(!html.includes('1294.html?')&&!html.includes('vrl-mode-'));
assert.equal((html.match(/<script type="module"/g)||[]).length,1);
assert(html.includes('<script type="module" src="./app-compare-1294.js?v=compare-1294"></script>'));
assert.equal(app.replace("vr-view-compare-1294.js?v=compare-1294","vr-view-compare-1293.js?v=compare-1293"),read('app-compare-1293.js'),'app changed outside its new module path');
assert.notEqual(old,now,'no product fix emitted');
const start=(s,n)=>{const i=s.indexOf(n);assert(i>0,n);return i;};
const h0='  const sectionUploadQueue=',h1='  // The receipt belongs to one native allocation and one queue entry.';
const end='      // One retry per exact mask and source';
assert.equal(now.slice(0,start(now,h1)),old.slice(0,start(old,h0)),'viewer changed before the exact section-transfer scope');
assert.equal(now.slice(start(now,end)),old.slice(start(old,end)),'viewer changed after the exact section-transfer scope');

const imports=s=>[...s.matchAll(/^import .*$/gm)].map(a=>a[0]);
assert.deepEqual(imports(now),imports(old),'1293 field/worker/dependency modules must be reused exactly');
function range(x,a,b){const i=x.indexOf(a),j=x.indexOf(b,i+a.length);assert(i>=0&&j>i,a);return x.slice(i,j);}
assert.equal(range(now,'const fragmentShader=','// brick min/max in HU'),range(old,'const fragmentShader=','// brick min/max in HU'),'full fragment template byte pin');
const block=range(app,'{const vrModule=','const xrShow=').slice(1).replaceAll('import(','load(');
assert(!block.includes('location.')&&!block.includes('URLSearchParams'));
for(const search of ['', '?trial=initial-section', '?trial=upload-resume', '?trial=a&trial=b']){
 const events=new Map(),loads=[];
 const document={addEventListener:(x,h)=>events.set(x,h)};
 Function('location','load','document','runEventPrepare','startVrSample',block)({search},x=>{loads.push(x);return x},document,z=>z.getVr(),()=>{});
 assert.deepEqual(loads,[]);
 const ev={detail:{}},url='./vr-view-compare-1294.js?v=compare-1294';
 events.get('vrl-vr-module')(ev);assert.equal(ev.detail.done,url);
 events.get('vrl-event-prepare')(ev);assert.equal(ev.detail.done,url);
 assert.deepEqual(loads,[url,url]);
}
// Exercise the upstream live getSources/cases parser. Identical generated
// sources/defines and shared version-pinned dependencies mean the exact
// already compiled 1293 programs are also what 1294 will submit.
const upstream=readFileSync(shaderGate,'utf8'),i=upstream.indexOf('// Check the shader'),j=upstream.indexOf('const glslang =',i);
assert(i>=0&&j>i&&upstream.slice(i,j).includes('const current = await getSources(edition)'),'upstream shader harness interfaces changed');
const run=Function('assert','readFileSync','join','process','return (async()=>{'+upstream.slice(i,j)+';return {cases,current,baseline};})()');
const r=await run(assert,readFileSync,join,{argv:['node','shader-proof',site,'1294','1293']});
assert.equal(r.current.vertex,r.baseline.vertex,'emitted vertex template changed');
assert.equal(r.current.box,r.baseline.box,'emitted CLSBOX transform changed');
const a=r.cases(r.current),b=r.cases(r.baseline);
assert.equal(a.length,348);assert.deepEqual(a,b,'actual material layout, defines or fragment source changed');
console.log(JSON.stringify({oldAssetPins:Object.keys(spec.pinnedDeps).length,actualFactoryProgramsIdentical:a.length,ordinaryEntries:4,workerModuleChanged:false}));
