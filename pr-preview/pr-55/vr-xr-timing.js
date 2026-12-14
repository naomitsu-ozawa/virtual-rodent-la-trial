// Only request the rate selected by the existing quality settings.
// A fulfilled request alone does not establish the display rate.
export function createXrTiming(session, log) {
  const rates = Array.from(session.supportedFrameRates || []).filter(v => v >= 60).sort((a, b) => a - b);
  const reported = () => session.frameRate > 0 ? session.frameRate : null;
  let lastRate = reported(), lastTime = null, requested = null;
  const intervals = new Float64Array(512);
  let count = 0, over20 = 0, over28 = 0, gaps = 0;
  async function request(savedIndex) {
    const hz = rates[Math.min(savedIndex, rates.length - 1)];
    if (!hz || !session.updateTargetFrameRate) {
      log('xrRate', 'unavailable reported=' + (reported() ?? '-'));
      return;
    }
    requested = hz;
    log('xrRate', 'request=' + hz + ' supported=' + rates.join(',') + ' reported=' + (reported() ?? '-'));
    try {
      await session.updateTargetFrameRate(hz);
      log('xrRate', 'accepted=' + hz + ' reported=' + (reported() ?? '-'));
    } catch (err) {
      log('xrRate', 'rejected=' + hz + ' reason=' + (err?.name || 'unknown') + ' reported=' + (reported() ?? '-'));
    }
  }
  return {
    rates, request,
    tick(t) {
      const hz = reported();
      if (lastRate !== hz) {
        log('xrRate', 'changed=' + (hz ?? '-'));
        lastRate = hz;
      }
      if (!Number.isFinite(t)) { lastTime = null; return; }
      const dt = lastTime === null ? 0 : t - lastTime;
      lastTime = t;
      // XR animation timestamps, not GPU durations. Count long pauses separately.
      if (dt >= 500) { gaps++; return; }
      if (dt <= 0 || count >= intervals.length) return;
      intervals[count++] = dt;
      if (dt > 20) over20++;
      if (dt > 28) over28++;
    },
    take() {
      const a = intervals.subarray(0, count).sort();
      const pct = q => count ? a[Math.ceil(count * q) - 1].toFixed(2) : '-';
      const result = 'requestedHz=' + (requested ?? '-') + ' reportedHz=' + (reported() ?? '-')
        + ' xrN=' + count + ' xrP50ms=' + pct(.5) + ' xrP95ms=' + pct(.95) + ' xrMaxMs=' + pct(1)
        + ' xrOver20ms=' + over20 + ' xrOver28ms=' + over28 + ' xrGaps500ms=' + gaps;
      count = over20 = over28 = gaps = 0;
      return result;
    }
  };
}
