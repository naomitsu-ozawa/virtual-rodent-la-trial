import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

const siteArg=process.argv[2];assert(siteArg,'usage: check.mjs SITE [--glslang]');
const site=resolve(siteArg),read=n=>readFileSync(join(site,n),'utf8');
const spec=JSON.parse(readFileSync(new URL('./spec.json',import.meta.url),'utf8'));
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
for(const [n,h] of Object.entries(spec.pinnedDeps))assert.equal(blob(read(n)),h,n);
for(const row of spec.sources)assert.equal(blob(read(row.dst)),row.new,row.dst);
const stock=read('vr-view-compare-1292.js'),combined=read('vr-view-compare-1293.js');
const field=read('vr-segcut-field-compare-1293-resume.js'),combo=read('vr-combo-rebuild-compare-1293-resume.js');
const app=read('app-compare-1293.js'),html=read('1293.html');
const st=s=>s.indexOf('const fragmentShader='),en=s=>s.indexOf('// brick min/max in HU',st(s));
assert(st(stock)>0&&en(stock)>st(stock)&&st(combined)>0&&en(combined)>st(combined));
const splice=(host,shader)=>host.slice(0,st(host))+shader.slice(st(shader),en(shader))+host.slice(en(host));
const steady=splice(stock,combined);
assert.notEqual(steady,stock,'steady shader not changed');
assert.equal(blob(steady),spec.referenceSteady,'combined shader differs from separately verified lean-one');
const measuredClamp=` vec3 at=clamp(tc,vec3(0.0),vec3(0.999999));
 vec4 q=texture(clsTex,at);
#ifdef VRL_CLS4
 q.a=texture(cls4Tex,at).r;`;
const releaseClamp=` vec4 q=texture(clsTex,clamp(tc,vec3(0.0),vec3(0.999999)));
#ifdef VRL_CLS4
 q.a=texture(cls4Tex,clamp(tc,vec3(0.0),vec3(0.999999))).r;`;
assert.equal(steady.split(releaseClamp).length,2,'only the known two rewritten sampling sites');
assert.equal(blob(steady.replace(releaseClamp,measuredClamp)),spec.reviewedSteady,'release shader differs from reviewed trial beyond the exact CLSBOX spelling');

const unroute=x=>x.replaceAll(/(vr-(?:segcut-field|combo-rebuild)-compare-)1293-resume\.js\?v=compare-1293-resume/g,(_,prefix)=>prefix+'1290.js?v=compare-1290');
const unrolled=unroute(splice(combined,stock)),q=s=>s.indexOf('  const sectionUploadQueue=');
assert.equal(unrolled.slice(0,q(unrolled)),stock.slice(0,q(stock)),'resume shaders, layout selection and startup changed');
assert.equal(blob(unrolled),spec.referenceResume,'emitted resume differs from the approved narrow + busy add-on');
assert.equal(unroute(combo),read('vr-combo-rebuild-compare-1290.js'),'worker source unchanged except import');
for(const viewer of [combined,combo])assert.equal([...viewer.matchAll(/from '\.\/(vr-segcut-field-compare-1293-resume\.js\?v=compare-1293-resume)'/g)].length,1,'qualify both imports with exactly the same tested URL');
assert(combined.includes("from './vr-combo-rebuild-compare-1293-resume.js?v=compare-1293-resume'"));
assert(combined.includes('resumeSegCutUpload')&&combined.includes('laterOpaqueParentOnly'),'both improvements must be active in the only viewer');
const where=field.indexOf('    resumeUpload() {'),until=field.indexOf('    request(mask) {',where);
assert(where>0&&until>where);
assert.equal(field.slice(0,where)+field.slice(until),read('vr-segcut-field-compare-1290.js'),'section field or Worker math changed');

function block(s,a,b){const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert(x>=0&&y>x,a);return s.slice(x,y)}
const act=block(app,'{const vrModule=','const xrShow=').slice(1).replaceAll('import(','load(');
const url='./vr-view-compare-1293.js?v=compare-1293';
const cases=['','?trial=','?trial=initial-section','?trial=child-look','?trial=steady-draw','?trial=upload-resume','?trial=steady-draw&trial=upload-resume','?trial=upload-resume&trial=steady-draw','?trial=steady-draw&trial=steady-draw','?trial=&trial=upload-resume','?trial=steady-draw%2Cupload-resume','?trial=STEADY-DRAW','?trial=steady-draw&other=1','?other=upload-resume'];
assert(!act.includes('location.')&&!act.includes('URLSearchParams'),'no viewer mode switch remains');
for(const search of cases){
 const events=new Map(),calls=[];
 const document={addEventListener:(x,h)=>events.set(x,h)};
 const exec=Function('location','load','document','runEventPrepare','startVrSample',act);
 exec({search},x=>{calls.push(x);return x},document,z=>z.getVr(),()=>{});
 assert.deepEqual(calls,[],'viewer imported eagerly');
 const ev={detail:{}};
 events.get('vrl-vr-module')(ev);assert.deepEqual(calls,[url],search);
 assert.equal(ev.detail.done,url,search);
 events.get('vrl-event-prepare')(ev);assert.equal(ev.detail.done,url,search);
 assert.deepEqual(calls,[url,url],search+' cache/example path selected a different module');
}
assert(html.includes('id="vrl-matched-control" href="./1292.html?trial=initial-section"'));
assert(!html.includes('vrl-mode-')&&!html.includes('1293.html?trial='));
assert.equal((html.match(/href="\.\/1292\.html\?trial=initial-section"/g)||[]).length,1);
assert.equal((html.match(/<script type="module"/g)||[]).length,1);
assert(html.includes('<script type="module" src="./app-compare-1293.js?v=compare-1293"></script>'));

const protectedCases=[],changed=[];
for(const precision of ['highp','mediump'])
 for(const set of ['-','R','C','RC'])
  for(const route of ['ordinary','part','box','section','section-part',...(set==='-'?[]:['hidefree','box-hidefree','section-hidefree'])])
   for(const shape of ['full','full4','combined','combined4','noEvents','noEvents4']) {
    const n=[precision,set,route,shape].join('/');
    if((set==='C'||set==='RC')&&route==='section-hidefree'&&shape.startsWith('combined'))changed.push(n);
    else protectedCases.push(n);
   }
assert.equal(protectedCases.length,340);
assert.equal(changed.length,8);
if(process.argv.includes('--glslang')){
 const checker=new URL('../pr60-shader-ci/check.mjs',import.meta.url);
 assert(existsSync(checker),'existing preview shader gate missing');
 const r=spawnSync(process.execPath,[checker.pathname,site,'1293','1292',...protectedCases],{stdio:'inherit'});
 assert.equal(r.status,0,'emitted steady preview shader compile/scope failed');
}
console.log(JSON.stringify({scope:'one emitted real entry; both improvements active and exact compositional controls; old asset hash pins',routes:cases.length,priorAssets:Object.keys(spec.pinnedDeps).length,protectedFactoryKeys:340,intendedFactoryKeys:8,linkedInThisRun:process.argv.includes('--glslang')}));
