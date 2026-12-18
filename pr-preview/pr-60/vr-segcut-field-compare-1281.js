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
import { euclideanDistanceBytes,morph3 } from './distance-field-compare-1281.js?v=compare-1281';

// P is zero outside G. For sparse G, evaluate the exact 3x3x3
// support only where it can contribute; dense data uses the same pass.
export function sparseCutKeptClass(soft,kids,dims) {
  const [w,h,d]=dims, wh=w*h, n=wh*d;
  if(soft.length!==n||kids.length!==n)return null;
  let active=0;
  const limit=n>>>4;
  for(let i=0;i<n;i++)if(kids[i]&&++active>limit)return null;
  if(!active)return {inside:null,any:false};
  const inside=new Uint8Array(n);
  let any=false;
  for(let i=0;i<n;i++){
    if(!kids[i])continue;
    if(soft[i]>=128){inside[i]=1;any=true;continue}
    const x=i%w,y=((i/w)|0)%h,z=(i/wh)|0;
    find:for(let k=Math.max(0,z-1),k1=Math.min(d-1,z+1);k<=k1;k++)
      for(let j=Math.max(0,y-1),j1=Math.min(h-1,y+1);j<=j1;j++)
        for(let a=Math.max(0,x-1),a1=Math.min(w-1,x+1),q=k*wh+j*w+a;a<=a1;a++,q++)
          if(!kids[q]&&soft[q]>=128){inside[i]=1;any=true;break find}
  }
  return {inside,any};
}

