import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { createXrTiming } from '../../docs/vr-xr-timing.js';
import { formatRow } from '../../docs/vr-part-log.js';

describe('XR session rate and frame intervals', () => {
  it.each([[0, 72], [1, 90], [2, 120], [3, 120]])('uses saved index %i even with 72 Hz available', async (index, hz) => {
    const session = { supportedFrameRates: new Float32Array([120, 72, 90]), frameRate: 120, updateTargetFrameRate: vi.fn() };
    const log = vi.fn(), timing = createXrTiming(session, log);
    timing.tick(0);
    expect(session.updateTargetFrameRate).not.toHaveBeenCalled();
    await timing.request(index);
    expect(session.updateTargetFrameRate.mock.calls).toEqual([[hz]]);
    expect(timing.take()).toContain('requestedHz=' + hz + ' reportedHz=120');
    session.frameRate = 90;
    timing.tick(12);
    expect(log).toHaveBeenCalledWith('xrRate', 'changed=90');
    expect(session.updateTargetFrameRate).toHaveBeenCalledTimes(1);
  });
  it('respects the saved choice on displays without 72 Hz and catches rejected requests', async () => {
    const log = vi.fn(), session = { supportedFrameRates: [90, 120], frameRate: 90,
      updateTargetFrameRate: vi.fn().mockRejectedValue(new Error('unsupported')) };
    const timing = createXrTiming(session, log);
    await timing.request(1);
    expect(session.updateTargetFrameRate).toHaveBeenCalledWith(120);
    expect(log).toHaveBeenCalledWith('xrRate', expect.stringContaining('rejected=120'));
    expect(timing.take()).toContain('requestedHz=120 reportedHz=90');
  });
  it('distinguishes missing API from a measured 72 Hz', async () => {
    const timing = createXrTiming({}, vi.fn());
    await timing.request(1);
    expect(timing.take()).toContain('requestedHz=- reportedHz=- xrN=0 xrP50ms=-');
  });
  it('counts pauses separately and keeps the interval across consecutive rows', () => {
    const timing = createXrTiming({}, vi.fn());
    [0, 14, 28, 55, 90, 590].forEach(timing.tick);
    const s = formatRow(1000, { timing: timing.take() });
    expect(s).toContain('xrN=4 xrP50ms=14.00 xrP95ms=35.00 xrMaxMs=35.00 xrOver20ms=2 xrOver28ms=1 xrGaps500ms=1');
    timing.tick(604);
    expect(timing.take()).toContain('xrN=1 xrP50ms=14.00 xrP95ms=14.00 xrMaxMs=14.00 xrOver20ms=0');
  });
});

