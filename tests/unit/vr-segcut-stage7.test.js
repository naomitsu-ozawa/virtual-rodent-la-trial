import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

// Stage 7: the ready state of the dedicated-section programs of a part taken out again, a failed compile that is not retried every frame, and the link status after an asynchronous compile.
// vr-view.js is not importable here (it needs a document), so the module-level helpers are cut out of its source by name and run against small fakes; the parts that live inside the session's
// closure (the wiring of partFree, partSCm, partSCEnsure, scEnsureE, nEnsure) can only be checked on the source text. Each test says which kind it is.
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const three = readFileSync(new URL('../../docs/vendor/three@0.186.0/build/three.module.js', import.meta.url), 'utf8');

// the text of `const NAME=...` / `async function NAME(...)` up to its closing brace (braces counted; none of these bodies holds one inside a string)
const grab = (name) => {
  let i = src.indexOf('const ' + name + '='); if (i < 0) i = src.indexOf('async function ' + name + '(');
  expect(i, name + ' exists').toBeGreaterThan(-1);
  const open = src.indexOf('{', i); let d = 0, j = open;
  for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (d === 0) break; } }
  return src.slice(i, j + 1);
};
const make = (name, deps = {}) => new Function(...Object.keys(deps), grab(name).replace(/^async function (\w+)/, 'const $1=async function') + ';return ' + name + ';')(...Object.values(deps));
const makeAll = (names, deps = {}) => new Function(...Object.keys(deps), names.map((n) => grab(n).replace(/^async function (\w+)/, 'const $1=async function')).join(';\n') + ';return {' + names.join(',') + '};')(...Object.values(deps));
const tick = () => new Promise((r) => setTimeout(r, 0));
const slice = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i + a.length); expect(i, a).toBeGreaterThan(-1); expect(j, b).toBeGreaterThan(i); return src.slice(i, j); };

// a mirror of three.js WebGLPrograms.acquireProgram / releaseProgram (usedTimes per cache key) and of a material's dispose: the program is destroyed when the last material that holds it is disposed
const programCache = () => {
  const map = new Map();
  return {
    map,
    compile(mat, key) { let p = map.get(key); if (p) p.usedTimes++; else { p = { key, usedTimes: 1 }; map.set(key, p); } mat.programs.add(p); },
    dispose(mat) { for (const p of mat.programs) if (--p.usedTimes === 0) map.delete(p.key); mat.programs.clear(); },
    has: (key) => map.has(key),
  };
};

