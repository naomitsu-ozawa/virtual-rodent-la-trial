// VR/AR section planes: the plane limit and the frame's depth state. Pure helpers: no three.js, no DOM.
//
// Limit. The same number is in the volume shader (#define SECTION_PLANES in vr-view.js: the cutPlanes[] uniform array, the per-ray cross / slice
// arrays and their loops); tests/unit/vr-section-frame.test.js compares the two. Only the planes in use are tested: the shader's per-ray loops skip every index >= planeCount
// (vr-view.js writes planeCount = the number of shown planes, never the limit).
export const MAX_SECTION_PLANES = 10;
// Sections with a target segment (selective sections): at most 4 in all, hence at most 4 per target too. Gate of the add entrances only (a pure count; planes = [{target}]).
export const MAX_DEDICATED_SECTIONS = 4;
export function canAddDedicatedSection(planes, target = null) {
  const list = Array.isArray(planes) ? planes : [], ded = list.filter(p => p && p.target);
  if (ded.length >= MAX_DEDICATED_SECTIONS) return false;
  if (target && ded.filter(p => p.target.kind === target.kind && p.target.key === target.key).length >= MAX_DEDICATED_SECTIONS) return false;
  return true;
}
// Uniform entries [0, count) must all be active cuts of the same visible
// preset. A parked plane, child or ordinary slice needs the general path.
export function sharedSectionInterval(planes, dedicated, count, visibleKey) {
  if (visibleKey == null || count < 2 || count > MAX_DEDICATED_SECTIONS || dedicated.length !== count) return false;
  for (let i = 0; i < count; i++) {
    const target = planes[i]?.target;
    if (dedicated[i] !== i || target?.kind !== 'preset' || target.key !== visibleKey) return false;
  }
  return true;
}
// frame colours, one per plane index (the first four are the palette: soft gold, sky, rose, mint; the hands use vivid orange / indigo outside this set)
export const PLANE_COLORS = [0xf2d27a, 0x8ec5ff, 0xf5a3c7, 0x9be3b0, 0xc4a8ff, 0xffb980, 0x7fdcd2, 0xd6e885, 0xff9f94, 0xd2d9e0];
// the colour of the next plane: the first palette colour no plane uses (a palette of 10 for at most 10 planes: always one free)
export const nextPlaneColor = usedColors => { const used = new Set(usedColors); return PLANE_COLORS.find(c => !used.has(c)) ?? PLANE_COLORS[0]; };

// The frame (outline, arrow, number tag) is depth tested with the volume's written depth when the GPU occlusion is on (「実際に隠す」, vr-depth.js gpuOcclusionActive): the part of
// the frame behind tissue is not drawn (no ghost). It stays on top (no depth test) while it is operable: lit = the laser is on its band / tag, or it is
// grabbed / being dragged (the glow is shown then). Without the GPU occlusion (「薄くする」, no standard depth) it is always drawn on top, as before.
// The frame lies ON the cut plane and the volume writes the cut face depth pushed behind the plane (vr-depth.js depthBias), so the part of the frame on the cut face passes the test.
export const frameDepthTest = (occlusion, lit) => !!occlusion && !lit;

// the arrow is drawn ONLY while its plane is lit (the laser on its band / tag) or grabbed,
// always on top then (own material, no depth test), and short (ARROW_LEN m, was 0.09: the frame is 0.24 m wide). It fades in / out over ARROW_FADE_S instead of popping. arrowFade: the opacity 0..1 after dt seconds.
export const ARROW_LEN = 0.04, ARROW_FADE_S = 0.15, ARROW_FLASH_MS = 1000; // ARROW_FLASH_MS: after 「切り口反転」 the arrow shows this long (the laser is on the menu, the plane is not lit)
export const arrowFade = (op, lit, dt) => Math.min(1, Math.max(0, op + (lit ? 1 : -1) * Math.max(0, dt) / ARROW_FADE_S));
// drawn when the one-side cut (settings.cut === 2) is on for a clipping plane and the fade has not run out
export const arrowShown = (cutMode, planeCut, op) => cutMode === 2 && !!planeCut && op > 0;

