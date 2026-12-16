import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [mode, outputDir] = process.argv.slice(2);
assert(mode === '--check' || (mode === '--emit' && outputDir && process.env.PR_NUMBER === '60'),
  'Usage: node tools/pr60-gap-index-1/prepare.mjs --check | PR_NUMBER=60 node tools/pr60-gap-index-1/prepare.mjs --emit SITE');
const id = 'gap-index-1';
const htmlName = 'compare-' + id + '.html';
const appName = 'app-compare-' + id + '.js';
const vrName = 'vr-view-compare-' + id + '.js';
const helperName = 'vr-gap-index-compare-' + id + '.js';
const payload = new URL('./', import.meta.url);
const hashed = (s) => createHash('sha1').update('blob ' + Buffer.byteLength(s) + '\0').update(s).digest('hex');
const readPinned = (path, hash) => {
  const s = readFileSync(path, 'utf8');
  assert.equal(hashed(s), hash, path + ' no longer matches the canonical gpufixes1 bytes');
  return s;
};
const one = (s, old, next) => {
  const first = s.indexOf(old);
  assert(first >= 0 && s.indexOf(old, first + old.length) < 0, 'expected one occurrence of ' + old);
  return s.slice(0, first) + next + s.slice(first + old.length);
};
const baseHtml = readPinned('docs/index.html', 'afb4894c1225f41f8475f323e8ff16b28b73dc62');
const baseApp = readPinned('docs/app.js', 'b4d023cea6d10134342cc7ee56cb8e81f34ea8fb');
const baseVr = readPinned('docs/vr-view.js', 'd9ccdcc4acdb55633510315d66023df0306fdfd1');
readPinned('docs/version.js', '4dc5cd0bb49b8557d04c614c8f54098be95703a4');
readPinned('docs/version.json', 'c86ac39381a3ac2e8be6de3252189272711eadd8');
const candidateSource = readFileSync(new URL(vrName, payload), 'utf8');
const helper = readFileSync(new URL(helperName, payload), 'utf8');
assert.equal(hashed(candidateSource), 'c0e044351af93dd14cf1d25ad697faa1c09aab92', 'candidate rendering input drift');
assert.equal(hashed(helper), '2d5da7bc9c7786319c7e17d05c847df605504d4b', 'candidate helper input drift');
const helperImport = "from './" + helperName + "?v=" + id + "';";
const oldHelperImport = "from './vr-gap-index.js?v=20261216-gap-private1';";
const candidate = one(candidateSource, oldHelperImport, helperImport);
assert.match(candidate, /const VR_PREP_VERSION=14;/);
assert(!candidate.includes(oldHelperImport));
assert.match(helper, /export function createGapIndex\(/);
const moduleTag = 'src="./app.js?v=20261215-build9022-gpufixes1"';
const notice = '    <aside aria-label="VRL 実験版" style="position:fixed;right:8px;bottom:8px;z-index:2147483647;background:#111;color:#fff;padding:6px 9px;border-radius:5px;font:12px system-ui">実験版 gap-index-1（Questでの高速化は未確認）。違和感があればVR/ARを終了してください。 <a href="./?preview=gpufixes1&amp;commit=cccb9d56eef57f8db46582380254d422e2057f05" style="color:#afe1ff">通常の #60 に戻る</a></aside>\n';
const html = one(one(one(baseHtml,
  'data-vrl-preview-edition="gpufixes1"', 'data-vrl-preview-edition="compare-' + id + '"'),
  moduleTag, 'src="./' + appName + '?v=' + id + '"'),
  '    <div id="app"></div>\n', '    <div id="app"></div>\n' + notice);
const app = one(baseApp,
  "import('./vr-view.js?v=20261215-build9022-gpufixes1')", "import('./" + vrName + "?v=" + id + "')");
const compareLink = '    <a id="vrl-open-comparison" href="./' + htmlName + '" style="position:fixed;right:12px;bottom:12px;z-index:2147483647;background:#13243a;color:#fff;border:1px solid #6c8eb5;border-radius:8px;padding:10px 14px;font:14px system-ui;text-decoration:none">比較版を開く</a>\n';
const appMount = '    <div id="app"></div>\n';
const previewHome = one(baseHtml, appMount, appMount + compareLink);
// Only the normal preview HTML gains a standard link. It adds no script or startup fetch.
assert.equal(one(previewHome, compareLink, ''), baseHtml);
const outputs = [[htmlName, html], [appName, app], [vrName, candidate], [helperName, helper]];
for (const src of [baseHtml, baseApp, baseVr]) for (const [name] of outputs) assert(!src.includes(name));
if (mode === '--emit') {
  for (const [name] of outputs) assert(!existsSync(join(outputDir, name)), 'would overwrite ' + name);
  const home = join(outputDir, 'index.html');
  readPinned(home, 'afb4894c1225f41f8475f323e8ff16b28b73dc62');
  for (const [name, content] of outputs) writeFileSync(join(outputDir, name), content, {flag:'wx'});
  writeFileSync(home, previewHome, 'utf8');
}
for (const [name, content] of outputs) console.log(hashed(content), name);
console.log(hashed(previewHome), 'index.html (link only)');
