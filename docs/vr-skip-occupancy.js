// VR creep skip: the occupancy bits of the combined classification + distance texture (VR max-zoom cost). Pure helpers: no three.js, no DOM.
//
// What the VR volume shader (vr-view.js, the VRL_OPAQUE tight loop) spends its time on at max zoom: "creep" samples. The ray is within ~2.7
// voxels of a shown surface (so the distance field gives no jump: alpha byte <= 2) and not inside any shown segment: the sample fetches the
// classification texture (16-64 MB, one trilinear RGBA8 fetch) only to learn "outside, keep going". Those samples can be answered from one
// bit each: the trilinear value of a sample lies in its dual cell c0..c0+1 (c0 = floor(p), p = texCoord * dims - 0.5), and when
//   - every shown channel's byte is <= 127 at all eight corners (the filtered value stays below 0.5: not inside), and
//   - the alpha byte (the combined distance) is <= 2 at all eight corners (the filtered value stays below the jump threshold 2.7),
// the original loop classifies the sample as "outside, no jump" with certainty. That is the bit, one per dual cell, packed 4x4x4 = 64 bits
// per texel of an RG32UI texture (2 MB at 256^3; the shader reads one texel per block of 4^3 cells and tests bits for as long as the ray
// stays in the block).
//
// The bits depend on the SHOWN set (which channels count as inside) and on the alpha bytes (min distance over the shown segments), so they
// are built from the combined texture's final bytes for one mask and are valid only while the GPU holds exactly those bytes (vr-view.js: useSkip
// is 0 during a combo rebuild and until the bits of the new state are uploaded). A shown set that is a subset of the built mask stays valid
// (fewer channels can only make more cells empty); a larger one does not.
//
// Exactness is the contract: a bit may only be set when the original would have decided "outside, no jump" for every sample of the dual cell.
// Cells at the border of the grid (c0 < 0 or c0 >= dims - 1: the clamp-to-edge corner) never get a bit.

export const SKIP_INSIDE_BYTE = 128; // a classification byte >= 128 is >= 0.5 once divided by 255: inside (the shader tests q - 0.5 >= 0)
export const SKIP_MAX_DD = 2; // an alpha byte <= 2 never reaches the jump threshold (dd >= 2.7) after filtering
export const SKIP_BLOCK = 4;

// texels of the occupancy texture for a classification grid of `dims` [w, h, d]
export const skipGrid = dims => [Math.ceil(dims[0] / SKIP_BLOCK), Math.ceil(dims[1] / SKIP_BLOCK), Math.ceil(dims[2] / SKIP_BLOCK)];

// the channels (0..3) of the segments in `mask` (bit s = segment slot s), chan[s] = channel of slot s (-1: none)
export function skipChannels(chan, mask) {
 const on = [false, false, false, false];
 for (let s = 0; s < 4; s++) if (chan[s] >= 0 && chan[s] < 4 && ((mask >> s) & 1)) on[chan[s]] = true;
 return on;
}

