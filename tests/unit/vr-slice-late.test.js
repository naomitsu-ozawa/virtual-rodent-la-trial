import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { shaderTemplate, preprocess } from '../helpers/glsl-preprocess.js';

// in the dedicated-section programs ('combined': VRL_OPAQUE + VRL_NO_GENERAL, with the section events) the march only records where each slice lies and the
// accumulation there; the slices are composited after the march, before the hit it stopped at is shaded (VRL_SLICE_LATE in vr-view.js). On Quest 3 (mouse head with structures,
// one soft-tissue plane) the slice test inside the march cost a frame 31 ms against 9.6 ms after.
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const tpl = shaderTemplate(src);
const program = (extra = [], limit = 2) => preprocess(tpl, new Set(['VRL_CHILDREN', 'VRL_SEGCUT', ...(limit ? ['VRL_SEGCUT_LIMIT ' + limit, 'SECTION_PLANES ' + limit] : []), 'VRL_NOHIDE', ...extra]));
const mainOf = t => t.slice(t.indexOf('void main(){'));
const RECORD = 'if(lateN<SECTION_PLANES){lateT[lateN]=sliceAt;lateAcc[lateN]=acc;lateN++;}';
const IN_LOOP = 'VRL_MP vec4 sc=segSliceColor(sliceAt,o,dir,0.01*step,crossT);';

