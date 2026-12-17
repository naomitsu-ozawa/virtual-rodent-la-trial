export function partBakeStep(b, t, budget, ops) {
  const [W, H, D] = t.dims;
  if (b.z < D) { // the original from its bytes in memory (t.combo.image.data, the path uploadCombo takes), not by a GPU-to-GPU copy of t.combo (framebuffer layer + copyTexSubImage3D)
    if (!b.origTex) { b.origTex = ops.wrap(t.combo.image.data, t.dims, 4); if (b.cls4Tex && t.cls4) b.orig4Tex = ops.wrap(t.cls4.image.data, t.dims, 1); }
    const k = Math.max(1, Math.floor(budget / (W * H * 4))), z1 = Math.min(D, b.z + k);
    // The body is not shown until the patch has overwritten b.box. Skip
    // this region on slabs whose untouched bytes fit in one rectangular
    // upload. A small/interior box must not multiply the WebGL copy calls.
    let lo=[0,0,b.z],hi=[W,H,z1];
    const [x,y,z]=b.box.lo,[bw,bh,bd]=b.box.size;
    if (x===0 && bw===W && y===0 && bh===H) {
      if (z<=b.z) lo[2]=Math.max(b.z,Math.min(z1,z+bd));
      else if (z+bd>=z1) hi[2]=Math.max(b.z,Math.min(z1,z));
    } else if (z<=b.z && z+bd>=z1) {
      if (x===0 && bw===W) {
        if (y===0) lo[1]=bh;
        else if (y+bh===H) hi[1]=y;
      } else if (y===0 && bh===H) {
        if (x===0) lo[0]=bw;
        else if (x+bw===W) hi[0]=x;
      }
    }
    let nextZ = z1;
    if (lo[0]<hi[0] && lo[1]<hi[1] && lo[2]<hi[2]) {
      ops.copy(b.origTex,b.tex,lo,hi,lo); if (b.orig4Tex) ops.copy(b.orig4Tex,b.cls4Tex,lo,hi,lo);
    } else if (x===0 && bw===W && y===0 && bh===H && z<=b.z && z1<=z+bd) {
      // Only advance over whole zero-copy original slabs; keep the next
      // upload rectangle and phase boundary unchanged.
      nextZ = z+bd>=D ? D : b.z + Math.floor((z+bd-b.z)/k)*k;
    }
    b.z = nextZ;
    if (nextZ >= D) { ops.drop(b.origTex); b.origTex = null; if (b.orig4Tex) ops.drop(b.orig4Tex); b.orig4Tex = null; }
    return false;
  }
  if (!b.patch) return false;
  const [bw, bh, bd] = b.box.size;
  if (!b.srcTex) { b.srcTex = ops.wrap(b.patch.rgba, [bw, bh, bd], 4); if (b.patch.c4 && b.cls4Tex) b.src4Tex = ops.wrap(b.patch.c4, [bw, bh, bd], 1); }
  const og = b.org || [0, 0, 0]; // the texture's own origin on the combined grid (a part's box-sized texture, vr-view.js pbStart); none: the texture is the combined grid itself
  const k = Math.max(1, Math.floor(budget / (bw * bh * 4))), z1 = Math.min(bd, b.pz + k), at = [b.box.lo[0] - og[0], b.box.lo[1] - og[1], b.box.lo[2] + b.pz - og[2]];
  ops.copy(b.srcTex, b.tex, [0, 0, b.pz], [bw, bh, z1], at); if (b.src4Tex) ops.copy(b.src4Tex, b.cls4Tex, [0, 0, b.pz], [bw, bh, z1], at);
  b.pz = z1;
  if (z1 >= bd) { b.ready = true; b.patch = null; ops.drop(b.srcTex); b.srcTex = null; if (b.src4Tex) ops.drop(b.src4Tex); b.src4Tex = null; }
  return b.ready;
}
