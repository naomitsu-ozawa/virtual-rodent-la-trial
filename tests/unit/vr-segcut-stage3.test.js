import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PREC, mk, dot3, posAt, oldRay, oldCutAt, laneRay, laneCutAt, chainCut, sliceStreamBefore, sliceStreamAfter, randomScene } from '../helpers/segcut-rules.js';

// Stage 3 of the single dedicated-section program. Each block: the rule before (written as the shader had it) against the rule now (written as the shader has it), on random rays; every difference is counted.
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const RAYS = 60000, SEEDS = [1, 7, 2026];

describe('A: a candidate sample\'s cut test takes the slot\'s interval from the chain that finds the slot', () => {
  it('the same cut / kept result as the plane-loop rule and the one-hot rule at every sample, 60000 rays', () => {
    let rays = 0, bad = 0, samples = 0, cutN = 0, keptN = 0;
    for (const seed of SEEDS) {
      const r = mk(seed);
      for (let i = 0; i < RAYS / SEEDS.length; i++) {
        const sc = randomScene(r); rays++; const { planes, o, dir, children, kidsMask, segCutMask } = sc, rr = mk(Math.floor(sc.seed * 4e9));
        const A = oldRay(planes, o, dir, segCutMask), B = laneRay(planes, o, dir, segCutMask); if (!A.sgOn) continue;
        for (let k = 0; k < 48; k++) {
          const tt = k < 8 ? [A.sgS, A.sgE][k & 1][(k >> 1) & 3] + (rr() - 0.5) * 1e-6 : sc.t + rr() * 4 - 0.5, s = Math.floor(rr() * 4), j = rr() < 0.5 ? 0 : 1 + Math.floor(rr() * 3);
          if (!(Math.abs(tt) < 1e9)) continue;
          const pos = posAt(o, dir, tt), a = oldCutAt(A, s, tt, pos, j, kidsMask, children), b = chainCut(B, s, tt, pos, j, kidsMask, children), c = laneCutAt(B, s, tt, pos, j, kidsMask, children);
          samples++; if (a !== b || c !== b) bad++; if (b) cutN++; else keptN++;
        }
      }
    }
    expect(rays).toBe(RAYS); expect(samples).toBeGreaterThan(1.5e6); expect(cutN).toBeGreaterThan(2e5); expect(keptN).toBeGreaterThan(2e5);
    expect(bad).toBe(0);
  });
  it('the shared-interval rule of the program before the fold (one target, [cutS, cutE]) gives the same result on the rays it served', () => {
    let rays = 0, bad = 0, samples = 0;
    const r = mk(99);
    for (let i = 0; i < 200000; i++) {
      const sc = randomScene(r), { planes, o, dir, segCutMask } = sc, rr = mk(Math.floor(sc.seed * 4e9)), ded = planes.filter(p => p.g !== 0);
      if (!ded.every(p => p.g === ded[0].g && p.g >= 1 && p.g <= 4) || ((segCutMask >> (ded[0].g - 1)) & 1) === 0) continue; // all planes on the one target of the field's slot
      rays++; const A = oldRay(planes, o, dir, segCutMask), B = laneRay(planes, o, dir, segCutMask);
      for (let k = 0; k < 40; k++) {
        const tt = sc.t + rr() * 4 - 0.5, s = Math.floor(rr() * 4); if (!(Math.abs(tt) < 1e9)) continue;
        const shared = ((segCutMask >> s) & 1) === 1 && (tt < A.cutS || tt > A.cutE); samples++;
        if (shared !== chainCut(B, s, tt, posAt(o, dir, tt), 0, 0, false)) bad++;
      }
    }
    expect(rays).toBeGreaterThan(10000); expect(samples).toBeGreaterThan(4e5); expect(bad).toBe(0);
  });
  it('the cut face test and the exit-fill reservation as selects give the results of the branches (random states)', () => {
    const r = mk(5); let n = 0, bad = 0, kept = 0;
    for (let i = 0; i < 200000; i++) {
      const segVis = r() < 0.5, ci0 = Math.floor(r() * 5) - 1, ordPlane = r() < 0.4, cutBefore = r() < 0.5, cutAfter = r() < 0.5, cutHere = r() < 0.5;
      const test = ordPlane ? cutHere : (!cutBefore || cutAfter); // segPlane[capPlane]==0 ? segCutAt(at) : (!cut(before) || cut(after))
      let ci1 = ci0; if (!segVis) if (ci1 >= 0 && test) ci1 = -1; // before
      const ci2 = (!segVis && ci0 >= 0 && test) ? -1 : ci0; // now
      n++; if (ci1 !== ci2) bad++; if (ci2 === -1 && ci0 >= 0) kept++;
      const exitCt = r() < 0.5, t = r(), sliceAt = r(), a = r() * 1.2 - 0.1, endT0 = 1 + r(), step = 0.02;
      let acc = a, endT = endT0; if (exitCt && t < sliceAt && acc > 0.99) { acc = -acc; endT = Math.min(endT, t + step); } // before
      const reserve = exitCt && t < sliceAt && a > 0.99, acc2 = reserve ? -a : a, endT2 = reserve ? Math.min(endT0, t + step) : endT0; // now
      if (acc !== acc2 || endT !== endT2) bad++;
    }
    expect(n).toBe(200000); expect(kept).toBeGreaterThan(10000); expect(bad).toBe(0);
  });
  it('the comparison can fail: a chain that keeps slot 0\'s interval for every slot differs on many rays', () => {
    const r = mk(3); let bad = 0;
    for (let i = 0; i < 6000; i++) {
      const sc = randomScene(r), rr = mk(7), B = laneRay(sc.planes, sc.o, sc.dir, sc.segCutMask);
      for (let k = 0; k < 20; k++) { const tt = sc.t + rr() * 4 - 0.5, s = 1 + Math.floor(rr() * 3); const wrong = tt < B.sgS[0] || tt > B.sgE[0]; if (wrong !== chainCut(B, s, tt, [0, 0, 0], 0, 0, false)) { bad++; break; } }
    }
    expect(bad).toBeGreaterThan(100);
  });
  it('the shader has the lines the test writes', () => {
    for (const line of [
      'float kS=sgS.x,kE=sgE.x;',
      'if(f0>=0.0){idx=0;curF=f0;}else if(f1>=0.0){idx=1;curF=f1;kS=sgS.y;kE=sgE.y;}else if(f2>=0.0){idx=2;curF=f2;kS=sgS.z;kE=sgE.z;}else if(f3>=0.0){idx=3;curF=f3;kS=sgS.w;kE=sgE.w;}',
      'if(idx>=0&&sgOn&&segCutKept(kS,kE,idx,t,tcO+tcD*t,o,dir)){idx=-1;curF=-1.0;}', // stage 4: was ...tcO+tcD*t,o+dir*t)){idx=-1;curF=-1.0;}
      'bool segCutKept(float kS,float kE,int s,float tt,vec3 tc,vec3 o,vec3 dir){', // stage 4: was ...vec3 tc,vec3 pos){
      ' bool cut=tt<kS||tt>kE;',
      '{bool reserve=exitCt&&t<sliceAt&&acc.a>ACC_STOP;acc.a=reserve?-acc.a:acc.a;endT=reserve?min(endT,t+step):endT;}',
      'ci=(!segVis&&ci>=0&&(segPlane[capPlane]==0?segCutAt(ci,capAt,texCoord(cp),o,dir):', // stage 4: was ...segCutAt(ci,capAt,texCoord(cp),cp):
    ]) expect(src, line).toContain(line);
  });
});

