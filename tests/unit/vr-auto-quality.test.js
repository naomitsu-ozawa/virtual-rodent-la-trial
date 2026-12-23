import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createAutoQuality, AUTO_WINDOW, autoTop, autoBottom, AUTO_TOPS, AUTO_BOTTOMS, marchStep, STEP_VOXELS } from '../../docs/vr-auto-quality.js';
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
  it('給電が変わったとき以外は、1 回で 2 段以上動かない（急に大きく映ったときも同じ）', () => {
    const aq = started(); let prev = aq.f;
    for (let i = 0; i < 600; i++) { const h = (i * 7919) % 97; aq.update(sample(aq, h, { ctx: String(i >> 4), cover: 1e5 * (1 + h) })); expect(Math.abs(aq.f - prev)).toBeLessThan(0.1001); prev = aq.f; }
  });
  it('間に合っているあいだは下げない。大きく映っていても', () => {
    const aq = started(); for (let i = 0; i < 400; i++) aq.update(win(Array(14).fill(BUDGET * 1.01), { cover: 1e4 * 1.2 ** (i % 40) })); expect(aq.f).toBe(1);
  });
  it('1 コマだけの長い遅れ（読み込みなど）では下げない。何コマか抜けたときと、全部のコマが少しずつ遅いときは下げる', () => {
    const after = (...w) => { const aq = started(); for (const v of w) aq.update(win(v)); return aq.f; };
    expect(after(ok(14))).toBe(1); expect(after([...ok(5), 220])).toBe(1); expect(after([...ok(13), 2 * BUDGET])).toBe(1);
    expect(after([...ok(12), 2 * BUDGET, 2 * BUDGET])).toBe(0.9); expect(after(Array(14).fill(14.7))).toBe(0.9);
  });
  it('1 秒に何回か 1 コマずつ抜けるときも下げる（0.2 秒だけ見ると分からない遅れ）', () => {
    const one = [...ok(13), 2 * BUDGET], aq = started(); for (let i = 0; i < 4; i++) { aq.update(win(one)); expect(aq.f).toBe(1); } aq.update(win(one)); expect(aq.f).toBe(0.9);
  });
});

describe('戻し方', () => {
  it('間に合っていれば、1 秒ごとに 10 % ずつ、上限まで戻る', () => {
    const aq = started({ top: 0.9 }); run(aq, 90, 8); const t = run(aq, 2, 21, { ctx: 'b' }), ups = [...new Set(t)]; expect(ups).toEqual([0.5, 0.6, 0.7, 0.8, 0.9]); expect(t.at(-1)).toBe(0.9); expect(t.indexOf(0.6)).toBe(4);
  });
  it('重い場面が続くとき、上の段を試すのは 20 分で 6 回まで（間隔は 4 倍ずつ、最長 8 分）', () => {
    for (const unit of [14, 16, 20, 26, 34]) { const aq = started(); run(aq, unit, 20); const t = run(aq, unit, 6000); let ups = 0; for (let i = 1; i < t.length; i++) if (t[i] > t[i - 1]) ups++; expect(ups).toBeLessThanOrEqual(6); expect(Math.max(...t) - Math.min(...t)).toBeLessThan(0.1001); }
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
    expect(src).toContain('navigator.getBattery?.()'); expect(src.match(/power\?\.charging/g)).toHaveLength(1); expect(src).toContain('cover:rs.cover,power:!!power?.charging});');
    expect(src).toContain('if(a.learnt){settings.autoKnown=aq.known;saveSettings(settings)}'); expect(src).toMatch(/const DEFAULTS=\{[^\n]*autoKnown:\[0,0\],/);
  });
});

describe('vr-view.js のつなぎ方', () => {
  it('自動で動くのは解像度だけ。刻み（光線の計算の細かさ）は選んだまま', () => {
    expect(src).not.toMatch(/aq\.(stepIdx|setBaseStep|anticipate|setCeiling|level)/);
    for (const m of src.match(/material\.uniforms\.stepSize\.value=[^;]+;/g)) expect(m).toBe('material.uniforms.stepSize.value=stepFor(settings.quality|0);');
  });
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
