// PROTOTYPE (selective section, try-out on the headset): the cut side's distance field of the VRL_SEGCUT shader (vr-view.js), built off the frame in the combined-texture
// rebuild worker (vr-combo-rebuild.js: the same worker, its segCutPort; no worker of its own).
//
// One slot (the cut slot: soft) is cut by one plane, its child segments and every other slot are kept. On the cut side of the plane the shader takes the jump distance from this
// field (R8, one byte a voxel, on the classification grid) instead of the combined alpha:
//   field = min( distance field of P , the distance bytes of every OTHER shown slot )
//   P = the cut slot's voxels that are kept (a child segment there: the child index's hide byte G != 0) + the air voxels beside its cut voxels (vr-hide-field.js hiddenClassBytes with
//       entry 0 of the index = the slot's own voxels hidden on it; the same field as tools/vr-step-count.mjs --section measured).
// The field depends on the cut slot, the shown set of the other slots and the child index only: moving the plane never rebuilds it.
//
// createSegCutField: the worker gets its inputs once (one slab of at most slabBytes at a time, extracted from the interleaved bytes on the main thread within budgetMs a tick), keeps
// them, and answers a build with the field (transferred) and the time it took. A newer request drops the answer of an older one; one build at a time is on the worker (the newest request is posted once the one running answers). No worker (or a failed one): state 'error', nothing
// is built on the main thread (the shader then never cuts). Pure (no DOM / GL; the port is injected); unit-tested (tests/unit/vr-segcut-field.test.js).
import { euclideanDistanceBytes } from './distance-field.js?v=20261215-build877';
import { hiddenClassBytes } from './vr-hide-field.js?v=20261215-build877';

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

// The RG8 form of the field for four stored segments (VRL_CLS4): out[2i] = c4[i] (the fourth segment's class byte, what cls4Tex holds), out[2i+1] = field[i]. The shader then reads the
// cut side's jump distance (G) and, on a sampled step, the fourth segment's byte (R) with one fetch. A new array (transferable). Self-contained (part of the worker's source).
export function packSegCutField(field, c4) {
  const n = field.length, out = new Uint8Array(n * 2);
  for (let i = 0, o = 0; i < n; i++, o += 2) { out[o] = c4[i]; out[o + 1] = field[i]; }
  return out;
}

// The RGBA8 form of the field for a data set with child segments and three stored segments or fewer (VRL_CHILDREN without VRL_CLS4): out[4i..4i+2] = the class bytes of stored channels 0..2 (what the combined texture's
// RGB holds: a channel no slot uses is 0), out[4i+3] = field[i]. The shader's cut side then reads the jump distance (A) and, on a sampled step, the class bytes (RGB) with one fetch instead of two (the field's, then clsTex's).
// c0 / c1 / c2: the class bytes of the channel (n bytes) or null (0). A new array (transferable). Self-contained (part of the worker's source).
export function packSegCutCls(field, c0, c1, c2) {
  const n = field.length, out = new Uint8Array(n * 4);
  for (let i = 0, o = 0; i < n; i++, o += 4) { out[o] = c0 ? c0[i] : 0; out[o + 1] = c1 ? c1[i] : 0; out[o + 2] = c2 ? c2[i] : 0; out[o + 3] = field[i]; }
  return out;
}

