// Bump the deployed build marker everywhere it appears, in one step:
//   docs/version.js (APP_VERSION / APP_BUILD), docs/version.json, and every
//   `?v=YYYYMMDD-buildN` cache-busting query in docs/*.js and docs/index.html.
//
//   node tools/bump-build.mjs          # next build number, today's date
//   node tools/bump-build.mjs 200      # explicit build number
//
// tests/static/build-consistency.test.js fails if any marker is left behind.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const versionJs = readFileSync('docs/version.js', 'utf8');
const current = versionJs.match(/const APP_BUILD='([^']+)'/)[1];
// Codex preview builds use a separate integer range to avoid collisions with
// the normal sequence. Archives and other branches keep the usual numbering.
const branch = spawnSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).stdout?.trim();
const codexPreview = branch?.startsWith('codex/');
const next = Math.floor(Number(current)) + 1;
const build = process.argv[2] || String(codexPreview ? Math.max(9001, next) : next);
if (codexPreview && (!/^9[0-9]{3}$/.test(build) || Number(build) < Math.max(9001, next))) {
  throw new Error('Codex previews require a new build number in 9001–9999 (current ' + current + ')');
}
const d = new Date();
const ymd = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')];
const version = `${ymd.join('.')}-${build}`, tag = `${ymd.join('')}-build${build}`;

const files = [...readdirSync('docs').filter(f => f.endsWith('.js')).map(f => `docs/${f}`), 'docs/index.html'];
for (const f of files) {
  let s = readFileSync(f, 'utf8');
  const before = s;
  s = s.replace(/\?v=[0-9]+-build[^'"&\s)]*/g, `?v=${tag}`); // includes free-form suffixes like -groupedcut1
  if (f === 'docs/version.js') s = s.replace(/const APP_VERSION='[^']+';/, `const APP_VERSION='${version}';`).replace(/const APP_BUILD='[^']+';/, `const APP_BUILD='${build}';`);
  if (s !== before) { writeFileSync(f, s); console.log('updated', f); }
}
writeFileSync('docs/version.json', JSON.stringify({ build, version }, null, 2) + '\n');
console.log(`build ${current} -> ${build} (${version})`);
