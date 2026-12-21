
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const target = process.env.VRL_EXIT_TAIL_VIEW || new URL('../../docs/vr-view-compare-exit-tail-1.js', import.meta.url);
const file = readFileSync(target, 'utf8');
const symbol = 'float shownExitEnd(float fullEnd){';
const start = file.indexOf(symbol);
const end = file.indexOf('\n#endif', start);
const glsl = file.slice(start, end);
const helper = glsl
  .replace(symbol, 'function shownExitEnd(fullEnd){')
  .replace('float lastExit=-1e30;bool anyShown=false;', 'let lastExit=-1e30,anyShown=false;')
  .replace('for(int s=', 'for(let s=')
  .replaceAll('max(', 'Math.max(').replaceAll('min(', 'Math.min(')
  .replaceAll('segShownW(s)', 'shown[s]');
const gateBlocks = [...file.matchAll(/^\s*if\((diag==0&&planeCount==2&&planeCut==0&&segEntering==0&&!sgK&&[\s\S]{1,160}?nSlice<=1\)|nextSlice==1&&nSlice==2&&sliceOpacity>0\.75&&diag==0&&planeCount==2&&planeCut==0&&[\s\S]{1,160}?sgNT<0\.0)\)\s*endT=shownExitEnd\(endT\);/gm)];
const vars = ['endT','shown','sgM','sgE','diag','planeCount','planeCut','segEntering','sgK','segCutKids','capT','sgNT','sliceOpacity','nSlice','nextSlice'];
function at(stage, patch={}) {
  const state = {endT:50, shown:[1,1,0,0], sgM:3, sgE:[8,15,1e30,1e30], diag:0,
    planeCount:2, planeCut:0, segEntering:0, sgK:false, segCutKids:0, capT:-1, sgNT:-1,
    sliceOpacity:1, nSlice:2, nextSlice:0, ...patch};
  const [,branch]=gateBlocks[stage];
  return Function(...vars, helper+'\nreturn ('+branch+') ? shownExitEnd(endT) : endT;')(...vars.map(key=>state[key]));
}
describe('two dedicated EXITs, strict empty suffix', () => {
  it('shortens only after keeping the original two-event batch, or immediately for at most one queued event', () => {
    expect(gateBlocks).toHaveLength(2);
    expect(at(0)).toBe(50);
    expect(at(1)).toBe(50);
    expect(at(1,{nextSlice:1})).toBe(15);
    expect(at(0,{nSlice:1})).toBe(15);
    expect(at(0,{nSlice:0})).toBe(15);
    expect(at(0,{sliceOpacity:.75})).toBe(15); // preexisting opacity gate
    expect(at(0,{nSlice:1,endT:9})).toBe(9);
    const phaseWithTwoDue = file.indexOf('while(HAS_SLICE&&SLICE_HEAD<=horizon)');
    expect(phaseWithTwoDue).toBeGreaterThan(0);
    expect(gateBlocks[1].index).toBeGreaterThan(phaseWithTwoDue);
    expect(gateBlocks[1][0]).not.toMatch(/\bbreak\b|\bcontinue\b/);
    // On mediump implementations, the 0.95 fill can round up above ACC_STOP.
    // The old scheduled batch still composites the rear slice; final drain wouldn't.
    const a = 0.9501953125, rear = (1-a) * a;
    expect(a).toBeGreaterThan(.95);
    expect(rear).toBeGreaterThan(0);
    expect(at(0,{nSlice:2})).toBe(50);
  });
  it('leaves pending caps, ordinary/mixed/one, regions kept by a child and diagnostics alone', () => {
    const blocked = [{shown:[1,1,1,0]}, {shown:[0,0,0,0]}, {sgM:1}, {sgK:true},
      {segCutKids:2}, {planeCut:1}, {planeCount:1}, {segEntering:1}, {capT:0}, {sgNT:18}, {diag:5}];
    for (const patch of blocked) {
      expect(at(0,{nSlice:1,...patch})).toBe(50);
      expect(at(1,{nextSlice:1,...patch})).toBe(50);
    }
  });
});
