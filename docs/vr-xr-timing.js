// Only request the rate selected by the existing quality settings.
// A fulfilled request alone does not establish the display rate.
export function createXrTiming(session, log, page = globalThis.location) {
  // URL opt-in applies only to startup. Never replace the saved index.
  let deviceRate = new URLSearchParams(page?.search).get('xrRate') === 'device';
  const rates = Array.from(session.supportedFrameRates || []).filter(v => v >= 60).sort((a, b) => a - b);
  const reported = () => session.frameRate > 0 ? session.frameRate : null;
  let lastRate = reported(), lastTime = null, requested = null;
  const intervals = new Float64Array(512);
  let count = 0, over20 = 0, over28 = 0, gaps = 0;
  let changes = 0, overBudget = 0;
  let startupPending = !deviceRate, firstDraw = null, drawn = 0, requests = 0;
  if (deviceRate) log('xrRate', 'source=device startupRequest=0 reported=' + (reported() ?? '-'));
  function resetWindow() {
    count = over20 = over28 = gaps = overBudget = 0;
  }
  async function request(savedIndex, source = 'menu') {
    startupPending = false;
    const hz = rates[Math.min(savedIndex, rates.length - 1)];
    if (!hz || !session.updateTargetFrameRate) {
      log('xrRate', 'unavailable reported=' + (reported() ?? '-'));
      return;
    }
    deviceRate = false;
    if (source === 'menu' && hz === reported()) source = 'reapply';
    requests++;
    requested = hz;
    log('xrRate', 'request=' + hz + ' supported=' + rates.join(',') + ' reported=' + (reported() ?? '-') + ' source=' + source);
    try {
      await session.updateTargetFrameRate(hz);
      log('xrRate', 'accepted=' + hz + ' reported=' + (reported() ?? '-'));
    } catch (err) {
      log('xrRate', 'rejected=' + hz + ' reason=' + (err?.name || 'unknown') + ' reported=' + (reported() ?? '-'));
    }
  }
  return {
    rates, request,
    get deviceRate() { return deviceRate; },
    // Called after rendering the volume. A menu choice always takes precedence.
    afterDraw(now, savedIndex) {
      if (!startupPending) return;
      firstDraw ??= now;
      drawn++;
      if (drawn >= 8 && now - firstDraw >= 500) {
        log('xrWarmup', 'frames=' + drawn + ' ms=' + Math.round(now - firstDraw));
        return request(savedIndex, 'start');
      }
    },
    tick(t) {
      const hz = reported();
      if (lastRate !== hz) {
        log('xrRate', 'changed=' + (hz ?? '-'));
        // Keep the first new interval separate from the old cadence. The FPS
        // row can still straddle the change, so mark it for exclusion.
        changes++;
        resetWindow();
        lastTime = null;
        lastRate = hz;
      }
      if (!Number.isFinite(t)) { lastTime = null; return; }
      const dt = lastTime === null ? 0 : t - lastTime;
      lastTime = t;
      // XR animation timestamps, not GPU durations. Count long pauses separately.
      if (dt >= 500) { gaps++; return; }
      if (dt <= 0 || count >= intervals.length) return;
      intervals[count++] = dt;
      // A long callback interval is a proxy, not a compositor drop count.
      if (hz && dt * hz > 1500) overBudget++;
      if (dt > 20) over20++;
      if (dt > 28) over28++;
    },
    take() {
      const a = intervals.subarray(0, count).sort();
      const pct = q => count ? a[Math.ceil(count * q) - 1].toFixed(2) : '-';
      const result = 'requestedHz=' + (requested ?? '-') + ' reportedHz=' + (reported() ?? '-')
        + ' xrN=' + count + ' xrP50ms=' + pct(.5) + ' xrP95ms=' + pct(.95) + ' xrMaxMs=' + pct(1)
        + ' xrOver20ms=' + over20 + ' xrOver28ms=' + over28 + ' xrGaps500ms=' + gaps
        + ' xrRateChanges=' + changes + ' xrOver1p5Periods=' + (lastRate ? overBudget : '-') + ' xrRequests=' + requests;
      changes = requests = 0;
      resetWindow();
      return result;
    }
  };
}