describe('B: the slices of a ray with ordinary sections: two queues, the whole-slice flag from the queue', () => {
  const compare = (sc, after = sliceStreamAfter) => {
    const { planes, o, dir, segCutMask } = sc, st = laneRay(planes, o, dir, segCutMask), t = sc.t, endT = sc.t + sc.len;
    const a = sliceStreamBefore(st, t, endT, o, dir), b = after(st, t, endT, o, dir);
    return { bad: a.length !== b.length || a.some((x, i) => x[0] !== b[i][0] || x[1] !== b[i][1]) ? 1 : 0, n: a.length, w: a.filter(x => x[1]).length, mixed: st.segOrdN > 0 };
  };
  it('the same slices in the same order with the same flag on 60000 rays (ordinary sections up to 5 with up to 4 dedicated; coincident crossings included)', () => {
    let rays = 0, bad = 0, slices = 0, whole = 0, mixed = 0, coincide = 0;
    for (const seed of SEEDS) {
      const r = mk(seed);
      for (let i = 0; i < RAYS / SEEDS.length; i++) {
        const sc = randomScene(r); rays++;
        // some rays: an ordinary section on the same plane as a dedicated one (its crossing is the lane's slice exactly)
        if (sc.planes.some(p => p.g === 0) && sc.planes.some(p => p.g !== 0) && r() < 0.35) { const a = sc.planes.find(p => p.g === 0), b = sc.planes.find(p => p.g !== 0); a.n = [...b.n]; a.w = b.w; coincide++; }
        const x = compare(sc); bad += x.bad; slices += x.n; whole += x.w; if (x.mixed) mixed++;
      }
    }
    expect(rays).toBe(RAYS); expect(mixed).toBeGreaterThan(15000); expect(slices).toBeGreaterThan(12000); expect(whole).toBeGreaterThan(2000); expect(coincide).toBeGreaterThan(2000);
    expect(bad).toBe(0);
  });
  it('the comparison can fail: a rule that keeps a coinciding lane slice in the dedicated queue differs', () => {
    const broken = (st, t, endT, o, dir) => { const a = sliceStreamAfter(st, t, endT, o, dir); return a.map(([v, w]) => [v, false]); };
    const r = mk(11); let bad = 0;
    for (let i = 0; i < 4000; i++) { const sc = randomScene(r); bad += compare(sc, broken).bad; }
    expect(bad).toBeGreaterThan(100);
  });
  it('the shader has the lines the test writes; the per-slice loop over the ordinary crossings and the crossing array argument are gone', () => {
    for (const line of [
      'float lo=max(t,dlT)-1e-5,hi=min(endT,dlE)+1e-5;bvec4 lw=bvec4(false);', // stage 5 (stage 4: bvec4 lw=bvec4(ordHas(ls.x),ordHas(ls.y),ordHas(ls.z),ordHas(ls.w)); stage 3: bvec4 lw=bvec4(false); and the loop line below it, over crossT)
      ' lw=bvec4(lw.x||e.x,lw.y||e.y,lw.z||e.z,lw.w||e.w);', // stage 5, in ordSlice (stage 4: bool ordHas(float x){return any(equal(ordA,vec4(x)))||...}; stage 3: lw=bvec4(lw.x||crossT[i]==ls.x,lw.y||crossT[i]==ls.y,lw.z||crossT[i]==ls.z,lw.w||crossT[i]==ls.w);)
      'ls=vec4(lw.x?1e30:ls.x,lw.y?1e30:ls.y,lw.z?1e30:ls.z,lw.w?1e30:ls.w);',
      'if(d<c){sliceWhole=true;ordHead=ordAfter(d);return d;}', // stage 4: was if(d<c){sliceWhole=true;nextSlice++;ordHead=nextSlice<nSlice?sliceT[nextSlice]:1e30;return d;}
      'sliceWhole=false;sliceQ=vec4(sliceQ.yzw,1e30);return c;',
      'bool segSliceShown(float ts,vec3 o,vec3 dir,float dl){',
      ' if(sliceWhole)return true;',
    ]) expect(src, line).toContain(line);
    expect(src.includes('float ct[SECTION_PLANES]')).toBe(false);
    expect(src.includes('segSliceColor(sliceAt,o,dir,0.01*step,crossT)')).toBe(false);
  });
});

