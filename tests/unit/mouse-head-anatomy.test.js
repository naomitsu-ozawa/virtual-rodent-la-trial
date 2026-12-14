import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeRuns, unpackProject, compareFingerprints } from '../../docs/project-file.js';
import { registry } from '../../docs/sample-registry.js';
import { sampleCacheKey } from '../../docs/sample-sets.js';
import { analysisRunsContain, analysisRunsOverlap, analysisRunsVoxelCount, unionAnalysisRuns } from '../../docs/run-length.js';

const id = 'mouse-head-anatomy';
const read = (folder, file) => readFileSync(new URL('../../docs/demo/' + folder + '/' + file, import.meta.url));
const { project, files } = unpackProject(read(id, 'project.vrlab'));
const decode = path => decodeRuns(files[path], project.dataset);
const children = project.treeSegments.map(child => ({ ...child, runsBySlice: decode(child.runs) }));

describe('mouse head and thorax teaching sample', () => {
  it('opens independently without replacing the original level or sharing its cache', () => {
    expect(registry.byId[id].level).toBeNull();
    expect(registry.byId.sample3.level).toBe(1);
    const source = unpackProject(read('sample3', 'project.vrlab')).project;
    expect(compareFingerprints(source.dataset, project.dataset).ok).toBe(true);
    const slices = JSON.parse(read(id, 'index.json')).files;
    expect(slices).toEqual(JSON.parse(read('sample3', 'index.json')).files);
    expect(slices.length).toBe(project.dataset.slices);
    expect(sampleCacheKey('o', id, slices[0])).not.toBe(sampleCacheKey('o', 'sample3', slices[0]));
  });

  it('has four disjoint native child masks in scan coordinates, visible without the skeleton', () => {
    expect(project.segments.bone).toMatchObject({ active: true, enabled: false });
    expect(children.map(c => c.parentKey)).toEqual(['soft', 'soft', 'lung', 'lung']);
    expect(new Set(children.map(c => c.color)).size).toBe(4);
    for (const [i, child] of children.entries()) {
      expect(child.visible).toBe(true);
      expect(child.name).toBeTruthy();
      expect(analysisRunsVoxelCount(child.runsBySlice)).toBeGreaterThan(0);
      for (const other of children.slice(0, i))
        expect(analysisRunsOverlap(child.runsBySlice, other.runsBySlice)).toBe(false);
    }
  });

  it('preserves CT landmarks in the VRL x,y,z order, including both lung fields and the bifurcation', () => {
    // Orientation regression, not an accuracy claim: landmarks are specific to this series.
    const landmarks = [
      [[268, 168, 305]], [[255, 256, 150]],
      [[155, 250, 70], [370, 250, 70]],
      [[260, 314, 150], [192, 232, 65], [330, 253, 65]],
    ];
    for (const [i, points] of landmarks.entries())
      for (const xyz of points)
        expect(analysisRunsContain(children[i].runsBySlice, ...xyz), children[i].name).toBe(true);
  });

  it.each(['soft', 'lung'])('keeps exactly the child union under %s, with no additional HU or surface cut', key => {
    expect(project.segments[key]).toMatchObject({
      active: true, enabled: true, min: -4000, max: 61535, surfaceMm: 0, thicknessMm: 0,
    });
    const mask = decode(project.edits[key].keep);
    const union = unionAnalysisRuns(children.filter(c => c.parentKey === key), project.dataset.slices);
    for (let z = 0; z < mask.length; z++) {
      const a = mask[z] || [];
      const b = union[z];
      expect(a.length === b.length && b.every((v, i) => v === a[i]), 'slice ' + z).toBe(true);
    }
  });
});
