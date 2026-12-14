import { describe, it, expect, vi } from 'vitest';
import { createXrTiming } from '../../docs/vr-xr-timing.js';
import { formatRow } from '../../docs/vr-part-log.js';

describe('XR session rate and frame intervals', () => {
  it('prefers 72 once and tracks the actual rate independently of promise resolution', async () => {
    const session = { supportedFrameRates: new Float32Array([120, 72, 90]), frameRate: 120, updateTargetFrameRate: vi.fn() };
    const log = vi.fn(), timing = createXrTiming(session, 2, log);
    await timing.request();
    expect(session.updateTargetFrameRate).toHaveBeenCalledWith(72);
    expect(timing.target()).toBe(120);
    expect(timing.take()).toContain('requestedHz=72 reportedHz=120');
    session.frameRate = 72;
    timing.tick(0);
    expect(log).toHaveBeenCalledWith('xrRate', 'changed=72');
    expect(timing.target()).toBe(72);
    expect(timing.selected()).toBe(0);
    await timing.request(1);
    expect(session.updateTargetFrameRate.mock.calls).toEqual([[72], [90]]);
  });
  it('respects the saved choice on displays without 72 Hz and catches rejected requests', async () => {
    const log = vi.fn(), session = { supportedFrameRates: [90, 120], frameRate: 90,
      updateTargetFrameRate: vi.fn().mockRejectedValue(new Error('unsupported')) };
    const timing = createXrTiming(session, 1, log);
    await timing.request();
    expect(session.updateTargetFrameRate).toHaveBeenCalledWith(120);
    expect(log).toHaveBeenCalledWith('xrRate', expect.stringContaining('rejected=120'));
    expect(timing.target()).toBe(90);
  });
  it('distinguishes missing API from a measured 72 Hz', async () => {
    const timing = createXrTiming({}, 0, vi.fn());
    await timing.request();
    expect(timing.take()).toContain('requestedHz=- reportedHz=- xrN=0 xrP50ms=-');
  });
  it('counts pauses separately and keeps the interval across consecutive rows', () => {
    const timing = createXrTiming({}, 0, vi.fn());
    [0, 14, 28, 55, 90, 590].forEach(timing.tick);
    const s = formatRow(1000, { timing: timing.take() });
    expect(s).toContain('xrN=4 xrP50ms=14.00 xrP95ms=35.00 xrMaxMs=35.00 xrOver20ms=2 xrOver28ms=1 xrGaps500ms=1');
    timing.tick(604);
    expect(timing.take()).toContain('xrN=1 xrP50ms=14.00 xrP95ms=14.00 xrMaxMs=14.00 xrOver20ms=0');
  });
});
