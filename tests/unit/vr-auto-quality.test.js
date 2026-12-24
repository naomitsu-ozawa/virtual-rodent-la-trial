import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createAutoQuality, createCutWatch, AUTO_WINDOW, autoTop, autoBottom, AUTO_TOPS, AUTO_BOTTOMS, marchStep, STEP_VOXELS } from '../../docs/vr-auto-quality.js';
import * as THREE from '../../docs/vendor/three@0.186.0/build/three.module.js';
import { createScaleGuard } from '../../docs/vr-flicker-guard.js';

// 自動のボリューム解像度（ビルド 914 の仕様）: 10 % ずつ、0.2 秒ごと、間に合わないときだけ下げ、上限と下限の間だけを動く。間に合った解像度は、給電ありとなしで別に覚える
const BUDGET = 1000 / 72, src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const win = (list, o = {}) => ({ frames: list.length, span: list.reduce((a, b) => a + b, 0), longest: Math.max(...list), budget: BUDGET, ctx: 'a', cover: 1e6, power: false, ...o });
const ok = n => Array(n).fill(BUDGET);
// unit = 100 % のときのボリュームの GPU 時間（画素数に比例）、rest = そのほか
const sample = (aq, unit, { rest = 1, ...o } = {}) => win(Array(14).fill(Math.max(BUDGET, (unit * aq.f ** 2 + rest) * 1.15)), o);
const run = (aq, unit, n, o) => Array.from({ length: n }, () => { aq.update(sample(aq, unit, o)); return aq.f; });
const started = o => { const aq = createAutoQuality(o); aq.update(win(ok(14))); return aq; }; // 最初の 1 回は、給電の有無を知るだけ

describe('上限と下限', () => {
  it('選べる値は 上限 100・90・80 %、下限 50・60・70 %。初期値は 100 % と 50 %', () => {
    expect(AUTO_TOPS).toEqual([1, 0.9, 0.8]); expect(AUTO_BOTTOMS).toEqual([0.5, 0.6, 0.7]);
    for (const bad of [undefined, null, -1, 7]) { expect(autoTop(bad)).toBe(1); expect(autoBottom(bad)).toBe(0.5); }
  });
  it('どの組み合わせでも、重さや給電がどう変わっても、下限より下がらず上限を超えない', () => {
    for (const top of AUTO_TOPS) for (const bottom of AUTO_BOTTOMS) for (const known of [null, [1, 10], [10, 1], ['x', -3]]) {
      const aq = createAutoQuality({ top, bottom, known }); expect(aq.f).toBeGreaterThanOrEqual(bottom); expect(aq.f).toBeLessThanOrEqual(top);
      const all = [...run(aq, 90, 40), ...run(aq, 90, 20, { power: true }), ...run(aq, 1, 400, { ctx: 'b' }), ...run(aq, 25, 60, { ctx: 'c', power: true })];
      expect(Math.min(...all)).toBeGreaterThanOrEqual(bottom); expect(Math.max(...all)).toBeLessThanOrEqual(top); expect(all[39]).toBe(bottom); expect(all[459]).toBe(top);
    }
  });
  it('メニューで変えると、すぐにその範囲に入る', () => {
    const aq = started(); aq.setRange(0.8, 0.5); expect(aq.f).toBe(0.8); run(aq, 90, 10); expect(aq.f).toBe(0.5); aq.setRange(0.8, 0.7); expect(aq.f).toBe(0.7); expect(aq.range).toEqual([0.7, 0.8]);
  });
});

describe('下げ方', () => {
  it('0.2 秒ごとに 10 % ずつ: 100 → 90 → 80 → 70 → 60 → 50 で止まる（下限 70 % まで 0.6 秒）', () => { expect(AUTO_WINDOW).toBe(200); expect(run(started(), 90, 7)).toEqual([0.9, 0.8, 0.7, 0.6, 0.5, 0.5, 0.5]); });
  it('下がるときは、給電が変わったとき以外は 1 回に 1 段（まだ遅れていない段は飛ばさない。急に大きく映ったときも同じ）', () => {
    const aq = started(); let prev = aq.f;
    for (let i = 0; i < 600; i++) { const h = (i * 7919) % 97; aq.update(sample(aq, h, { ctx: String(i >> 4), cover: 1e5 * (1 + h) })); expect(Math.abs(aq.f - prev)).toBeLessThan(0.1001); prev = aq.f; }
    // 50 % を覚えて開いて 100 % に上がった直後、読み込みなどで計測が途切れ、そのあと 1 回遅れたとき
    const b = createAutoQuality({ known: [5, 0] }); run(b, 1, 27); expect(b.f).toBe(1); b.pause(); run(b, 1, 11); b.pause(); b.update(win(Array(12).fill(BUDGET * 1.2))); expect(b.f).toBe(0.9);
    const c = createAutoQuality({ known: [5, 0] }); run(c, 1, 27); for (let i = 0; i < 12; i++) { run(c, 1, 1); c.pause(); } expect(c.f).toBe(1); c.update(win(Array(12).fill(BUDGET * 1.2))); expect(c.f).toBe(0.9);
  });
  it('間に合っているあいだは下げない。大きく映っていても', () => {
    const aq = started(); for (let i = 0; i < 400; i++) aq.update(win(Array(14).fill(BUDGET * 1.01), { cover: 1e4 * 1.2 ** (i % 40) })); expect(aq.f).toBe(1);
  });
  it('1 コマだけの長い遅れ（読み込みなど）では下げない。何コマか抜けたときと、全部のコマが少しずつ遅いときは下げる', () => {
    const after = (...w) => { const aq = started(); for (const v of w) aq.update(win(v)); return aq.f; };
    expect(after(ok(14))).toBe(1); expect(after([...ok(5), 220])).toBe(1); expect(after([...ok(13), 2 * BUDGET])).toBe(1);
    expect(after([...ok(12), 2 * BUDGET, 2 * BUDGET])).toBe(0.9); expect(after(Array(14).fill(14.7))).toBe(0.9);
  });
  it('間に合っているときの、時計の細かい揺れだけでは下げない（Quest 3 の 90° で、80 % のまま 72 fps だったときの実際のコマの間隔）', () => {
    const iv = '16 13 14 13 14 14 14 15 13 15 14 14 16 13 12 14 14 14 14 14 14 15 13 13 14 14 15 14 13 14 14 14 14 18 11 13 14 13 15 16 14 23 14 15 14 15'.split(' ').map(Number);
    for (let o = 0; o < iv.length; o++) { const aq = started(); for (let k = 0; k < 40; k++) { aq.update(win(Array.from({ length: 14 }, (_, j) => iv[(o + 14 * k + j) % iv.length] * BUDGET / 14.1))); expect(aq.f, String(o)).toBe(1); } }
  });
  it('1 秒に何回か 1 コマずつ抜けるときも下げる（0.2 秒だけ見ると分からない遅れ）', () => {
    const one = [...ok(13), 2 * BUDGET], aq = started(); for (let i = 0; i < 4; i++) { aq.update(win(one)); expect(aq.f).toBe(1); } aq.update(win(one)); expect(aq.f).toBe(0.9);
  });
});

