// PROTOTYPE (selective section, try-out on the headset): the cut side's distance field of the VRL_SEGCUT shader (vr-view.js), built off the frame in the combined-texture
// rebuild worker (vr-combo-rebuild.js: the same worker, its segCutPort; no worker of its own).
//
// One slot (the cut slot) is cut by one plane, its child segments and every other slot are kept. On the cut side of the plane the shader takes the jump distance from this
// field (R8, one byte a voxel, on the classification grid) instead of the combined alpha:
//   field = min( distance field of P , the distance bytes of every OTHER shown slot )
//   P = the cut slot's voxels that are kept (a child segment there: the child index's hide byte G != 0) + the air voxels beside its cut voxels (vr-hide-field.js hiddenClassBytes with
//       entry 0 of the index = the slot's own voxels hidden on it; the same field as tools/vr-step-count.mjs --section measured).
// The field depends on the cut slot, the shown set of the other slots and the child index only: moving the plane never rebuilds it.
// The other presets that have a section of their own get a field of the same kind (segCutMultiBytes: the minimum over every shown slot but that one, and with a child index the distance field of that preset's own P),
// as further channels of the same bytes: with or without child segments the same program (VRL_SEGCUT_MULTI) draws them.
//
// createSegCutField: the worker gets its inputs once (one slab of at most slabBytes at a time, extracted from the interleaved bytes on the main thread within budgetMs a tick; named by stored channel, so a change of
// the main slot sends only what the worker lacks), keeps them, and answers a build with the field (transferred) and the time it took. A newer request drops the answer of an older one; one build at a time is on the worker (the newest request is posted once the one running answers). No worker (or a failed one): state 'error', nothing
// is built on the main thread (the shader then never cuts). Pure (no DOM / GL; the port is injected); unit-tested (tests/unit/vr-segcut-field.test.js).
import { euclideanDistanceBytes } from './distance-field.js?v=20261223-build910';
import { hiddenClassBytes } from './vr-hide-field.js?v=20261223-build910';

// the field bytes. soft: Uint8Array(n) the cut slot's class bytes (>= 128 inside), kids: Uint8Array(n) the child index's hide byte (G) or null (no child: every voxel of the slot is cut),
// dists: [Uint8Array(n)] the distance bytes of the other shown slots, dims [w, h, d]. keep: an object the caller holds for the same soft / kids (or null): keep.pd = the distance field of P, made once and reused by the
// next calls (only the min over dists is made again). Without kids P is empty (every voxel of the slot is hidden, its dilation lands on hidden voxels only) and its distance field is 255 everywhere: no pass is made then.
// Self-contained apart from hiddenClassBytes / euclideanDistanceBytes / morph3 (part of the worker's source). The bytes returned are a new array (transferable).
export function segCutFieldBytes(soft, kids, dists, dims, keep = null) {
  const n = dims[0] * dims[1] * dims[2];
  let out;
  if (kids) {
    let pd = keep && keep.pd && keep.pd.length === n ? keep.pd : null;
    if (!pd) { pd = segCutPBytes(soft, kids, dims); if (keep) keep.pd = pd; }
    out = keep ? pd.slice() : pd;
  } else out = new Uint8Array(n).fill(255);
  for (const d of dists) for (let i = 0; i < n; i++) if (d[i] < out[i]) out[i] = d[i];
  return out;
}

// the distance field of P of one cut slot (soft: its class bytes, kids: the child index's hide byte G): P = the slot's voxels that a child keeps (G != 0) + the air voxels beside its cut voxels (hiddenClassBytes, entry 0 hidden).
// These are the seeds of the slot's own kept tissue on its cut side: a field that takes them never jumps over a kept child voxel. A slot with no kept voxel (P empty) gives 255 everywhere without the distance pass
// (euclideanDistanceBytes of an empty set is 255 everywhere: the same bytes). Self-contained apart from hiddenClassBytes / euclideanDistanceBytes (part of the worker's source). A new array.
// work: optional ArrayBuffer of at least 4n bytes the passes run in (no other allocation of n bytes but the result): the class pass's three buffers and P in it, then the distance pass's squared distances (Uint16: the same
// bytes, distance-field.js) and two of its byte buffers; `soft` itself is its third (its bytes are lost: the caller drops it, the result replaces it). Without it the passes allocate their own buffers, soft is left as it is.
export function segCutPBytes(soft, kids, dims, work = null) {
  const n = dims[0] * dims[1] * dims[2], bits = new Uint8Array(256); bits[0] = 1; // entry 0 (no child) hidden on slot 0 of the one-channel view below
  const D = work ? new Uint16Array(work, 0, n) : null, P = work ? new Uint8Array(work, 2 * n, n) : new Uint8Array(n), hd = work ? new Uint8Array(work, 3 * n, n) : null;
  hiddenClassBytes({ data: soft, C: 1 }, 0, dims, [{ ids: kids, bits }], 0, P, work ? { sh: new Uint8Array(work, 0, n), dl: new Uint8Array(work, n, n), hd } : null);
  let any = false; for (let i = 0; i < n; i++) if (P[i]) { any = true; break; }
  return any ? euclideanDistanceBytes(P, dims, work ? { D, a: P, b: soft, dil: hd } : null) : new Uint8Array(n).fill(255);
}

