import { describe, it, expect } from 'vitest';
import { euclideanDistanceBytes, buildDistanceBytes, combineClassificationDistance } from '../../docs/distance-field.js';

// the VR sphere tracing jumps by (byte - 3) voxels, so the byte
// must never exceed the true distance to the other class, and should not be
// much smaller either (the jumps would be short)
function sphereVolume(N,r){
 const inside=new Uint8Array(N*N*N),c=(N-1)/2;
 for(let z=0;z<N;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++)inside[(z*N+y)*N+x]=Math.hypot(x-c,y-c,z-c)<=r?1:0;
 return inside;
}
function trueDistance(inside,N){
 // brute force: nearest voxel of the other class
 const out=new Float32Array(N*N*N),pts=[[],[]];
 for(let z=0;z<N;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++)pts[inside[(z*N+y)*N+x]].push([x,y,z]);
 for(let z=0;z<N;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=(z*N+y)*N+x,other=pts[1-inside[i]];let best=1e9;
  for(const p of other){const d=Math.hypot(p[0]-x,p[1]-y,p[2]-z);if(d<best)best=d}out[i]=best}
 return out;
}
// the byte is EXACTLY floor(Euclidean distance, in voxels, to the nearest seed voxel centre) (seed = a voxel with a 26-neighbour of the other class, the grid edge replicated), capped at 255;
// brute force on a non-cubic grid with random blobs. This is the property the jump needs (never above the true distance) and, being exact, the one that makes the jumps as long as they can be.
function bruteBytes(inside,[w,h,d]){
 const at=(x,y,z)=>inside[(Math.min(d-1,Math.max(0,z))*h+Math.min(h-1,Math.max(0,y)))*w+Math.min(w-1,Math.max(0,x))]?1:0,seeds=[];
 for(let z=0;z<d;z++)for(let y=0;y<h;y++)for(let x=0;x<w;x++){const v=at(x,y,z);let diff=false;
  for(let k=-1;k<=1&&!diff;k++)for(let j=-1;j<=1&&!diff;j++)for(let i=-1;i<=1;i++)if(at(x+i,y+j,z+k)!==v){diff=true;break}
  if(diff)seeds.push([x,y,z])}
 const out=new Uint8Array(w*h*d);
 for(let z=0;z<d;z++)for(let y=0;y<h;y++)for(let x=0;x<w;x++){let best=1e18;for(const s of seeds){const q=(s[0]-x)**2+(s[1]-y)**2+(s[2]-z)**2;if(q<best)best=q}
  out[(z*h+y)*w+x]=Math.min(255,Math.floor(Math.sqrt(best)))}
 return out;
}
describe('exact Euclidean distance bytes',()=>{
 it('equals the brute-force floor(distance to the nearest seed) on non-cubic grids',()=>{
  let seed=12345;const rnd=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
  for(const dims of [[13,9,11],[8,16,5],[20,6,7]]){
   const [w,h,d]=dims,inside=new Uint8Array(w*h*d);
   for(let b=0;b<3;b++){const cx=rnd()*w,cy=rnd()*h,cz=rnd()*d,r=1.5+rnd()*3;for(let z=0;z<d;z++)for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(Math.hypot(x-cx,y-cy,z-cz)<=r)inside[(z*h+y)*w+x]=1}
   expect(Array.from(euclideanDistanceBytes(inside,dims))).toEqual(Array.from(bruteBytes(inside,dims)));
  }
 });
 it('an empty and a full channel have no seed: 255 everywhere; a scratch set can be reused',()=>{
  const dims=[6,5,4],n=120,scratch={D:new Int32Array(n),a:new Uint8Array(n),b:new Uint8Array(n),dil:new Uint8Array(n)};
  expect(new Set(euclideanDistanceBytes(new Uint8Array(n),dims,scratch))).toEqual(new Set([255]));
  expect(new Set(euclideanDistanceBytes(new Uint8Array(n).fill(1),dims,scratch))).toEqual(new Set([255]));
  const half=new Uint8Array(n);for(let i=0;i<n/2;i++)half[i]=1;
  expect(Array.from(euclideanDistanceBytes(half,dims,scratch))).toEqual(Array.from(bruteBytes(half,dims)));
 });
});
describe('distance field (exact Euclidean distance to the seeds, floored: a lower bound)',()=>{
 it('never exceeds the true distance to the other class and is not far below it',()=>{
  const N=24,inside=sphereVolume(N,7),bytes=euclideanDistanceBytes(inside,[N,N,N]),truth=trueDistance(inside,N);
  let worstRatio=1;
  for(let i=0;i<bytes.length;i++){
   expect(bytes[i]).toBeLessThanOrEqual(truth[i]+1e-9);
   if(truth[i]>=8)worstRatio=Math.min(worstRatio,bytes[i]/truth[i]);
  }
  expect(worstRatio).toBeGreaterThan(0.55); // seeds sit one voxel inside the other class, then the floor
 });
 it('is zero on both sides of the boundary and grows away from it',()=>{
  const N=16,inside=sphereVolume(N,5),bytes=euclideanDistanceBytes(inside,[N,N,N]),c=(N-1)/2,at=(x,y,z)=>bytes[(z*N+y)*N+x];
  expect(at(Math.round(c),Math.round(c),Math.round(c))).toBeGreaterThanOrEqual(2); // sphere centre (radius 5): seeds one voxel in, floor
  expect(at(0,0,0)).toBeGreaterThan(3); // corner: outside, far
  // a voxel on the surface has a neighbour of the other class → 0
  let zeros=0;for(let i=0;i<bytes.length;i++)if(bytes[i]===0)zeros++;
  expect(zeros).toBeGreaterThan(200);
 });
 it('packs one byte per classification channel',async()=>{
  const N=8,n=N*N*N,C=2,data=new Uint8Array(n*C);
  for(let i=0;i<n;i++){data[i*C]=i<n/2?200:10;data[i*C+1]=10}
  const r=await buildDistanceBytes({data,C,chan:[0,1,-1,-1]},[N,N,N]);
  expect(r.C).toBe(2);expect(r.data.length).toBe(n*C);
  // channel 1 is all outside → no boundary → capped at 255 everywhere
  expect(r.data[1]).toBe(255);
  // channel 0: half/half → small distances
  expect(r.data[0]).toBeLessThan(8);
 });

 it('combines classification channels with the smallest enabled distance in alpha',()=>{
  const cls={data:new Uint8Array([200,10, 10,200, 128,128]),C:2,chan:[0,1,-1,-1]};
  const dist={data:new Uint8Array([5,9, 2,7, 255,255]),C:2,chan:[0,1,-1,-1]};
  const both=combineClassificationDistance(cls,dist,0b11);
  expect([...both]).toEqual([200,10,0,5, 10,200,0,2, 128,128,0,255]);
  const boneOnly=combineClassificationDistance(cls,dist,0b01);
  expect([boneOnly[3],boneOnly[7],boneOnly[11]]).toEqual([5,2,255]);
  const none=combineClassificationDistance(cls,dist,0);
  expect([none[3],none[7]]).toEqual([255,255]);
  // reuse of the output buffer
  const again=combineClassificationDistance(cls,dist,0b10,both);expect(again).toBe(both);expect(both[3]).toBe(9);
  // four stored channels: no free alpha
  expect(combineClassificationDistance({data:new Uint8Array(4),C:4,chan:[0,1,2,3]},{data:new Uint8Array(4),C:4,chan:[0,1,2,3]},15)).toBeNull();
 });
});

