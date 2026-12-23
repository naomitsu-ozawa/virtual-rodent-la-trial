// VR automatic resolution. ボリューム解像度 = 自動: the resolution moves in steps of 10 % between the two limits chosen in the menu
// (上限 100 / 90 / 80 %, 下限 50 / 60 / 70 %), one step per 0.2 s window, down only while frames really arrive late. Nothing else is changed by it: the ray-march
// step stays as chosen in the menu, and the size on the screen lowers nothing by itself. A resolution chosen by hand (100 / 70 / 50 %) never comes here.
// Comfort (late frames make people sick): the resolution that was in time is remembered, one on power and one without (the Quest 3 GPU runs at 640 / 456 MHz in passthrough),
// and a start, and a change of the power, go to it at once instead of finding it again through late frames.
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
const LATE = 1.02;       // mean frame interval, the longest frame left out, as a share of the frame budget: above it the frames are late (at 72 Hz: below about 70.5 fps).
                         // Judged on the window and on the last second: both a few missed frames and every frame a little late count (Quest 3 shows both); one long frame alone (loading, a rebuild) does not
export const AUTO_WINDOW = 200; // ms
const SECOND = 5;        // windows of the long look back
const UP_N = 5;          // windows in time before a step up
const HOLD = 10;         // windows in time at one resolution before it is remembered
const FAIL_LAPSE = 10, FAIL_LAPSE_MAX = 2400; // windows (2 s .. 8 min) a step that came late is kept out; four times as long each time a step up to it fails
const POWER_WAIT = 10;   // windows (2 s) from the start of the power to the step up: the clock of the GPU rises up to 2 s later (Meta, CPU and GPU levels), before that the frames would come late
const KNOWN_LAPSE = 25;  // windows (5 s) before the step above a remembered resolution is tried
const RISE_FAST = 10;    // late within this many windows after a step up: the step up was the cause
const SHRINK = 1.3;      // the volume covers this much less of the screen than when the step failed: it may be tried again

export const autoTop = i => AUTO_TOPS[i] ?? AUTO_TOPS[0];
export const autoBottom = i => AUTO_BOTTOMS[i] ?? AUTO_BOTTOMS[0];

export function createAutoQuality({ top = AUTO_TOPS[0], bottom = AUTO_BOTTOMS[0], known: stored = null } = {}) {
  const tenth = v => Math.min(10, Math.max(1, Math.round(v * 10))); // the level is a whole number of tenths: 10 = 100 %
  const known = [0, 1].map(i => { const v = stored?.[i] | 0; return v >= 1 && v <= 10 ? v : 0; }); // tenths: without power / on power; 0 = not known yet
  let hi = tenth(top), lo = Math.min(hi, tenth(bottom)), n, good = 0, held = 0, sinceUp = 99, fail = 0, failCover = 0, failAge = 0, lapse = FAIL_LAPSE, ctx = null, power = -1, rise = 0, fell = false;
  const last = [], clamp = v => Math.min(hi, Math.max(lo, v)), mean = (f, t, l) => f > 2 ? Math.max(0, t - l) / (f - 1) : 0;
  const goTo = v => { if (v) { n = clamp(v); fail = n < hi ? n + 1 : 0; lapse = KNOWN_LAPSE; } else { fail = 0; lapse = FAIL_LAPSE; } failAge = failCover = good = held = rise = 0; fell = false; sinceUp = 99; last.length = 0; };
  n = hi; goTo(known[0]);
  return {
    get f() { return n / 10; },
    get range() { return [lo / 10, hi / 10]; },
    get known() { return [...known]; },
    // the limits chosen in the menu: they hold at once
    setRange(t, b) { hi = tenth(t); lo = Math.min(hi, tenth(b)); n = clamp(n); },
    // frames that say nothing about the picture (loading, a rebuild): forget the last second
    pause() { last.length = 0; good = held = 0; },
    // one window: frames, span (ms), longest (ms) of its frames, budget = frame budget (ms), key = what is shown (size, segments, sections, the state of their data),
    // cover = screen pixels the volume covers, power = the headset is on power
    update({ frames, span, longest, budget, ctx: key = null, cover = 0, power: on = false }) {
      const before = n, p = on ? 1 : 0;
      if (p !== power) {
        const first = power < 0; power = p; ctx = key;
        if (first || !p) goTo(known[p] || (first ? n : 0)); else { goTo(n); rise = POWER_WAIT; } // unplugged: down at once. On power: up when the clock has risen
        return { f: n / 10, changed: n !== before, learnt: false };
      }
      if (rise && !--rise) { const to = known[1] || hi; if (to > n) { goTo(to); return { f: n / 10, changed: n !== before, learnt: false }; } }
      if (key !== ctx) { ctx = key; fail = 0; lapse = FAIL_LAPSE; last.length = 0; held = 0; } // another view: what was too heavy before says nothing about it
      if (fail && (++failAge >= lapse || (cover > 0 && cover * SHRINK < failCover))) fail = 0;
      sinceUp++;
      last.push([frames, span, longest]); if (last.length > SECOND) last.shift();
      let f = 0, t = 0, l = 0; for (const w of last) { f += w[0]; t += w[1]; l = Math.max(l, w[2]); }
      let learnt = false;
      if (mean(frames, span, longest) > budget * LATE || (last.length === SECOND && mean(f, t, l) > budget * LATE)) {
        good = held = 0; last.length = 0;
        if (n > lo) {
          lapse = sinceUp <= RISE_FAST ? Math.min(FAIL_LAPSE_MAX, lapse * 4) : FAIL_LAPSE;
          fail = n; failAge = 0; failCover = cover; n--; fell = true;
        }
      } else {
        // a lower one is remembered only after late frames above it, not while the step above is still being kept out
        if (++held === HOLD && !rise) { if (n > known[p] || (fell && n < known[p])) { known[p] = n; learnt = true; } fell = false; }
        if (n < hi && !(fail && n + 1 >= fail)) { if (++good >= UP_N) { n++; sinceUp = 0; good = held = 0; last.length = 0; } } else good = 0;
      }
      return { f: n / 10, changed: n !== before, learnt };
    },
  };
}