// the section number tag is picked before anything else (vr-point.js resolveTriggerTarget): when the tissue surface along the same ray is nearer than the tag by more than eps
// (world metres) and the frame is hidden by the tissue (occlusion on), the tag is not there for the laser. tagDistance / tissueDistance: world metres along the ray (null = none).
export const tagBehindTissue = (occlusion, tagDistance, tissueDistance, eps = 1e-4) =>
  !!occlusion && tagDistance != null && tissueDistance != null && tissueDistance < tagDistance - eps;

// the 断面 tab lists the planes 4 at a time (10 rows do not fit the menu): page p (0-based) of count planes. page is clamped; pages >= 1.
export const SECTION_ROWS_PER_PAGE = 4;
export function sectionPage(count, page = 0, per = SECTION_ROWS_PER_PAGE) {
  const pages = Math.max(1, Math.ceil(Math.max(0, count) / per)), p = Math.min(pages - 1, Math.max(0, page | 0));
  return { page: p, pages, from: p * per, to: Math.min(count, (p + 1) * per) };
}
// the page that holds plane index i
export const pageOfPlane = (i, per = SECTION_ROWS_PER_PAGE) => Math.max(0, Math.floor(i / per));

// ---- delete a section by throwing it away, with a few seconds of 「元に戻す」 ----
// Fling = release the trigger while the dragged section frame moves fast AWAY from the volume. Pure helpers: no three.js, no DOM (vr-view.js samples and applies the result).
// what is measured is the FRAME (its centre in world metres), not the controller. A section is dragged by the laser and follows
// the hand rigidly with the hand as the pivot (vr-point.js sectionFollowStep), usually 0.4-1 m down the laser: a throw is mostly a wrist flick, the controller itself moves
// < 1 m/s while the frame sweeps at 3-6 m/s. And the outward axis starts at the volume centre and goes to the FRAME: the hand is between the viewer and the volume, so
// "centre -> hand" pointed back at the viewer and every forward / sideways throw read as 'inward'.
// Thresholds (named so they can be tuned on the headset; ?debug shows the measured values at each release):
//   FLING_SPEED_MPS  1.0 m/s peak frame speed in the last FLING_WINDOW_MS (a careful drag moves the frame at 0.2-0.8 m/s, a throw at 2-6 m/s;: 1.5 -> 1.0, on Quest: a
//                    throw had to go back past the shoulder to delete)
//   FLING_WINDOW_MS  200 ms before the release: the trigger is usually let go 50-150 ms after the fastest part of the flick
//   FLING_MIN_SPAN_MS  30 ms: each speed is taken over at least this long (2-3 frames at 72-90 Hz) so one jittery frame cannot make a throw
//   FLING_STALE_MS   120 ms: no frame sample this close to the release = no estimate (the release event comes one frame after the last sample; a heavy frame on Quest can take 30-60 ms)
//   FLING_COS        0.26 = the velocity must be within ~75 degrees of the outward axis (volume centre -> the frame at the release): a push into the volume never deletes
//   FLING_MIN_RADIUS_M  a frame closer than this to the volume centre has no usable outward axis: the head -> frame direction (away from the viewer) is used instead
export const FLING_SPEED_MPS = 1.0, FLING_WINDOW_MS = 200, FLING_MIN_SPAN_MS = 30, FLING_STALE_MS = 120, FLING_COS = 0.26, FLING_MIN_RADIUS_M = 0.03;
export const FLING_FADE_S = 0.3, FLING_MAX_FLY_MPS = 4, FLING_UNDO_MS = 5000; // fly-off / fade time, speed cap of the flying frame, how long 「元に戻す」 stays
export const FLING_DEBUG_MS = 8000; // ?debug / デバッグモード: how long the measured values of the last release stay on screen
// Velocity of a sampled point (the dragged frame): push(t ms, {x,y,z} world m) once per frame. measure(now) looks at the samples of the last windowMs before `now` (the release) and
// returns the FASTEST velocity over any pair of them at least FLING_MIN_SPAN_MS apart: {v: {x,y,z (m/s), speed} | null, n, spanMs, ageMs, why}. v is null (why says which) for
// fewer than 2 samples ('samples'), the newest older than FLING_STALE_MS ('stale'), or no pair far enough apart ('span'). A frame that stood still for the whole window reads ~0.
// velocity(now) = measure(now).v
export function createVelocityTracker({ windowMs = FLING_WINDOW_MS, minSpanMs = FLING_MIN_SPAN_MS, staleMs = FLING_STALE_MS } = {}) {
  let s = [];
  const measure = now => {
    const w = s.filter(q => q.t >= now - windowMs && q.t <= now), n = w.length, ageMs = n ? now - w[n - 1].t : null;
    if (n < 2) return { v: null, n, spanMs: 0, ageMs, why: 'samples' };
    if (ageMs > staleMs) return { v: null, n, spanMs: 0, ageMs, why: 'stale' };
    let best = null, bestSpan = 0;
    for (let j = 1; j < n; j++) {
      let i = j - 1; while (i > 0 && w[j].t - w[i].t < minSpanMs) i--;
      const a = w[i], b = w[j], span = b.t - a.t; if (span < minSpanMs) continue;
      const k = 1000 / span, x = (b.x - a.x) * k, y = (b.y - a.y) * k, z = (b.z - a.z) * k, speed = Math.hypot(x, y, z);
      if (!best || speed > best.speed) { best = { x, y, z, speed }; bestSpan = span; }
    }
    return best ? { v: best, n, spanMs: bestSpan, ageMs, why: null } : { v: null, n, spanMs: w[n - 1].t - w[0].t, ageMs, why: 'span' };
  };
  return {
    push(t, p) { s.push({ t, x: p.x, y: p.y, z: p.z }); const keep = t - 3 * windowMs; while (s.length > 2 && s[0].t < keep) s.shift(); },
    measure,
    velocity(now) { return measure(now).v; },
    reset() { s = []; },
    get size() { return s.length; },
  };
}
// Is the release a throw? v: {x,y,z} (m/s, world) or null: the frame's velocity; from: the frame's centre at the release (world); center: the volume centre; head: the viewer
// (used only when the frame is on the centre); blocked: a two-hand / grip gesture moved or scaled the volume during the drag. -> {fling, reason, speed, cos}
export function flingDecision({ v, from, center, head = null, blocked = false, minSpeed = FLING_SPEED_MPS, minCos = FLING_COS } = {}) {
  if (blocked) return { fling: false, reason: 'volume-gesture', speed: v ? Math.hypot(v.x, v.y, v.z) : 0, cos: 0 };
  if (!v || !from) return { fling: false, reason: 'no-velocity', speed: 0, cos: 0 };
  const speed = Math.hypot(v.x, v.y, v.z);
  let ax = from.x - (center?.x ?? 0), ay = from.y - (center?.y ?? 0), az = from.z - (center?.z ?? 0), r = Math.hypot(ax, ay, az);
  if (!center || r < FLING_MIN_RADIUS_M) { if (head) { ax = from.x - head.x; ay = from.y - head.y; az = from.z - head.z; r = Math.hypot(ax, ay, az); } else r = 0; }
  const axis = r > 1e-6, cos = axis && speed > 1e-9 ? (v.x * ax + v.y * ay + v.z * az) / (speed * r) : 0; // cos is reported even for a slow release (the ?debug readout)
  if (!(speed >= minSpeed)) return { fling: false, reason: 'slow', speed, cos };
  if (!axis) return { fling: false, reason: 'no-axis', speed, cos: 0 };
  return cos >= minCos ? { fling: true, reason: 'fling', speed, cos } : { fling: false, reason: 'inward', speed, cos };
}
// a section let go with the whole frame OUT OF VIEW is deleted whatever its speed / direction (thrown behind the shoulder; the loosened throw above still
// decides inside the view). points: world points of the frame ({x,y,z}: its 4 corners, plus its centre so a frame held so close that it covers the view is never "out");
// views: world -> clip matrices (16 numbers, column-major as three.js Matrix4.elements = projection * view) of the XR eyes. A point is in a view when it is in front of the eye and
// inside the eye's frustum widened by `margin` (NDC: 0.1 = 10 % each side); near / far are not judged. No points or no views (no XR camera) = never out of view.
export const OUT_OF_VIEW_MARGIN = 0.1;
export function pointInView(p, m, margin = OUT_OF_VIEW_MARGIN) {
  const w = m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15];
  if (!(w > 1e-6)) return false; // behind the eye
  const x = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12], y = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13], k = w * (1 + margin);
  return Math.abs(x) <= k && Math.abs(y) <= k;
}
export function frameOutOfView(points, views, { margin = OUT_OF_VIEW_MARGIN } = {}) {
  if (!points?.length || !views?.length) return false;
  for (const m of views) { if (!m || m.length < 16) return false; for (const p of points) if (pointInView(p, m, margin)) return false; }
  return true;
}
// one frame is not enough. While a section is dragged, vr-view.js asks every frame whether the frame is out of view AND at least OUT_OF_VIEW_MIN_DIST_M
// from the head (a frame held against the face is "out of view" of nothing); the release deletes only when that state has lasted OUT_OF_VIEW_HOLD_MS without a break.
export const OUT_OF_VIEW_HOLD_MS = 200, OUT_OF_VIEW_MIN_DIST_M = 0.35;
export const outOfViewNow = (outOfView, distM, minDist = OUT_OF_VIEW_MIN_DIST_M) => !!outOfView && Number.isFinite(distM) && distM >= minDist;
export function createOutOfViewTracker() {
  let since = null; // the time the unbroken out-of-view run began (null = in view now)
  return {
    update(now, out) { if (!out) since = null; else if (since == null) since = now; return this.heldMs(now); },
    heldMs(now) { return since == null ? 0 : Math.max(0, now - since); },
    reset() { since = null; },
  };
}
export const outOfViewRelease = (tracker, now, holdMs = OUT_OF_VIEW_HOLD_MS) => !!tracker && tracker.heldMs(now) >= holdMs;
// ?debug readout of the last section release (vr-view.js shows it for FLING_DEBUG_MS): d = flingDecision's result + the tracker's {n, spanMs, ageMs, why} + hand (controller
// peak speed, m/s, or null). -> lines of text (the first one is the verdict).
const FLING_WHY = { ja: { fling: '削除した', 'out-of-view': '視界の外で離した', slow: '遅い', inward: '外向きでない', 'volume-gesture': 'グリップ／両手操作あり', 'no-velocity': '速さを測れず', 'no-axis': '方向が決まらない' },
  en: { fling: 'deleted', 'out-of-view': 'released out of view', slow: 'too slow', inward: 'not outward', 'volume-gesture': 'grip / two-hand used', 'no-velocity': 'no speed estimate', 'no-axis': 'no direction' } };
