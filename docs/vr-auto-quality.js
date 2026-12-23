// VR automatic resolution. ボリューム解像度 = 自動: the resolution moves in steps of 10 % between the two limits chosen in the menu
// (上限 100 / 90 / 80 %, 下限 50 / 60 / 70 %), one step per 0.5 s window, and only while frames really arrive late. Nothing else is changed by it: the ray-march
// step stays as chosen in the menu, and the size on the screen lowers nothing by itself. A resolution chosen by hand (100 / 70 / 50 %) never comes here.
// Pure logic (no THREE / DOM) so it can be tested with mocked timings.
export const AUTO_TOPS = [1, 0.9, 0.8];      // settings.autoTop index
export const AUTO_BOTTOMS = [0.5, 0.6, 0.7]; // settings.autoBottom index
export const STEP_LEVELS = [1, 1.5, 2];
// the base ray-march step is STEP_VOXELS of the smallest voxel side of the texture actually in use (was: of the full grid,
// so the 256³ copy of 512³ data marched at 0.425 of its own voxel = twice the samples of the 512 case). Hits are bisection-refined and
// every colour / alpha contribution is per event (surface crossing, slice, cut face), not per step, so no opacity correction is needed.
export const STEP_VOXELS = 0.85;
// the VR menu (画質 tab, 刻み) switches the base step among these (voxels of the texture in use) while the session runs. The shader reads it as the stepSize uniform, so a switch
// recompiles nothing; stepChoiceScale is the factor on the 0.85 base (exactly 1 for the default), and the quality rungs (STEP_LEVELS) multiply the chosen base as before.
export const STEP_CHOICES = [0.85, 1, 1.25, 1.5];
export const stepChoiceScale = i => (STEP_CHOICES[i] ?? STEP_VOXELS) / STEP_VOXELS;
export const marchStep = (halfExt, dims) => Math.max(1e-5, STEP_VOXELS * Math.min(...[0, 1, 2].map(i => 2 * halfExt[i] / Math.max(1, dims[i]))));
// Judged by the frame intervals alone: the Quest browser offers no GPU timer (checked on Quest 3), so the room above is not known: a step up is tried, and taken back after one window if frames are late.
const LATE = 1.02;       // mean frame interval over the window, its longest frame left out, as a share of the frame budget: above it the frames are late (at 72 Hz: below about
                         // 70.5 fps). Both a few missed frames and every frame a little late count (Quest 3 shows both); one long frame alone (loading, a rebuild) does not
const UP_N = 2;          // windows in time before a step up
const FAIL_LAPSE = 20, FAIL_LAPSE_MAX = 960; // windows (10 s .. 8 min) a step that came late is kept out; doubled each time a step up to it fails
const RISE_FAST = 4;     // late within this many windows after a step up: the step up was the cause
const SHRINK = 1.3;      // the volume covers this much less of the screen than when the step failed: it may be tried again

export const autoTop = i => AUTO_TOPS[i] ?? AUTO_TOPS[0];
export const autoBottom = i => AUTO_BOTTOMS[i] ?? AUTO_BOTTOMS[0];

export function createAutoQuality({ top = AUTO_TOPS[0], bottom = AUTO_BOTTOMS[0] } = {}) {
  const tenth = v => Math.min(10, Math.max(1, Math.round(v * 10))); // the level is a whole number of tenths: 10 = 100 %
  let hi = tenth(top), lo = Math.min(hi, tenth(bottom)), n = hi, good = 0, sinceUp = 99, fail = 0, failCover = 0, failAge = 0, lapse = FAIL_LAPSE, ctx = null;
  return {
    get f() { return n / 10; },
    get range() { return [lo / 10, hi / 10]; },
    // the limits chosen in the menu: they hold at once
    setRange(t, b) { hi = tenth(t); lo = Math.min(hi, tenth(b)); n = Math.min(hi, Math.max(lo, n)); },
    // one 0.5 s window. interval = mean frame interval without the longest frame, budget = frame budget (ms), key = what is shown (size, segments, sections, the state of
    // their data), cover = screen pixels the volume covers
    update({ interval = 0, budget, ctx: key = null, cover = 0 }) {
      if (key !== ctx) { ctx = key; fail = 0; lapse = FAIL_LAPSE; } // another view: what was too heavy before says nothing about it
      if (fail && (++failAge >= lapse || (cover > 0 && cover * SHRINK < failCover))) fail = 0;
      sinceUp++;
      const before = n;
      if (interval > budget * LATE) {
        good = 0;
        if (n > lo) {
          lapse = sinceUp <= RISE_FAST ? Math.min(FAIL_LAPSE_MAX, lapse * 2) : FAIL_LAPSE;
          fail = n; failAge = 0; failCover = cover; n--;
        }
      } else if (n < hi && !(fail && n + 1 >= fail)) {
        if (++good >= UP_N) { n++; sinceUp = 0; good = 0; }
      } else good = 0;
      return { f: n / 10, changed: n !== before };
    },
  };
}
