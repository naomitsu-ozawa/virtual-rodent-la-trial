import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
const ver = JSON.parse(readFileSync(new URL('../../docs/version.json', import.meta.url), 'utf8')).version, tag = '?v=' + ver.replace(/\./g, '').replace(/-(\d+)$/, '-build$1');
const { MAX_DEDICATED_SECTIONS, canAddDedicatedSection } = await import(/* @vite-ignore */ '../../docs/vr-section-frame.js' + tag);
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
