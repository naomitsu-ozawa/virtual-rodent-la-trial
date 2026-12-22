import { describe, it, expect } from 'vitest';
import { segCutFieldBytes, createSegCutField, SEGCUT_RETRY_MS } from '../../docs/vr-segcut-field.js';
import { euclideanDistanceBytes } from '../../docs/distance-field.js';
import { hiddenClassBytes } from '../../docs/vr-hide-field.js';

// the selective section's cut-side field: the bytes equal the full formula (hiddenClassBytes -> euclideanDistanceBytes -> min over the other slots' distance bytes), with or without the child index,
// on the first build and on a later one that reuses the kept distance field of P
const rnd = seed => () => (seed = (seed * 1103515245 + 12345) >>> 0) >>> 24;
const reference = (soft, kids, dists, dims) => {
  const n = dims[0] * dims[1] * dims[2], bits = new Uint8Array(256); bits[0] = 1;
  const P = hiddenClassBytes({ data: soft, C: 1 }, 0, dims, [{ ids: kids || new Uint8Array(n), bits }], 0, new Uint8Array(n));
  const out = euclideanDistanceBytes(P, dims, null);
  for (const d of dists) for (let i = 0; i < n; i++) if (d[i] < out[i]) out[i] = d[i];
  return out;
};
const scene = (dims, seed) => {
  const [w, h, d] = dims, n = w * h * d, r = rnd(seed), soft = new Uint8Array(n), kids = new Uint8Array(n);
  for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = x + w * (y + h * z), q = (x - 12) ** 2 + (y - 11) ** 2 + (z - 12) ** 2;
    soft[i] = q < 64 ? 200 : r() < 8 ? 160 : 40; // a ball and some single voxels
    kids[i] = q < 64 && x > 13 ? 3 : q < 64 && y < 8 ? 7 : 0; // two children inside the ball
  }
  const dists = [0, 1].map(() => Uint8Array.from({ length: n }, () => 3 + (r() % 60)));
  return { soft, kids, dists };
};

describe('segCutFieldBytes', () => {
  const dims = [24, 24, 24];
  it('without the child index: every byte equals the full formula', () => {
    const { soft, dists } = scene(dims, 3);
    for (const ds of [[], dists.slice(0, 1), dists]) expect(segCutFieldBytes(soft, null, ds, dims, {})).toEqual(reference(soft, null, ds, dims));
  });
  it('with the child index: every byte equals the full formula, first and later builds (kept field of P)', () => {
    const { soft, kids, dists } = scene(dims, 5), keep = {};
    for (const ds of [dists, [], dists.slice(1), dists]) {
      const ref = reference(soft, kids, ds, dims);
      expect(segCutFieldBytes(soft, kids, ds, dims, keep)).toEqual(ref);
      expect(segCutFieldBytes(soft, kids, ds, dims, null)).toEqual(ref);
    }
    expect(keep.pd).toEqual(reference(soft, kids, [], dims)); // not changed by the min passes of the builds
  });
});

