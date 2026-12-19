import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';

const view = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const helperStart = view.indexOf('function createDetailsReadback(');
const helperEnd = view.indexOf('// Canvas-drawn menu.', helperStart);
const measureStart = view.indexOf(helperStart >= 0 ? ' const detailsReadback=createDetailsReadback(gl)' : ' const measureSamples=()=>{');
const measureEnd = view.indexOf(' // setSession already started Three', measureStart);
assert(measureStart >= 0 && measureEnd > measureStart);
const helper = helperStart >= 0 ? view.slice(helperStart, helperEnd) : '';
const load = new Function('env', 'with(env){' + helper + view.slice(measureStart, measureEnd)
  + "return {measureSamples, cancel: typeof cancelDetailsProbe==='undefined'?()=>{}:cancelDetailsProbe, pending:()=>typeof detailsReadback!=='undefined'&&detailsReadback.pending};}");

function fixture(options = {}) {
  const trace = [], rgba = new Uint8Array(9216), previous = {};
  rgba.set([64,255,128,255,128,0,0,255,255,0,0,0]);
  const PBO = 11, FLUSH = 13, WAIT = 14, ALREADY = 15, SATISFIED = 16, FAILED = 17;
  let bound = null, status = WAIT, dirty = 0, nextBuffer = 0, nextSync = 0, target = previous, taskId=0, clock=0, lost=false;
  const tasks=new Map();
  const surface=()=>({visibilityState:'visible',listeners:new Map(),addEventListener(k,f){this.listeners.set(k,f)},
    hide(){this.visibilityState='hidden';this.listeners.get('visibilitychange')?.()}});
  const document=surface(),session=surface();
  const probeTarget = {};
  const gl = {
    PIXEL_PACK_BUFFER:PBO, STREAM_READ:20, RGBA:21, UNSIGNED_BYTE:22, SYNC_GPU_COMMANDS_COMPLETE:23,
    SYNC_FLUSH_COMMANDS_BIT:FLUSH, TIMEOUT_EXPIRED:WAIT, ALREADY_SIGNALED:ALREADY, CONDITION_SATISFIED:SATISFIED,
    isContextLost:()=>lost,
    createBuffer() { trace.push('buffer'); return options.bufferNull ? null : { id:++nextBuffer }; },
    bindBuffer(kind,id) { assert.equal(kind,PBO);bound=id;trace.push(id?'bound':'unbound'); },
    bufferData(kind,size,usage) { assert.deepEqual([kind,size,usage],[PBO,9216,20]); },
    readPixels(...args) {
      assert.equal(target,probeTarget); assert(bound);
      assert.deepEqual(args,[0,0,48,48,21,22,0]); trace.push('read offset');
      if(options.readThrows)throw new Error('PBO read');
    },
    fenceSync(kind,flags) { assert.deepEqual([kind,flags],[23,0]);trace.push('fence');return options.fenceNull ? null : {id:++nextSync}; },
    clientWaitSync(_s,flags,timeout) { assert.equal(timeout,0);trace.push(['poll',flags]);return status; },
    getBufferSubData(kind,at,out) {
      assert.deepEqual([kind,at],[PBO,0]);assert(bound);assert([ALREADY,SATISFIED].includes(status));
      trace.push('copy'); if(options.copyThrows)throw new Error('PBO copy');out.set(rgba);
    },
    deleteBuffer(b) { assert(b);assert.equal(bound,null);trace.push('delete buffer'); },
    deleteSync(s) { assert(s);trace.push('delete sync'); },
  };
  const material = {uniforms:{diag:{value:2}}}, rayMesh = {material:previous,matrixWorld:{clone:()=>({old:true}),copy(){}}};
  const renderer = {
    xr:{enabled:true,getCamera:()=>({cameras:[]})},
    setRenderTarget(t) {target=t;}, setClearColor(){},clear(){},render(){assert.equal(target,probeTarget);},
    readRenderTargetPixels(_t,_x,_y,_w,_h,out){assert.equal(bound,null);trace.push('sync client read');out.set(rgba);},
  };
  const env = { gl, renderer, material, rayMesh, volScene:{}, running:{session},session,document,frameFault:'',performance:{now:()=>clock},
    setTimeout(run,delay){assert.equal(delay,16);tasks.set(++taskId,[run,clock+delay]);return taskId;},clearTimeout(id){tasks.delete(id);}, mesh:{matrixWorld:{}},camera:{},scene:{updateMatrixWorld(){}},
    pair:null, probeTarget, probePx:new Uint8Array(9216), probe:null, P:{},ui:{open:true,tab:4},
    diagAn:{noRegion:false}, variantKey:()=> 'combined4',partBodySet:()=>null,segCutSet:()=>null,rayVariants:{combined4:{}},
    L:{samples:'samples ',samplesNote:' covered'},menu:{refresh:()=>++dirty},
    console:{warn(){trace.push('warn');}},
    restoreAfterAuxDraw() {
      const old=target, wasXR=renderer.xr.enabled;
      return ()=>{renderer.xr.enabled=wasXR;target=old;trace.push('restore');};
    },
  };
  return { env, trace, api:load(env), done:()=>{status=SATISFIED;}, fail:()=>{status=FAILED;},
    bound:()=>bound, target:()=>target, previous, refreshes:()=>dirty,tasks,
    lose(){lost=true;},
    tick(extra=0){clock+=extra;const task=tasks.entries().next().value;if(!task)return;const [id,[run,due]]=task;clock=Math.max(clock,due);tasks.delete(id);run();} };

}

