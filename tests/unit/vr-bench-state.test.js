import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { measureSettings, createMeasureRun } from '../../docs/vr-bench-state.js';

// 測定と同じ状態で開くプレビュー
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
describe('測定と同じ状態', () => {
  it('初期値に、ボリューム解像度 100 % と周辺の簡略化なしを入れる', () => { const d = { wheel: ['a'], vres: 0, foveation: 2, data: 1 }, v = measureSettings(d, 4); expect(v).toEqual({ wheel: ['a'], wheelMig: 1, dv: 4, vres: 1, foveation: 0, data: 1, measure: true }); expect(v.wheel).not.toBe(d.wheel); });
  it('0 度で切り出してから、指定の角度に置き直す', () => {
    let t = 0, sec = false, out = false; const log = [], run = createMeasureRun({ now: () => t, ready: () => t > 100, place: y => { log.push('place ' + y); sec = false; }, sections: k => log.push(k.join()), sectionsReady: () => sec, cut: () => log.push('cut'), partsOut: () => out }, 180);
    for (; t < 20000 && !run.done; t += 100) { if (t === 5000) sec = true; if (t === 8000) out = true; if (t === 12000) sec = true; run.tick(); }
    expect(log).toEqual(['place 0', 'soft,bone', 'cut', 'place 180', 'soft,bone']); expect(run.done).toBe(true);
  });
  it('設定を保存せず、手の読み取りを求めない', () => { expect(src).toContain('function saveSettings(v){if(v.measure)return;'); expect(src).toContain("MEASURE===null?{optionalFeatures:['local-floor','hand-tracking']}:{optionalFeatures:['local-floor']}"); });
});
