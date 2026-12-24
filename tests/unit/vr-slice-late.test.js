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
      const record = part ? RECORD : runs ? '{float tl=capHit>=0?min(t,capT)+step:hitIdx>=0?t+step:1e30;for(int i=0;i<SECTION_PLANES;i++){if(!HAS_SLICE||SLICE_HEAD>tl)break;nextSlice++;}}' : 'while(HAS_SLICE&&SLICE_HEAD<=t+step)nextSlice++;';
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
  it('ビルド 916：光線を進めた後の判定は、光線ごとの表（交点・残す区間）を読まない。uniform から計算し直す', () => {
    for (const extra of [[], ['VRL_REGIONS'], ['VRL_CLS4'], ['VRL_SEGCUT_MULTI']]) for (const limit of [1, 2, 4]) {
      const t = program(['VRL_NO_GENERAL', 'VRL_OPAQUE', ...extra], limit), m = mainOf(t), fn = t.slice(t.indexOf('bool lateShown('), t.indexOf('return c1!=c2;', t.indexOf('bool lateShown('))), after = m.slice(m.indexOf('if(capHit>=0){'));
      // 下のテストが JS に書き写している式は、ここの文と同じもの（どれかを変えたら、下も変える）
      for (const line of ['if(segPlane[i]==0&&abs(dot(cutPlanes[i].xyz,p)-cutPlanes[i].w)<=1e-6*(1.0+ts))return true;', 'if(ci<0)return false;', 'float t1=ts-dl,t2=ts+dl,a0=-1e30,b0=1e30,ka=-1e30,kb=1e30;bool m=false,kp=false;', 'int g=segPlane[i];if(g!=ci+1&&g<16)continue;',
        'if(abs(slope)>1e-8){if(slope>0.0)a=-side/slope;else b=-side/slope;}else if(side<0.0)a=1e30;', 'if(g<16){m=true;a0=max(a0,a);b0=min(b0,b);}else{kp=true;ka=max(ka,a);kb=min(kb,b);}', 'bool c1=m&&(t1<a0||t1>b0),c2=m&&(t2<a0||t2>b0);', 'bool kids=((segCutKids>>ci)&1)==1,k1=kp&&(t1<ka||t1>kb),k2=kp&&(t2<ka||t2>kb);']) expect(fn).toContain(line);
      expect(fn).toContain('if((c1&&kids)||k1||(c2&&kids)||k2){int j=segKidAt(tc);'); expect(fn).toContain('if(j>=1){if(c1&&kids)c1=false;if(!c1&&k1)c1=segKidCut(j,o+dir*t1);if(c2&&kids)c2=false;if(!c2&&k2)c2=segKidCut(j,o+dir*t2);}}');
      expect(fn.length).toBeGreaterThan(900);
      if (t.includes('#define LATE_COLOR(ts) lateSlice(')) expect(t.replace(/\n\s*/g, '')).toContain('vec3 p=o+dir*ts;vec3 tc=texCoord(p);int ci=segmentIndexAt(tc);if(!lateShown(p,tc,ci,ts,o,dir,dl))return vec4(0.0);'); expect(fn).not.toMatch(/\bsg[A-Z]\w*|crossT|\bct\[/);
      const comp = after.slice(after.indexOf('if(lateN>0){'), after.indexOf('int idx=hitIdx;float lo=hitLo;')); expect(comp).toContain(extra[0] === 'VRL_REGIONS' ? 'sc=LATE_COLOR(lateT[i]);' : 'sc=lateSlice(lateT[i],o,dir,0.01*step);'); expect(t).toContain(extra[0] === 'VRL_REGIONS' ? '#define LATE_COLOR(ts) (lateShown(o+dir*(ts),texCoord(o+dir*(ts)),segmentIndexAt(texCoord(o+dir*(ts))),ts,o,dir,0.01*step)?sliceColor(' : '#define LATE_COLOR(ts) lateSlice(ts,o,dir,0.01*step)');
      expect(after).not.toMatch(/\bsg[SEMK]\w*|crossT|segSliceColor\(/);
    }
  });
  it('ビルド 916：計算し直した判定は、表を使う判定と同じ答え（通常の断面・組織ごとの断面・子の組織の断面。32 ビットの小数で計算）', () => {
    let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), F = Math.fround, dot = (a, b) => F(F(F(a[0] * b[0]) + F(a[1] * b[1])) + F(a[2] * b[2])), unit = v => { const l = Math.hypot(...v); return v.map(x => F(x / l)); };
    let shown = 0, hidden = 0, whole = 0, kid = 0, near = 0;
    for (let n = 0; n < 60000; n++) {
      const count = 1 + Math.floor(rnd() * 4), planes = Array.from({ length: count }, () => ({ n: unit([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), w: F((rnd() - 0.5) * 0.3), g: [0, 1, 2, 3, 17, 18][Math.floor(rnd() * 6)] })), far = rnd() < 0.1 ? 8 : 1;
      const o = unit([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]).map(v => F(v * (0.3 + rnd()) * far)), to = [0, 1, 2].map(() => (rnd() - 0.5) * 0.28), dir = unit(to.map((v, i) => v - o[i])), dl = F(1e-5), ci = Math.floor(rnd() * 5) - 1, kids = Math.floor(rnd() * 16), j = Math.floor(rnd() * 3);
      // 前：光線ごとの表
      const S = [-1e30, -1e30, -1e30, -1e30], E = [1e30, 1e30, 1e30, 1e30], ct = []; let M = 0, K = false, KS = -1e30, KE = 1e30;
      for (const p of planes) { const side = F(dot(p.n, o) - p.w), slope = dot(p.n, dir); let a = -1e30, b = 1e30, c = -1e30; if (Math.abs(slope) > 1e-8) { c = F(-side / slope); if (slope > 0) a = c; else b = c; } else if (side < 0) a = 1e30; ct.push(c); if (!p.g) continue; if (p.g < 16) { const s = p.g - 1; S[s] = Math.max(S[s], a); E[s] = Math.min(E[s], b); M |= 1 << s; } else { K = true; KS = Math.max(KS, a); KE = Math.min(KE, b); } }
      const k = Math.floor(rnd() * count), ts = ct[k]; if (!(ts > 0 && ts < 20)) continue;
      const at = t => o.map((v, i) => F(v + F(dir[i] * t))), kidCut = t => { const q = at(t); return planes.some(p => p.g === 16 + j && F(dot(p.n, q) - p.w) < 0); }; // 子の組織 j の断面（どちらの判定も同じ関数を呼ぶ）
      const both = (m, s, e, kOn, ks, ke) => { const t1 = F(ts - dl), t2 = F(ts + dl); let c1 = m && (t1 < s || t1 > e), c2 = m && (t2 < s || t2 > e); const kd = ((kids >> ci) & 1) === 1, k1 = kOn && (t1 < ks || t1 > ke), k2 = kOn && (t2 < ks || t2 > ke); if (((c1 && kd) || k1 || (c2 && kd) || k2) && j >= 1) { if (c1 && kd) c1 = false; if (!c1 && k1) c1 = kidCut(t1); if (c2 && kd) c2 = false; if (!c2 && k2) c2 = kidCut(t2); } return c1 !== c2; };
      const before = planes.some((p, i) => p.g === 0 && ct[i] === ts) || (ci >= 0 && both(((M >> ci) & 1) === 1, S[ci], E[ci], K, KS, KE));
      // 後：点と uniform だけ
      const q = at(ts), all = planes.some(p => p.g === 0 && Math.abs(F(dot(p.n, q) - p.w)) <= 1e-6 * (1 + ts)); let a0 = -1e30, b0 = 1e30, ka = -1e30, kb = 1e30, m = false, kp = false;
      for (const p of planes) { if (p.g !== ci + 1 && p.g < 16) continue; const side = F(dot(p.n, o) - p.w), slope = dot(p.n, dir); let a = -1e30, b = 1e30; if (Math.abs(slope) > 1e-8) { if (slope > 0) a = F(-side / slope); else b = F(-side / slope); } else if (side < 0) a = 1e30; if (p.g < 16) { m = true; a0 = Math.max(a0, a); b0 = Math.min(b0, b); } else { kp = true; ka = Math.max(ka, a); kb = Math.min(kb, b); } }
      const now = all || (ci >= 0 && both(m, a0, b0, kp, ka, kb));
      if (planes[k].g === 0) { expect(all).toBe(true); whole++; } // 通常の断面の点は、必ずその断面の上と分かる
      if (all === (planes[k].g === 0)) expect(now).toBe(before); else { near++; expect(now || !before).toBe(true); } // ほぼ同じ位置に通常の断面もある点だけ、余分に出ることがある。出るはずのものが出ないことはない
      if (before) shown++; else hidden++; if (planes[k].g >= 16) kid++;
    }
    expect(shown).toBeGreaterThan(3000); expect(hidden).toBeGreaterThan(3000); expect(whole).toBeGreaterThan(1000); expect(kid).toBeGreaterThan(1000); expect(near).toBeLessThan(20);
  });
  it('ビルド 916：分類だけで描くプログラムの segmentIndexAt は、選択用の uniform で同じ組織を答える。HU の経路は入らない', () => {
    const cut = t => t.slice(t.indexOf('int segmentIndexAt(vec3 tc){'), t.indexOf('float segValue(int s);')), quick = cut(program(['VRL_NO_GENERAL', 'VRL_OPAQUE'])), full = cut(program(['VRL_OPAQUE']));
    expect(quick).toContain('q-=0.5;return dot(q,selU[0])>=offU.x?0:dot(q,selU[1])>=offU.y?1:dot(q,selU[2])>=offU.z?2:dot(q,selU[3])>=offU.w?3:-1;'); expect(quick).not.toMatch(/huAt|editAllows|useCls/); expect(full).toMatch(/if\(useCls>0\)\{[\s\S]*huAt\(tc\)[\s\S]*editAllows/);
    let seed = 5; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let n = 0; n < 20000; n++) {
      const q = Array.from({ length: 4 }, () => (rnd() < 0.2 ? 0.5 : Math.fround(rnd()))), chan = [0, 1, 2, 3].map(() => Math.floor(rnd() * 5) - 1), on = [0, 1, 2, 3].map(() => rnd() < 0.7); // chan -1: 分類のない組織
      let old = -1; for (let s = 0; s < 4 && old < 0; s++) if (chan[s] >= 0 && on[s] && q[chan[s]] >= 0.5) old = s;
      const sel = s => [0, 1, 2, 3].map(c => (chan[s] === c && on[s] ? 1 : 0)), off = s => (chan[s] >= 0 && on[s] ? 0 : 4), h = q.map(v => Math.fround(v - 0.5)); let now = -1; for (let s = 0; s < 4 && now < 0; s++) if (sel(s).reduce((a, v, i) => a + v * h[i], 0) >= off(s)) now = s;
      expect(now).toBe(old);
    }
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
