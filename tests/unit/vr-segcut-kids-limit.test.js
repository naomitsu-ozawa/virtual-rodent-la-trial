import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { shaderTemplate, preprocess } from '../helpers/glsl-preprocess.js';

// Dedicated sections on data with child segments use the fixed-count programs (VRL_SEGCUT_LIMIT) like data without them.
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const tpl = shaderTemplate(src);
const base = ['VRL_CHILDREN', 'VRL_SEGCUT', 'VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_CLS4', 'VRL_NOHIDE'];
const text = (limit, extra = []) => preprocess(tpl, new Set([...base, 'VRL_SEGCUT_LIMIT ' + limit, 'SECTION_PLANES ' + limit, ...extra]));

describe('fixed-count section programs with child segments', () => {
  it('the host keeps every set on the fixed-count programs (any target kind), never uses the shared interval, and splits the field per slot with children too', () => {
    const line = src.split('\n').find(l => l.includes('segCut.limit=count<=4&&ded.length>0?count:0;')); // an ordinary section among the entries too
    expect(line).toBeTruthy();
    expect(line).not.toContain("includes('C')"); expect(line).not.toContain("'preset'");
    expect(src).toContain('segCut.shared=false; // '); expect(src).not.toContain('sharedSectionInterval(');
    expect(src).toContain('if(segCut.limit>1&&!segCut.shared&&multiFit){for(let k=0;k<fieldSlots.length&&k<4;k++)fields.push(fieldSlots[k])}else if(slot>=0)fields.push(slot);');
    expect(src).not.toContain('&&!kids?fieldSlots');
  });
  it('the page warms the plain 1..4-plane programs and the per-slot field programs for every set, without the shared-interval ones', () => {
    expect(src).toContain("for(const limit of hides?[0,1,2]:[0,1,2,3,4])for(const [shared,multi,map] of [[false,false],...(limit>1?[[false,true]]:[]),...(nh&&!hides&&limit?[[false,false,true],...(limit>1?[[false,true,true]]:[])]:[])])"); // and the copies that read the pictures of the CT image
    expect(src).not.toContain("own.includes('C')?[0]:");
  });
  it('while a fixed-count program links, a child set asks for the general program in parallel', () => {
    expect(src).toContain("const general=scEnsure(vk,setKey.includes('C'));");
  });
  it('every limit 1..4 compiles the child handling of the general program (segCutAt reads childHideIdAt); the per-slot field channels and the creep skip with child segments too', () => {
    for (const n of [1, 2, 3, 4]) {
      const t = text(n);
      expect(t).toContain('int j=childHideIdAt(tc);');
      expect(t).toContain('bool segKidCut(int c,vec3 pos)');
      expect(t).toContain('const int planeCount=SECTION_PLANES;');
      expect(text(n, ['VRL_SEGCUT_MULTI'])).toContain('uniform vec4 segCutHas;'); // VRL_FIELD_SLOTS without a shared interval, children or not (the host makes it for limit > 1 only)
      expect(t).toContain('uniform highp usampler3D segCutSkipTex;');       // the creep skip is read by the earlier march only (four planes on several presets, a detached part, not opaque), not by the march by runs
      const skip = 'if(cutSkip)skBits|=texelFetch(segCutSkipTex,sb,0).rg;', multi = text(n, ['VRL_SEGCUT_MULTI']);
      expect(t.includes(skip)).toBe(!t.includes('for(int run=0;run<32;run++){')); expect(multi.includes(skip)).toBe(!multi.includes('for(int run=0;run<32;run++){'));
      if (n === 4) expect(multi).toContain(skip); expect(text(n, ['VRL_PART'])).toContain(skip);
    }
  });
  it('a slice that is not shown computes no colour; in segment-only mode only the childLook effect stays', () => {
    for (const part of [false, true]) {
      const t = text(2, part ? ['VRL_PART'] : []);
      expect(t).toContain('if(showSlice)return sliceColor(o+dir*ts,dir,o);');
      expect(t).toContain('if(si>=0)childLook(childLookIdAt(texCoord(p),si),si);');
      expect(t).not.toContain('return showSlice?color:vec4(0.0);');
      expect(t.includes('childVis(p,partCapVis(p,CHILD_REG_VIS(')).toBe(part);
    }
  });
  it('with child segments the limit N text equals the general text except the two plane-count lines (2..4 planes: the ray end past every cut slot, which a slot with children never takes) and the cap pre-test', () => {
    const gen = extra => preprocess(tpl, new Set(['VRL_CHILDREN', 'VRL_SEGCUT', ...extra]));
    // the fixed-count programs composite their slices after the march (VRL_SLICE_LATE, tests/unit/vr-slice-late.test.js); the rest of their text is compared here
    const lim = (n, extra) => preprocess(tpl, new Set(['VRL_CHILDREN', 'VRL_SEGCUT', 'VRL_SEGCUT_LIMIT ' + n, 'SECTION_PLANES ' + n, 'VRL_NO_SLICE_LATE', ...extra]));
    const strip = t => t.split('\n').filter(l => !/^#define SECTION_PLANES (\d+|VRL_SEGCUT_LIMIT)$/.test(l) && l !== 'const int planeCount=SECTION_PLANES;' && l !== 'uniform int planeCount;');
    const endBlock = l => {
      const i = l.findIndex(x => x.includes('{float te=-1e30;bool allCut=true;'));
      if (i < 0) return { l, found: false };
      const block = l.slice(i, i + 4);
      expect(block[1]).toBe('for(int i=0;i<SECTION_PLANES;i++)if(segPlane[i]==0)allCut=false;'); // not with an ordinary plane in the program
      expect(block[2]).toContain('((segCutKids>>s)&1)==1)allCut=false');
      return { l: [...l.slice(0, i), ...l.slice(i + 4)], found: true };
    };
    // the cap pre-test (not with VRL_PART): the tissue at a cap crossing is looked up only where the main slot's interval is cut before and kept after; only while every dedicated plane cuts the main slot (sgM == segCutMask)
    // and none cuts a child (!sgK). The general text's check below it (segCutAt before / after) rejects every crossing the pre-test rejects, children included (a kept child is kept on both sides): the same ci.
    const capBlock = l => {
      const i = l.indexOf('bool canDrawCap=true;'), j = l.indexOf('if(canDrawCap)ci=segmentIndexAt(texCoord(cp));');
      if (i < 0) { expect(j).toBe(-1); return { l, found: false }; }
      expect(l.slice(i, j + 1)).toEqual(['bool canDrawCap=true;', 'if(segPlane[capPlane]!=0&&segCutMask!=0&&sgM==segCutMask&&!sgK)', '{', 'float dl=0.01*step;', 'bool cutBefore=capAt-dl<cutS||capAt-dl>cutE;', 'bool cutAfter=capAt+dl<cutS||capAt+dl>cutE;', 'canDrawCap=cutBefore&&!cutAfter;', '}', 'int ci=-1;', 'if(canDrawCap)ci=segmentIndexAt(texCoord(cp));']);
      return { l: [...l.slice(0, i), 'int ci=segmentIndexAt(texCoord(cp));', ...l.slice(j + 1)], found: true };
    };
    let checked = 0;
    for (const regions of [false, true]) for (const hide of [false, true]) for (const cls4 of [false, true]) for (const opaque of [false, true]) for (const events of [false, true]) for (const part of [false, true]) {
      const extra = ['VRL_NO_GENERAL', ...(regions ? ['VRL_REGIONS'] : []), ...(hide ? ['VRL_NOHIDE'] : []), ...(cls4 ? ['VRL_CLS4'] : []), ...(opaque ? ['VRL_OPAQUE'] : []), ...(events ? [] : ['VRL_NO_EVENTS']), ...(part ? ['VRL_PART'] : [])];
      const g = strip(gen(extra));
      expect(endBlock(g).found).toBe(false);
      for (const n of [1, 2, 3, 4]) {
        const c = capBlock(strip(lim(n, extra)));
        expect(c.found).toBe(events && !part); // the cap block (with events: the section code), not in the VRL_PART programs
        const { l, found } = endBlock(c.l);
        expect(found).toBe(n > 1);
        expect(l).toEqual(g);
        checked++;
      }
    }
    expect(checked).toBe(64 * 4);
  });
});
