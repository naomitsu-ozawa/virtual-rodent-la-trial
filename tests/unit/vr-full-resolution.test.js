import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// ボリューム解像度で 100 % を選んだときは、解像度を自動で下げない（ビルド 910）
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const VRES = new Function(src.match(/const VRES=\[[^\]]*\]/)[0] + ';return VRES;')();
const line = src.match(/fRaw=(auto\?aq\.f:full\?1:Math\.min\(VRES\[settings\.vres\]\?\?1,rs\.cap\));/)[1];
const guard = src.match(/const f=(benchOn\|\|full\?fRaw:scaleGuard\.step\(fRaw,nowG\));/)[1];
const scale = (vres, cap, held) => { const settings = { vres }, full = VRES[vres] === 1, fRaw = new Function('auto', 'aq', 'full', 'VRES', 'settings', 'rs', 'return ' + line)(!VRES[vres], { f: 0.6 }, full, VRES, settings, { cap }); return new Function('benchOn', 'full', 'fRaw', 'scaleGuard', 'nowG', 'return ' + guard)(false, full, fRaw, { step: f => held ?? f }, 0); };

describe('ボリューム解像度 100 %', () => {
  const v = VRES.indexOf(1);
  it('100 % を選ぶと、自動の計算結果や前の解像度に関係なく 100 % のまま', () => { for (const cap of [0.1, 0.375, 0.99, 1]) expect(scale(v, cap, 0.5)).toBe(1); });
  it('自動・70 %・50 % の動作は変わらない', () => { expect(scale(0, 0.4)).toBe(0.6); expect(scale(VRES.indexOf(0.7), 0.4)).toBe(0.4); expect(scale(VRES.indexOf(0.7), 1)).toBe(0.7); expect(scale(VRES.indexOf(0.5), 1)).toBe(0.5); });
  it('周辺の簡略化は別の設定で、100 % を選んでも選んだとおりのまま', () => { expect(src).toContain('renderer.xr.setFoveation?.(FOVEATION[settings.foveation]??1);'); });
});