const FLING_WHY_V = { ja: { samples: 'サンプル不足', stale: '最後のサンプルが古い', span: '区間が短い' }, en: { samples: 'too few samples', stale: 'last sample too old', span: 'span too short' } };
export function flingDebugLines(d, ja = true) {
  const L = ja ? 'ja' : 'en', f2 = x => (Number.isFinite(x) ? x.toFixed(2) : '-'), why = FLING_WHY[L][d.reason] || d.reason, wv = d.why ? (FLING_WHY_V[L][d.why] || d.why) : '';
  const head = d.fling ? (d.reason === 'out-of-view' ? (ja ? '投げ判定: 削除した（視界の外で離した）' : 'Throw: deleted (released out of view)') : (ja ? '投げ判定: 削除した' : 'Throw: deleted')) : (ja ? '投げ判定: 削除しない（' : 'Throw: kept (') + why + (wv ? ' / ' + wv : '') + (ja ? '）' : ')');
  return [
    head,
    (ja ? '枠の速さ ' : 'frame speed ') + f2(d.speed) + ' m/s (≥ ' + FLING_SPEED_MPS + ')' + (d.hand != null ? (ja ? '  手 ' : '  hand ') + f2(d.hand) + ' m/s' : ''),
    (ja ? '方向 cos ' : 'direction cos ') + f2(d.cos) + ' (≥ ' + FLING_COS + ')',
    (ja ? 'サンプル ' : 'samples ') + (d.n ?? 0) + (ja ? ' / 区間 ' : ' / span ') + Math.round(d.spanMs || 0) + ' ms' + (ja ? ' / 離すまで ' : ' / to release ') + (d.ageMs == null ? '-' : Math.round(d.ageMs)) + ' ms',
  ];
}
// fly-off of the deleted frame: one step of dt seconds. f = {pos, v, age}; opacity fades linearly 1 -> 0 over FLING_FADE_S; done at the end. capVelocity limits the throw to FLING_MAX_FLY_MPS.
export function capVelocity(v, maxMps = FLING_MAX_FLY_MPS) { const s = Math.hypot(v.x, v.y, v.z); if (!(s > maxMps)) return { x: v.x, y: v.y, z: v.z }; const k = maxMps / s; return { x: v.x * k, y: v.y * k, z: v.z * k }; }
export function flyStep(f, dt) {
  const d = Math.max(0, dt), age = f.age + d;
  return { pos: { x: f.pos.x + f.v.x * d, y: f.pos.y + f.v.y * d, z: f.pos.z + f.v.z * d }, v: f.v, age, opacity: Math.max(0, 1 - age / FLING_FADE_S), done: age >= FLING_FADE_S };
}

