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
// createSegCutField: the worker gets only the input columns needed for the selected slots (one slab of at most slabBytes at a time, extracted from the interleaved bytes within budgetMs a tick).
// It keeps those columns for later requests and answers a build with the field (transferred) and the time it took. A newer request drops the answer of an older one; one build at a time is on the worker (the newest request is posted once the one running answers). No worker (or a failed one): state 'error', nothing
// is built on the main thread (the shader then never cuts). Pure (no DOM / GL; the port is injected); unit-tested (tests/unit/vr-segcut-field.test.js).
import { euclideanDistanceBytes, morph3, combinedAlphaRange } from './distance-field.js?v=20261216-build880';
import { hiddenClassBytes } from './vr-hide-field.js?v=20261216-build880';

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

// cls: {data, C} (the classification bytes), dist: {data, C} (their distance bytes), chan: cls.chan (slot -> stored channel), slot: the cut slot, kidsRg: the child index (RG bytes, G = the
// hide index; n bytes = one byte a voxel) or null, dims. port: {ready() -> false without a worker (makes it when there is none), post(msg, transfer) -> false without a worker, gen: the worker's generation (a new worker = the inputs are sent again)}; the
// worker's answers ({t: 'scfield' | 'scerror', id, ...}) come back through answer(m). request(mask) asks for the field of the shown set `mask` (the cut slot's bit is ignored); tick() once a
// frame -> the finished {bytes, mask, workerMs, totalMs} once (else null). state: 'idle' | 'feeding' | 'building' | 'ready' | 'error'.
// The same port can deliver a late answer after a manager is replaced.
let nextCutJobId = 0;
export function createSegCutField({ cls, dist, chan, slot, kidsRg = null, dims, port, now = () => performance.now(), budgetMs = 2, slabBytes = 1 << 20 }) {
  const n = dims[0] * dims[1] * dims[2], chans = [];
  for (let s = 0; s < 4; s++) if (s !== slot && chan[s] >= 0) chans.push(s);
  const kidStride = kidsRg && kidsRg.length === n * 2 ? 2 : kidsRg && kidsRg.length === n ? 1 : 0, kidOff = kidStride === 2 ? 1 : 0;
  // The no-child worker path never reads the cut slot's classification.
  // Each sent column stays on this worker; a new mask prioritizes its own
  // required columns while retaining completed or partial columns for reuse.
  const feed = [...(kidStride ? [['soft', cls.data, cls.C, chan[slot], 0], ['kids', kidsRg, kidStride, kidOff, 0]] : []),
    ...chans.map(s => ['d' + chan[s], dist.data, dist.C, chan[s], 1 << s])]
    .map(([name, src, stride, off, bit]) => ({ name, src, stride, off, bit, at: 0 }));
  let gen = -1, privateOnly = false, job = null, state = 'idle', result = null, inflight = 0; // inflight: the id of the scbuild posted and not answered yet (the next one waits for its answer)
  let carriedG = false, retryG = false;
  const fail = () => { state = 'error'; job = null; inflight = 0; };
  const post = (msg, tr) => { if (!port.post(msg, tr)) { fail(); return false; } return true; };
  const complete = f => f.at >= n;
  const init = () => {
    for (const f of feed) f.at = 0;
    if (!kidStride || !port.initCutG) {
      carriedG = false;
      return post({ t: 'scinit', n, dims: Array.from(dims) });
    }
    const carry = port.initCutG(kidsRg, dims, kidStride, kidOff, !retryG);
    if (carry === null) { fail(); return false; }
    carriedG = carry;
    if (carry) feed.find(f => f.name === 'kids').at = n;
    return true;
  };
  // One slab copied out of the immutable interleaved bytes.
  const sendSlab = () => {
    const row = job.feed.find(f => !complete(f));
    if (!row) return true;
    const { name, src, stride, off, at } = row, end = Math.min(n, at + slabBytes), b = new Uint8Array(end - at);
    if (stride === 1) b.set(src.subarray(at, end)); else for (let i = at, o = 0; i < end; i++, o++) b[o] = src[i * stride + off];
    if (!post({ t: 'scslab', name, at, buf: b.buffer }, [b.buffer])) return false;
    row.at = end;
    return job.feed.every(complete);
  };
  const maskChans = mask => chans.filter(s => (mask >> s) & 1).map(s => chan[s]);
  return {
    get state() { return state; },
    get kids() { return kidStride > 0; },
    get fed() { const active = job?.feed; return active?.length ? active.reduce((p, f) => p + f.at, 0) / (n * active.length) : 1; },
    answer(m) {
      if (!m || m.id !== inflight) return;
      inflight = 0; // an older request frees the worker too; poll will post the newest
      if (!job || m.id !== job.id) return;
      if (m.t === 'scfield') {
        port.acceptCutG?.(m.gReady);
        result = { bytes: new Uint8Array(m.buf), mask: job.mask, workerMs: m.ms, totalMs: now() - job.t0 }; job = null; state = 'ready';
      }
      else if (m.t === 'scerror') {
        // A fallback can also handle a mixed cached worker/module pair.
        if (carriedG && m.cutGIncomplete && !retryG) {
          retryG = true; job.posted = false; job.id = ++nextCutJobId; state = 'feeding';
          init(); // workers only speculate on reuse; one ordinary full feed on a rejected carry
        }
        else if (job.resident) { privateOnly = true; job.resident = false; job.posted = false; job.id = ++nextCutJobId; state = 'feeding'; }
        else fail();
      }
    },
    request(mask) {
      if (state === 'error') return;
      const active = feed.filter(f => !f.bit || (f.bit & mask));
      job = { id: ++nextCutJobId, mask, feed: active, t0: now(), posted: false, resident: false }; result = null;
      state = gen === port.gen && active.every(complete) ? 'building' : 'feeding';
    },
    tick() {
      if (result) { const r = result; result = null; return r; }
      if (state === 'error' || !job) return null;
      if (!port.ready()) { fail(); return null; } // makes the worker when there is none yet
      if (gen !== port.gen) { // a new worker (the first one, or the combined-texture rebuild replaced a failed one): everything is sent to it again
        gen = port.gen; if (job.posted) job.id = ++nextCutJobId;
        job.posted = false; job.resident = false; privateOnly = false; retryG = false; inflight = 0; state = 'feeding';
        if (!init()) return null;
      }
      if (job.posted || inflight) return null; // a build still running on the worker: only the newest request is posted, once it answers
      // When every selected private column is already here, both routes send
      // nothing. Keep the existing contiguous planar scan in that case.
      if (!kidStride && !privateOnly && job.feed.some(f => !complete(f)) && port.cutReady?.(dist, n) === true) {
        if (post({ t: 'scbuild', id: job.id, resident: true, kids: false, chans: maskChans(job.mask) })) {
          job.resident = true; state = 'building'; job.posted = true; inflight = job.id;
        }
        return null;
      }
      const t0 = now(); let done = false;
      do done = sendSlab(); while (!done && state !== 'error' && now() - t0 < budgetMs);
      if (done && post({ t: 'scbuild', id: job.id, kids: kidStride > 0, chans: maskChans(job.mask) })) { state = 'building'; job.posted = true; inflight = job.id; }
      return null;
    },
    dispose() { job = null; result = null; state = 'error'; inflight = 0; },
  };
}

