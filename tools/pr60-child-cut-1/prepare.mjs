import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const [mode, site] = process.argv.slice(2);
assert(mode === '--check' || (mode === '--emit' && site && process.env.PR_NUMBER === '60'));
const local = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const spec = JSON.parse(local('./spec.json'));
const { id, label, summary, viewer, previousSite } = spec;
assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
assert(label && summary && !/[<>&]/.test(label + summary));
const hash = (s) => createHash('sha1').update('blob ' + Buffer.byteLength(s) + '\0').update(s).digest('hex');
const pin = (s, expected, what) => { assert.equal(hash(s), expected, what); return s; };
const read = (p, expected) => pin(readFileSync(p, 'utf8'), expected, p);
const replace = (s, a, b) => {
  const i = s.indexOf(a);
  assert(a && i >= 0 && s.indexOf(a,i+a.length) < 0, 'ambiguous or absent anchor: ' + a.slice(0,80));
  return s.slice(0,i) + b + s.slice(i+a.length);
};
const htmlBase = read('docs/index.html','afb4894c1225f41f8475f323e8ff16b28b73dc62');
const appBase = read('docs/app.js','b4d023cea6d10134342cc7ee56cb8e81f34ea8fb');
const viewBase = read('docs/vr-view.js','d9ccdcc4acdb55633510315d66023df0306fdfd1');
const readVersion = () => {
  read('docs/version.js','4dc5cd0bb49b8557d04c614c8f54098be95703a4');
  read('docs/version.json','c86ac39381a3ac2e8be6de3252189272711eadd8');
};
readVersion();
assert.equal(viewer.base, hash(viewBase));
assert(viewer.replacements.length > 0);
const applyChecked = (src, delta, name) => {
  assert.equal(hash(src),delta.base,name+' base');
  return pin(delta.replacements.reduce((s,[a,b,n=1])=>{
    assert(a&&Number.isSafeInteger(n)&&n>0);
    const pieces=s.split(a);
    assert.equal(pieces.length,n+1,'unexpected '+name+' anchor occurrence count');
    return pieces.join(b);
  },src),delta.candidate,'reviewed '+name);
};
const viewRaw=applyChecked(viewBase,viewer,'viewer');
assert.notEqual(viewRaw, viewBase);
const importLines = (s) => Array.from(s.matchAll(/^\s*(?:import |export .* from ).*$/gm), (m) => m[0].trim());
// Same module graph: only these additional named exports may be used by the worker.
// The original URLs (including query strings), order and every other import remain pinned.
read('docs/distance-field.js','e45263fd6d5346ca02388dc3d7f81d8bfe7ff9b0');
read('docs/vr-hide-field.js','504092d699bd89296eb6b9a9def4cefd46b0c671');
read('docs/vr-combo-rebuild.js','888f90694715d5df056d14d8f2701607494f28d8');
read('docs/vr-segcut-field.js','709d3149ca9e2d5801e827328ef32df631f3bafa');
const expectedBindings = [
  [
    "import { combineClassificationDistance, fourthChannelBytes }",
    "import { combineClassificationDistance, fourthChannelBytes, combinedAlphaRange, morph3, euclideanDistanceBytes }"
  ],
  [
    "import { createComboRebuild }",
    "import { createComboRebuild, comboWorkerMain }"
  ],
  [
    "import { hideBitsOn, hideBitsSame, hideBitsAny }",
    "import { hideBitsOn, hideBitsSame, hideBitsAny, hiddenClassBytes, hideFieldMin }"
  ]
].reduce((s,[a,b])=>replace(s,a,b),viewBase);
assert.deepEqual(importLines(viewRaw), importLines(expectedBindings), 'unexpected module or named binding change');
const dynamic = (s) => Array.from(s.matchAll(/\bimport\s*\([^)]*\)/g), m=>m[0]);
assert.deepEqual(dynamic(viewRaw),dynamic(viewBase),'dynamic imports must remain identical');
const appName = 'app-compare-' + id + '.js';
const viewName = 'vr-view-compare-' + id + '.js';
const htmlName = 'compare-' + id + '.html';
const appCandidate = spec.app ? applyChecked(appBase,spec.app,'app') : appBase;
const layoutModule = "./event-mode-ui.js?v=20261215-build9022";
const launcherModule = "./event-launcher.js?v=20261215-build9022";
const layoutName = 'event-mode-ui-compare-' + id + '.js';
const launcherName = 'event-launcher-compare-' + id + '.js';
const feedbackName = 'xr-feedback-compare-' + id + '.js';
const feedbackModule='./xr-feedback.js?v=20261215-build9022';
const ref = (name) => './' + name + '?v=' + id;
const route = (s, orig, next) => replace(s, "from '"+orig+"'", "from '"+ref(next)+"'");
const outLeaves=[];
let appRouted=appCandidate;
const view=viewRaw;
assert.deepEqual(importLines(appCandidate),importLines(appBase),'app static imports must remain identical');
if(spec.app){
  assert(spec.launcher);
  const layoutBase=read('docs/event-mode-ui.js','57c2e0aec57d2437c9be8d945eee2cbd92499a7a');
  const launcherBase=read('docs/event-launcher.js','209a6efa48b98b1b00ab6a0a71eea479bc3614e7');
  const launcher=applyChecked(launcherBase,spec.launcher,'event launcher');
  assert.deepEqual(importLines(launcher),importLines(launcherBase));
  assert.deepEqual(dynamic(launcher),dynamic(launcherBase));
  outLeaves.push([launcherName,launcher],[layoutName,route(layoutBase,launcherModule,launcherName)]);
  appRouted=route(appCandidate,layoutModule,layoutName);
  if(spec.feedback){
    const feedbackBase=read('docs/xr-feedback.js','b835a8b8d230c24a361f4ea1f7ca7a6903a28f5f');
    const feedback=applyChecked(feedbackBase,spec.feedback,'XR feedback');
    assert.deepEqual(importLines(feedback),importLines(feedbackBase));
    assert.deepEqual(dynamic(feedback),dynamic(feedbackBase));
    outLeaves.push([feedbackName,feedback]);
    appRouted=route(appRouted,feedbackModule,feedbackName);
  }
}else assert(!spec.launcher);
assert.deepEqual(dynamic(appCandidate),dynamic(appBase),'app dynamic imports must remain identical');
const app = replace(appRouted,"import('./vr-view.js?v=20261215-build9022-gpufixes1')","import('" + ref(viewName) + "')");
const mount = '    <div id="app"></div>\n';
const badge = '    <aside aria-label="VRL 比較版" style="position:fixed;right:8px;bottom:8px;z-index:2147483647;background:#111;color:#fff;padding:6px 9px;border-radius:5px;font:12px system-ui">比較版：' + summary + ' Questでの効果は未確認です。 <a href="./?preview=gpufixes1" style="color:#afe1ff">通常の #60 に戻る</a></aside>\n';
const html = replace(replace(replace(htmlBase,'data-vrl-preview-edition="gpufixes1"','data-vrl-preview-edition="compare-'+id+'"'),'src="./app.js?v=20261215-build9022-gpufixes1"','src="./'+appName+'?v='+id+'"'),mount,mount+badge);
const link = (href, title) => '    <a id="vrl-open-comparison" href="./'+href+'" style="position:fixed;right:12px;bottom:12px;z-index:2147483647;background:#13243a;color:#fff;border:1px solid #6c8eb5;border-radius:8px;padding:10px 14px;font:14px system-ui;text-decoration:none">'+title+'</a>\n';
const oldLink = link('compare-xr-progress-1.html','起動進捗つきのVR/AR比較版を開く');
const homePrior = pin(replace(htmlBase,mount,mount+oldLink),'ad890f16d0aa7ade64c7ca11afd3acf114686b1c','previous landing page');
const newLink = link(htmlName,label);
const home = replace(homePrior,oldLink,newLink);
assert.equal(replace(home,newLink,''),htmlBase);
assert.equal(replace(home,newLink,oldLink),homePrior);
const outputs=[[htmlName,html],[appName,app],[viewName,view],...outLeaves];
if(mode === '--check') {
  for(const [,s] of outputs.slice(1)) execFileSync(process.execPath,['--input-type=module','--check'],{ input:s });
  console.log(JSON.stringify(Object.fromEntries([...outputs,['index.html',home]].map(([name,body])=>[name,hash(body)]))));
} else {
  for (const [name, h] of Object.entries(previousSite)) read(join(site,name),h);
  read(join(site,'index.html'),hash(homePrior));
  read(join(site,'app.js'),hash(appBase));
  read(join(site,'vr-view.js'),hash(viewBase));
  for (const [name, bytes] of outputs) writeFileSync(join(site,name),bytes,{flag:'wx'});
  writeFileSync(join(site,'index.html'),home);
}