describe('XR rate isolation', () => {
  it('requests a rate only on startup and explicit rate selection, independent of data installation', () => {
    const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
    expect(src.match(/xrTiming\.request\(/g)).toHaveLength(1); // the menu choice
    expect(src).toContain('if(firstDrawMs>=0)xrTiming.afterDraw(now,settings.rate)');
    expect(src.indexOf('xrTiming.afterDraw')).toBeGreaterThan(src.indexOf("timed('main',renderMain)"));
    const menu = src.split('\n').find(line => line.includes('choice(yq+450,') && line.includes('L.hz,rates.slice'));
    expect(menu).toContain("settings.rate=v;saveSettings(settings);void xrTiming.request(settings.rate,'menu')");
    expect(menu).not.toContain('applyQuality');
  });
  it('アプリが勝手に別のリフレッシュレートを要求しない。開始時は、メニューで選んで保存した値（初期値は 72 Hz）', async () => {
    const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8'), app = readFileSync(new URL('../../docs/app.js', import.meta.url), 'utf8');
    expect(src + app).not.toMatch(/updateTargetFrameRate|rate90to72|rateProbe/); expect(src).toContain('createXrTiming(session,partLogEv);'); expect(src).toMatch(/const DEFAULTS=\{[^\n]*[,{]rate:0,/);
    for (const [saved, hz] of [[0, 72], [2, 90]]) {
      const session = { supportedFrameRates: [72, 80, 90, 120], frameRate: 90, updateTargetFrameRate: vi.fn() }, t = createXrTiming(session, vi.fn()); expect(t.pending).toBe(true);
      for (let i = 0; i < 100; i++) await t.afterDraw(i * 11, saved); expect(session.updateTargetFrameRate.mock.calls).toEqual([[hz]]); expect(t.pending).toBe(false);
    }
  });
  it('separates observed rate changes from requests and excludes crossing intervals', async () => {
    const log = vi.fn(), session = { supportedFrameRates: [72, 80, 90, 120], frameRate: 72, updateTargetFrameRate: vi.fn() };
    const timing = createXrTiming(session, log);
    await timing.request(0, 'start');
    expect(log).toHaveBeenCalledWith('xrRate', expect.stringContaining('source=start'));
    [0, 18, 40].forEach(timing.tick);
    expect(timing.take()).toContain('xrRateChanges=0 xrOver1p5Periods=1');
    await timing.request(2, 'menu');
    timing.tick(54);
    session.frameRate = 90;
    [110, 128, 139].forEach(timing.tick);
    const row = timing.take();
    expect(row).toContain('xrN=2 xrP50ms=11.00 xrP95ms=18.00');
    expect(row).toContain('xrRateChanges=1 xrOver1p5Periods=1');
    timing.tick(150);
    expect(timing.take()).toContain('xrRateChanges=0 xrOver1p5Periods=0');
    expect(session.updateTargetFrameRate.mock.calls).toEqual([[72], [90]]);
  });
});

describe('XR startup after first volume draw', () => {
  function setup() {
    const log = vi.fn();
    const session = { supportedFrameRates: [72, 80, 90, 120], frameRate: 90, updateTargetFrameRate: vi.fn() };
    return { log, session, timing: createXrTiming(session, log) };
  }
  it.each([72, 80, 90, 120])('applies saved %i Hz once after the warmup', async hz => {
    const { timing, session, log } = setup();
    const index = timing.rates.indexOf(hz);
    for (let t = 2500; t < 3000; t += 10) timing.afterDraw(t, index);
    expect(session.updateTargetFrameRate).not.toHaveBeenCalled();
    await timing.afterDraw(3000, index);
    timing.afterDraw(5000, index);
    expect(session.updateTargetFrameRate.mock.calls).toEqual([[hz]]);
    expect(log).toHaveBeenCalledWith('xrRate', expect.stringContaining('source=start'));
  });
  it('requires multiple frames even if startup stalls', async () => {
    const { timing, session } = setup();
    for (let i = 0; i < 7; i++) timing.afterDraw(i * 200, 0);
    expect(session.updateTargetFrameRate).not.toHaveBeenCalled();
    await timing.afterDraw(1400, 0);
    expect(session.updateTargetFrameRate.mock.calls).toEqual([[72]]);
  });
  it('honors an early menu choice and labels same-rate requests without claiming a rate change', async () => {
    const { timing, session, log } = setup();
    timing.afterDraw(10, 0);
    await timing.request(2, 'menu');
    for (let i = 0; i < 90; i++) timing.afterDraw(20 * i + 30, 0);
    expect(session.updateTargetFrameRate.mock.calls).toEqual([[90]]);
    expect(log).toHaveBeenCalledWith('xrRate', expect.stringContaining('source=reapply'));
    expect(timing.take()).toContain('xrRateChanges=0 xrOver1p5Periods=0 xrRequests=1');
    expect(timing.take()).toContain('xrRequests=0');
  });
});

describe('device refresh rate preview', () => {
  it('omits the startup request, follows the runtime and still allows manual selection', async () => {
    const log = vi.fn(), session = { supportedFrameRates: [72, 80, 90, 120], updateTargetFrameRate: vi.fn() };
    const timing = createXrTiming(session, log, { deviceRate: true });
    expect(timing.deviceRate).toBe(true);
    session.frameRate = 90;
    for (let i = 0; i < 400; i++) {
      timing.tick(i * 11);
      timing.afterDraw(i * 11, 1);
    }
    expect(session.updateTargetFrameRate).not.toHaveBeenCalled();
    expect(timing.take()).toContain('requestedHz=- reportedHz=90');
    expect(log).toHaveBeenCalledWith('xrRate', expect.stringContaining('source=device startupRequest=0'));
    await timing.request(0, 'menu');
    expect(timing.deviceRate).toBe(false);
    timing.afterDraw(6000, 1);
    expect(session.updateTargetFrameRate.mock.calls).toEqual([[72]]);
  });
  it('the VR view asks for the rate of the menu, not for the device rate', () => {
    const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
    expect(src).toContain('createXrTiming(session,partLogEv);');
    expect(src).not.toContain('deviceRate:true');
  });
});
