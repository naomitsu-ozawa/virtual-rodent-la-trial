import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createSegCutField, segCutFieldUse } from '../../docs/vr-segcut-field.js';
import { comboWorkerMain } from '../../docs/vr-combo-rebuild.js';

// The cut-side field's worker answers are taken only when they are the answer to the build THIS manager posted (its id, its token, its worker generation) and have the
// format (R8 / RG8 / RGBA8) and the byte counts of its form. A previous manager's answer (the worker is shared, the job ids restart at 1) is dropped.
const dims = [2, 2, 2], n = 8, C = 4;
const mkData = () => { const data = new Uint8Array(n * C); for (let i = 0; i < n; i++) data[i * C + 3] = 100 + i; return { cls: { data, C }, dist: { data: new Uint8Array(n * C), C } }; };

// the real worker code, in this thread: what a manager posts is run at once, its answers wait in `answers` until they are delivered (as the host does, to the manager of the moment)
function localWorker() {
  let handler = null; const answers = [], posts = [];
  comboWorkerMain(new Proxy({}, { set: (_t, _k, v) => { handler = v; return true; }, get: (_t, k) => (k === 'postMessage' ? m => answers.push(m) : undefined) }));
  const port = { gen: 1, ready: () => true, post: m => { posts.push(m); handler({ data: m }); return true; } };
  return { port, answers, posts };
}
const make = (w, pairSlot) => createSegCutField({ ...mkData(), chan: [0, 1, 2, 3], slot: 0, pairSlot, dims, port: w.port, now: () => 0, budgetMs: 1 });
const drive = (f, w, builds) => { for (let k = 0; k < 30 && w.posts.filter(m => m.t === 'scbuild').length < builds; k++) f.tick(); };

describe('a stale worker answer is not taken as the new result', () => {
  it('the previous manager\'s job #1 (RG8, 16 bytes) is dropped by the next manager (RGBA8, 32 bytes): before and after its own build is posted', () => {
    const w = localWorker();
    const one = make(w, -1);
    one.request(0b1111); drive(one, w, 1);
    const stale = w.answers.find(m => m.t === 'scfield');
    expect(stale.id).toBe(1);
    expect(stale.pack.byteLength).toBe(n * 2);
    const two = make(w, 1);
    expect(two.pair).toBe(1);
    two.request(0b1111);
    two.answer(stale); // before the new manager has posted anything
    expect(two.tick()).toBe(null);
    expect(two.state).not.toBe('ready');
    drive(two, w, 2);
    expect(w.posts.filter(m => m.t === 'scbuild')[1].id).toBe(1); // the new manager's own job has the same id
    two.answer(stale); // after: the same id is now in flight
    expect(two.tick()).toBe(null);
    expect(two.state).toBe('building');
    const own = w.answers.filter(m => m.t === 'scfield')[1];
    expect(own.pack.byteLength).toBe(n * 4);
    two.answer(own);
    const r = two.tick();
    expect(r.pack.length).toBe(n * 4);
    expect(r.bytes.length).toBe(n);
    expect(r.fmt).toBe('rgba8');
  });
  it('a stale answer does not free the new manager\'s worker slot (the next request waits for its own answer)', () => {
    const w = localWorker();
    const one = make(w, -1);
    one.request(0b1111); drive(one, w, 1);
    const stale = w.answers.find(m => m.t === 'scfield');
    const two = make(w, 1);
    two.request(0b1111); drive(two, w, 2);
    two.request(0b0111);
    two.answer(stale);
    for (let k = 0; k < 5; k++) two.tick();
    expect(w.posts.filter(m => m.t === 'scbuild').length).toBe(2); // the second request of `two` is not posted while its first build is unanswered
  });
  it('the same manager and id but another worker generation, a wrong format or wrong byte counts: dropped / refused', () => {
    const w = localWorker();
    const f = make(w, -1);
    f.request(0b1111); drive(f, w, 1);
    const ok = w.answers.find(m => m.t === 'scfield');
    f.answer(ok, 2); // from a worker that is not the one the build was posted to
    expect(f.tick()).toBe(null);
    expect(f.state).toBe('building');
    f.answer({ ...ok, fmt: 'rgba8' }); // an answer to this build that is not of this manager's form: refused (the field is not built)
    expect(f.tick()).toBe(null);
    expect(f.state).toBe('error');
    const g = make(w, -1);
    g.request(0b1111); drive(g, w, 2);
    g.answer({ ...ok, id: w.posts.filter(m => m.t === 'scbuild')[1].id, tok: w.posts.filter(m => m.t === 'scbuild')[1].tok, pack: new Uint8Array(n * 4).buffer });
    expect(g.tick()).toBe(null);
    expect(g.state).toBe('error');
  });
  it('R8 (three stored segments): fmt r8, no pack; a pack that arrives is refused', () => {
    const w = localWorker();
    const f = createSegCutField({ ...mkData(), chan: [0, 1, 2, -1], slot: 0, dims, port: w.port, now: () => 0, budgetMs: 1 });
    f.request(0b0111); drive(f, w, 1);
    const ok = w.answers.find(m => m.t === 'scfield');
    expect(ok.pack).toBe(null);
    f.answer(ok);
    expect(f.tick().fmt).toBe('r8');
  });
});