// ---- REST ALPHA (alpha-only, GPU only) -------------------------------------------------------------------------------------------------------------------------------------------
// While every dedicated section plane has been still for a short time, the jump-distance channel of the combined texture (clsTex.a, nothing else) is rewritten: for the cut side of every dedicated target the
// distance to the surfaces that can still be hit (the tissue the planes keep) instead of the distance to every class boundary. Class bytes, the creep-skip bits, the child index and the target-1 cut field are not
// touched, and the new byte is max(old, exact), so a ray takes the decisions it takes today with fewer, longer jumps. The seeds drop only where tissue is cut for sure: deeper than Dl behind the plane of its target
// (Dl = the L1 of a unit normal + the largest march step + the trilinear / landing slack + the reserve), never where a kept lower-priority tissue lies behind a cut slot, and every kept child / sibling interface next to
// the cut tissue stays a seed. Plane moves up to the reserve (margin voxels, over the whole box) need no restore: a mix of baked and original bytes is safe for them. The rewritten bytes go to the GPU texture only, from a scratch buffer: the CPU array of the
// combined texture (the page's prepared bytes, which the data cache reads lazily) is never written, so it always holds the original bytes and a restore is an upload of them. Everything pure here (no DOM / GL), self-contained where it runs in the worker (restAlphaBytes, restEdt).
export const REST_RESERVE = 16, REST_STILL = 0.001, REST_MS = 500, REST_FRAMES = 12, REST_GATE_FRAMES = 3, REST_MAX_BUDGET = 4 << 20, REST_BUILD_FRAMES = 1800, REST_SLAB = 1 << 20, REST_HOLD_SLACK = 0.25;

// the exact Euclidean distance (floored, capped at 255) of every voxel to the seed voxels: the passes of euclideanDistanceBytes with the seeds given. Self-contained (worker source).
export function restEdt(seeds, dims) {
  const w = dims[0], h = dims[1], d = dims[2], n = w * h * d, wh = w * h, D = new Int32Array(n), CAP2 = 65536;
  for (let i = 0; i < n; i++) D[i] = seeds[i] ? 0 : CAP2;
  for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) {
    const r = z * wh + y * w; let last = -1;
    for (let x = 0; x < w; x++) { if (D[r + x] === 0) last = x; else if (last >= 0) { const q = x - last, s = q * q; if (s < D[r + x]) D[r + x] = s; } }
    last = -1;
    for (let x = w - 1; x >= 0; x--) { if (D[r + x] === 0) last = x; else if (last >= 0) { const q = last - x, s = q * q; if (s < D[r + x]) D[r + x] = s; } }
  }
  const m = Math.max(h, d), f = new Int32Array(m), v = new Int32Array(m), zs = new Float64Array(m + 1);
  const line = (len, base, stride) => {
    let any = false;
    for (let q = 0; q < len; q++) { const x = D[base + q * stride]; f[q] = x; if (x < CAP2) any = true; }
    if (!any) return;
    let k = 0; v[0] = 0; zs[0] = -1e30; zs[1] = 1e30;
    for (let q = 1; q < len; q++) {
      const fq = f[q] + q * q; let s;
      for (;;) { const p = v[k]; s = (fq - (f[p] + p * p)) / (2 * (q - p)); if (s <= zs[k]) k--; else break; }
      k++; v[k] = q; zs[k] = s; zs[k + 1] = 1e30;
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (zs[k + 1] < q) k++; const p = v[k], e = q - p, g = e * e + f[p]; D[base + q * stride] = g < CAP2 ? g : CAP2; }
  };
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) line(h, z * wh + x, w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) line(d, y * w + x, wh);
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const t = Math.floor(Math.sqrt(D[i])); out[i] = t > 255 ? 255 : t; }
  return out;
}

