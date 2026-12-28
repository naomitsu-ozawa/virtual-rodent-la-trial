import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { installDomStub, importApp } from '../helpers/dom-stub.js';
import { gpuSlotOrder, canEnableSegment, enabledSegmentCount, slotSignature, GPU_SEGMENT_SLOTS } from '../../docs/segment-slots.js';

// five presets (bone, soft, fat, lung, contrast), at most four enabled at once; the GPU views have four slots
const ORDER = ['bone', 'soft', 'fat', 'lung', 'contrast'];
const st = (...on) => Object.fromEntries(ORDER.map(k => [k, { active: on.includes(k) || on.includes('~' + k), enabled: on.includes(k) }]));

describe('gpuSlotOrder (pure)', () => {
  it('has four slots', () => { expect(GPU_SEGMENT_SLOTS).toBe(4); });
  it('keeps slot i = order[i] when contrast is not enabled, whatever else is on (identical to before)', () => {
    expect(gpuSlotOrder(ORDER, st())).toEqual(['bone', 'soft', 'fat', 'lung']);
    expect(gpuSlotOrder(ORDER, st('bone', 'fat'))).toEqual(['bone', 'soft', 'fat', 'lung']);
    expect(gpuSlotOrder(ORDER, st('bone', 'soft', 'fat', 'lung'))).toEqual(['bone', 'soft', 'fat', 'lung']);
  });
  it('an enabled contrast takes the first slot whose preset is not enabled', () => {
    expect(gpuSlotOrder(ORDER, st('contrast'))).toEqual(['contrast', 'soft', 'fat', 'lung']);
    expect(gpuSlotOrder(ORDER, st('bone', 'contrast'))).toEqual(['bone', 'contrast', 'fat', 'lung']);
    expect(gpuSlotOrder(ORDER, st('bone', 'soft', 'contrast'))).toEqual(['bone', 'soft', 'contrast', 'lung']);
    expect(gpuSlotOrder(ORDER, st('bone', 'soft', 'fat', 'contrast'))).toEqual(['bone', 'soft', 'fat', 'contrast']);
  });
  it('a preset that is active but switched off keeps its slot while another one is not in use (体験会モード shows it inside VR / AR)', () => {
    const s = st('bone', 'contrast'); s.soft.active = true; // card shown, checkbox off
    expect(gpuSlotOrder(ORDER, s)).toEqual(['bone', 'soft', 'contrast', 'lung']);
  });
  it('with all five in use the last hidden one gives up its slot: air, then fat, then soft tissue', () => {
    const all = (...on) => { const s = st(...on); for (const k of ORDER) s[k].active = true; return s; };
    expect(gpuSlotOrder(ORDER, all('bone', 'contrast'))).toEqual(['bone', 'soft', 'fat', 'contrast']);
    expect(gpuSlotOrder(ORDER, all('contrast'))).toEqual(['bone', 'soft', 'fat', 'contrast']);
    expect(gpuSlotOrder(ORDER, all('bone', 'lung', 'contrast'))).toEqual(['bone', 'soft', 'contrast', 'lung']);
    expect(gpuSlotOrder(ORDER, all('bone', 'fat', 'lung', 'contrast'))).toEqual(['bone', 'contrast', 'fat', 'lung']);
  });
  it('an enabled preset never loses its slot, whatever is in use, while a slot is free', () => {
    for (let a = 0; a < 32; a++) for (let e = 0; e < 32; e++) {
      const s = Object.fromEntries(ORDER.map((k, i) => [k, { active: !!(a >> i & 1), enabled: !!(e >> i & 1) }])), on = ORDER.filter(k => s[k].active && s[k].enabled), r = gpuSlotOrder(ORDER, s);
      expect(new Set(r).size).toBe(4); if (on.length <= 4) for (const k of on) expect(r).toContain(k);
      if (ORDER.filter(k => s[k].active).length <= 4 && s.contrast.enabled) for (const k of ORDER) if (s[k].active) expect(r).toContain(k); // four or fewer in use: every one can be shown
    }
  });
  it('always returns exactly the slot count, and never changes a state or the order passed in', () => {
    const s = st('contrast', 'bone'), o = [...ORDER];
    const r = gpuSlotOrder(ORDER, s);
    expect(r).toHaveLength(4); expect(ORDER).toEqual(o); expect(s.bone.enabled).toBe(true);
  });
  it('with no free slot (five enabled, which canEnableSegment prevents) the extra stays out', () => {
    expect(gpuSlotOrder(ORDER, st(...ORDER))).toEqual(['bone', 'soft', 'fat', 'lung']);
  });
  it('is general: more slots / more presets (N <= 8)', () => {
    const o = ['a', 'b', 'c', 'd', 'e', 'f'], s = { a: { active: 1, enabled: 1 }, e: { active: 1, enabled: 1 }, f: { active: 1, enabled: 1 } };
    expect(gpuSlotOrder(o, s, 4)).toEqual(['a', 'e', 'f', 'd']);
    expect(gpuSlotOrder(o, s, 5)).toEqual(['a', 'f', 'c', 'd', 'e']);
    expect(gpuSlotOrder(o, s, 6)).toEqual(o);
  });
  it('slotSignature tells two slot assignments apart', () => {
    expect(slotSignature(ORDER, st('bone'))).not.toBe(slotSignature(ORDER, st('bone', 'contrast')));
    expect(slotSignature(ORDER, st('bone', 'contrast'))).not.toBe(slotSignature(ORDER, st('soft', 'contrast')));
    expect(slotSignature(ORDER, st('bone'))).toBe(slotSignature(ORDER, st('bone', 'fat')));
  });
});

