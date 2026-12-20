import { describe, it, expect } from 'vitest';
import { eyeMetrics, volumeScissors, foveaPixelSaving, foveaThreshold, capFromPpv, capFromBudget, nextCap, N_MAX, foveaRect, outsideFovea, ringFovea, foveaWorth, qualityText, PPV_CENTER, PPV_FAR, CAP_MIN, CAP_QUANT, CAP_HYST, FOVEA_HALF, FOVEA_K } from '../../docs/vr-render-scale.js';

// column-major 4x4 like THREE.Matrix4.elements
const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// the volume mesh: uniform scale s, centre at (x, y, z)
const model = (s, x, y, z) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, x, y, z, 1];
// perspective projection (three.js makePerspective) from tangents of the half angles: l, r, b, t (> 0), near n, far f
const persp = (l, r, b, t, n = 0.05, f = 100) => {
  const L = -l * n, R = r * n, B = -b * n, T = t * n;
  return [2 * n / (R - L), 0, 0, 0, 0, 2 * n / (T - B), 0, 0, (R + L) / (R - L), (T + B) / (T - B), -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0];
};
const P90 = persp(1, 1, 1, 1); // 90 deg symmetric: focal = viewport / 2 px per unit tangent
const HALF = [1, 1, 1], DIMS = [256, 256, 256];

