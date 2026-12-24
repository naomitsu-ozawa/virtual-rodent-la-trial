// n736: the VRL_PART programs are compiled before the VR / AR session (prepareVrGpu) so that the first cut-out compiles nothing, and the cut-out says so on the board in front of the head
// (loadBoard, the data switch's board) while it runs. vr-view.js is not runnable here: the wiring is checked on its source.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PART_TEXT } from '../../docs/vr-part-view.js';
import { shaderTemplate } from '../helpers/glsl-preprocess.js';

const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const slice = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i + a.length); expect(i).toBeGreaterThan(-1); expect(j).toBeGreaterThan(i); return src.slice(i, j); };

describe('the page compiles the parts\' programs before the session', () => {
  it('one maker builds the program set for the page and for the session: the same defines (same order) and shaders, so three.js finds the programs in its cache', () => {
    expect(src).toContain("const partBaseOf=(k,u)=>makeVolumeBase({...definesOfKey(k),VRL_PART:''},u);");
    expect(src).toContain('export const partMaterialsOf=(k,u)=>{const vars=materialVariants(partBaseOf(k,u));return{vars,rays:rayVariantsOf(vars)}};');
    // the session's template (partEnsure compiles res.tpl) is made by it, with the session's own set key
    expect(src).toContain('const partMaterials=own=>{const u=partUniforms(unifs,own),m=partMaterialsOf(setKey,u);return{u,vars:m.vars,rays:m.rays}};');
    // and nowhere else is a VRL_PART base made
    expect(src.match(/VRL_PART:''/g).length).toBe(1);
  });
  it('prepareVrGpu compiles every variant partEnsure can ask for (direct + ray copies), kept alive for the session, only for a set with results / child segments', () => {
    const pre = slice('  assets.part=null;', 'times.compile=performance.now()-t1;');
    expect(pre).toContain("settings?.precompileSets!==false&&setKeyOf(P)!=='-'");
    expect(pre).toContain('partPreKeys(four)');
    expect(pre).toContain('partMaterialsOf(own,u)');
    expect(pre).toContain('compileVariantPrograms(renderer,pk.map(k=>pv.vars[k]),pk.map(k=>pv.rays[k]),[],alive)');
    expect(pre).toContain('assets.warmMore.push(');
    // not behind shouldPrecompileSets: a device with a parallel compile (the Quest) needs it too
    expect(pre).not.toContain('shouldPrecompileSets');
    // the keys: full / combined / noEvents, and the four-segment forms when the data has four segments
    expect(src).toContain('const partPreKeys=four=>four?[...VARIANT_KEYS,...VARIANT_KEYS4]:VARIANT_KEYS;');
  });
  it('the keys cover what partEnsure asks for (partVariantKey, partFull, variantKey)', () => {
    const ens = slice('const wanted=[partVariantKey(unifs),partFull(),variantKey()]', 'await compileVariantPrograms(');
    expect(ens).toContain('partVariantKey(unifs)');
    // partVariantKey: full / noEvents (+4); partFull: full (+4); variantKey: full / noEvents / combined (+4)
    for (const k of ["'full'", "'noEvents'", "'combined'"]) expect(src).toContain(k);
    expect(src).toContain("const variantKey=()=>{const u=material.uniforms,k=!(u.distInCls.value>0&&u.useCls.value>0)||(settings.diag|0)?'full':u.planeCount.value===0?'noEvents':'combined';return cls4On?k+'4':k};");
  });
  it('the session keeps the page\'s materials alive (gpuWarm includes warmMore), so the programs stay in the cache', () => {
    expect(src).toContain('gpuWarm=gpu?[...gpu.warm,...(gpu.warmMore||[])]:[]');
  });
});

