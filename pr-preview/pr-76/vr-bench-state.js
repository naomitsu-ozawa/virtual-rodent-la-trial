// PREVIEW ONLY (set MEASURE_YAW to null before this goes to the trial's main): the page and the AR view open in the exact state the speed is measured in: mouse abdomen, 30 cm, 40 cm in front, turned by MEASURE_YAW, volume resolution 100 %, no foveation,
// no hand tracking, two dedicated sections, every part out. Nothing is saved. null = nothing here runs. Pure but for startMeasurePage; unit-tested
export const MEASURE_YAW = 180;
export const MEASURE_SAMPLE = 'sample2', MEASURE_SEGMENTS = ['bone', 'fat'], MEASURE_SECTIONS = ['soft', 'bone'], MEASURE_CM = 30, MEASURE_DIST = 0.4;
// the start values of the app with the two settings of the measurement (vres 1 = 100 %, foveation 0 = off)
export const measureSettings = (defaults, version) => ({ ...defaults, wheel: [...defaults.wheel], wheelMig: 1, dv: version, vres: 1, foveation: 0, measure: true }); // measure: saveSettings leaves it alone

// the steps of the measurement, one call a frame: place (0 degrees) + sections -> every part out -> place (yaw) + sections. env: ready(), place(yawDegrees), sections(keys), sectionsReady(), cut(), partsOut(), now()
export function createMeasureRun(env, yaw) {
  let step = 0, at = -1;
  const hold = (ok, ms) => { const t = env.now(); if (!ok) { at = -1; return false; } if (at < 0) at = t; return t - at >= ms; };
  const next = () => { step++; at = -1; };
  return {
    get done() { return step >= 4; }, get step() { return step; },
    tick() {
      if (step === 0) { if (hold(env.ready(), 3000)) { env.place(0); env.sections(MEASURE_SECTIONS); next(); } }
      else if (step === 1) { if (hold(env.sectionsReady(), 1000)) { env.cut(); next(); } }
      else if (step === 2) { if (hold(env.partsOut(), 2000)) { env.place(yaw); env.sections(MEASURE_SECTIONS); next(); } }
      else if (step === 3) { if (hold(env.sectionsReady(), 1000)) next(); }
      return step >= 4;
    },
  };
}
// the page: open the practice data and show the segments of the measurement; the visitor only presses the AR button
export function startMeasurePage(g = globalThis, doc = document) {
  if (MEASURE_YAW === null) return false;
  doc.dispatchEvent(new CustomEvent('vrl-event-sample', { detail: { sampleSet: MEASURE_SAMPLE } }));
  const t = setInterval(() => {
    if (g.__vrlOpenSample !== MEASURE_SAMPLE || g.__vrlVolumeReady !== true) return;
    clearInterval(t); for (const k of MEASURE_SEGMENTS) { const c = doc.querySelector('[data-seg-enabled="' + k + '"]'); if (c && !c.checked) c.click(); }
  }, 500);
  return true;
}
