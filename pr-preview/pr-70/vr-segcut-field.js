// PROTOTYPE (selective section, try-out on the headset): the cut side's distance field of the VRL_SEGCUT shader (vr-view.js), built off the frame in the combined-texture
// rebuild worker (vr-combo-rebuild.js: the same worker, its segCutPort; no worker of its own).
//
// One slot (the cut slot: soft) is cut by one plane, its child segments and every other slot are kept. On the cut side of the plane the shader takes the jump distance from this
// field (R8, one byte a voxel, on the classification grid) instead of the combined alpha:
//   field = min( distance field of P , the distance bytes of every OTHER shown slot )
//   P = the cut slot's voxels that are kept (a child segment there: the child index's hide byte G != 0) + the air voxels beside its cut voxels (vr-hide-field.js hiddenClassBytes with
//       entry 0 of the index = the slot's own voxels hidden on it; the same field as tools/vr-step-count.mjs --section measured).
// The field depends on the cut slot, the shown set of the other slots and the child index only: moving the plane never rebuilds it.
// Without a child index the other presets that have a section of their own get a field of the same kind (segCutMultiBytes: the minimum over every shown slot but that one), as further channels of the same bytes.
//
// createSegCutField: the worker gets its inputs once (one slab of at most slabBytes at a time, extracted from the interleaved bytes on the main thread within budgetMs a tick), keeps
// them, and answers a build with the field (transferred) and the time it took. A newer request drops the answer of an older one; one build at a time is on the worker (the newest request is posted once the one running answers). No worker (or a failed one): state 'error', nothing
// is built on the main thread (the shader then never cuts). Pure (no DOM / GL; the port is injected); unit-tested (tests/unit/vr-segcut-field.test.js).
import { euclideanDistanceBytes } from './distance-field.js?v=20261217-build876';
import { hiddenClassBytes } from './vr-hide-field.js?v=20261217-build876';

// the field bytes. soft: Uint8Array(n) the cut slot's class bytes (>= 128 inside), kids: Uint8Array(n) the child index's hide byte (G) or null (no child: every voxel of the slot is cut),
// dists: [Uint8Array(n)] the distance bytes of the other shown slots, dims [w, h, d]. keep: an object the caller holds for the same soft / kids (or null): keep.pd = the distance field of P, made once and reused by the
// next calls (only the min over dists is made again). Without kids P is empty (every voxel of the slot is hidden, its dilation lands on hidden voxels only) and its distance field is 255 everywhere: no pass is made then.
// Self-contained apart from hiddenClassBytes / euclideanDistanceBytes / morph3 (part of the worker's source). The bytes returned are a new array (transferable).
export function segCutFieldBytes(soft, kids, dists, dims, keep = null) {
  const n = dims[0] * dims[1] * dims[2];
  let out;
  if (kids) {
    let pd = keep && keep.pd && keep.pd.length === n ? keep.pd : null;
    if (!pd) {
      const bits = new Uint8Array(256); bits[0] = 1; // entry 0 (no child) hidden on slot 0 of the one-channel view below
      const P = hiddenClassBytes({ data: soft, C: 1 }, 0, dims, [{ ids: kids, bits }], 0, new Uint8Array(n));
      pd = euclideanDistanceBytes(P, dims, null);
      if (keep) keep.pd = pd;
    }
    out = keep ? pd.slice() : pd;
  } else out = new Uint8Array(n).fill(255);
  for (const d of dists) for (let i = 0; i < n; i++) if (d[i] < out[i]) out[i] = d[i];
  return out;
}