describe('eyeMetrics: projected box, pixels per voxel', () => {
  it('a box straight ahead: covered pixels = the projected near face, px per voxel = focal x voxel / depth', () => {
    const s = 0.1, d = 0.65, vw = 1000, vh = 1000, out = {};
    const r = eyeMetrics(model(s, 0, 0, -d), HALF, DIMS, I(), P90, vw, vh, out);
    expect(r).toBe(out); // written into the caller's object (no allocation per frame)
    const nearHalfPx = s / (d - s) * vw / 2; // the near face (depth d - s) is the largest
    expect(r.cover).toBeCloseTo((2 * nearHalfPx) ** 2, 3);
    const voxel = 2 * s / 256, focal = vw / 2;
    expect(r.ppvCenter).toBeCloseTo(focal * voxel / d, 9);
    expect(r.ppvFar).toBeCloseTo(focal * voxel / (d + s), 9);
    expect(r.depthCenter).toBeCloseTo(d, 9); expect(r.inside).toBe(false);
    expect(r.cx).toBeCloseTo(vw / 2, 9); expect(r.cy).toBeCloseTo(vh / 2, 9);
  });
  it('magnifying 2x doubles px per voxel and about quadruples the covered pixels', () => {
    const a = eyeMetrics(model(0.03, 0, 0, -0.65), HALF, DIMS, I(), P90, 1000, 1000, {});
    const b = eyeMetrics(model(0.06, 0, 0, -0.65), HALF, DIMS, I(), P90, 1000, 1000, {});
    expect(b.ppvCenter / a.ppvCenter).toBeCloseTo(2, 9);
    expect(b.cover / a.cover).toBeGreaterThan(4); expect(b.cover / a.cover).toBeLessThan(4.6); // the near face comes closer too
  });
  it('the smallest voxel edge counts (anisotropic grid) and a 512 grid halves px per voxel', () => {
    const iso = eyeMetrics(model(0.1, 0, 0, -0.65), HALF, DIMS, I(), P90, 1000, 1000, {});
    const aniso = eyeMetrics(model(0.1, 0, 0, -0.65), [1, 1, 0.5], [256, 256, 256], I(), P90, 1000, 1000, {});
    expect(aniso.ppvCenter).toBeCloseTo(iso.ppvCenter / 2, 9);
    const fine = eyeMetrics(model(0.1, 0, 0, -0.65), HALF, [512, 512, 512], I(), P90, 1000, 1000, {});
    expect(fine.ppvCenter).toBeCloseTo(iso.ppvCenter / 2, 9);
  });
  it('the eye inside / at the box: the whole viewport counts; a box behind the eye covers nothing', () => {
    const inside = eyeMetrics(model(0.2, 0, 0, -0.05), HALF, DIMS, I(), P90, 800, 600, {});
    expect(inside.inside).toBe(true); expect(inside.cover).toBe(800 * 600);
    expect(Number.isFinite(inside.ppvFar)).toBe(true);
    const behind = eyeMetrics(model(0.1, 0, 0, 2), HALF, DIMS, I(), P90, 800, 600, {});
    expect(behind.cover).toBe(0); expect(behind.ppvCenter).toBe(Infinity);
  });
  it('a box partly off screen is clipped to the viewport', () => {
    const r = eyeMetrics(model(0.1, 0.6, 0, -0.65), HALF, DIMS, I(), P90, 1000, 1000, {});
    const full = eyeMetrics(model(0.1, 0, 0, -0.65), HALF, DIMS, I(), P90, 1000, 1000, {});
    expect(r.cover).toBeGreaterThan(0); expect(r.cover).toBeLessThan(full.cover);
  });
  it('a view matrix moves the eye: the same box seen from 0.65 m away along +x', () => {
    // camera at (0.65, 0, 0) looking down -x: view = inverse of (rotate +90 deg about y, then translate)
    const view = [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, -0.65, 1];
    const a = eyeMetrics(model(0.1, 0, 0, 0), HALF, DIMS, view, P90, 1000, 1000, {});
    const b = eyeMetrics(model(0.1, 0, 0, -0.65), HALF, DIMS, I(), P90, 1000, 1000, {});
    expect(a.depthCenter).toBeCloseTo(0.65, 9); expect(a.ppvCenter).toBeCloseTo(b.ppvCenter, 9); expect(a.cover).toBeCloseTo(b.cover, 3);
  });
  it('Quest 3 like numbers (about 1700 px over 2 tangent units, 256 grid): 1x / max / close-up', () => {
    const vw = 1700, vh = 1760, P = persp(1.0, 1.0, 1.0, 1.0), d = 0.65, NORM = 3.3; // the box is 3.3 units long (vr-view halfExt), longest side
    const at = (longM, depth) => eyeMetrics(model(longM / NORM, 0, 0, -depth), [1.65, 0.5, 0.5], [256, 80, 80], I(), P, vw, vh, {});
    const x1 = at(0.06, d), max = at(0.30, d), close = at(0.30, 0.75 * 0.30);
    expect(capFromPpv(x1.ppvCenter, x1.ppvFar)).toBe(1); // 6 cm at 65 cm: far below one px per voxel
    const cm = capFromPpv(max.ppvCenter, max.ppvFar); expect(cm).toBeGreaterThan(0.75); expect(cm).toBeLessThan(1); // 30 cm at 65 cm: about 1.5 px per voxel: little to save without losing detail
    const c = capFromPpv(close.ppvCenter, close.ppvFar);
    expect(c).toBeLessThan(0.5); expect(c).toBeGreaterThan(CAP_MIN);
    expect(close.ppvCenter * c).toBeGreaterThanOrEqual(PPV_CENTER - 1e-9); expect(close.ppvFar * c).toBeGreaterThanOrEqual(PPV_FAR - 1e-9);
  });
});

describe('capFromPpv / nextCap', () => {
  it('keeps PPV_CENTER at the centre and PPV_FAR at the far corner, within [CAP_MIN, 1]', () => {
    expect(capFromPpv(1.3, 1.0)).toBe(1); expect(capFromPpv(0.5, 0.4)).toBe(1);
    expect(capFromPpv(4, 2)).toBeCloseTo(Math.max(PPV_CENTER / 4, PPV_FAR / 2), 12);
    expect(capFromPpv(100, 100)).toBe(CAP_MIN);
    expect(capFromPpv(Infinity, Infinity)).toBe(CAP_MIN); expect(capFromPpv(0, 0)).toBe(1); expect(capFromPpv(NaN, 1)).toBe(1);
  });
  it('the applied cap is quantised up; rises at once, drops only beyond the hysteresis', () => {
    const q = nextCap(0, 0.4); expect(q).toBeGreaterThanOrEqual(0.4); expect(q - 0.4).toBeLessThan(CAP_QUANT); expect(Math.round(q / CAP_QUANT) * CAP_QUANT).toBeCloseTo(q, 12);
    expect(nextCap(q, 0.45)).toBeGreaterThanOrEqual(0.45); // more detail needed: at once
    expect(nextCap(q, q - CAP_QUANT)).toBe(q); // head bob: no change
    expect(nextCap(q, q - CAP_HYST - CAP_QUANT)).toBeLessThan(q);
    expect(nextCap(0.5, 1)).toBe(1); expect(nextCap(1, 0.01)).toBe(CAP_MIN);
  });
});