describe('Details probe GPU readback', () => {
  it('never waits for pixel readiness in the rendering call and preserves the original statistics', () => {
    const f=fixture();
    f.tick();
    assert.deepEqual(f.trace,[]);
    f.api.measureSamples(true);
    assert.equal(f.api.pending(),true);assert.equal(f.bound(),null);
    assert.equal(f.target(),f.previous);assert.equal(f.env.renderer.xr.enabled,true);assert.equal(f.env.material.uniforms.diag.value,2);
    assert(!f.trace.includes('sync client read')); assert(!f.trace.includes('copy'));
    f.api.measureSamples(true); // never starts a second interactive transfer while the first is outstanding
    assert.equal(f.trace.filter(t=>t==='read offset').length,1);
    assert.equal(f.tasks.size,1);assert(!f.trace.some(Array.isArray));
    f.tick();assert.equal(f.refreshes(),0);assert(!f.trace.includes('copy'));
    f.done();f.tick();
    const interactive=f.env.probe;
    assert.equal(f.refreshes(),1); assert.equal(f.api.pending(),false);
    assert.equal(f.bound(),null);
    assert.deepEqual(f.trace.filter(x=>Array.isArray(x)),[['poll',13],['poll',0]]);
    assert.equal(f.trace.filter(t=>t==='copy').length,1);
    assert.equal(f.trace.filter(t=>t==='delete buffer').length,1);
    assert.equal(f.trace.filter(t=>t==='delete sync').length,1);
    f.api.measureSamples(); // explicit self-check retains its own synchronous read and exact stats
    assert.equal(f.trace.filter(t=>t==='sync client read').length,1);
    assert.deepEqual(f.env.probe,interactive);
    assert.equal(interactive.px,2);assert.equal(interactive.p95,514);assert.equal(interactive.max,514);
  });
  it('discards stale results on closing, changing Details, swapping data, or closing the session', () => {
    for(const stale of [f=>f.env.ui.open=false,f=>f.env.ui.tab=3,f=>f.env.P={},f=>f.env.running={session:{}},f=>f.env.frameFault='render-failed',f=>f.api.cancel()]){
      const f=fixture();
      f.api.measureSamples(true);stale(f);f.done();f.tick();
      assert.equal(f.tasks.size,0);
      assert.equal(f.api.pending(),false);assert.equal(f.bound(),null);
      assert.equal(f.refreshes(),0);assert(!f.trace.includes('copy'));
      assert.equal(f.trace.filter(t=>t==='delete buffer').length,1);
      assert.equal(f.trace.filter(t=>t==='delete sync').length,1);
    }
  });
  it('releases resources on device/refusal cases with no synchronous fallback or later poll', () => {
    for(const options of [{fenceNull:true},{bufferNull:true},{copyThrows:true},{}]){
      const f=fixture(options);
      f.api.measureSamples(true);
      if(options.copyThrows)f.done();else f.fail();
      f.tick();const count=f.trace.length;f.tick();
      assert.equal(f.trace.length,count);assert.equal(f.bound(),null);assert.equal(f.api.pending(),false);
      assert.equal(f.trace.filter(t=>t==='delete buffer').length,options.bufferNull?0:1);
      assert.equal(f.trace.filter(t=>t==='delete sync').length,options.bufferNull||options.fenceNull?0:1);
      assert.equal(f.refreshes(),0);assert(!f.trace.includes('sync client read'));
    }
    const f=fixture({readThrows:true});
    assert.throws(()=>f.api.measureSamples(true),/PBO read/);
    assert.equal(f.target(),f.previous);assert.equal(f.bound(),null);
    assert.equal(f.trace.filter(t=>t==='delete buffer').length,1);
  });

  it('uses immersive visibility even when the HTML document is hidden', () => {
    const f=fixture();f.api.measureSamples(true);f.env.document.hide();
    assert.equal(f.tasks.size,1);assert.equal(f.api.pending(),true);
    f.done();f.tick();
    assert.equal(f.refreshes(),1);assert.equal(f.env.probe.px,2);
    f.api.measureSamples(true);assert.equal(f.tasks.size,1);
    f.done();f.tick();assert.equal(f.refreshes(),2);
  });
  it('cancels without another RAF on XR hide; document hide is the fallback when XR state is absent', () => {
    for(const surface of ['document','session']){
      const f=fixture();
      if(surface==='document')delete f.env.session.visibilityState;
      f.api.measureSamples(true);
      assert.equal(f.tasks.size,1);
      f.env[surface].hide();
      assert.equal(f.tasks.size,0);assert.equal(f.api.pending(),false);
      assert.equal(f.trace.filter(t=>t==='delete buffer').length,1);
      assert.equal(f.trace.filter(t=>t==='delete sync').length,1);
      f.api.measureSamples(true);f.tick();assert(!f.trace.some(Array.isArray));
      assert.equal(f.trace.filter(t=>t==='read offset').length,1);
    }
  });
  it('bounds unsuccessful waits to eight polls or 250 ms without XR callbacks', () => {
    const early=fixture();early.api.measureSamples(true);
    for(let i=0;i<9;i++)early.tick();
    assert.equal(early.trace.filter(Array.isArray).length,8);
    assert.equal(early.tasks.size,0);assert.equal(early.api.pending(),false);
    assert.equal(early.trace.filter(t=>t==='delete buffer').length,1);
    const delayed=fixture();delayed.api.measureSamples(true);delayed.done();delayed.tick(250);
    assert(!delayed.trace.some(Array.isArray));assert(!delayed.trace.includes('copy'));
    assert.equal(delayed.tasks.size,0);assert.equal(delayed.api.pending(),false);
    assert.equal(delayed.trace.filter(t=>t==='delete sync').length,1);
  });
  it('abandons dead-context ownership without polling, copying or deleting GL objects', () => {
    const f=fixture();f.api.measureSamples(true);f.done();f.lose();
    const count=f.trace.length;
    f.tick();f.api.measureSamples(true);f.tick();
    assert.equal(f.trace.length,count);assert.equal(f.api.pending(),false);assert.equal(f.tasks.size,0);
  });
});