describe('戻し方', () => {
  it('間に合っていれば、1 秒ごとに 10 % ずつ、上限まで戻る', () => {
    const aq = started({ top: 0.9 }); run(aq, 90, 8); const t = run(aq, 2, 21, { ctx: 'b' }), ups = [...new Set(t)]; expect(ups).toEqual([0.5, 0.6, 0.7, 0.8, 0.9]); expect(t.at(-1)).toBe(0.9); expect(t.indexOf(0.6)).toBe(4);
  });
  it('重い場面が続くとき、上を試すのは 20 分で 13 回まで（間隔は 4 倍ずつ、最長 2 分）。試すのは上限と 1 つ上だけで、だめなら 0.4 秒以内（遅れが 5 % 以下のわずかなときは 1 秒以内）に元の解像度へ 1 回で戻る', () => {
    for (const unit of [14, 16, 20, 26, 34]) {
      const aq = started(); run(aq, unit, 20); const t = run(aq, unit, 6000), low = Math.min(...t); let ups = 0, up = 0;
      for (let i = 1; i < t.length; i++) { if (t[i] > t[i - 1]) { ups++; expect(t[i - 1]).toBe(low); expect([1, Math.round(low * 10 + 1) / 10]).toContain(t[i]); } if (t[i] < t[i - 1]) expect(t[i]).toBe(low); up = t[i] > low ? up + 1 : 0; expect(up).toBeLessThanOrEqual((unit * t[i] ** 2 + 1) * 1.15 > BUDGET * 1.05 ? 2 : 5); }
      expect(ups).toBeLessThanOrEqual(13); // 13: わずかな遅れは 1 秒かけて分かるので、1 度だけ早めに試し直す
    }
  });
  it('1 回だけの遅れで下がっても、4 秒以内に戻る', () => { const aq = started(); run(aq, 5, 4); aq.update(win(Array(12).fill(BUDGET * 1.2))); expect(aq.f).toBe(0.9); run(aq, 5, 20); expect(aq.f).toBe(1); });
  it('離れて小さく映ったら、だめだった段もまた試す', () => {
    const aq = started(); run(aq, 30, 10); const low = aq.f; expect(low).toBeLessThan(1); run(aq, 5, 40, { cover: 3e5 }); expect(aq.f).toBe(1);
  });
  it('段の動きは、明滅を防ぐ処理に止められない', () => {
    const g = createScaleGuard({ lowBelow: 1 }), aq = started(); let t = 0; const seen = [];
    for (const unit of [...Array(8).fill(90), ...Array(40).fill(2)]) { aq.update(sample(aq, unit, { ctx: String(unit) })); for (let i = 0; i < 14; i++) { seen.push(g.step(aq.f, t)); expect(seen.at(-1)).toBe(aq.f); t += 14; } }
    expect(new Set(seen)).toEqual(new Set([1, 0.9, 0.8, 0.7, 0.6, 0.5])); expect(g.freezes).toBe(0);
  });
});

// Quest 3 の実測（腹部、給電なし、周辺の簡略化「強」）: 90 % は 100 % より重い。100 % だけに、Quest 自身の周辺の簡略化が効くため
const quest = (aq, ms, o) => { aq.update(win(Array(14).fill(Math.max(BUDGET, ms[Math.round(aq.f * 10)] * 1.2)), { mode: 2, ...o })); return aq.f; };
const quests = (aq, ms, n, o) => Array.from({ length: n }, () => quest(aq, ms, o));
const LIGHT = { 10: 11.2, 9: 12.3, 8: 10.9, 7: 10, 6: 9, 5: 8 }, HEAVY = { 10: 13, 9: 13.5, 8: 11, 7: 10, 6: 9, 5: 8 }, VERY = { 10: 16, 9: 16, 8: 14, 7: 11, 6: 10, 5: 9 };
describe('90 % が 100 % より重い場面（ビルド 916）', () => {
  it('80 % に下がっても、90 % で止まらずに 100 % に戻る。70 % を覚えていても、開いてから 6 秒以内に 100 %', () => {
    const aq = started(); quests(aq, VERY, 8); expect(aq.f).toBe(0.7); const t = quests(aq, LIGHT, 60); expect(t.at(-1)).toBe(1); expect(t.indexOf(1)).toBeLessThanOrEqual(30); expect(new Set(t.slice(t.indexOf(1) + 12))).toEqual(new Set([1]));
    const b = createAutoQuality({ known: [7, 10] }); const u = quests(b, LIGHT, 31); expect(u.at(-1)).toBe(1); expect(u).not.toContain(0.9); expect(u.filter((v, i) => i && v !== u[i - 1])).toEqual([1]);
  });
  it('90 % が 100 % より重いと分かったあとは、下がるときも 90 % を通らない。周辺の簡略化を変えると忘れる', () => {
    const aq = started(); quests(aq, HEAVY, 6); expect(aq.f).toBe(0.8); quests(aq, LIGHT, 40); expect(aq.f).toBe(1);
    expect(quests(aq, HEAVY, 3).filter(v => v === 0.9)).toEqual([]); expect(aq.f).toBe(0.8); quests(aq, LIGHT, 60); expect(aq.f).toBe(1);
    expect(quests(aq, HEAVY, 1, { mode: 0 })).toEqual([0.9]);
  });
  it('前より軽くなった場面で 100 % に戻れたら、80 % を重いと決めつけない', () => {
    const aq = started(); quests(aq, VERY, 8); quests(aq, LIGHT, 60); expect(aq.f).toBe(1); const t = quests(aq, HEAVY, 3); expect(t).toContain(0.8); expect(t).not.toContain(0.7);
  });
  it('100 % が重く 80 % が間に合う場面では、ほとんどの時間が 80 % 以上', () => {
    const aq = started(); const t = quests(aq, HEAVY, 6000).sort((a, b) => a - b); expect(t[0]).toBe(0.8); expect(t[3000]).toBe(0.8);
  });
  it('別の向きから見たら（30 度以上）、長い待ちの途中でも 5 秒以内に 100 % を試す。向きが変わらなければ待つ', () => {
    const at = d => [Math.sin(d * Math.PI / 180), 0, Math.cos(d * Math.PI / 180)], up = (deg, n) => { const aq = started(); quests(aq, HEAVY, 1500, { view: at(0) }); while (aq.f !== 0.8) quest(aq, HEAVY, { view: at(0) }); return quests(aq, LIGHT, n, { view: at(deg) }).indexOf(1); };
    expect(up(35, 60)).toBeGreaterThanOrEqual(0); expect(up(35, 60)).toBeLessThanOrEqual(26); expect(up(10, 26)).toBe(-1);
  });
});