describe('one page preparation for VR and AR, and the box-sized bake programs compiled before the session without a parallel compile', () => {
  it('the page\'s renderer has an alpha channel wherever AR can start; VR and AR both take it (AR only with the alpha channel); a VR session clears opaque', () => {
    expect(src).toContain("const alpha=mode==='ar'||await arSupported();");
    expect(src).toContain("xr.isSessionSupported('immersive-ar')");
    expect(src).toContain("let gpu=gpuPrepared&&gpuPrepared.key===vrDataKey()&&(mode!=='ar'||gpuPrepared.alpha)?gpuPrepared:null;");
    expect(src).toContain("let g=gpuPrepared&&gpuPrepared.key===p.key&&(mode!=='ar'||gpuPrepared.alpha)?gpuPrepared:null;");
    expect(src).toContain("else{scene.add(background);renderer.setClearAlpha(1)}");
    expect(src).not.toMatch(/gpuPrepared\.mode===mode|gpuInflight\.mode===mode/);
  });
  it('VRL_CLSBOX and VRL_NOHIDE + VRL_CLSBOX, noEvents / combined (+ the four-segment forms), direct + ray, only where the sets are precompiled (no parallel compile), with the defines of partNm in the same order', () => {
    const pre = slice('   assets.box=null;', '   assets.compiledAll=true;');
    expect(src.indexOf('   assets.box=null;')).toBeGreaterThan(src.indexOf('if(shouldPrecompileSets(renderer,settings)){'));
    expect(pre).toContain("four?['noEvents','combined','noEvents4','combined4']:['noEvents','combined']");
    expect(pre).toContain("[{...definesOfKey(own),VRL_CLSBOX:''},{...definesOfKey(own),VRL_NOHIDE:'',VRL_CLSBOX:''}]");
    expect(pre).toContain('makeVolumeBase(defs,ub,clsBoxFragment())');
    expect(pre).toContain('compileVariantPrograms(renderer,bk.map(k=>bv[k]),bk.map(k=>rayMaterialOf(bv[k])),[],alive)');
    expect(pre).toContain('assets.box={k:own,keys:bk}');
    expect(src).toContain("makeVolumeBase(fl==='hb'?{...definesOfKey(setKey),VRL_NOHIDE:'',VRL_CLSBOX:''}:{...definesOfKey(setKey),VRL_CLSBOX:''},q.nu,clsBoxFragment())");
  });
  it('the session bakes box-sized and compiles a box-sized variant without a parallel compile only for what the page compiled', () => {
    expect(src).toContain('gpuBox=gpu?.box||null');
    expect(src).toContain('const useBox=(parallelCompile(renderer)||gpuBox?.k===setKey)&&!!clsBoxFragment(),');
    expect(slice('const nEnsureX=(q,fl,kn)=>{', 'const partNDraw=')).toContain('if(!parallelCompile(renderer)&&!(gpuBox?.k===st.k&&gpuBox.keys.includes(kn)))return;');
    expect(src).toContain('box:!!gpuBox}});');
  });
});

