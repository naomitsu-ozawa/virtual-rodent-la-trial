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
    expect(src.match(/xrTiming\.request\(/g)).toHaveLength(2);
    expect(src.slice(src.indexOf('await renderer.xr.setSession(session);'), src.indexOf('let lastT=0;', src.indexOf('await renderer.xr.setSession(session);'))))
      .toContain("xrTiming.request(settings.rate,'start')");
    const menu = src.split('\n').find(line => line.includes('L.hz,rates.slice'));
    expect(menu).toContain("settings.rate=v;saveSettings(settings);void xrTiming.request(settings.rate,'menu')");
    expect(menu).not.toContain('applyQuality');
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
