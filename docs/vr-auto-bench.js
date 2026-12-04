// VR auto measurement (設定 > デバッグ 「VRの自動計測」, debug-flags.js vrAutoBench): when the switch is on, a VR / AR session runs a fixed sequence of
// states once, with the volume held at one pose in front of the head and the render scale fixed, and writes each state's frame rate to the VR part log.
// Pure (no three.js, no DOM): the phases, the per-phase timing and the statistics. vr-view.js applies the states (its own segment / section / skip
// switches) and says each frame whether the state is in place (ready). Unit-tested in tests/unit/vr-auto-bench.test.js.

export const AB_PHASE_MS = 8000; // each state is counted this long once it is in place
export const AB_DROP_MS = 2000; // the first part of it is not counted
export const AB_READY_MS = 30000; // a state still not in place after this is counted anyway (marked not ready)
export const AB_F = 0.85; // the render scale while measuring (the offscreen path, as the auto scaler holds it on the headset); no foveation

// hide: the target slot hidden; planes: ordinary sections (ded: one section with the target slot as its target instead); noSkip: the creep skip off
export const AB_PHASES = [
  { id: 'all' },
  { id: 'hide', hide: true },
  { id: 'sec2', planes: 2 },
  { id: 'sec1', planes: 1 },
  { id: 'ded', planes: 1, ded: true },
  { id: 'dedNoSkip', planes: 1, ded: true, noSkip: true },
  { id: 'ded2', planes: 2, ded: true },
];

// the slot the selective section is put on: the soft tissue when it is shown (the slot the cut field was made for), else the first shown one
export const abTarget = shown => (shown.includes('soft') ? 'soft' : shown[0] || null);

// frame times (ms) -> fps median / min (per frame), mean and 95th percentile frame time
export function frameStats(dts) {
  const a = dts.filter(x => x > 0 && Number.isFinite(x)).sort((x, y) => x - y), n = a.length;
  if (!n) return { n: 0, fpsMed: 0, fpsMin: 0, msMean: 0, msP95: 0 };
  const med = n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
  return { n, fpsMed: 1000 / med, fpsMin: 1000 / a[n - 1], msMean: a.reduce((s, x) => s + x, 0) / n, msP95: a[Math.min(n - 1, Math.ceil(n * 0.95) - 1)] };
}

const r1 = x => (Math.round(x * 10) / 10).toFixed(1);
// one result -> one log line
export function phaseLine(res) {
  const s = res.stats, g = res.gpu;
  return res.id + ' fps med ' + Math.round(s.fpsMed) + ' min ' + Math.round(s.fpsMin) + ' · frame ms mean ' + r1(s.msMean) + ' p95 ' + r1(s.msP95) + ' · n ' + s.n +
    (g ? ' · GPU ms vol ' + (g.vol >= 0 ? r1(g.vol) : '-') + ' main ' + (g.main >= 0 ? r1(g.main) : '-') : ' · GPU -') + (res.ready ? '' : ' · NOT READY');
}
export const summaryLine = (results, head = '') => 'autoBench ' + head + (head ? ' · ' : '') + results.map(r => r.id + ' ' + Math.round(r.stats.fpsMed) + '/' + Math.round(r.stats.fpsMin)).join(' · ') + ' (fps med/min)';

// the run: tick(t, ready, dt, gpu) once a frame. t: ms; ready: the state of the current phase is in place; dt: the last frame time (ms);
// gpu: null or the cumulative GPU timer sums {vol, volN, main, mainN}. Returns {apply: phase} when a phase is to be put in place (also the first),
// {done: true} once after the last; else null. results: [{id, stats, gpu, ready}]
export function createAutoBench({ phases = AB_PHASES, phaseMs = AB_PHASE_MS, dropMs = AB_DROP_MS, readyMs = AB_READY_MS } = {}) {
  let i = -1, state = 'wait', at = 0, runAt = 0, wasReady = false, dts = [], g0 = null, counting = false, active = true;
  const results = [];
  const gpuAvg = (a, b) => (a && b ? { vol: b.volN > a.volN ? (b.vol - a.vol) / (b.volN - a.volN) : -1, main: b.mainN > a.mainN ? (b.main - a.main) / (b.mainN - a.mainN) : -1 } : null);
  return {
    results,
    get active() { return active; },
    get phase() { return phases[i] || null; },
    tick(t, ready, dt, gpu = null) {
      if (!active) return null;
      if (i < 0) { i = 0; state = 'wait'; at = t; return { apply: phases[0] }; }
      if (state === 'wait') {
        if (ready || t - at >= readyMs) { state = 'run'; runAt = t; wasReady = !!ready; dts = []; g0 = null; counting = false; }
        return null;
      }
      const e = t - runAt;
      if (e >= dropMs) { if (!counting) { counting = true; g0 = gpu ? { ...gpu } : null; } else dts.push(dt); }
      if (e < phaseMs) return null;
      results.push({ id: phases[i].id, stats: frameStats(dts), gpu: gpuAvg(g0, gpu), ready: wasReady });
      i++;
      if (i >= phases.length) { active = false; return { done: true }; }
      state = 'wait'; at = t;
      return { apply: phases[i] };
    },
  };
}
