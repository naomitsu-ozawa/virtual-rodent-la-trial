import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { cutTone, lightingGLSL, lightingWGSL } from '../../docs/lighting.js';

const normal = [0, 0, 1], color = [0.5, 0.5, 0.5], off = [0, 0, 0.5];
const ray = deg => [Math.sin(deg * Math.PI / 180), 0, Math.cos(deg * Math.PI / 180)];
const tone = (deg, smooth = false, n = normal) => cutTone(color, n, ray(deg), off, 0.25, smooth);
const delta = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

describe('VR/AR cut-face lighting at grazing', () => {
  it('removes the abrupt jump through 90 degrees', () => {
    const before = delta(tone(89.95), tone(90.05));
    const after = delta(tone(89.95, true), tone(90.05, true));
    expect(before).toBeGreaterThan(0.1);
    expect(after).toBeLessThan(before * 0.05);
    expect(tone(90, true).every(Number.isFinite)).toBe(true);
  });

  it('keeps the previous look outside the narrow grazing band', () => {
    for (const angle of [0, 30, 60, 85, 87, 93, 95, 120, 150, 180]) {
      expect(tone(angle, true)).toEqual(tone(angle));
    }
  });

  it('is continuous through a sweep and independent of the sign of the plane normal', () => {
    for (let i = 860; i < 940; i++) {
      const a = i / 10;
      expect(delta(tone(a, true), tone(a + 0.1, true))).toBeLessThan(0.02);
      expect(delta(tone(a, true), tone(a, true, [0, 0, -1]))).toBeLessThan(1e-12);
    }
  });

  it('uses the new rule only for the dedicated-section shader variant', () => {
    const shader = lightingGLSL();
    const guard = shader.match(/#ifdef VRL_SEGCUT\n([\s\S]*?)\n#else\n([^\n]*)\n#endif/);
    expect(Boolean(guard)).toBe(true);
    expect(guard[1]).toContain('smoothstep(-0.05,0.05,facing)');
    expect(guard[2].trim()).toBe('if(dot(n,viewDir)<0.0)n=-n;');
    expect(lightingWGSL()).not.toContain('smoothstep(-0.05,0.05,facing)');
    const vrSource = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
    const desktopSource = readFileSync(new URL('../../docs/webgl-volume.js', import.meta.url), 'utf8');
    expect(vrSource).toContain("VRL_SEGCUT:''");
    expect(desktopSource).not.toContain('VRL_SEGCUT');
  });
});


describe('flat dedicated cap comparison', () => {
  it('changes only the dedicated cap color at both cap render sites', () => {
    const vr = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
    const guard = /#ifdef VRL_SEGCUT\n +\/\/ A\/B:[^\n]+\n +if\(capPlane>=0&&segPlane\[capPlane\]>0&&segPlane\[capPlane\]!=16\)\{\n +([^\n]+)\n +\}\n#endif/g;
    const sites = [...vr.matchAll(guard)];
    expect(sites).toHaveLength(2);
    for (const site of sites) {
      expect(site[1]).toContain('lit=mix(regionColor');
      expect(site[1]).toContain('vrlDepth01(capAt,o,halfExt)');
      expect(site[1]).not.toMatch(/viewDir|vLightOff|vrlRealCut/);
      expect(vr.slice(site.index + site[0].length, site.index + site[0].length + 300)).toContain('depthMark(capAt,contribution)');
    }
    const slice = vr.slice(vr.indexOf('vec3 sliceLook('), vr.indexOf('vec4 sliceColor('));
    expect(slice).toContain('return vrlRealCut');
    expect(slice).not.toContain('A/B:');
  });
});
