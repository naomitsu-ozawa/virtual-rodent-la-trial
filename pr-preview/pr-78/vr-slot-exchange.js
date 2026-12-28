// One GPU slot of the prepared VR data given to another segment. Five segments can be in use and there are four slots; what the data holds per segment (classification, distance field, processing mask: one byte channel each)
// does not depend on the other segments, so the channels of the segment WITHOUT a slot are prepared once (a one-slot job of vr-volume-prep.js) and a change of slots is an exchange of channels: byte-identical to
// preparing the four new slots from the start (unit-tested), without computing anything again. The channels taken out are the next spare. Pure (no DOM, no GL).
// The arrays handed in are never written unless inPlace is set (the copies a worker was given: vr-volume-prep.js, the job 'slot'): the picture and the workers that read the originals go on until the new ones are bound.

// base = {cls: {data, C: 4, chan}, dist: {data, C: 4, chan}, edit: RGBA bytes | null}; slot = the slot that changes; spare = {cls, dist, edit | null}: one byte a voxel; mask = the shown slots after the exchange
// (the alpha of the combined texture). step(count) works on the next voxels and returns true when all are done; then out = {cls, dist, edit, combo, cls4 | null (unchanged)}, old = the spare of the segment taken out.
export function createSlotExchange({ base, slot, spare, mask, inPlace = false }) { // self-contained: also the source of the worker
  const { cls, dist, edit } = base, chan = cls.chan, c = chan[slot];
  if (cls.C !== 4 || dist.C !== 4 || !(c >= 0) || chan.join() !== dist.chan.join()) throw new Error('slot exchange: four stored segments expected');
  const n = cls.data.length / 4, w = a => new Uint32Array(a.buffer, a.byteOffset, n);
  if (spare.cls.length !== n || spare.dist.length !== n) throw new Error('slot exchange: another grid');
  const hasEdit = !!(edit || spare.edit), nCls = inPlace ? cls.data : new Uint8Array(n * 4), nDist = inPlace ? dist.data : new Uint8Array(n * 4), nCombo = new Uint8Array(n * 4), nEdit = !hasEdit ? null : inPlace && edit ? edit : new Uint8Array(n * 4);
  const old = { cls: new Uint8Array(n), dist: new Uint8Array(n), edit: edit ? new Uint8Array(n) : null }, cls4 = c === 3 ? new Uint8Array(n) : null;
  const a = w(cls.data), b = w(dist.data), e = edit ? w(edit) : null, A = w(nCls), B = w(nDist), M = w(nCombo), E = nEdit ? w(nEdit) : null;
  const sh = c * 8, keep = ~(255 << sh), es = slot * 8, ekeep = ~(255 << es);
  let far = 0; for (let s = 0; s < 4; s++) if (!((mask >> s) & 1)) far |= 255 << (chan[s] * 8); // a hidden slot does not lower the alpha
  let i = 0;
  return {
    step(count) {
      const end = Math.min(n, i + count);
      for (; i < end; i++) {
        const v = a[i], d = b[i], nv = (v & keep) | (spare.cls[i] << sh), nd = (d & keep) | (spare.dist[i] << sh), f = nd | far;
        old.cls[i] = v >>> sh; old.dist[i] = d >>> sh; A[i] = nv; B[i] = nd; if (cls4) cls4[i] = spare.cls[i];
        let m = f & 255, x = (f >>> 8) & 255; if (x < m) m = x; x = (f >>> 16) & 255; if (x < m) m = x; x = f >>> 24; if (x < m) m = x;
        M[i] = (nv & 0xffffff) | (m << 24);
        if (E) { const g = e ? e[i] : 0; if (old.edit) old.edit[i] = g >>> es; E[i] = (g & ekeep) | ((spare.edit ? spare.edit[i] : 0) << es); }
      }
      return i >= n;
    },
    out: { cls: { ...cls, data: nCls }, dist: { data: nDist, C: 4, chan: dist.chan }, edit: nEdit, combo: nCombo, cls4 }, old,
  };
}

// one channel of RGBA bytes, in steps
export function createChannelCopy(rgba, channel = 0) {
  const n = rgba.length / 4, out = new Uint8Array(n); let i = 0;
  return { out, step(count) { const end = Math.min(n, i + count); for (; i < end; i++) out[i] = rgba[i * 4 + channel]; return i >= n; } };
}

// the brick occupancy (a nibble a brick, null = no mask-only segment): slot's bit from the spare's bit 0; the taken bit becomes the next spare's
export function exchangeOccupancy(occ, slot, spareOcc) {
  const src = occ || spareOcc; if (!src) return { occ: null, old: null };
  const n = src.length, out = new Uint8Array(n), old = new Uint8Array(n); let any = 0, was = 0;
  for (let i = 0; i < n; i++) { const o = occ ? occ[i] : 0, b = (o >> slot) & 1; was |= old[i] = b; any |= out[i] = (o & ~(1 << slot)) | ((spareOcc ? spareOcc[i] & 1 : 0) << slot); }
  return { occ: any ? out : null, old: was ? old : null };
}
export const exchangeBit = (bits, slot, bit) => (bits & ~(1 << slot)) | ((bit & 1) << slot);

// the lists of the analysis results / child segments with the slot bits of the new slots (maskOf(entry)); segs = the bits per result colour (vr-volume-prep.js buildRegionIndexOf)
export function relistSlots(index, maskOf) {
  if (!index) return index;
  const list = (index.list || []).map(e => ({ ...e, segMask: maskOf(e) | 0 }));
  if (!index.segs) return { ...index, list };
  const segs = index.segs.map(() => 0); for (const e of list) { const k = index.colors.indexOf(e.color); if (k >= 0) segs[k] |= e.segMask; }
  return { ...index, list, segs };
}
