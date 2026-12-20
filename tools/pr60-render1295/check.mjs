import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';

const [dir,...args]=process.argv.slice(2);
const shaderGate=args.find(x=>!x.startsWith('--'))??new URL('../pr60-shader-ci/check.mjs',import.meta.url).pathname;
assert(dir&&args.every(x=>!x.startsWith('--')||x==='--glslang'||x==='--source'));
const site=resolve(dir);
const read=n=>readFileSync(join(site,n),'utf8');
const spec=JSON.parse(readFileSync(new URL('./spec.json',import.meta.url),'utf8'));
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
assert.equal(spec.comparison,1295);
for(const [n,h] of Object.entries(spec.pinnedDeps))assert.equal(blob(read(n)),h,n);
for(const row of spec.sources)assert.equal(blob(read(row.dst)),row.new,row.dst);
assert.deepEqual(spec.sources.map(x=>x.dst),['1295.html','app-compare-1295.js','vr-view-compare-1295.js']);
const h=read('1295.html'),app=read('app-compare-1295.js'),old=read('vr-view-compare-1294.js'),now=read('vr-view-compare-1295.js');
assert.equal(blob(old),'6a8ae9bda80e4da5ea911fbd2a8fcc30fdd290c3');
assert.equal(blob(now),'0ba5168cfdb041547bfa968488e44f5091ca4298');
assert.equal(h.replace(/1295/g,'1294'),read('1294.html'),'HTML changed beyond identity and import path');
assert.equal((h.match(/<script type="module"/g)||[]).length,1);
assert(h.includes('<script type="module" src="./app-compare-1295.js?v=compare-1295"></script>'));
assert.equal(app.replace('vr-view-compare-1295.js?v=compare-1295','vr-view-compare-1294.js?v=compare-1294'),read('app-compare-1294.js'),'app changed beyond import path');

const range=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert(i>=0&&j>i,a);return s.slice(i,j);};
const fragment=s=>{const i=s.indexOf('const fragmentShader=');assert(i>0);const j=s.indexOf('\x60;',i);assert(j>i);return s.slice(0,i)+s.slice(j+2);};
assert.equal(fragment(now),fragment(old),'viewer changed outside fragment shader');
const block=range(app,'{const vrModule=','const xrShow=').slice(1).replaceAll('import(','load(');
assert(!block.includes('location.')&&!block.includes('URLSearchParams'));
for(const search of ['', '?trial=initial-section', '?trial=off', '?trial=x&trial=y']){
  const events=new Map(),loads=[],document={addEventListener:(x,f)=>events.set(x,f)};
  Function('location','load','document','runEventPrepare','startVrSample',block)({search},x=>{loads.push(x);return x},document,x=>x.getVr(),()=>{});
  const url='./vr-view-compare-1295.js?v=compare-1295';
  assert.deepEqual(loads,[]);
  for(const e of ['vrl-vr-module','vrl-event-prepare']){
    const ev={detail:{}};events.get(e)(ev);assert.equal(ev.detail.done,url);
  }
  assert.deepEqual(loads,[url,url]);
}
const check=readFileSync(shaderGate,'utf8'),i=check.indexOf('// Check the shader'),j=check.indexOf('const glslang =',i);
assert(i>=0&&j>i&&check.slice(i,j).includes('const current = await getSources(edition)'),'upstream material harness interface changed');
const run=Function('assert','readFileSync','join','process','return (async()=>{'+check.slice(i,j)+';return {cases,current,baseline,header,vPrefix,defines};})()');
const r=await run(assert,readFileSync,join,{argv:['node','shader-proof',site,'1295','1294']});
assert.equal(r.current.vertex,r.baseline.vertex,'vertex changed');
const a=r.cases(r.current),b=r.cases(r.baseline);
assert.equal(a.length,348);
assert.equal(a.length,b.length);

// gcc/cpp is on the hosted Linux runner. Ignore formatting but never
// discard GLSL tokens. Definitions are supplied by the main material gate.
const pp=s=>{
  const w=spawnSync('cpp',['-P','-undef','-nostdinc','-x','c','-'],{input:s,encoding:'utf8',maxBuffer:8e6,timeout:30000});
  assert.equal(w.status,0,w.error??w.stderr);
  return w.stdout.match(/[a-zA-Z_]\w*|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[^\s]/g)?.join(' ');
};
const changed=[];
for(let k=0;k<a.length;k++){
  const [n,d,f]=a[k],[m,e,g]=b[k];
  assert.equal(n,m);
  assert.deepEqual(d,e,'defines changed: '+n);
  const prefix=r.defines(d);
  if(pp(prefix+f)!==pp(prefix+g))
    changed.push([n,r.header+prefix+r.vPrefix+r.current.vertex,r.header+prefix+f]);
}
assert.deepEqual(changed.map(x=>x[0]),spec.changedFactoryKeys,'unexpected material reach');
if(args.includes('--glslang')){
  const dir=mkdtempSync(join(tmpdir(),'vrl1295-gl-'));
  try{
    for(const [name,vert,frag] of changed){
      const files=[join(dir,'trial.vert'),join(dir,'trial.frag')];
      writeFileSync(files[0],vert);writeFileSync(files[1],frag);
      const g=spawnSync(process.env.GLSLANG_VALIDATOR??'glslangValidator',['-l',...files],{encoding:'utf8',maxBuffer:8e6,timeout:30000});
      assert.equal(g.status,0,name+': '+(g.error??'')+'\n'+g.stdout+'\n'+g.stderr);
    }
  }finally{rmSync(dir,{recursive:true,force:true});}
}
if(args.includes('--source')){
  await new Promise((ok,err)=>process.stdout.write(JSON.stringify(changed),e=>e?err(e):ok()));
}else{
  console.log(JSON.stringify({factoryKeys:a.length,unchanged:a.length-changed.length,changed:changed.map(x=>x[0]),glslangLinked:args.includes('--glslang')?changed.length:0,priorAssetPins:Object.keys(spec.pinnedDeps).length,ordinaryEntryCases:4,changedNonShaderLogic:false}));
}