// What 「元に戻す」 needs to put a deleted section back exactly: its place in the list (= its number), colour, clip on/off, kept side, last hand, and its pose in the volume's
// object space (holder-local, so it stays right even if the volume was moved or scaled meanwhile). Plain numbers only (a copy: nothing shares the live objects).
// Selective section: target = the segment the section cuts ({kind: 'preset' (a parent preset, key = its segment key) | 'child' (a child segment, key = its key), key}); null / anything else = an
// ordinary section (it cuts every segment), as before. Kept as a frozen copy.
export function makeSectionSnapshot({ index, color, cut, side, hand = null, position, quaternion, wasSelected = false, target = null }) {
  return Object.freeze({
    index: index | 0, color, cut: !!cut, side: side < 0 ? -1 : 1, hand: hand === 'left' || hand === 'right' ? hand : null,
    target: target && (target.kind === 'preset' || target.kind === 'child') && typeof target.key === 'string' && target.key ? Object.freeze({ kind: target.kind, key: target.key }) : null,
    position: Object.freeze({ x: position.x, y: position.y, z: position.z }), quaternion: Object.freeze({ x: quaternion.x, y: quaternion.y, z: quaternion.z, w: quaternion.w }),
    wasSelected: !!wasSelected,
  });
}
// Where / how a snapshot is restored given the current planes (their colours, in list order): {ok:false, reason:'full'} at the limit, else the index (clamped to the list) and the colour
// (the saved one; when another plane has taken it meanwhile, the first free palette colour, so two planes never share a colour).
export function restorePlan(snap, usedColors, count, max = MAX_SECTION_PLANES) {
  if (!snap) return { ok: false, reason: 'none' };
  if (count >= max) return { ok: false, reason: 'full' };
  const used = new Set(usedColors), color = used.has(snap.color) ? nextPlaneColor(usedColors) : snap.color;
  return { ok: true, index: Math.min(Math.max(0, snap.index), count), color, recolored: color !== snap.color };
}
// The deletions that can still be undone: newest on top, each alive for windowMs (a second delete does not cancel the first: undo restores in reverse order, so each saved index is right).
// Adding a plane meanwhile is allowed (the index is clamped, the colour re-checked by restorePlan).
export function createSectionUndo({ windowMs = FLING_UNDO_MS, max = MAX_SECTION_PLANES } = {}) {
  let items = [];
  const prune = now => { items = items.filter(e => e.until > now); };
  return {
    push(snap, now) { prune(now); items.push({ snap, until: now + windowMs }); if (items.length > max) items.shift(); },
    peek(now) { prune(now); return items.length ? items[items.length - 1] : null; },
    pop(now) { prune(now); return items.pop() || null; },
    remainingMs(now) { prune(now); return items.length ? Math.max(0, items[items.length - 1].until - now) : 0; },
    size(now) { prune(now); return items.length; },
    clear() { items = []; },
  };
}
// The 「元に戻す」 board: placed once where the hand let go, pulled toward the head by `pull` m and kept min..max m from the head (a distance the other hand's laser reaches easily).
export const UNDO_BTN_PULL_M = 0.12, UNDO_BTN_MIN_M = 0.30, UNDO_BTN_MAX_M = 0.70;
export function undoButtonPlace(hand, head, { pull = UNDO_BTN_PULL_M, min = UNDO_BTN_MIN_M, max = UNDO_BTN_MAX_M } = {}) {
  const dx = hand.x - head.x, dy = hand.y - head.y, dz = hand.z - head.z, d = Math.hypot(dx, dy, dz);
  if (!(d > 1e-6)) return { x: head.x, y: head.y - 0.1, z: head.z - min };
  const k = Math.min(max, Math.max(min, d - pull)) / d;
  return { x: head.x + dx * k, y: head.y + dy * k, z: head.z + dz * k };
}