// four stored segments share the combined texture (channels 0..2 + the distance alpha over every shown
// segment, the fourth included); the fourth segment's bytes go to their own texture
import { fourthChannelBytes } from '../../docs/distance-field.js';
describe('combineClassificationDistance with four stored channels', () => {
 const cls={C:4,chan:[0,1,2,3],data:Uint8Array.from([200,10,20,30, 5,6,7,8])},dist={C:4,chan:[0,1,2,3],data:Uint8Array.from([9,4,7,2, 1,3,5,6])};
 it('is null without the option (as before)',()=>{expect(combineClassificationDistance(cls,dist,0b1111)).toBeNull()});
 it('keeps channels 0..2 and takes the alpha over the shown segments, the fourth included',()=>{
  const r=combineClassificationDistance(cls,dist,0b1111,null,{four:true});
  expect(Array.from(r)).toEqual([200,10,20,2, 5,6,7,1]);
  const noFourth=combineClassificationDistance(cls,dist,0b0111,null,{four:true});expect(Array.from(noFourth)).toEqual([200,10,20,4, 5,6,7,1]);
  const onlyFourth=combineClassificationDistance(cls,dist,0b1000,null,{four:true});expect(Array.from(onlyFourth)).toEqual([200,10,20,2, 5,6,7,6]);
 });
 it('fourthChannelBytes returns channel 3, null when unused',()=>{
  expect(Array.from(fourthChannelBytes(cls))).toEqual([30,8]);
  expect(fourthChannelBytes({C:4,chan:[0,1,2,-1],data:cls.data})).toBeNull();
  expect(fourthChannelBytes({C:2,chan:[0,1,-1,-1],data:new Uint8Array(4)})).toBeNull();
 });
});

