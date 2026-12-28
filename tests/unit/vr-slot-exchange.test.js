import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { createSlotExchange, createChannelCopy, exchangeOccupancy, exchangeBit, relistSlots } from '../../docs/vr-slot-exchange.js';
import { prepRun, prepWorkerSource } from '../../docs/vr-volume-prep.js';

// Showing a segment that has no GPU slot exchanges one channel of the prepared data. The result must be BYTE-IDENTICAL to preparing the four new slots from the start.
const dims = [20, 18, 16], n = dims[0] * dims[1] * dims[2], calib = [1, 0, 0], FIELD = { band: 2, sigma: 1, margin: 2, pad: 3 };
const KEYS = ['bone', 'soft', 'fat', 'lung', 'contrast'];
const range = { bone: [800, 1000], soft: [300, 500], fat: [150, 299], lung: [0, 149], contrast: [501, 799] };
const src = () => { const a = new Uint8Array(n * 2); let r = 12345; for (let i = 0; i < n; i++) { r = (r * 1103515245 + 12345) & 0x7fffffff; const x = i % dims[0], y = ((i / dims[0]) | 0) % dims[1], v = Math.min(1000, ((x >> 2) * 190 + (y >> 2) * 70 + (r % 60)) % 1001); a[i * 2] = v & 255; a[i * 2 + 1] = v >> 8; } return a; };
const boxRuns = (x0, x1, y0, y1, z0, z1) => Array.from({ length: dims[2] }, (_, z) => { const o = []; if (z >= z0 && z < z1) for (let y = y0; y < y1; y++) o.push(y * dims[0] + x0, y * dims[0] + x1); return Uint32Array.from(o); });
const run = (order, mask, descs = []) => {
  let out = null; const state = Object.fromEntries(KEYS.map(k => [k, { active: true, enabled: true, min: range[k][0], max: range[k][1] }]));
  prepRun({ t: 'cls', id: 1, src: src().buffer, dims, calib, editDescs: descs.filter(d => order.includes(d.key)).map(({ key, ...d }) => ({ si: order.indexOf(key), ...d })), editSourceDims: dims, regionItems: [], childItems: [], order, state,
    brickDimsFull: dims.map(d => Math.ceil(d / 8)), brickDimsHalf: null, mask, maskField: FIELD, maskMemo: [] }, m => { if (m.t !== 'progress') out = m; });
  expect(out.t).toBe('cls'); return out;
};
const all = ex => { while (!ex.step(777)); return ex; };
const ch0 = rgba => { if (!rgba) return null; const c = createChannelCopy(rgba); while (!c.step(1000)); return c.out; };
const same = (a, b, what) => { expect(!!a, what).toBe(!!b); if (a) { expect(a.length, what).toBe(b.length); let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++; expect(d, what).toBe(0); } };

