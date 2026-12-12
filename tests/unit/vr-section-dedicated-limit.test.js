import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
const ver = JSON.parse(readFileSync(new URL('../../docs/version.json', import.meta.url), 'utf8')).version, tag = '?v=' + ver.replace(/\./g, '').replace(/-(\d+)$/, '-build$1');
const { MAX_DEDICATED_SECTIONS, canAddDedicatedSection, sharedSectionInterval } = await import(/* @vite-ignore */ '../../docs/vr-section-frame.js' + tag);
const P = (kind, key) => ({ target: { kind, key } }), plain = () => ({ target: null });

describe('sections with a target: at most 4', () => {
  it('limit is 4; the 5th is refused from any entry', () => {
    expect(MAX_DEDICATED_SECTIONS).toBe(4);
    const four = [P('preset', 'a'), P('preset', 'b'), P('child', 'c'), P('preset', 'a')];
    expect(canAddDedicatedSection(four.slice(0, 3), { kind: 'preset', key: 'z' })).toBe(true);
    expect(canAddDedicatedSection(four, { kind: 'preset', key: 'z' })).toBe(false);
    expect(canAddDedicatedSection(four, null)).toBe(false);
  });
  it('per target never exceeds 4 and ordinary sections do not count', () => {
    const same = Array.from({ length: 4 }, () => P('child', 'k'));
    expect(canAddDedicatedSection(same, { kind: 'child', key: 'k' })).toBe(false);
    expect(canAddDedicatedSection(Array.from({ length: 3 }, () => P('child', 'k')), { kind: 'child', key: 'k' })).toBe(true);
    expect(canAddDedicatedSection([plain(), plain(), plain(), plain(), plain(), P('preset', 'a')], { kind: 'preset', key: 'a' })).toBe(true);
    expect(canAddDedicatedSection([], null)).toBe(true);
  });
});

describe('sharing the kept interval of a preset', () => {
  const a = P('preset', 'a');
  it('requires two to four enabled planes on the visible target', () => {
    for (let n = 1; n <= 5; n++) {
      const planes = Array(n).fill(a);
      expect(sharedSectionInterval(planes, planes.map((_, i) => i), n, 'a')).toBe(n >= 2 && n <= 4);
    }
  });
  it('rejects mixed targets, children, unbound targets and inactive entries', () => {
    for (const other of [P('preset', 'b'), P('child', 'a'), plain()]) {
      expect(sharedSectionInterval([a, other], [0, 1], 2, 'a')).toBe(false);
    }
    expect(sharedSectionInterval([a, a], [0, 1], 2, null)).toBe(false);
    expect(sharedSectionInterval([a, a, a], [0, 2], 3, 'a')).toBe(false);
    expect(sharedSectionInterval([a, a, a], [1, 2], 2, 'a')).toBe(false);
  });
});
