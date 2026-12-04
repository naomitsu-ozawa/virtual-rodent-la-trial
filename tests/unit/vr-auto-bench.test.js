import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createAutoBench, frameStats, abTarget, phaseLine, summaryLine, AB_PHASES, AB_F } from '../../docs/vr-auto-bench.js';

describe('vr-auto-bench', () => {
  it('the phases: all, target hidden, two / one ordinary sections, a selective section, the same without the creep skip', () => {
    expect(AB_PHASES.map(p => p.id)).toEqual(['all', 'hide', 'sec2', 'sec1', 'ded', 'dedNoSkip', 'ded2']);
    expect(AB_F).toBeLessThan(1);
    expect(abTarget(['bone', 'soft', 'fat'])).toBe('soft'); expect(abTarget(['bone', 'fat'])).toBe('bone'); expect(abTarget([])).toBe(null);
  });
  it('frameStats: per-frame fps median and minimum, mean and p95 frame time', () => {
    const s = frameStats([10, 20, 10, 10, 50]);
    expect(s.n).toBe(5); expect(s.fpsMed).toBeCloseTo(100, 9); expect(s.fpsMin).toBeCloseTo(20, 9); expect(s.msMean).toBeCloseTo(20, 9); expect(s.msP95).toBe(50);
    expect(frameStats([]).n).toBe(0);
  });
  it('runs every phase: waits until ready (or the time-out), drops the first part, counts the rest, then is done once', () => {
    const b = createAutoBench({ phases: [{ id: 'a' }, { id: 'b' }], phaseMs: 100, dropMs: 20, readyMs: 1000 });
    expect(b.tick(0, false, 0).apply.id).toBe('a');
    expect(b.tick(10, false, 10)).toBe(null); // not ready: waits
    let t = 10, r = null; const gpu = { vol: 0, volN: 0, main: 0, mainN: 0 };
    while (!r) { t += 10; gpu.vol += 5; gpu.volN++; r = b.tick(t, true, 10, { ...gpu }); }
    expect(r.apply.id).toBe('b'); expect(b.results[0].ready).toBe(true); expect(b.results[0].stats.fpsMed).toBeCloseTo(100, 9); expect(b.results[0].gpu.vol).toBeCloseTo(5, 9); expect(b.results[0].gpu.main).toBe(-1);
    r = null; while (!r) { t += 10; r = b.tick(t, false, 10); } // never ready: counted after readyMs, marked
    expect(r.done).toBe(true); expect(b.active).toBe(false); expect(b.results[1].ready).toBe(false); expect(b.results[1].gpu).toBe(null);
    expect(b.tick(t + 10, true, 10)).toBe(null);
    expect(phaseLine(b.results[1])).toMatch(/^b fps med 100 min 100 .*GPU - · NOT READY$/);
    expect(summaryLine(b.results, 'build 1')).toBe('autoBench build 1 · a 100/100 · b 100/100 (fps med/min)');
  });
  it('vr-view.js: nothing runs with the switch off; the render scale / auto scaler / foveation are held only while it runs', () => {
    const v = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
    expect(v).toContain("const ab={on:effectiveFlag('vrAutoBench',false),");
    expect(v).toContain("if(!ab.on||ab.done)return;");
    expect(v).toContain('const auto=!VRES[settings.vres]&&!abAct();');
    expect(v).toContain('fRaw=abAct()?Math.min(AB_F,rs.cap):auto?aq.f:');
    expect(v).toContain('benchTick();abTick();');
  });
});