// Quest 3 の実測（腹部、給電なし、100 % のまま、専用断面を付け直したとき）: 48〜57 ms のコマが 1 つ出て、1 秒まで遅れ、そのあとは間に合う。0.4 秒を過ぎた後の遅れは 0〜7 %
describe('断面や表示が変わった直後の遅れ（ビルド 916）', () => {
  const w = (frames, span, longest, o) => ({ ...win(ok(14)), mode: 2, ...o, frames, span, longest }), rest = (aq, n, o) => { for (let i = 0; i < n; i++) aq.update(win(ok(14), { mode: 2, ...o })); };
  it('止まっていた断面や表示が変わった直後の 1.2 秒は、作り直しの遅れでは下げない', () => {
    const aq = started(); rest(aq, 10, { cut: 1 });
    for (const [f, t, l, ctx, cut] of [[14, 213, 26.8, 'b', 2], [9, 201, 49.4, 'c', 3], [14, 209.4, 16.2, 'c', 3], [14, 209.9, 20.2, 'c', 3]]) { aq.update(w(f, t, l, { ctx, cut })); expect(aq.f).toBe(1); }
    rest(aq, 10, { ctx: 'c', cut: 3 }); expect(aq.f).toBe(1);
    aq.update(w(11, 209.9, 51.9, { ctx: 'c', cut: 4 })); expect(aq.f).toBe(1); // 断面だけが動いたとき
  });
  it('変わった直後のわずかな遅れは、待ちが終わった後の「直近 1 秒」に残さない（Quest 3 の記録そのまま）', () => {
    const aq = started(); rest(aq, 10, { cut: 7 }); const t = [];
    for (const [f, s, l, ctx, cut] of [[14, 204.7, 22.5, 'b', 8], [11, 205.4, 57.1, 'c', 9], [14, 201.7, 16.3, 'c', 9], [14, 204.2, 16.6, 'c', 9], [14, 205.6, 21.1, 'c', 9], [15, 208, 14.4, 'c', 9], [15, 209.4, 14.5, 'c', 9], [15, 207.3, 14.8, 'c', 9]]) { aq.update(w(f, s, l, { ctx, cut })); t.push(aq.f); }
    expect(t).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
  });
  it('表示の変化が 0.2 秒ずれて 2 回に分かれ、遅れが 1 秒続いても下げない（Quest 3 の記録そのまま）', () => {
    const aq = started(); rest(aq, 10, { cut: 13 });
    for (const [f, s, l, ctx, cut] of [[15, 221.4, 27.4, 'b', 13], [10, 210.2, 54.4, 'c', 14], [15, 214.8, 16, 'c', 14], [14, 203.2, 18.6, 'c', 14], [14, 212.6, 20.8, 'c', 14], [15, 208.9, 15.2, 'c', 14]]) { aq.update(w(f, s, l, { ctx, cut })); expect(aq.f).toBe(1); }
    rest(aq, 10, { ctx: 'c', cut: 14 }); expect(aq.f).toBe(1);
    const c = started(); rest(c, 10, { cut: 12 }); // 最初の窓で 1 コマ抜け、10 % 遅れたとき
    for (const [f, s, l, ctx, cut] of [[13, 211, 27.5, 'b', 13], [14, 204, 16, 'c', 14], [14, 203, 17, 'c', 14], [14, 208, 24, 'c', 14], [15, 209, 15, 'c', 14]]) { c.update(w(f, s, l, { ctx, cut })); expect(c.f).toBe(1); }
    // 遅れの判定（1 コマの 0.6 以上）に届かない遅れだけのときも、待ちの後に残さない
    const b = started(); rest(b, 10, { cut: 8 });
    for (const [f, s, l, ctx, cut] of [[14, 208.2, 27.5, 'b', 9], [12, 203.7, 47.8, 'c', 10], [15, 206.6, 15.4, 'c', 10], [14, 211.9, 24, 'c', 10], [15, 210.1, 15, 'c', 10], [15, 208.5, 14.4, 'c', 10], [15, 208.5, 14.4, 'c', 10]]) { b.update(w(f, s, l, { ctx, cut })); expect(b.f).toBe(1); }
  });
  it('2 秒以上間に合っている途中の、1 回（0.2 秒）だけの軽い遅れでは下げない。次も遅れたら下げる。大きな遅れはすぐ下げる', () => {
    const once = [13, 204, 26.7]; // 実機の記録：2 コマ分の遅れ
    const aq = started(); rest(aq, 10); aq.update(w(...once)); expect(aq.f).toBe(1); rest(aq, 25); expect(aq.f).toBe(1); aq.update(w(...once)); expect(aq.f).toBe(1);
    const b = started(); rest(b, 10); b.update(w(...once)); b.update(w(14, 209.8, 21)); expect(b.f).toBe(0.9); // 続けて遅れたとき
    const c = started(); rest(c, 10); c.update(w(10, 208, 27)); expect(c.f).toBe(0.9); // 15 % 以上
    const d = started(); rest(d, 5); d.update(w(...once)); expect(d.f).toBe(0.9); // 間に合ってから 2 秒たっていない
  });
  it('軽い遅れが 1 秒ごとに続くときは、下げる', () => {
    const aq = started(); rest(aq, 10); const t = []; for (let i = 0; i < 4; i++) { aq.update(w(13, 204, 26.7)); t.push(aq.f); rest(aq, 4); } expect(t[0]).toBe(1); expect(t.at(-1)).toBeLessThan(1);
  });
  it('本当に重くなったときは 0.4 秒のあとに下がる。抜けたコマがなく少しだけ重いときは、変わった直後でも待たずに下がる。あったときは 1.2 秒のあと', () => {
    const aq = started(); rest(aq, 10); expect(quests(aq, VERY, 7, { ctx: 'b' })).toEqual([1, 1, 0.9, 0.8, 0.7, 0.7, 0.7]);
    const c = started(); rest(c, 10); expect(quests(c, HEAVY, 1, { ctx: 'b' })).toEqual([0.9]);
    const d = started(); rest(d, 10); d.update(w(11, 205.4, 57.1, { ctx: 'b' })); expect(quests(d, HEAVY, 7, { ctx: 'b' })).toEqual([1, 1, 1, 1, 1, 0.9, 0.8]);
    const b = started(); rest(b, 10); expect(quests(b, VERY, 1)).toEqual([0.9]);
  });
  it('断面を動かし続けている間は、最初の 0.4 秒のあと、毎回下がる判断をする', () => {
    const aq = started(); rest(aq, 10, { cut: 0 }); let c = 0; const t = Array.from({ length: 8 }, () => quest(aq, VERY, { cut: ++c })); expect(t).toEqual([1, 1, 0.9, 0.8, 0.7, 0.7, 0.7, 0.7]);
  });
  it('重い場面で断面を 1〜3 秒おきに動かし続けても、遅れたコマは 10 % まで、続くのは 2.5 秒まで', () => {
    // 1 コマずつの模擬計算（10 分）。60 % なら間に合い、70 % で 3.5 %、100 % で 29 % 遅れる場面。間隔は ±10 % ゆらす
    const play = (every, seed) => {
      let x = seed; const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648), aq = createAutoQuality(); let t = 0, at = 0, prev = 0, skip = 0, n = 0, long = 0, cut = 0, next = 5000, late = 0, all = 0, now = 0, most = 0;
      while (t < 600000) {
        const dt = BUDGET * Math.max(1, 0.97 + 0.5 * (aq.f ** 2 - 0.36)); t += dt; all++; if (dt > BUDGET * 1.02) { late++; most = Math.max(most, now += dt); } else now = 0;
        if (t >= next) { cut++; next += every * 1000 * (0.9 + 0.2 * rnd()); }
        if (skip > 0) { skip--; n = long = 0; at = prev = t; } else { n++; long = Math.max(long, t - prev); prev = t; }
        if (t - at >= AUTO_WINDOW) { if (aq.update({ frames: n, span: t - at, longest: long, budget: BUDGET, ctx: 'a', mode: 2, cut, cover: 1e6, view: [0, 0, 1], power: false }).changed) skip = 4; n = long = 0; at = t; }
      }
      return [late / all, most];
    };
    for (const every of [1, 1.2, 1.5, 2, 2.5, 3]) for (const seed of [1, 2, 3]) { const [part, most] = play(every, seed); expect(part, `${every} 秒おき`).toBeLessThan(0.1); expect(most, `${every} 秒おき`).toBeLessThan(2500); }
  });
  it('100 % が 3 % だけ重い場面で断面を 2 秒おきに動かし続けても、100 % に居続けるのは 10 秒まで（コマは 1/72 秒の倍数でしか出ない）', () => {
    const play = (every, seed) => {
      let x = seed; const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648), aq = createAutoQuality(); let t = 0, at = 0, prev = 0, skip = 0, n = 0, long = 0, cut = 0, next = 5000, debt = 0, high = 0, now = 0, most = 0;
      while (t < 600000) {
        debt = Math.max(0, debt + (aq.f > 0.95 ? 0.03 : -0.03)); let dt = BUDGET; if (debt >= 1) { debt -= 1; dt *= 2; } dt += rnd() - 0.5; t += dt; if (aq.f > 0.95) { high += dt; most = Math.max(most, now += dt); } else now = 0;
        if (t >= next) { cut++; next += every * 1000 * (0.9 + 0.2 * rnd()); }
        if (skip > 0) { skip--; n = long = 0; at = prev = t; } else { n++; long = Math.max(long, t - prev); prev = t; }
        if (t - at >= AUTO_WINDOW) { if (aq.update({ frames: n, span: t - at, longest: long, budget: BUDGET, ctx: 'a', mode: 2, cut, cover: 1e6, view: [0, 0, 1], power: false }).changed) skip = 4; n = long = 0; at = t; }
      }
      return [high / t, most];
    };
    for (const every of [1.5, 2, 3]) for (const seed of [1, 2, 3, 4]) { const [part, most] = play(every, seed); expect(part, `${every} 秒おき`).toBeLessThan(0.25); expect(most, `${every} 秒おき`).toBeLessThan(10000); }
  });
  it('変わった直後に給電や範囲を変えたら、待つのをやめる', () => {
    const jolt = [11, 205.4, 57.1], slow = [14, 14 * BUDGET * 1.08, 15];
    const a = started(); rest(a, 10, { cut: 1 }); a.update(w(...jolt, { cut: 2 })); a.setRange(1, 0.6); a.update(w(...slow, { cut: 2 })); expect(a.f).toBe(0.9);
    const b = started({ known: [10, 10] }); for (const power of [true, false]) { rest(b, 12, { cut: power ? 1 : 2, power }); } b.update(w(...jolt, { cut: 3 })); b.update(w(13, 190, 15, { cut: 3, power: true })); b.update(w(...slow, { cut: 3, power: true })); expect(b.f).toBeLessThan(1);
  });
  it('軽い遅れを 1 回見送った直後に範囲や周辺の簡略化を変えたら、見送ったことは忘れる', () => {
    const once = [13, 204, 26.7], small = [14, 14 * BUDGET * 1.025, 14.5];
    const a = started(); rest(a, 10); a.update(w(...once)); a.setRange(1, 0.6); a.update(w(...small)); expect(a.f).toBe(1);
    const b = started(); rest(b, 10); b.update(w(...once)); b.update(w(...small, { mode: 0 })); expect(b.f).toBe(1);
  });
  it('表示や断面が変わった後に下がったときは、少し前に上げたばかりでも 2 秒で試す（8 秒待たない）', () => {
    const aq = started(); quests(aq, HEAVY, 4); quests(aq, LIGHT, 20); expect(aq.f).toBe(1); rest(aq, 10); quests(aq, HEAVY, 7, { cut: 2 }); expect(aq.f).toBe(0.8);
    const t = quests(aq, LIGHT, 30, { cut: 2 }); expect(t.indexOf(1)).toBeGreaterThanOrEqual(0); expect(t.indexOf(1)).toBeLessThanOrEqual(11);
  });
});

