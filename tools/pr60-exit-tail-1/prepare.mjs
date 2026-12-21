import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const [mode, site] = process.argv.slice(2);
assert(mode === '--check' || (mode === '--emit' && site && process.env.PR_NUMBER === '60'));
const id = 'exit-tail-1';
const htmlName = 'compare-' + id + '.html';
const appName = 'app-compare-' + id + '.js';
const viewName = 'vr-view-compare-' + id + '.js';
const hash = s => createHash('sha1').update('blob ' + Buffer.byteLength(s) + '\0').update(s).digest('hex');
const pin = (s, sha, name) => {assert.equal(hash(s), sha, name); return s};
const input = (path, sha) => pin(readFileSync(path, 'utf8'), sha, path);
const one = (s, old, next) => {
  const i = s.indexOf(old);
  assert(i >= 0 && s.indexOf(old, i + old.length) < 0, 'Expected one occurrence of: ' + old);
  return s.slice(0, i) + next + s.slice(i + old.length);
};
const baseHtml = input('docs/index.html', 'afb4894c1225f41f8475f323e8ff16b28b73dc62');
const baseApp = input('docs/app.js', 'b4d023cea6d10134342cc7ee56cb8e81f34ea8fb');
const baseView = input('docs/vr-view.js', 'd9ccdcc4acdb55633510315d66023df0306fdfd1');
input('docs/version.js', '4dc5cd0bb49b8557d04c614c8f54098be95703a4');
input('docs/version.json', 'c86ac39381a3ac2e8be6de3252189272711eadd8');
const anchors = JSON.parse(readFileSync(new URL('./candidate-anchors.json', import.meta.url), 'utf8'));
assert.equal(anchors.length, 3);
const view = pin(anchors.reduce((s, [a, b]) => one(s, a, b), baseView),
  '2fa98d25286dfaec2637a99c4b90e7141047502f', 'exact reviewed exit-tail candidate');
const mount = '    <div id="app"></div>\n';
const notice = '    <aside aria-label="VRL 実験版" style="position:fixed;right:8px;bottom:8px;z-index:2147483647;background:#111;color:#fff;padding:6px 9px;border-radius:5px;font:12px system-ui">実験版：2断面の描画負荷を軽くする試作（Questでの改善は未確認）。違和感があればVR/ARを終了してください。 <a href="./?preview=gpufixes1&amp;commit=cccb9d56eef57f8db46582380254d422e2057f05" style="color:#afe1ff">通常の #60 に戻る</a></aside>\n';
const html = one(one(one(baseHtml, 'data-vrl-preview-edition="gpufixes1"', 'data-vrl-preview-edition="compare-' + id + '"'),
  'src="./app.js?v=20261215-build9022-gpufixes1"', 'src="./' + appName + '?v=' + id + '"'), mount, mount + notice);
const app = one(baseApp, "import('./vr-view.js?v=20261215-build9022-gpufixes1')", "import('./" + viewName + "?v=" + id + "')");
assert(!app.includes("import('./vr-view.js"));
const imports = s => s.split('\n').filter(l => /^\s*(?:import |export .* from )/.test(l));
assert.deepEqual(imports(view), imports(baseView), 'candidate dependencies must remain canonical');
assert(!view.includes('gap-index-1') && !view.includes('auto-section-window-1'));
const outputs = [[htmlName, html], [appName, app], [viewName, view]];
for (const src of [baseHtml, baseApp, baseView]) for (const [name] of outputs) assert(!src.includes(name));
const anchor = (href, label) => '    <a id="vrl-open-comparison" href="./' + href + '" style="position:fixed;right:12px;bottom:12px;z-index:2147483647;background:#13243a;color:#fff;border:1px solid #6c8eb5;border-radius:8px;padding:10px 14px;font:14px system-ui;text-decoration:none">' + label + '</a>\n';
const oldAnchor = anchor('compare-auto-section-window-1.html', 'Auto切替の比較版を開く');
const priorHome = pin(one(baseHtml, mount, mount + oldAnchor), '1f7d282bb69b885ea137302365c9d5f4978e494f', 'prior deployed navigation');
const newAnchor = anchor(htmlName, '断面描画の比較版を開く');
const home = one(priorHome, oldAnchor, newAnchor);
assert.equal(one(home, newAnchor, oldAnchor), priorHome);
assert.equal(one(home, newAnchor, ''), baseHtml);

