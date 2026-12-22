import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from '../../docs/vendor/three@0.186.0/build/three.module.js';
import { shaderTemplate, preprocess } from '../helpers/glsl-preprocess.js';

// Build 891: the VRL_SEGCUT programs draw the body while a part is out (the cut baked into clsTex), so they compile VRL_BAKE_CUT (bakeField) too, and the slot selectors of the march
// are uniforms set by the host (selU / offU). The Quest's fragment programs have 16 texture units: every program the app makes must stay within them.
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const tpl = shaderTemplate(src);

// the samplers a program declares and names anywhere else in its text (the conservative count: a sampler of a function main never calls is still counted)
const samplersOf = defs => {
  const t = preprocess(tpl, new Set(defs));
  const declared = [...t.matchAll(/uniform\s+(?:\w+\s+)*?[iu]?sampler\w+\s+(\w+)\s*;/g)].map(m => m[1]);
  return declared.filter(s => (t.match(new RegExp('\\b' + s + '\\b', 'g')) || []).length > 1);
};

const SETS = { '-': [], R: ['VRL_REGIONS'], C: ['VRL_CHILDREN'], RC: ['VRL_REGIONS', 'VRL_CHILDREN'] };
const VARIANTS = { full: [], combined: ['VRL_NO_GENERAL', 'VRL_OPAQUE'], noEvents: ['VRL_NO_GENERAL', 'VRL_NO_EVENTS', 'VRL_OPAQUE'] };
// the copies the app makes of each variant (vr-view.js: VRL_NOHIDE, the parts' VRL_PART and VRL_CLSBOX, the dedicated-section programs with their fixed counts / per-slot field / shared interval)
const COPIES = {
  ordinary: [], nohide: ['VRL_NOHIDE'], part: ['VRL_PART'], clsbox: ['VRL_CLSBOX'], clsboxNohide: ['VRL_CLSBOX', 'VRL_NOHIDE'],
  segcut: ['VRL_SEGCUT'], segcutNohide: ['VRL_SEGCUT', 'VRL_NOHIDE'],
  ...Object.fromEntries([1, 2, 3, 4].flatMap(n => [[`limit${n}`, ['VRL_SEGCUT', `VRL_SEGCUT_LIMIT ${n}`, `SECTION_PLANES ${n}`]], [`limit${n}Multi`, ['VRL_SEGCUT', `VRL_SEGCUT_LIMIT ${n}`, `SECTION_PLANES ${n}`, 'VRL_SEGCUT_MULTI']], [`limit${n}Shared`, ['VRL_SEGCUT', `VRL_SEGCUT_LIMIT ${n}`, `SECTION_PLANES ${n}`, 'VRL_SHARED_INTERVAL']]])),
};