// The field of a section on a CHILD segment (the cut child's voxels are not hit candidates on the plane's cut side, the parent's other voxels, the other children and every other slot are):
//   field = min over the shown slots s of d_s, d_s = the distance field of P_s when slot s holds voxels of the child (P_s: the slot's voxels without the child's, + the air voxels beside them, vr-hide-field.js
//   hiddenClassBytes with the child's entry hidden), else the ordinary distance bytes of the slot.
// The ordinary field (the combined alpha) is the distance to the slot's surface: inside the cut child it jumps over the neighbouring child's surface, which is a hit there once the child is cut.
// softs: [[name, class bytes of a shown slot that holds voxels of the child]], kids: the child index's hide byte (G) per voxel, kidId: the child's index, dists: the distance bytes of the other shown slots, dims [w, h, d].
// keep: an object the caller holds for the same softs / kids / kidId (or null): keep.pk[name] = the distance field of P_s, made once and reused (only the min is made again). A new array (transferable).
// Self-contained apart from hiddenClassBytes / euclideanDistanceBytes / morph3 (part of the worker's source).
export function segCutKidFieldBytes(softs, kids, kidId, dists, dims, keep = null) {
  const n = dims[0] * dims[1] * dims[2], out = new Uint8Array(n).fill(255), bits = new Uint8Array(256);
  bits[kidId] = 1; // the child's voxels are hidden on the one-channel view (entry 0, the parent's own voxels, stays kept)
  for (let k = 0; k < softs.length; k++) {
    const name = softs[k][0];
    let pd = keep && keep.pk && keep.pk[name] && keep.pk[name].length === n ? keep.pk[name] : null;
    if (!pd) {
      const P = hiddenClassBytes({ data: softs[k][1], C: 1 }, 0, dims, [{ ids: kids, bits }], 0, new Uint8Array(n));
      pd = euclideanDistanceBytes(P, dims, null);
      if (keep) { if (!keep.pk) keep.pk = {}; keep.pk[name] = pd; }
    }
    for (let i = 0; i < n; i++) if (pd[i] < out[i]) out[i] = pd[i];
  }
  for (const d of dists) for (let i = 0; i < n; i++) if (d[i] < out[i]) out[i] = d[i];
  return out;
}

// Two separate targets A and B (VRL_SEGCUT_DUAL, four stored segments): the field texture is RGBA8, one texel = four bytes,
//   R = the field where A is cut and B kept  = min(d of every shown slot but A)   (B's distance included)
//   G = the field where B is cut and A kept  = min(d of every shown slot but B)   (A's distance included)
//   B = the field where both are cut         = min(d of every shown slot but A and B) (255 with none)
//   A = the fourth segment's class byte (what cls4Tex holds)
// others: the distance bytes of the shown slots other than A and B. Returns {bytes: the R plane as one byte a voxel (the cut-side creep bits are built from it as from the one-target field), pack: the RGBA8 bytes}.
// A new pair of arrays (transferable). Self-contained (part of the worker's source).
export function segCutFieldPair(dA, dB, others, c4, ov = null) {
  const n = dA.length, k = others.length, bytes = new Uint8Array(n), pack = new Uint8Array(n * 4);
  for (let i = 0, o = 0; i < n; i++, o += 4) {
    let m = ov ? ov[i] : 255; // ov: the distance field of the overlap voxels (segCutOverlapBytes), or null (no voxel is in two shown slots)
    for (let j = 0; j < k; j++) { const v = others[j][i]; if (v < m) m = v; }
    const a = dB[i] < m ? dB[i] : m, b = dA[i] < m ? dA[i] : m;
    bytes[i] = a; pack[o] = a; pack[o + 1] = b; pack[o + 2] = m; pack[o + 3] = c4[i];
  }
  return { bytes, pack };
}

// Overlap voxels of the pair form: a voxel inside a target (A or B) and inside another shown slot (the other target or any other shown slot) at once. The shader shows the first slot inside by its slot order and a cut
// target's voxel is not a hit, so leaving the cut slot inside the other one starts a hit there although no surface of the other slot is near: those voxels count as seeds of the field (their boundary, the distance field of the set).
// ins: one byte a voxel, bit c = stored channel c is inside (class byte >= 128); aBit / bBit: the bits of the two targets' channels, shown: the bits of every shown stored channel (the targets' too), dims [w, h, d].
// Returns the distance bytes of the overlap set, or null when no voxel overlaps (the usual data: nothing is built). Self-contained apart from euclideanDistanceBytes (part of the worker's source).
export function segCutOverlapBytes(ins, aBit, bBit, shown, dims) {
  const n = ins.length, tb = aBit | bBit;
  let any = false;
  const set = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const v = ins[i] & shown;
    if ((v & tb) && (v & (v - 1))) { set[i] = 1; any = true; } // inside a target and in at least one more shown slot
  }
  return any ? euclideanDistanceBytes(set, dims, null) : null;
}