// The alpha the cut side's jumps use at rest. inp: dims [w, h, d]; dist {data, C} (the distance bytes, every stored channel); chan[s] = the stored channel of slot s (-1: none); cols[s] = Uint8Array(n) class bytes of slot s
// (needed for the slots restNeedCols names); kids = Uint8Array(n) the child index's hide byte (G) or null; kidsFlag[s] = the slot has child segments (a parent's section keeps them); shown = the mask the alpha is for (bit s);
// targets = [{slot (the parent slot for a child target), child (0: the slot itself, else the child index), n: [3] the unit normal in grid-index space, w}] (kept side: n . x - w >= 0); stepMax = the largest march step in
// grid-index units; margin = the reserve (voxels). Returns {alpha: Uint8Array(n) = max(old, exact) for the mask, zLo, zHi (the changed z slices [zLo, zHi)), raised}. Self-contained apart from morph3, restEdt and
// combinedAlphaRange (worker source).
export function restAlphaBytes(inp) {
  const dims = inp.dims, W = dims[0], H = dims[1], DZ = dims[2], n = W * H * DZ, plane = W * H, dist = inp.dist, C = dist.C, dd = dist.data, chan = inp.chan, cols = inp.cols, kids = inp.kids || null, kf = inp.kidsFlag;
  const shown = inp.shown, targets = inp.targets, stepMax = inp.stepMax === undefined ? 3 : inp.stepMax, M = inp.margin === undefined ? 16 : inp.margin, SQ3 = 1.7320508075688772;
  const on = s => ((shown >> s) & 1) === 1 && chan[s] >= 0;
  // per slot a byte of flags: 1 = cut for sure (deeper than Dl behind the plane), 2 = within the wide zone of the cut (kept-child interface seeds), 4 = the position is cut for sure (outside shell), 8 = kept child / sibling tissue
  const flags = [null, null, null, null], cutEx = [false, false, false, false], keptEx = [false, false, false, false];
  const Dl = SQ3 + stepMax + 2.7 + M, Wd = SQ3 + 0.5 + M;
  for (const tg of targets) {
    const s = tg.slot;
    if (!on(s)) continue;
    const cl = cols[s], isChild = tg.child > 0, nx = tg.n[0], ny = tg.n[1], nz = tg.n[2], w = tg.w, kc = tg.child;
    const fl = flags[s] || (flags[s] = new Uint8Array(n));
    cutEx[s] = true;
    if (isChild || kf[s]) keptEx[s] = true;
    for (let z = 0, i = 0; z < DZ; z++) for (let y = 0; y < H; y++) {
      const base = ny * (y + 0.5) + nz * (z + 0.5) - w;
      for (let x = 0; x < W; x++, i++) {
        const d = base + nx * (x + 0.5), g = kids ? kids[i] : 0;
        let f = fl[i];
        if (d < -Dl && (isChild ? g === kc : (!kf[s] || g === 0))) f |= 4;
        if (cl[i] >= 128) {
          if (!isChild) {
            if (kf[s] && g >= 1) f |= 8;
            else { if (d < -Dl) f |= 1; if (d < Wd) f |= 2; }
          } else if (g === kc) { if (d < -Dl) f |= 1; if (d < Wd) f |= 2; }
          else f |= 8;
        }
        fl[i] = f;
      }
    }
  }
  const seeds = new Uint8Array(n), src = new Uint8Array(n), bufL = new Uint8Array(n), bufB = new Uint8Array(n), bufK = new Uint8Array(n);
  for (let s = 0; s < 4; s++) {
    if (!on(s)) continue;
    const ch = chan[s], fl = flags[s], cm = cutEx[s] && fl, cl = cols[s];
    if (cm) {
      // a cut higher-priority slot's edge exposes the kept lower-priority tissue behind it: its seeds stay (that tissue = shown, lower priority, not itself cut for sure unless it is kept child tissue)
      src.fill(0);
      for (let t = s + 1; t < 4; t++) if (on(t)) { const c2 = cols[t], f2 = flags[t]; for (let i = 0; i < n; i++) if (c2[i] >= 128 && (!f2 || (f2[i] & 1) === 0 || (f2[i] & 8) !== 0)) src[i] = 1; }
      morph3(src, bufL, dims, 1);
      for (let i = 0; i < n; i++) src[i] = fl[i] & 1;
      morph3(src, bufB, dims, 1);
      for (let i = 0; i < n; i++) src[i] = cl[i] >= 128 && (fl[i] & 1) === 0 ? 1 : 0;
      morph3(src, bufK, dims, 1);
    }
    for (let i = 0; i < n; i++) {
      if (dd[i * C + ch] !== 0) continue;
      if (cm && bufL[i] === 0 && ((fl[i] & 1) !== 0 || (cl[i] < 128 && (fl[i] & 4) !== 0 && bufB[i] === 1 && bufK[i] === 0))) continue;
      seeds[i] = 1;
    }
  }
  // the kept child / sibling tissue next to the cut tissue is a seed: no class boundary marks it inside its cut parent
  for (let s = 0; s < 4; s++) {
    if (!(cutEx[s] && keptEx[s] && on(s))) continue;
    const fl = flags[s];
    for (let i = 0; i < n; i++) src[i] = (fl[i] & 2) !== 0 ? 1 : 0;
    morph3(src, bufB, dims, 1);
    for (let i = 0; i < n; i++) if (bufB[i] === 1 && (fl[i] & 8) !== 0) seeds[i] = 1;
  }
  const exact = restEdt(seeds, dims), alpha = new Uint8Array(n);
  combinedAlphaRange(dist, chan, shown, alpha, 0, n);
  let zLo = DZ, zHi = 0, raised = 0;
  for (let z = 0; z < DZ; z++) {
    let any = false;
    for (let i = z * plane, e = i + plane; i < e; i++) if (exact[i] > alpha[i]) { alpha[i] = exact[i]; any = true; raised++; }
    if (any) { if (z < zLo) zLo = z; zHi = z + 1; }
  }
  if (zHi === 0) zLo = 0;
  return { alpha, zLo, zHi, raised };
}