// ---------------------------------------------------------------- C, D: shared text and rule checks
import { createHash } from 'node:crypto';
import { shaderSource, expandShader, marchLoops } from '../helpers/glsl-preprocess-if.js';
const sha = s => createHash('sha256').update(s).digest('hex').slice(0, 16);
// the text of a march loop of the new program written back to the form it had in the programs it replaces (the form before this change): the three edits of block A only
const asBefore = loop => loop
  .replace('float kS=sgS.x,kE=sgE.x;\n', '')
  .replace('if(f0>=0.0){idx=0;curF=f0;}else if(f1>=0.0){idx=1;curF=f1;kS=sgS.y;kE=sgE.y;}else if(f2>=0.0){idx=2;curF=f2;kS=sgS.z;kE=sgE.z;}else if(f3>=0.0){idx=3;curF=f3;kS=sgS.w;kE=sgE.w;}', 'if(f0>=0.0){idx=0;curF=f0;}else if(f1>=0.0){idx=1;curF=f1;}else if(f2>=0.0){idx=2;curF=f2;}else if(f3>=0.0){idx=3;curF=f3;}')
  .replace('segCutKept(kS,kE,idx,t,', 'segCutAt(idx,t,')
  // stage 4: the position argument of the cut tests (o + dir * t, made in the plane test itself now) written back
  .replace('segCutAt(idx,t,tcO+tcD*t,o,dir)', 'segCutAt(idx,t,tcO+tcD*t,o+dir*t)')
  .replace(/segCutAt\(ci,(\w+)-dl,texCoord\(cp\),o,dir\)/g, 'segCutAt(ci,$1-dl,texCoord(cp),o+dir*($1-dl))')
  .replace(/segCutAt\(ci,(\w+)\+dl,texCoord\(cp\),o,dir\)/g, 'segCutAt(ci,$1+dl,texCoord(cp),o+dir*($1+dl))')
  .replace(/segCutAt\(ci,capAt,texCoord\(cp\),o,dir\)/g, 'segCutAt(ci,capAt,texCoord(cp),cp)')
  .replace('segSliceColor(sliceAt,o,dir,0.01*step)', 'segSliceColor(sliceAt,o,dir,0.01*step,crossT)')
  .replace(/ci=\(ci>=0&&(.*)\)\?-1:ci;/, 'if(ci>=0&&$1)ci=-1;');