// The two targets of the pair form: slots = the target slot of each dedicated section (any number of sections; -1 / not a slot of this data = no slot), vis = the slots drawn now (bit s), chan = cls.chan.
// The shown targets are the distinct slots among them that are drawn and stored; exactly two of them -> {a: the first (the one the one-target field would take), b: the other}, else null (one target, a shared
// interval, or three and more keep the one-target rule). A section whose target is not drawn cuts nothing that is drawn and is left out.
export function segCutPairSlots(slots, vis, chan) {
  const seen = [];
  for (const s of slots) {
    if (!(s >= 0 && s < 4) || !((vis >> s) & 1) || !(chan[s] >= 0)) continue;
    if (!seen.includes(s)) seen.push(s);
  }
  return seen.length === 2 ? { a: seen[0], b: seen[1] } : null;
}

// What the host binds to the cut-side field uniform and whether the shader may read the fourth segment from it (segCutPk). tag: the field texture's form (0 = R8, 1 = RG8, 2 = RGBA8; anything else / null = no field yet),
// cls4On: the program is a four-segment one (VRL_CLS4), dual: it is the pair form (VRL_SEGCUT_DUAL), cls4Ok: cls4Tex is the texture the field was packed from. The packed field is bound, and the cut side reads the
// fourth segment from it (packed: 1), only when the field's form is the one the program reads and (for a four-segment program) cls4Tex is its source; in every other case (no field yet, a field of another form, a
// switch under way, a field not built for what is drawn now: `fresh`, segCutFieldFresh) nothing is bound (the dummy, no jump) and the fourth segment is read from cls4Tex as in the normal-side path (packed: 0): never a zero read as the fourth class.
// kidCls: the program is one of a data set with child segments and no fourth segment (VRL_CHILDREN without VRL_CLS4): its field is the RGBA8 class form (tag 3: RGB = the class bytes, A = the field, packSegCutCls); clsOk: clsTex is the texture
// those bytes were packed from (the same rule as cls4Ok). The cut side then reads the class bytes from the field (packed: 1).
export function segCutFieldUse({ tag, cls4On, dual, cls4Ok, fresh = true, kidCls = false, clsOk = true }) {
  const cls3 = !cls4On && !!kidCls;
  const want = cls4On ? (dual ? 2 : 1) : cls3 ? 3 : 0;
  const bind = tag === want && (!cls4On || !!cls4Ok) && (!cls3 || !!clsOk) && !!fresh;
  return { bind, packed: bind && (cls4On || cls3) ? 1 : 0 };
}

// Whether the field in hand was built for what is drawn now: the same inputs (cls, dist, child index, the target slot, the second target, dims, the rebuild object: every key of `cur` equal in `built`) and for every
// shown slot (cur mask bits are all in the built mask: a field of more slots only shortens jumps, one of fewer slots would jump over a shown slot's surface). Anything else = not fresh: segCutFieldUse then binds nothing
// (the single steps of the normal path) until the field is built again. built: {src, mask} kept with the field texture, cur: {src, mask} of this frame.
export function segCutFieldFresh(built, cur) {
  if (!built || !built.src || !cur || !cur.src) return false;
  for (const k of Object.keys(cur.src)) if (cur.src[k] !== built.src[k]) return false;
  return (cur.mask & ~built.mask) === 0;
}

// A section on a PARENT segment cuts only the parent's own voxels: the child segments of the slot are kept (the shader: a voxel with a child index G >= 1 on a slot that has child segments is not cut). When every voxel
// of the slot has a child, the section cuts nothing, and the view draws as without the section (no events, no field: the ordinary program).
// segCutOwnVoxel: whether a voxel of [from, to) is inside the slot (the class byte of channel ch >= 128) and has no child (the hide byte G = 0). data / C: the classification bytes, kids: the child index's bytes (stride kidStride, G at kidOff) or null (no child index: every voxel is the parent's own).
export function segCutOwnVoxel(data, C, ch, kids, kidStride, kidOff, from, to) {
  if (!kids) { for (let i = from; i < to; i++) if (data[i * C + ch] >= 128) return true; return false; }
  for (let i = from; i < to; i++) if (data[i * C + ch] >= 128 && kids[i * kidStride + kidOff] === 0) return true;
  return false;
}

