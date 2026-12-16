import { describe, it, expect } from 'vitest';
import { readFileSync, appendFileSync } from 'node:fs';
import { makeScene, todayField, randomPlane, mkRnd, TARGETSETS, makeRays, march } from '../helpers/rest-alpha-mirror.js';
import { SCENARIOS, prodInput } from '../helpers/rest-alpha-property.js';
import { restAlphaBytes } from '../../docs/vr-segcut-field.js';
import { marchSpan, withEvents } from '../helpers/segcut-span-mirror.js';
import { shaderSource, expandShader } from '../helpers/glsl-preprocess-if.js';

// VRL_R8_SPAN: where every shown slot is cut away by its own plane (the range `vacant`), a creep sample on the cut side reads only the cut-side field, not the classification: no shown tissue can be a hit there.
// The march mirror runs each ray twice, as the program is without the span (today) and with it; every ray's result must be the same: the kind of the end, its position, slot and the samples the refinement needs, the
// iteration count, and the iteration at which every CT slice is composited. The sets without child segments only: with the kept children of a cut parent the same span skips true hits (the last test shows it).
// Rays per configuration: VRL_SPAN_RAYS (default small; the full proof of the commit used 60000 per configuration of the study and 20000 per rest-alpha scenario) on the grid VRL_SPAN_DIMS.
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const N_STUDY = +(process.env.VRL_SPAN_RAYS || 1200), N_REST = +(process.env.VRL_SPAN_RAYS16 || 400);
const DIMS = (process.env.VRL_SPAN_DIMS || '52,36,80').split(',').map(Number);
const scenes = new Map();
const sceneOf = (name, kids) => { const k = name + kids; if (!scenes.has(k)) { const sc = makeScene(name, DIMS); if (!kids) { sc.G.fill(0); sc.kidsFlag = [false, false, false, false]; } scenes.set(k, sc); } return scenes.get(k); };
const same = (a, b) => a.kind === b.kind && a.t === b.t && a.idx === b.idx && a.lo === b.lo && a.land === b.land && (!a.land || a.f0 === b.f0) && a.iters === b.iters && a.events === b.events;

function compare({ scene, tset, nT, shown, rest = false, kids = false, n }) {
  const rnd = mkRnd(7 * 1000 + nT * 17 + scene.charCodeAt(0) + tset.length + (rest ? 5 : 0) + (kids ? 9 : 0)), sc = sceneOf(scene, kids);
  const T = TARGETSETS[tset].slice(0, nT), planes = T.map(() => randomPlane(rnd, DIMS)), fld = todayField(sc, T);
  const mask = shown === 'T' ? T.reduce((m, x) => m | (1 << (x.kind === 'slot' ? x.slot : x.parent)), 0) : shown;
  let alpha = new Uint8Array(sc.n).fill(255);
  for (let s = 0; s < 4; s++) if ((mask >> s) & 1) { const d = sc.dist[s]; for (let i = 0; i < sc.n; i++) if (d[i] < alpha[i]) alpha[i] = d[i]; }
  if (rest) alpha = restAlphaBytes(prodInput(sc, T, planes, { shown: mask })).alpha; // the rest alpha is in the bytes (the program reads them for the jumps on the kept side)
  const data = { dims: DIMS, cls: sc.cls, G: sc.G, kidsFlag: sc.kidsFlag, alpha };
  const cfg = { T, planes, field: fld.f, fieldK: fld.k, shown: mask }, rays = makeRays(sc, rnd, n, planes.map(p => p.n), 0.85);
  const a = { fetch: 0, jump: 0, creep: 0, spanned: 0, spanBreak: 0, reread: 0, hitInSpan: 0 }, b = { ...a };
  let diff = 0, withSlices = 0, unclipped = 0;
  for (const base of rays) {
    const ray = withEvents(base, rnd, planes); if (ray.slices.length) withSlices++; if (ray.face === false) unclipped++;
    const ra = marchSpan(data, ray, cfg, false, a), rb = marchSpan(data, ray, cfg, true, b);
    if (!same(ra, rb)) diff++;
  }
  return { diff, n: rays.length, a, b, withSlices, unclipped, mask };
}

