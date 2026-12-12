import { describe, it, expect } from 'vitest';
import { segCutFieldBytes, createSegCutField } from '../../docs/vr-segcut-field.js';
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
    const f = createSegCutField({ cls, dist, chan: [0, 1, -1, -1], slot: 0, dims, port, now: () => 0, budgetMs: 1, slabBytes: 1 << 20 });
    const builds = () => posts.filter(m => m.t === 'scbuild');
    f.request(0b10);
    for (let k = 0; k < 5 && !builds().length; k++) f.tick();
    expect(builds().length).toBe(1);
    const first = builds()[0];
    f.request(0b00); f.request(0b10);
    for (let k = 0; k < 5; k++) expect(f.tick()).toBe(null);
    expect(builds().length).toBe(1); // nothing posted while the first build runs
    f.answer({ t: 'scfield', id: first.id, buf: new Uint8Array(n).buffer, ms: 1 }); // the older answer: dropped
    expect(f.tick()).toBe(null);
    expect(builds().length).toBe(2);
    const second = builds()[1];
    expect(second.id).toBeGreaterThan(first.id + 1); // the newest request only (the one in between is never posted)
    expect(second.chans).toEqual([1]);
    for (let k = 0; k < 3; k++) f.tick();
    expect(builds().length).toBe(2);
    f.answer({ t: 'scfield', id: second.id, buf: new Uint8Array(n).fill(9).buffer, ms: 1 });
    const r = f.tick();
    expect(r.mask).toBe(0b10);
    expect(r.bytes[0]).toBe(9);
    expect(f.state).toBe('ready');
  });
});