// Several cut slots: one field per slot X, each the minimum of the distance bytes of every shown slot but X and, with a child index, of the distance field of X's own P (segCutPBytes: X's kept child voxels; without a
// child index every voxel of a cut slot is cut and P is empty). groups[k] = [Uint8Array(n)] the distance bytes the field of channel k takes the minimum of (empty: 255 everywhere), at most 4 channels; pds[k] = the
// P field of channel k's slot (null / missing: none, the bytes without a child index). out = the fields interleaved: one byte a voxel for one channel, otherwise
// 2 channels -> stride 2, 3 or 4 channels -> stride 4 (a channel that is not used stays 0: no jump); pri = channel 0 alone, one byte a voxel (null with one channel: out is that byte array already).
// Self-contained (part of the worker's source). Both arrays are new (transferable), out is `into` when given.
// pds[k] may also be a list of P fields (the channel where every slot with a field is cut takes the P of each of them): their minimum, made in the output's own bytes (no array of n more).
export function segCutMultiBytes(groups, dims, pds = null, into = null) {
  const n = dims[0] * dims[1] * dims[2], K = groups.length, stride = K <= 1 ? 1 : K === 2 ? 2 : 4;
  const out = into && into.byteLength === n * stride ? new Uint8Array(into).fill(0) : new Uint8Array(n * stride); // into: an ArrayBuffer of exactly the output's size to write it in (a worker's work buffer)
  let pri = null;
  for (let k = 0; k < K; k++) {
    const g = groups[k], pk = pds && pds[k], pl = Array.isArray(pk) ? pk.filter(x => x && x.length === n) : pk && pk.length === n ? [pk] : [], pd = pl.length ? pl[0] : null;
    if (stride === 1) { if (pd) out.set(pd); else out.fill(255); for (let q = 1; q < pl.length; q++) { const e = pl[q]; for (let i = 0; i < n; i++) if (e[i] < out[i]) out[i] = e[i]; } for (const d of g) for (let i = 0; i < n; i++) if (d[i] < out[i]) out[i] = d[i]; break; }
    if (k === 0) { // channel 0 is made as a plain array (the creep-skip bits of the main slot read it), then spread into the interleaved bytes
      pri = pd ? pd.slice() : new Uint8Array(n).fill(255);
      for (let q = 1; q < pl.length; q++) { const e = pl[q]; for (let i = 0; i < n; i++) if (e[i] < pri[i]) pri[i] = e[i]; }
      for (const d of g) for (let i = 0; i < n; i++) if (d[i] < pri[i]) pri[i] = d[i];
      for (let i = 0, o = 0; i < n; i++, o += stride) out[o] = pri[i];
    } else {
      if (pd) for (let i = 0, o = k; i < n; i++, o += stride) out[o] = pd[i];
      else for (let i = 0, o = k; i < n; i++, o += stride) out[o] = 255;
      for (let q = 1; q < pl.length; q++) { const e = pl[q]; for (let i = 0, o = k; i < n; i++, o += stride) if (e[i] < out[o]) out[o] = e[i]; }
      for (const d of g) for (let i = 0, o = k; i < n; i++, o += stride) if (d[i] < out[o]) out[o] = d[i];
    }
  }
  return { out, pri };
}

