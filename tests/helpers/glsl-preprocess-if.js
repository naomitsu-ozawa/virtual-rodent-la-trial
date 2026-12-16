import { PART_GLSL } from '../../docs/vr-part-view.js';
// The conditional-compilation pass of glsl-preprocess.js, with #if / #elif expressions (defined(X), !, &&, ||, ==, !=, <, > on integers: SECTION_PLANES) and "NAME=value" defines. Line structure kept (one output line per source line),
// comments dropped. For the dedicated-section programs, whose text uses #if.
export function shaderSource(vrViewSource) {
  const a = vrViewSource.indexOf('const fragmentShader=`'), b = vrViewSource.indexOf('`;', a);
  if (a < 0 || b < 0) throw new Error('fragmentShader template not found');
  return vrViewSource.slice(a + 'const fragmentShader=`'.length, b).replace('${PART_GLSL}', PART_GLSL);
}
function evalCond(expr, defs, vals) {
  let e = expr.replace(/\/\/.*$/, '').trim();
  e = e.replace(/defined\s*\(\s*(\w+)\s*\)/g, (_, n) => defs.has(n) ? '1' : '0');
  e = e.replace(/\b([A-Za-z_]\w*)\b/g, m => (vals[m] !== undefined ? String(vals[m]) : '0'));
  return !!Function('return (' + e + ')')();
}
export function expandShader(text, defined0) {
  const out = [], stack = [], vals = {}, defs = new Set(defined0.map(d => { const [n, v] = d.split('='); if (v !== undefined) vals[n] = +v; return n; }));
  const on = () => stack.every(s => s.on);
  for (const raw of text.split('\n')) {
    const l = raw.trim(); let m;
    if ((m = /^#define\s+(\w+)\s*$/.exec(l)) && on()) defs.add(m[1]);
    if ((m = /^#define\s+(\w+)\s+(\w+)\s*$/.exec(l)) && on()) vals[m[1]] = /^\d+$/.test(m[2]) ? +m[2] : (vals[m[2]] ?? 0);
    if ((m = /^#ifdef\s+(\w+)/.exec(l))) { const v = defs.has(m[1]); stack.push({ on: v, taken: v }); continue; }
    if ((m = /^#ifndef\s+(\w+)/.exec(l))) { const v = !defs.has(m[1]); stack.push({ on: v, taken: v }); continue; }
    if ((m = /^#if\s+(.*)$/.exec(l))) { const v = on() ? evalCond(m[1], defs, vals) : false; stack.push({ on: v, taken: v }); continue; }
    if ((m = /^#elif\s+(.*)$/.exec(l))) { const s = stack[stack.length - 1]; const v = !s.taken && evalCond(m[1], defs, vals); s.on = v; s.taken = s.taken || v; continue; }
    if (/^#else\b/.test(l)) { const s = stack[stack.length - 1]; s.on = !s.taken; s.taken = true; continue; }
    if (/^#endif\b/.test(l)) { stack.pop(); continue; }
    if (!on()) continue;
    out.push(raw.replace(/\/\/.*$/, '').replace(/[ \t]+/g, ' ').trim());
  }
  return out.filter(Boolean).join('\n');
}
// the march loops of an expanded program: each `for(int iter=0;iter<4096;iter++){ ... }` (brace matched), in source order
export function marchLoops(text) {
  const key = 'for(int iter=0;iter<4096;iter++){', res = []; let i = 0;
  while ((i = text.indexOf(key, i)) >= 0) { let d = 0, j = i + key.length - 1; for (; j < text.length; j++) { if (text[j] === '{') d++; else if (text[j] === '}') { d--; if (d === 0) break; } } res.push(text.slice(i, j + 1)); i = j; }
  return res;
}
