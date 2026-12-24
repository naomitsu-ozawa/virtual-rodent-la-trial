import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// ボリューム解像度を自分で選んだとき（100・70・50 %）は、選んだ値のまま描く。動くのは自動だけ
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const VRES = new Function(src.match(/const VRES=\[[^\]]*\]/)[0] + ';return VRES;')();
const line = src.match(/fRaw=(auto\?aq\.f:VRES\[settings\.vres\]\?\?1);/)[1];
const guard = src.match(/const f=(benchOn\|\|!auto\?fRaw:scaleGuard\.step\(fRaw,nowG\));/)[1];
const scale = (vres, level, held = level) => { const auto = !VRES[vres], fRaw = new Function('auto', 'aq', 'VRES', 'settings', 'return ' + line)(auto, { f: level }, VRES, { vres }); return new Function('benchOn', 'auto', 'fRaw', 'scaleGuard', 'nowG', 'return ' + guard)(false, auto, fRaw, { step: () => held }, 0); };

describe('ボリューム解像度の固定', () => {
  it('100・70・50 % は、自動の計算結果に関係なく選んだ値のまま', () => { for (const r of [1, 0.7, 0.5]) for (const level of [0.5, 0.6, 0.9, 1]) expect(scale(VRES.indexOf(r), level, 0.3)).toBe(r); });
  it('自動は、自動の計算結果のとおり', () => { for (const level of [0.5, 0.6, 0.9, 1]) expect(scale(0, level)).toBe(level); });
  it('周辺の簡略化は別の設定で、解像度を選んでも選んだとおりのまま', () => { expect(src).toContain('renderer.xr.setFoveation?.(FOVEATION[settings.foveation]??1);'); });
});

// 選んだ設定が、保存して開き直した後も保たれる
describe('ボリューム解像度の設定の保持', () => {
  const lines = src.split('\n'), from = lines.findIndex(l => l.startsWith("const SETTINGS_KEY=")), to = lines.findIndex(l => l.startsWith('function saveSettings(v)'));
  const store = init => { const m = new Map(Object.entries(init || {})); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), map: m }; };
  const io = ls => new Function('localStorage', 'DEFAULT_WHEEL', 'LABEL_HIDE_DEFAULT', 'normalizeWheelItems', 'migrateWheelSectionFlip', lines.slice(from, to + 1).join('\n') + ';return{loadSettings,saveSettings,resetEventViewSettings:' + src.match(/const EVENT_VIEW_KEYS=\[[^\]]*\]/)[0].replace('const EVENT_VIEW_KEYS=', '(k=>v=>{for(const x of k)v[x]=DEFAULTS[x];return v})(') + ')}')(ls, ['a'], 1, w => w, v => ({ wheel: v.wheel, wheelMig: 1, changed: false }));
  const full = VRES.indexOf(1), toJSON = src.match(/Object\.defineProperty\(settings,'toJSON',.*\);/)[0];
  it('100 % を選んで保存すると、何度開き直しても 100 % のまま', () => {
    const ls = store(); let s = io(ls).loadSettings(); expect(s.vres).toBe(0); s.vres = full; io(ls).saveSettings(s);
    for (let i = 0; i < 5; i++) { s = io(ls).loadSettings(); expect(s.vres).toBe(full); s.cut = i % 3; s.labelSize = i; io(ls).saveSettings(s); }
  });
  it('初期値の更新や、体験会モードの表示の初期化でも変わらない', () => {
    for (const dv of [0, 1, 2, 3, 4]) { const ls = store({ 'vrl-vr-settings-5': JSON.stringify({ vres: full, dv }) }); expect(io(ls).loadSettings().vres).toBe(full); expect(io(ls).loadSettings().vres).toBe(full); }
    const ls = store({ 'vrl-vr-settings-5': JSON.stringify({ vres: full, dv: 4 }) }), x = io(ls); expect(x.resetEventViewSettings(x.loadSettings()).vres).toBe(full);
    for (const k of ['vrl-vr-settings-4', 'vrl-vr-settings-3']) expect(io(store({ [k]: JSON.stringify({ vres: full }) })).loadSettings().vres).toBe(full);
  });
  it('性能測定の途中で AR を終えても、選んだ 100 % が保存されている。測定後の保存もそのまま', () => {
    const ls = store(), x = io(ls), settings = x.loadSettings(), bench = { active: false, saved: null }; settings.vres = full; new Function('settings', 'bench', toJSON)(settings, bench);
    bench.saved = { vres: settings.vres }; bench.active = true; settings.vres = VRES.indexOf(0.5); x.saveSettings(settings); expect(settings.vres).toBe(VRES.indexOf(0.5)); expect(io(ls).loadSettings().vres).toBe(full);
    bench.active = false; settings.vres = VRES.indexOf(0.7); x.saveSettings(settings); expect(io(ls).loadSettings().vres).toBe(VRES.indexOf(0.7)); expect('toJSON' in io(ls).loadSettings()).toBe(false);
  });
  it('設定を書き換えるのは、メニューでの選択と性能測定だけ', () => { expect(src.match(/settings\.vres=(?!=)[^;]+/g).sort()).toEqual(['settings.vres=ph.r', 'settings.vres=sv.vres', 'settings.vres=v']); });
  it('解像度・自動の上限と下限・刻み・周辺の簡略化を選んでも、データを作り直さない（切り出した部位の作り直しで 3.5 秒遅れた）', () => {
    const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
    const i = src.indexOf(' const applyDraw=()=>{'), draw = src.slice(i, src.indexOf('\n };\n', i));
    expect(i).toBeGreaterThan(0); expect(draw).not.toMatch(/useData\(|partBakeDrop/); expect(draw).toContain('saveSettings(settings)');
    for (const k of ['settings.vres', 'settings.autoTop', 'settings.autoBottom', 'settings.quality', 'settings.foveation', 'settings.stepSel']) { expect(src).toContain('v=>{' + k + '=v;applyDraw()}'); expect(src).not.toContain('v=>{' + k + '=v;applyQuality()}'); }
    expect(src).toContain('const applyQuality=()=>{if(material)useData(settings.data|0);applyDraw()};');
    for (const k of ['data', 'clsDiag', 'distDiag']) expect(src).toContain('v=>{settings.' + k + '=v;applyQuality()}'); // these do change the data
  });
});
