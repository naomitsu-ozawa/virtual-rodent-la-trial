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
  const variant = capture(src, /^const VARIANT_DEFS=([^\n]+);$/gm, 'material variant definitions');
  return {vertex:shader('vertexShader'), original, box, defs:Function('return (' + variant + ')')()};
}

function cases(assets) {
  const variants = [];
  function add(label, set, kind, opts = {}) {
    assert(Object.hasOwn(assets.defs, kind), 'emitted material does not define ' + kind);
    const def = {...assets.defs[kind]};
    if (!opts.highp) def.VRL_MEDIUMP = '';
    if (set.includes('R')) def.VRL_REGIONS = '';
    if (set.includes('C')) def.VRL_CHILDREN = '';
    for (const [on, key] of [[opts.four,'VRL_CLS4'],[opts.noHide,'VRL_NOHIDE'],[opts.cut,'VRL_SEGCUT'],[opts.part,'VRL_PART'],[opts.box,'VRL_CLSBOX']]) {
      if (on) def[key] = '';
    }
    variants.push([label, def, opts.box ? assets.box : assets.original]);
  }
  // Warmed section layouts are limit=0 / shared=false / exact=false.
  // Cover -, R, C and RC, visible and dynamic-hide, arranged independently
  // of sample identity and of the number of section planes.
  for (const set of ['-', 'R', 'C', 'RC']) {
    for (const four of [false,true]) {
      const label = set + (four ? '4' : '3');
      add('section-' + label, set, 'combined', {cut:true,four});
      if (set !== '-') {
        add('hidefree-section-' + label, set, 'combined', {cut:true,noHide:true,four});
        add('part-section-' + label, set, 'combined', {cut:true,part:true,four});
      }
    }
    add('ordinary-combined-' + set, set, 'combined');
    add('ordinary-noEvents-' + set, set, 'noEvents', {four:true});
  }
  add('raw-section', 'C', 'full', {cut:true});
  add('raw-part-section', 'RC', 'full', {cut:true,part:true});
  add('capture-section4', 'RC', 'full', {cut:true,four:true});
  add('capture-part-section4', 'RC', 'full', {cut:true,part:true,four:true});
  add('precision-highp', 'RC', 'combined', {cut:true,four:true,highp:true});
  add('box-combined4', 'RC', 'combined', {box:true,four:true});
  add('box-noEvents3', 'R', 'noEvents', {box:true,noHide:true});
  return variants;
}
const header = '#version 300 es\n';
const vPrefix = 'precision highp float;\nin vec3 position;\nuniform mat4 modelMatrix, modelViewMatrix, projectionMatrix, viewMatrix;\nuniform vec3 cameraPosition;\n';
const defines = d => Object.entries(d).map(([k,v]) => '#define ' + k + (v === '' ? '' : ' ' + v) + '\n').join('');
const current = await getSources(edition);
const variants = cases(current);
assert(new Set(same).size === same.length && same.every(name => variants.some(([n]) => n === name)), 'unknown or repeated unchanged case');
const baseline = previous ? await getSources(previous) : null;
const before = baseline ? new Map(cases(baseline).map(([n,d,f]) => [n,header+defines(d)+f])) : null;
const glslang = process.env.GLSLANG_VALIDATOR || 'glslangValidator';
const dir = mkdtempSync(join(tmpdir(),'vrl-glsl-'));
function validate(args, label) {
  const r = spawnSync(glslang, args, {encoding:'utf8', timeout:30000, maxBuffer:4*1024*1024});
  assert(r.status === 0, label + ': ' + (r.error ?? '') + '\n' + (r.stderr ?? '') + (r.stdout ?? ''));
  return r.stdout;
}
// Ignore preprocessor line markers and purely textual wrapping. Tokens and
// directive text remain compared, including dead GLSL that was not #if'd out.
const canonical = s => s.replace(/^\s*#\s*line\b[^\n]*$/gm,'').replace(/\s+/g,' ').trim();
try {
  const v = join(dir,'volume.vert'), f = join(dir,'volume.frag'), p = join(dir,'baseline.frag');
  let changed = 0;
  for (const [name, def, fs] of variants) {
    writeFileSync(v, header + defines(def) + vPrefix + current.vertex);
    writeFileSync(f, header + defines(def) + fs);
    validate(['-l', v, f], edition + ' / ' + name);
    if (before) {
      writeFileSync(p, before.get(name));
      const differs = canonical(validate(['-E', f], name)) !== canonical(validate(['-E', p], previous + ' / ' + name));
      if (differs) changed++;
      assert(!differs || !same.includes(name), 'unexpected preprocessed change: ' + name);
    }
  }
  console.log(edition + ': ' + variants.length + ' emitted GLSL ES combinations compiled and linked' +
     (before ? '; ' + changed + ' preprocessed fragments changed vs ' + previous + '; ' + same.length + ' protected' : ''));
} finally {
  rmSync(dir,{recursive:true,force:true});
}