// which class columns restAlphaBytes reads: the slot of every target and every shown slot of lower priority behind it; and whether it reads the child index
export function restNeedCols(targets, shown, chan, kidsFlag) {
  const on = s => ((shown >> s) & 1) === 1 && chan[s] >= 0, need = [false, false, false, false];
  let kids = false;
  for (const tg of targets) {
    if (!on(tg.slot)) continue;
    need[tg.slot] = true;
    for (let t = tg.slot + 1; t < 4; t++) if (on(t)) need[t] = true;
    if (tg.child > 0 || kidsFlag[tg.slot]) kids = true;
  }
  return { cols: need, kids };
}

// the plane (object space of the volume mesh: unit normal x y z, offset w, kept side n . p - w >= 0) in grid-index space with a unit normal: out = {n: [3], w}. The texture coordinate is p.x / (2 hx) + 0.5, 0.5 - p.y / (2 hy), p.z / (2 hz) + 0.5
// (the shader's texCoord), the grid index is that times the dims, and a distance in the grid is a distance in the index space (the distance bytes' unit)
export function restPlaneOf(p, halfExt, dims, out) {
  const a0 = p.x * 2 * halfExt[0] / dims[0], a1 = -p.y * 2 * halfExt[1] / dims[1], a2 = p.z * 2 * halfExt[2] / dims[2];
  const c = -p.x * halfExt[0] + p.y * halfExt[1] - p.z * halfExt[2] - p.w, l = Math.hypot(a0, a1, a2) || 1e-30;
  out.n[0] = a0 / l; out.n[1] = a1 / l; out.n[2] = a2 / l; out.w = -c / l;
  return out;
}

// the largest change of the signed distance to the plane over the grid box (index units): the signed distance is affine in the position, so the maximum of the difference is at a corner
export function restPlaneShift(a, b, dims) {
  const dx = a.n[0] - b.n[0], dy = a.n[1] - b.n[1], dz = a.n[2] - b.n[2], dw = a.w - b.w;
  let m = 0;
  for (let i = 0; i < 8; i++) { const v = Math.abs(dx * ((i & 1) !== 0 ? dims[0] : 0) + dy * ((i & 2) !== 0 ? dims[1] : 0) + dz * ((i & 4) !== 0 ? dims[2] : 0) - dw); if (v > m) m = v; }
  return m;
}

// the original alpha (the min over the shown slots' distance bytes, 255 when none: combinedAlphaRange's rule) written straight into the alpha bytes of an RGBA array for the voxels [i0, i1) (a reference of the original bytes; the host does not write the shared array with it)
export function restOrigAlphaInto(dist, chan, mask, rgba, i0, i1) {
  const C = dist.C, d = dist.data;
  let c0 = -1, c1 = -1, c2 = -1, c3 = -1, k = 0;
  for (let s = 0; s < 4; s++) if (chan[s] >= 0 && ((mask >> s) & 1) !== 0) { const c = chan[s]; if (k === 0) c0 = c; else if (k === 1) c1 = c; else if (k === 2) c2 = c; else c3 = c; k++; }
  for (let i = i0; i < i1; i++) {
    const b = i * C; let m = 255, v = 0;
    if (c0 >= 0) { v = d[b + c0]; if (v < m) m = v; }
    if (c1 >= 0) { v = d[b + c1]; if (v < m) m = v; }
    if (c2 >= 0) { v = d[b + c2]; if (v < m) m = v; }
    if (c3 >= 0) { v = d[b + c3]; if (v < m) m = v; }
    rgba[i * 4 + 3] = m;
  }
}