if (mode === '--emit') {
  for (const [name, sha] of [
    ['index.html', hash(priorHome)],
    ['compare-gap-index-1.html', 'f033a0c84dc5f308e2d4e0ee6d50955a5ac48181'],
    ['app-compare-gap-index-1.js', '811f665032e5045449bec8df8badd0aab6cde4be'],
    ['vr-view-compare-gap-index-1.js', 'e2c4cd457b650d2223b959b6017193dc6235cf1a'],
    ['vr-gap-index-compare-gap-index-1.js', '2d5da7bc9c7786319c7e17d05c847df605504d4b'],
    ['compare-auto-section-window-1.html', 'fd6885f73d014c82cdc6f156a3bfce0be404c44b'],
    ['app-compare-auto-section-window-1.js', '4ed15b31465592ad5a10a21ec1363aa9aff67a32'],
    ['vr-view-compare-auto-section-window-1.js', '0ee987f3fe9ff2495544afd4245f8aba3f7afe18'],
    ['vr-auto-quality-compare-auto-section-window-1.js', 'f8bed09646715930c9cd52012a2492c5004be06a'],
  ]) input(join(site,name),sha);
  for (const [f] of outputs) assert(!existsSync(join(site,f)), 'would overwrite ' + f);
  for (const [f, content] of outputs) writeFileSync(join(site, f), content, {flag:'wx'});
  writeFileSync(join(site,'index.html'),home);
} else {
  for (const [,content] of outputs.slice(1)) execFileSync(process.execPath,
    ['--input-type=module','--check'],{input:content});
  // Execute the exact regular desktop patcher and preprocess every compiled
  // desktop variant: the candidate is selectable only in a dedicated XR path.
  const desktop = input('docs/webgl-volume.js', 'e76c6424d0fd5cd8e38c4f20614f8f259864256f');
  const start = desktop.indexOf('export const SHADER_PATCHES = [');
  const end = desktop.indexOf('\n}', desktop.indexOf('  return out;', desktop.indexOf('export function patchFragmentShader'))) + 2;
  assert(start >= 0 && end > start);
  const patch = new Function('CAP_HATCH_FREQ', desktop.slice(start,end).replaceAll('export ', '') + '\nreturn patchFragmentShader;')
    (Number(desktop.match(/const CAP_HATCH_FREQ = (\d+);/)[1]));
  const template = (s, name) => {
    const i = s.indexOf('\x60', s.indexOf('export const ' + name + '='));
    const j = s.indexOf('\x60;', i + 1);
    assert(i >= 0 && j > i);
    return s.slice(i + 1,j);
  };
  const preprocess = (s,defs) => execFileSync('cpp',['-P','-w','-x','c',...defs.map(d=>'-D'+d),'-'],
    {input:s,encoding:'utf8'}).replace(/\s+/g,'');
  assert.equal(template(view,'vertexShader'),template(baseView,'vertexShader'));
  for(const children of [false,true])for(const regions of [false,true]){
    const defs = [...(children ? ['VRL_CHILDREN'] : []), ...(regions ? ['VRL_REGIONS'] : [])];
    assert.equal(preprocess(patch(template(view,'fragmentShader'),{children}),defs),
      preprocess(patch(template(baseView,'fragmentShader'),{children}),defs), 'Desktop variant changed');
  }
  console.log('Four exact desktop preprocessed variants match');
  // Keep the exact authored regression out of the normal Vitest glob.
  // It reads the candidate emitted by this same generator, never canonical docs.
  const regression = pin(readFileSync(new URL('./regression.js', import.meta.url), 'utf8'),
    'e313a8b72c8a20691826dfcaa94ecfc4fa1ba1df','exit-tail source regression');
  const tmp = mkdtempSync(resolve('exit-tail-proof-'));
  try {
    const exact = join(tmp,viewName), test = join(tmp,'vr-exit-tail.test.js');
    const cliConfig = join(tmp,'vitest.config.mjs');
    writeFileSync(exact,view); writeFileSync(test,regression);
    writeFileSync(cliConfig,'export default {test:{include:[' + JSON.stringify(relative(process.cwd(),test).replaceAll('\\','/')) + ']}};\n');
    execFileSync(process.execPath,[resolve('node_modules/vitest/vitest.mjs'),'run','--config',cliConfig],
      {stdio:'inherit',env:{...process.env,VRL_EXIT_TAIL_VIEW:exact}});
  } finally {rmSync(tmp,{recursive:true,force:true});}
}
for (const [name,content] of outputs) console.log(hash(content),name);
console.log(hash(home),'index.html (only existing compare anchor updated)');