// segCutCutsNothing: whether every dedicated section cuts nothing that is drawn. targets: the slot each section's target (a parent preset; -1 = anything else, a child segment or a target that is not a slot of this data), kidSlots: bit s = slot s has child
// segments (segCutKids), vis: the slots drawn now (bit s), own: per slot true / false / null = a voxel of its own exists / does not / not known yet (segCutOwn.own). True only when there is a section and, for every one, the slot is drawn, has
// child segments and is known to hold no voxel of its own; an unknown slot, a child target, a slot without children or without voxels outside every child keeps the sections as they are (false).
export function segCutCutsNothing({ targets, kidSlots, vis, own }) {
  if (!targets || !targets.length) return false;
  for (const s of targets) {
    if (!(s >= 0 && s < 4) || !((vis >> s) & 1) || !((kidSlots >> s) & 1) || !own || own[s] !== false) return false;
  }
  return true;
}

// The own-voxel scan of segCutCutsNothing, off the frame: want(slot) starts the scan of a slot (one at a time, the oldest first), tick() scans within budgetMs (chunk voxels at a time) and returns nothing, own[slot] = true / false / null (not scanned yet).
// cls: {data, C}, chan: cls.chan, kidsRg: the child index (RG bytes with G = the hide byte, or one byte a voxel) or null, n: voxels. Pure, unit-tested.
export function createSegCutOwn({ cls, chan, kidsRg = null, n, now = () => performance.now(), budgetMs = 2, chunk = 1 << 16 }) {
  const stride = kidsRg && kidsRg.length === n * 2 ? 2 : kidsRg && kidsRg.length === n ? 1 : 0, off = stride === 2 ? 1 : 0;
  const own = [null, null, null, null], queue = [];
  let cur = -1, at = 0;
  return {
    own,
    get busy() { return cur >= 0 || queue.length > 0; },
    want(slot) { if (slot >= 0 && slot < 4 && chan[slot] >= 0 && cur !== slot && own[slot] === null && !queue.includes(slot)) queue.push(slot); },
    tick() {
      const t0 = now();
      do {
        if (cur < 0) { if (!queue.length) return; cur = queue.shift(); at = 0; }
        const end = Math.min(n, at + chunk);
        if (segCutOwnVoxel(cls.data, cls.C, chan[cur], stride ? kidsRg : null, stride, off, at, end)) { own[cur] = true; cur = -1; continue; }
        at = end;
        if (at >= n) { own[cur] = false; cur = -1; }
      } while (now() - t0 < budgetMs);
    },
  };
}