// Several cut slots, no child index (every voxel of a cut slot is cut: P is empty): one field per slot X, each the minimum of the distance bytes of every shown slot but X (the same bytes the one-slot field above takes without kids).
// groups[k] = [Uint8Array(n)] the distance bytes the field of channel k takes the minimum of (empty: 255 everywhere), at most 4 channels. out = the fields interleaved: one byte a voxel for one channel, otherwise
// 2 channels -> stride 2, 3 or 4 channels -> stride 4 (a channel that is not used stays 0: no jump); pri = channel 0 alone, one byte a voxel (null with one channel: out is that byte array already).
// Self-contained (part of the worker's source). Both arrays are new (transferable).
export function segCutMultiBytes(groups, dims) {
  const n = dims[0] * dims[1] * dims[2], K = groups.length, stride = K <= 1 ? 1 : K === 2 ? 2 : 4;
  const out = new Uint8Array(n * stride);
  let pri = null;
  for (let k = 0; k < K; k++) {
    const g = groups[k];
    if (stride === 1) { out.fill(255); for (const d of g) for (let i = 0; i < n; i++) if (d[i] < out[i]) out[i] = d[i]; break; }
    if (k === 0) { // channel 0 is made as a plain array (the creep-skip bits of the main slot read it), then spread into the interleaved bytes
      pri = new Uint8Array(n).fill(255);
      for (const d of g) for (let i = 0; i < n; i++) if (d[i] < pri[i]) pri[i] = d[i];
      for (let i = 0, o = 0; i < n; i++, o += stride) out[o] = pri[i];
    } else {
      for (let i = 0, o = k; i < n; i++, o += stride) out[o] = 255;
      for (const d of g) for (let i = 0, o = k; i < n; i++, o += stride) if (d[i] < out[o]) out[o] = d[i];
    }
  }
  return { out, pri };
}

// The host's decisions about the bound field texture (vr-view.js segCutTick), pure so that they are unit-tested.
// base = what makes a field valid for the frame (the manager generation and the shown set of the other slots); fields = the slots that should have a channel (main slot first); the key adds the slots to the base.
// tex = {base, layout} of the texture in use (null: none), want = the key of the request last made.
export const segCutFieldKey = (base, fields) => base + '|' + fields.join('');
// a texture built for this base that lacks a channel for a slot with a plane is still drawn with (that slot has no field: read as before), so only the base decides whether it is usable
export const segCutTexUsable = (tex, base) => !!tex && tex.base === base;
export const segCutHasChannels = (tex, base, fields) => segCutTexUsable(tex, base) && fields.every(x => tex.layout.includes(x));
// a new build is asked for when the texture in use lacks a field (a stale shown set or a missing channel) and that key is not the one already asked for
export const segCutNeedsRequest = ({ tex, want, base, fields }) => !segCutHasChannels(tex, base, fields) && segCutFieldKey(base, fields) !== want;
// an answer is taken only for the shown set of this frame: one for an earlier set (asked for before the set changed back to one the texture in use already has) is dropped, as a newer request dropped it before
export const segCutAcceptAnswer = (answerBase, base) => answerBase === base;
// what the 断面 tab says about the field: 'ok' (a texture for this shown set is bound: drawn with), 'failed' (the build failed and there is none for this shown set), 'preparing' (otherwise). A failed build that only wanted more channels leaves the usable texture drawing
export const segCutFieldPhase = ({ error, usable }) => usable ? 'ok' : error ? 'failed' : 'preparing';

