import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (name) => readFileSync(new URL('../../' + name, import.meta.url), 'utf8');
const view = read('docs/vr-view.js');
const page = read('docs/app.js');
const three = read('docs/vendor/three@0.186.0/build/three.module.js');
const between = (s, from, to, offset = 0) => {
  const start = s.indexOf(from, offset);
  const end = s.indexOf(to, start + from.length);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return s.slice(start, end);
};

// Actual r186 shader helper, frame scheduler, background color clear, and XR
// stereo draw order. Only their GL/browser dependencies are test doubles.
const shader = new Function(between(three, 'function WebGLShader(', '// From https:', 0) + 'return WebGLShader;')();
const animation = new Function(between(three, 'function WebGLAnimation()', 'function WebGLAttributes(') + 'return WebGLAnimation;')();
const backgroundRender = between(three, 'function render( scene ) {', 'function addToRenderList(', three.indexOf('function WebGLBackground('));
const xrDraw = between(three, 'if ( _renderBackground ) background.render( scene );', '\n\t\t\t\t} else {', three.indexOf('const skipSceneRender = useOutput'));
const issueStereo = new Function('context', 'with(context){' + backgroundRender + '\nconst background={render};' + xrDraw + '}');
const timer = between(view, ' const timed=(kind,fn)=>{', ' const pollTimers=()=>{');
const interlock = between(view, " let frameFault='';", ' renderer.xr.setAnimationLoop(xrTs=>{');
const callback = between(view, ' renderer.xr.setAnimationLoop(xrTs=>{', '  if(probeReq');
const mainCall = between(view, "  try{timed('main',renderMain)}", '  if(shotRequested)');
const stopOnEnd = between(view, " session.addEventListener('end',()=>{try{if(activeSwapPf)", " document.addEventListener('visibilitychange',partCutVis);");
const deregister = between(view, "renderer.domElement.removeEventListener('webglcontextlost',onRenderContextLost);", 'try{ltObs?.disconnect()}');
const getMainLoop = new Function('env', 'with(env){' + timer + interlock + callback + mainCall
  + 'submitted();});function cleanup(){' + deregister + 'setInactive();}' + stopOnEnd + '}');

function fixture({ pose = true, loseShader = null, timerFail = '', rejectEnd = false } = {}) {
  const trace = [], raf = [], jobs = [], stops = [], messages = [];
  let context;
  const events = new EventTarget(), session = new EventTarget();
  session.requestAnimationFrame = (f) => (raf.push(f), raf.length);
  session.cancelAnimationFrame = () => { raf.length = 0; };
  session.end = () => {
    trace.push('end');
    if (rejectEnd) return Promise.reject(new DOMException('Already ended', 'InvalidStateError'));
    session.dispatchEvent(new Event('end'));
    return Promise.resolve();
  };
  const frame = animation();
  frame.setContext(session);
  const renderer = {
    domElement: events,
    xr: { setAnimationLoop: frame.setAnimationLoop, getEnvironmentBlendMode: () => 'opaque' },
    autoClear: true, autoClearColor: true, autoClearDepth: true, autoClearStencil: false,
    clear: (color, depth, stencil) => { expect([color, depth, stencil]).toEqual([true, true, false]); trace.push('XR clear'); },
    render: (scene, camera) => {
      expect(scene).toBe(context.scene);expect(camera).toBe(context.camera);
      const touch = () => {};
      issueStereo({
        getBackground: () => ({ isColor: true }), setClear: touch,
        state: { buffers: { depth: { setTest: touch, setMask: touch }, color: { setClear: touch, setMask: touch } } },
        renderer, scene, cameras: [{ eye: 'left' }, { eye: 'right' }],
        currentRenderList: {}, _renderBackground: true,
        renderScene: (_list, _scene, view) => {
          shader({
            createShader: () => view.eye === loseShader ? null : {},
            shaderSource: (obj) => { if (obj === null) throw new TypeError('Expected WebGLShader'); },
            compileShader: touch,
          }, 1, 'shader source');
          trace.push(view.eye);
        },
      });
    },
  };
  context = {
    tissueMask: { off() {} }, // tests/unit/vr-tissue-mask.test.js
    renderer, session, running: { session }, scene: {}, camera: {}, rateProbe: null,
    console: { error: (label) => messages.push(label) },
    queueMicrotask: (cb) => jobs.push(cb),
    selfCheck: { tick: () => trace.push('frame start') }, ltMark() {}, xrTiming: { tick() {} },
    vrSaveGate: { frame: { last: 0, n: 0 } }, targetRate: () => 90,
    performance: { now: () => 8 }, frameGaps: { tick() {} }, poseOk: () => pose,
    frameNo: 3, lastT: 0, tickVrUploads: () => trace.push('upload'),
    timerExt: { TIME_ELAPSED_EXT: 0xff }, pending: [], maxPendingTimers: 13,
    skipTimerFrame: -1, interimFrame: -1, autoEpoch: 2, offscreenFrame: -1, noteTimerGap() {},
    gl: {
      createQuery: () => (trace.push('query'), {}),
      beginQuery: () => { if (timerFail === 'begin') throw new Error('timer begin'); },
      endQuery: () => { if (timerFail === 'end') throw new Error('timer end'); trace.push('query end'); },
      deleteQuery: () => trace.push('query cleanup'),
    },
    drawDiag: { submit: () => trace.push('timing') },
    submitted: () => trace.push('counted'),
    setInactive: () => { context.running = null; },
    activeSwapPf: null, partLogEv() {}, emit() {},
    step: (...args) => stops.push(args),
  };
  getMainLoop(context);
  frame.start();
  return {
    trace, jobs, stops, messages, events, session,
    next() { raf.shift()(1, {}); },
    usePose(next) { pose = next; },
    finishFault() { jobs.splice(0).forEach((j) => j()); },
  };
}