// the field bytes. soft: Uint8Array(n) the cut slot's class bytes (>= 128 inside), kids: Uint8Array(n) the child index's hide byte (G) or null (no child: every voxel of the slot is cut),
// dists: [Uint8Array(n)] the distance bytes of the other shown slots, dims [w, h, d]. keep: an object the caller holds for the same soft / kids (or null): keep.pd = the distance field of P, made once and reused by the
// next calls (only the min over dists is made again). Without kids P is empty (every voxel of the slot is hidden, its dilation lands on hidden voxels only) and its distance field is 255 everywhere: no pass is made then.
// Self-contained apart from euclideanDistanceBytes / morph3 (part of the worker's source). The bytes returned are a new array (transferable).
export function segCutFieldBytes(soft, kids, dists, dims, keep = null) {
  const n = dims[0] * dims[1] * dims[2];
  let out;
  if (kids) {
    let pd = keep && keep.pd && keep.pd.length === n ? keep.pd : null;
    if (!pd) {
      const sparse = sparseCutKeptClass(soft,kids,dims);
      if (sparse) {
        pd = sparse.any
          ? euclideanDistanceBytes(sparse.inside, dims, null, true, sparse.inside)
          : new Uint8Array(n).fill(255);
      } else {
        // For the existing one-channel cut, G==0 is exactly hidden.
        // P = (S and G) or (not S and G beside a hidden S).
        // Reuse the hidden mask as P and the morphology bytes as EDT
        // scratch; overwrite P only when none of the passes read it.
        const P = new Uint8Array(n), b = new Uint8Array(n);
        for(let i=0;i<n;i++)P[i]=!kids[i]&&soft[i]>=128?1:0;
        morph3(P,b,dims,1);
        for(let i=0;i<n;i++)P[i]=kids[i]&&(soft[i]>=128||b[i])?1:0;
        pd = euclideanDistanceBytes(P, dims, { b,binary:true }, false, P);
      }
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
let nextCutJobId = 0, nextCutInputId = 0;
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
  let input = 0, resend = false, recoverUsed = 0, inflightMask = 0, inflightFinal = false;
  let failedMasks = 0, hardError = false;
  const fail = (maskLocal = false) => {
    if (maskLocal && job) { failedMasks |= 1 << job.mask; resend = true; }
    else hardError = true; // unknown calculation failure, lost port, or disposal
    state = 'error'; job = null; result = null; inflight = 0;
  };
  const post = (msg, tr) => { if (!port.post(msg, tr)) { fail(); return false; } return true; };
  const complete = f => f.at >= n;
  const init = (allowCarry) => {
    input = ++nextCutInputId; // cut source generation, independent of visibility/build ID
    for (const f of feed) f.at = 0;
    if (!kidStride || !port.initCutG) {
      return post({ t: 'scinit', input, n, dims: Array.from(dims) });
    }
    const carry = port.initCutG(kidsRg, dims, kidStride, kidOff, allowCarry, input);
    if (carry === null) { fail(); return false; }
    if (carry) feed.find(f => f.name === 'kids').at = n;
    return true;
  };
  // One slab copied out of the immutable interleaved bytes.
  const sendSlab = () => {
    const row = job.feed.find(f => !complete(f));
    if (!row) return true;
    const { name, src, stride, off, at } = row, end = Math.min(n, at + slabBytes), b = new Uint8Array(end - at);
    if (stride === 1) b.set(src.subarray(at, end)); else for (let i = at, o = 0; i < end; i++, o++) b[o] = src[i * stride + off];
    if (!post({ t: 'scslab', input, name, at, buf: b.buffer }, [b.buffer])) return false;
    row.at = end;
    return job.feed.every(complete);
  };
  const maskChans = mask => chans.filter(s => (mask >> s) & 1).map(s => chan[s]);
  return {
    get state() { return state; },
    get kids() { return kidStride > 0; },
    get fed() { const active = job?.feed; return active?.length ? active.reduce((p, f) => p + f.at, 0) / (n * active.length) : 1; },
    answer(m) {
      if (!m || m.input !== input || m.id !== inflight) return;
      inflight = 0; // an older request frees the worker too; poll will post the newest
      if (!job || m.id !== job.id) {
        // A superseded job cannot publish a result, but an exhausted,
        // known input failure still belongs to its original visibility.
        if (inflightFinal && m.t === 'scerror' &&
            (m.cutInputIncomplete === true || m.sharedInvalid === true)) {
          failedMasks |= 1 << inflightMask;
          resend = true;
          if (job?.mask === inflightMask) fail(true);
          else if (job) state = 'feeding';
        }
        return;
      }
      if (m.t === 'scfield') {
        port.acceptCutG?.(m.gReady);
        result = { bytes: new Uint8Array(m.buf), mask: job.mask, input: m.input, fieldJob: m.id, workerMs: m.ms, totalMs: now() - job.t0 }; job = null; state = 'ready';
      }
      else if (m.t === 'scerror') {
        if (m.cutInputIncomplete === true) {
          if (recoverUsed & (1 << job.mask)) { fail(true); return; }
          recoverUsed |= 1 << job.mask; // one delayed exact private re-feed
          job.posted = false; job.id = ++nextCutJobId; job.recoverAt = now() + 750;
          resend = true; state = 'feeding';
        }
        else if (job.resident && m.sharedInvalid === true && !(recoverUsed & (1 << job.mask))) {
          recoverUsed |= 1 << job.mask; // the shared-to-private fallback uses the same retry budget
          privateOnly = true; job.resident = false; job.feed = job.privateFeed;
          job.posted = false; job.id = ++nextCutJobId; state = 'feeding';
        }
        else fail(m.sharedInvalid === true);
      }
    },
    request(mask) {
      if (hardError) return;
      if (failedMasks & (1 << mask)) {
        // Keep the budget spent for this exact mask. A new mask is independent.
        job = null; result = null; state = 'error'; return;
      }
      const active = feed.filter(f => !f.bit || (f.bit & mask));
      job = { id: ++nextCutJobId, mask, feed: active, privateFeed: active, t0: now(), posted: false, resident: false }; result = null;
      state = !resend && gen === port.gen && active.every(complete) ? 'building' : 'feeding';
    },
    tick() {
      if (result) { const r = result; result = null; return r; }
      if (state === 'error' || !job || (job.recoverAt && now() < job.recoverAt)) return null;
      if (job.recoverAt) job.recoverAt = 0;
      if (!port.ready()) { fail(); return null; } // makes the worker when there is none yet
      if (gen !== port.gen || resend) { // a new worker or a verified incomplete input: send exact columns again
        gen = port.gen; if (job.posted) job.id = ++nextCutJobId;
        job.posted = false; job.resident = false; job.feed = job.privateFeed; privateOnly = resend; resend = false; inflight = 0; state = 'feeding';
        if (!init(!privateOnly)) return null;
      }
      if (job.posted || inflight) return null; // a build still running on the worker: only the newest request is posted, once it answers
      // Reuse the exact immutable distance array already present for the
      // ordinary body. The cut's class and nearest-child columns still have
      // to reach this worker. If the worker cannot reuse its body array,
      // re-read the private feed once; never build on incomplete inputs.
      if (!job.resident && !privateOnly && job.privateFeed.some(f => f.bit && !complete(f)) &&
          (kidStride ? port.cutReadyKids?.(dist, n) : port.cutReady?.(dist, n)) === true) {
        job.resident = true;
        job.feed = kidStride ? job.privateFeed.filter(f => !f.bit) : [];
      }
      const t0 = now(); let done = false;
      do done = sendSlab(); while (!done && state !== 'error' && now() - t0 < budgetMs);
      if (done && post({ t: 'scbuild', input, id: job.id, resident: job.resident, kids: kidStride > 0, chans: maskChans(job.mask) })) { state = 'building'; job.posted = true; inflight = job.id; inflightMask = job.mask; inflightFinal = !!(recoverUsed & (1 << inflightMask)); }
      return null;
    },
    dispose() { fail(); },
  };
}
