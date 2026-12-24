// the display-size cap (idea from the Dot PR 60 previews 1250+). Mouse abdomen 512 x 0.118 mm x 3 = 181 mm is the
// shared normal cap; longer data stays at real size; 0.30 m is the absolute cap. The cap goes through every scale path in vr-view.js.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { NORM_LONG, scaleLimits, clampScale, pinchScale, posToScale, scalePosOf, scaleStep, FALLBACK_MIN } from '../../docs/vr-real-scale.js';

const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const policy = src.slice(src.indexOf(' const NORMAL_ZOOM_M='), src.indexOf(' const zoomLimit='));
const normalZoomM = new Function(`${policy}\nreturn normalZoomM;`)();

describe('vr-real-scale.js: optional maxM (m, longest side)', () => {
  it('caps the upper limit and keeps the real-size floor; no maxM = unchanged 30 cm behaviour', () => {
    const abd = 512 * 0.118, l = scaleLimits(abd, 0.181);
    expect(l.max).toBeCloseTo(0.181 / NORM_LONG, 12); expect(l.min).toBeCloseTo(abd / 1000 / NORM_LONG, 12); expect(l.locked).toBe(false);
    expect(scaleLimits(abd).max).toBeCloseTo(0.30 / NORM_LONG, 12);
    expect(clampScale(1, abd, 0.181)).toBeCloseTo(0.181 / NORM_LONG, 12);
    expect(pinchScale(0.05, 0.1, 10, abd, 0.181)).toBeCloseTo(0.181 / NORM_LONG, 12);
    expect(posToScale(1, abd, 0.181)).toBeCloseTo(0.181 / NORM_LONG, 12);
    expect(scalePosOf(0.181 / NORM_LONG, abd, 0.181)).toBeCloseTo(1, 12);
    expect(scaleStep(0.181 / NORM_LONG, 1, abd, 1, 0.181)).toBeCloseTo(0.181 / NORM_LONG, 12);
  });
  it('data at or above the cap is locked at real size; unknown size keeps the fallback floor', () => {
    expect(scaleLimits(250, 0.25).locked).toBe(true);
    expect(scaleLimits(0, 0.181)).toEqual({ min: FALLBACK_MIN, max: 0.181 / NORM_LONG, locked: false });
  });
});

describe('vr-view.js: the shared cap', () => {
  it('181 mm for small data, real size for 182..300 mm, 30 cm above', () => {
    for (const mm of [0, NaN, 25.6, 60.416, 181]) expect(normalZoomM(mm)).toBeCloseTo(0.181, 12);
    for (const mm of [182, 245, 300]) expect(normalZoomM(mm)).toBeCloseTo(mm / 1000, 12);
    expect(normalZoomM(570)).toBeCloseTo(0.30, 12);
  });
  it('the cap holds with four or more sections of which one has a target; otherwise 30 cm', () => {
    const line = src.split('\n').find(l => l.startsWith(' const zoomLimit='));
    const limit = planes => new Function('planes', 'realLongMm', `${policy}\n${line}\nreturn zoomLimit;`)(planes, () => 60.416)();
    expect(limit([])).toBeCloseTo(0.30, 12);
    expect(limit([{ target: null }, {}])).toBeCloseTo(0.30, 12);
    const ded = { target: { kind: 'preset', key: 'soft' } };
    expect(limit([{ target: null }, ded])).toBeCloseTo(0.30, 12);
    expect(limit([ded, ded, ded])).toBeCloseTo(0.30, 12);
    expect(limit([ded, ded, ded, ded])).toBeCloseTo(0.181, 12);
    expect(limit([{}, {}, {}, ded])).toBeCloseTo(0.181, 12);
    expect(limit([{}, {}, {}, {}])).toBeCloseTo(0.30, 12);
  });
  it('every scale path passes the cap (slider, − / ＋, pinch, 実寸, per-frame clamp, view)', () => {
    for (const t of ['posToScale(pos,lm,max)', 'scaleStep(holder.scale.x,dir,lm,steps,max)', 'pinchScale(twoHand.s0,twoHand.d0,handDist(),realLongMm(),zoomLimit())',
      'const s=zoomClamp(s0);', 'clampScale(holder.scale.x,lm,zmax)', 'scalePosOf(holder.scale.x,lm,max)']) expect(src).toContain(t);
  });
});