// data: RGBA bytes of the combined texture (channels 0..2 = classification, alpha = distance), cls4: R bytes of channel 3 (or null),
// dims [w, h, d], chan / mask as skipChannels. Returns a job: tick(budgetMs, now) builds whole z slabs until the budget is spent and returns true
// when done; bits = Uint32Array (2 words per block, block index (bz * by + by) * bx + bx, word = (z & 3) >> 1, bit = x & 3 | (y & 3) << 2 | ((z & 3) & 1) << 4).
// A channel in the mask whose bytes are missing (channel 3 without cls4) makes nothing skippable (fail-safe: no bits).
// box = {lo: [x, y, z], size: [w, h, d]} (a box of the grid `dims`; vr-view.js: a baked box): data / cls4 are then that box's bytes only (x fastest, as partBakeCrop
// gives them), and only the cells whose eight corners all lie in the box (c0 = lo .. lo + size - 2 on each axis) are built, each bit set or cleared; every other bit
// of `out` is left as it is (out of the wrong length or none: a new array, zero outside the box's cells). Missing bytes / a box outside the grid: the box's cells
// (those in the grid) are cleared, nothing else changes.
// distance overrides the alpha bytes when a dedicated section uses a separate R8 distance texture.
export function createSkipBuild({ data, cls4 = null, dims, chan, mask, out = null, box = null, distance = null }) {
 const [bx, by, bz] = skipGrid(dims), nWords = bx * by * bz * 2;
 const [ox, oy, oz] = box ? box.lo : [0, 0, 0], [w, h, d] = box ? box.size : dims, plane = w * h;
 const inGrid = !box || (ox >= 0 && oy >= 0 && oz >= 0 && ox + w <= dims[0] && oy + h <= dims[1] && oz + d <= dims[2]);
 const bits = out && out.length === nWords ? (box ? out : out.fill(0)) : new Uint32Array(nWords), on = skipChannels(chan, mask);
 const ok = inGrid && data && data.length >= plane * d * 4 && w >= 2 && h >= 2 && d >= 2 && !(on[3] && !(cls4 && cls4.length >= plane * d)) && (!distance || distance.length >= plane * d);
 const c0 = on[0], c1 = on[1], c2 = on[2], c3 = on[3];
 let ePrev = null, eCur = null, aPrev = null, aCur = null, z = 0, done = !ok;
 if (ok) { ePrev = new Uint8Array(plane); eCur = new Uint8Array(plane); aPrev = new Uint8Array(plane); aCur = new Uint8Array(plane); }
 else if (box) { // fail-safe: no bit in the box's cells (clipped to the grid's cells)
  const x0 = Math.max(0, ox), y0 = Math.max(0, oy), z0 = Math.max(0, oz), x1 = Math.min(dims[0] - 1, ox + w - 1), y1 = Math.min(dims[1] - 1, oy + h - 1), z1 = Math.min(dims[2] - 1, oz + d - 1);
  for (let gz = z0; gz < z1; gz++) for (let gy = y0; gy < y1; gy++) for (let gx = x0; gx < x1; gx++) bits[(((gz >> 2) * by + (gy >> 2)) * bx + (gx >> 2)) * 2 + ((gz & 3) >> 1)] &= ~(1 << (((gx & 3) | ((gy & 3) << 2)) + (((gz & 3) & 1) << 4)));
 }
 // empty texel: no shown channel inside, alpha within the creep range
 const fillE = (e, zz) => {
  const base = zz * plane;
  for (let i = 0; i < plane; i++) {
   const o = (base + i) * 4;
   let v = (distance ? distance[base + i] : data[o + 3]) <= SKIP_MAX_DD ? 1 : 0;
   if (v) {
    if (c0 && data[o] >= SKIP_INSIDE_BYTE) v = 0;
    else if (c1 && data[o + 1] >= SKIP_INSIDE_BYTE) v = 0;
    else if (c2 && data[o + 2] >= SKIP_INSIDE_BYTE) v = 0;
    else if (c3 && cls4[base + i] >= SKIP_INSIDE_BYTE) v = 0;
   }
   e[i] = v;
  }
 };
 // A[x, y] of slab zz = the four texels (x..x+1, y..y+1) empty
 const fillA = (a, e) => {
  for (let y = 0; y < h - 1; y++) {
   const r = y * w;
   for (let x = 0; x < w - 1; x++) a[r + x] = e[r + x] & e[r + x + 1] & e[r + w + x] & e[r + w + x + 1];
  }
 };
 const step = () => {
  // slab z: its E and A; the dual cells of slab z - 1 = A(z - 1) & A(z) (grid cell = box cell + lo)
  fillE(eCur, z); fillA(aCur, eCur);
  if (z > 0) {
   const zc = oz + z - 1, zl = zc & 3, word = zl >> 1, shift = (zl & 1) << 4, bzI = zc >> 2;
   for (let y = 0; y < h - 1; y++) {
    const gy = oy + y, r = y * w, rowBlk = ((bzI * by + (gy >> 2)) * bx) * 2 + word, yb = (gy & 3) << 2;
    for (let x = 0; x < w - 1; x++) {
     const gx = ox + x, k = rowBlk + (gx >> 2) * 2, m = 1 << (((gx & 3) | yb) + shift);
     if (aPrev[r + x] & aCur[r + x]) bits[k] |= m;
     else if (box) bits[k] &= ~m;
    }
   }
  }
  let t = aPrev; aPrev = aCur; aCur = t; t = ePrev; ePrev = eCur; eCur = t;
  z++;
  if (z >= d) { done = true; ePrev = eCur = aPrev = aCur = null; }
 };
 return {
  bits,
  get done() { return done; },
  get progress() { return d ? z / d : 1; },
  tick(budgetMs = 2, now = () => performance.now()) {
   if (done) return true;
   const t0 = now();
   do step(); while (!done && now() - t0 < budgetMs);
   return done;
  },
 };
}