// ray budget: both eyes together about N_MAX rays per frame; cap = min(capFromPpv, capFromBudget)
describe('capFromBudget', () => {
  const QW = 2064, QH = 2208, QUEST = 2 * QW * QH; // Quest 3, one eye 2064 x 2208, both eyes: 9.1 M px
  it('N_MAX is 1 M rays per frame', () => { expect(N_MAX).toBe(1000000); });
  it('a full screen on Quest 3 (both eyes) gives sqrt(1e6 / 9.1e6) = 0.33', () => {
    expect(capFromBudget(QUEST)).toBeCloseTo(Math.sqrt(1e6 / QUEST), 12); expect(capFromBudget(QUEST)).toBeCloseTo(0.331, 3);
    expect(nextCap(1, capFromBudget(QUEST))).toBeCloseTo(11 / 32, 12); // applied: quantised up to 0.344
  });
  it('about a tenth of the screen (far away): the budget does not bite, the cap stays what capFromPpv gave', () => {
    const tenth = 0.1 * QUEST; // 0.91 M px < N_MAX
    expect(capFromBudget(tenth)).toBe(1);
    expect(capFromBudget(N_MAX)).toBe(1); expect(capFromBudget(0)).toBe(1); expect(capFromBudget(NaN)).toBe(1);
    expect(Math.min(0.8, capFromBudget(tenth))).toBe(0.8);
  });
  it('rays = cover x cap^2 stay at N_MAX whenever it bites; shrinks with the covered area', () => {
    for (const k of [0.15, 0.3, 0.5, 1]) { const c = capFromBudget(k * QUEST); expect(k * QUEST * c * c).toBeCloseTo(N_MAX, 3); }
    expect(capFromBudget(0.5 * QUEST)).toBeGreaterThan(capFromBudget(QUEST));
  });
  it('never below CAP_MIN', () => { expect(capFromBudget(1e12)).toBe(CAP_MIN); expect(capFromBudget(5e7, 1e6)).toBeCloseTo(Math.sqrt(0.02), 12); });
  it('the eye inside the box counts as the whole viewport (eyeMetrics cover), both eyes: 0.33', () => {
    const e = eyeMetrics(model(0.15, 0, 0, -0.05), HALF, DIMS, I(), P90, QW, QH, {}); expect(e.inside).toBe(true); expect(e.cover).toBe(QW * QH);
    expect(capFromBudget(2 * e.cover)).toBeCloseTo(0.331, 3);
  });
  it('30 cm at arm\'s length (0.66 m) and close-up on Quest 3 numbers: the budget caps the close-up only', () => {
    const P = persp(1, 1, 1, 1), at = (longM, depth) => eyeMetrics(model(longM / 3.3, 0, 0, -depth), [1.65, 0.6875, 0.6875], [256, 107, 107], I(), P, QW, QH, {});
    const far = at(0.30, 0.66), close = at(0.30, 0.15);
    const cf = Math.min(capFromPpv(far.ppvCenter, far.ppvFar), capFromBudget(2 * far.cover)), cc = Math.min(capFromPpv(close.ppvCenter, close.ppvFar), capFromBudget(2 * close.cover));
    expect(cf).toBeGreaterThan(cc); expect(cc).toBeLessThanOrEqual(capFromBudget(2 * close.cover) + 1e-12); expect(2 * close.cover * cc * cc).toBeLessThanOrEqual(N_MAX * 1.0001);
  });
  it('head bob around the 0.9 path boundary: the applied cap does not move on a +-1 % cover jitter (nextCap hysteresis)', () => {
    // cover where the budget cap is about 0.9: 1e6 / 0.81 = 1.235 M px
    let cap = 1, changes = 0, prev = null;
    for (let i = 0; i < 400; i++) {
      const cover = 1.235e6 * (1 + 0.01 * Math.sin(i * 0.9) + 0.005 * Math.sin(i * 2.3));
      cap = nextCap(cap, capFromBudget(cover)); if (prev !== null && cap !== prev) changes++; prev = cap;
    }
    expect(changes).toBeLessThanOrEqual(2);
  });
});