describe('向きや距離を変えながら見る（だめだった場所を、すべて覚える）', () => {
  const at = d => [Math.sin(d * Math.PI / 180), 0, Math.cos(d * Math.PI / 180)], count = t => t.filter((v, i) => i && v > t[i - 1]).length;
  it('どこから見ても重い標本のまわりを歩き続けても、上を試すのは 20 分で 60 回まで', () => {
    for (const speed of [2, 6, 20]) { const aq = started(), t = []; for (let i = 0; i < 6000; i++) t.push(quest(aq, HEAVY, { view: at(i * speed / 5) })); expect(count(t), String(speed)).toBeLessThanOrEqual(60); expect(t.filter(v => v >= 0.8).length / t.length).toBeGreaterThan(0.99); }
  });
  it('重い場所で 70 % に下がったあと、80 % が間に合う場所に移って動き続けても、70 % に残らない', () => {
    for (const speed of [2, 6, 20]) { const aq = started(); quests(aq, VERY, 30, { view: at(0) }); expect(aq.f).toBe(0.7); const t = []; for (let i = 0; i < 3000; i++) t.push(quest(aq, HEAVY, { view: at(40 + i * speed / 5) })); expect(t.slice(60).filter(v => v < 0.8).length, String(speed)).toBe(0); }
  });
  it('40 度離れた 2 か所を行き来しても、間に合う場所では 3 秒以内に 80 % に戻る', () => {
    for (const stay of [25, 50, 100]) { const aq = started(); let low = 0, all = 0; for (let k = 0; k < 60; k++) { quests(aq, VERY, stay, { view: at(0) }); const t = quests(aq, HEAVY, stay, { view: at(40) }); if (k > 2) { all += t.length - 15; low += t.slice(15).filter(v => v < 0.8).length; } } expect(low / all, String(stay)).toBeLessThan(0.05); }
  });
  it('近づいたり離れたりを繰り返しても、どちらも重ければ試し続けない', () => { const aq = started(), t = []; for (let i = 0; i < 6000; i++) t.push(quest(aq, HEAVY, { view: at(0), cover: i % 100 < 50 ? 1e6 : 4e5 })); expect(count(t)).toBeLessThanOrEqual(20); });
  it('長い待ちの途中でも、離れて小さく映ったら 5 秒以内に 100 % を試す', () => { const aq = started(); quests(aq, HEAVY, 1500, { view: at(0) }); while (aq.f !== 0.8) quest(aq, HEAVY, { view: at(0) }); const t = quests(aq, LIGHT, 40, { view: at(0), cover: 3e5 }); expect(t.indexOf(1)).toBeGreaterThanOrEqual(0); expect(t.indexOf(1)).toBeLessThanOrEqual(26); });
  it('80 % で落ち着いているときに 1 回だけ遅れても、3 秒以内に 80 % に戻る。60 秒に 1 回遅れても、ほとんどの時間が 80 %', () => {
    const one = aq => aq.update(win(Array(12).fill(BUDGET * 1.2), { mode: 2, view: at(0) }));
    for (const wait of [300, 700, 1500, 1637]) { const aq = started(); quests(aq, HEAVY, wait, { view: at(0) }); while (aq.f !== 0.8) quest(aq, HEAVY, { view: at(0) }); quests(aq, HEAVY, 26, { view: at(0) }); if (aq.f !== 0.8) continue; one(aq); expect(aq.f).toBe(0.7); const t = quests(aq, HEAVY, 60, { view: at(0) }); expect(t.indexOf(0.8), String(wait)).toBeGreaterThanOrEqual(0); expect(t.indexOf(0.8), String(wait)).toBeLessThanOrEqual(15); }
    const aq = started(), t = []; for (let i = 0; i < 6000; i++) { if (i % 300 === 299) one(aq); else quest(aq, HEAVY, { view: at(0) }); t.push(aq.f); } expect(t.filter(v => v < 0.8).length / t.length).toBeLessThan(0.08);
  });
  it('80 % で待っているどの時点でも、別の向きから見たら 5 秒以内に 100 % を試す', () => {
    for (let wait = 40; wait < 700; wait += 37) { const aq = started(); quests(aq, HEAVY, wait, { view: at(0) }); while (aq.f !== 0.8) quest(aq, HEAVY, { view: at(0) }); const k = quests(aq, HEAVY, 40, { view: at(60) }).indexOf(1); expect(k, String(wait)).toBeGreaterThanOrEqual(0); expect(k, String(wait)).toBeLessThanOrEqual(26); }
  });
  it('断面を動かし終わると、だめだった場所を忘れて 5 秒ほどで試す。動かしているあいだは試さない。周辺の簡略化を変えたときも忘れる', () => {
    const aq = started(); quests(aq, HEAVY, 1500, { view: at(0), cut: 'a' }); while (aq.f !== 0.8) quest(aq, HEAVY, { view: at(0), cut: 'a' });
    const m = []; for (let i = 0; i < 100; i++) m.push(quest(aq, HEAVY, { view: at(0), cut: 'm' + i })); expect(count(m)).toBeLessThanOrEqual(1); while (aq.f !== 0.8) quest(aq, HEAVY, { view: at(0), cut: 'm99' });
    const t = quests(aq, LIGHT, 40, { view: at(0), cut: 'b' }); expect(t.indexOf(1)).toBeGreaterThanOrEqual(0); expect(t.indexOf(1)).toBeLessThanOrEqual(32);
    const b = started(); quests(b, HEAVY, 1500, { view: at(0) }); while (b.f !== 0.8) quest(b, HEAVY, { view: at(0) }); const u = quests(b, LIGHT, 40, { view: at(0), mode: 1 }); expect(u.indexOf(1)).toBeGreaterThanOrEqual(0); expect(u.indexOf(1)).toBeLessThanOrEqual(20);
  });
  it('向きを変えた直後だけ重くて 70 % まで下がったときは、2 秒後に 80 % を試し、間に合えばそこに留まる（Quest 3 の頭部 90° の実測）', () => {
    const aq = started(), t = []; for (let i = 0; i < 100; i++) t.push(quest(aq, i < 4 ? { ...HEAVY, 8: 20 } : HEAVY, { view: at(0) }));
    const low = t.findIndex(v => v === 0.7), back = t.findIndex((v, i) => i > low && v === 0.8); expect(low).toBeGreaterThan(-1); expect(back - low).toBeLessThanOrEqual(12); expect(t.slice(back + 1, back + 30).every(v => v >= 0.8)).toBe(true);
  });
  it('80 % で落ち着いてから向きを変え、最初の 1 秒だけ重いときも、2 秒後に 80 % へ戻る', () => {
    const aq = started(); quests(aq, HEAVY, 200, { view: at(0) }); while (aq.f !== 0.8) quest(aq, HEAVY, { view: at(0) }); quests(aq, HEAVY, 15, { view: at(0) }); expect(aq.f).toBe(0.8);
    const t = []; for (let i = 0; i < 80; i++) t.push(quest(aq, i < 5 ? { ...HEAVY, 8: 20 } : HEAVY, { view: at(90) })); const low = t.indexOf(0.7), back = t.findIndex((v, i) => i > low && v === 0.8); expect(low).toBeGreaterThan(-1); expect(back - low).toBeLessThanOrEqual(12);
  });
  it('80 % に上げた直後に向きを変え、最初の 1 秒だけ重いときも、5 秒以内に 80 % へ戻る（Quest 3 の頭部 270° → 90° の実測）', () => {
    for (let after = 1; after < 10; after++) { const aq = started(); quests(aq, HEAVY, 200, { view: at(0) }); quests(aq, VERY, 300, { view: at(0) }); while (aq.f !== 0.8) quest(aq, VERY, { view: at(0), cut: 1 });
      for (let i = 1; i < after; i++) quest(aq, HEAVY, { view: at(0), cut: 1 }); const t = []; for (let i = 0; i < 80; i++) t.push(quest(aq, i < 5 ? { ...HEAVY, 8: 20 } : HEAVY, { view: at(90), cut: 1 }));
      const low = t.indexOf(0.7), back = t.findIndex((v, i) => i > low && v === 0.8); expect(low, String(after)).toBeGreaterThan(-1); expect(back, String(after)).toBeGreaterThan(-1); expect(back - low, String(after)).toBeLessThanOrEqual(25); }
  });
  it('上げて 1 秒間に合った後の 1 回の遅れは、1 度目だけ 2 秒あまりで試し直す。2 度目からと、上げてすぐ遅れたときは、前と同じだけ待つ', () => {
    const run = late => { const aq = started(); quests(aq, HEAVY, 200, { view: at(0) }); quests(aq, VERY, 300, { view: at(0) }); const t = []; let up = 0, k = 0; while (t.length < 2500) { up = aq.f >= 0.8 && aq.f < 1 ? up + 1 : 0; if (up === 1) k++; t.push(quest(aq, up && late(up, k) ? { ...HEAVY, 8: 20 } : HEAVY, { view: at(90) })); } return t; };
    const gaps = t => { const o = []; let last = -1; t.forEach((v, i) => { if (i && v === 0.7 && t[i - 1] === 0.8) last = i; if (i && v === 0.8 && t[i - 1] === 0.7 && last >= 0) { o.push(i - last); last = -1; } }); return o; };
    const first = gaps(run((up, k) => up === 5 && k <= 1)), both = gaps(run((up, k) => up === 5 && k <= 2)), atOnce = gaps(run((up, k) => up === 1 && k <= 1)); expect(first[0]).toBeLessThanOrEqual(12); expect(both[1]).toBeGreaterThan(20); expect(atOnce[0]).toBeGreaterThan(20);
  });
  it('下がる途中で 80 % が遅れたあと大きく映り、80 % が少しだけ遅いままでも、70 % と 80 % を行き来し続けない（20 分で 15 回まで）', () => {
    for (const over of [1.03, 1.04]) { const aq = started(), t = []; for (let i = 0; i < 6000; i++) t.push(quest(aq, i < 8 ? { ...HEAVY, 8: 20 } : { ...HEAVY, 8: BUDGET * over / 1.2 }, { view: at(0), cover: i < 8 ? 1e6 : 1.5e6 })); expect(count(t), String(over)).toBeLessThanOrEqual(15); }
  });
  it('別の向きで長くだめだった後でも、新しい向きでは 8 秒ごろから試し直す（前の向きの 2 分の待ちを持ち越さない）', () => {
    const aq = started(); quests(aq, HEAVY, 200, { view: at(0) }); quests(aq, VERY, 3000, { view: at(0) }); const t = []; let up = 0; while (t.length < 700) { up = aq.f === 0.8 ? up + 1 : 0; t.push(quest(aq, up && t.length < 60 ? { ...HEAVY, 8: 20 } : HEAVY, { view: at(90) })); }
    expect(t.slice(60).indexOf(0.8)).toBeGreaterThan(-1); expect(t.slice(60).indexOf(0.8)).toBeLessThanOrEqual(260); expect(t.filter(v => v >= 0.8).length / t.length).toBeGreaterThan(0.55);
  });
  it('重い場面で断面を何度も動かしても、忘れて試し直すのは 30 秒に 1 回まで', () => {
    const aq = started(), t = []; for (let i = 0; i < 6000; i++) t.push(quest(aq, HEAVY, { view: at(0), cut: i % 25 < 10 ? 'm' + i : 's' + Math.floor(i / 25) })); expect(count(t)).toBeLessThanOrEqual(90); expect(count(t)).toBeGreaterThan(30);
  });
  it('標本を手で回しても、断面を動かしたことにはならない。断面を動かすと分かる', () => {
    const watch = createCutWatch(), pose = (i, w = 0.03) => { // three.js と同じ順に、標本と断面を世界の座標にしてから、標本の座標に戻す
      const parent = new THREE.Object3D(), vol = new THREE.Object3D(), sec = new THREE.Object3D(); parent.add(vol); parent.add(sec); parent.position.set(0.1 * Math.sin(i), 1.2, -0.4); parent.rotation.set(i * 0.013, i * 0.029, i * 0.007); parent.scale.setScalar(1.7); sec.position.set(0, 0, w); parent.updateMatrixWorld(true);
      const inv = vol.matrixWorld.clone().invert(), p = sec.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv), n = new THREE.Vector3(0, 0, 1).applyQuaternion(sec.getWorldQuaternion(new THREE.Quaternion())).transformDirection(inv); return new THREE.Vector4(n.x, n.y, n.z, n.dot(p)); };
    const first = watch([pose(0)], 1); for (let i = 1; i < 3000; i++) expect(watch([pose(i)], 1)).toBe(first);
    expect(watch([pose(3000, 0.04)], 1)).not.toBe(first); const now = watch([pose(3000, 0.04)], 1); expect(watch([pose(3000, 0.04), pose(1)], 2)).not.toBe(now);
  });
  it('90 % が重いと分かったあとは、90 % をほとんど試さない。間違って決めたときは、90 % に戻れる', () => {
    const aq = started(); quests(aq, HEAVY, 6); quests(aq, LIGHT, 40); expect(aq.f).toBe(1); const t = quests(aq, HEAVY, 6000); expect(t.filter((v, i) => i && v === 0.9 && t[i - 1] < 0.9).length).toBeLessThanOrEqual(2);
    const only9 = { ...LIGHT, 10: 14, 9: 11 }, u = quests(aq, only9, 9000); expect(u.at(-1)).toBeGreaterThanOrEqual(0.9); const v = u.slice(-1500); expect(v.filter(x => x >= 0.9).length / v.length).toBeGreaterThan(0.98);
    // 90 % が遅れたのがずっと前なら、決めつけない
    const b = started(); quests(b, VERY, 400); quests(b, { ...LIGHT, 9: 11 }, 700); expect(b.f).toBe(1); expect(quests(b, only9, 1)).toEqual([0.9]);
  });
});