// the whole build at once (harness, tests, a synchronous first build; vr-part-view.js partBakeRun: a baked box on the part-set worker, args.box)
export function buildSkipOccupancy(args) {
 const job = createSkipBuild(args);
 job.tick(Infinity, () => 0);
 return job.bits;
}

// useSkip for this frame (vr-view.js): 1 only when the bits describe exactly what the GPU holds and cover what the shader shows.
//  built: mask the bits were built for (-1: none / still building); content: the combined texture's mask once its upload is complete (-1: unknown / mixed);
//  busy: a combo rebuild is running; shown: the shader's shown set (bit s = segment slot s); off: the user's / URL's switch
export function skipUsable({ built, content, busy, shown, off }) {
 if (off || busy || built < 0 || content < 0 || built !== content) return 0;
 return (shown & ~built) === 0 ? 1 : 0;
}

// The per-session state of vr-view.js (one per grid texture): builds the bits for the mask the combined texture holds, a little per frame, and says
// each frame whether the shader may use them. step() once per frame with
//  data / cls4: the combined texture's bytes (read live: they are final whenever busy is false), busy: a combo rebuild is running, content: the mask
//  the texture holds (-1: unknown), shown: the shader's shown set, off: the switch.
// Returns {use, tex}: use = the useSkip uniform, tex = the bits' texture when use is 1. A rebuild (busy) or a mask change drops the bits at once (and
// the job in flight: its bytes may be stale), the new ones are built from the final bytes, useSkip 0 meanwhile. makeTexture(bits) creates the GPU
// texture once; touchTexture(tex) re-sends the same (rebuilt in place) bits.
export function createSkipState({ dims, chan, makeTexture, touchTexture, budgetMs = 1.5, now }) {
 let mask = -1, job = null, jobMask = -1, bits = null, tex = null;
 return {
  get mask() { return mask; },
  get building() { return !!job; },
  get tex() { return tex; },
  dispose() { job = null; jobMask = -1; mask = -1; tex?.dispose?.(); tex = null; }, // the GPU texture (the session's cleanup)
  step({ data, cls4 = null, busy, content, shown, off }) {
   const cont = busy ? -1 : content;
   if (busy || cont < 0 || off) { mask = -1; job = null; jobMask = -1; }
   else if (mask !== cont) {
    if (!job || jobMask !== cont) { mask = -1; job = createSkipBuild({ data, cls4, dims, chan, mask: cont, out: bits }); bits = job.bits; jobMask = cont; }
    if (job.tick(budgetMs, now)) { if (tex) touchTexture(tex); else tex = makeTexture(bits); mask = cont; job = null; jobMask = -1; }
   }
   const use = skipUsable({ built: mask, content: cont, busy, shown, off });
   return { use, tex: use ? tex : null };
  },
 };
}

// The cut-side marcher needs the union of two bitfields. Combine once before
// upload on small grids, keeping the original bytes for a visibility rebuild.
// The ordinary texture may be refilled in place, so identity alone is unsafe.
export function createCutSkipPack(bits, ordinary) {
 const other = ordinary?.image?.data;
 if (!(other instanceof Uint32Array) || other.length !== bits.length ||
     bits.byteLength > 2 * 1024 * 1024 || !Number.isInteger(ordinary.version)) return { bits, tick: () => true };
 const version = ordinary.version;
 const merged = new Uint32Array(bits.length);
 let cursor = 0;
 return {
  bits: merged, original: bits, ordinary, version,
  tick(current, budgetMs = 0.5, now = () => performance.now()) {
   if (current !== ordinary || current.version !== version) {
    this.bits = bits;
    this.original = null;
    return true;
   }
   const start = now();
   do {
    const stop = Math.min(cursor + 8192, bits.length);
    for (; cursor < stop; cursor++) merged[cursor] = bits[cursor] | other[cursor];
   } while (cursor < bits.length && now() - start < budgetMs);
   return cursor === bits.length;
  }
 };
}

// Mode 2 needs a single fetch on either side. Fall back permanently to mode 1
// for this cut field if ordinary skipping stops or changes underneath it.
export function cutSkipMode(skip, ordinary) {
 const pack = skip.pack;
 if (!pack?.original) return 1;
 if (ordinary === pack.ordinary && ordinary.version === pack.version) return 2;
 skip.texture.image.data = pack.original;
 skip.texture.needsUpdate = true;
 skip.pack = null;
 return 1;
}