// the creep-skip distance of the main slot's field with a child index: its bytes, 255 where the child index has an item (G != 0). The creep-skip bits (vr-skip-occupancy.js createSkipBuild, `distance`) need all eight
// corners of a cell <= 2: a cell with a corner in a child then gets no bit, so a sample whose nearest voxel is a kept child (segCutAt keeps it) is always fetched. field: Uint8Array(n) (channel 0), kids: the G bytes.
// Self-contained (part of the worker's source). A new array.
export function segCutSkipBytes(field, kids) {
  const out = field.slice();
  for (let i = 0; i < out.length; i++) if (kids[i]) out[i] = 255;
  return out;
}

// one build on the worker (vr-combo-rebuild.js comboWorkerMain, message scbuild): arr = the fed inputs by name, named by the STORED CHANNEL, not by the slot (c<c> = the class bytes of stored channel c, d<c> = its distance
// bytes, kids = the G bytes), m = {kids, p, chans, groups?, ps?} (createSegCutField's message: p = the class input of channel 0's P, ps = that of each channel), cache = {} kept with the inputs: the P field of a class input,
// by its name. The P field REPLACES its class bytes: once it is made, arr[name] is dropped (the child index does not change for a builder: a new one sends everything again), so a slot holds n bytes on the worker either way.
// The memory (bytes a voxel, n voxels): resident = kids 1 + every distance array (up to 4) + per class input its class bytes or its P (up to 4) = at most 9. While a P is made, one work buffer of 4 (segCutPBytes: the class
// pass, then the distance pass with Uint16 squared distances, the class bytes as its third byte buffer) and the P itself (1): at most 14. The output reuses that work buffer for 3 / 4 channels (4) or takes its own
// (1 / 2), plus channel 0 / the creep-skip bytes (1): at most 14 as well. With a child index there is no `pri` (the host reads the skip bytes: channel 0 with 255 at the children).
// -> {out, pri, skip}: the field bytes, channel 0 alone (several channels without a child index), the creep-skip distance (with a child index; else null: the field itself is it). Pure (unit-tested); self-contained apart from the functions above.
export function segCutBuild(arr, m, dims, cache) {
  const n = dims[0] * dims[1] * dims[2], kids = m.kids ? arr.kids : null;
  let work = null;
  const pdOf = name => {
    if (!name) return null;
    const k = cache[name] || (cache[name] = {});
    if (!k.pd) { work = work || new ArrayBuffer(4 * n); k.pd = segCutPBytes(arr[name], kids, dims, work); delete arr[name]; }
    return k.pd;
  };
  if (!kids) {
    if (!m.groups) return { out: segCutFieldBytes(null, null, m.chans.map(c => arr['d' + c]), dims), pri: null, skip: null };
    const r = segCutMultiBytes(m.groups.map(g => g.map(c => arr['d' + c])), dims);
    return { out: r.out, pri: r.pri, skip: null };
  }
  let out, ch0;
  if (m.groups) {
    const pds = m.ps.map(p => Array.isArray(p) ? p.map(pdOf) : pdOf(p)), stride = m.groups.length <= 1 ? 1 : m.groups.length === 2 ? 2 : 4; // a list: the all-cut channel
    const r = segCutMultiBytes(m.groups.map(g => g.map(c => arr['d' + c])), dims, pds, stride === 4 && work ? work : null); work = null;
    out = r.out; ch0 = r.pri;
  } else {
    const pl = (Array.isArray(m.p) ? m.p : m.p ? [m.p] : []).map(pdOf).filter(Boolean); work = null; // a list (the P of every slot in the request's pMask), possibly empty
    out = pl.length ? pl[0].slice() : new Uint8Array(n).fill(255);
    for (let q = 1; q < pl.length; q++) { const e = pl[q]; for (let i = 0; i < n; i++) if (e[i] < out[i]) out[i] = e[i]; }
    for (const c of m.chans) { const d = arr['d' + c]; for (let i = 0; i < n; i++) if (d[i] < out[i]) out[i] = d[i]; }
    ch0 = out.slice();
  }
  for (let i = 0; i < n; i++) if (kids[i]) ch0[i] = 255; // the creep-skip distance (segCutSkipBytes, in place)
  return { out, pri: null, skip: ch0 };
}