// cls: {data, C} (the classification bytes), dist: {data, C} (their distance bytes), chan: cls.chan (slot -> stored channel), slot: the cut slot, kidsRg: the child index (RG bytes, G = the
// hide index; n bytes = one byte a voxel) or null, dims. port: {ready() -> false without a worker (makes it when there is none), post(msg, transfer) -> false without a worker, gen: the worker's generation (a new worker = the inputs are sent again)}; the
// worker's answers ({t: 'scfield' | 'scerror', id, ...}) come back through answer(m). request(mask, slots) asks for the field of the shown set `mask` (the cut slot's bit is ignored); tick() once a
// frame -> the finished {bytes, pri, layout, mask, workerMs, totalMs} once (else null). state: 'idle' | 'feeding' | 'building' | 'ready' | 'error'.
// slots (no child index only): further slots, besides `slot`, that get a field of their own in the same bytes (segCutMultiBytes: the minimum over the shown set `mask` and `slot` but that slot). layout = [slot, ...those]: the channel of
// each field in `bytes` (1 channel: one byte a voxel, 2: stride 2, 3 or 4: stride 4); pri = channel 0 alone (null with one channel: bytes is that field). One slot / a child index: the bytes of the one field, as before.
export function createSegCutField({ cls, dist, chan, slot, kidsRg = null, dims, port, now = () => performance.now(), budgetMs = 2, slabBytes = 1 << 20 }) {
  const n = dims[0] * dims[1] * dims[2], chans = [];
  for (let s = 0; s < 4; s++) if (s !== slot && chan[s] >= 0) chans.push(s);
  const kidStride = kidsRg && kidsRg.length === n * 2 ? 2 : kidsRg && kidsRg.length === n ? 1 : 0, kidOff = kidStride === 2 ? 1 : 0;
  // what the worker is sent: [name, source bytes, stride, offset]
  const feed = [['soft', cls.data, cls.C, chan[slot]], ...(kidStride ? [['kids', kidsRg, kidStride, kidOff]] : []), ...chans.map(s => ['d' + chan[s], dist.data, dist.C, chan[s]])];
  let gen = -1, fi = 0, at = 0, seq = 0, job = null, state = 'idle', result = null, inflight = 0, primFed = false; // primFed: the main slot's own distance bytes were added to the feed (a request with more slots needs them); inflight: the id of the scbuild posted and not answered yet (the next one waits for its answer)
  const fail = () => { state = 'error'; job = null; inflight = 0; };
  const post = (msg, tr) => { if (!port.post(msg, tr)) { fail(); return false; } return true; };
  // one slab of the inputs (copied out of the interleaved bytes), transferred
  const sendSlab = () => {
    if (fi >= feed.length) return true;
    const [name, src, stride, off] = feed[fi], end = Math.min(n, at + slabBytes), b = new Uint8Array(end - at);
    if (stride === 1) b.set(src.subarray(at, end)); else for (let i = at, o = 0; i < end; i++, o++) b[o] = src[i * stride + off];
    if (!post({ t: 'scslab', name, at, buf: b.buffer }, [b.buffer])) return false;
    at = end; if (at >= n) { fi++; at = 0; }
    return fi >= feed.length;
  };
  const maskChans = mask => chans.filter(s => (mask >> s) & 1).map(s => chan[s]);
  const slotChans = mask => [0, 1, 2, 3].filter(s => chan[s] >= 0 && ((mask >> s) & 1)).map(s => chan[s]);
  return {
    get state() { return state; },
    get kids() { return kidStride > 0; },
    get fed() { return feed.length ? (fi + at / n) / feed.length : 1; },
    answer(m) {
      if (!m) return;
      if (m.id === inflight) inflight = 0; // an older one's answer frees the worker too (dropped below); the newest request is then posted by tick
      if (!job || m.id !== job.id) return;
      if (m.t === 'scfield') { result = { bytes: new Uint8Array(m.buf), pri: m.pri ? new Uint8Array(m.pri) : null, layout: job.slots, mask: job.mask, workerMs: m.ms, totalMs: now() - job.t0 }; job = null; state = 'ready'; }
      else if (m.t === 'scerror') fail();
    },
    request(mask, slots = null) {
      if (state === 'error') return;
      // the further slots: distinct, not the main slot, with a stored channel, at most 4 fields in all; none with a child index (its field is the one of P)
      const more = kidStride || !slots ? [] : slots.filter((s, i) => s !== slot && s >= 0 && s < 4 && chan[s] >= 0 && slots.indexOf(s) === i).slice(0, 3);
      if (more.length && !primFed) { feed.push(['d' + chan[slot], dist.data, dist.C, chan[slot]]); primFed = true; } // the field of another slot takes the main slot's distance bytes too (sent after the others)
      job = { id: ++seq, mask, slots: [slot, ...more], t0: now(), posted: false }; result = null; state = fi >= feed.length && gen === port.gen ? 'building' : 'feeding';
    },
    tick() {
      if (result) { const r = result; result = null; return r; }
      if (state === 'error' || !job) return null;
      if (!port.ready()) { fail(); return null; } // makes the worker when there is none yet
      if (gen !== port.gen) { // a new worker (the first one, or the combined-texture rebuild replaced a failed one): everything is sent to it again
        gen = port.gen; fi = 0; at = 0; job.posted = false; inflight = 0; state = 'feeding';
        if (!post({ t: 'scinit', n, dims: Array.from(dims) })) return null;
      }
      if (job.posted || inflight) return null; // a build still running on the worker: only the newest request is posted, once it answers
      const t0 = now(); let done = false;
      do done = sendSlab(); while (!done && state !== 'error' && now() - t0 < budgetMs);
      const msg = { t: 'scbuild', id: job.id, kids: kidStride > 0, chans: maskChans(job.mask) };
      if (job.slots.length > 1) msg.groups = job.slots.map((s, k) => k === 0 ? slotChans(job.mask & ~(1 << slot)) : slotChans((job.mask | (1 << slot)) & ~(1 << s))); // the stored channels each field takes the minimum of
      if (done && post(msg)) { state = 'building'; job.posted = true; inflight = job.id; }
      return null;
    },
    dispose() { job = null; result = null; state = 'error'; inflight = 0; },
  };
}
