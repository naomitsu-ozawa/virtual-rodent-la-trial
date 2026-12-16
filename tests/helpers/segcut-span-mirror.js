// CPU mirror of the cut-side span of the VRL_SEGCUT program (VRL_R8_SPAN in vr-view.js): the opaque events loop on a set without child segments, once as it is without the span (today) and once with it.
// The march is rest-alpha-mirror.js march with its counters and with events a ray can carry besides the dedicated planes' own cap: CT slices (ordinary sections, plane crossings) and an ordinary section's cap, and a ray
// start that is not on a box face (an ordinary section clips it). Per ray: ray.face (default true), ray.slices (sorted times), ray.ordCap (time or absent). Test code only.
import { sample, voxOf } from './rest-alpha-mirror.js';

const fr = Math.fround;
// span: false = today's loop; true = a creep sample on the cut side in the vacant range reads only the cut-side field (r8Span of the shader)
export function marchSpan(data, ray, cfg, span, C = { fetch: 0, jump: 0, creep: 0, spanned: 0, spanBreak: 0, reread: 0, hitInSpan: 0 }) {
  const { o, dir, t0, endT, step } = ray, { T, planes } = cfg, dims = data.dims, shown = cfg.shown ?? 15, kidsFlag = data.kidsFlag, face = ray.face !== false;
  const iv = planes.map(pl => { const side = pl.n[0] * o[0] + pl.n[1] * o[1] + pl.n[2] * o[2] - pl.w, slope = pl.n[0] * dir[0] + pl.n[1] * dir[1] + pl.n[2] * dir[2], hit = Math.abs(slope) > 1e-8, cr = hit ? -side / slope : -1e30;
    return { a: hit ? (slope > 0 ? cr : -1e30) : (side < 0 ? 1e30 : -1e30), b: hit && slope <= 0 ? cr : 1e30, cr, en: hit && slope > 0 }; });
  const slotIv = s => { const k = T.findIndex(x => x.kind === 'slot' && x.slot === s); return k < 0 ? null : iv[k]; };
  const childIv = c => { const k = T.findIndex(x => x.kind === 'child' && x.child === c); return k < 0 ? null : iv[k]; };
  const cutAt = (s, G, tt) => { const si = slotIv(s); let cut = si ? (tt < si.a || tt > si.b) : false; if (G >= 1) { if (cut && kidsFlag[s]) cut = false; const ci = childIv(G); if (!cut && ci) cut = tt < ci.a || tt > ci.b; } return cut; };
  const at = k => fr(t0 + k * step), posAt = t => [fr(o[0] + dir[0] * t), fr(o[1] + dir[1] * t), fr(o[2] + dir[2] * t)];
  const q = new Float64Array(5), dl = 0.01 * step;
  const chainAt = p => { sample(data, p, q); for (let s = 0; s < 4; s++) if (((shown >> s) & 1) && q[s] >= 127.5) return s; return -1; };
  const faceAfter = tmin => { let best = 1e30; for (const v of iv) if (v.en && v.cr > tmin && v.cr < best) best = v.cr; return best; };
  let capT = -1; for (const v of iv) if (v.en && v.cr >= t0 && v.cr <= endT && (capT < 0 || v.cr < capT)) capT = v.cr;
  const slices = ray.slices || [], events = []; let si = 0, ordT = ray.ordCap ?? -1;
  const fk = cfg.field ? cfg.fieldK : -1, fv = fk >= 0 ? iv[fk] : null, ftmp = cfg.field ? { dims, cls: [cfg.field, cfg.field, cfg.field, cfg.field], alpha: cfg.field } : null, fq = new Float64Array(5);
  // vacant: the open range where every shown slot is cut (the shader's vacant.x / vacant.y; the first sample on a box face stays on the normal path)
  let vx = -1e30, vy = 1e30;
  for (let s = 0; s < 4; s++) if ((shown >> s) & 1) { const sv = slotIv(s); if (!sv) { vy = -1e30; break; } if (sv.a > -1e30) vy = Math.min(vy, sv.a); else vx = Math.max(vx, sv.b); }
  vx = Math.max(vx, face ? t0 : -1);
  const eventTime = () => { let e = capT >= 0 ? capT : 1e30; if (ordT >= 0) e = Math.min(e, ordT); if (si < slices.length) e = Math.min(e, slices[si]); return e; };
  let k = 0, iters = 0, prevValid = false, prevSkip = false, prevF = 0, previousT = t0;
  const outside = tt => { sample(data, posAt(tt), q); let m = -1e9; for (let s = 0; s < 4; s++) if ((shown >> s) & 1) m = Math.max(m, q[s] / 255 - 0.5); return m; };
  const done = (kind, extra = {}) => ({ kind, iters, events: events.join(','), ...extra });
  for (let guard = 0; guard < 200000; guard++) {
    const t = at(k); if (t > endT) return done('exit');
    iters++;
    while (si < slices.length && slices[si] <= t + step) { events.push('s' + si + '@' + k); si++; }
    if (ordT >= 0 && t >= ordT) { const cp = posAt(ordT), ci = chainAt(cp), G = data.G[voxOf(dims, cp)]; if (ci >= 0 && !cutAt(ci, G, ordT)) return done('ocap', { t: ordT, idx: ci }); ordT = -1; }
    if (capT >= 0 && t >= capT) { const cp = posAt(capT), ci = chainAt(cp), G = data.G[voxOf(dims, cp)];
      if (ci >= 0 && cutAt(ci, G, capT - dl) && !cutAt(ci, G, capT + dl)) return done('cap', { t: capT, idx: ci });
      const ft = faceAfter(capT + dl); capT = ft <= endT && ft < 1e30 ? ft : -1; }
    const p = posAt(t); let dd; const fside = !!fv && (t < fv.a || t > fv.b);
    if (fside) { sample(ftmp, p, fq); dd = fr(fq[4]); if (dd >= 2.7 && fv.a > t) dd = Math.min(dd, fr(1.8 + (fv.a - t))); }
    else { sample(data, p, q); dd = fr(q[4]); }
    C.fetch++;
    if (dd >= 2.7 && k === 0 && face) { sample(data, p, q); for (let s = 0; s < 4; s++) if (((shown >> s) & 1) && q[s] >= 127.5) { dd = 0; break; } }
    if (dd >= 2.7) { C.jump++; k += Math.max(1, Math.floor(fr(fr(dd - 1.8) / step))); prevValid = false; prevSkip = false; previousT = fr(at(k) - step * 0.05); continue; }
    C.creep++;
    if (span && fside && t < vy && t > vx) {
      const ev = eventTime(), hi = t < fv.a ? Math.min(fv.a, vy) : vy;
      if (t + step < ev) {
        // the shader's r8Span: this sample is consumed (no classification read), then later ones while the field stays < 2.7, below hi, inside the ray and before the next event
        let used = 1, tt = t; previousT = t; k++; C.spanned++;
        sample(data, p, q); { const idx = chainAt(p); if (idx >= 0 && !cutAt(idx, data.G[voxOf(dims, p)], t)) C.hitInSpan++; }
        for (let j = 1; j < 32; j++) {
          tt = at(k); if (tt >= hi || tt > endT || tt + step >= ev) break;
          const pp = posAt(tt); sample(ftmp, pp, fq); C.fetch++; if (fr(fq[4]) >= 2.7) { C.spanBreak++; break; }
          { const idx = chainAt(pp); if (idx >= 0 && !cutAt(idx, data.G[voxOf(dims, pp)], tt)) C.hitInSpan++; }
          previousT = tt; k++; used++; C.spanned++; C.creep++;
        }
        iters += used - 1; prevValid = true; prevSkip = true; continue;
      }
    }
    C.fetch += 1;
    sample(data, p, q);
    let idx = -1, curF = -1; for (let s = 0; s < 4; s++) if (((shown >> s) & 1) && q[s] >= 127.5) { idx = s; curF = q[s] / 255 - 0.5; break; }
    if (idx >= 0 && cutAt(idx, data.G[voxOf(dims, p)], t)) { idx = -1; curF = -1; }
    if (idx >= 0) {
      if (prevSkip && prevValid) { C.reread++; C.fetch++; prevF = outside(previousT); }
      return done('hit', { t, idx, lo: previousT, f0: prevValid ? prevF : null, land: prevValid });
    }
    prevValid = true; prevSkip = false; prevF = outside(t); previousT = t; k++;
  }
  throw new Error('guard');
}
// random extra events of a ray: an ordinary section may clip its start (no longer on a box face), end it, add a CT slice at its crossing and a cap; plane crossings add CT slices
export function withEvents(ray, rnd, planes) {
  const r = { ...ray, face: true, slices: [] };
  const u = rnd();
  if (u < 0.5) {
    for (const pl of planes) { const slope = pl.n[0] * ray.dir[0] + pl.n[1] * ray.dir[1] + pl.n[2] * ray.dir[2]; if (Math.abs(slope) < 1e-8) continue; const cr = -(pl.n[0] * ray.o[0] + pl.n[1] * ray.o[1] + pl.n[2] * ray.o[2] - pl.w) / slope; if (cr > r.t0 && cr < r.endT && rnd() < 0.7) r.slices.push(Math.fround(cr)); }
  }
  if (u > 0.35 && u < 0.8) { // an ordinary section: its crossing is a slice, a cap, and moves the start (not a box face then) or the end
    const cr = Math.fround(r.t0 + rnd() * (r.endT - r.t0)), m = rnd();
    r.slices.push(cr);
    if (m < 0.4) { r.t0 = cr; r.face = false; r.ordCap = cr; } else if (m < 0.7) { r.endT = cr; } else r.ordCap = cr;
  }
  r.slices.sort((a, b) => a - b);
  return r;
}