describe('the cut-out board', () => {
  const det = slice('   const partDetach=async tg=>{', '   // a part\'s pose');
  it('the texts: the title, the three stages and the seconds, in both languages', () => {
    expect(PART_TEXT.ja.cutTitle).toBe('切り出し中');
    expect([PART_TEXT.ja.cutPrep, PART_TEXT.ja.cutCalc, PART_TEXT.ja.cutFinish]).toEqual(['準備中', '計算中', '仕上げ中']);
    expect(PART_TEXT.ja.cutSecs).toContain('{s}');
    expect(PART_TEXT.en.cutSecs).toContain('{s}');
  });
  it('it is the data switch\'s board: set when the cut starts (placed in front of the head), the stages follow the cut, ended in the finally', () => {
    expect(det).toContain("const cutInfo={cut:true,name:cutNameOf(tg),stage:'prep'");
    expect(det).toContain('loadInfo=cutInfo;loadBoard.refresh();placeLoadNow();');
    expect(det).toContain("cutStage('calc')");
    expect(det).toContain("()=>cutStage('finish')");
    expect(det).toMatch(/finally\{partBusy=false;partCutEnd\(cutInfo\);/);
    // the board starts after the refusals (busy / same target / pair) and not for the bake, which runs later from the frame
    expect(det.indexOf('loadInfo=cutInfo')).toBeGreaterThan(det.indexOf('if(partBusy){flashMsg(PT.busy,2500);return false}'));
    expect(src.slice(src.indexOf('const bakeStart='), src.indexOf('const partApply='))).not.toContain('loadInfo');
  });
  it('it goes in every case: shown part, failure (finally), undone / replaced (finally), data switch and session end (partDispose), page hidden, and by the frame once the cut is over', () => {
    expect(src).toContain("partDispose=()=>{\n    partCutEnd();");
    expect(src).toContain('const partCutEnd=info=>{if(loadInfo&&loadInfo.cut&&(!info||loadInfo===info)){loadInfo=null;loadBoard.mesh.visible=false}};');
    expect(src).toContain("if(loadInfo?.cut&&!partCutLive())partCutEnd(loadInfo);");
    expect(src).toContain('partCutLive=()=>partBusy&&!!running;');
    expect(src).toContain("document.addEventListener('visibilitychange',partCutVis);session.addEventListener('visibilitychange',partCutVis);");
    expect(src).toContain("document.removeEventListener('visibilitychange',partCutVis)");
    expect(src).toContain("if(document.visibilityState==='hidden'||session?.visibilityState==='hidden')partCutEnd()");
    // cleanup (session end) calls partDispose
    expect(src).toMatch(/const cleanup=\(\)=>\{[^\n]*\n\s*partDispose\(\);/);
  });
  it('a board of the data switch or the pair is never taken down by a cut, and a pair does not start under a cut', () => {
    expect(src).toContain('loadInfo&&loadInfo.cut&&');
    expect(src).toContain('if(ui.swapBusy||pairLoading||loadInfo?.cut||!pairRowOn())return;');
    expect(src).toContain('if(pair?.on||pairLoading){flashMsg(PT.pairBusy,3000);return false}');
  });
  it('the board draws the cut\'s own words and no blocking work is added: it is redrawn by the same twice-a-second frame hook', () => {
    const draw = slice(' loadBoard.onDraw(()=>{', ' const placeLoadNow=');
    expect(draw).toContain('cut?PTc.cutTitle:');
    expect(draw).toContain('cut?PTc.cutSecs.replace(');
    expect(draw).toContain('PART_CUT_STAGES');
    expect(src).toContain("const PART_CUT_STAGES=['prep','calc','finish'];");
  });
});

// every classification read must take the form the box rewrite knows, or the parts silently lose their box-sized texture
describe('VRL_CLSBOX: the rewrite reaches every classification read of the shader', () => {
  const fs = shaderTemplate(src);
  const make = text => {
    const from = src.indexOf('let clsBoxFs;'), to = src.indexOf('\n};\n', from) + 4;
    return new Function('fragmentShader', 'console', src.slice(from, to) + 'return clsBoxFragment();')(text, { warn() {} });
  };
  it('no read is left on the combined grid, tcS is clamped wherever it is read, an unknown form is refused', () => {
    const t = make(fs);
    expect(t).not.toBeNull();
    const reads = t.match(/texture\(cls4?Tex,[^;]{0,12}/g);
    expect(reads.length).toBeGreaterThan(30); expect(reads.filter(r => !/^texture\(cls4?Tex,clsBox\(/.test(r))).toEqual(['texture(clsTex,tmO+tmD*t)']); // the one read of VRL_PLAIN_MARCH, whose coordinate is the box's already:
    expect(t).toContain('#ifdef VRL_CLSBOX\n  vec3 tmO=clsBox(tcO),tmD=tcD*clsBoxScale;\n#else\n  vec3 tmO=tcO,tmD=tcD;\n#endif\n'); expect(t.match(/\btmO=/g)).toHaveLength(2); expect(t.match(/\btmD=/g)).toHaveLength(2); // set once, never changed
    const own = [...fs.matchAll(/texture\(cls4?Tex,tcS\)/g)];
    expect(own.length).toBeGreaterThan(0);
    for (const m of own) { const d = fs.lastIndexOf('vec3 tcS=', m.index); expect(fs.slice(d, d + 15)).toBe('vec3 tcS=clamp('); }
    expect(make(fs + '\nvec4 x=texture(clsTex,other);')).toBeNull();
  });
});
