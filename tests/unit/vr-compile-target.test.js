import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';

const source = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const init = new Function('THREE', source.slice(source.indexOf('const restoreCompileTarget='), source.indexOf('let gpuPrepared=null;')) + 'return compileVariantPrograms;');

function fixture(target, frame, fail = '') {
  const disposed = [], bindings = [], session = {};
  const compile = init({
    Scene: class { add() {} }, Mesh: class {}, PerspectiveCamera: class {},
    BoxGeometry: class { dispose() { disposed.push('geometry'); } },
    WebGLRenderTarget: class { dispose() { disposed.push('target'); } },
  });
  let finish, calls = 0;
  const renderer = {
    xr: { getFrame: () => frame && {session, getViewerPose: frame}, getReferenceSpace: () => ({}), getSession: () => session },
    getRenderTarget: () => target, getActiveCubeFace: () => 3, getActiveMipmapLevel: () => 2,
    setRenderTarget: (...args) => bindings.push(args),
    compileAsync() {
      if (++calls === 1) return Promise.resolve();
      if (fail === 'throw') throw Error('compile');
      if (fail === 'reject') return Promise.reject(Error('compile'));
      return new Promise(resolve => { finish = resolve; });
    },
  };
  return {run: alive => compile(renderer, [{}], [{}], [], alive), renderer, bindings, disposed, finish: () => finish()};
}

it('restores face and mip before yielding and leaves the next frame untouched', async () => {
  const target = {}, f = fixture(target);
  const pending = f.run();
  await Promise.resolve();
  expect(f.bindings[1]).toEqual([target, 3, 2]);
  expect(f.disposed).toEqual([]);
  f.renderer.setRenderTarget('next');
  f.finish();
  await pending;
  expect(f.bindings.at(-1)).toEqual(['next']);
  expect(f.disposed).toEqual(['target', 'geometry']);
});
it('restores XR only within a valid frame', async () => {
  const target = {isXRRenderTarget:true};
  for (const [pose, expected] of [[null, null], [() => {throw Error('expired');}, null], [() => null, null], [() => ({}), target]]) {
    const f = fixture(target, pose), pending = f.run();
    await Promise.resolve();
    expect(f.bindings[1][0]).toBe(expected);
    f.finish();
    await pending;
  }
});
it.each(['throw','reject'])('restores and frees resources on %s', async fail => {
  const f = fixture(null, null, fail);
  await expect(f.run()).rejects.toThrow('compile');
  expect(f.bindings[1][0]).toBeNull();
  expect(f.disposed).toEqual(['target', 'geometry']);
});
it('does not bind another target after session end', async () => {
  const f = fixture(null);
  await f.run(() => false);
  expect(f.bindings).toEqual([]);
  expect(f.disposed).toEqual(['geometry']);
});