// cls: {data, C} (the classification bytes), dist: {data, C} (their distance bytes), chan: cls.chan (slot -> stored channel), slot: the cut slot, kidsRg: the child index (RG bytes, G = the
// hide index; n bytes = one byte a voxel) or null, dims. port: {ready() -> false without a worker (makes it when there is none), post(msg, transfer) -> false without a worker, gen: the worker's generation (a new worker = the inputs are sent again)}; the
// worker's answers ({t: 'scfield' | 'scerror', id, ...}) come back through answer(m). request(mask) asks for the field of the shown set `mask` (the cut slot's bit is ignored); tick() once a
// frame -> the finished {fmt ('r8' | 'rg8' | 'rgba8'), bytes, pack (the RG8 form, null without four stored segments), mask, workerMs, totalMs} once (else null). state: 'idle' | 'feeding' | 'building' | 'ready' | 'error'.
let tokenSeq = 0; // one token per manager: the worker is shared and the job ids restart at 1 with each manager, so an answer is matched by token + id (+ the worker generation, format and byte counts)
export function createSegCutField({ cls, dist, chan, slot, pairSlot = -1, kidsRg = null, kid = null, clsForm = false, dims, port, now = () => performance.now(), budgetMs = 2, slabBytes = 1 << 20 }) {
  const n = dims[0] * dims[1] * dims[2], chans = [];
  const kidStride = kidsRg && kidsRg.length === n * 2 ? 2 : kidsRg && kidsRg.length === n ? 1 : 0, kidOff = kidStride === 2 ? 1 : 0;
  const pack = cls.C >= 4 && chan.includes(3); // four stored segments (VRL_CLS4): the worker also returns the RG8 form (R = stored channel 3, the bytes of cls4Tex)
  // pairSlot: the second separate target B (both A = slot and B drawn, no child index, four stored segments): the worker returns the RGBA8 pair form (segCutFieldPair) and needs A's distance bytes too
  const pair = pairSlot >= 0 && pairSlot !== slot && chan[pairSlot] >= 0 && chan[slot] >= 0 && pack && !kidStride ? pairSlot : -1;
  // kid: {id, slots}: the field is that of a section on a CHILD segment (segCutKidFieldBytes): id = the child's index (the child index texture's entry), slots = the slots that hold voxels of it. Needs the child index, and no parent target (slot < 0)
  const kidOn = !!kid && kid.id >= 1 && kid.id < 256 && kidStride > 0 && !(slot >= 0) && !!kid.slots && kid.slots.some(s => chan[s] >= 0);
  const kidSlots = kidOn ? kid.slots.filter(s => s >= 0 && s < 4 && chan[s] >= 0) : [];
  // clsForm: the RGBA8 class form (VRL_CHILDREN, no fourth segment: packSegCutCls); only with a child index and without the other packed forms
  const cls3 = !!clsForm && !pack && pair < 0 && kidStride > 0;
  const clsCh = [0, 1, 2].filter(c => chan.some(x => x === c)); // the stored channels the combined texture's RGB holds
  for (let s = 0; s < 4; s++) if ((pair >= 0 || kidOn || s !== slot) && chan[s] >= 0) chans.push(s);
  // what the worker is sent: [name, source bytes, stride, offset]. The class form (cls3) sends the class bytes of every used channel as cl<c> (the parent target's own soft bytes among them: no 'soft' stream then)
  const clStreams = new Set(); if (cls3) for (const c of clsCh) clStreams.add(c); if (kidOn) for (const s of kidSlots) clStreams.add(chan[s]);
  const softName = !(slot >= 0) || pair >= 0 ? '' : cls3 && chan[slot] < 3 ? 'cl' + chan[slot] : 'soft';
  const feed = [...(pair >= 0 || kidOn || softName !== 'soft' ? [] : [['soft', cls.data, cls.C, chan[slot]]]), ...(kidStride ? [['kids', kidsRg, kidStride, kidOff]] : []), ...chans.filter(s => !(kidOn && kidSlots.includes(s))).map(s => ['d' + chan[s], dist.data, dist.C, chan[s]]), ...(pack ? [['c4', cls.data, cls.C, 3]] : []), ...(pair >= 0 ? [['ins', cls.data, cls.C, chan]] : []), ...[...clStreams].sort().map(c => ['cl' + c, cls.data, cls.C, c])]; // ins (the pair form): one byte a voxel, bit c = stored channel c is inside (class byte >= 128), for the overlap seeds (segCutOverlapBytes)
  const tok = ++tokenSeq, fmt = pair >= 0 ? 'rgba8' : cls3 ? 'rgba8c' : pack ? 'rg8' : 'r8', packBytes = pair >= 0 || cls3 ? n * 4 : pack ? n * 2 : 0; // the form this manager's builds have (R8 / RG8 / RGBA8, RGBA8 class form) and the byte count of its second array
  let gen = -1, fi = 0, at = 0, seq = 0, job = null, state = slot >= 0 || kidOn ? 'idle' : 'error', result = null, inflight = 0; // no parent target and no child target (a child section without the child index): nothing to build // inflight: the id of the scbuild posted and not answered yet (the next one waits for its answer)
  const fail = () => { state = 'error'; job = null; inflight = 0; };
  const post = (msg, tr) => { if (!port.post(msg, tr)) { fail(); return false; } return true; };
  // one slab of the inputs (copied out of the interleaved bytes), transferred
  const sendSlab = () => {
    if (fi >= feed.length) return true;
    const [name, src, stride, off] = feed[fi], end = Math.min(n, at + slabBytes), b = new Uint8Array(end - at);
    if (name === 'ins') for (let i = at, o = 0; i < end; i++, o++) { let v = 0; for (let c = 0; c < 4; c++) if (off[c] >= 0 && src[i * stride + off[c]] >= 128) v |= 1 << off[c]; b[o] = v; } // bit = the stored channel index (off lists chan: slot -> channel)
    else if (stride === 1) b.set(src.subarray(at, end)); else for (let i = at, o = 0; i < end; i++, o++) b[o] = src[i * stride + off];
    if (!post({ t: 'scslab', name, at, buf: b.buffer }, [b.buffer])) return false;
    at = end; if (at >= n) { fi++; at = 0; }
    return fi >= feed.length;
  };
  const maskChans = mask => chans.filter(s => ((mask >> s) & 1) && s !== slot && s !== pair && !(kidOn && kidSlots.includes(s))).map(s => chan[s]); // pair form: the shown slots but A and B (their distances are the worker's pair inputs); child target: the shown slots without voxels of the child
  const maskKidSofts = mask => kidSlots.filter(s => (mask >> s) & 1).map(s => 'cl' + chan[s]); // child target: the class streams of the shown slots that hold voxels of the child
  return {
    get state() { return state; },
    get kids() { return kidStride > 0; },
    get kid() { return kidOn ? kid.id : 0; }, // the child the field is of (0: a parent target)
    get form() { return fmt; },
    get pair() { return pair; }, // the slot of B when the pair form is built, else -1
    get fed() { return feed.length ? (fi + at / n) / feed.length : 1; },
    // m: the worker's answer, wg: the generation of the worker that sent it (when known). Only an answer to a build THIS manager posted to the worker it is fed to counts: its token, its worker generation, its job id, then its form
    // (fmt) and byte counts. Another manager's answer is dropped without touching anything; this manager's own answer of the wrong form is a failure (the field is not built)
    answer(m, wg) {
      if (!m || m.tok !== tok) return;
      if (wg !== undefined && wg !== gen) return;
      if (m.id === inflight) inflight = 0; // an older one's answer frees the worker too (dropped below); the newest request is then posted by tick
      if (!job || m.id !== job.id) return;
      if (m.t === 'scfield' && !(m.fmt === fmt && m.buf && m.buf.byteLength === n && (packBytes ? m.pack && m.pack.byteLength === packBytes : !m.pack))) { fail(); return; }
      if (m.t === 'scfield') { result = { fmt, bytes: new Uint8Array(m.buf), pack: m.pack ? new Uint8Array(m.pack) : null, mask: job.mask, workerMs: m.ms, totalMs: now() - job.t0 }; job = null; state = 'ready'; }
      else if (m.t === 'scerror') fail();
    },
    request(mask) { if (state === 'error') return; job = { id: ++seq, mask, t0: now(), posted: false }; result = null; state = fi >= feed.length && gen === port.gen ? 'building' : 'feeding'; },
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
      if (done && post({ t: 'scbuild', id: job.id, tok, kids: kidStride > 0, chans: maskChans(job.mask), pack, ...(softName === 'soft' ? {} : { soft: softName }), ...(cls3 ? { cls3: true } : {}), ...(kidOn ? { kid: { id: kid.id, softs: maskKidSofts(job.mask) } } : {}), ...(pair >= 0 ? { pair: { a: chan[slot], b: chan[pair] } } : {}) })) { state = 'building'; job.posted = true; inflight = job.id; }
      return null;
    },
    dispose() { job = null; result = null; state = 'error'; inflight = 0; },
  };
}
