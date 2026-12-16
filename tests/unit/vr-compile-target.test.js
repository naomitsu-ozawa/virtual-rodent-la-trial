import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import * as THREE from '../../docs/vendor/three@0.186.0/build/three.module.js';

const view = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const restore = view.indexOf('function restoreCompileTarget(');
const begin = restore >= 0 ? restore : view.indexOf('async function compileVariantPrograms(');
const end = view.indexOf('let gpuPrepared', begin);
assert(begin >= 0 && end > begin);
const compile = new Function('THREE', view.slice(begin, end) + 'return compileVariantPrograms;')(THREE);

function fixture(mode, failRay = false) {
  const session = {}, ref = {}, calls = [];
  const old = new THREE.WebGLRenderTarget(32, 32);
  old.isXRRenderTarget = !['desktop', 'prewarm'].includes(mode);
  const oldFace = old.isXRRenderTarget ? 0 : 2;
  const oldMip = old.isXRRenderTarget ? 0 : 1;
  const active = ['valid', 'pose-null', 'unknown-ref', 'foreign', 'security'].includes(mode);
  const frame = {
    session: mode === 'foreign' ? {} : session,
    getViewerPose(space) {
      assert.equal(space, ref);
      calls.push(['pose']);
      if (mode === 'expired') throw new DOMException('Expired XRFrame', 'InvalidStateError');
      if (mode === 'security') throw new DOMException('Pose not permitted', 'SecurityError');
      return mode === 'pose-null' ? null : { views: [{}, {}] };
    },
  };
  let release, pending = 0, temporary, disposed = 0;
  let previous = mode === 'prewarm' ? null : old;
  const renderer = {
    xr: {
      getFrame() { calls.push(['frame']); return ['outside', 'prewarm'].includes(mode) ? null : frame; },
      getReferenceSpace: () => mode === 'unknown-ref' ? null : ref,
      getSession: () => session,
    },
    getRenderTarget: () => previous,
    getActiveCubeFace: () => oldFace,
    getActiveMipmapLevel: () => oldMip,
    setRenderTarget(target, face = 0, mip = 0) {
      if (target === old && target.isXRRenderTarget && !active)
        throw new Error('expired XR attachment');
      assert(!(active && target === null), 'a live XR callback must retain its framebuffer');
      calls.push(['bind', target, face, mip]);
      previous = target;
      if (target && target !== old) {
        temporary = target;
        target.addEventListener('dispose', () => disposed++);
      }
    },
    compileAsync(scene) {
      assert(scene.isScene);
      calls.push(['compile', previous]);
      if (++pending === 1) return new Promise(resolve => { release = resolve; });
      assert.deepEqual([temporary.width, temporary.height], [4, 4]);
      if (failRay) throw new Error('ray compile failed');
      return Promise.resolve();
    },
  };
  return { renderer, calls, old, oldFace, oldMip, release: () => release(), disposed: () => disposed,
    previous: () => previous };
}

describe('asynchronous VR program compilation target ownership', () => {
  const materials = [new THREE.MeshBasicMaterial()];
  function run(f, alive) {
    const done = compile(f.renderer, materials, materials, [], alive);
    f.release();
    return done;
  }
  it('does not restore an opaque XR texture after the callback or a stale remembered frame', async () => {
    for (const mode of ['outside', 'expired']) {
      const f = fixture(mode);
      await run(f);
      assert.equal(f.previous(), null);
      assert.equal(f.disposed(), 1);
      assert.equal(f.calls.filter(([kind]) => kind === 'compile').length, 2);
      assert.deepEqual(f.calls.at(-1), ['bind', null, 0, 0]);
    }
    const f = fixture('expired', true);
    await assert.rejects(run(f), /ray compile failed/);
    assert.equal(f.previous(), null);
    assert.equal(f.disposed(), 1);
  });
  it('preserves the target inside an active callback, including a null viewer pose or unknown reference', async () => {
    for (const mode of ['valid', 'pose-null', 'unknown-ref', 'foreign', 'security']) {
      const f = fixture(mode);
      await run(f);
      assert.deepEqual(f.calls.at(-1), ['bind', f.old, 0, 0]);
      assert.equal(f.previous(), f.old);
    }
  });
  it('does not probe XR when preparing on the page or restoring app-owned targets', async () => {
    for (const mode of ['desktop', 'prewarm']) {
      const f = fixture(mode), before = f.previous();
      await run(f);
      assert.deepEqual(f.calls.at(-1), ['bind', before, f.oldFace, f.oldMip]);
      assert(!f.calls.some(([kind]) => kind === 'frame' || kind === 'pose'));
    }
    const stopped = fixture('outside');
    await run(stopped, () => false);
    assert.deepEqual(stopped.calls, [['compile', stopped.old]]);
    assert.equal(stopped.disposed(), 0);
  });
});