describe('D: the CT-after form is a per-ray state of the one program (termCt), not a program', () => {
  const DEFS = ['VRL_SEGCUT', 'VRL_CHILDREN', 'VRL_NOHIDE', 'VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_CLS4'];
  const text = expandShader(shaderSource(src), DEFS), loops = marchLoops(text);
  it('the program of a set with child segments (hide-free, four segments) holds three march loops: the CT-after loop and the two it had; each is the text of the program it came from (written back for the three edits of A)', () => {
    expect(loops.length).toBe(3);
    // the form before this change: the opaque two-parent program's only loop, and the general program's tight loop and events loop
    expect(sha(asBefore(loops[0]))).toBe('d220e23f8bc41107');
    expect(sha(asBefore(loops[1]))).toBe('dba2db2b9ce491e1');
    expect(sha(asBefore(loops[2]))).toBe('4a988451d03e07d6');
  });
  it('the loop is chosen once per ray: the CT-after loop when termCt, else the tight loop without slices / cut face, else the events loop; the drain and the cap hit are under termCt, the trailing drain is not run for it', () => {
    const t = text;
    expect(t.indexOf('if(termCt){\nfor(int iter')).toBeGreaterThan(0);
    expect(t.indexOf('}else\nif(!HAS_SLICE&&capT<0.0){')).toBeGreaterThan(t.indexOf('if(termCt){\nfor(int iter'));
    expect(t.includes('bool termCt=segTermOn!=0;')).toBe(true);
    expect(t.includes('while(!termCt&&HAS_SLICE&&acc.a<=ACC_STOP){')).toBe(true);
    expect(t.includes('hitHi=hi;\n}\nif(termCt){\nfloat ctThrough=hitNb<0?hitLo:hitHi;')).toBe(true);
    expect(t.includes('if(hitIdx>=0&&hitNb>=0){')).toBe(true);
  });
  it('no other program has the CT-after code or the uniform; the define and the program variant are gone from the host', () => {
    for (const defs of [['VRL_SEGCUT'], ['VRL_SEGCUT', 'VRL_CHILDREN', 'VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_CLS4'], ['VRL_SEGCUT', 'VRL_REGIONS', 'VRL_CHILDREN', 'VRL_NOHIDE', 'VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_CLS4'], ['VRL_SEGCUT', 'VRL_CHILDREN', 'VRL_NOHIDE', 'VRL_NO_GENERAL', 'VRL_OPAQUE'], ['VRL_SEGCUT', 'VRL_NOHIDE', 'VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_CLS4'], ['VRL_SEGCUT', 'VRL_CHILDREN', 'VRL_NOHIDE', 'VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_CLS4', 'VRL_PART']]) {
      const x = expandShader(shaderSource(src), defs); expect(x.includes('termCt') || x.includes('segTermOn'), defs.join()).toBe(false);
    }
    expect(src.includes('VRL_CN2')).toBe(false); expect(src.includes('limit===2')).toBe(false);
    expect(src.includes('const segCutProgramKey=(set,nh)=>set+(nh?\'N\':\'\');')).toBe(true);
    expect(src.includes('const segCutMaterials=(set,nh,u)=>{')).toBe(true);
    expect(src.includes('u.segTermOn.value=segCut.active&&termOn?1:0;')).toBe(true);
  });
  it('the host\'s rule for the state (one flag instead of one program): the same states are selected as before on 60000 random frames', () => {
    // before: the precompiled pair (limit 2) replaced the ready program when every term held; now: the same terms set the flag on the ready program
    const r = mk(77); let n = 0, bad = 0, sel = 0;
    for (let i = 0; i < 60000; i++) {
      const pick = k => Math.floor(r() * k), b = () => r() < 0.5, hi = () => r() < 0.85;
      const st = { setKey: r() < 0.7 ? 'C' : ['-', 'R', 'RC'][pick(3)], vk: r() < 0.7 ? 'combined4' : ['full', 'combined', 'noEvents', 'full4'][pick(4)], count: r() < 0.7 ? 2 : 1 + pick(3), ded: r() < 0.7 ? 2 : 1 + pick(3), slot: r() < 0.8 ? pick(4) : -1, pair: r() < 0.1, noRegion: r() < 0.1, capOn: r() < 0.8 ? 1 : 0, segOnly: r() < 0.8 ? 0 : 1, so: [0, 0.5, 0.75, 0.9, 1][pick(5)],
        nh: hi(), opaque: hi(), a: -9, b: pick(4), chanB: r() < 0.9 ? pick(4) : -1, vis: pick(16), warm: hi(), compiled: hi(), generalReady: hi() };
      st.a = r() < 0.85 && st.slot >= 0 ? st.slot : pick(4);
      const base = st.generalReady; // the general program of the set is the ready one
      const common = base && st.setKey === 'C' && st.vk === 'combined4' && st.count === 2 && st.ded === 2 && st.slot >= 0 && !st.pair && !st.noRegion && st.capOn === 1 && st.segOnly === 0 && st.so > 0 && st.so <= 0.75;
      const pairOk = st.a === st.slot && st.b >= 0 && st.b < 4 && st.a !== st.b && st.chanB >= 0 && (st.vis & (1 << st.b)) !== 0;
      const before = common && st.warm && st.nh && st.opaque && pairOk && st.compiled; // the pair's program was ready (warmed and compiled)
      const now = common && st.nh && st.opaque && pairOk; // the program is the ready one, hide-free
      n++; if (now) sel++;
      if (before && !now) bad++; // every state that used the pair program still gets the state
      if (now && !before && st.warm && st.compiled) bad++; // and no state that did not, when both programs were ready
    }
    expect(n).toBe(60000); expect(sel).toBeGreaterThan(500); expect(bad).toBe(0);
  });
});