describe('the slices of the dedicated-section programs are composited after the march', () => {
  it('in a combined program the march only records the slices; no slice test or colour runs before the composite, which comes before the hit is shaded', () => {
    for (const [limit, multi] of [[1], [2], [4], [2, true], [3, true], [4, true]]) for (const part of [false, true]) {
      const m = mainOf(program(['VRL_NO_GENERAL', 'VRL_OPAQUE', ...(multi ? ['VRL_SEGCUT_MULTI'] : []), ...(part ? ['VRL_PART'] : [])], limit));
      const runs = !part && !(multi && limit === 4); // the march by runs (VRL_RUN_MARCH), not with a field per slot (four planes on several presets)
      expect(m.includes('for(int run=0;run<32;run++){')).toBe(runs);
      // the body's programs (VRL_HIT_LATE) only step over the slices (sliceT[0 .. nextSlice)); a detached part's record the accumulation too
      const record = part ? RECORD : runs ? '{float tl=hitIdx>=0||capHit>=0?t+step:1e30;for(int i=0;i<SECTION_PLANES;i++){if(!HAS_SLICE||SLICE_HEAD>tl)break;nextSlice++;}}' : 'while(HAS_SLICE&&SLICE_HEAD<=t+step)nextSlice++;';
      expect(m).toContain(record); if (!part) expect(m).not.toContain(RECORD);
      const comp = m.indexOf('if(lateN>0){'), hit = m.indexOf('int idx=hitIdx;float lo=hitLo;');
      expect(comp).toBeGreaterThan(m.indexOf(record));
      expect(hit).toBeGreaterThan(comp);
      expect(m.slice(0, comp)).not.toMatch(/segSliceColor\(|lateSlice\(|segSliceShown\(/); // no slice test / colour in the march ...
      // ... and the slices past the end of the march are composited as before, after the hit (the true accumulation)
      // (the march by runs steps over every slice of a ray that hits nothing, and what lies behind an opaque hit is not seen: nothing is left)
      expect(m.slice(hit).includes('while(HAS_SLICE&&acc.a<=ACC_STOP){')).toBe(!runs);
    }
  });
  it('VRL_HIT_LATE: the march only finds where the ray ends; the cut face, the depth, the look of the child and the search bracket come after it, the cut face before the slices, the hit after them', () => {
    for (const extra of [[], ['VRL_REGIONS'], ['VRL_CLS4'], ['VRL_SEGCUT_MULTI']]) for (const limit of [1, 2, 4]) {
      const m = mainOf(program(['VRL_NO_GENERAL', 'VRL_OPAQUE', ...extra], limit));
      const start = Math.max(m.indexOf('for(int run=0;run<32;run++){'), 0) || m.indexOf('for(int iter=0;iter<4096;iter++){'), cap = m.indexOf('if(capHit>=0){'), comp = m.indexOf('if(lateN>0){'), bracket = m.indexOf('hitLo=previousT;hitHi=t;'), hit = m.indexOf('int idx=hitIdx;float lo=hitLo;');
      expect(start).toBeGreaterThan(0); expect(cap).toBeGreaterThan(start); expect(comp).toBeGreaterThan(cap); expect(bracket).toBeGreaterThan(comp); expect(hit).toBeGreaterThan(bracket);
      const march = m.slice(start, cap); // both copies of the loop
      expect(march.match(/iter<4096/g)).toHaveLength(2);
      expect(march).not.toMatch(/vrlRealCut\(|vrlShade\(|regionColor\(|childLook\(|depthMark\(|gradientAt\(|\bacc\b|hitLo|hitF1|lastIndex=idx/);
      expect(march.match(/\{hitIdx=idx;break;\}/g)).toHaveLength(2);
      const runs = !(extra[0] === 'VRL_SEGCUT_MULTI' && limit !== 2); // several presets: with two or three planes (one plane has one preset: the host never makes that program)
      expect(march).toContain(runs ? 'if(ci>=0){capHit=ci;capT=capAt;break;}' : 'if(ci>=0){capHit=ci;t=capAt;break;}');
      if (runs) {
        expect(march).toContain('if(capHit>=0)t=capT;');
        // a run ends at the next crossing, and still takes the sample at endT; on the cut side the field is read first, the class sample only where the ray cannot jump
        expect(march).toContain('tE=min(tE,uintBitsToFloat(floatBitsToUint(endT)+1u));');
        const cut = march.slice(march.indexOf('if(cutRun){'), march.indexOf('}else{', march.indexOf('if(cutRun){')));
        expect(cut.indexOf('texture(segCutField,tcS)')).toBeGreaterThan(0); expect(cut.indexOf('vec4 q=texture(clsTex,tcS);')).toBeGreaterThan(cut.indexOf('t=nextJ;continue;'));
        expect(march.match(/if\(t<=faceT\)\{vec4 qf=/g)).toHaveLength(2); // no jump from the entry sample on a box face, on both sides
        expect(march.match(/iters\+\+;vec3 tcS/g)).toHaveLength(2); expect(march.match(/jumpLen\+=nextJ-t;/g)).toHaveLength(4); // the self-check's counts
        const kept = march.slice(march.indexOf('}else{', march.indexOf('if(cutRun){'))); // the small maps are read first, and never from the entry sample on a box face
        expect(cut.indexOf('if(t>faceT){vec4 sf=texture(farCut,tcS);')).toBeGreaterThan(0); expect(cut.indexOf('texture(farCut,tcS)')).toBeLessThan(cut.indexOf('texture(segCutField,tcS)'));
        expect(kept.indexOf('if(t>faceT){float fb=texture(farBody,tcS).r')).toBeGreaterThan(0); expect(kept.indexOf('texture(farBody,tcS)')).toBeLessThan(kept.indexOf('texture(clsTex,tcS)'));
      }
    }
    // a detached part, the shared interval and the programs without the late slices keep the loop as it was
    for (const t of [program(['VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_PART']), program(['VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_SHARED_INTERVAL']), program(['VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_NO_EVENTS']), program(['VRL_OPAQUE'])]) expect(t).not.toContain('capHit');
  });
  it('VRL_PLAIN_MARCH: only a program on a part\'s own box texture (VRL_CLSBOX), without sections, opaque and without the general loop, has the short loop; every other program has none of it', () => {
    const need = ['VRL_CLSBOX', 'VRL_NO_EVENTS', 'VRL_OPAQUE', 'VRL_NO_GENERAL'], hosts = [['VRL_CHILDREN'], ['VRL_REGIONS'], ['VRL_CHILDREN', 'VRL_REGIONS'], ['VRL_CHILDREN', 'VRL_NOHIDE'], ['VRL_CHILDREN', 'VRL_REGIONS', 'VRL_CLS4']];
    const PLAIN = 'vec4 q=texture(clsTex,tmO+tmD*t);float jm=q.a*jA-jB;', prog = d => preprocess(tpl, new Set(d));
    for (const h of hosts) {
      const t = prog([...need, ...h]), m = mainOf(t);
      expect(t).toContain('#define VRL_PLAIN_MARCH'); expect(t).toContain('#define VRL_HIT_LATE');
      expect(m).toContain('vec3 tmO=clsBox(tcO),tmD=tcD*clsBoxScale;'); expect(m.split(PLAIN)).toHaveLength(2);
      expect(m.match(/iter<4096/g)).toHaveLength(1); expect(m).not.toContain('run<32'); // the short loop is the only march
      // the loop only finds where the ray ends: a hidden part is passed over, no colour, no shading in it
      const march = m.slice(m.indexOf('for(int iter=0;iter<4096;iter++){'), m.indexOf('int idx=hitIdx;float lo=hitLo;'));
      expect(march).toContain('{hitIdx=idx;break;}'); expect(march.slice(0, march.indexOf('{hitIdx=idx;break;}'))).not.toMatch(/vrlShade\(|regionColor\(|childLook\(|gradientAt\(/);
      if (!h.includes('VRL_NOHIDE')) { expect(march).toContain('if(prevHid&&!hideFieldOk())jump=false;'); if (h.includes('VRL_CHILDREN')) expect(march).toContain('passH=childHiddenAt(tcS,idx);'); if (h.includes('VRL_REGIONS')) expect(march).toContain('passH=regionHiddenAt(tcS,idx);'); expect(march).toContain('if(!passH)\n{hitIdx=idx;break;}'); }
      // one condition taken away, or a program with sections / of the VRL_PART draw: not one line of it
      for (const d of [...need.map(x => need.filter(y => y !== x)), [...need, 'VRL_SEGCUT'], [...need, 'VRL_SEGCUT', 'VRL_SEGCUT_LIMIT 1', 'SECTION_PLANES 1'], [...need, 'VRL_PART']]) {
        const o = prog([...d, ...h]); expect(o, d.join()).not.toContain('VRL_PLAIN_MARCH'); expect(o, d.join()).not.toMatch(/\btm[OD]\b/);
      }
    }
    // the look made once per ray (VRL_ONE_LOOK) goes with it, and VRL_CLSBOX is given only together with the shader text of the box
    expect(prog([...need, 'VRL_CHILDREN'])).toContain('#define VRL_ONE_LOOK'); expect(prog([...need.slice(1), 'VRL_CHILDREN'])).not.toContain('#define VRL_ONE_LOOK');
    const boxLines = src.split('\n').filter(l => l.includes("VRL_CLSBOX:''")); expect(boxLines).toHaveLength(2); // the page's preparation and the session: always with the text whose reads are the box's
    for (const l of boxLines) expect(l).toMatch(/makeVolumeBase\(.*clsBoxFragment\(\)\)/);
  });
  it('a child segment is opaque in VR: its table row holds opacity 1, not the value of the page slider', () => {
    expect(src).toContain('a[2*R+o+3]=1}'); expect(src).not.toContain('Number.isFinite(en.opacity)');
  });
  it('the one-pass slice (lateSlice) only where its written-out test and tint are those of segSliceShown + sliceColorC (child segments, no VRL_PART / VRL_REGIONS), in both modes', () => {
    const fast = mainOf(program(['VRL_NO_GENERAL', 'VRL_OPAQUE']));
    expect(fast).toContain('for(int i=0;i<lateN;i++){VRL_MP vec4 sc=lateSlice(');
    // no second copy of the composite (segSliceColor) beside it: lateSlice has the segment-only colour of sliceColorC (its test is the shown test above it)
    expect(fast).not.toContain('segSliceColor(lateT[i]');
    const full = program(['VRL_NO_GENERAL', 'VRL_OPAQUE']), late = full.slice(full.indexOf('vec4 lateSlice('), full.indexOf('void main(){', full.indexOf('vec4 lateSlice(')));
    const segOnly = full.slice(full.indexOf('vec4 sliceColorC(')).match(/if\(sliceSegOnly>0\.5\)\{int si=\(ctShade>0\.5\|\|sliceTint>0\.0\)\?childVis\(p,CHILD_REG_VIS\(p,segmentIndexAt\(texCoord\(p\)\)\)\):-1;([^\n]*)\n/)[1];
    expect(late).toContain('if(sliceSegOnly>0.5){int si=(ctShade>0.5||sliceTint>0.0)?childVis(p,ci):-1;' + segOnly.replace('sliceLook(p,sr.rgb,si,rd,ro)', 'sliceLook(p,sr.rgb,si,dir,o)'));
    for (const extra of [['VRL_PART'], ['VRL_REGIONS']]) expect(program(['VRL_NO_GENERAL', 'VRL_OPAQUE', ...extra])).not.toContain('lateSlice(');
    expect(preprocess(tpl, new Set(['VRL_SEGCUT', 'VRL_SEGCUT_LIMIT 1', 'SECTION_PLANES 1', 'VRL_NO_GENERAL', 'VRL_OPAQUE']))).not.toContain('lateSlice('); // no child segments
    // segment-only mode keeps the hit's own look.: one look for the slot in hand (VRL_ONE_LOOK), set again for the hit after the slices, before it is shaded
    const one = mainOf(program(['VRL_NO_GENERAL', 'VRL_OPAQUE']));
    expect(program(['VRL_NO_GENERAL', 'VRL_OPAQUE'])).not.toContain('segAC');
    const set = one.indexOf('childLook(chI,hitIdx);');
    expect(set).toBeGreaterThan(one.indexOf('sc=lateSlice(')); expect(one.indexOf('int idx=hitIdx;float lo=hitLo;')).toBeGreaterThan(set);
    // a detached part keeps the copies of the four slots: segSliceColor's childLook (the slot at the slice) is undone for the hit's slot
    const t = program(['VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_PART']);
    expect(t).toContain('vec4 keepA=vec4(0.0),keepM=vec4(0.0);if(hitIdx>=0){keepA=segAC[hitIdx];keepM=segMC[hitIdx];}');
    expect(t).toContain('if(hitIdx>=0){segAC[hitIdx]=keepA;segMC[hitIdx]=keepM;}');
  });
  it('every other program composites its slices in the march, as before (not opaque, the general loop, no events, the shared interval, no dedicated planes, the general section program)', () => {
    expect(program(['VRL_NO_GENERAL'])).toContain(IN_LOOP); // segments not opaque: the hits in the loop read the accumulation ('later')
    expect(program(['VRL_OPAQUE'])).toContain(IN_LOOP); // the general loop
    for (const t of [program(['VRL_NO_GENERAL']), program(['VRL_OPAQUE']), program(['VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_NO_EVENTS']), program(['VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_SHARED_INTERVAL']),
      preprocess(tpl, new Set(['VRL_CHILDREN', 'VRL_NO_GENERAL', 'VRL_OPAQUE'])),
      program(['VRL_NO_GENERAL', 'VRL_OPAQUE'], 0)]) { // the general section program (10 planes): its ten recorded slices measured 690 ms a frame on Quest 3

      expect(t).not.toContain('lateN');
    }
  });

  // The arithmetic of the composite, on random rays: front to back, a slice takes (1 - alpha so far) * sliceOpacity * its alpha; the march without the slices, scaled after each
  // slice by (1 - sliceOpacity * its alpha), gives the same colour and alpha (the shader's loop below, written in JS)
  it('compositing the slices after the march gives the sums of compositing them in it', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const sliceOpacity = 0.6;
    for (let ray = 0; ray < 500; ray++) {
      const events = [];
      const n = 1 + Math.floor(rnd() * 12);
      for (let i = 0; i < n; i++) events.push(rnd() < 0.3 ? { slice: true, rgb: [rnd(), rnd(), rnd()], a: rnd() < 0.3 ? 0 : rnd() } : { slice: false, rgb: [rnd(), rnd(), rnd()], a: rnd() * 0.5 });
      if (rnd() < 0.5) events.push({ slice: false, rgb: [rnd(), rnd(), rnd()], a: 1 }); // an opaque hit at the end (shaded after the composite, from the true alpha)
      const add = (acc, rgb, c) => [acc[0] + rgb[0] * c, acc[1] + rgb[1] * c, acc[2] + rgb[2] * c, acc[3] + c];
      // in the march (the previous shader)
      let ref = [0, 0, 0, 0];
      for (const e of events) ref = add(ref, e.rgb, (1 - ref[3]) * (e.slice ? sliceOpacity * e.a : e.a));
      // after the march: the volume without the slices, the accumulation recorded at each slice; the opaque hit after the composite
      const hitAtEnd = !events[events.length - 1].slice && events[events.length - 1].a === 1;
      const marched = hitAtEnd ? events.slice(0, -1) : events;
      let acc = [0, 0, 0, 0];
      const lateT = [], lateAcc = [];
      for (const e of marched) { if (e.slice) { lateT.push(e); lateAcc.push(acc.slice()); } else acc = add(acc, e.rgb, (1 - acc[3]) * e.a); }
      if (lateT.length) {
        let r = lateAcc[0].slice(), from = lateAcc[0].slice(), through = 1;
        for (let i = 0; i < lateT.length; i++) {
          const sc = lateT[i];
          if (!(sc.a > 0)) continue; // the one-pass path skips a slice that adds nothing (the general path adds 0)
          r = r.map((v, k) => v + through * (lateAcc[i][k] - from[k])); from = lateAcc[i];
          const sk = sliceOpacity * sc.a;
          r = add(r, sc.rgb, (1 - r[3]) * sk); through *= 1 - sk;
        }
        acc = r.map((v, k) => v + through * (acc[k] - from[k]));
      }
      if (hitAtEnd) { const h = events[events.length - 1]; acc = add(acc, h.rgb, (1 - acc[3]) * h.a); }
      for (let k = 0; k < 4; k++) expect(acc[k]).toBeCloseTo(ref[k], 9);
    }
  });
});