describe('1: the ready state of a part\'s section programs follows the programs three.js keeps', () => {
  it('[text of the vendored three.js] disposing the last material of a program frees it (the premise of the finding)', () => {
    const rel = three.slice(three.indexOf('function releaseProgram( program ) {'), three.indexOf('function releaseShaderCache'));
    expect(rel).toContain('if ( -- program.usedTimes === 0 )');
    expect(rel).toContain('program.destroy()');
    const dis = three.slice(three.indexOf('function releaseMaterialProgramReferences( material ) {'), three.indexOf('function releaseMaterialProgramReferences( material ) {') + 600);
    expect(dis).toContain('programCache.releaseProgram( program )');
    expect(three).toContain("material.addEventListener( 'dispose', onMaterialDispose )");
  });

  it('[executes createProgramReady] a compile marks the id ready only while its materials are live; forgetting a flavour makes the next part compile again', async () => {
    const calls = [];
    const cache = programCache();
    const compile = (vm, rm) => { calls.push(vm.id); cache.compile(vm, 'P|' + vm.id); cache.compile(rm, 'P|' + rm.id); return Promise.resolve([vm, rm]); };
    const R = make('createProgramReady')(compile);
    const mat = (id) => ({ id, programs: new Set() });
    // part A takes the flavour 'b' of set C out: compiled once
    const a = { freed: false, vm: mat('a-v'), rm: mat('a-r') };
    const ctl = (q) => ({ running: () => true, alive: () => true, holderLive: () => !q.freed });
    expect(R.ensure('C|b|combined', a.vm, a.rm, ctl(a))).toBe(true);
    expect(R.ready('C|b|combined')).toBe(false); // not before the compile ends
    expect(R.ensure('C|b|combined', a.vm, a.rm, ctl(a))).toBe(false); // one at a time
    await tick();
    expect(R.ready('C|b|combined')).toBe(true);
    expect(cache.has('P|a-v')).toBe(true);
    // A is freed: its materials go, three.js frees the programs (nothing else holds them); partFree forgets the flavour
    a.freed = true; R.forget('C', 'b'); cache.dispose(a.vm); cache.dispose(a.rm);
    expect(cache.has('P|a-v')).toBe(false);
    expect(R.ready('C|b|combined')).toBe(false); // truthful: the next part does not see a ready program that would be linked on its first draw
    // part B: asks again, compiles (async) and only then is ready
    const b = { freed: false, vm: mat('b-v'), rm: mat('b-r') };
    expect(R.ensure('C|b|combined', b.vm, b.rm, ctl(b))).toBe(true);
    await tick();
    expect(calls).toEqual(['a-v', 'b-v']);
    expect(R.ready('C|b|combined')).toBe(true);
    expect(cache.has('P|b-v')).toBe(true);
  });

  it('[executes createProgramReady] negative control: without forget the id stays ready after its program was freed (what the pre-fix code did)', async () => {
    const cache = programCache();
    const R = make('createProgramReady')((vm, rm) => { cache.compile(vm, 'P|' + vm.id); return Promise.resolve([]); });
    const a = { id: 'a-v', programs: new Set() };
    R.ensure('C|b|combined', a, { id: 'a-r', programs: new Set() }, { running: () => true, alive: () => true, holderLive: () => true });
    await tick();
    cache.dispose(a); // partFree disposed the materials, nobody told the ready state
    expect(cache.has('P|a-v')).toBe(false);
    expect(R.ready('C|b|combined')).toBe(true); // ready although the program is gone: the next draw links it on the spot
  });

  it('[executes createProgramReady] forget drops only the flavour of that set; other flavours, other sets and ids that are being compiled are kept', async () => {
    const R = make('createProgramReady')(() => Promise.resolve([]));
    const ctl = { running: () => true, alive: () => true, holderLive: () => true };
    for (const id of ['C|b|combined', 'C|b|noEvents', 'C|hb|combined', 'R|b|combined']) R.ensure(id, {}, {}, ctl);
    await tick();
    R.forget('C', 'b');
    expect([...R.done].sort()).toEqual(['C|hb|combined', 'R|b|combined']);
    R.ensure('C|b|combined', {}, {}, ctl); // busy now
    R.forget('C', 'b');
    expect(R.busy.has('C|b|combined')).toBe(true);
    await tick();
    expect(R.ready('C|b|combined')).toBe(true);
  });

  it('[executes createProgramReady] a compile whose materials were disposed meanwhile (part freed) or whose session / set went does not mark the id ready', async () => {
    let live = true, alive = true; const logs = [];
    const R = make('createProgramReady')(() => Promise.resolve([]));
    R.ensure('C|b|combined', {}, {}, { running: () => true, alive: () => alive, holderLive: () => live, onDone: () => logs.push('done'), onStale: () => logs.push('stale') });
    live = false; await tick();
    expect(R.ready('C|b|combined')).toBe(false); expect(R.busy.size).toBe(0); expect(logs).toEqual(['stale']);
    live = true; alive = false;
    R.ensure('C|b|combined', {}, {}, { running: () => true, alive: () => alive, holderLive: () => live, onDone: () => logs.push('done'), onStale: () => logs.push('stale') });
    await tick();
    expect(R.ready('C|b|combined')).toBe(false); expect(logs).toEqual(['stale', 'stale']);
    live = true; alive = true;
    expect(R.ensure('C|b|combined', {}, {}, { running: () => true, alive: () => alive, holderLive: () => live, onDone: () => logs.push('done') })).toBe(true); // not remembered as failed: asked again
    await tick(); expect(R.ready('C|b|combined')).toBe(true);
  });

  it('[source text] every place that disposes a part\'s dedicated-section materials forgets their flavour; the old Sets are gone', () => {
    expect(src).not.toContain('scpDone');
    expect(src).not.toContain('scpBusy');
    const free = slice('const partFree=q=>{', 'q.pf=null;');
    expect(free).toContain('if(q.sc){for(const x of Object.values(q.sc)){scpReady.forget(x.k,x.fl);for(const m of Object.values(x.vars))m.dispose();');
    const mk = slice('const partSCm=(q,fl)=>{', 'const bx=fl.endsWith');
    expect(mk).toContain('if(m){scpReady.forget(m.k,m.fl);for(const x of Object.values(m.vars))x.dispose()');
    // declared before partFree (a const read before its declaration throws)
    expect(src.indexOf('const scpReady=createProgramReady(')).toBeLessThan(src.indexOf('const partFree=q=>{'));
    // the ready state of the 'b' / 'hb' flavours is read from it, and a compile of the part's materials is valid only while they are the part's
    expect(slice('const partSCReady=', 'const partSCEnsure=')).toContain("return scpReady.ready(st.k+'|'+fl+'|'+kn);");
    expect(slice('const partSCEnsure=', 'const partSCDraw=')).toContain('holderLive:()=>!q.freed&&q.sc?.[fl]===m');
  });
});