// the inputs of a build for a body whose detached parts are BAKED out of its classification bytes (vr-view.js bakeSet). The field was made from the body before the cut: it still stopped at the tissue that is gone (Quest 3,
// mouse head at 30 cm, two sections, four parts out, seen from the cut side: 47 steps a ray, 18 ms a frame; with these inputs 9 steps, 9.3 ms), and the voxels of a detached child were kept on the cut side as if it were still there (a
// shell of the parent's tissue around the empty room). bake = {box: {lo, size}, chs: the stored channels whose bytes the bake changed, gone: the hide-index entries (G) of the detached children, rgba, c4: the baked bytes of the box
// (channel 3 = c4)}. Per channel: in the box min(the distance to the surfaces left inside it, max(the old distance, the distance to a face with volume beyond it)): a surface outside the box is no nearer than either of the last two.
// P (the kept children) the same way, from the child index without the detached ones. arr / keep are the inputs of the body before the cut and are not changed (but for the P fields made in keep, as segCutBuild does).
// -> {arr, keep} for segCutBuild. Self-contained apart from hiddenClassBytes / euclideanDistanceBytes / segCutPBytes (part of the worker's source).
export function segCutBakedInputs(arr, keep, m, dims, bake) {
  const [W, H, D] = dims, [bw, bh, bd] = bake.box.size, [lx, ly, lz] = bake.box.lo, bn = bw * bh * bd, bdims = [bw, bh, bd], out = Object.assign({}, arr), kout = Object.assign({}, keep);
  const ids = m.kids ? arr.kids.slice() : null, gone = new Uint8Array(256); for (const g of bake.gone) if (g > 0 && g < 256) gone[g] = 1;
  if (ids) { for (let i = 0; i < ids.length; i++) if (gone[ids[i]]) ids[i] = 0; out.kids = ids; }
  const inside = new Uint8Array(bn), scratch = { D: new Int32Array(bn), a: new Uint8Array(bn), b: new Uint8Array(bn), dil: new Uint8Array(bn) };
  const cls = c => { if (c === 3) for (let i = 0; i < bn; i++) inside[i] = bake.c4[i]; else for (let i = 0, o = c; i < bn; i++, o += 4) inside[i] = bake.rgba[o]; };
  // the new distances of the box over a copy of the old ones (whole grid)
  const merge = (old, f) => {
    const r = old.slice();
    for (let z = 0, i = 0; z < bd; z++) for (let y = 0; y < bh; y++) {
      let c0 = 255; if (lz > 0 && z < c0) c0 = z; if (lz + bd < D && bd - 1 - z < c0) c0 = bd - 1 - z; if (ly > 0 && y < c0) c0 = y; if (ly + bh < H && bh - 1 - y < c0) c0 = bh - 1 - y;
      for (let x = 0, g = lx + W * (y + ly + H * (z + lz)); x < bw; x++, i++, g++) {
        let c = c0; if (lx > 0 && x < c) c = x; if (lx + bw < W && bw - 1 - x < c) c = bw - 1 - x;
        const o = r[g] > c ? r[g] : c, v = f[i]; r[g] = v < o ? v : o;
      }
    }
    return r;
  };
  for (const c of bake.chs) if (arr['d' + c]) { cls(c); for (let i = 0; i < bn; i++) inside[i] = inside[i] >> 7; out['d' + c] = merge(arr['d' + c], euclideanDistanceBytes(inside, bdims, scratch)); }
  if (ids) {
    const names = new Set([].concat(m.p || [], ...(m.ps || [])).filter(Boolean));
    let kb = null, work = null;
    for (const name of names) {
      const k = keep[name] || (keep[name] = {});
      if (!k.pd) { work = work || new ArrayBuffer(4 * W * H * D); k.pd = segCutPBytes(arr[name], arr.kids, dims, work); delete arr[name]; }
      if (!kb) { kb = new Uint8Array(bn); for (let z = 0, i = 0; z < bd; z++) for (let y = 0; y < bh; y++) { const g = lx + W * (y + ly + H * (z + lz)); kb.set(ids.subarray(g, g + bw), i); i += bw; } }
      const bits = new Uint8Array(256), P = new Uint8Array(bn); bits[0] = 1; cls(+name.slice(1));
      hiddenClassBytes({ data: inside, C: 1 }, 0, bdims, [{ ids: kb, bits }], 0, P, { sh: scratch.a, dl: scratch.b, hd: scratch.dil });
      let any = false; for (let i = 0; i < bn; i++) if (P[i]) { any = true; break; }
      kout[name] = { pd: merge(k.pd, any ? euclideanDistanceBytes(P, bdims, scratch) : new Uint8Array(bn).fill(255)) };
      delete out[name];
    }
  }
  return { arr: out, keep: kout };
}
// may a field made for the body with the parts `made` baked out (a Set of uids; null: the whole body) be read while the body drawn has `drawn` baked out (null: none)? Only when everything it left out is gone there too
export const segCutBakeCovers = (made, drawn) => { if (!made) return true; if (!drawn) return false; for (const u of made) if (!drawn.has(u)) return false; return true; };

