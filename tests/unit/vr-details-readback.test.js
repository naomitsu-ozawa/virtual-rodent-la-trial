import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// the 詳細 tab's 48x48 probe is read back without a GPU wait: the helper is executed here with a fake WebGL2 context, the wiring is read from the source
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const a = src.indexOf('function createDetailsReadback(gl){'), b = src.indexOf('\n}\n', a) + 3;
const make = new Function(src.slice(a, b) + '\nreturn createDetailsReadback;')();

const fakeGl = ({ statuses = [], lost = false, noBuffer = false, noSync = false } = {}) => {
  const log = [], gl = {
    PIXEL_PACK_BUFFER: 35051, STREAM_READ: 35041, RGBA: 6408, UNSIGNED_BYTE: 5121, SYNC_GPU_COMMANDS_COMPLETE: 37143, SYNC_FLUSH_COMMANDS_BIT: 1,
    ALREADY_SIGNALED: 37146, TIMEOUT_EXPIRED: 37147, CONDITION_SATISFIED: 37148, WAIT_FAILED: 37149,
    log, bound: null, bufs: 0, syncs: 0,
    isContextLost: () => lost,
    createBuffer: () => { if (noBuffer) return null; gl.bufs++; log.push('createBuffer'); return { id: gl.bufs }; },
    deleteBuffer: () => { gl.bufs--; log.push('deleteBuffer'); },
    bindBuffer: (t, buf) => { gl.bound = buf; log.push('bind:' + (buf ? 'buf' : 'null')); },
    bufferData: (t, n) => log.push('bufferData:' + n),
    readPixels: (...args) => log.push('readPixels:' + args.join(',')),
    fenceSync: () => { if (noSync) return null; gl.syncs++; log.push('fenceSync'); return { fence: 1 }; },
    deleteSync: () => { gl.syncs--; log.push('deleteSync'); },
    clientWaitSync: (s, flags, timeout) => { log.push('wait:' + flags + ':' + timeout); return statuses.shift() ?? gl.TIMEOUT_EXPIRED; },
    getBufferSubData: (t, off, dst) => { log.push('get'); dst.fill(7); },
  };
  return gl;
};

describe('createDetailsReadback: the 詳細 probe never waits for the GPU', () => {
  it('start: readPixels goes into a pack buffer (offset 0), a fence follows, and nothing stays bound', () => {
    const gl = fakeGl(), r = make(gl);
    expect(r.pending).toBe(false);
    expect(r.start()).toBe(true);
    expect(r.pending).toBe(true);
    expect(gl.log).toEqual(['createBuffer', 'bind:buf', 'bufferData:9216', 'readPixels:0,0,48,48,6408,5121,0', 'fenceSync', 'bind:null']);
    expect(gl.bound).toBe(null);
    expect(r.start()).toBe(false); // one at a time
  });
  it('poll: never blocks (timeout 0); a fence that has not signalled keeps the read pending and takes no bytes', () => {
    const gl = fakeGl({ statuses: [37147, 37147] }), r = make(gl);
    r.start(); gl.log.length = 0;
    expect(r.poll()).toBe(null);
    expect(r.pending).toBe(true);
    expect(gl.log).toEqual(['wait:1:0']); // the first poll flushes, with a zero timeout
    expect(r.poll()).toBe(null);
    expect(gl.log.slice(1)).toEqual(['wait:0:0']);
    expect(gl.log.includes('get')).toBe(false);
    for (const l of gl.log) if (l.startsWith('wait:')) expect(l.endsWith(':0')).toBe(true);
  });
  it('poll: a signalled fence gives the 48x48x4 bytes once, then the buffer and the fence are released and nothing stays bound', () => {
    const gl = fakeGl({ statuses: [37146] }), r = make(gl);
    r.start(); gl.log.length = 0;
    const px = r.poll();
    expect(px).toBeInstanceOf(Uint8Array);
    expect(px.length).toBe(48 * 48 * 4);
    expect(px[0]).toBe(7);
    expect(r.pending).toBe(false);
    expect(gl.bufs).toBe(0); expect(gl.syncs).toBe(0); expect(gl.bound).toBe(null);
    expect(r.poll()).toBe(null);
  });
  it('start without a buffer or a fence is a clean no-op (nothing leaks, nothing bound)', () => {
    const g1 = fakeGl({ noBuffer: true }), r1 = make(g1);
    expect(r1.start()).toBe(false); expect(r1.pending).toBe(false); expect(g1.bufs).toBe(0);
    const g2 = fakeGl({ noSync: true }), r2 = make(g2);
    expect(r2.start()).toBe(false); expect(r2.pending).toBe(false); expect(g2.bufs).toBe(0); expect(g2.bound).toBe(null);
  });
  it('cancel frees a pending read; a lost context frees nothing it cannot', () => {
    const gl = fakeGl(), r = make(gl);
    r.start(); r.cancel();
    expect(r.pending).toBe(false); expect(gl.bufs).toBe(0); expect(gl.syncs).toBe(0);
    const lost = fakeGl({ lost: true }), r2 = make(lost);
    r2.start(); lost.log.length = 0; r2.cancel();
    expect(lost.log).toEqual([]);
    expect(r2.pending).toBe(false);
  });
});

describe('vr-view.js: the 詳細 probe wiring', () => {
  const m0 = src.indexOf(' const measureSamples=()=>{'), m1 = src.indexOf(' const publishProbe=px=>{');
  const measure = src.slice(m0, m1);
  it('the details tab path reads through the fenced buffer; only the self-check (probeReq set) reads synchronously', () => {
    expect(m0).toBeGreaterThan(0); expect(m1).toBeGreaterThan(m0);
    expect(measure).toContain('const interactive=!probeReq;');
    expect(measure).toContain('detailsReadback.start()');
    expect(measure).toContain('}else renderer.readRenderTargetPixels(probeTarget,0,0,48,48,probePx);');
    expect(src.match(/readRenderTargetPixels\(probeTarget/g)).toHaveLength(1);
    expect(measure).toContain('if(!interactive)publishProbe(probePx);');
  });
  it('one probe in flight, only while the tab is open in the live session; bounded polls from timers; released at the session end', () => {
    expect(measure).toContain('detailsReadback.pending');
    expect(src).toContain('const detailsProbeLive=()=>running?.session===session&&ui.open&&ui.tab===4&&');
    expect(src).toContain('detailsProbePolls>=8');
    expect(src).toContain('detailsProbeTask=setTimeout(tickDetailsReadback,16)');
    const cl = src.slice(src.indexOf(' const cleanup=()=>{'));
    expect(cl).toContain('try{cancelDetailsProbe()}');
  });
  it('the polling never runs inside the XR frame callback', () => {
    const loop = src.slice(src.indexOf('renderer.xr.setAnimationLoop(xrTs=>{'), src.indexOf(' const cleanup=()=>{'));
    expect(loop).not.toContain('detailsReadback');
    expect(loop).not.toContain('tickDetailsReadback');
  });
});
