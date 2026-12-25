import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { shaderTemplate, preprocess } from '../helpers/glsl-preprocess.js';

// ビルド 917：光線 1 本の動き（docs/vr-view.js のループ）を JS に書き写して、断面の CT 画像と切り口を正解と比べる。
//   march：進みながら重ねる形（部位、枚数の決まっていないもの、不透明でないもの）。late：進んだ後に数える形（VRL_HIT_LATE）。plain：通常の断面だけのプログラム（奥かどうかを、断面のすぐ手前の点の組織で決める shownAt）。
//   組織は 1〜3 個（重なる、隠した部分がある）、断面は通常と組織ごとを合わせて 1〜4 枚、距離マップで先へ飛ぶ動きも入れる。
//   入れていないもの：半透明の組織、子の組織だけの断面、分析結果の領域、部位の切り口
//   late の進み方も、枚数の決まっていないプログラムのループを写したもの。ふだんの 1〜4 枚で使う区間ごとに進むループ（VRL_RUN_MARCH）は写していない（交点を調べる順番は同じ。画は実機で比べる）
const STEP = 0.01, DL = 0.01 * STEP, VOX = 0.01;
const random = seed => () => { seed = (seed + 0x6D2B79F5) >>> 0; let x = seed; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };

// 1 本の光線と、その正解（最初に見える組織の位置 first）。最初の組織が 1 歩より薄い光線は使わない（点が当たらないことがあるのは前と同じ）
function makeRay(rnd, plain = false) {
  const tissue = Array.from({ length: 1 + Math.floor(rnd() * 3) }, (_, s) => { const a = 0.05 + rnd() * 0.5; return { s, a, b: a + 0.03 + rnd() * 0.3, hidden: rnd() < 0.2 }; });
  const anchor = () => { const q = tissue[Math.floor(rnd() * tissue.length)], r = rnd(); return r < 0.3 ? q.a + (rnd() - 0.5) * 3 * STEP : r < 0.5 ? q.b + (rnd() - 0.5) * 3 * STEP : rnd() * 0.8; }, base = anchor();
  const planes = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => ({ slot: plain || rnd() < 0.3 ? -1 : Math.floor(rnd() * tissue.length), at: Math.max(0.005, rnd() < 0.4 ? base + (rnd() - 0.5) * 2 * STEP : anchor()), enter: rnd() < 0.6, clip: rnd() < 0.5 })); // slot -1：通常の断面
  const S = [-1e30, -1e30, -1e30], E = [1e30, 1e30, 1e30], has = [false, false, false];
  for (const p of planes) if (p.slot >= 0) { has[p.slot] = true; if (p.enter) S[p.slot] = Math.max(S[p.slot], p.at); else E[p.slot] = Math.min(E[p.slot], p.at); }
  let start = rnd() * STEP, end = 0.9 + rnd() * STEP, cap = null; const capOn = rnd() < 0.7;
  for (const p of planes) if (p.slot < 0 && p.clip) { if (!p.enter) end = Math.min(end, p.at); else if (p.at > start) { start = p.at; cap = p; } }
  if (start > end) return null;
  const slotAt = x => { for (const q of tissue) if (x >= q.a && x < q.b) return q.s; return -1; }, cut = (s, x) => has[s] && (x < S[s] || x > E[s]), hidden = s => s >= 0 && tissue[s].hidden, shown = x => { const s = slotAt(x); return s >= 0 && !hidden(s) && !cut(s, x); };
  const pts = [start, end, ...tissue.flatMap(q => [q.a, q.b]), ...planes.map(p => p.at)].filter(x => x >= start && x <= end).sort((a, b) => a - b); let first = 1e30, open = -1;
  for (let i = 0; i + 1 < pts.length; i++) { if (pts[i + 1] - pts[i] < 1e-12) continue; if (shown((pts[i] + pts[i + 1]) / 2)) { if (open < 0) open = pts[i]; if (first > 1e29) first = open; } else { if (open === first && pts[i] - open < STEP * 1.01) return null; open = -1; } }
  if (open === first && end - open < STEP * 1.01) return null;
  const lo = Math.max(start, ...planes.filter(p => p.slot >= 0 && p.enter).map(p => p.at)), hi = Math.min(end, ...planes.filter(p => p.slot >= 0 && !p.enter).map(p => p.at));
  const slices = [...new Set(planes.filter(p => (p.slot < 0 ? p.at >= lo - 1e-5 && p.at <= hi + 1e-5 : p.at >= Math.max(start, S[p.slot]) - 1e-5 && p.at <= Math.min(end, E[p.slot]) + 1e-5)).map(p => p.at).sort((a, b) => a - b))]; if (!slices.length) return null;
  const whole = x => planes.some(p => p.slot < 0 && p.at === x), drawn = x => { const s = slotAt(x); return whole(x) || (s >= 0 && cut(s, x - DL) !== cut(s, x + DL)); }; // その位置に CT 画像があるか（奥かどうかは見ない）
  return { tissue, planes, S, has, E, start, end, cap, capOn, slotAt, cut, hidden, shown, first, slices, whole, drawn };
}
// ループ。late：進んだ後に数える形。again：切り口でなかったとき、先頭へ戻るか（false：916 と同じく、すぐ点 t を調べる）
function trace(r, late, again = true, plain = false, rule = true) {
  const nextFace = x => r.planes.filter(p => p.slot >= 0 && p.enter && p.at > x).sort((a, b) => a.at - b.at)[0] || null, first = Math.min(...r.tissue.map(q => (r.has[q.s] ? r.S[q.s] : -1e30))), begin = first < 1e29 && first > r.start ? first : r.start; if (begin > r.end) return { slices: new Set(), n: 0 };
  let cap = r.cap, next = null, t = begin, prev = begin, k = 0, n = 0, hit = false, face = null; { const f = nextFace(cap ? cap.at : begin > r.start ? begin - 1e-6 : begin); if (!cap) cap = f; else next = f; if (!r.capOn || (cap && cap.at > r.end)) cap = null; }
  const seen = new Set(), last = -1, jump = x => { let d = 1e30; for (const q of r.tissue) d = Math.min(d, r.cut(q.s, x) ? (r.S[q.s] > x ? r.S[q.s] - x + 1.8 * VOX : 1e30) : x < q.a ? q.a - x : x > q.b ? x - q.b : 0); return d >= 2.7 * VOX ? x + STEP * Math.max(1, Math.floor((d - 1.8 * VOX) / STEP)) : 0; };
  const behind = x => { const a = x - DL, s = r.slotAt(a); return a > prev && s >= 0 && s !== last && !r.cut(s, a) && !r.hidden(s); }; // SLICE_BEHIND
  for (;;) {
    if (++n > 5000) return { n };
    if (!cap && next) { if (r.capOn && next.at <= r.end) cap = next; next = null; }
    if (t > r.end && !cap) break;
    if (!late) while (k < r.slices.length && r.slices[k] <= (cap ? Math.min(t, cap.at) : t) && !behind(r.slices[k])) seen.add(r.slices[k++]);
    if (cap && t >= cap.at) {
      const p = cap, s = r.slotAt(p.at), is = s >= 0 && !r.hidden(s) && (p.slot < 0 ? !r.cut(s, p.at) : r.cut(s, p.at - DL) && !r.cut(s, p.at + DL)); cap = null; next = nextFace(p.at + DL);
      if (is) { face = p; if (late) t = p.at; break; }
      if (again) continue; if (t > r.end) break;
    }
    const j = jump(t); if (j) { prev = j - 0.05 * STEP; t = j; continue; }
    if (r.shown(t)) { hit = true; break; } prev = t; t += STEP;
  }
  if (late) { for (const x of r.slices) { const a = x - DL, s = r.slotAt(plain ? a : x); if ((face || hit) && x > t) break; if (!(rule && hit && a > prev && s >= 0 && !r.cut(s, a) && !r.hidden(s))) seen.add(x); } } else if (!hit && !face) for (; k < r.slices.length; k++) seen.add(r.slices[k]);
  return { slices: seen, n, face, hit };
}
function run(late, again, seed, rays, plain = false, rule = true) {
  const rnd = random(seed), o = { slices: 0, lost: 0, extra: 0, faces: 0, missed: 0, most: 0 };
  for (let i = 0; i < rays; i++) {
    const r = makeRay(rnd, plain); if (!r) continue; const q = trace(r, late, again, plain, rule); o.most = Math.max(o.most, q.n); if (!q.slices) continue;
    const close = (x, y) => x !== y && Math.abs(x - y) < 3 * DL, edge = x => r.planes.some(p => close(p.at, x)) || r.tissue.some(v => Math.abs(v.a - x) < 3 * DL || Math.abs(v.b - x) < 3 * DL); // 境目が重なる所は、どちらでもよい
    for (const x of r.slices) { if (!r.drawn(x) || edge(x) || close(x, r.first)) continue; o.slices++; const should = x <= r.first; if (should && !q.slices.has(x)) o.lost++; if (!should && q.slices.has(x)) o.extra++; }
    const s = r.first < 1e29 ? r.slotAt(r.first) : -1; if (r.capOn && s >= 0 && !edge(r.first) && r.cut(s, r.first - DL) && !r.cut(s, r.first + DL)) { o.faces++; if (q.face?.at !== r.first) o.missed++; } // 最初に見えるのが切り口の光線は、そこで止まる
  }
  return o;
}