describe('createSegCutField', () => {
  it('one build at a time: two requests while a build runs post only the newest, after its answer', () => {
    const dims = [4, 4, 4], n = 64, posts = [];
    const port = { gen: 1, ready: () => true, post: (m) => { posts.push(m); return true; } };
    const cls = { data: new Uint8Array(n * 2), C: 2 }, dist = { data: new Uint8Array(n * 2), C: 2 };
    const f = createSegCutField({ cls, dist, chan: [0, 1, -1, -1], dims, port, now: () => 0, budgetMs: 1, slabBytes: 1 << 20 });
    const builds = () => posts.filter(m => m.t === 'scbuild');
    f.request(0b10, [0]);
    for (let k = 0; k < 5 && !builds().length; k++) f.tick();
    expect(builds().length).toBe(1);
    const first = builds()[0];
    f.request(0b00, [0]); f.request(0b10, [0]);
    for (let k = 0; k < 5; k++) expect(f.tick()).toBe(null);
    expect(builds().length).toBe(1); // nothing posted while the first build runs
    f.answer({ t: 'scfield', id: first.id, dims, buf: new Uint8Array(n).buffer, ms: 1 }); // the older answer: dropped
    expect(f.tick()).toBe(null);
    expect(builds().length).toBe(2);
    const second = builds()[1];
    expect(second.id).toBeGreaterThan(first.id + 1); // the newest request only (the one in between is never posted)
    expect(second.chans).toEqual([1]);
    for (let k = 0; k < 3; k++) f.tick();
    expect(builds().length).toBe(2);
    f.answer({ t: 'scfield', id: second.id, dims, buf: new Uint8Array(n).fill(9).buffer, ms: 1 });
    const r = f.tick();
    expect(r.mask).toBe(0b10);
    expect(r.bytes[0]).toBe(9);
    expect(f.state).toBe('ready');
  });
  const two = () => {
    const dims = [4, 4, 4], n = 64, posts = [];
    const port = { gen: 1, ready: () => true, post: (m) => { posts.push(m); return true; } };
    const cls = { data: new Uint8Array(n * 2), C: 2 }, dist = { data: new Uint8Array(n * 2), C: 2 };
    const mk = (d = dims) => createSegCutField({ cls, dist, chan: [0, 1, -1, -1], dims: d, port, now: () => 0, budgetMs: 1, slabBytes: 1 << 20 });
    return { dims, n, posts, mk, builds: () => posts.filter(m => m.t === 'scbuild') };
  };
  it('a former builder\'s answer is ignored by the new one (build ids are unique across builders on the same worker)', () => {
    const { dims, n, mk, builds } = two();
    const old = mk(); old.request(0b10, [0]); for (let k = 0; k < 3; k++) old.tick();
    const oldId = builds()[0].id;
    old.dispose();
    const f = mk(); f.request(0b10, [0]); for (let k = 0; k < 3; k++) f.tick();
    const id = builds()[1].id;
    expect(id).not.toBe(oldId);
    f.answer({ t: 'scfield', id: oldId, dims, buf: new Uint8Array(n).fill(5).buffer, ms: 1 }); // the old build's answer arrives first
    expect(f.tick()).toBe(null); expect(f.state).toBe('building');
    f.answer({ t: 'scfield', id: oldId + 1000, dims, buf: new Uint8Array(n).buffer, ms: 1 }); // an id it never posted
    expect(f.tick()).toBe(null);
    f.answer({ t: 'scfield', id, dims, buf: new Uint8Array(n).fill(8).buffer, ms: 1 });
    const r = f.tick(); expect(r.bytes[0]).toBe(8); expect(r.layout).toEqual([0]);
  });
  it('an answer for a request that was not posted yet is not taken', () => {
    const { dims, n, mk, builds } = two();
    const f = mk(); f.request(0b10, [0]); f.tick(); const first = builds()[0].id;
    f.request(0b10, [0]); // newer, waits for the first answer
    f.answer({ t: 'scfield', id: first + 1, dims, buf: new Uint8Array(n).buffer, ms: 1 }); // the id the newer job may get, before it is posted
    expect(f.tick()).toBe(null); expect(builds().length).toBe(1);
  });
  it('an answer built on another grid is dropped (dims or byte lengths): the inputs are sent again and the build asked again', () => {
    const { dims, n, posts, mk, builds } = two();
    const f = mk(); f.request(0b10, [0], { mine: 1 }); for (let k = 0; k < 3; k++) f.tick();
    const id = builds()[0].id;
    f.answer({ t: 'scfield', id, dims: [8, 4, 2], buf: new Uint8Array(n).buffer, ms: 1 }); // same voxel count, another grid
    expect(f.tick()).toBe(null);
    expect(posts.filter(m => m.t === 'scinit').length).toBe(2); // fed again
    expect(builds().length).toBe(2);
    f.answer({ t: 'scfield', id, dims, buf: new Uint8Array(n * 2).buffer, ms: 1 }); // the dropped one's id: no longer in flight
    expect(f.tick()).toBe(null);
    f.answer({ t: 'scfield', id: builds()[1].id, dims, buf: new Uint8Array(n * 2).buffer, ms: 1 }); // the right grid, the wrong length (two channels for one field)
    expect(f.tick()).toBe(null); expect(builds().length).toBe(3);
    f.answer({ t: 'scfield', id: builds()[2].id, dims, buf: new Uint8Array(n).fill(3).buffer, ms: 1 });
    const r = f.tick(); expect(r.bytes[0]).toBe(3); expect(r.tag).toEqual({ mine: 1 }); expect(r.mask).toBe(0b10);
  });
  it('a failed build is tried again after a pause, from a fresh start, a limited number of times; an answer taken resets the count', () => {
    const dims = [4, 4, 4], n = 64, posts = [];
    let t = 0, refuse = 0;
    const port = { gen: 1, ready: () => true, post: (m) => { if (refuse > 0) { refuse--; return false; } posts.push(m); return true; } };
    const f = createSegCutField({ cls: { data: new Uint8Array(n * 2), C: 2 }, dist: { data: new Uint8Array(n * 2), C: 2 }, chan: [0, 1, -1, -1], dims, port, now: () => t, budgetMs: 1, slabBytes: 1 << 20 });
    const builds = () => posts.filter(m => m.t === 'scbuild'), inits = () => posts.filter(m => m.t === 'scinit').length;
    f.request(0b10, [0]); f.tick();
    f.answer({ t: 'scerror', id: builds()[0].id, message: 'x' }); // the worker failed
    expect(f.state).toBe('error'); expect(f.fails).toBe(1);
    t += SEGCUT_RETRY_MS[0] - 1; f.tick(); expect(builds().length).toBe(1); expect(f.state).toBe('error'); // not before the pause
    f.request(0b10, [0]); expect(f.state).toBe('error'); // a request while failed waits for the next try
    t += 1; f.tick(); expect(inits()).toBe(2); expect(builds().length).toBe(2); expect(f.state).toBe('building'); // from a fresh start
    f.answer({ t: 'scerror', id: builds()[1].id }); expect(f.fails).toBe(2);
    t += SEGCUT_RETRY_MS[1]; refuse = 1; f.tick(); expect(f.state).toBe('error'); expect(f.fails).toBe(3); // the post is refused: another failure
    t += SEGCUT_RETRY_MS[2]; f.tick(); expect(builds().length).toBe(3);
    f.answer({ t: 'scfield', id: builds()[2].id, dims, buf: new Uint8Array(n).fill(4).buffer, ms: 1 });
    expect(f.tick().bytes[0]).toBe(4); expect(f.fails).toBe(0); // taken: the count starts again
    // failures in a row past the last pause: failed for good (until a new builder)
    f.request(0b10, [0]); f.tick();
    for (let k = 0; k <= SEGCUT_RETRY_MS.length; k++) { f.answer({ t: 'scerror', id: builds()[builds().length - 1].id }); t += 1e6; f.tick(); }
    const last = builds().length; t += 1e9; for (let k = 0; k < 5; k++) f.tick();
    expect(f.state).toBe('error'); expect(builds().length).toBe(last); expect(f.fails).toBe(SEGCUT_RETRY_MS.length + 1);
    f.dispose(); f.request(0b10, [0]); t += 1e9; f.tick(); expect(builds().length).toBe(last);
  });
});
