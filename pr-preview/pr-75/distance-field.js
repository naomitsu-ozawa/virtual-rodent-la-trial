// Distance field for VR sphere tracing. For each segment channel
// of the classification bytes (>= 128 inside), a byte per voxel: a lower
// bound, in voxels, of the distance to the nearest voxel of the other class
// (inside -> nearest outside, outside -> nearest inside), capped at 255.
// the EXACT Euclidean distance (in voxel units of the grid) to the seed voxels, floored. Before: a
// chamfer 3-4-5 distance scaled by 0.3 (never above the Euclidean one but up to ~10 % and on average ~8 % below it, so every jump was that much shorter).
// Seeds: every voxel with a 26-neighbour of the other class (both sides). Every corner of a cell crossed by the trilinear 0.5 iso-surface is such a voxel,
// so any surface point is within 0.87 voxel of a seed. The byte is floor(Euclidean distance to the nearest seed voxel centre), so it never exceeds the true
// distance to a seed (the property the jump needs: the VR shader samples the field at the nearest voxel, offset up to 0.87, and jumps d - 1.8 voxels when
// d >= 2.7: no surface inside the jump). Pure module (no DOM), unit-tested.
// 3 x 3 x 3 maximum (op 1: dilate) or minimum (op 0: erode) of a 0 / 1 byte volume, as three separable 3-tap passes (the grid edge replicated); dst may not be src.
// Self-contained (no outer names): it is also part of the workers' sources.
export function morph3(src,dst,dims,op){
 const [w,h,d]=dims,n=w*h*d;
 // rows of whole 32-bit words: four voxels at a time (bytewise | and & do not carry between bytes, so the bytes are the same); otherwise byte by byte
 const wide=w%4===0&&src.byteOffset%4===0&&dst.byteOffset%4===0;
 const A=wide?new Uint32Array(src.buffer,src.byteOffset,n>>2):src,B=wide?new Uint32Array(dst.buffer,dst.byteOffset,n>>2):dst,W=wide?w>>2:w,wh=W*h,N=wh*d;
 // x axis (words: little endian, the voxel to the left is the byte below)
 if(wide)for(let r=0;r<N;r+=W){let v=A[r],l=v<<24;
  for(let x=0;x<W;x++){const nx=x<W-1?A[r+x+1]:v>>>24,a=v<<8|l>>>24,b=v>>>8|nx<<24;B[r+x]=op?(v|a|b):(v&a&b);l=v;v=nx}}
 else for(let r=0;r<N;r+=W)for(let x=0;x<W;x++){const v=A[r+x],l=x>0?A[r+x-1]:v,rr=x<W-1?A[r+x+1]:v;B[r+x]=op?(v|l|rr):(v&l&rr)}
 // y and z axes (in place on dst: prev = the line before as it was, cur = this one)
 const T=wide?Uint32Array:Uint8Array;
 const pass=(base,count,len)=>{let prev=new T(len),cur=new T(len);
  for(let k=0;k<count;k++){const r=base+k*len,nxt=k<count-1?r+len:r;cur.set(B.subarray(r,r+len));if(k===0)prev.set(cur);
   if(op)for(let i=0;i<len;i++)B[r+i]=cur[i]|prev[i]|B[nxt+i];else for(let i=0;i<len;i++)B[r+i]=cur[i]&prev[i]&B[nxt+i];
   const t=prev;prev=cur;cur=t}};
 for(let z=0;z<d;z++)pass(z*wh,h,W);
 pass(0,d,wh);
}
// inside: Uint8Array (non-zero = inside), dims [w,h,d]; returns Uint8Array
// scratch: optional {D:Int32Array(n), a, b, dil: Uint8Array(n)} reused across channels. D may be a Uint16Array(n) (half the memory): the squared distances are then capped at 65535 instead of 65536, which
// changes no byte (every squared distance >= 255^2 = 65025 gives 255 either way, and a capped value never lowers another below that). a may be `inside` itself (it is rewritten to 0 / 1 in place)
// Self-contained (no outer names): it is also part of the workers' sources.
export function euclideanDistanceBytes(inside,dims,scratch=null){
 const [w,h,d]=dims,n=w*h*d,wh=w*h,D=scratch?.D||new Int32Array(n);
 // seeds: voxels with a 26-neighbour of the other class = dilate(inside) and
 // not erode(inside), with separable 3-tap max / min passes (the
 // direct 27-neighbour test took most of the build time at 256^3)
 const a=scratch?.a||new Uint8Array(n),b=scratch?.b||new Uint8Array(n);
 for(let i=0;i<n;i++)a[i]=inside[i]?1:0;
 morph3(a,b,dims,1); // b = dilate(inside)
 const dil=scratch?.dil||new Uint8Array(n);dil.set(b);morph3(a,b,dims,0); // b = erode(inside)
 // squared distances, capped at CAP2 (> 255^2: such a voxel is 255 anyway; capping before a pass changes only values that would be capped after it)
 const CAP2=D.BYTES_PER_ELEMENT===2?65535:65536;
 for(let i=0;i<n;i++)D[i]=(dil[i]&&!b[i])?0:CAP2;
 // Passes 2 and 3: per line the lower envelope of the parabolas (Felzenszwalb & Huttenlocher), all in integers apart from the intersection. A capped entry makes no parabola: it could only give values >= CAP2, which are
 // capped anyway. Only the entries lo..hi can be below CAP2.
 const m=Math.max(h,d),f=new Int32Array(m),v=new Int32Array(m),zs=new Float64Array(m+1);
 const line=(A,base,stride,len,lo,hi)=>{
  let k=-1;
  for(let q=lo,j=base+lo*stride;q<=hi;q++,j+=stride){
   const x=A[j];if(x>=CAP2)continue;
   f[q]=x;
   if(k<0){k=0;v[0]=q;zs[0]=-1e30;zs[1]=1e30;continue}
   const fq=x+q*q;let s;
   for(;;){const p=v[k];s=(fq-(f[p]+p*p))/(2*(q-p));if(s<=zs[k])k--;else break}
   k++;v[k]=q;zs[k]=s;zs[k+1]=1e30;
  }
  if(k<0)return; // no seed in the line: stays capped
  k=0;
  for(let q=0,j=base;q<len;q++,j+=stride){while(zs[k+1]<q)k++;const p=v[k],e=q-p,g=e*e+f[p];A[j]=g<CAP2?g:CAP2}
 };
 let z0=d,z1=-1; // the layers that hold a seed
 for(let z=0;z<d;z++){
  // pass 1 (x): the squared distance to the nearest seed of the row, a forward and a backward sweep; a row without a seed stays capped
  let y0=h,y1=-1;
  for(let y=0;y<h;y++){const r=z*wh+y*w;let last=-1;
   for(let x=0;x<w;x++){if(D[r+x]===0)last=x;else if(last>=0){const q=x-last,s=q*q;if(s<D[r+x])D[r+x]=s}}
   if(last<0)continue;
   if(y0===h)y0=y;y1=y;last=-1;
   for(let x=w-1;x>=0;x--){if(D[r+x]===0)last=x;else if(last>=0){const q=last-x,s=q*q;if(s<D[r+x])D[r+x]=s}}}
  if(y1<0)continue;
  if(z0===d)z0=z;z1=z;
  for(let x=0;x<w;x++)line(D,z*wh+x,w,h,y0,y1); // pass 2 (y)
 }
 const out=new Uint8Array(n);
 if(z1<0)return out.fill(255);
 // pass 3 (z), one y at a time on a turned copy (z runs along the memory: far fewer cache misses than steps of a whole layer), and the byte: floor(sqrt)
 const root=new Uint8Array(CAP2+1),turn=new Int32Array(w*d);
 for(let r=0,q=0;q<=CAP2;q++){while((r+1)*(r+1)<=q)r++;root[q]=r>255?255:r}
 for(let y=0;y<h;y++){
  for(let z=0;z<d;z++)for(let x=0,j=z*wh+y*w,t=z;x<w;x++,j++,t+=d)turn[t]=D[j];
  for(let x=0;x<w;x++)line(turn,x*d,1,d,z0,z1);
  for(let z=0;z<d;z++)for(let x=0,j=z*wh+y*w,t=z;x<w;x++,j++,t+=d)out[j]=root[turn[t]];
 }
 return out;
}
// cls: {data, C, chan} as built by the VR view (bytes per channel, >= 128
// inside); resolves to the same layout with distance bytes. One set of
// scratch buffers for all channels, a yield and onProgress(done, total)
// between channels (a 256³ channel takes about 1.7 s)
export async function buildDistanceBytes(cls,dims,onProgress=null){
 const n=dims[0]*dims[1]*dims[2],C=cls.C,out=new Uint8Array(n*C),inside=new Uint8Array(n);
 const scratch={D:new Int32Array(n),a:new Uint8Array(n),b:new Uint8Array(n),dil:new Uint8Array(n)};
 for(let c=0;c<C;c++){
  onProgress?.(c,C);await new Promise(r=>setTimeout(r,0));
  for(let i=0;i<n;i++)inside[i]=cls.data[i*C+c]>=128?1:0;
  const dist=euclideanDistanceBytes(inside,dims,scratch);
  for(let i=0;i<n;i++)out[i*C+c]=dist[i];
 }
 onProgress?.(C,C);
 return{data:out,C,chan:cls.chan};
}
// the classification bytes and the per-segment distance bytes
// share one RGBA texture: channels as in cls (chan), alpha = the smallest
// distance over the enabled segments (bit s of mask), 255 when none. One
// fetch per ray step then serves the jump test and the classification.
// Needs a free channel: at most three segments stored (chan < 3).
// with {four:true} four stored channels are accepted as well: channels 0..2 go to the texture as before, the
// alpha is the smallest distance over every shown segment (channel 3 included), and channel 3's classification bytes are
// served by fourthChannelBytes for a second (R8) texture. Without the option the result is as before (null for four).
export function combineClassificationDistance(cls,dist,mask,out=null,{four=false}={}){
 const C=cls.C,n=cls.data.length/C,chan=cls.chan;
 if(chan.some(c=>c>=3)&&!four)return null;
 const res=out&&out.length===n*4?out:new Uint8Array(n*4);
 const used=[];for(let s=0;s<4;s++)if(chan[s]>=0&&chan[s]<3)used.push(chan[s]);
 const on=[];for(let s=0;s<4;s++)if(chan[s]>=0&&((mask>>s)&1))on.push(chan[s]);
 for(let i=0;i<n;i++){
  const b=i*C,o=i*4;
  for(const c of used)res[o+c]=cls.data[b+c];
  let m=255;for(const c of on){const v=dist.data[b+c];if(v<m)m=v}
  res[o+3]=m;
 }
 return res;
}
// only the alpha of combineClassificationDistance, one byte per voxel, for the voxels [i0, i1) into alpha[i0..i1): the smallest
// distance over the shown segments (bit s of mask, any stored channel), 255 when none, the same rule as above. The classification channels of
// the combined bytes do not depend on the mask, so a rebuild for a new mask only rewrites the alpha (vr-combo-rebuild.js; byte-identical to the
// one-shot result, unit-tested). Self-contained (no outer names): it also runs as the source of the rebuild worker.
export function combinedAlphaRange(dist,chan,mask,alpha,i0,i1){
 const C=dist.C,d=dist.data;let c0=-1,c1=-1,c2=-1,c3=-1,k=0;
 for(let s=0;s<4;s++)if(chan[s]>=0&&((mask>>s)&1)){const c=chan[s];if(k===0)c0=c;else if(k===1)c1=c;else if(k===2)c2=c;else c3=c;k++}
 for(let i=i0;i<i1;i++){
  const b=i*C;let m=255,v=0;
  if(c0>=0){v=d[b+c0];if(v<m)m=v}
  if(c1>=0){v=d[b+c1];if(v<m)m=v}
  if(c2>=0){v=d[b+c2];if(v<m)m=v}
  if(c3>=0){v=d[b+c3];if(v<m)m=v}
  alpha[i]=m;
 }
}
// the classification bytes of channel 3 (the fourth stored segment), one byte per voxel, for the VR shader's
// second texture (VRL_CLS4); null when no segment uses channel 3
export function fourthChannelBytes(cls){
 const C=cls.C,chan=cls.chan;if(!chan.includes(3)||C<4)return null;
 const n=cls.data.length/C,out=new Uint8Array(n);
 for(let i=0;i<n;i++)out[i]=cls.data[i*C+3];
 return out;
}