// The per-slot field WITH a child index on a large grid: at most about 14 bytes a voxel on the worker at its peak (segCutBuild), under the one-field build's former peak (about 15 bytes a voxel, some 250 MB on a 256^3
// grid), which is the budget this keeps: the Quest Browser publishes no per-tab limit, a tab that grows too far is killed without an exception (the immersive session ends), the headset's 6 / 8 GB are shared with the OS
// and the GPU, and this page already holds the volume several times over. 14 bytes a voxel stay within 15 x 2^24 bytes up to 15/14 x 2^24 voxels: the limit is 2^24 + 2^20 (256^3 and some 16 slices more). Above it (the
// 512 grid) the sections use the one field of the main slot, and the worker keeps only the inputs of the current build (createSegCutField drops the others). Without a child index there is no limit (no P, no distance pass).
export const SEGCUT_KIDS_MULTI_MAX_VOXELS = (1 << 24) + (1 << 20);
export const segCutMultiFits = (kids, n) => !kids || n <= SEGCUT_KIDS_MULTI_MAX_VOXELS;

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
// While a field is (re)built the bound texture keeps drawing for every channel that is still safe (vr-view.js segCutTick; the others are read without a field, the combined alpha: slower, exact).
// Channel j (slot layout[j]) of a texture built with the slots `all` (the other slots it was asked for + layout[0]) has as seeds every slot of `all` but layout[j] and, with a child index, that slot's own kept children (P):
// it never exceeds the distance to a voxel that can be a hit on that slot's cut side as long as it was built from the same data (texDgen === dgen: the same class / distance bytes and child index) and every slot that can
// be hit now (cur: drawn + about to be drawn) but that slot is a seed (a field of more seeds only shortens jumps). -> bit x: the channel of slot x may be read.
export const segCutSafeChannels = (layout, all, texDgen, dgen, cur) => { let b = 0; if (texDgen !== dgen || !layout) return 0; for (let j = 0; j < layout.length; j++) { const x = layout[j]; if ((cur & ~all & ~(1 << x) & 15) === 0) b |= 1 << x; } return b; };
// what the field does this frame: 0 = the field of this shown set is read, 1 = an older field that still covers it, 2 = none yet (being built: drawn without a field), 3 = its build failed (drawn without a field).
// bound: the main slot's channel is safe; exact: the texture was built for this shown set; error: the builder failed.
export const segCutDrawPhase = (bound, exact, error) => bound ? (exact ? 0 : 1) : error ? 3 : 2;

