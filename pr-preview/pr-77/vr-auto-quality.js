// VR automatic resolution. ボリューム解像度 = 自動: the resolution moves in steps of 10 % between the two limits chosen in the menu
// (上限 100 / 90 / 80 %, 下限 50 / 60 / 70 %), one step per 0.2 s window, down only while frames really arrive late.
// a step known to be late in this view is passed over, and 100 % is tried straight from below it (on Quest 3 90 % costs more than 100 %, so the way up by single steps never got past it). Nothing else is changed by it: the ray-march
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
const WINDOW_LATE = 0.6; // for one window: frames late, the longest frame left out. The share above is only 0.3 of a frame there, and the clock of the page alone varies by that much (measured on Quest 3: 80 % was given up at 72 fps)
export const AUTO_WINDOW = 200; // ms
const SECOND = 5;        // windows of the long look back
const UP_N = 5;          // windows in time before a step up
const HOLD = 10;         // windows in time at one resolution before it is remembered
const FAIL_LAPSE = 10, FAIL_LAPSE_MAX = 600; // windows (2 s .. 2 min) before a step that came late is tried again; four times as long each time a try fails
const FRESH_LAPSE = 25;  // windows (5 s): the longest wait for the highest step where it has not come late yet: seen from another side, or smaller on the screen. 2 s for the next step above
const AGAIN_LAPSE = 40, SOON = 100; // windows: 8 s before the first try when the step had gone up less than 20 s before, or was already known to be late from this side
const JUST = 60;         // windows (12 s): 90 % late, and 100 % in time this soon after it, in the same view
const SETTLED = 5, FORGET = 150; // windows: a section has stood still for 1 s after a move; not again within 30 s (sections are moved all the time, and in a heavy scene every try costs a few late frames)
const EVENT = 6, FIRST = 2, STOP = 3, HEAVY = 1.15; // windows (1.2 s) from a change of the picture or of a section that made the picture stop for a moment (in the first two windows: a frame of more than STOP budgets, or a window late by more than HEAVY): the late frames
                         // there are the change itself, and a lower resolution does not take them away (measured on Quest 3, sections put in again: a frame of 48 .. 57 ms, one window up to 49 % late, then 0 .. 10 % for up to 0.8 s; the picture often changes in two
                         // steps, 0.2 s apart). Nothing is judged in the first two, and in the other four only frames late by more than HEAVY. Without such a stop it is over after the first two; without a missed frame (MISSED budgets) in them it is judged as always.
                         // Sections moved again and again are judged as always too: only where the second before was in time
const MISSED = 1.7;
const STEADY = 25;       // windows (5 s) in time at one resolution: late frames after that are taken for a single event first, the next try comes after 2 s
const FAILS = 100;       // so many late places are remembered
const TURNED = Math.cos(Math.PI / 6); // another side: 30 degrees
const POWER_WAIT = 10;   // windows (2 s) from the start of the power to the step up: the clock of the GPU rises up to 2 s later (Meta, CPU and GPU levels), before that the frames would come late
const KNOWN_LAPSE = 25;  // windows (5 s) before the step above a remembered resolution is tried
const SOUND = 4;         // windows (0.8 s) in time after a step up, then late: taken for a single event the first time (a level that is too heavy comes late at once, measured on Quest 3)
const RISE_FAST = 10;    // late within this many windows after a step up: the step up was the cause
const SHRINK = 1.3;      // the volume covers this much less of the screen than when the frames came late

export const autoTop = i => AUTO_TOPS[i] ?? AUTO_TOPS[0];
export const autoBottom = i => AUTO_BOTTOMS[i] ?? AUTO_BOTTOMS[0];

