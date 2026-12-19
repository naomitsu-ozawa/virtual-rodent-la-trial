import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const [mode, site] = process.argv.slice(2);
assert(mode === '--test' || (mode === '--emit' && site && process.env.PR_NUMBER === '60'));
const id = 'auto-section-window-1';
const [htmlName, appName, vrName, qualityName] = [
  'compare-' + id + '.html', 'app-compare-' + id + '.js',
  'vr-view-compare-' + id + '.js', 'vr-auto-quality-compare-' + id + '.js',
];
const patch = readFileSync(new URL('./candidate.patch', import.meta.url), 'utf8');
const hash = (s) => createHash('sha1').update('blob ' + Buffer.byteLength(s) + '\0').update(s).digest('hex');
const pin = (s, sha, name) => {assert.equal(hash(s), sha, name); return s;};
const input = (p, sha) => pin(readFileSync(p, 'utf8'), sha, p);
const one = (s, old, next) => {
  const i = s.indexOf(old);
  assert(i >= 0 && s.indexOf(old, i + old.length) === -1, 'Expected one occurrence of: ' + old);
  return s.slice(0, i) + next + s.slice(i + old.length);
};
const match = (string, re) => {const out = string.match(re); assert(out, String(re)); return out;};
const oldView = 'docs/vr-view.js', oldQuality = 'docs/vr-auto-quality.js';
const testPath = 'tests/unit/vr-auto-section-window.test.js';
const expected = new Map([
  [oldView, '22ebf8be0ce5bd8b1e38d8cd17e5afac8cbffbcb'],
  [oldQuality, 'f8bed09646715930c9cd52012a2492c5004be06a'],
  [testPath, '0efcadba5d7dc30f7d2c79de12f6cb11f919ae2d'],
]);
const base = new Map([
  [oldView, input(oldView, 'd9ccdcc4acdb55633510315d66023df0306fdfd1')],
  [oldQuality, input(oldQuality, '91521f31e3fe7375da8d46b3574528ab4d74d611')],
  [testPath, ''],
]);
assert.equal(createHash('sha256').update(patch).digest('hex'), '1ac464974cda5168ef7646ff35c3d0ff222b2dde9356d1dce17dee3c67069f28');
const files = patch.trimEnd().split(/^diff --git a\//m).slice(1);
assert.equal(files.length, expected.size);
const candidate = new Map();
for (const section of files) {
  const [header, ...hunks] = section.split(/(?=^@@ -)/m);
  const [_, path, path2] = match(header, /^(\S+) b\/(\S+)\n/);
  assert(path === path2 && expected.has(path) && !candidate.has(path) && hunks.length > 0);
  const original = base.get(path).split('\n');
  const result = [];
  let cursor = 0;
  for (const hunk of hunks) {
    const [range, ...lines] = hunk.split('\n');
    const [, first, oldCount, next, newCount] = match(range, /^@@ -(\d+),(\d+) \+(\d+),(\d+) @@$/);
    const start = Number(oldCount) ? Number(first) - 1 : Number(first);
    assert(start >= cursor);
    result.push(...original.slice(cursor, start));
    cursor = start;
    assert.equal(result.length + 1, Number(next));
    let removed = 0, added = 0;
    for (const line of lines) {
      if (!line.length) continue;
      const op = line[0], body = line.slice(1);
      assert(['+', '-', ' '].includes(op));
      if (op !== '+') {assert.equal(original[cursor++], body); removed++;}
      if (op !== '-') {result.push(body); added++;}
    }
    assert.equal(removed, Number(oldCount)); assert.equal(added, Number(newCount));
  }
  const patched = [...result, ...original.slice(cursor)].join('\n');
  candidate.set(path, pin(patched, expected.get(path), path + ' candidate output'));
}
const baseHtml = input('docs/index.html', 'afb4894c1225f41f8475f323e8ff16b28b73dc62');
const baseApp = input('docs/app.js', 'b4d023cea6d10134342cc7ee56cb8e81f34ea8fb');
input('docs/version.js', '4dc5cd0bb49b8557d04c614c8f54098be95703a4');
input('docs/version.json', 'c86ac39381a3ac2e8be6de3252189272711eadd8');
const guard = input('docs/vr-flicker-guard.js', '44bc27e18ebceb4ee65f5fa1a51f149f03355c14');
const mount = '    <div id="app"></div>\n';
const notice = '    <aside aria-label="VRL 実験版" style="position:fixed;right:8px;bottom:8px;z-index:2147483647;background:#111;color:#fff;padding:6px 9px;border-radius:5px;font:12px system-ui">実験版：断面変更時のAuto調整（Questでの改善は未確認）。違和感があればVR/ARを終了してください。 <a href="./?preview=gpufixes1&amp;commit=cccb9d56eef57f8db46582380254d422e2057f05" style="color:#afe1ff">通常の #60 に戻る</a></aside>\n';
const html = one(one(one(baseHtml, 'data-vrl-preview-edition="gpufixes1"', 'data-vrl-preview-edition="compare-' + id + '"'),
 'src="./app.js?v=20261215-build9022-gpufixes1"', 'src="./' + appName + '?v=' + id + '"'), mount, mount + notice);
const app = one(baseApp, "import('./vr-view.js?v=20261215-build9022-gpufixes1')", "import('./" + vrName + "?v=" + id + "')");
const view = one(candidate.get(oldView), "from './vr-auto-quality.js?v=20261215-build9022-sectionwindow1';", "from './" + qualityName + "?v=" + id + "';");
const quality = candidate.get(oldQuality);
const outputs = [[htmlName, html], [appName, app], [vrName, view], [qualityName, quality]];
for (const src of [baseHtml, baseApp, base.get(oldView)]) for (const [name] of outputs) assert(!src.includes(name));
assert(!app.includes("import('./vr-view.js")); assert(!view.includes("from './vr-auto-quality.js"));
assert.match(quality, /resetMeasurements\(\)/);
const template = (s) => match(s, /export const fragmentShader=\x60[\s\S]*?\x60;/)[0];
assert.equal(template(view), template(base.get(oldView)), 'desktop and shared fragment must be byte-identical');
const headAnchor = '    <a id="vrl-open-comparison" href="./compare-gap-index-1.html" style="position:fixed;right:12px;bottom:12px;z-index:2147483647;background:#13243a;color:#fff;border:1px solid #6c8eb5;border-radius:8px;padding:10px 14px;font:14px system-ui;text-decoration:none">比較版を開く</a>\n';
const priorHome = pin(one(baseHtml, mount, mount + headAnchor), '142f29a897eabb171317e3a898601b8e49136149', 'prior comparator landing');
const nextAnchor = headAnchor.replace('compare-gap-index-1.html', htmlName).replace('比較版を開く', 'Auto切替の比較版を開く');
const nextHome = one(priorHome, headAnchor, nextAnchor);
assert.equal(one(nextHome, nextAnchor, ''), baseHtml);
if (mode === '--emit') {
  const prior = [
    ['index.html', hash(priorHome)],
    ['compare-gap-index-1.html', 'f033a0c84dc5f308e2d4e0ee6d50955a5ac48181'],
    ['app-compare-gap-index-1.js', '811f665032e5045449bec8df8badd0aab6cde4be'],
    ['vr-view-compare-gap-index-1.js', 'e2c4cd457b650d2223b959b6017193dc6235cf1a'],
    ['vr-gap-index-compare-gap-index-1.js', '2d5da7bc9c7786319c7e17d05c847df605504d4b'],
  ];
  for (const [f, sha] of prior) input(join(site, f), sha);
  for (const [f] of outputs) assert(!existsSync(join(site, f)), 'would overwrite ' + f);
  for (const [f, bytes] of outputs) writeFileSync(join(site, f), bytes, {flag: 'wx'});
  writeFileSync(join(site, 'index.html'), nextHome);
} else {
  for (const [, bytes] of outputs.slice(1)) execFileSync(process.execPath, ['--input-type=module', '--check'], {input: bytes});
  // Keep the exact authored test, including its imports and the source extraction,
  // outside canonical docs/test dirs. It now resolves the exact candidate bytes.
  const tmp = mkdtempSync(resolve('auto-section-window-proof-'));
  try {
    mkdirSync(join(tmp, 'docs')); mkdirSync(join(tmp, 'tests/unit'), {recursive:true});
    for (const [f, bytes] of candidate) writeFileSync(join(tmp, f), bytes);
    writeFileSync(join(tmp, 'docs/vr-flicker-guard.js'), guard);
    const config = join(tmp, 'vitest.config.mjs');
    const test = relative(process.cwd(), join(tmp, testPath)).replaceAll('\\', '/');
    writeFileSync(config, 'export default {test:{include:[' + JSON.stringify(test) + ']}};\n');
    execFileSync(process.execPath, [resolve('node_modules/vitest/vitest.mjs'), 'run', '--config', config], {stdio:'inherit'});
  } finally {rmSync(tmp, {recursive:true, force:true});}
}
for (const [f, bytes] of outputs) console.log(hash(bytes), f);
console.log(hash(nextHome), 'index.html (existing compare anchor label/href only)');