// the passes were rewritten for speed (32-bit words, capped entries left out of the envelope, the z pass on a turned copy). The bytes are checked against the definition: seeds = voxels with a 26-neighbour of the
// other class, byte = min(255, floor(distance to the nearest seed)).
import { morph3 } from '../../docs/distance-field.js';
describe('distance bytes against the definition, any grid size', () => {
  let seed = 29; const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const at = ([w, h], x, y, z) => (z * h + y) * w + x;
  const near = (src, dims, x, y, z, op) => {
    const [w, h, d] = dims; let r = src[at(dims, x, y, z)];
    for (let k = Math.max(0, z - 1); k <= Math.min(d - 1, z + 1); k++) for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) { const v = src[at(dims, i, j, k)]; r = op ? r | v : r & v; }
    return r;
  };
  const DIMS = [[1, 1, 1], [4, 1, 1], [8, 9, 7], [7, 9, 8], [4, 3, 15], [13, 1, 6], [300, 2, 2], [2, 2, 300], [4, 290, 1]]; // rows of whole words and not, longer than 255
  for (const dims of DIMS) it(`${dims.join(' x ')}`, () => {
    const [w, h, d] = dims, n = w * h * d;
    for (const p of [0, 0.01, 0.4, 1]) {
      const a = Uint8Array.from({ length: n }, () => rnd() < p ? 1 : 0), max = new Uint8Array(n), min = new Uint8Array(n), off = new Uint8Array(n + 1).subarray(1);
      morph3(a, max, dims, 1); morph3(a, min, dims, 0); morph3(a, off, dims, 1);
      expect([...off]).toEqual([...max]); // a view that does not start on a word takes the byte path: the same bytes
      const seeds = [];
      for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = at(dims, x, y, z), hi = near(a, dims, x, y, z, 1), lo = near(a, dims, x, y, z, 0);
        if (max[i] !== hi || min[i] !== lo) throw Error(`morph3 at ${x},${y},${z}`);
        if (hi && !lo) seeds.push([x, y, z]);
      }
      const want = new Uint8Array(n).fill(255);
      for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let b = 65025; for (const s of seeds) b = Math.min(b, (s[0] - x) ** 2 + (s[1] - y) ** 2 + (s[2] - z) ** 2); want[at(dims, x, y, z)] = Math.floor(Math.sqrt(b)); }
      for (const T of [Int32Array, Uint16Array]) expect([...euclideanDistanceBytes(a, dims, { D: new T(n) })]).toEqual([...want]);
    }
  });
});