// cls: {data, C} (the classification bytes), dist: {data, C} (their distance bytes), chan: cls.chan (slot -> stored channel), kidsRg: the child index (RG bytes, G = the hide index; n bytes = one byte a voxel) or null,
// dims. port: {ready() -> false without a worker (makes it when there is none), post(msg, transfer) -> false without a worker, gen: the worker's generation (a new worker = the inputs are sent again)}; the worker's
// answers ({t: 'scfield' | 'scerror', id, dims, ...}) come back through answer(m). request(mask, slots, tag) asks for the field of the shown set `mask` with slots[0] the main slot (its bit in mask is ignored); tick() once a
// frame -> the finished {bytes, pri, skip, layout, mask, tag, workerMs, totalMs} once (else null). state: 'idle' | 'feeding' | 'building' | 'ready' | 'error'.
// slots[1..]: further slots that get a field of their own in the same bytes (segCutMultiBytes: the minimum over the shown set `mask` and the main slot but that slot; with a child index also that slot's own P, whose class
// bytes are then fed too). layout = slots (distinct, with a stored channel, at most 4): the channel of each field in `bytes` (1 channel: one byte a voxel, 2: stride 2, 3 or 4: stride 4); pri = channel 0 alone (null with one
// channel: bytes is that field); skip = the creep-skip distance of channel 0 with a child index (segCutSkipBytes), else null. With a child index on a grid above SEGCUT_KIDS_MULTI_MAX_VOXELS only the main slot gets a field.
// The builder does not depend on the main slot: the inputs are named by stored channel (c<c> / d<c> / kids), sent once and kept on the worker, so a new main slot only sends what it lacks (with a child index its class
// bytes; for several slots its distance bytes). Above the voxel limit with a child index the worker keeps only the inputs of the current build (the others are dropped: scdrop).
// tag: anything the caller wants back with the answer (what the request was made for: the data generation, the shown set), recorded at the request.
// The id of a build is unique across every builder of the page (segCutIds): an answer that a former builder's build gets on the same worker, or one of another grid's worker, never matches a newer builder's job; an
// answer is taken only for the job posted last and only with the grid of this builder (dims, byte lengths).
// A failed build (no worker, a post refused, the worker's error) is tried again after SEGCUT_RETRY_MS[k] (the k-th failure in a row), from a fresh start on the worker (scinit, every input sent again); after the
// last one the builder stays failed until the data changes (a new builder). An answer taken resets the count.
export const SEGCUT_RETRY_MS = [1000, 4000, 15000];
let segCutIds = 0;
export function createSegCutField({ cls, dist, chan, kidsRg = null, dims, port, now = () => performance.now(), budgetMs = 2, slabBytes = 1 << 20 }) {
  const n = dims[0] * dims[1] * dims[2];
  const kidStride = kidsRg && kidsRg.length === n * 2 ? 2 : kidsRg && kidsRg.length === n ? 1 : 0, kidOff = kidStride === 2 ? 1 : 0;
  const multiOk = segCutMultiFits(kidStride > 0, n), lean = !multiOk; // lean: only the current build's inputs stay on the worker
  // an input by name: [source bytes, stride, offset]
  const src = name => name === 'kids' ? [kidsRg, kidStride, kidOff] : name[0] === 'c' ? [cls.data, cls.C, +name.slice(1)] : [dist.data, dist.C, +name.slice(1)];
  const sent = new Set(); // the inputs the worker holds whole
  let queue = [], at = 0, drops = []; // queue: the inputs still to send (the first one is being sent, `at` bytes of it so far); drops: the inputs to drop on the worker (lean)
  let bakeAt = 0; // how much of job.bake's bytes the worker has (its header goes with the first slab)
  let gen = -1, job = null, state = 'idle', result = null, inflight = 0; // inflight: the id of the scbuild posted and not answered yet (the next one waits for its answer)
  let fails = 0, retryAt = Infinity, disposed = false; // failures in a row, when the next try starts (Infinity: none left)
  const fail = () => { state = 'error'; inflight = 0; gen = -1; if (job) { job.posted = false; job.id = ++segCutIds; } retryAt = fails < SEGCUT_RETRY_MS.length ? now() + SEGCUT_RETRY_MS[fails] : Infinity; fails++; };
  const post = (msg, tr) => { if (!port.post(msg, tr)) { fail(); return false; } return true; };
  // one slab of the first queued input (copied out of the interleaved bytes), transferred
  const sendSlab = () => {
    if (!queue.length) return true;
    const name = queue[0], [b0, stride, off] = src(name), end = Math.min(n, at + slabBytes), b = new Uint8Array(end - at);
    if (stride === 1) b.set(b0.subarray(at, end)); else for (let i = at, o = 0; i < end; i++, o++) b[o] = b0[i * stride + off];
    if (!post({ t: 'scslab', name, at, buf: b.buffer }, [b.buffer])) return false;
    at = end; if (at >= n) { sent.add(name); queue.shift(); at = 0; }
    return !queue.length;
  };
  // the inputs a build needs: the child index, the distance bytes of every other slot with a stored channel (whatever the shown set: a change of it sends nothing), with more slots the main slot's own,
  // with a child index the class bytes of every slot whose P goes into the fields (pSlots,: see request)
  const needOf = (slots, pSlots) => {
    const main = slots[0], need = [];
    if (kidStride) { if (pSlots.includes(main)) need.push('c' + chan[main]); need.push('kids'); }
    for (let s = 0; s < 4; s++) if (s !== main && chan[s] >= 0) need.push('d' + chan[s]);
    if (slots.length > 1) need.push('d' + chan[main]);
    if (kidStride) for (const s of pSlots) if (s !== main) need.push('c' + chan[s]);
    return need;
  };
  // the queue for this job: the needed inputs the worker lacks (the one being sent first, if it is needed); lean: what it holds and this job does not need is dropped
  const plan = () => {
    const need = job.need, head = queue.length && at > 0 ? queue[0] : null;
    if (head && !need.includes(head)) { if (lean) drops.push(head); at = 0; }
    queue = need.filter(x => !sent.has(x));
    if (head && need.includes(head)) queue = [head, ...queue.filter(x => x !== head)];
    if (lean) for (const x of [...sent]) if (!need.includes(x)) { sent.delete(x); drops.push(x); }
  };
  const chansOf = (mask, but) => [0, 1, 2, 3].filter(s => s !== but && chan[s] >= 0 && ((mask >> s) & 1)).map(s => chan[s]);
  // with two or three slots one more channel (after theirs) holds the field of the places where EVERY one of them is cut: the minimum over the shown slots that are none of them and, with a child
  // index, over the P of each of them (no distance pass more: the same inputs). Where every slot with a field is cut, each slot's own field stops at the other slots' tissue, cut there too (a skull under its
  // soft tissue: both fields stay short); this one does not. The shader takes it there (vr-view.js segCutAll).
  const chanCount = slots => slots.length + (slots.length >= 2 && slots.length <= 3 ? 1 : 0);
  const sameGrid = m => Array.isArray(m.dims) && m.dims.length === 3 && m.dims[0] === dims[0] && m.dims[1] === dims[1] && m.dims[2] === dims[2];
  return {
    get state() { return state; },
    get kids() { return kidStride > 0; },
    get bakeOk() { return !lean; }, // a build for a baked body needs every input on the worker
    get multiOk() { return multiOk; },
    get fails() { return fails; },
    get fed() { if (!job || !job.need.length) return 1; let k = 0; for (const x of job.need) if (sent.has(x)) k++; return (k + (queue.length && job.need.includes(queue[0]) ? at / n : 0)) / job.need.length; },
    answer(m) {
      if (!m) return;
      if (m.id === inflight) inflight = 0; // an older one's answer frees the worker too (dropped below); the newest request is then posted by tick
      if (!job || !job.posted || m.id !== job.id) return;
      if (m.t === 'scerror') { fail(); return; }
      if (m.t !== 'scfield') return;
      const K = chanCount(job.slots), stride = K <= 1 ? 1 : K === 2 ? 2 : 4;
      if (!sameGrid(m) || !m.buf || m.buf.byteLength !== n * stride || (stride > 1 && !kidStride ? !m.pri || m.pri.byteLength !== n : !!m.pri && m.pri.byteLength !== n) || (kidStride ? !m.skip || m.skip.byteLength !== n : !!m.skip)) {
        gen = -1; job.posted = false; job.id = ++segCutIds; return; // the worker's inputs are not this builder's (another grid): everything is sent again and the build asked again (a new id: a late answer of this one is not taken)
      }
      result = { bytes: new Uint8Array(m.buf), pri: m.pri ? new Uint8Array(m.pri) : null, skip: m.skip ? new Uint8Array(m.skip) : null, layout: job.slots, cut: K > job.slots.length, mask: job.mask, tag: job.tag, far: m.far && m.far.data && m.far.data.length === m.far.dims[0] * m.far.dims[1] * m.far.dims[2] * stride ? m.far : null, workerMs: m.ms, totalMs: now() - job.t0 };
      job = null; state = 'ready'; fails = 0;
    },
    // pMask: bit s = the P of slot s (its kept child voxels) goes into EVERY field of the build: the slots with a section whose children the shader keeps (vr-view.js segCutKids). Each channel's field is
    // used wherever its slot is cut, also where another target is cut too (the jump is the largest of the cut channels): there that target's kept children are hits, and only its P bounds them (its distance bytes measure
    // to its surface, not to a child inside it; the mouse head: a jump past the brain, 7 pixels). A slot outside pMask gets no P: segCutAt never keeps its voxels, whatever child entry they have. null: the request's slots
    // bake: {box, chs, gone, rgba, c4} the field is made for the body with these bytes (segCutBakedInputs); null: for the body as it is in cls / dist
    request(mask, slots, tag = null, pMask = null, bake = null) {
      if (disposed) return;
      const list = typeof slots === 'number' ? [slots] : slots || [];
      // the main slot first, then the further slots: distinct, with a stored channel, at most 4 fields in all (one with a child index above the voxel limit)
      const all = list.filter((s, i) => s >= 0 && s < 4 && chan[s] >= 0 && list.indexOf(s) === i).slice(0, multiOk ? 4 : 1);
      if (!all.length) return;
      const pm = pMask === null ? all.reduce((a, s) => a | (1 << s), 0) : pMask & 15;
      const pSlots = [...all.filter(s => (pm >> s) & 1), ...[0, 1, 2, 3].filter(s => ((pm >> s) & 1) && chan[s] >= 0 && !all.includes(s))]; // the request's slots first, then the others (each with a stored channel)
      job = { id: ++segCutIds, mask, slots: all, tag, pSlots, need: needOf(all, pSlots), bake: lean ? null : bake, t0: now(), posted: false }; result = null; bakeAt = 0;
      plan();
      if (state !== 'error') state = !queue.length && gen === port.gen ? 'building' : 'feeding'; // a failed builder keeps its state until its next try (the newest request is the one tried)
    },
    tick() {
      if (result) { const r = result; result = null; return r; }
      if (!job || disposed) return null;
      if (state === 'error') { if (now() < retryAt) return null; state = 'feeding'; } // the next try: from a fresh start (gen -1: scinit below)
      if (!port.ready()) { fail(); return null; } // makes the worker when there is none yet
      if (gen !== port.gen) { // a new worker (the first one, or the combined-texture rebuild replaced a failed one): what this job needs is sent to it again
        gen = port.gen; sent.clear(); queue = job.need.slice(); at = 0; drops = []; job.posted = false; inflight = 0; state = 'feeding'; bakeAt = 0;
        if (!post({ t: 'scinit', n, dims: Array.from(dims) })) return null;
      }
      if (job.posted || inflight) return null; // a build still running on the worker: only the newest request is posted, once it answers
      if (drops.length) { if (!post({ t: 'scdrop', names: drops })) return null; drops = []; }
      const t0 = now(); let done = !queue.length;
      while (!done && state !== 'error' && now() - t0 < budgetMs) done = sendSlab();
      if (!done) { if (state !== 'error') state = 'feeding'; return null; }
      if (job.bake) { // the baked box, as it is (no channel is taken out here): one slab a tick
        const b = job.bake, total = b.rgba.length + (b.c4 ? b.c4.length : 0);
        if (bakeAt === 0 && !post({ t: 'scbake', box: { lo: Array.from(b.box.lo), size: Array.from(b.box.size) }, chs: Array.from(b.chs), gone: Array.from(b.gone), n: b.rgba.length, n4: b.c4 ? b.c4.length : 0 })) return null;
        if (bakeAt < total) {
          const four = bakeAt >= b.rgba.length, s = four ? b.c4 : b.rgba, o = four ? bakeAt - b.rgba.length : bakeAt, buf = s.slice(o, Math.min(s.length, o + slabBytes * 2)), len = buf.length;
          if (!post({ t: 'scbslab', four, at: o, buf: buf.buffer }, [buf.buffer])) return null;
          bakeAt += len; if (bakeAt < total) { state = 'feeding'; return null; }
        }
      }
      // every field takes the P of every slot in job.pSlots (see request); the all-cut channel too
      const main = job.slots[0], pl = job.pSlots.map(s => 'c' + chan[s]), msg = { t: 'scbuild', id: job.id, kids: kidStride > 0, p: pl, chans: chansOf(job.mask, main), baked: !!job.bake };
      if (job.slots.length > 1) {
        msg.groups = job.slots.map((s, k) => k === 0 ? chansOf(job.mask, main) : chansOf(job.mask | (1 << main), s)); // the stored channels each field takes the minimum of
        if (kidStride) msg.ps = job.slots.map(() => pl); // the class inputs of each channel's P (a list: their minimum)
        if (chanCount(job.slots) > job.slots.length) { // the all-cut channel: the shown slots that are none of these; the P of each of these
          msg.groups.push([0, 1, 2, 3].filter(s => !job.slots.includes(s) && chan[s] >= 0 && (((job.mask | (1 << main)) >> s) & 1)).map(s => chan[s]));
          if (kidStride) msg.ps.push(pl);
        }
      }
      if (post(msg)) { state = 'building'; job.posted = true; inflight = job.id; }
      return null;
    },
    dispose() { job = null; result = null; state = 'error'; inflight = 0; disposed = true; },
  };
}