describe('2: a rejected compile of a part\'s section program is remembered and not retried every frame', () => {
  const ctl = (o = {}) => ({ running: () => true, alive: () => true, holderLive: () => true, ...o });
  it('[executes createProgramReady] a rejection marks the key failed: the following frames ask again and nothing is compiled; the id never becomes ready', async () => {
    let compiles = 0; const fails = [];
    const R = make('createProgramReady')(() => { compiles++; return Promise.reject(new Error('boom')); });
    // partRender asks once per frame (partSCDraw -> partSCEnsure)
    const frame = () => { if (R.known('C|b|combined')) return 'skipped'; return R.ensure('C|b|combined', {}, {}, ctl({ onFail: (e) => fails.push(e.message) })) ? 'started' : 'skipped'; };
    expect(frame()).toBe('started');
    await tick();
    expect(R.failed.has('C|b|combined')).toBe(true); expect(R.busy.size).toBe(0); expect(R.ready('C|b|combined')).toBe(false);
    for (let i = 0; i < 30; i++) { expect(frame()).toBe('skipped'); await tick(); }
    expect(compiles).toBe(1); expect(fails).toEqual(['boom']);
    // another variant of the same flavour is its own key
    expect(R.ensure('C|b|noEvents', {}, {}, ctl())).toBe(true);
    expect(compiles).toBe(2);
  });
  it('[executes createProgramReady] a failure survives forget (the flavour\'s materials are disposed and made again: the same text would fail again)', async () => {
    let compiles = 0;
    const R = make('createProgramReady')(() => { compiles++; return Promise.reject(new Error('x')); });
    R.ensure('C|b|combined', {}, {}, ctl()); await tick();
    R.forget('C', 'b');
    expect(R.ensure('C|b|combined', {}, {}, ctl())).toBe(false);
    expect(compiles).toBe(1);
  });
  it('[executes createProgramReady] a rejection for materials that are gone, or after the session ended, is no failure of the key', async () => {
    let compiles = 0, live = false, running = true;
    const R = make('createProgramReady')(() => { compiles++; return Promise.reject(new Error('disposed')); });
    R.ensure('C|b|combined', {}, {}, ctl({ holderLive: () => live })); await tick();
    expect(R.failed.size).toBe(0); expect(R.busy.size).toBe(0);
    expect(R.ensure('C|b|combined', {}, {}, ctl({ holderLive: () => true, running: () => running }))).toBe(true); // asked again by the next holder
    running = false; await tick();
    expect(R.failed.size).toBe(0);
    expect(compiles).toBe(2);
  });
  it('[source text] partSCEnsure asks the failure memo before it makes any material, and reports the failure once', () => {
    const f = slice('const partSCEnsure=', 'const partSCDraw=');
    expect(f).toContain('if(scpReady.known(id))return;');
    expect(f.indexOf('scpReady.known(id)')).toBeLessThan(f.indexOf('partSCm(q,fl)'));
    expect(f).toContain("onFail:e=>{console.warn('[VR] part section programs:',e);");
    expect(slice('const createProgramReady=', 'let gpuPrepared=null;')).toContain('failed.add(id)');
  });
});

