import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createAutoQuality, autoTop, autoBottom, AUTO_TOPS, AUTO_BOTTOMS, marchStep, STEP_VOXELS } from '../../docs/vr-auto-quality.js';
import { createScaleGuard } from '../../docs/vr-flicker-guard.js';

// 自動のボリューム解像度（ビルド 914 の仕様）: 10 % ずつ、0.5 秒ごと、間に合わないときだけ下げ、上限と下限の間だけを動く
const BUDGET = 1000 / 72, src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
// unit = 100 % のときのボリュームの GPU 時間（画素数に比例）、rest = そのほか
const sample = (aq, unit, { rest = 1, ctx = 'a', cover = 1e6 } = {}) => ({ interval: Math.max(BUDGET, (unit * aq.f ** 2 + rest) * 1.15), budget: BUDGET, ctx, cover });
const run = (aq, unit, n, o) => Array.from({ length: n }, () => { aq.update(sample(aq, unit, o)); return aq.f; });

describe('上限と下限', () => {
  it('選べる値は 上限 100・90・80 %、下限 50・60・70 %。初期値は 100 % と 50 %', () => {
    expect(AUTO_TOPS).toEqual([1, 0.9, 0.8]); expect(AUTO_BOTTOMS).toEqual([0.5, 0.6, 0.7]);
    for (const bad of [undefined, null, -1, 7]) { expect(autoTop(bad)).toBe(1); expect(autoBottom(bad)).toBe(0.5); }
  });
  it('どの組み合わせでも、重さがどう変わっても、下限より下がらず上限を超えない', () => {
    for (const top of AUTO_TOPS) for (const bottom of AUTO_BOTTOMS) {
      const aq = createAutoQuality({ top, bottom }); expect(aq.f).toBe(top);
      const all = [...run(aq, 90, 40), ...run(aq, 1, 400, { ctx: 'b' }), ...run(aq, 25, 60, { ctx: 'c' })];
      expect(Math.min(...all)).toBeGreaterThanOrEqual(bottom); expect(Math.max(...all)).toBeLessThanOrEqual(top);
      expect(all[39]).toBe(bottom); expect(all[439]).toBe(top);
    }
  });
  it('メニューで変えると、すぐにその範囲に入る', () => {
    const aq = createAutoQuality(); aq.setRange(0.8, 0.5); expect(aq.f).toBe(0.8); run(aq, 90, 10); expect(aq.f).toBe(0.5); aq.setRange(0.8, 0.7); expect(aq.f).toBe(0.7); expect(aq.range).toEqual([0.7, 0.8]);
  });
});

describe('下げ方', () => {
  it('0.5 秒ごとに 10 % ずつ: 100 → 90 → 80 → 70 → 60 → 50 で止まる', () => { expect(run(createAutoQuality(), 90, 7)).toEqual([0.9, 0.8, 0.7, 0.6, 0.5, 0.5, 0.5]); });
  it('1 回で 2 段以上は動かない（急に大きく映ったときも同じ）', () => {
    const aq = createAutoQuality(); let prev = aq.f;
    for (let i = 0; i < 600; i++) { const h = (i * 7919) % 97; aq.update(sample(aq, h, { ctx: String(i >> 4), cover: 1e5 * (1 + h) })); expect(Math.abs(aq.f - prev)).toBeLessThan(0.1001); prev = aq.f; }
  });
  it('間に合っているあいだは下げない。大きく映っていても', () => {
    const aq = createAutoQuality(); for (let i = 0; i < 200; i++) aq.update({ interval: BUDGET * 1.01, budget: BUDGET, ctx: 'a', cover: 1e4 * 1.2 ** (i % 40) }); expect(aq.f).toBe(1);
  });
  it('1 コマだけの長い遅れ（読み込みなど）では下げない。何コマか抜けたときと、全部のコマが少しずつ遅いときは下げる', () => {
    // vr-view.js と同じ計算: 一番長い 1 コマを除いた平均の間隔
    expect(src).toContain('const interval=autoFrames>1?Math.max(0,nowA-autoAt-autoLong)/(autoFrames-1):0,budget=');
    const mean = v => (v.reduce((a, b) => a + b, 0) - Math.max(...v)) / (v.length - 1), after = v => { const aq = createAutoQuality(); aq.update({ interval: mean(v), budget: BUDGET }); return aq.f; }, ok = n => Array(n).fill(BUDGET);
    expect(after(ok(36))).toBe(1); expect(after([...ok(20), 220])).toBe(1); expect(after([...ok(34), 2 * BUDGET])).toBe(1);
    expect(after([...ok(32), 2 * BUDGET, 2 * BUDGET])).toBe(0.9); expect(after(Array(34).fill(14.7))).toBe(0.9);
  });
});

describe('戻し方', () => {
  it('余裕ができたら 10 % ずつ、上限まで戻る', () => {
    const aq = createAutoQuality({ top: 0.9 }); run(aq, 90, 8); const t = run(aq, 2, 12, { ctx: 'b' }), ups = [...new Set(t)]; expect(ups).toEqual([0.5, 0.6, 0.7, 0.8, 0.9]); expect(t.at(-1)).toBe(0.9);
  });
  it('重い場面が続くとき、上の段を試す間隔は 10 秒から延びていき、20 分で 8 回まで', () => {
    for (const unit of [14, 16, 20, 26, 34]) { const aq = createAutoQuality(); run(aq, unit, 20); const t = run(aq, unit, 2400); let ups = 0; for (let i = 1; i < t.length; i++) if (t[i] > t[i - 1]) ups++; expect(ups).toBeLessThanOrEqual(8); expect(Math.max(...t) - Math.min(...t)).toBeLessThan(0.1001); }
  });
  it('1 回だけの遅れで下がっても、12 秒以内に戻る', () => { const aq = createAutoQuality(); run(aq, 5, 4); aq.update({ interval: BUDGET * 1.2, budget: BUDGET, ctx: 'a', cover: 1e6 }); expect(aq.f).toBe(0.9); run(aq, 5, 24); expect(aq.f).toBe(1); });
  it('離れて小さく映ったら、だめだった段もまた試す', () => {
    const aq = createAutoQuality(); run(aq, 30, 10); const low = aq.f; expect(low).toBeLessThan(1); run(aq, 5, 20, { cover: 3e5 }); expect(aq.f).toBe(1);
  });
  it('段の動きは、明滅を防ぐ処理に止められない', () => {
    const g = createScaleGuard({ lowBelow: 1 }), aq = createAutoQuality(); let t = 0; const seen = [];
    for (const unit of [...Array(8).fill(90), ...Array(16).fill(2)]) { aq.update(sample(aq, unit, { ctx: String(unit) })); for (let i = 0; i < 36; i++) { seen.push(g.step(aq.f, t)); expect(seen.at(-1)).toBe(aq.f); t += 14; } }
    expect(new Set(seen)).toEqual(new Set([1, 0.9, 0.8, 0.7, 0.6, 0.5])); expect(g.freezes).toBe(0);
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
