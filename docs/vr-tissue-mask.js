// which pixels can hold tissue. The blocks of the volume that hold tissue are drawn as boxes (cubes or rectangles round them) into a small target (one texel for MASK_PX x MASK_PX pixels) before the main pass, and a ray of a pixel without any is not marched
// (vr-view.js: limOn = 2). Safe: every cube is grown on each side by the size of 0.75 texel at its far end, so round every point of its tissue a disc of 0.75 texel is covered; one of the four texel centres of the bilinear read round a pixel is never
// farther than 0.71 texel, so the read is above zero wherever there is tissue. Pure (no DOM / GL), unit-tested.
export const MASK_PX = 8;
// cells of the distance map along a side of a block (4 voxels of the texture).: 4 cells left a rim of about 1 cm round thin tissue, more pixels than the tissue itself (measured on the headset)
export const BLOCK_CELLS = 2;

// the blocks of `size`^3 cells of a distance map (vr-far-map.js / partFarMap: 0 = tissue may be here) with a cell that is 0 or, with flags, holds a class: deep inside tissue the map is large (the distance to its surface), and a section there shows
// its cut face although no surface is near. tick(ms) -> true once done, then .cells (i, j, k, slots + 16 inside + 32 * (length along x - 1): 4 bytes a box) / .count.
// flags: the class channels of each cell (createFarBuild.flags; none: every slot), chan: the channel of each of the four slots
export function createBlockList({ data, dims, size, flags = null, chan = [0, 1, 2, 3], show = 15, now = () => performance.now() }) {
  const [nx, ny, nz] = dims, bx = Math.ceil(nx / size), by = Math.ceil(ny / size), bz = Math.ceil(nz / size), out = [], row = new Uint8Array(bx * by), hit = new Uint8Array(bx * by);
  let k = 0, fin = false, cells = null;
  // show: the slots on screen. The flags name the hidden ones too: they make no block and hold none
  const slotsOf = f => { let r = 0; for (let s = 0; s < 4; s++) if ((show >> s) & 1 && chan[s] >= 0 && (f >> chan[s]) & 1) r |= 1 << s; return r; }, seen = chan.reduce((m, c, s) => c >= 0 && (show >> s) & 1 ? m | 1 << c : m, 0);
  // + 16 = inside: the six blocks beside it hold every slot it holds (a ray through it passes one of them, and so on to the outermost): drawn only near a section
  const inner = c => {
    const at = new Uint8Array(bx * by * bz), Y = bx, Z = bx * by;
    for (let i = 0; i < c.length; i += 4) at[c[i] + Y * c[i + 1] + Z * c[i + 2]] = c[i + 3];
    for (let i = 0; i < c.length; i += 4) { const x = c[i], y = c[i + 1], z = c[i + 2], f = c[i + 3]; if (x > 0 && y > 0 && z > 0 && x < bx - 1 && y < by - 1 && z < bz - 1) { const q = x + Y * y + Z * z; if ((at[q - 1] & at[q + 1] & at[q - Y] & at[q + Y] & at[q - Z] & at[q + Z] & f) === f) c[i + 3] = f | 16; } }
    return c;
  };
  // up to 8 neighbours along x with the same value become one box: + 32 * (blocks - 1). Fewer boxes to draw (measured on the headset: the boxes are the cost of the pass, the target switch is not)
  const runs = c => {
    let n = 0;
    for (let i = 0; i < c.length; i += 4) { const p = 4 * n - 4, len = n ? (c[p + 3] >> 5) + 1 : 0; if (n && len < 8 && c[p] + len === c[i] && c[p + 1] === c[i + 1] && c[p + 2] === c[i + 2] && (c[p + 3] & 31) === c[i + 3]) c[p + 3] += 32; else { c.copyWithin(4 * n, i, i + 4); n++; } }
    return c.slice(0, 4 * n);
  };
  const layer = () => {
    row.fill(0); hit.fill(0);
    for (let z = k * size, e = Math.min(nz, z + size); z < e; z++) for (let y = 0; y < ny; y++) for (let x = 0, o = nx * (y + ny * z), b = bx * Math.floor(y / size); x < nx; x++, o++) if (data[o] === 0 || (flags && flags[o] & seen)) { const q = b + Math.floor(x / size); hit[q] = 1; row[q] |= flags ? flags[o] : 15; }
    for (let j = 0, q = 0; j < by; j++) for (let i = 0; i < bx; i++, q++) if (hit[q]) out.push(i, j, k, flags ? slotsOf(row[q]) || 15 : 15);
  };
  return {
    get done() { return fin; }, get cells() { return cells; }, get count() { return cells ? cells.length / 4 : 0; },
    tick(ms) { if (fin) return true; const t0 = now(); do { layer(); k++; } while (k < bz && now() - t0 < ms); if (k >= bz) { cells = runs(inner(Uint8Array.from(out))); fin = true; } return fin; },
  };
}
// block index -> object space, per axis: position = a * index + b. per = the blocks along the axis of the texture (a fraction is allowed), scale / off: a part's box-sized texture (its coordinate = tc * scale + off), he = the half extents. y runs down
export function blockMap(per, he, scale = [1, 1, 1], off = [0, 0, 0]) {
  const a = [], b = [];
  for (let i = 0; i < 3; i++) { const s = i === 1 ? -2 : 2; a.push(s * he[i] / (per[i] * scale[i])); b.push(s * he[i] * (-off[i] / scale[i] - 0.5)); }
  return { a, b };
}
// the boxes that are needed for these planes, made once while the sections stand still (map: blockMap; planes: [x, y, z, w], slots / kids: segPlane / segCutKids of the volume shader), and the ones that now touch along x in one box. A block is
// left out where every slot in it is cut away there by a dedicated plane (segPlane 1 + slot; the cut side: dot(n, p) < w; a slot of `kids` keeps its child segments: never left out), and where it is inside (createBlockList) and more than two blocks from
// every section: what a section uncovers there has its own blocks beside that section
export function visibleCells(cells, map, planes, slots, kids) { const j = createVisibleJob(cells, map, planes, slots, kids); j.tick(Infinity); return j.cells; }
// the same, a part of the boxes at a time: tick(ms) -> true once done, then .cells
export function createVisibleJob(cells, { a, b }, planes = [], slots = [], kids = 0, now = () => performance.now()) {
  const ha = a.map(v => Math.abs(v) * 0.5); let out = new Uint8Array(4096), n = 0, i = 0, res = null;
  const some = e => {
    for (; i < e; i += 4) {
      const f = cells[i + 3], len = (f >> 5) + 1, y = cells[i + 1], z = cells[i + 2], cx = a[0] * (cells[i] + 0.5 * len) + b[0], cy = a[1] * (y + 0.5) + b[1], cz = a[2] * (z + 0.5) + b[2]; let keep = f & 15, inside = (f & 16) !== 0;
      for (let k = 0; k < planes.length; k++) { const p = planes[k], g = slots[k] | 0, d = p[0] * cx + p[1] * cy + p[2] * cz - p[3], r = 1.5 * (Math.abs(p[0]) * ha[0] * len + Math.abs(p[1]) * ha[1] + Math.abs(p[2]) * ha[2]); if (Math.abs(d) <= 4 * r) inside = false; if (g >= 1 && g <= 4 && !((kids >> (g - 1)) & 1) && d < -r) keep &= ~(1 << (g - 1)); }
      if (!keep || inside) continue;
      if (n + 32 > out.length) { const o = new Uint8Array(out.length * 2); o.set(out); out = o; }
      for (let l = 0; l < len; l++) { const q = n - 4, x = cells[i] + l, m = n ? (out[q + 3] >> 5) + 1 : 0; if (n && m < 8 && out[q] + m === x && out[q + 1] === y && out[q + 2] === z) out[q + 3] += 32; else { out[n] = x; out[n + 1] = y; out[n + 2] = z; out[n + 3] = 15; n += 4; } }
    }
  };
  return { get cells() { return res; }, tick(ms) { if (res) return true; const t0 = now(); do some(Math.min(cells.length, i + 2048)); while (i < cells.length && now() - t0 < ms); if (i >= cells.length) res = out.slice(0, n); return !!res; } };
}
// what is drawn of a list of boxes (visibleCells): only the blocks with a face to the space outside (reached from the edge of the volume through blocks without tissue), up to SHELL x SHELL x SHELL of them in one box. A ray to any tissue passes
// one of them before it and one behind it, so the pixels, the near and the far limit still hold for all of it. The number of boxes is the cost of the pass (measured on the headset: 18,794 cubes for the head, 2.7 ms of a frame).
// tick(ms) -> true once done, then .cells: i, j, k, (x - 1) + 4 (y - 1) + 16 (z - 1): 4 bytes a box
export const SHELL = 4;
export function shellCells(cells) { const j = createShellJob(cells); j.tick(Infinity); return j.cells; }
export function createShellJob(cells, now = () => performance.now()) {
  let at = null, stack = null, X = 0, Y = 0, Z = 0, XY = 0, step = null, stage = 0, n = 1, z = 1, out = new Uint8Array(4096), m = 0, res = null; // at: 0 no tissue, 1 tissue, 2 outside, 3 tissue beside the outside
  // one empty block round the list: a step over the end of a row lands in that rim, which is outside as well
  const size = () => { const top = [0, 0, 0]; for (let i = 0; i < cells.length; i += 4) { top[0] = Math.max(top[0], cells[i] + (cells[i + 3] >> 5) + 1); top[1] = Math.max(top[1], cells[i + 1] + 1); top[2] = Math.max(top[2], cells[i + 2] + 1); } X = top[0] + 2; Y = top[1] + 2; Z = top[2] + 2; XY = X * Y; step = [1, -1, X, -X, XY, -XY]; at = new Uint8Array(XY * Z); };
  const fill = () => { for (let i = 0; i < cells.length; i += 4) { const o = cells[i] + 1 + X * (cells[i + 1] + 1) + XY * (cells[i + 2] + 1); at.fill(1, o, o + (cells[i + 3] >> 5) + 1); } at[0] = 2; };
  const spread = k => { while (n && k--) { const q = stack[--n]; for (let d = 0; d < 6; d++) { const o = q + step[d], v = at[o]; if (v === 0) { at[o] = 2; stack[n++] = o; } else if (v === 1) at[o] = 3; } } };
  const layer = () => {
    for (let y = 1; y < Y - 1; y++) for (let x = 1, o = x + X * y + XY * z; x < X - 1; x++, o++) {
      if (at[o] !== 3) continue;
      let l = 1, h = 1, d = 1; while (l < SHELL && at[o + l] === 3) l++;
      const row = q => { for (let i = 0; i < l; i++) if (at[q + i] !== 3) return false; return true; }, sheet = q => { for (let i = 0; i < h; i++) if (!row(q + X * i)) return false; return true; };
      while (h < SHELL && row(o + X * h)) h++; while (d < SHELL && sheet(o + XY * d)) d++;
      for (let c = 0; c < d; c++) for (let b = 0; b < h; b++) at.fill(1, o + X * b + XY * c, o + X * b + XY * c + l);
      if (m + 4 > out.length) { const g = new Uint8Array(out.length * 2); g.set(out); out = g; }
      out[m] = x - 1; out[m + 1] = y - 1; out[m + 2] = z - 1; out[m + 3] = l - 1 | h - 1 << 2 | d - 1 << 4; m += 4;
    }
  };
  return {
    get cells() { return res; },
    tick(ms) {
      if (res) return true;
      while (stage < 3) { if (stage === 0) size(); else if (stage === 1) fill(); else stack = new Int32Array(XY * Z); stage++; if (ms !== Infinity) return false; } // stack[0] = 0: the first corner. One of these a frame
      const t0 = now(); do { if (n) spread(4096); else if (z < Z - 1) { layer(); z++; } else { res = out.slice(0, m); return true; } } while (now() - t0 < ms); return false;
    },
  };
}
// both steps, a part at a time: the boxes that are drawn for these planes
export function drawnCells(...a) { const j = createDrawnJob(...a); j.tick(Infinity); return j.cells; }
export function createDrawnJob(cells, map, planes = [], slots = [], kids = 0, now = () => performance.now()) {
  const some = createVisibleJob(cells, map, planes, slots, kids, now); let shell = null;
  return {
    get cells() { return shell ? shell.cells : null; },
    tick(ms) { if (!shell) { if (!some.tick(ms)) return false; shell = createShellJob(some.cells, now); if (ms !== Infinity) return false; } return shell.tick(ms); },
  };
}
// the sections stand still: the same planes but for the rounding of the arithmetic (they are worked out again every frame from the hand and the specimen: about 1e-15 off while the specimen is turned). sig: [count, kids, (x, y, z, w, slot) x 4], written when they moved.
// 1e-6 is far below the quarter of a block that visibleCells keeps, at the least, beyond every plane
export function samePlanes(sig, planes, slots, count, kids) {
  let same = sig[0] === count && sig[1] === kids;
  for (let k = 0; same && k < count; k++) { const c = planes[k], o = 2 + 5 * k; same = Math.abs(sig[o] - c.x) < 1e-6 && Math.abs(sig[o + 1] - c.y) < 1e-6 && Math.abs(sig[o + 2] - c.z) < 1e-6 && Math.abs(sig[o + 3] - c.w) < 1e-6 && sig[o + 4] === (slots ? slots[k] | 0 : 0); }
  if (!same) { sig[0] = count; sig[1] = kids; for (let k = 0; k < count; k++) { const c = planes[k], o = 2 + 5 * k; sig[o] = c.x; sig[o + 1] = c.y; sig[o + 2] = c.z; sig[o + 3] = c.w; sig[o + 4] = slots ? slots[k] | 0 : 0; } }
  return same;
}
// from this many boxes on (all volumes together) they are drawn as rectangles (4 corners a box), below as cubes (8 corners, a tighter outline: fewer pixels are marched). Measured on the headset: 2,500 .. 3,400 boxes cubes are faster, 5,000 the same, 7,300 .. 7,700 rectangles
export const QUADS_FROM = 6000;
// the eyes' rectangles lie on whole texels: else the small target cannot stand for them (no mask)
export const maskFits = views => views.length > 0 && views.every(v => v.z > 0 && v.w > 0 && [v.x, v.y, v.z, v.w].every(n => n % MASK_PX === 0));
// the same small target for the pass of the periphery (k times the size of the pass it was drawn for): only where every eye's rectangle is exactly k times the other one, else a pixel would read a texel beside its own
export const maskFitsAt = (views, scale, k) => views.length > 0 && views.every(v => ['x', 'y'].every(n => Math.floor(v[n] * (scale * k)) === Math.floor(v[n] * scale) * k) && ['z', 'w'].every(n => Math.ceil(v[n] * (scale * k)) === Math.ceil(v[n] * scale) * k));
// 0.75 texel as a slope: times the distance = the length in space
export const maskPad = (p, v) => 1.5 * MASK_PX / Math.min(Math.abs(p[0]) * v.z, Math.abs(p[5]) * v.w);