describe('VRL_R8_SPAN: the span changes no ray (CPU march mirror)', () => {
  it('the mirror without the span is the project\'s march mirror (same ends, positions, slots, refinement inputs) on rays without extra events', () => {
    const rnd = mkRnd(41), sc = sceneOf('B', false), T = TARGETSETS.slots.slice(0, 3), planes = T.map(() => randomPlane(rnd, DIMS)), fld = todayField(sc, T);
    const data = { dims: DIMS, cls: sc.cls, G: sc.G, kidsFlag: sc.kidsFlag, alpha: sc.alpha }, cfg = { T, planes, field: fld.f, fieldK: fld.k, shown: 15 };
    let n = 0, bad = 0;
    for (const ray of makeRays(sc, rnd, 600, planes.map(p => p.n), 0.85)) { const m = march(data, ray, cfg, 'jump'), s = marchSpan(data, ray, cfg, false); n++; if (m.kind !== s.kind || (m.kind !== 'exit' && (m.t !== s.t || m.idx !== s.idx))) bad++; }
    expect(n).toBe(600); expect(bad).toBe(0);
  });
  // the ten configurations of the study (scene, target set, number of planes, shown slots: all four, or only the targeted ones)
  const STUDY = [['A', 'slots', 4, 15], ['B', 'slots', 4, 15], ['C', 'cslots', 4, 15], ['A', 'slots', 2, 15], ['B', 'slots', 2, 15], ['C', 'cslots', 2, 15], ['A', 'slots', 2, 'T'], ['B', 'slots', 2, 'T'], ['C', 'cslots', 2, 'T'], ['B', 'slots', 3, 'T']];
  const totals = { rays: 0, diff: 0, spanned: 0, hitInSpan: 0 };
  for (const [scene, tset, nT, shown] of STUDY) {
    it(`study ${scene} ${tset} x${nT} shown=${shown}: 0 differing rays, no tissue hit inside a span`, () => {
      const r = compare({ scene, tset, nT, shown, n: N_STUDY });
      if (process.env.VRL_SPAN_LOG) appendFileSync(process.env.VRL_SPAN_LOG, JSON.stringify({ study: [scene, tset, nT, shown], dims: DIMS, n: r.n, diff: r.diff, today: r.a, span: r.b, withSlices: r.withSlices, notOnFace: r.unclipped }) + '\n');
      totals.rays += r.n; totals.diff += r.diff; totals.spanned += r.b.spanned; totals.hitInSpan += r.b.hitInSpan;
      expect(r.diff).toBe(0); expect(r.b.hitInSpan).toBe(0); expect(r.withSlices).toBeGreaterThan(r.n * 0.2); expect(r.unclipped).toBeGreaterThan(0);
      expect(r.b.fetch).toBeLessThanOrEqual(r.a.fetch); // never more texture fetches than today
    });
  }
  it('the span is used where it can be (a plane per shown slot): some rays are spanned, so the zero above is a statement about spans', () => {
    expect(totals.rays).toBeGreaterThan(0); expect(totals.spanned).toBeGreaterThan(0); expect(totals.diff).toBe(0);
  });
  // our sixteen rest-alpha scenarios, the same rays with the original alpha and with the rest alpha of the production bake in the bytes (the child segments of the scenes are removed: the program for them is another one)
  for (const sp of SCENARIOS) {
    for (const rest of [false, true]) {
      it(`rest-alpha scenario ${sp.name} (${rest ? 'rest alpha in the bytes' : 'original alpha'}), shown = every slot and only the targets: 0 differing rays`, () => {
        for (const shown of [15, 'T']) { const r = compare({ scene: sp.scene, tset: sp.tset, nT: sp.nT, shown, rest, n: N_REST }); if (process.env.VRL_SPAN_LOG) appendFileSync(process.env.VRL_SPAN_LOG, JSON.stringify({ rest: sp.name, restAlpha: rest, shown, n: r.n, diff: r.diff, spanned: r.b.spanned, hitInSpan: r.b.hitInSpan }) + '\n'); expect(r.diff, 'shown ' + shown).toBe(0); expect(r.b.hitInSpan).toBe(0); }
      });
    }
  }
  it('the same span with the kept children of the scene left in is wrong: it can skip a true hit (this is why the child programs do not have it)', () => {
    let hits = 0, diffs = 0;
    for (const [scene, tset, nT] of [['A', 'slots', 2], ['C', 'cslots', 2], ['B', 'slots', 3]]) { const r = compare({ scene, tset, nT, shown: 'T', kids: true, n: Math.max(N_STUDY, 800) }); hits += r.b.hitInSpan; diffs += r.diff; }
    expect(hits).toBeGreaterThan(0); expect(diffs).toBeGreaterThan(0);
  });
});

describe('VRL_R8_SPAN in the program text', () => {
  const CH = ['VRL_SEGCUT', 'VRL_NOHIDE', 'VRL_NO_GENERAL', 'VRL_OPAQUE'];
  it('is compiled into the programs of a set without child segments and results (the same programs as before, a per-ray condition), in no other', () => {
    for (const extra of [[], ['VRL_CLS4']]) {
      const t = expandShader(shaderSource(src), [...CH, ...extra]);
      expect(t).toContain('int r8Span(');
      expect(t).toContain('vec2 vacant=vec2(-1e30,1e30);');
      expect(t.match(/r8Span\(hi,eventT,endT,4096-iter,step,tcO,tcD,t,previousT\)/g)).toHaveLength(2); // the tight loop and the events loop
      expect(t).toContain('vacant.x=max(vacant.x,faceT);');
    }
    for (const defs of [[...CH, 'VRL_CHILDREN'], [...CH, 'VRL_REGIONS'], [...CH, 'VRL_CHILDREN', 'VRL_REGIONS'], ['VRL_SEGCUT', 'VRL_NO_GENERAL', 'VRL_NO_EVENTS', 'VRL_OPAQUE'], [...CH, 'VRL_PART'], ['VRL_NOHIDE', 'VRL_NO_GENERAL', 'VRL_OPAQUE'], ['VRL_SEGCUT']]) {
      const t = expandShader(shaderSource(src), defs);
      expect(t.includes('r8Span') || t.includes('vacant'), defs.join()).toBe(false);
    }
  });
  it('adds no define, uniform or sampler: the only new condition is the existing defines', () => {
    const a = src.indexOf('#define VRL_R8_SPAN'); expect(a).toBeGreaterThan(0);
    expect(src.match(/#if defined\(VRL_OPAQUE\) && defined\(VRL_NO_GENERAL\) && !defined\(VRL_PART\) && !defined\(VRL_NO_EVENTS\) && !defined\(VRL_REGIONS\) && !defined\(VRL_CHILDREN\)\n/g)).toHaveLength(1);
    expect(src).not.toContain('VRL_R8_SPAN:');
    expect(src).not.toMatch(/uniform [^;]*\bvacant\b/);
  });
});