describe('the enable limit (at most four enabled)', () => {
  it('counts only active and enabled presets', () => {
    const s = st('bone', 'soft'); s.fat.active = true;
    expect(enabledSegmentCount(ORDER, s)).toBe(2);
  });
  it('allows enabling while a slot is free, refuses the fifth, and always allows what is already enabled', () => {
    expect(canEnableSegment(ORDER, st('bone', 'soft', 'fat'), 'contrast')).toBe(true);
    expect(canEnableSegment(ORDER, st('bone', 'soft', 'fat', 'lung'), 'contrast')).toBe(false);
    expect(canEnableSegment(ORDER, st('bone', 'soft', 'fat', 'lung'), 'bone')).toBe(true);
    expect(canEnableSegment(ORDER, st('bone', 'soft', 'fat', 'contrast'), 'lung')).toBe(false);
  });
});

describe('app state with the fifth preset', () => {
  let S, UI, I18N;
  installDomStub();
  beforeAll(async () => { S = await importApp('segments'); UI = await importApp('segment-ui'); I18N = (await importApp('i18n')).I18N; });
  beforeEach(() => { for (const k of S.SEGMENT_PRESET_ORDER) { S.segmentState[k].active = false; S.segmentState[k].enabled = false; } });

  it('the preset list ends with contrast, and the slots of the four older presets are unchanged', () => {
    expect(S.SEGMENT_PRESET_ORDER).toEqual(['bone', 'soft', 'fat', 'lung', 'contrast']);
    for (const k of ['bone', 'soft', 'fat', 'lung']) { S.segmentState[k].active = S.segmentState[k].enabled = true; }
    expect(S.gpuSegmentOrder()).toEqual(['bone', 'soft', 'fat', 'lung']);
  });
  it('gpuSegmentOrder follows the state', () => {
    S.segmentState.bone.active = S.segmentState.bone.enabled = true;
    S.segmentState.contrast.active = S.segmentState.contrast.enabled = true;
    expect(S.gpuSegmentOrder()).toEqual(['bone', 'contrast', 'fat', 'lung']);
    expect(S.gpuSegmentSignature()).toBe('bone,contrast,fat,lung');
  });
  it('contrast starts off, is a normal segment (edit state, generation counter), colour distinct from the other four', () => {
    expect(S.segmentState.contrast.active).toBe(false);
    expect(S.segmentEditState.contrast).toBeTruthy(); expect(S.segmentEditGen.contrast).toBeTypeOf('number');
    const cols = ['bone', 'soft', 'fat', 'lung', 'contrast'].map(k => S.segmentState[k].color);
    expect(new Set(cols).size).toBe(5);
  });
  it('new data: contrast is the top priority; contrast active takes its range from bone (exclusive priority)', () => {
    expect(S.segmentExclusive.order[0]).toBe('contrast');
    for (const [k, lo, hi] of [['contrast', 300, 3000], ['bone', 350, 3000]]) Object.assign(S.segmentState[k], { active: true, enabled: true, userMin: lo, userMax: hi, min: lo, max: hi });
    S.segmentExclusive.mode = 'priority'; S.segmentExclusive.order = ['contrast', 'bone', 'fat', 'soft', 'lung'];
    S.applyExclusiveRanges();
    expect(S.segmentState.contrast.min).toBe(300);
    expect(S.segmentState.bone.exclusive.empty).toBe(true); // wholly inside contrast: bone has nothing left by range alone
  });
  it('adding a preset that moves contrast to another slot hands the GPU edits over again, whatever was shown and in use before', async () => {
    const ST = await importApp('state'), O = S.SEGMENT_PRESET_ORDER, orders = [];
    ST.setSceneState({ medicalVolume: { setEditRuns: (d, order) => orders.push(order.join()) } }); ST.setThreeRenderMode('volume');
    ST.setVolume({ columns: 1, rows: 1, slices: 1, data: new Int16Array(1), spacing: [1, 1, 1] });
    let moved = 0;
    try {
      for (let a = 0; a < 32; a++) for (let e = 0; e < 32; e++) for (const key of O) {
        if ((e & ~a) || (a >> O.indexOf(key) & 1)) continue; // shown implies in use; the added one is not in use yet
        O.forEach((k, i) => { S.segmentState[k].active = !!(a >> i & 1); S.segmentState[k].enabled = !!(e >> i & 1); });
        if (O.filter(k => S.segmentState[k].enabled).length > 4) continue;
        const before = S.gpuSegmentSignature(); orders.length = 0; UI.addSegmentPreset(key); const after = S.gpuSegmentSignature();
        if (after !== before) { moved++; expect(orders.at(-1), before + ' + ' + key).toBe(after); }
      }
      expect(moved).toBeGreaterThan(50);
    } finally { ST.setThreeRenderMode('surface'); ST.setSceneState(null); ST.setVolume(null); }
  });
  it('refuseSegmentEnable: the fifth enable is refused with a message, nothing changes', () => {
    for (const k of ['bone', 'soft', 'fat', 'lung']) S.segmentState[k].active = S.segmentState[k].enabled = true;
    S.segmentState.contrast.active = true;
    expect(UI.refuseSegmentEnable('contrast')).toBe(true);
    expect(S.segmentState.contrast.enabled).toBe(false);
    expect(Object.values(S.segmentState).filter(g => g.active && g.enabled)).toHaveLength(4);
    S.segmentState.lung.enabled = false; // the user turns one off first
    expect(UI.refuseSegmentEnable('contrast')).toBe(false);
    UI.setSegmentEnabled('contrast', true);
    expect(S.gpuSegmentOrder()).toEqual(['bone', 'soft', 'fat', 'contrast']);
  });
  it('the refusal message exists in Japanese and English', () => {
    expect(I18N.ja.segmentLimit).toMatch(/4/); expect(I18N.en.segmentLimit).toMatch(/4/);
    expect(I18N.ja.contrast).toBe('造影領域'); expect(I18N.en.contrast).toBe('Contrast');
  });
});