describe('foveaRect', () => {
  it('centred on the optical axis, +-FOVEA_HALF of the viewport, band inside', () => {
    const out = [0, 0, 0, 0, 0];
    foveaRect(500, 400, 1000, 800, out);
    expect(out[0]).toBeCloseTo(500 - FOVEA_HALF * 1000); expect(out[2]).toBeCloseTo(500 + FOVEA_HALF * 1000);
    expect(out[1]).toBeCloseTo(400 - FOVEA_HALF * 800); expect(out[3]).toBeCloseTo(400 + FOVEA_HALF * 800); expect(out[4]).toBeGreaterThan(1);
  });
  it('an asymmetric eye frustum moves the centre (eyeMetrics.cx) and the rect stays inside the viewport', () => {
    const P = persp(1.2, 0.8, 1, 1), r = eyeMetrics(model(0.1, 0, 0, -0.65), HALF, DIMS, I(), P, 1000, 1000, {});
    expect(r.cx).toBeCloseTo(1.2 / 2 * 1000, 6); // the axis lies 1.2 of 2 tangent units from the left edge
    const out = foveaRect(950, 500, 1000, 1000, [0, 0, 0, 0, 0]); expect(out[2]).toBe(1000);
  });
  it('periphery factors: なし / 中 / 強', () => { expect(FOVEA_K).toEqual([1, 0.75, 0.5]); });
});

describe('qualityText', () => {
  it('100 % with nothing to cap reads 100 %', () => { expect(qualityText({ modeF: 1, eff: 1 })).toBe('100%'); });
  it('100 % with the data-resolution cap shows the effective scale', () => {
    expect(qualityText({ modeF: 1, eff: 0.41 })).toBe('100%（データ解像度・実効 41%）');
    expect(qualityText({ modeF: 1, eff: 0.41, periphery: 0.5 })).toBe('100%（データ解像度・実効 41%） · 周辺 21%');
    expect(qualityText({ modeF: 1, eff: 0.41 }, false)).toBe('100% (data resolution: effective 41%)');
  });
  it('auto and manual 70 %', () => {
    expect(qualityText({ auto: true, modeF: 0.7, eff: 0.7 })).toBe('自動 70%');
    expect(qualityText({ auto: true, modeF: 1, eff: 0.5 })).toBe('自動 100%（データ解像度・実効 50%）');
    expect(qualityText({ modeF: 0.7, eff: 0.7, periphery: 0.5 })).toBe('70% · 周辺 35%');
  });
});

