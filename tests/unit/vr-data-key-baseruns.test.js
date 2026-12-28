import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// vr-view.js needs a DOM, so this pins the source: baseRuns enter the VR data key (vrDataKey) and the hidden-cls key only for
// segments with a processed mask (the only ones whose VR data uses baseRuns, gpu-volume-data.js). The page-side auto-range
// counting creates baseRuns for the other segments right after data open and must not change the key.
describe('vrDataKey / hiddenClsKey count baseRuns only for processed-mask segments', () => {
  const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
  it('both keys gate idOf(st.baseRuns) on segmentHasProcessedMask(k)', () => {
    const gated = src.match(/segmentHasProcessedMask\(k\)\?idOf\(st\.baseRuns\):0/g) || [];
    expect(gated.length).toBe(2);
    expect(src).not.toMatch(/[,\[]idOf\(st\.baseRuns\)/);
  });
  it('the gate sits in the segment map of vrDataKey and hiddenClsKey', () => {
    for (const name of ['export function vrDataKey', 'const hiddenClsKey']) {
      const i = src.indexOf(name);
      expect(i).toBeGreaterThan(0);
      expect(src.slice(i, i + 700)).toContain('segmentHasProcessedMask(k)?idOf(st.baseRuns):0');
    }
  });
  // the function run from its text: a finished preparation is thrown away exactly when this key changes
  it('the voxels of a segment VR does not show do not change the key; those of a shown one do, and showing it does', () => {
    const i = src.indexOf('export function vrDataKey(){'), text = src.slice(i + 7, src.indexOf('\n}\n', i) + 2);
    const seg = { soft: { active: true, enabled: true }, lung: { active: true, enabled: false } }, edit = { soft: {}, lung: {} }; let event = false;
    const key = new Function('gpuVolumeTarget', 'SEGMENT_PRESET_ORDER', 'segmentState', 'segmentEditState', 'segAvail', 'segmentHasProcessedMask', 'idOf', 'segmentSourceSignature', 'shownRegions', 'shownChildren', 'gpuSegmentOrder', text + ';return vrDataKey')(
      () => ({ series: { id: 'x' } }), ['soft', 'lung'], seg, edit, g => !!g?.active && (!!g.enabled || event), () => true, o => o ? o.id : 0, () => '', () => [], () => [], () => ['soft']);
    const k0 = key(); seg.lung.enabled = true; expect(key()).not.toBe(k0); seg.lung.enabled = false; expect(key()).toBe(k0); // shown before its voxels exist
    edit.lung.baseRuns = { id: 8 }; expect(key()).toBe(k0);
    edit.soft.baseRuns = { id: 5 }; const k1 = key(); expect(k1).not.toBe(k0);
    seg.lung.enabled = true; const k2 = key(); expect(k2).not.toBe(k1); edit.lung.baseRuns = { id: 9 }; expect(key()).not.toBe(k2);
    seg.lung.enabled = false; event = true; const k3 = key(); edit.lung.baseRuns = { id: 10 }; expect(key()).not.toBe(k3); // event mode prepares the hidden ones too
  });
});