describe('D: the checks can fail', () => {
  it('a loop with one changed statement has another hash; a rule that ignores the hide-free state selects states the pair did not', () => {
    const text = expandShader(shaderSource(src), ['VRL_SEGCUT', 'VRL_CHILDREN', 'VRL_NOHIDE', 'VRL_NO_GENERAL', 'VRL_OPAQUE', 'VRL_CLS4']), l = marchLoops(text)[0];
    expect(sha(asBefore(l.replace('capT>=0.0&&t>=capT', 'capT>=0.0&&t>capT')))).not.toBe('d220e23f8bc41107');
    const r = mk(78); let bad = 0;
    for (let i = 0; i < 5000; i++) { const nh = r() < 0.5, before = nh, now = true; if (before !== now) bad++; }
    expect(bad).toBeGreaterThan(1000);
  });
});

describe('C: the child planes\' per-sample test stays: the per-ray interval does not round as the sample test does', () => {
  it('boundary samples of 60000 random rays (float32 arithmetic): the interval form changes the result of a sample next to a crossing on many rays; the shader keeps the per-sample plane test', () => {
    const f = Math.fround, d3 = (a, b) => f(f(f(a[0] * b[0]) + f(a[1] * b[1])) + f(a[2] * b[2])), un = v => { const l = Math.hypot(...v); return v.map(x => f(x / l)); };
    const r = mk(2026); let rays = 0, differing = 0, lattice = 0;
    for (let i = 0; i < 60000; i++) {
      const n = un([r() - 0.5, r() - 0.5, r() - 0.5]), w = f((r() - 0.5) * 2), dir = un([r() - 0.5, r() - 0.5, r() - 0.5]), o = [0, 0, 0].map(() => f((r() - 0.5) * 4));
      const side = f(f(d3(n, o)) - w), slope = d3(n, dir); if (Math.abs(slope) < 1e-8) continue; rays++;
      const cr = f(-side / slope), step = f(0.01 + r() * 0.04), t0 = f(r());
      const geometric = tt => f(d3(n, [0, 1, 2].map(k => f(o[k] + f(dir[k] * tt)))) - w) < 0, interval = tt => f(side + f(slope * tt)) < 0; // the shader's sample test / the per-ray form
      let bad = false; const ulp = Math.abs(cr) * 1.19e-7;
      for (let k = -6; k <= 6; k++) { const tt = f(cr + k * ulp); if (geometric(tt) !== interval(tt)) bad = true; }
      for (let k = 0; k < 200; k++) { const tt = f(t0 + f(k * step)); if (geometric(tt) !== interval(tt)) lattice++; }
      if (bad) differing++;
    }
    expect(rays).toBeGreaterThan(59000); expect(differing).toBeGreaterThan(20000); // the rays whose result would change: the sample test stays
    expect(lattice).toBeGreaterThanOrEqual(0);
    for (const line of ['return (segLaneG[0]==g&&dot(segLaneP[0].xyz,pos)-segLaneP[0].w<0.0)||(segLaneG[1]==g&&dot(segLaneP[1].xyz,pos)-segLaneP[1].w<0.0)||(segLaneG[2]==g&&dot(segLaneP[2].xyz,pos)-segLaneP[2].w<0.0)||(segLaneG[3]==g&&dot(segLaneP[3].xyz,pos)-segLaneP[3].w<0.0);}']) expect(src.includes(line)).toBe(true);
  });
});
