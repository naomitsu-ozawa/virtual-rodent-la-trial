import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// Check the shader reachable from the emitted HTML, not docs/vr-view.js.
// Offline GLSL ES compile/link; not a browser/XR, pixel, or timing test.
const [site, edition, previous, ...same] = process.argv.slice(2);
assert(site && /^\d{4}$/.test(edition ?? ''), 'usage: check.mjs SITE EDITION [PREVIOUS EDITION] [UNCHANGED CASE ...]');
assert(previous === undefined || /^\d{4}$/.test(previous), 'invalid previous edition');
const read = p => readFileSync(join(site, p), 'utf8');
function capture(src, pattern, label) {
  const matches = [...src.matchAll(pattern)];
  assert.equal(matches.length, 1, 'expected one ' + label);
  return matches[0][1];
}
function template(src, name) {
  const begin = 'const ' + name + '=\x60';
  const i = src.indexOf(begin), j = src.indexOf('\x60;', i + begin.length);
  assert(i >= 0 && j > i && src.indexOf(begin, i + 1) < 0, 'missing/duplicate ' + name);
  return src.slice(i + begin.length - 1, j + 1);
}
async function getSources(n) {
  const html = read(n + '.html');
  const app = capture(html, /<script type="module" src="\.\/(app-compare-\d{4}\.js)(?:\?[^"]*)?"/g, 'preview app');
  assert.equal(app, 'app-compare-' + n + '.js', 'HTML selected the wrong preview app');
  const viewer = capture(read(app), /import\('\.\/(vr-view-compare-\d{4}\.js)(?:\?[^']*)?'\)/g, 'preview viewer');
  assert.equal(viewer, 'vr-view-compare-' + n + '.js', 'app selected the wrong preview viewer');
  const src = read(viewer);
  const deps = name => capture(src, new RegExp("from '\\./(" + name + "[\\w.-]*\\.js)(?:\\?[^']*)?'", 'g'), name);
  const lighting = await import('data:text/javascript;base64,' + Buffer.from(read(deps('lighting'))).toString('base64'));
  const partFile = read(deps('vr-part-view'));
  const part = /^export const PART_GLSL\s*=\s*(\x60[\s\S]*?\x60);/m.exec(partFile);
  assert(part, 'emitted PART_GLSL template missing');
  const PART_GLSL = Function('return ' + part[1])();
  const keys = ['lightingGLSL', 'lightingVertexGLSL', 'CUT_GAIN', 'DEPTH_FADE'];
  const shader = name => Function(...keys, 'PART_GLSL', 'return ' + template(src, name))(...keys.map(k=>lighting[k]), PART_GLSL);
  const original = shader('fragmentShader');
  // Use the actual generated CLSBOX transformation; never substitute a duplicate.
  const start = src.indexOf('let clsBoxFs;');
  const end = src.indexOf('\n};', src.indexOf('const clsBoxFragment=', start));
  assert(start >= 0 && end > start, 'cannot find emitted CLSBOX factory');
  const box = Function('fragmentShader', src.slice(start, end + 3) + '\nreturn clsBoxFragment();')(original);
  assert(typeof box === 'string' && box.includes('vec3 clsBox('), 'emitted CLSBOX rewrite failed');
  function lineExpr(name) {
    return capture(src, new RegExp('^const ' + name + '=([^\\n]+?);(?:[ \t]*//[^\\n]*)?$', 'gm'), name);
  }
  const hideFree = capture(src, /^const hideFreeBase=(.*?),NH_KEYS=/gm, 'hide-free factory');
  const cutStart = src.indexOf('const segCutMaterials=');
  const cutEnd = src.indexOf('\n};', cutStart);
  assert(cutStart >= 0 && cutEnd > cutStart, 'cannot find emitted section material factory');
  // Fail closed on new or changed live calls: historical LIMIT, SHARED,
  // FIXED variants are not made by either site in this edition. Do not
  // silently test only the current shape if a future caller enables one.
  const cutCalls = [...src.matchAll(/\bsegCutMaterials\(([^)\n]*)\)/g)].map(m=>m[1]);
  assert.equal(cutCalls.length, 2, 're-audit live section material call sites');
  const allowed = new Set([
    'set,nh,0,{},null,false,part',
    'setKey,nh,0,body?{...body,...unifs}:unifs,null,false,!!body',
  ]);
  for (const call of cutCalls) assert(allowed.delete(call.replace(/\s/g,'')),
    're-audit section material arguments: ' + call);
  assert.equal(allowed.size, 0, 'expected both section material call shapes');
  const factory = Function('VR_MEDIUMP', 'original', 'box', [
    // These stubs only observe material defines and source. No renderer/DOM.
    'const makeVolumeBase=(defines,uniforms,fragmentShader=original)=>',
    '  ({defines,uniforms,fragmentShader,clone(){return {...this}}});',
    'const THREE={NoBlending:0};',
    'const volumeDefines=' + lineExpr('volumeDefines') + ';',
    'const definesOfKey=k=>volumeDefines(k.includes("R"),k.includes("C"));',
    'const VARIANT_DEFS=' + lineExpr('VARIANT_DEFS') + ';',
    'const materialVariants=' + lineExpr('materialVariants') + ';',
    'const rayMaterialOf=' + lineExpr('rayMaterialOf') + ';',
    'const rayVariantsOf=' + lineExpr('rayVariantsOf') + ';',
    'const partBaseOf=' + lineExpr('partBaseOf') + ';',
    'const hideFreeBase=' + hideFree + ';',
    src.slice(cutStart, cutEnd + 3),
    'return (set,route)=>{',
    '  if(route.startsWith("section"))return segCutMaterials(set,route==="section-hidefree",0,{},null,false,route==="section-part");',
    '  const base=route==="hidefree"?hideFreeBase(set,{}):route==="part"?partBaseOf(set,{}):route.startsWith("box")?',
    '    makeVolumeBase({...definesOfKey(set),...(route==="box-hidefree"?{VRL_NOHIDE:""}:{}),VRL_CLSBOX:""},{},box):',
    '    makeVolumeBase(definesOfKey(set),{});',
    '  const vars=materialVariants(base);return {vars,rays:rayVariantsOf(vars)};',
    '};',
  ].join('\n'));
  return {vertex:shader('vertexShader'), original, box, factory};
}