describe('ビルド 917：断面の CT 画像と切り口（光線の動きを書き写した計算）', () => {
  it('どちらの形でも、手前の CT 画像は消えず、奥の CT 画像は重ならず、切り口を見落とさない。必ず終わる', () => {
    for (const late of [false, true]) for (const seed of [7, 21]) { const o = run(late, true, seed, 120000); expect(o, JSON.stringify({ late, seed, o })).toMatchObject({ lost: 0, extra: 0, missed: 0 }); expect(o.slices).toBeGreaterThan(20000); expect(o.faces).toBeGreaterThan(2000); expect(o.most).toBeLessThan(200); }
  });
  it('通常の断面だけのプログラムでも、手前の CT 画像は消えず、奥の CT 画像は重ならない。奥を除く決まりを外すと、奥の CT 画像が重なる', () => {
    for (const seed of [7, 21]) { const o = run(true, true, seed, 120000, true); expect(o, JSON.stringify({ seed, o })).toMatchObject({ lost: 0, extra: 0 }); expect(o.slices).toBeGreaterThan(20000); expect(o.most).toBeLessThan(200); }
    expect(run(true, true, 7, 120000, true, false).extra).toBeGreaterThan(0);
  });
  it('CT 画像が不透明なとき、最初の CT 画像の 1 歩先で光線を止めても、その CT 画像が見えるか・手前の組織に当たるかは変わらない', () => {
    const rnd = random(11); let shown = 0, behind = 0, shorter = 0;
    for (let i = 0; i < 120000; i++) {
      const r = makeRay(rnd, true); if (!r) continue; const x = r.slices[0], a = trace(r, true, true, true), b = trace({ ...r, end: Math.min(r.end, x + STEP), slices: [x] }, true, true, true); // endT=min(endT,sliceT[i]+step);nSlice=i+1;
      expect(b.slices.has(x)).toBe(a.slices.has(x)); if (a.slices.has(x)) shown++; else { behind++; expect(a.hit && b.hit).toBe(true); expect(b.n).toBe(a.n); } if (b.n < a.n) shorter++;
    }
    expect(shown).toBeGreaterThan(5000); expect(behind).toBeGreaterThan(5000); expect(shorter).toBeGreaterThan(5000);
  });
  it('この計算は、前の誤りを見つけられる：切り口でない交点の後に先頭へ戻らないと、CT 画像が消え、切り口を見落とす', () => {
    const o = run(false, false, 7, 120000); expect(o.lost).toBeGreaterThan(0); expect(o.missed).toBeGreaterThan(0);
  });
  it('書き写した元の文が、シェーダーにある', () => {
    const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8'), t = preprocess(shaderTemplate(src), new Set(['VRL_CHILDREN', 'VRL_SEGCUT', 'VRL_NO_GENERAL', 'VRL_OPAQUE'])), m = t.slice(t.indexOf('void main'));
    let at = -1; for (const line of ['if(capT<0.0&&sgNT>=0.0){if(capOn!=0&&sgNT<=endT){capT=sgNT;capPlane=sgNP;}sgNT=-1.0;}', 'if(t>endT&&capT<0.0)break;', 'while(HAS_SLICE&&SLICE_HEAD<=(capT>=0.0?min(t,capT):t)&&!SLICE_BEHIND(SLICE_HEAD)){', 'if(capT>=0.0&&t<capT){}else', 'sgNT=pi>=0?ft:-1.0;', 'lastIndex=ci;previousT=t;t+=step;continue;']) { const i = m.indexOf(line, at + 1); expect(i, line).toBeGreaterThan(at); at = i; }
    expect(t.replace(/\s+/g, '')).toContain('intsi=segmentIndexAt(tc);if(si<0||si==inIdx)returnfalse;if(segCutAt(si,ta,tc,p))returnfalse;returnshownHere(tc,si);');
  });
});