// the value written is 0.1 .. 1, the nearer the block the larger (kept by the MAX blend): nearCode of the distance from the eye to the box, in object space = the ray's own parameter. The march starts there (nearDecode in the volume shader, rounded towards the eye)
export const NEAR_LEVELS = 229; // 0.1 .. 1 in steps of 1 / 255
export const nearCode = (d, eye, he) => { const L = Math.hypot(...he), b = Math.max(Math.hypot(...eye) - L, 0); return 1 - 0.9 * Math.min(1, Math.max(0, (d - b) / (2 * L))); };
export const nearDecode = (v, eye, he) => { const L = Math.hypot(...he), b = Math.max(Math.hypot(...eye) - L, 0); return b + 2 * L * ((1 - v) / 0.9 - 0.6 / NEAR_LEVELS); };
// the farthest point of the blocks of a pixel, in the second texture of the target: 0.1 .. 1, the farther the larger. The march ends there (farDecode, rounded away from the eye)
export const farCode = (d, eye, he) => { const L = Math.hypot(...he), b = Math.max(Math.hypot(...eye) - L, 0); return 0.1 + 0.9 * Math.min(1, Math.max(0, (d - b) / (2 * L))); };
export const farDecode = (v, eye, he) => { const L = Math.hypot(...he), b = Math.max(Math.hypot(...eye) - L, 0); return b + 2 * L * ((v - 0.1) / 0.9 + 0.6 / NEAR_LEVELS); };
const boxHead = `
in vec4 cell;
uniform vec3 mapA;uniform vec3 mapB;uniform float pad;uniform vec3 eye;uniform vec3 he;
flat out float near;flat out float last;
void main(){
 int f=int(cell.w+0.5);vec3 l=vec3(float((f&3)+1),float(((f>>2)&3)+1),float(((f>>4)&3)+1)),c=mapA*(cell.xyz+0.5*l)+mapB,h=abs(mapA)*0.5*l;
 float L=length(he);near=1.0-0.9*clamp((length(max(abs(eye-c)-h,0.0))-max(length(eye)-L,0.0))/(2.0*L),0.0,1.0);last=0.1+0.9*clamp((length(abs(eye-c)+h)-max(length(eye)-L,0.0))/(2.0*L),0.0,1.0);
 float s=length(modelViewMatrix[0].xyz),far=max(-(modelViewMatrix*vec4(c,1.0)).z,0.0)+s*length(h);vec3 g=h+pad*far/s;`;