function cases(assets) {
  const variants = [];
  const shapes = ['full', 'full4', 'combined', 'combined4', 'noEvents', 'noEvents4'];
  for (const medium of [false,true]) {
    const materials=assets.factory(medium,assets.original,assets.box);
    for (const set of ['-', 'R', 'C', 'RC']) {
      const routes=['ordinary','part','box','section','section-part'];
      if(set!=='-')routes.push('hidefree','box-hidefree','section-hidefree');
      for(const route of routes) {
        const {vars,rays}=materials(set,route);
        assert.deepEqual(Object.keys(vars).sort(),shapes.slice().sort(),'material variants changed');
        for(const shape of shapes) {
          const v=vars[shape],r=rays[shape];
          assert.deepEqual(r.defines,v.defines,'offscreen program defines diverged');
          assert.equal(r.fragmentShader,v.fragmentShader,'offscreen fragment diverged');
          const name=[medium?'mediump':'highp',set,route,shape].join('/');
          // Conservative envelope of actual factory keys. Some specific
          // sessions cannot select all keys (e.g. a warmed cut must exist).
          variants.push([name,v.defines,v.fragmentShader]);
        }
      }
    }
  }
  return variants;
}
const header = '#version 300 es\n';
const vPrefix = 'precision highp float;\nin vec3 position;\nuniform mat4 modelMatrix, modelViewMatrix, projectionMatrix, viewMatrix;\nuniform vec3 cameraPosition;\n';
const defines = d => Object.entries(d).map(([k,v]) => '#define ' + k + (v === '' ? '' : ' ' + v) + '\n').join('');
const current = await getSources(edition);
const variants = cases(current);
assert(new Set(same).size === same.length && same.every(name => name === '--protect-noevents' || variants.some(([n]) => n === name)), 'unknown or repeated unchanged case');
const protectNoEvents = same.includes('--protect-noevents');
assert(!protectNoEvents || previous, '--protect-noevents needs a baseline edition');
const baseline = previous ? await getSources(previous) : null;
const before = baseline ? new Map(cases(baseline).map(([n,d,f]) => [n,header+defines(d)+f])) : null;
const glslang = process.env.GLSLANG_VALIDATOR || 'glslangValidator';
const dir = mkdtempSync(join(tmpdir(),'vrl-glsl-'));
function validate(args, label) {
  const r = spawnSync(glslang, args, {encoding:'utf8', timeout:30000, maxBuffer:4*1024*1024});
  assert(r.status === 0, label + ': ' + (r.error ?? '') + '\n' + (r.stderr ?? '') + '\n' + (r.stdout ?? ''));
  return r.stdout;
}
const canonical = s => s.replace(/^\s*#\s*line\b[^\n]*$/gm,'').replace(/\s+/g,' ').trim();
const queues = new Set(['sliceT','crossT']);
const tokens = s => s.replace(/^\s*#[^\n]*$/gm,'').match(/[A-Za-z_][A-Za-z_0-9]*|!=|==|<=|>=|\+\+|--|<<=|>>=|[+*/%&|^\-]=|[^\s]/g) ?? [];
function afterBrackets(words, start) {
  let j=start;
  while(words[j]==='['){
    let n=1;
    for(j++;j<words.length&&n;j++){
      if(words[j]==='[')n++;
      if(words[j]===']')n--;
    }
    assert.equal(n,0,'unclosed GLSL subscript');
  }
  return j;
}
const updates = new Set(['++','--']);
const assignment = new Set(['=','+=','-=','*=','/=','%=','&=','|=','^=','<<=','>>=','++','--']);
function queueWrites(words) {
  let count=0;
  for(let i=0;i<words.length;i++){
    if(!queues.has(words[i]))continue;
    let left=i-1,right=afterBrackets(words,i+1);
    while(words[left]==='('&&words[right]===')'){left--;right=afterBrackets(words,right+1);}
    if(updates.has(words[left])||assignment.has(words[right]))count++;
  }
  return count;
}
function callArgs(words, start) {
  const args=[];let depth=0,head=start+1;
  for(let i=head;i<words.length;i++){
    const w=words[i];
    if(depth===0&&(w===','||w===')')){
      if(i>head||args.length||w===',')args.push(words.slice(head,i));
      if(w===')')return {args,end:i+1};
      head=i+1;
    }else if(w==='('||w==='[')depth++;
    else if(w===')'||w===']')depth--;
  }
  assert.fail('unterminated GLSL call');
}
function queueLvalue(arg) {
  const i=arg.findIndex(x=>queues.has(x));
  if(i<0)return false;
  let left=i-1,right=afterBrackets(arg,i+1);
  while(arg[left]==='('&&arg[right]===')'){left--;right=afterBrackets(arg,right+1);}
  return left===-1&&right===arg.length;
}
function queueAliases(words) {
  const writes=new Map([
    ['modf/2',new Set([1])], ['frexp/2',new Set([1])],
    ['uaddCarry/3',new Set([2])], ['usubBorrow/3',new Set([2])],
    ['umulExtended/4',new Set([2,3])], ['imulExtended/4',new Set([2,3])],
  ]);
  let depth=0;
  for(let i=0;i<words.length;i++){
    if(words[i]==='{')depth++;
    else if(words[i]==='}')depth--;
    else if(!depth&&/^[A-Za-z_]/.test(words[i])&&words[i+1]==='('){
      const {args,end}=callArgs(words,i+1);
      if(words[end]==='{'||words[end]===';'){
        const key=words[i]+'/'+args.length;
        args.forEach((a,j)=>{
          if(a.includes('out')||a.includes('inout')){
            if(!writes.has(key))writes.set(key,new Set());
            writes.get(key).add(j);
          }
        });
      }
    }
  }
  const names=new Set([...writes.keys()].map(k=>k.split('/')[0]));
  for(let i=0;i<words.length;i++){
    if(words[i+1]!=='('||!names.has(words[i]))continue;
    const {args}=callArgs(words,i+1);
    for(const j of writes.get(words[i]+'/'+args.length)??[])
      if(queueLvalue(args[j]))return words[i]+' argument '+(j+1);
  }
  return null;
}
function findQueueDeclarations(words) {
  const found = [];
  let depth = 0;
  for(let i=0;i<words.length;i++){
    if(words[i]==='{')depth++;
    if(words[i]==='}')depth--;
    if(words[i]!=='float')continue;
    const start=afterBrackets(words,i+1), arrayType=start!==i+1;
    if(!/^[A-Za-z_]/.test(words[start]??'')||words[start+1]==='(')continue;
    let nest=0, expectName=true;
    for(let j=start;j<words.length;j++){
      const w=words[j];
      if(!nest && ([';',')','{','}'].includes(w)))break;
      if(!nest && expectName){
        if(queues.has(w)&&(arrayType||words[j+1]==='['||depth>0))found.push({name:w,depth});
        expectName=false;
      }
      if(w==='('||w==='[')nest++;
      if(w===')'||w===']')nest--;
      if(!nest&&w===',')expectName=true;
    }
  }
  return found;
}
function body(s,name) {
  const p=s.search(new RegExp('\\bvoid\\s+'+name+'\\s*\\('));
  assert(p>=0,'missing '+name);
  const begin=s.indexOf('{',p);
  assert(begin>=0,'missing '+name+' body');
  let nest=1,end=begin;
  while(nest&&++end<s.length){if(s[end]==='{')nest++;if(s[end]==='}')nest--;}
  assert.equal(nest,0,'unterminated '+name+' body');
  return s.slice(begin+1,end);
}
function slicePriority(drain,label) {
  const start=/\bfloat\s+sliceAt\s*=[^;]+,\s*capAt\s*=[^;]+;\s*if\s*\(\s*sliceAt\s*<=\s*capAt\s*\)\s*\{/.exec(drain);
  const bad=label+' / equal-depth slice priority changed';
  assert(start,bad);
  const from=start.index+start[0].length;
  let depth=1,i=from;
  for(;i<drain.length&&depth;i++){
    if(drain[i]==='{')depth++;
    if(drain[i]==='}')depth--;
  }
  assert.equal(depth,0,bad);
  const slice=drain.slice(from,i-1).replace(/\s+/g,'');
  const cap=drain.slice(i).replace(/\s+/g,'');
  assert(slice.startsWith('if(!(sliceAt<=min(through,endT+1e-5)))break;')&&
    slice.endsWith('acc=vec4(acc.rgb+sc.rgb*a,acc.a+a);continue;')&&
    cap.startsWith('if(!(capAt<=min(through,endT)))break;'),bad);
}
function orderedInvariants(prepared, label, expectWitness) {
  const s=prepared.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'');
  if(!/\bvoid\s+drainSectionEvents\s*\(/.test(s))return false;
  const words=tokens(s);
  for(const q of queues){
    const declarations=findQueueDeclarations(words).filter(x=>x.name===q);
    assert.equal(declarations.filter(x=>x.depth===0).length,1,label+' / expected exactly one global '+q);
    assert(!declarations.some(x=>x.depth>0),label+' / queue shadow: '+q);
  }
  assert.equal(queueAliases(words),null,label+' / geometry passed to writable GLSL parameter');
  const drain=body(s,'drainSectionEvents'), main=body(s,'main');
  const first=main.search(/\bdrainSectionEvents\s*\(/);
  assert(first>=0,label+' / missing ordered drain call');
  const setupEnd=main.search(/\bfloat\s+previousT\s*=\s*t\s*;/);
  assert(setupEnd>=0&&setupEnd<first,label+' / missing ordered geometry setup boundary');
  assert.equal(queueWrites(words),queueWrites(tokens(main.slice(0,setupEnd))),
    label+' / ordered geometry is mutated outside main setup');
  slicePriority(drain,label);
  if(expectWitness)assert(/if\s*\(\s*crossT\s*\[\s*i\s*\]\s*!=\s*sliceAt\s*\)\s*continue\s*;/.test(drain),
    label+' / dedicated slice witness comparator changed');
  return true;
}
function mutationControls(s,label) {
  const shadow=s.replace(/\bvoid\s+main\s*\(\s*\)\s*\{/,'$& float temp,crossT[10];');
  const witness=s.replace(/(crossT\s*\[\s*i\s*\]\s*)!=([ \t]*sliceAt)/,'$1==$2');
  const typedShadow=s.replace(/\bvoid\s+main\s*\(\s*\)\s*\{/,'$& float[10] crossT;');
  const increment=s.replace(/\bfloat\s+previousT\s*=\s*t\s*;/,'$& ++crossT[0];');
  const helper=s.replace(/\bvoid\s+main\s*\(\s*\)\s*\{/,'void badCrossWrite(){crossT[0]=0.0;} $& badCrossWrite();');
  const outAlias=s.replace(/\bvoid\s+main\s*\(\s*\)\s*\{/,'void badQueueOut(out float x){x=0.0;} $&')
    .replace(/\bfloat\s+previousT\s*=\s*t\s*;/,'$& badQueueOut(((crossT)[0]));');
  const inoutAlias=s.replace(/\bvoid\s+main\s*\(\s*\)\s*\{/,
    'void badQueueCell(inout float x){x=0.0;} void badQueueBridge(inout float a[10]){badQueueCell(a[0]);} $&')
    .replace(/\bfloat\s+previousT\s*=\s*t\s*;/,'$& badQueueBridge(crossT);');
  const builtinAlias=s.replace(/\bfloat\s+previousT\s*=\s*t\s*;/,'$& modf(1.5,crossT[0]);');
  const reversePriority=s.replace(/\bif\s*\(\s*sliceAt\s*<=\s*capAt\s*\)\s*\{/,'if(!(sliceAt<=capAt)){');
  for (const [candidate, expected] of [
    [reversePriority,/equal-depth slice priority changed/],
    [shadow,/queue shadow: crossT/], [typedShadow,/queue shadow: crossT/],
    [witness,/witness comparator changed/],
    [increment,/ordered geometry is mutated outside main setup/],
    [helper,/ordered geometry is mutated outside main setup/],
    ...[outAlias,inoutAlias,builtinAlias].map(candidate=>[candidate,/geometry passed to writable GLSL parameter/]),
  ]) {
    assert.notEqual(candidate,s,'ordered negative control must change source');
    assert.throws(()=>orderedInvariants(candidate,label,true),expected);
  }
}
try {
  const v = join(dir,'volume.vert'), f = join(dir,'volume.frag'), p = join(dir,'baseline.frag');
  let protectedCount=0, orderedCount=0, changed=0, mutations=false;
  for (const [name, def, fs] of variants) {
    writeFileSync(v, header + defines(def) + vPrefix + current.vertex);
    writeFileSync(f, header + defines(def) + fs);
    validate(['-l', v, f], edition + ' / ' + name);
    const pp=validate(['-E', f], name);
    const expectWitness=Object.hasOwn(def,'VRL_SEGCUT');
    const ordered=orderedInvariants(pp,name,expectWitness);
    assert.equal(ordered,!Object.hasOwn(def,'VRL_NO_EVENTS'),name+' / ordered check coverage changed');
    if(ordered){
      orderedCount++;
      if(!mutations&&expectWitness){mutationControls(pp,name);mutations=true;}
    }
    if (before && (same.includes(name)||protectNoEvents&&Object.hasOwn(def,'VRL_NO_EVENTS'))) {
      assert(before.has(name),'protected baseline variant missing: '+name);
      writeFileSync(p, before.get(name));
      const differs = canonical(pp) !== canonical(validate(['-E', p], previous + ' / ' + name));
      if (differs) changed++;
      protectedCount++;
      assert(!differs, 'unexpected preprocessed change: ' + name);
    }
  }
  assert(orderedCount>0&&mutations,'missing ordered mutation controls');
  console.log(edition + ': ' + variants.length + ' emitted GLSL ES factory-key combinations compiled and linked; '+
    orderedCount+' ordered geometry/witness checks; 9 mutation controls rejected'+
    (before ? '; ' + protectedCount + ' protected fragments vs ' + previous + '; ' + changed +' changed' : ''));
} finally {
  rmSync(dir,{recursive:true,force:true});
}
