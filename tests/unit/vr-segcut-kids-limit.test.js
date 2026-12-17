import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { shaderTemplate, preprocess } from '../helpers/glsl-preprocess.js';

// Dedicated sections on data with child segments use the fixed-count programs (VRL_SEGCUT_LIMIT) like data without them.
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const tpl = shaderTemplate(src);
const base = ['VRL_CHILDREN', 'VRL_SEGCUT', 'VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_CLS4', 'VRL_NOHIDE'];
const text = (limit, extra = []) => preprocess(tpl, new Set([...base, 'VRL_SEGCUT_LIMIT ' + limit, 'SECTION_PLANES ' + limit, ...extra]));

describe('fixed-count section programs with child segments', () => {
  it('the host no longer keeps a set with child segments on the general program, and never shares the interval or splits the field with children', () => {
    const line = src.split('\n').find(l => l.includes('segCut.limit=slot>=0&&count<=4'));
    expect(line).toBeTruthy();
    expect(line).not.toContain("includes('C')");
    expect(src).toContain("segCut.shared=segCut.limit>1&&!setKey.includes('C')&&sharedSectionInterval(");
    expect(src).toContain('const fields=segCut.limit>1&&!segCut.shared&&!kids?');
  });
  it('the page warms the plain 1..4-plane programs for child sets too, without the shared-interval or per-slot field programs', () => {
    expect(src).toContain("for(const limit of [0,1,2,3,4])for(const [shared,multi] of limit>1&&!own.includes('C')?");
    expect(src).not.toContain("own.includes('C')?[0]:");
  });
  it('while a fixed-count program links, a child set asks for the general program in parallel', () => {
    expect(src).toContain("const general=scEnsure(vk,setKey.includes('C'));");
  });
  it('every limit 1..4 compiles the child handling of the general program (segCutAt reads childHideIdAt), and never the per-slot field channels', () => {
    for (const n of [1, 2, 3, 4]) {
      const t = text(n);
      expect(t).toContain('int j=childHideIdAt(tc);');
      expect(t).toContain('bool segKidCut(int c,vec3 pos)');
      expect(t).toContain('const int planeCount=SECTION_PLANES;');
      expect(text(n, ['VRL_SEGCUT_MULTI'])).not.toContain('uniform vec4 segCutHas;');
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
  it('with child segments the limit N text equals the general text except the two plane-count lines (2..4 planes: the ray end past every cut slot, which a slot with children never takes)', () => {
    const gen = extra => preprocess(tpl, new Set(['VRL_CHILDREN', 'VRL_SEGCUT', ...extra]));
    const lim = (n, extra) => preprocess(tpl, new Set(['VRL_CHILDREN', 'VRL_SEGCUT', 'VRL_SEGCUT_LIMIT ' + n, 'SECTION_PLANES ' + n, ...extra]));
    const strip = t => t.split('\n').filter(l => !/^#define SECTION_PLANES (\d+|VRL_SEGCUT_LIMIT)$/.test(l) && l !== 'const int planeCount=SECTION_PLANES;' && l !== 'uniform int planeCount;');
    const endBlock = l => {
      const i = l.findIndex(x => x.includes('{float te=-1e30;bool allCut=true;'));
      if (i < 0) return { l, found: false };
      const block = l.slice(i, i + 3);
      expect(block[1]).toContain('((segCutKids>>s)&1)==1)allCut=false');
      return { l: [...l.slice(0, i), ...l.slice(i + 3)], found: true };
    };
    let checked = 0;
    for (const regions of [false, true]) for (const hide of [false, true]) for (const cls4 of [false, true]) for (const opaque of [false, true]) for (const events of [false, true]) for (const part of [false, true]) {
      const extra = ['VRL_NO_GENERAL', ...(regions ? ['VRL_REGIONS'] : []), ...(hide ? ['VRL_NOHIDE'] : []), ...(cls4 ? ['VRL_CLS4'] : []), ...(opaque ? ['VRL_OPAQUE'] : []), ...(events ? [] : ['VRL_NO_EVENTS']), ...(part ? ['VRL_PART'] : [])];
      const g = strip(gen(extra));
      expect(endBlock(g).found).toBe(false);
      for (const n of [1, 2, 3, 4]) {
        const { l, found } = endBlock(strip(lim(n, extra)));
        expect(found).toBe(n > 1);
        expect(l).toEqual(g);
        checked++;
      }
    }
    expect(checked).toBe(64 * 4);
  });
});