// the job as the worker runs it: from the functions' texts alone (a name left out of the list would throw here)
const text = prepWorkerSource().replace(/\(0,\s*__vite_ssr_import_\d+__\.(\w+)\)/g, '$1').replace(/__vite_ssr_import_\d+__\./g, '');
const job = new Function('self', text + ';return prepRun;')({});
describe('vr-slot-exchange', () => {
  const sets = { 'value ranges only': [], 'processing masks': [
    { key: 'soft', mode: 'exclude', maskOnly: false, runs: boxRuns(3, 11, 2, 12, 2, 12) }, { key: 'fat', mode: 'keep', maskOnly: false, runs: boxRuns(1, 17, 1, 15, 1, 14) }, { key: 'contrast', mode: 'keep', maskOnly: true, runs: boxRuns(5, 14, 4, 13, 3, 11) }] };
  for (const [name, descs] of Object.entries(sets)) for (const missing of KEYS) it(`${name}: ${missing} takes each slot in turn`, () => {
    const order = KEYS.filter(k => k !== missing), base = run(order, 15, descs), one = run([missing], -1, descs);
    expect(base.cls.C).toBe(4); expect(one.cls.C).toBe(1);
    const spare = { cls: one.cls.data, dist: one.dist.data, edit: ch0(one.edit.data) };
    for (let slot = 0; slot < 4; slot++) for (const mask of [15, 1 << slot, 15 & ~(1 << ((slot + 1) & 3))]) {
      const next = order.slice(); next[slot] = missing; const ref = run(next, mask, descs), before = base.cls.data.slice();
      const ex = all(createSlotExchange({ base: { cls: base.cls, dist: base.dist, edit: base.edit.data }, slot, spare, mask }));
      same(ex.out.cls.data, ref.cls.data, 'cls'); same(ex.out.dist.data, ref.dist.data, 'dist'); same(ex.out.combo, ref.combo, 'combo'); same(ex.out.cls4 || base.cls4, ref.cls4, 'cls4');
      if (ref.edit.data) same(ex.out.edit, ref.edit.data, 'edit'); else if (ex.out.edit) expect(ex.out.edit.every(v => v === 0)).toBe(true);
      expect(exchangeBit(base.edit.active, slot, one.edit.active & 1)).toBe(ref.edit.active); expect(exchangeBit(base.edit.maskOnly, slot, one.edit.maskOnly & 1)).toBe(ref.edit.maskOnly);
      const o = exchangeOccupancy(base.occFull, slot, one.occFull); same(o.occ, ref.occFull, 'occupancy');
      same(base.cls.data, before, 'the arrays handed in are not written');
      // the worker's job (in place, on copies) gives the same bytes
      let w = null; const cp = x => x ? x.slice() : null;
      job({ t: 'slot', id: 3, slot, mask, base: { cls: { ...base.cls, data: cp(base.cls.data) }, dist: { ...base.dist, data: cp(base.dist.data) }, edit: cp(base.edit.data) }, spare: { cls: cp(spare.cls), dist: cp(spare.dist), edit: cp(spare.edit) } }, m => { w = m; });
      expect(w.t).toBe('slot'); for (const k of ['cls', 'dist']) { same(w.out[k].data, ex.out[k].data, 'job ' + k); same(w.old[k], ex.old[k], 'job old ' + k); } for (const k of ['combo', 'edit', 'cls4']) same(w.out[k], ex.out[k], 'job ' + k); same(w.old.edit, ex.old.edit, 'job old edit');
      // and back: the channels taken out give the first picture again
      const back = all(createSlotExchange({ base: { cls: ex.out.cls, dist: ex.out.dist, edit: ex.out.edit }, slot, spare: ex.old, mask: 15 }));
      same(back.out.cls.data, base.cls.data, 'back cls'); same(back.out.dist.data, base.dist.data, 'back dist'); same(back.out.combo, base.combo, 'back combo'); if (base.edit.data) same(back.out.edit, base.edit.data, 'back edit');
      same(exchangeOccupancy(o.occ, slot, o.old).occ, base.occFull, 'back occupancy');
    }
  });
  it('refuses data that is not four stored segments, or another grid', () => {
    const c = { data: new Uint8Array(8), C: 1, chan: [0, -1, -1, -1] }, s = { cls: new Uint8Array(8), dist: new Uint8Array(8), edit: null };
    expect(() => createSlotExchange({ base: { cls: c, dist: c, edit: null }, slot: 0, spare: s, mask: 1 })).toThrow();
    const d = { data: new Uint8Array(16), C: 4, chan: [0, 1, 2, 3] }; expect(() => createSlotExchange({ base: { cls: d, dist: d, edit: null }, slot: 0, spare: s, mask: 1 })).toThrow();
  });
  it('rewrites the slot bits of the results and the child segments, not the lists handed in', () => {
    const r = { colors: [7, 9], segs: [1, 2], list: [{ color: 7, segMask: 1, rid: 'a' }, { color: 9, segMask: 2, rid: 'b' }, { color: 7, segMask: 0, rid: 'c' }], rg: 1 }, m = { a: 0, b: 2, c: 8 };
    const q = relistSlots(r, e => m[e.rid]);
    expect(q.list.map(e => e.segMask)).toEqual([0, 2, 8]); expect(q.segs).toEqual([8, 2]); expect(q.rg).toBe(1); expect(r.segs).toEqual([1, 2]); expect(r.list[0].segMask).toBe(1);
    expect(relistSlots(null, () => 1)).toBe(null); expect(relistSlots({ list: [{ key: 'k', segMask: 1 }] }, () => undefined)).toEqual({ list: [{ key: 'k', segMask: 0 }] });
  });
});

describe('the exchange inside the session (vr-view.js bindSlots)', () => {
  const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8'), a = src.indexOf('const bindSlots='), bind = src.slice(a, src.indexOf('const q of [...parts]', a));
  it('the marks of the replaced combined texture are cleared: the new bytes are recorded when a rebuild writes them, so the next start does not reuse them', () => {
    expect(a).toBeGreaterThan(0);
    expect(bind).toContain('t.comboWriteStarted=t.comboSaveMarked=false');
    expect(bind.indexOf('t.comboWriteStarted=')).toBeLessThan(bind.indexOf('t.combo=tx.combo'));
  });
  it('a closed histogram board does not keep the arrays of the old slots', () => {
    expect(bind).toContain('histRegCache=null;if(hist.isOpen)histForce();else{histFor=null;labelHist.reset()}');
  });
});
