// which pixels can hold tissue. The blocks of the volume that hold tissue are drawn as cubes into a small target (one texel for MASK_PX x MASK_PX pixels) before the main pass, and a ray of a pixel without any is not marched
// (vr-view.js: limOn = 2). Safe: every cube is grown on each side by the size of 0.75 texel at its far end, so round every point of its tissue a disc of 0.75 texel is covered; one of the four texel centres of the bilinear read round a pixel is never
// farther than 0.71 texel, so the read is above zero wherever there is tissue. Pure (no DOM / GL), unit-tested.
export const MASK_PX = 8;

// the blocks of `size`^3 cells of a distance map (vr-far-map.js / partFarMap: 0 = tissue may be here) with a cell that is 0: tick(ms) -> true once done, then .cells (i, j, k, slots + 16 inside + 32 * (length along x - 1): 4 bytes a box) / .count.
// flags: the class channels of each cell (createFarBuild.flags; none: every slot), chan: the channel of each of the four slots
export function createBlockList({ data, dims, size, flags = null, chan = [0, 1, 2, 3], now = () => performance.now() }) {
  const [nx, ny, nz] = dims, bx = Math.ceil(nx / size), by = Math.ceil(ny / size), bz = Math.ceil(nz / size), out = [], row = new Uint8Array(bx * by), hit = new Uint8Array(bx * by);
  let k = 0, fin = false, cells = null;
  const slotsOf = f => { let r = 0; for (let s = 0; s < 4; s++) if (chan[s] >= 0 && (f >> chan[s]) & 1) r |= 1 << s; return r; };
  // + 16 = inside: the six blocks beside it hold every slot it holds (a ray through it passes one of them, and so on to the outermost): drawn only near a section
  const inner = c => {
    const at = new Uint8Array(bx * by * bz), id = (x, y, z) => x + bx * (y + by * z);
    for (let i = 0; i < c.length; i += 4) at[id(c[i], c[i + 1], c[i + 2])] = c[i + 3];
    for (let i = 0; i < c.length; i += 4) { const x = c[i], y = c[i + 1], z = c[i + 2], f = c[i + 3]; if (x > 0 && y > 0 && z > 0 && x < bx - 1 && y < by - 1 && z < bz - 1 && [id(x - 1, y, z), id(x + 1, y, z), id(x, y - 1, z), id(x, y + 1, z), id(x, y, z - 1), id(x, y, z + 1)].every(q => (at[q] & f) === f)) c[i + 3] = f | 16; }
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
    for (let z = k * size, e = Math.min(nz, z + size); z < e; z++) for (let y = 0; y < ny; y++) for (let x = 0, o = nx * (y + ny * z), b = bx * Math.floor(y / size); x < nx; x++, o++) if (data[o] === 0) { const q = b + Math.floor(x / size); hit[q] = 1; row[q] |= flags ? flags[o] : 15; }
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
// the eyes' rectangles lie on whole texels: else the small target cannot stand for them (no mask)
export const maskFits = views => views.length > 0 && views.every(v => v.z > 0 && v.w > 0 && [v.x, v.y, v.z, v.w].every(n => n % MASK_PX === 0));
// 0.75 texel as a slope: times the distance = the length in space
export const maskPad = (p, v) => 1.5 * MASK_PX / Math.min(Math.abs(p[0]) * v.z, Math.abs(p[5]) * v.w);

// planes: a block is left out where every slot in it is cut away there by a dedicated plane (segPlane 1 + slot; the cut side: dot(n, p) < w; a slot of `kids` keeps its child segments: never left out), and where it is inside (createBlockList) and more than two blocks from every section
export const maskVertex = `
in vec4 cell;
uniform vec3 mapA;uniform vec3 mapB;uniform float pad;
uniform int planeN;uniform vec4 planes[4];uniform int planeSlot[4];uniform int kids;
void main(){
 int f=int(cell.w+0.5),keep=f&15;bool inside=(f&16)!=0;vec3 l=vec3(float((f>>5)+1),1.0,1.0),c=mapA*(cell.xyz+0.5*l)+mapB,h=abs(mapA)*0.5*l;
 for(int i=0;i<4;i++){if(i>=planeN)break;float d=dot(planes[i].xyz,c)-planes[i].w,r=dot(abs(planes[i].xyz),h*1.5);int g=planeSlot[i];
  if(abs(d)<=4.0*r)inside=false;
  if(g>=1&&g<=4&&((kids>>(g-1))&1)==0&&d<-r)keep&=~(1<<(g-1));}
 bool on=keep!=0&&!inside;
 float s=length(modelViewMatrix[0].xyz),far=max(-(modelViewMatrix*vec4(c,1.0)).z,0.0)+s*length(h);
 gl_Position=on?projectionMatrix*modelViewMatrix*vec4(c+position*(h+pad*far/s),1.0):vec4(2.0,2.0,2.0,1.0);
}`;
export const maskFragment = 'precision mediump float;uniform vec4 ch;out vec4 outColor;void main(){outColor=ch;}';