describe('間に合った解像度を覚える（酔わないように、遅れたコマを出さずに切り替える）', () => {
  const heavy = { off: 20, on: 20 * 456 / 640 / 2 };
  it('給電が始まると、2 秒後（GPU の速さが上がったあと）に上限へ。外れると、すぐに前に間に合っていた解像度へ。次からも同じ', () => {
    for (const top of AUTO_TOPS) {
      const aq = started({ top }); const low = Math.min(...run(aq, heavy.off, 60).slice(-20)); // the step above is tried now and then
      expect(low).toBeLessThan(top); expect(aq.known[0]).toBe(Math.round(low * 10)); while (aq.f !== low) run(aq, heavy.off, 1); // not in the middle of a try
      for (let k = 0; k < 2; k++) {
        const w = run(aq, heavy.on, 11, { power: true }); expect(w.slice(0, 10)).toEqual(Array(10).fill(low)); expect(w[10]).toBe(top); expect(new Set(run(aq, heavy.on, 60, { power: true }))).toEqual(new Set([top])); expect(aq.known[1]).toBe(Math.round(top * 10));
       
      aq.update(sample(aq, heavy.off)); expect(aq.f).toBe(low); const t = run(aq, heavy.off, 24); expect(new Set(t)).toEqual(new Set([low])); // 5 seconds without one late window
      }
    }
  });
  it('給電が外れた瞬間に上がることはない。給電が始まってから 2 秒は、表示を変えても上がらない', () => {
    const aq = createAutoQuality({ known: [10, 7] }); run(aq, 26, 40, { power: true }); expect(aq.f).toBeLessThan(1); const f = aq.f; aq.update(sample(aq, 5)); expect(aq.f).toBe(f); run(aq, 5, 30); expect(aq.f).toBe(1);
    const b = started(); run(b, heavy.off, 60); const low = b.f; for (let i = 0; i < 10; i++) { b.update(sample(b, 1, { power: true, ctx: 'k' + (i >> 2) })); expect(b.f).toBe(low); } run(b, 1, 2, { power: true, ctx: 'k2' }); expect(b.f).toBe(1);
  });
  it('開いた直後は、前回間に合っていた解像度から始まる。軽い場面なら 5 秒後から上がる', () => {
    const aq = createAutoQuality({ known: [7, 10] }); expect(aq.f).toBe(0.7); run(aq, 2, 24); expect(aq.f).toBe(0.7); run(aq, 2, 20); expect(aq.f).toBe(1); expect(createAutoQuality().f).toBe(1);
  });
  it('2 秒続けて間に合ったときだけ覚え、そのときだけ保存する', () => {
    const aq = started(); const l = []; for (let i = 0; i < 30; i++) l.push(aq.update(win(ok(14))).learnt); expect(l.filter(Boolean)).toHaveLength(1); expect(l.indexOf(true)).toBe(9); expect(aq.known).toEqual([10, 0]);
  });
  it('低い解像度で待っているだけのときは覚えない。遅れて下がったときだけ、低い値に覚え直す', () => {
    const aq = createAutoQuality({ known: [9, 0] }); run(aq, 90, 3); expect(aq.f).toBeLessThan(0.9); run(aq, 5, 60, { ctx: 'b' }); expect(aq.f).toBe(1); expect(aq.known[0]).toBe(10);
    const b = createAutoQuality({ known: [10, 0], top: 0.8 }); run(b, 1, 60); expect(b.f).toBe(0.8); expect(b.known[0]).toBe(10); // the upper limit of the menu alone lowers nothing
    const c = createAutoQuality({ known: [10, 0] }); run(c, 26, 60); expect(c.f).toBeLessThan(1); expect(c.known[0]).toBeLessThan(10);
  });
  it('給電を見るのは自動だけ。固定の解像度は見ない', () => {
    expect(src).toContain('navigator.getBattery?.()'); expect(src.match(/power\?\.charging/g)).toHaveLength(1); expect(src).toContain('cover:rs.cover,view:eyeDir(),power:!!power?.charging});');
    expect(src).toContain('if(a.learnt){settings.autoKnown=aq.known;saveSettings(settings)}'); expect(src).toMatch(/const DEFAULTS=\{[^\n]*autoKnown:\[0,0\],/);
  });
});

describe('vr-view.js のつなぎ方', () => {
  it('自動で動くのは解像度だけ。刻み（光線の計算の細かさ）は選んだまま', () => {
    expect(src).not.toMatch(/aq\.(stepIdx|setBaseStep|anticipate|setCeiling|level)/);
    for (const m of src.match(/material\.uniforms\.stepSize\.value=[^;]+;/g)) expect(m).toBe('material.uniforms.stepSize.value=stepFor(settings.quality|0);');
  });
  it('周辺の簡略化と刻みの設定、断面の位置、見ている向きを渡している', () => { expect(src).toContain('ctx:ctxKey,mode:(settings.foveation|0)+4*(settings.stepSel|0)+16*(settings.quality|0),cut:uA?cutWatch(uA.cutPlanes.value,uA.planeCount.value):0,'); expect(src).toMatch(/eyeDir=\(\)=>\{[^\n]*mesh\.worldToLocal\(/); });
  it('画面に映る大きさで一気に下げる処理は、もう使っていない', () => { expect(src).not.toMatch(/capFromBudget|capFromPpv|nextCap|rs\.cap/); });
  it('上限と下限は、自動を選んでいるときだけメニューに出る', () => {
    const m = src.slice(src.indexOf('const autoOn=!VRES[settings.vres]')), block = m.slice(m.indexOf('if(autoOn){'), m.indexOf('choice(yq+180'));
    expect(block).toContain('settings.autoTop=v;applyDraw()'); expect(block).toContain('settings.autoBottom=v;applyDraw()'); expect(src.match(/settings\.auto(Top|Bottom)=/g).length).toBe(2);
    expect(src).toContain('aq.setRange(autoTop(settings.autoTop),autoBottom(settings.autoBottom))');
  });
});

describe('marchStep (per-texture ray-march step)', () => {
  const he = [1.65, 1.2, 0.9];
  it('is 0.85 of the smallest voxel side', () => {
    expect(STEP_VOXELS).toBe(0.85);
    expect(marchStep(he, [512, 512, 512])).toBeCloseTo(0.85 * 1.8 / 512, 12);
    expect(marchStep([1, 1, 1], [100, 50, 200])).toBeCloseTo(0.85 * 2 / 200, 12); // anisotropic: the finest axis decides
  });
  it('halving the grid doubles the step (256³ data takes about half the samples of before)', () => {
    expect(marchStep(he, [256, 256, 256]) / marchStep(he, [512, 512, 512])).toBeCloseTo(2, 12);
    expect(marchStep(he, [256, 200, 128]) / marchStep(he, [512, 400, 256])).toBeCloseTo(2, 12);
  });
  it('follows the actual resolution, not a fixed 256', () => {
    expect(marchStep(he, [384, 384, 384]) / marchStep(he, [512, 512, 512])).toBeCloseTo(512 / 384, 12);
    expect(marchStep(he, [128, 128, 128]) / marchStep(he, [512, 512, 512])).toBeCloseTo(4, 12);
  });
  it('equals the voxelMin uniform x 0.85 and stays positive on degenerate input', () => {
    const dims = [300, 260, 90], voxelMin = Math.min(2 * he[0] / dims[0], 2 * he[1] / dims[1], 2 * he[2] / dims[2]);
    expect(marchStep(he, dims)).toBeCloseTo(voxelMin * 0.85, 12);
    expect(marchStep([0, 0, 0], [0, 0, 0])).toBeGreaterThan(0);
  });
  it('vr-view.js sets the step per texture in useData (and the half copy carries its own step)', () => {
    const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
    const ud = src.slice(src.indexOf('useData=i=>{'), src.indexOf('refreshEdits();', src.indexOf('useData=i=>{')));
    expect(ud).toContain('baseStep=marchStep(vd.halfExt,t.dims)');
    expect(ud).toMatch(/material\.uniforms\.stepSize\.value=stepFor\(/); // stepFor = baseStep x the menu step choice x the rung
    expect(src).toContain('step:marchStep(vd.halfExt,vr.half.dims)'); // the half copy is made in the worker (vr-volume-prep.js), the step is set where it comes back (prepareVrData)
    expect(src).not.toMatch(/\*scale\*\.85/);
  });
});