describe('3: the link status is read after the asynchronous compile, and a failed link is a failure of that program', () => {
  // a fake renderer: compileAsync resolves later and gives every mesh's material a program (ok: the link status the fake gl reports); every read of the link status is logged in order with the compile events
  const fakeRenderer = ({ ok = () => true, noProgram = () => false, delay = 8, log = [] } = {}) => {
    const props = new Map(); let n = 0;
    const gl = { LINK_STATUS: 35714, getProgramParameter: (p) => { log.push('read'); return p.ok; } };
    return {
      log,
      properties: { get: (m) => props.get(m) || {} },
      getContext: () => gl,
      getRenderTarget: () => null,
      getActiveCubeFace: () => 0,
      getActiveMipmapLevel: () => 0,
      setRenderTarget() {},
      compileAsync: async (scene) => {
        log.push('compile');
        await new Promise((r) => setTimeout(r, delay));
        scene.traverse((o) => { if (!o.isMesh) return; const m = o.material; if (noProgram(m)) return; const p = { cacheKey: 'k' + n++, program: { ok: ok(m) } }; const st = props.get(m) || { programs: new Map() }; st.programs.set(p.cacheKey, p); st.currentProgram = p; props.set(m, st); });
        log.push('resolved');
      },
    };
  };
  const mat = (id) => new THREE.ShaderMaterial({ name: id });
  const lib = () => makeAll(['restoreCompileTarget', 'compileVariantPrograms', 'assertProgramsLinked', 'linkChecked'], { THREE });

  it('[executes the helpers] all programs linked: resolves, and the link status is read only after compileAsync has resolved (never as a wait)', async () => {
    const { compileVariantPrograms, linkChecked } = lib(); const r = fakeRenderer();
    const mats = await compileVariantPrograms(r, [mat('v')], [mat('r')], [], () => true).then(linkChecked(r, () => true));
    expect(mats.length).toBe(2);
    const firstRead = r.log.indexOf('read'), lastResolved = r.log.lastIndexOf('resolved');
    expect(firstRead).toBeGreaterThan(-1); expect(r.log.filter((x) => x === 'resolved').length).toBe(2); // the direct and the offscreen pass
    expect(firstRead).toBeGreaterThan(lastResolved);
  });
  it('[executes the helpers] a program that did not link rejects (so the callers\' failure route runs); a material with no program rejects', async () => {
    const { compileVariantPrograms, linkChecked } = lib();
    const bad = mat('r'), r1 = fakeRenderer({ ok: (m) => m !== bad });
    await expect(compileVariantPrograms(r1, [mat('v')], [bad], [], () => true).then(linkChecked(r1, () => true))).rejects.toThrow('section program link failed');
    const none = mat('v'), r2 = fakeRenderer({ noProgram: (m) => m === none });
    await expect(compileVariantPrograms(r2, [none], [mat('r')], [], () => true).then(linkChecked(r2, () => true))).rejects.toThrow('unavailable section program');
  });
  it('[executes the helpers] the compile target is restored, except an XR target outside the XR frame, which is replaced by the framebuffer', () => {
    const { restoreCompileTarget } = lib();
    const mk = (xr) => { const calls = []; return { calls, xr, setRenderTarget: (...a) => calls.push(a) }; };
    const plain = mk(); restoreCompileTarget(plain, null, 0, 0); restoreCompileTarget(plain, { isXRRenderTarget: false }, 2, 3);
    expect(plain.calls).toEqual([[null, 0, 0], [{ isXRRenderTarget: false }, 2, 3]]);
    const xrT = { isXRRenderTarget: true }, sess = {};
    const noFrame = mk({ getFrame: () => null, getSession: () => sess }); restoreCompileTarget(noFrame, xrT, 0, 0);
    expect(noFrame.calls).toEqual([[null]]);
    const stale = mk({ getFrame: () => ({ session: sess, getViewerPose: () => { throw Object.assign(new Error('x'), { name: 'InvalidStateError' }); } }), getSession: () => sess, getReferenceSpace: () => ({}) });
    restoreCompileTarget(stale, xrT, 0, 0); expect(stale.calls).toEqual([[null]]);
    const live = mk({ getFrame: () => ({ session: sess, getViewerPose: () => ({}) }), getSession: () => sess, getReferenceSpace: () => ({}) });
    restoreCompileTarget(live, xrT, 1, 2); expect(live.calls).toEqual([[xrT, 1, 2]]);
  });
  it('[executes the helpers] nothing is read when the compile is no longer wanted (session ended, part freed)', async () => {
    const { compileVariantPrograms, linkChecked } = lib(); const r = fakeRenderer({ ok: () => false });
    let alive = true;
    const p = compileVariantPrograms(r, [mat('v')], [mat('r')], [], () => true).then(linkChecked(r, () => alive));
    alive = false;
    await p;
    expect(r.log).not.toContain('read');
  });
  it('[executes createProgramReady with the helpers] a failed link is a failed key: not ready, not asked again on the next frames, nothing drawn by it; a good one is ready', async () => {
    const { compileVariantPrograms, linkChecked } = lib();
    const mk = (ok) => { const r = fakeRenderer({ ok: () => ok }); let compiles = 0; const R = make('createProgramReady')((vm, rm, al) => { compiles++; return compileVariantPrograms(r, [vm], [rm], [], al).then(linkChecked(r, al)); }); return { r, R, compiles: () => compiles }; };
    const ctl = { running: () => true, alive: () => true, holderLive: () => true };
    const bad = mk(false);
    expect(bad.R.ensure('C|b|combined', mat('v'), mat('r'), ctl)).toBe(true);
    await new Promise((r) => setTimeout(r, 40));
    expect(bad.R.ready('C|b|combined')).toBe(false); expect(bad.R.failed.has('C|b|combined')).toBe(true);
    for (let i = 0; i < 10; i++) bad.R.ensure('C|b|combined', mat('v'), mat('r'), ctl);
    expect(bad.compiles()).toBe(1);
    const good = mk(true);
    good.R.ensure('C|b|combined', mat('v'), mat('r'), ctl);
    await new Promise((r) => setTimeout(r, 40));
    expect(good.R.ready('C|b|combined')).toBe(true); expect(good.R.failed.size).toBe(0);
  });
  it('[source text] the three in-session compiles check the link after the compile and before they record success; prepareVrGpu uses the same helper; no new compile site', () => {
    expect(slice('const scEnsureE=', 'const scEnsure=')).toContain(".then(linkChecked(renderer,()=>!!running)).then(()=>{e.busy='';if(!running)return;e.compiled.add(vk);");
    const ne = slice('const nEnsure=', 'const nxDone=');
    expect(ne).toContain('compileVariantPrograms(renderer,[vm],[rm],[],alive).then(linkChecked(renderer,()=>alive()&&!q.freed&&q.nmats?.vars[kn]===vm)).then(()=>{');
    expect(ne.indexOf('linkChecked(')).toBeLessThan(ne.indexOf('st.compiled.add(kn)'));
    expect(src).toContain('const scpReady=createProgramReady((vm,rm,al)=>compileVariantPrograms(renderer,[vm],[rm],[],al).then(linkChecked(renderer,al)));');
    expect(slice('const kept=[cn.vars.combined4,cn.rays.combined4];', 'assets.warmMore.push(...kept);')).toContain('assertProgramsLinked(renderer,kept);');
    // one mechanism: the link status is read in one place only, and compileAsync is called in compileVariantPrograms only
    expect(src.split('LINK_STATUS').length - 1).toBe(1);
    expect(grab('assertProgramsLinked')).toContain('LINK_STATUS');
    expect(src.split('compileAsync(').length - 1).toBe(2); // the direct and the offscreen pass of compileVariantPrograms
    expect(grab('compileVariantPrograms')).toContain('compileAsync(');
  });
});