// the box as a cube (position: its corners, -1 / 1)
export const maskVertex = boxHead + `
 gl_Position=projectionMatrix*modelViewMatrix*vec4(c+position*g,1.0);
}`;
// the box as a rectangle on the screen round it (position.xy: its corners): the clip space bounds of the box, each divided by the depth that takes it farthest out. In front of the eye only (w > 0): a box round the eye fills the side it reaches
export const maskQuad = boxHead + `
 mat4 M=projectionMatrix*modelViewMatrix;vec4 q=M*vec4(c,1.0),e=abs(M[0])*g.x+abs(M[1])*g.y+abs(M[2])*g.z;float w1=q.w+e.w,w0=max(q.w-e.w,1e-4);
 vec2 a=q.xy-e.xy,b=q.xy+e.xy,lo=a/mix(vec2(w0),vec2(w1),step(vec2(0.0),a)),hi=b/mix(vec2(w1),vec2(w0),step(vec2(0.0),b));
 gl_Position=w1<=1e-4?vec4(2.0,2.0,2.0,1.0):vec4(mix(clamp(lo,-1.0,1.0),clamp(hi,-1.0,1.0),position.xy*0.5+0.5),0.0,1.0);
}`;
export const maskFragment = 'precision highp float;uniform vec4 ch;flat in float near;flat in float last;layout(location=0) out vec4 outColor;layout(location=1) out vec4 outLast;void main(){outColor=ch*near;outLast=ch*last;}';
