import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { shaderTemplate, preprocess } from '../helpers/glsl-preprocess.js';

// Dedicated sections on data with child segments use the fixed-count programs (VRL_SEGCUT_LIMIT) like data without them.
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const tpl = shaderTemplate(src);
const base = ['VRL_CHILDREN', 'VRL_SEGCUT', 'VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_CLS4', 'VRL_NOHIDE'];
const text = (limit, extra = []) => preprocess(tpl, new Set([...base, 'VRL_SEGCUT_LIMIT ' + limit, 'SECTION_PLANES ' + limit, ...extra]));

describe('fixed-count section programs with child segments', () => {
  it('the host no longer keeps a set with child segments on the general program, and never shares the interval with children', () => {
    const line = src.split('\n').find(l => l.includes('segCut.limit=slot>=0&&count<=4'));
    expect(line).toBeTruthy();
    expect(line).not.toContain("includes('C')");
    expect(src).toContain("segCut.shared=segCut.limit>1&&!setKey.includes('C')&&sharedSectionInterval(");
  });
  it('every limit 1..4 compiles the child handling of the general program (segCutAt reads childHideIdAt)', () => {
    for (const n of [1, 2, 3, 4]) {
      const t = text(n);
      expect(t).toContain('int j=childHideIdAt(tc);');
      expect(t).toContain('bool segKidCut(int c,vec3 pos)');
      expect(t).toContain("const int planeCount=SECTION_PLANES;");
    }
  });
  it('the terminal-CT pair is only the program that asks for it (VRL_CN2): the plain two-plane program keeps the ordinary march', () => {
    expect(text(2)).not.toContain('No CT sampling or colour state');
    expect(text(2, ['VRL_CN2'])).toContain('hitIdx=ci;hitLo=capT;hitNb=-1;break;');
    expect(text(3, ['VRL_CN2'])).not.toContain('hitIdx=ci;hitLo=capT;hitNb=-1;break;');
  });
  it('a slice that is not shown computes no colour; in segment-only mode only the childLook effect stays', () => {
    const t = text(2);
    expect(t).toContain('if(showSlice)return sliceColor(o+dir*ts,dir,o);');
    expect(t).toContain('if(si>=0)childLook(childLookIdAt(texCoord(p),si),si);');
    expect(t).not.toContain('return showSlice?color:vec4(0.0);');
  });
});