describe('build 891: the sampler budget and the dedicated sections while a part is out', () => {
  it('every program the app makes names at most 16 samplers (the texture units of a Quest fragment program)', () => {
    let worst = 0, checked = 0;
    for (const set of Object.values(SETS)) for (const four of [false, true]) for (const v of Object.values(VARIANTS)) for (const c of Object.values(COPIES)) {
      const n = samplersOf(['VRL_MEDIUMP', ...set, ...v, ...(four ? ['VRL_CLS4'] : []), ...c]).length;
      expect(n).toBeLessThanOrEqual(16);
      worst = Math.max(worst, n); checked++;
    }
    expect(checked).toBe(4 * 2 * 3 * Object.keys(COPIES).length);
    expect(worst).toBe(16); // results + child segments + four stored segments, a dedicated-section program: no unit to spare
  });

  it('the VRL_SEGCUT programs light the baked cut (VRL_BAKE_CUT), the VRL_PART ones do not', () => {
    const base = ['VRL_MEDIUMP', 'VRL_REGIONS', 'VRL_CHILDREN', 'VRL_NO_GENERAL', 'VRL_OPAQUE'];
    expect(samplersOf([...base, 'VRL_SEGCUT', 'VRL_SEGCUT_LIMIT 1', 'SECTION_PLANES 1'])).toContain('bakeField');
    expect(samplersOf([...base, 'VRL_SEGCUT'])).toContain('bakeField');
    expect(samplersOf([...base])).toContain('bakeField');
    expect(samplersOf([...base, 'VRL_PART'])).not.toContain('bakeField');
    expect(samplersOf(['VRL_MEDIUMP', 'VRL_CHILDREN', 'VRL_SEGCUT'])).not.toContain('bakeField'); // no VRL_NO_GENERAL: no baked body
  });

  it('a dedicated section stops being one only while the body is drawn by its VRL_PART program (not merely while a part is out)', () => {
    expect(src).toContain('if(parts.length&&partBodySet(variantKey()))why=1;');
    expect(src).not.toContain('if(parts.length)why=1;');
    // while the cut is baked the body's set is the ordinary one (partBodySet null), which segCutSet replaces by its VRL_SEGCUT copy
    // build 899: nor while the bake can still come (the targets are hidden by their voxels, the hidden state is loose); a bake that cannot be made: the VRL_PART body
    expect(src).toContain('partBodySet=vk=>partRes?.bakeBound||partCutHeld()?null:partBodySetRaw(vk);');
    expect(src).toContain('const partCutHeld=()=>!!(parts.length&&planes.some(p=>p.target&&p.cut)&&partBakeCan());');
    expect(src).toContain('if(!r.bakeBound&&partCutHeld())return true;');
    expect(src).toContain('scEnsure(vk,true,drawLimit,drawMulti,true)');
    // build 900: without a parallel compile (Quest) the page links the hidden-capable copies before the session
    expect(src).toContain('for(const hides of nh?[false,true]:[false])for(const limit of hides?[0,1,2]:[0,1,2,3,4])');
    expect(src).toContain("warmSec.keys.add(segCutProgramKey(own,nhx,limit,shared,multi)+'|'+vk);");
  });

  it('the slot selectors are uniforms the host fills from clsChan / segA of the same set (no per-fragment copies held through the march)', () => {
    expect(src).not.toMatch(/VRL_MP vec4 sel0=vec4\(0\.0\)/);
    expect(src).toContain('uniform VRL_MP vec4 selU[4];uniform VRL_MP vec4 offU;');
    for (const k of [0, 1, 2, 3]) expect(src).toContain(`#define sel${k} selU[${k}]`);
    const i = src.indexOf('const withSlotSelectors='), j = src.indexOf('const volumeUniforms=', i);
    const withSlotSelectors = new Function('THREE', src.slice(i, j).replace(/\/\/[^\n]*\n/g, '\n') + '\nreturn withSlotSelectors;')(THREE);
    const u = withSlotSelectors({ clsChan: { value: new THREE.Vector4(-1, 0, 2, 1) }, segA: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 1, 1)) } });
    u.segA.value[3].w = 0; // slot 3 not drawn
    expect(u.selU.value.map(v => v.toArray())).toEqual([[0, 0, 0, 0], [1, 0, 0, 0], [0, 0, 1, 0], [0, 0, 0, 0]]);
    expect(u.offU.value.toArray()).toEqual([4, 0, 0, 4]); // the shader's VRL_SEG_OFF of a slot not drawn: > any |q - 0.5|
    // read when drawn: a later change of the set's clsChan / segA is followed
    u.clsChan.value.set(3, -1, -1, -1); u.segA.value[1].w = 0;
    expect(u.selU.value[0].toArray()).toEqual([0, 0, 0, 1]);
    expect(u.offU.value.toArray()).toEqual([0, 4, 4, 4]);
    // a copy of the set ({...u}, pairUniforms, partUniforms) reads the set it was made from
    expect({ ...u }.selU).toBe(u.selU);
    // every set the session draws with is made through it (the session's, the page's warm-up, the partner's)
    expect(src.match(/volumeSet\(/g)).toHaveLength(3); // the three calls
    expect(src.match(/volumeUniforms\(/g)).toHaveLength(1); // made only inside volumeSet
    expect(src).toContain('const volumeSet=(vd,full,settings)=>withSlotSelectors(volumeUniforms(vd,full,settings));');
  });
});