describe('foveation pays off only when enough of the volume lies outside the centre rect', () => {
  const vw = 1680, vh = 1760, P = persp(1, 1, 1, 1), at = (longM, depth, half) => eyeMetrics(model(longM / 3.3, 0, 0, -depth), half, [256, 107, 107], I(), P, vw, vh, {});
  const rect = e => foveaRect(e.cx, e.cy, vw, vh, [0, 0, 0, 0, 0]);
  it('max size at arm\'s length fits in the rect: no periphery pass (it would ray-march the whole volume a second time)', () => {
    const e = at(0.30, 0.66, [1.65, 0.6875, 0.6875]);
    expect(outsideFovea(e, rect(e))).toBe(0); expect(foveaWorth(0, e.cover, 0.5)).toBe(false);
  });
  it('the eye inside the box (whole viewport covered): worth it at 強 (k 0.5) and at 中 (k 0.75)', () => {
    const e = at(0.30, 0.10, [0.6875, 0.6875, 1.65]); expect(e.inside).toBe(true);
    const o = outsideFovea(e, rect(e)); expect(o / e.cover).toBeCloseTo(1 - (2 * FOVEA_HALF) ** 2, 2);
    const g = ringFovea(e, rect(e)); expect(g).toBeGreaterThan(0); expect(g).toBeLessThan(e.cover - o);
    expect(foveaWorth(o, e.cover, 0.5, false, g)).toBe(true); expect(foveaWorth(o, e.cover, 0.75, false, g)).toBe(true); expect(foveaWorth(o, e.cover, 1, false, g)).toBe(false);
  });
  it('hysteresis: switched on when it saves over 5 % of the covered pixels, kept until below 2 %; the ring drawn twice counts against it', () => {
    expect(foveaWorth(4, 100, 0.5, false)).toBe(false); expect(foveaWorth(4, 100, 0.5, true)).toBe(true);
    expect(foveaWorth(7, 100, 0.5, false)).toBe(true); expect(foveaWorth(2, 100, 0.5, true)).toBe(false); expect(foveaWorth(5, 0, 0.5)).toBe(false);
    expect(foveaWorth(30, 100, 0.5, false, 60)).toBe(true); expect(foveaWorth(30, 100, 0.5, false, 100)).toBe(false);
  });
  it('the covered rect is written (clipped) and matches the cover', () => {
    const e = at(0.06, 0.66, [1.65, 0.6875, 0.6875]);
    expect((e.x1 - e.x0) * (e.y1 - e.y0)).toBeCloseTo(e.cover, 6); expect(e.x0).toBeGreaterThan(0); expect(e.x1).toBeLessThan(vw);
  });
});

// `inside` (a box corner within NEAR_DEPTH of the eye: cover = the whole viewport) has a hysteresis: it leaves at NEAR_DEPTH x NEAR_EXIT
describe('eyeMetrics: inside hysteresis at the near boundary', () => {
  // an axis-aligned box whose near face lies `n` m in front of the eye
  const at = (n, out) => eyeMetrics(model(0.1, 0.05, 0, -(n + 0.1)), HALF, DIMS, I(), P90, 1000, 1000, out);
  it('enters at NEAR_DEPTH, stays inside up to NEAR_DEPTH x NEAR_EXIT, then leaves', () => {
    const out = {};
    expect(at(0.021, out).inside).toBe(false);
    expect(at(0.019, out).inside).toBe(true);
    expect(at(0.025, out).inside).toBe(true);   // was: false (flip-flop with a 3 mm head jitter)
    expect(at(0.029, out).inside).toBe(true);
    expect(at(0.031, out).inside).toBe(false);
    expect(at(0.025, out).inside).toBe(false);  // and the entry is the plain NEAR_DEPTH again
    expect(at(0.019, out).inside).toBe(true);
  });
  it('jitter around the boundary never flips the state; the old behaviour (a fresh out every call) flips on every crossing', () => {
    const out = {}; let flips = 0, last = null, oldFlips = 0, oldLast = null;
    for (let i = 0; i < 400; i++) {
      const n = 0.02 + 0.003 * Math.sin(i * 0.9) + 0.0015 * Math.sin(i * 2.3);
      const a = at(n, out).inside, b = at(n, {}).inside;
      if (last !== null && a !== last) flips++; last = a;
      if (oldLast !== null && b !== oldLast) oldFlips++; oldLast = b;
    }
    expect(flips).toBeLessThanOrEqual(1); expect(oldFlips).toBeGreaterThan(50);
  });
  it('away from the box nothing changes: a used out gives the same numbers as a fresh one', () => {
    const out = {}; at(0.019, out); at(0.031, out);
    for (const n of [0.031, 0.05, 0.1, 0.3, 0.65]) {
      const a = { ...at(n, out) }, b = { ...at(n, {}) };
      expect(a).toEqual(b);
    }
  });
});