// The host's state machine of the rest alpha (pure: the worker port, the RGBA bytes (read only), the GPU uploads and the clock are injected; vr-view.js feeds it once a frame, tests drive it with fakes).
// o: {dims, rgba (the combined texture's CPU bytes: READ ONLY here, never written; the GPU texture holds them until a rewritten slab goes up), upload(z0, z1) (texSubImage3D of the z slices of rgba: the original bytes),
//   uploadBytes(z0, z1, bytes) (texSubImage3D of the z slices [z0, z1) from bytes = RGBA of W x H x (z1 - z0): the rewritten bytes, from the scratch buffer), version() (optional: the GPU texture's version counter; a change means the texture was re-sent whole from rgba), chan (slot -> stored channel), cls {data, C}, kidsSrc {data, stride, off} | null,
//   toIndex(plane {x, y, z, w} in the mesh's object space, out {n: [3], w}) -> out (restPlaneOf with the volume's extents), port (rebuild.restPort(...): ready, gen, distDone, feedDist(ms), post), now, log(tag, text), stepMax, margin}.
// Phases: idle (counting rest) -> feed (the class columns go to the worker, one slab a frame) -> build (the worker computes) -> apply (the new alpha goes up a slab a frame, through a scratch buffer held only while it lasts) -> baked; any change -> restore
// (the original bytes of rgba go up again a slab a frame) -> idle. frame(ctx) once a frame, ctx = {ok, why, sig (Int32Array), nSig, nT, targets [{slot, child}] per dedicated plane, raw [{x, y, z, w}] the planes as the hand holds them,
//   content (the mask of the alpha bytes), kidsFlag [4], budget (bytes a frame), uploadBusy, src [identity refs]} or null (nothing dedicated). After frame(): held(k) says the plane k must be drawn at applied(k, out) (the plane follows the
//   hand again once the restore is complete), frozen = the dedicated planes' structure changed while the bytes are not original: the host draws the previous frame's section state until idle (blocking = false).
export function createRestAlpha(o) {
  const { dims, rgba, upload, uploadBytes, version = null, chan, cls, kidsSrc = null, toIndex, port, now = () => performance.now(), log = () => {}, stepMax = 3, margin = REST_RESERVE, budgetMs = 2 } = o;
  const plane = dims[0] * dims[1], depth = dims[2], n = plane * depth, limit = margin - REST_HOLD_SLACK;
  let phase = 'idle', job = null, baked = null, flag = '', seqId = 0, fails = 0, memo = null, frozen = false, lastBudget = 512 << 10, scratch = null, scratchPeak = 0;
  const waiters = [], fed = { gen: -1, at: {} }, hold = { frames: 0, max: 0 }, rest = { since: -1, frames: 0, raw: new Float64Array(16), nT: 0, sig: new Int32Array(0), nSig: -1 };
  const ia = { n: [0, 0, 0], w: 0 }, ib = { n: [0, 0, 0], w: 0 }, po = { x: 0, y: 0, z: 0, w: 0 }, applied = new Float64Array(16), heldFlag = new Uint8Array(4);
  const slices = b => Math.max(1, Math.floor((b > 0 ? b : lastBudget) / (plane * 4)));
  const sigSame = (c, x) => {
    if (!c || c.nSig !== x.nSig || c.nT !== x.nT) return false;
    for (let i = 0; i < c.nSig; i++) if (c.sig[i] !== x.sig[i]) return false;
    return true;
  };
  const srcSame = (a, b) => {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  };
  const idxOfArr = (arr, off, out) => { po.x = arr[off]; po.y = arr[off + 1]; po.z = arr[off + 2]; po.w = arr[off + 3]; return toIndex(po, out); };
  const shiftRaw = (v, arr, off) => restPlaneShift(toIndex(v, ia), idxOfArr(arr, off, ib), dims);
  const movedFrom = (c, arr) => { for (let k = 0; k < c.nT; k++) if (shiftRaw(c.raw[k], arr, 4 * k) > REST_STILL) return true; return false; };
  const settle = () => { while (waiters.length) waiters.shift()(); };
  const toIdle = () => { phase = 'idle'; job = null; baked = null; scratch = null; rest.since = -1; rest.frames = 0; settle(); };
  const cancelJob = why => { log('restAlpha', 'bake cancelled: ' + why); job = null; phase = 'idle'; rest.since = -1; rest.frames = 0; fails++; settle(); };
  const memoize = (c, budget) => { memo = { sig: Int32Array.from(c.sig.subarray(0, c.nSig)), nSig: c.nSig, nT: c.nT, raw: Float64Array.from(c.raw.slice(0, c.nT).flatMap(v => [v.x, v.y, v.z, v.w])), content: c.content, budget }; };
  const refused = c => !!memo && c.content === memo.content && sigSame(c, memo) && !movedFrom(c, memo.raw) && !(memo.budget > 0 && c.budget > memo.budget);
  const startJob = c => {
    if (n * 4 > 3 * REST_MAX_BUDGET) { log('restAlpha', 'no bake: the volume (' + n * 4 + ' bytes) is above three frames of the largest upload budget (' + 3 * REST_MAX_BUDGET + ')'); memoize(c, 0); return; }
    if (!port.ready()) { log('restAlpha', 'no bake: no worker'); memoize(c, 0); return; }
    const need = restNeedCols(c.targets.slice(0, c.nT), c.content, chan, c.kidsFlag), feed = [];
    for (let s = 0; s < 4; s++) if (need.cols[s]) feed.push({ name: 'c' + s, src: cls.data, stride: cls.C, off: chan[s] });
    if (need.kids) {
      if (!kidsSrc) { log('restAlpha', 'no bake: the child index is missing'); memoize(c, 0); return; }
      feed.push({ name: 'g', src: kidsSrc.data, stride: kidsSrc.stride, off: kidsSrc.off });
    }
    const planes = new Float64Array(4 * c.nT);
    for (let k = 0; k < c.nT; k++) { const v = c.raw[k]; planes[4 * k] = v.x; planes[4 * k + 1] = v.y; planes[4 * k + 2] = v.z; planes[4 * k + 3] = v.w; }
    job = { id: ++seqId, gen: port.gen, sig: Int32Array.from(c.sig.subarray(0, c.nSig)), nSig: c.nSig, nT: c.nT, planes, content: c.content, src: c.src.slice(), targets: c.targets.slice(0, c.nT).map(t => ({ slot: t.slot, child: t.child })), kidsFlag: Array.from(c.kidsFlag), need, feed, answer: null, failed: '', waited: 0, t0: now() };
    phase = 'feed';
  };
  // the class columns, one slab (a copy, transferred) a call while time is left; true = the worker has everything the build reads
  const feedStep = () => {
    if (!port.distDone()) { port.feedDist(budgetMs); return false; }
    if (fed.gen !== port.gen) { if (!port.post({ t: 'rcinit', n, dims: Array.from(dims) })) { job.failed = 'worker gone'; return false; } fed.gen = port.gen; fed.at = {}; }
    const t0 = now();
    for (;;) {
      const row = job.feed.find(f => (fed.at[f.name] || 0) < n);
      if (!row) return true;
      const at = fed.at[row.name] || 0, end = Math.min(n, at + REST_SLAB), b = new Uint8Array(end - at);
      if (row.stride === 1) b.set(row.src.subarray(at, end)); else for (let i = at, q = 0; i < end; i++, q++) b[q] = row.src[i * row.stride + row.off];
      if (!port.post({ t: 'rcslab', name: row.name, at, buf: b.buffer }, [b.buffer])) { job.failed = 'worker gone'; return false; }
      fed.at[row.name] = end;
      if (now() - t0 >= budgetMs) return !job.feed.find(f => (fed.at[f.name] || 0) < n);
    }
  };
  const postBuild = () => {
    const targets = [];
    for (let k = 0; k < job.nT; k++) { const p = idxOfArr(job.planes, 4 * k, ia); targets.push({ slot: job.targets[k].slot, child: job.targets[k].child, n: [p.n[0], p.n[1], p.n[2]], w: p.w }); }
    return port.post({ t: 'rcbuild', id: job.id, n, dims: Array.from(dims), chan: Array.from(chan), kidsFlag: job.kidsFlag, kids: job.need.kids, need: job.need.cols, shown: job.content, targets, stepMax, margin });
  };
  const buildStep = (c, ok) => {
    let why = '';
    if (job.failed) { log('restAlpha', 'no bake: ' + job.failed); memoize(c || { sig: job.sig, nSig: job.nSig, nT: job.nT, raw: [], content: job.content }, 0); job = null; phase = 'idle'; settle(); return; }
    if (!ok) why = (c && c.why) || 'not eligible';
    else if (!sigSame(c, job)) why = 'targets changed';
    else if (c.content !== job.content) why = 'shown set changed';
    else if (!srcSame(c.src, job.src)) why = 'source changed';
    else if (port.gen !== job.gen) why = 'worker replaced';
    else if (movedFrom(c, job.planes)) why = 'plane moved';
    if (why) { cancelJob(why); return; }
    if (phase === 'feed') { if (feedStep()) { if (postBuild()) { phase = 'build'; job.waited = 0; } else job.failed = 'worker gone'; } return; }
    if (job.answer) { answerStep(c); return; }
    if (++job.waited > REST_BUILD_FRAMES) { log('restAlpha', 'no bake: the worker did not answer in ' + REST_BUILD_FRAMES + ' frames'); memoize(c, 0); job = null; phase = 'idle'; settle(); }
  };
  const answerStep = c => {
    const a = job.answer, same = Array.isArray(a.dims) && a.dims.length === 3 && a.dims.every((d, i) => d === dims[i]) && a.shown === job.content && a.buf && a.buf.byteLength === n;
    if (!same) { log('restAlpha', 'no bake: the answer does not match the request'); job = null; phase = 'idle'; settle(); return; }
    const rows = a.zHi - a.zLo, k = slices(c.budget), frames = rows > 0 ? Math.ceil(rows / k) : 0;
    if (rows <= 0) { log('restAlpha', 'no bake: nothing changes'); memoize(c, 0); job = null; phase = 'idle'; settle(); return; }
    if (frames > REST_GATE_FRAMES) {
      log('restAlpha', 'no bake: restoring ' + rows + ' slices (' + rows * plane * 4 + ' bytes) takes ' + frames + ' frames at ' + c.budget + ' bytes a frame, the limit is ' + REST_GATE_FRAMES);
      memoize(c, c.budget); job = null; phase = 'idle'; settle(); return;
    }
    const idx = [];
    for (let q = 0; q < job.nT; q++) { const p = idxOfArr(job.planes, 4 * q, ia); idx.push({ n: [p.n[0], p.n[1], p.n[2]], w: p.w }); }
    baked = { sig: job.sig, nSig: job.nSig, nT: job.nT, planes: job.planes, idx, content: job.content, src: job.src, z0: a.zLo, z1: a.zHi, zNext: a.zLo, alpha: new Uint8Array(a.buf), restore: null, ver: version ? version() : 0 };
    log('restAlpha', 'bake ready: ' + a.raised + ' bytes raised in z ' + a.zLo + '..' + a.zHi + ', worker ' + a.ms + ' ms, total ' + Math.round(now() - job.t0) + ' ms, ' + frames + ' frame(s) to write');
    job = null; phase = 'apply'; fails = 0;
  };
  // the rewritten bytes of the next slab: the RGBA of the shared array with the baked alpha, in a scratch buffer (never in the shared array), sent to the GPU texture only; the buffer is held until the apply is done or given up
  const applyStep = c => {
    if (c.uploadBusy) return;
    const b = baked, k = slices(c.budget), z0 = b.zNext, z1 = Math.min(b.z1, z0 + k), a = b.alpha, cnt = (z1 - z0) * plane, need = cnt * 4;
    if (!scratch || scratch.length < need) { scratch = new Uint8Array(Math.max(need, Math.min(k, b.z1 - b.z0) * plane * 4)); if (scratch.length > scratchPeak) scratchPeak = scratch.length; }
    const s = scratch.subarray(0, need);
    s.set(rgba.subarray(z0 * plane * 4, z1 * plane * 4));
    for (let i = 0, j = z0 * plane; i < cnt; i++, j++) s[i * 4 + 3] = a[j];
    uploadBytes(z0, z1, s); b.zNext = z1;
    if (z1 >= b.z1) { b.alpha = null; scratch = null; phase = 'baked'; log('restAlpha', 'baked: z ' + b.z0 + '..' + b.z1); }
  };
  const startRestore = (why, c) => {
    const b = baked;
    b.alpha = null; scratch = null; b.restore = { z: b.z0, end: b.zNext }; phase = 'restore'; hold.frames = 0; hold.max = 0; b.t0 = now(); b.frames = 0;
    log('restAlpha', 'restore: ' + why + ', z ' + b.z0 + '..' + b.zNext + ', ' + (b.zNext - b.z0) * plane * 4 + ' bytes');
    if (c && c.budget > 0) lastBudget = c.budget;
  };
  const restoreStep = c => {
    const b = baked, r = b.restore, k = slices(c ? c.budget : 0), z0 = r.z, z1 = Math.min(r.end, z0 + k);
    if (z1 > z0) upload(z0, z1); // the original bytes: the shared array was never written
    r.z = z1; b.frames++;
    if (z1 >= r.end) {
      log('restAlpha', 'restored in ' + b.frames + ' frame(s)');
      if (hold.frames > 0) log('restHold', 'frames=' + hold.frames + ' maxShift=' + hold.max.toFixed(2) + ' reserve=' + margin);
      toIdle();
      return;
    }
    // the plane drawn is held at the reserve while the bytes are not all original: the bytes are safe for a plane within the reserve of the baked one, whatever mix of baked and original they are
    if (c && sigSame(c, b)) {
      let any = false;
      for (let q = 0; q < b.nT; q++) {
        const sh = restPlaneShift(toIndex(c.raw[q], ia), b.idx[q], dims);
        if (sh <= limit) continue;
        // the largest step of the hand's plane from the baked one that keeps the shift within the limit (bisection on the blend of the two planes)
        const v = c.raw[q], bp = b.planes, o4 = 4 * q;
        let lo = 0, hi = 1;
        for (let it = 0; it < 24; it++) {
          const m = (lo + hi) / 2;
          let nx = bp[o4] + (v.x - bp[o4]) * m, ny = bp[o4 + 1] + (v.y - bp[o4 + 1]) * m, nz = bp[o4 + 2] + (v.z - bp[o4 + 2]) * m;
          const l = Math.hypot(nx, ny, nz);
          if (l < 1e-9) { hi = m; continue; }
          nx /= l; ny /= l; nz /= l;
          po.x = nx; po.y = ny; po.z = nz; po.w = bp[o4 + 3] + (v.w - bp[o4 + 3]) * m;
          if (restPlaneShift(toIndex(po, ia), b.idx[q], dims) <= limit) lo = m; else hi = m;
        }
        let nx = bp[o4] + (v.x - bp[o4]) * lo, ny = bp[o4 + 1] + (v.y - bp[o4 + 1]) * lo, nz = bp[o4 + 2] + (v.z - bp[o4 + 2]) * lo;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        applied[o4] = nx; applied[o4 + 1] = ny; applied[o4 + 2] = nz; applied[o4 + 3] = bp[o4 + 3] + (v.w - bp[o4 + 3]) * lo;
        heldFlag[q] = 1; any = true;
        if (sh > hold.max) hold.max = sh;
      }
      if (any) { if (hold.frames === 0) log('restHold', 'start: a plane is held at the reserve of ' + margin + ' voxels until the original alpha is back'); hold.frames++; }
    }
  };
  const bakedStep = (c, ok) => {
    const b = baked;
    let why = flag;
    flag = '';
    if (!why) {
      if (!ok) why = (c && c.why) || 'not eligible';
      else if (!sigSame(c, b)) why = 'targets changed';
      else if (c.content !== b.content) why = 'shown set changed';
      else if (!srcSame(c.src, b.src)) why = 'source changed';
      else if (movedFrom(c, b.planes)) why = 'plane moved';
    }
    if (why) { startRestore(why, c); restoreStep(c); return; }
    if (phase === 'apply') applyStep(c);
  };
  const idleStep = (c, ok) => {
    if (!ok) { rest.since = -1; rest.frames = 0; return; }
    const t = now(), nT = c.nT;
    let same = rest.since >= 0 && sigSame(c, rest);
    if (same) for (let k = 0; k < nT; k++) if (shiftRaw(c.raw[k], rest.raw, 4 * k) > REST_STILL) { same = false; break; }
    if (!same) {
      rest.since = t; rest.frames = 0; rest.nT = nT; rest.nSig = c.nSig; rest.sig = Int32Array.from(c.sig.subarray(0, c.nSig));
      if (rest.raw.length < 4 * nT) rest.raw = new Float64Array(4 * nT);
      for (let k = 0; k < nT; k++) { const v = c.raw[k]; rest.raw[4 * k] = v.x; rest.raw[4 * k + 1] = v.y; rest.raw[4 * k + 2] = v.z; rest.raw[4 * k + 3] = v.w; }
      return;
    }
    rest.frames++;
    if (t - rest.since < REST_MS * (1 << Math.min(fails, 3)) || rest.frames < REST_FRAMES) return;
    if (refused(c)) return;
    startJob(c);
  };
  return {
    get phase() { return phase; },
    // the bytes are not (all) the original ones: a change of the shown set, the hidden state, the data, the child index or a part taken out has to wait (drain)
    get holding() { return phase === 'apply' || phase === 'baked' || phase === 'restore'; },
    get busy() { return phase !== 'idle'; },
    // the scratch buffer held now / the largest one held so far (bytes)
    get scratchBytes() { return scratch ? scratch.length : 0; },
    get scratchPeakBytes() { return scratchPeak; },
    get frozen() { return frozen; },
    held: k => heldFlag[k] === 1,
    applied(k, out) { out.x = applied[4 * k]; out.y = applied[4 * k + 1]; out.z = applied[4 * k + 2]; out.w = applied[4 * k + 3]; return out; },
    answer(m) {
      if (phase === 'disposed' || !job || !m || m.id !== job.id) return;
      if (m.t === 'rcerror') job.failed = String(m.message || 'error');
      else job.answer = m;
    },
    frame(c) {
      if (phase === 'disposed') return;
      // the texture was re-sent whole from the shared array (its version moved): the GPU holds the original bytes, so there is nothing to restore
      if (version && baked && phase !== 'idle' && version() !== baked.ver) { log('restAlpha', 'the texture was re-sent from the original bytes: nothing to restore'); heldFlag.fill(0); frozen = false; toIdle(); return; }
      if (c && c.budget > 0) lastBudget = c.budget;
      heldFlag.fill(0);
      const ok = !!(c && c.ok);
      if (phase === 'idle') idleStep(c, ok);
      else if (phase === 'feed' || phase === 'build') buildStep(c, ok);
      else if (phase === 'apply' || phase === 'baked') bakedStep(c, ok);
      else if (phase === 'restore') restoreStep(c);
      frozen = (phase === 'apply' || phase === 'baked' || phase === 'restore') && !sigSame(c, baked);
    },
    // an event the host cannot defer: the bytes go back to the original ones (the next frame call writes the first slab)
    invalidate(why) {
      if (phase === 'feed' || phase === 'build') cancelJob(why || 'invalidated');
      else if ((phase === 'apply' || phase === 'baked') && !flag) flag = why || 'invalidated';
    },
    // resolves once the bytes are the original ones and nothing is being made
    drain(why) {
      if (phase === 'disposed' || phase === 'idle') return Promise.resolve();
      this.invalidate(why || 'drain');
      if (phase === 'idle') return Promise.resolve();
      return new Promise(r => waiters.push(r));
    },
    // the session ends or the data goes: the shared CPU array was never written, so there is nothing to put back (the GPU texture goes with the data)
    dispose() {
      if (phase === 'disposed') return;
      phase = 'disposed'; job = null; baked = null; scratch = null; flag = ''; frozen = false; heldFlag.fill(0);
      try { port.post({ t: 'rcfree' }); } catch { /* gone */ }
      settle();
    },
  };
}