describe('the pair form builds the overlap seeds from the class bytes (the ins feed)', () => {
  const build = inside => {
    const w = localWorker(), d6 = [6, 1, 1], m = 6, data = new Uint8Array(m * 4), dist = new Uint8Array(m * 4).fill(200);
    for (const [s, vs] of Object.entries(inside)) for (const v of vs) data[v * 4 + +s] = 255;
    const f = createSegCutField({ cls: { data, C: 4 }, dist: { data: dist, C: 4 }, chan: [0, 1, 2, 3], slot: 0, pairSlot: 1, dims: d6, port: w.port, now: () => 0, budgetMs: 1 });
    f.request(0b1111); drive(f, w, 1);
    f.answer(w.answers.find(x => x.t === 'scfield'));
    return f.tick();
  };
  it('a voxel inside a target and another shown slot pulls the field to 0 around it; one tissue a voxel leaves the others\' distance', () => {
    const lap = build({ 0: [1, 2, 3], 2: [2, 3, 4] }), none = build({ 0: [1, 2, 3], 2: [4, 5] });
    expect(lap.fmt).toBe('rgba8');
    expect([2, 3].map(i => lap.pack[i * 4 + 2])).toEqual([0, 0]); // the both-cut plane
    expect([0, 1, 2].map(i => none.pack[i * 4 + 2])).toEqual([200, 200, 200]);
  });
});

describe('segCutFieldUse: the packed field is read only when it and its program are both there', () => {
  const grid = [];
  for (const tag of [-1, null, undefined, 0, 1, 2]) for (const cls4On of [false, true]) for (const dual of [false, true]) for (const cls4Ok of [false, true]) grid.push({ tag, cls4On, dual, cls4Ok });
  it('a four-segment program binds the RG8 field (one target) or the RGBA8 field (pair form) with the packed read, only for cls4Tex the field was made from', () => {
    expect(segCutFieldUse({ tag: 1, cls4On: true, dual: false, cls4Ok: true })).toEqual({ bind: true, packed: 1 });
    expect(segCutFieldUse({ tag: 2, cls4On: true, dual: true, cls4Ok: true })).toEqual({ bind: true, packed: 1 });
    expect(segCutFieldUse({ tag: 0, cls4On: false, dual: false, cls4Ok: false })).toEqual({ bind: true, packed: 0 }); // three segments: the R8 field, no fourth segment
  });
  it('every other combination binds nothing and reads the fourth segment from cls4Tex (packed 0)', () => {
    let others = 0;
    for (const g of grid) {
      const r = segCutFieldUse(g), match = g.tag === (g.cls4On ? (g.dual ? 2 : 1) : 0) && (!g.cls4On || g.cls4Ok);
      if (match) continue;
      others++;
      expect(r, JSON.stringify(g)).toEqual({ bind: false, packed: 0 });
    }
    expect(others).toBeGreaterThan(30);
  });
  it('a field that was not built for what is drawn now (fresh false) binds nothing, whatever its form: the fourth segment from cls4Tex, no jump', () => {
    for (const g of grid) expect(segCutFieldUse({ ...g, fresh: false }), JSON.stringify(g)).toEqual({ bind: false, packed: 0 });
    expect(segCutFieldUse({ tag: 2, cls4On: true, dual: true, cls4Ok: true, fresh: true })).toEqual({ bind: true, packed: 1 });
  });
  it('the packed read never goes with a field that is not bound', () => { for (const g of grid) { const r = segCutFieldUse(g); expect(r.packed === 1 && !r.bind).toBe(false); } });
});

describe('the shader and the host use that rule (source check)', () => {
  const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
  it('both programs\' sampled steps read the fourth segment from the packed field only when segCutPk is set, else from cls4Tex; the host sets it from segCutFieldUse', () => {
    expect(src.split('if(scF&&segCutPk>0)q.a=c4p;else q.a=texture(cls4Tex,').length - 1).toBe(2);
    expect(src.includes('if(scF)q.a=c4p')).toBe(false);
    expect(src).toContain('segCutFieldUse({tag:');
    expect(src).toContain('u.segCutPk.value=use.packed');
    expect(src).toContain('fresh:!!scS.tex&&segCutFieldFresh(scS.tex.userData.built,{src:curSrc,mask:curOther})');
    expect(src).toContain('tex.userData.built={src:scS.src,mask:r.mask}');
  });
});