describe('offscreen volume scissors', () => {
  const v = { x: 101, y: 3, z: 101, w: 93 };
  const rect = [123, 21, 182, 77];
  function regions(scale, eye, fov, peripheral) {
    const a = new Int32Array(16);
    const n = volumeScissors(a, v, scale, eye, fov, peripheral, 5);
    return Array.from({ length: n / 4 }, (_, i) => Array.from(a.slice(i * 4, i * 4 + 4)));
  }
  it('uses eye-local bounds, rounded viewport dimensions and a guard on every side', () => {
    const eye = { cover: 900, x0: 20, y0: 30, x1: 50, y1: 60 };
    expect(regions(.75, eye)).toEqual([[88, 22, 27, 28]]);
    expect(regions(.75, { ...eye, inside: true })).toEqual([[75, 2, 76, 70]]);
    expect(regions(1, { cover: 1, x0: 45, y0: 40, x1: 46, y1: 41 }, rect, true)).toEqual([]);
  });
  it('preserves every bilinear neighbour used by the composite for fractional scales', () => {
    for (const scale of [.1875, .375, .5625, .75]) for (const peripheral of [false, true]) {
      const rects = regions(scale, null, rect, peripheral);
      const [[x0, y0, w, h]] = regions(scale);
      const pixels = new Set();
      for (const [l, b, rw, rh] of rects) {
        for (let y = b; y < b + rh; y++) for (let x = l; x < l + rw; x++) pixels.add(y * 256 + x);
      }
      expect(pixels.size).toBe(rects.reduce((n, r) => n + r[2] * r[3], 0));
      expect(pixels.size).toBeLessThan(w * h);
      for (let y = v.y + .5; y < v.y + v.w; y++) for (let x = v.x + .5; x < v.x + v.z; x++) {
        const edge = Math.min(x - rect[0], y - rect[1], rect[2] - x, rect[3] - y);
        if (peripheral ? edge >= 5 : edge <= 0) continue;
        const l = Math.floor(x * scale - .5), b = Math.floor(y * scale - .5);
        for (let j = b; j <= b + 1; j++) for (let i = l; i <= l + 1; i++) {
          if (i >= x0 && i < x0 + w && j >= y0 && j < y0 + h && !pixels.has(j * 256 + i))
            throw new Error(`missing texel ${i},${j} at scale ${scale}`);
        }
      }
    }
  });
});

describe('foveation cost after rounding and bilinear margins', () => {
  const scratch = new Int32Array(16);
  const v = { x: 0, y: 0, z: 512, w: 512 };
  const rect = foveaRect(256, 256, 512, 512, []);
  it('rejects a marginal second pass when the real scissor areas save less than 5%', () => {
    const h = 256 * .612;
    const e = { cover: 4 * h * h, x0: 256 - h, x1: 256 + h, y0: 256 - h, y1: 256 + h };
    expect(foveaWorth(outsideFovea(e, rect), e.cover, .5, false, ringFovea(e, rect))).toBe(true);
    const gain = foveaPixelSaving(scratch, [{ viewport: v }], [e], [rect], .75, .5);
    expect(gain).toBeLessThan(foveaThreshold(false));
    expect(gain).toBeGreaterThan(foveaThreshold(true));
  });
  it('uses both eye origins, skips empty eyes and counts near-plane coverage', () => {
    const cams = [{ viewport: v }, { viewport: { ...v, x: 512 } }];
    const right = rect.map((n, i) => i === 0 || i === 2 ? n + 512 : n);
    const full = { inside: true, cover: 512 ** 2 }, empty = { cover: 0 };
    const gain = eyes => foveaPixelSaving(scratch, cams, eyes, [rect, right], .75, .5);
    expect(gain([full, full])).toBeGreaterThan(.4);
    expect(gain([full, empty])).toBe(gain([empty, full]));
    expect(gain([full, full])).toBe(gain([empty, full]));
    expect(gain([empty, empty])).toBe(0);
  });
});