// the sections: a number that changes when one was moved in the volume (planes: { x, y, z, w } = normal, distance). Compared with a margin: while the volume is turned by hand their values change in the last digits
export function createCutWatch() {
  let at = [], n = 0;
  return (planes, count) => {
    let same = at.length === 4 * count;
    for (let i = 0; same && i < count; i++) { const p = planes[i], k = 4 * i; same = Math.abs(p.x - at[k]) < 0.01 && Math.abs(p.y - at[k + 1]) < 0.01 && Math.abs(p.z - at[k + 2]) < 0.01 && Math.abs(p.w - at[k + 3]) < 0.002; }
    if (!same) { at = []; for (let i = 0; i < count; i++) { const p = planes[i]; at.push(p.x, p.y, p.z, p.w); } n++; }
    return n;
  };
}

export function createAutoQuality({ top = AUTO_TOPS[0], bottom = AUTO_BOTTOMS[0], known: stored = null } = {}) {
  const tenth = v => Math.min(10, Math.max(1, Math.round(v * 10))); // the level is a whole number of tenths: 10 = 100 %
  const known = [0, 1].map(i => { const v = stored?.[i] | 0; return v >= 1 && v <= 10 ? v : 0; }); // tenths: without power / on power; 0 = not known yet
  let rose = null, miss = null, hi = tenth(top), lo = Math.min(hi, tenth(bottom)), n, good = 0, held = 0, sinceUp = 999, from = 0, quick = false, wait = 0, lapse = FAIL_LAPSE, turn = 0, tried = false, clock = 0, nine = null, costly = false, skips = 0, ctx = null, how = null, cuts = null, settle = 0, forgot = -FORGET, rest = 0, event = 0, doubt = false, doubted = -STEADY, jolt = 0, power = -1, rise = 0, fell = false;
  // late: the levels not to go to before the wait is over (true = its frames came late, false = above a remembered one, not tried yet)
  // fails: where a level came late: { v: level, view, cover, at, sure }. sure = it came late when tried from below, or after 2 s in time in the same view. once = late after 0.8 s in time there. Not sure = once, for the first time, or on the way down only: the first second after a turn is heavier than the view itself (measured on Quest 3: 80 % came late then, and was in time later)
  // The same place = less than 30 degrees away and not clearly smaller on the screen. All are kept, not the last one alone: walking around must not start the tries again at every turn
  // costly: 90 % came late although 100 % was in time right after it (Quest 3: the headset's own simplification of the periphery works at 100 % only): passed over in both directions
  const late = new Map(), fails = [], past = [], nineOut = v => costly && v === 9 && hi === 10;
  const last = [], clamp = v => Math.min(hi, Math.max(lo, v)), mean = (f, t, l) => f > 2 ? Math.max(0, t - l) / (f - 1) : 0;
  const here = (r, view, cover) => !(view && r.view && view[0] * r.view[0] + view[1] * r.view[1] + view[2] * r.view[2] < TURNED) && !(cover > 0 && cover * SHRINK < r.cover);
  const bad = (v, view, cover, age = 0) => fails.some(r => r.v <= v && !(v === 10 && r.v === 9) && clock - r.at >= age && here(r, view, cover)); // a lower one late here: this one too (100 % may cost less than 90 %)
  const above = () => { for (let v = n + 1; v <= hi; v++) if (!late.has(v) && !nineOut(v)) return v; return 0; };
  const below = () => { for (let v = n - 1; v > lo; v--) if (late.get(v) !== true && !nineOut(v)) return v; return lo; };
  const up = () => nineOut(n + 1) ? hi : n + 1;
  const newWait = v => { lapse = v; wait = turn = 0; tried = false; };
  const goTo = v => { late.clear(); fails.length = 0; newWait(v ? KNOWN_LAPSE : FAIL_LAPSE); if (v) { n = clamp(v); for (let k = n + 1; k <= hi; k++) late.set(k, false); } good = held = rise = from = 0; nine = null; fell = doubt = false; event = 0; sinceUp = 999; last.length = 0; };
  n = hi; goTo(known[0]);
  return {
    get f() { return n / 10; },
    get range() { return [lo / 10, hi / 10]; },
    get known() { return [...known]; },
    // the limits chosen in the menu: they hold at once
    setRange(t, b) { const h = tenth(t), l = Math.min(h, tenth(b)); if (h === hi && l === lo) return; hi = h; lo = l; n = clamp(n); from = event = 0; doubt = false; late.clear(); fails.length = 0; newWait(FAIL_LAPSE); },
    // frames that say nothing about the picture (loading, a rebuild): forget the last second
    pause() { last.length = 0; good = held = 0; doubt = false; },
    // one window: frames, span (ms), longest (ms) of its frames, budget = frame budget (ms), key = what is shown (size, segments, sections, the state of their data), mode = the simplification of the periphery,
    // cut = where the sections are, cover = screen pixels the volume covers, view = unit vector from the volume to the eye in the volume's axes, power = the headset is on power
    update({ frames, span, longest, budget, ctx: key = null, mode = null, cut = null, cover = 0, view = null, power: on = false }) {
      const before = n, p = on ? 1 : 0;
      if (p !== power) {
        const first = power < 0; power = p; ctx = key; how = mode; cuts = cut;
        if (first) goTo(known[p] || n);
        else if (p) { goTo(n); rise = POWER_WAIT; } // on power: up when the clock has risen
        else { goTo(known[0] && Math.min(n, known[0])); if (n < known[0]) { lapse = UP_N; turn = known[0] < hi ? 1 : 0; } } // unplugged: down at once, never up at once (a second later the first try)
        return { f: n / 10, changed: n !== before, learnt: false };
      }
      if (rise && !--rise) { const to = known[1] || hi; if (to > n) { goTo(to); return { f: n / 10, changed: n !== before, learnt: false }; } }
      if (key !== ctx || cut !== cuts) { if (rest >= SECOND && held >= SECOND && last.length === SECOND) { event = EVENT; jolt = 0; if (sinceUp > RISE_FAST) { sinceUp = 999; from = 0; } } rest = 0; } else rest++;
      if (key !== ctx || mode !== how) { if (mode !== how) costly = false; ctx = key; how = mode; late.clear(); fails.length = 0; nine = null; newWait(FAIL_LAPSE); last.length = 0; held = 0; doubt = false; } // another picture: what was too heavy before says nothing about it
      if (cut !== cuts) { cuts = cut; settle = SETTLED; } else if (settle > 1) settle--; else if (settle && clock - forgot >= FORGET) { settle = 0; forgot = clock; fails.length = 0; } // a section was moved and has stood still for a second: what came late before the move says little now
      sinceUp++; wait++; clock++;
      const now = mean(frames, span, longest); let change = event > 0 && event--; // change: windows left of the wait after a change, this one included
      if (change > EVENT - FIRST) jolt = Math.max(jolt, longest > STOP * budget || now >= budget * HEAVY ? 2 : longest > MISSED * budget ? 1 : 0);
      const over = change === 1 || (change === EVENT - FIRST && jolt < 2); if (over && change > 1) change = event = 0;
      past.push({ view: view ? [...view] : null, cover }); if (past.length > HOLD) past.shift(); // where the volume was seen from in the last 2 s
      last.push([frames, span, longest]); if (last.length > SECOND) last.shift();
      let f = 0, t = 0, l = 0; for (const w of last) { f += w[0]; t += w[1]; l = Math.max(l, w[2]); }
      let learnt = false;
      // in time here for 2 s, then one window a little late (up to about 10 %: more shows in the last second as a whole): a single event (0.2 s with one or two late frames, seen on Quest 3 at a level that is in time). Wait for the next window: late too -> down. Once in 5 s: late frames that keep coming are the level's
      const single = frames > 2 && span - longest - (frames - 1) * budget > budget * WINDOW_LATE, second = last.length === SECOND && mean(f, t, l) > budget * LATE;
      if (single && !second && !change && !doubt && held >= HOLD && clock - doubted >= STEADY && now < budget * HEAVY) { doubt = true; doubted = clock; good = 0; return { f: n / 10, changed: false, learnt }; }
      const again = doubt && now > budget * LATE; doubt = false;
      if (single || second || again) {
        if (jolt && (change > EVENT - FIRST || (change && now < budget * HEAVY))) { good = held = 0; last.length = 0; return { f: n / 10, changed: false, learnt }; }
        const steady = held >= STEADY, same = r => here(r, view, cover) && here({ view, cover }, r.view, r.cover), risen = sinceUp <= RISE_FAST && !!from && same(rose), once = risen && held >= SOUND, sure = (held >= HOLD && same(past[0])) || (risen && (!once || fails.some(r => r.v === n && r.once && here(r, view, cover)))), topBad = bad(hi, view, cover, STEADY); good = held = 0; last.length = 0;
        if (n > lo) {
          const knew = fails.some(r => r.v === n && here(r, view, cover)), mark = { v: n, view: view ? [...view] : null, cover, at: clock, sure, once };
          late.set(n, true); if (!knew) { fails.push(mark); if (fails.length > FAILS) fails.shift(); } else for (const r of fails) if (r.v === n && here(r, view, cover)) { if (sure) r.sure = true; if (once) r.once = true; } if (n === 9) nine = mark; wait = 0; fell = true;
          if (sinceUp <= RISE_FAST && from) { // the step up was the cause: straight back to where it was in time. The next try: the highest and the next one above in turn, the wait four times as long
            turn = n === hi ? 1 : 0; n = Math.max(lo, from);
            if (!quick) { if (tried || bad(up(), view, cover)) lapse = Math.min(FAIL_LAPSE_MAX, lapse * 4); tried = true; } else if (!knew && miss && !same(miss)) lapse = Math.min(lapse, AGAIN_LAPSE); // seen from another side: the wait of up to 2 min does not come along
            miss = past.at(-1); // a try at a new place says nothing about the wait at the others
          } else { newWait(!steady && (knew || sinceUp <= SOON) ? AGAIN_LAPSE : FAIL_LAPSE); turn = n < hi && topBad ? 1 : 0; n = below(); } // the highest one is known to be late here, and not from this same fall: the way back up starts with the next one above
          from = 0;
        }
      } else {
        if (over && jolt) last.length = 0; // the change is over: its late frames are not part of the last second
        if (++held === HOLD) {
          if (n === 10 && nine && clock - nine.at <= JUST && here(nine, view, cover)) costly = true; else if (n === 9) costly = false;
          for (const v of [...late.keys()]) if (v <= n) late.delete(v); // the picture is lighter than it was then
          for (let k = fails.length; k--;) if (fails[k].v <= n && here(fails[k], view, cover)) fails.splice(k, 1);
          // a lower one is remembered only after late frames above it, not while a step above is still being kept out
          if (!rise) { if (n > known[p] || (fell && n < known[p])) { known[p] = n; learnt = true; } fell = false; }
        }
        if (good < UP_N) good++;
        if (n < hi && !rise && good >= UP_N) {
          let next = above(), at = false; // the next one not known to be late
          if (!next) { // else after a wait: short where it has not come late yet, otherwise the highest and the next one above in turn
            const step = up(), isBad = v => bad(v, view, cover), open = step < hi && isBad(step) && !fails.some(r => r.v <= step && r.sure && here(r, view, cover)), fresh = open ? step : turn && step < 9 && !isBad(step) ? step : !isBad(hi) ? hi : !isBad(step) ? step : 0;
            if (fresh && wait >= Math.min(lapse, fresh === hi ? FRESH_LAPSE : FAIL_LAPSE)) { next = fresh; at = open || wait < lapse; }
            else if (wait >= lapse) { next = turn ? step : hi; if (turn && nineOut(n + 1) && ++skips >= 5) { skips = 0; next = 9; } } // once in a while 90 % too: it may not be the costly one any more
          }
          if (next) { from = n; n = next; quick = at; rose = past.at(-1); sinceUp = 0; good = held = 0; last.length = 0; }
        }
      }
      return { f: n / 10, changed: n !== before, learnt };
    },
  };
}