describe('immersive XR frame fault interlock', () => {
  it('stops after an incomplete main draw or context loss without changing healthy or no-pose callbacks', async () => {
    const ok = fixture();
    ok.next();ok.next();
    const normal = ['frame start', 'query', 'XR clear', 'left', 'right', 'query end', 'counted'];
    expect(ok.trace).toEqual([...normal, ...normal]);
    expect(ok.jobs).toEqual([]);
    ok.session.dispatchEvent(new Event('end'));
    ok.events.dispatchEvent(new Event('webglcontextlost'));
    expect(ok.stops).toEqual([['ended', '']]);
    expect(ok.jobs).toEqual([]);
    const pose = fixture({ pose: false });
    pose.next();pose.usePose(true);pose.next();
    expect(pose.trace).toEqual(['frame start', 'upload', ...normal]);

    for (const eye of ['left', 'right']) {
      const broken = fixture({ loseShader: eye });
      broken.next(); // models a WebIDL failure after the actual r186 XR color clear
      broken.next(); // an already queued callback cannot clear again even before end()
      expect(broken.trace).toEqual(['frame start', 'query', 'XR clear', ...(eye === 'right' ? ['left'] : []), 'query end', 'query cleanup']);
      broken.events.dispatchEvent(new Event('webglcontextlost'));
      expect(broken.jobs).toHaveLength(1);
      broken.finishFault();broken.next();
      expect(broken.trace.filter((x) => x === 'XR clear')).toHaveLength(1);
      expect(broken.trace.filter((x) => x === 'end')).toHaveLength(1);
      expect(broken.stops).toEqual([['ended', 'render-failed']]);
    }

    const lost = fixture();
    lost.next();
    lost.events.dispatchEvent(new Event('webglcontextlost'));
    lost.events.dispatchEvent(new Event('webglcontextlost'));
    lost.next();
    expect(lost.trace).toEqual(normal);
    lost.finishFault();lost.next();
    expect(lost.trace).toEqual([...normal, 'end']);
    expect(lost.stops).toEqual([['ended', 'context-lost']]);

    const alreadyEnded = fixture({ rejectEnd: true, loseShader: 'left' });
    alreadyEnded.next();alreadyEnded.finishFault();await Promise.resolve();
    alreadyEnded.next();alreadyEnded.events.dispatchEvent(new Event('webglcontextlost'));
    expect(alreadyEnded.jobs).toEqual([]);
    expect(alreadyEnded.trace.filter((x) => x === 'XR clear' || x === 'end')).toEqual(['XR clear', 'end']);
    expect(alreadyEnded.messages).toEqual(['[VR] render-failed']);
    for (const fail of ['begin', 'end']) {
      const timer = fixture({ timerFail: fail });
      expect(() => timer.next()).toThrow('timer ' + fail);
      expect(timer.jobs).toEqual([]);
    }

    const hook = between(page, 'onStep:(s,fault)=>{', '\n   }})}').slice('onStep:'.length) + '}';
    for (const language of ['ja', 'en']) {
      const footer = { textContent: '' };
      let cleared = 0;
      // the callback ignores everything after its first end (the startup card path), so each call gets its own
      const make = () => new Function('xrFb', 'footer', 'currentLanguage', 'let ended=false,inSession=true;return ' + hook)({ clear: () => cleared++ }, footer, language);
      make()('ended', '');
      expect(footer.textContent).toBe('');
      make()('ended', 'context-lost');
      expect(footer.textContent).toContain(language === 'ja' ? '再開しないでください。' : 'Do not restart');
      expect(cleared).toBe(2);
    }
    expect(view.indexOf(deregister)).toBeLessThan(view.indexOf('renderer.forceContextLoss?.()', view.indexOf(deregister)));
  });
});
