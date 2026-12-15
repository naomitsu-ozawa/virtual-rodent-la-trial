// Optional raster-only bound when every drawable surface or slice is in tissue.
// Never changes a ray/box, a camera or an allocation. Metadata must be from
// the final classification bytes and accompany their own derived cache entry.
const bindings = new WeakMap(), recoveredSupport = new WeakMap();
const arrOf = a => Array.isArray(a);
const intDim = v => Number.isInteger(v) && v>=2 && v<=2048;
const vec = (v,i) => i===0?v.x:i===1?v.y:i===2?v.z:v.w;
export function classSupportMeta(meta,cls,dist,dims) {
 if(!meta||meta.version!==1||!cls||!dist||cls.C!==dist.C||![1,2,4].includes(cls.C)||
  !arrOf(dims)||dims.length!==3||!dims.every(intDim)||
  !arrOf(meta.dims)||meta.dims.length!==3||!dims.every((x,i)=>meta.dims[i]===x)||
  !arrOf(meta.chan)||meta.chan.length!==4||!arrOf(cls.chan)||!arrOf(dist.chan)||
  !meta.chan.every((x,i)=>Number.isInteger(x)&&x>=-1&&x<cls.C&&cls.chan[i]===x&&dist.chan[i]===x)||
  !arrOf(meta.channels)||meta.channels.length!==cls.C)return null;
 for(const b of meta.channels){
  if(b===null)continue;
  if(!arrOf(b)||b.length!==6||!b.every(Number.isFinite))return null;
  for(let k=0;k<3;k++)if(!(b[k]>=0&&b[k+3]<=1&&b[k]<b[k+3]))return null;
 }
 return meta;
}
export function tagClassSupportTexture(tex,P,dims,lanes){
 const {cls,dist}=P, meta=classSupportMeta(dist?.classSupport,cls,dist,dims);
 const pending=!meta&&!!recoveredSupport.get(dist);
 if(!tex||!cls||!dist||(!meta&&!pending)||P.edit?.active||P.edit?.data||P.edit?.maskOnly)return;
 const n=dims[0]*dims[1]*dims[2], data=tex.image?.data;
 if(cls.data?.length!==n*cls.C||dist.data?.length!==n*dist.C||
    tex.image.width!==dims[0]||tex.image.height!==dims[1]||tex.image.depth!==dims[2]||
    !(data instanceof Uint8Array)||data.length!==n*lanes)return;
 bindings.set(tex,{meta,pending,cls,dist,rawCls:cls.data,rawDist:dist.data,data,version:tex.version,lanes});
}
function exactTexture(tex,P,lanes,linear) {
 const b=bindings.get(tex),meta=b?.meta||(b?.pending?recoveredSupport.get(P.dist)?.result:null);
 return meta&&b&&b.cls===P.cls&&b.dist===P.dist&&b.rawCls===P.cls.data&&b.rawDist===P.dist.data&&
  meta===P.dist.classSupport&&b.data===tex.image.data&&b.version===tex.version&&
  b.lanes===lanes&&tex.minFilter===linear&&tex.magFilter===linear?meta:null;
}
// A visible CT slice can contribute outside tissue when a normal plane
// (segPlane == 0) is present. The actual dedicated program and exact plane
// uniforms must guarantee that every queued slice tests its target's tissue.
export function visibleSlicesInTissue(u,defs) {
 if(!Object.hasOwn(defs,'VRL_SEGCUT')||u.planeCut?.value!==0)return false;
 const planes=u.segPlane?.value,n=u.planeCount?.value,limit=defs.VRL_SEGCUT_LIMIT;
 if(!Number.isInteger(n)||n<1||n>10||planes?.length<n||
    (!Array.isArray(planes)&&!(planes instanceof Int32Array))||
    (limit!==undefined&&limit!==n))return false;
 const shared=Object.hasOwn(defs,'VRL_SHARED_INTERVAL'),first=planes[0];
 for(let i=0;i<n;i++){
  const slot=planes[i];
  if(!Number.isInteger(slot)||slot<1||slot>4||shared&&slot!==first)return false;
 }
 return !shared||n>=2&&u.segCutMask?.value===(1<<(first-1));
}
// Writes a box in local coordinates used by texCoord(). Class support is
// unioned only over the exact enabled slots of the current ray shader.
export function ctShadedSupport(P,t,u,defs,linear,out) {
 if(!P?.cls||!P.dist?.classSupport||!t?.combo||t.rb?.busy||!u||!defs||
    !Object.hasOwn(defs,'VRL_NO_GENERAL')||!Object.hasOwn(defs,'VRL_OPAQUE')||
    Object.hasOwn(defs,'VRL_PART')||Object.hasOwn(defs,'VRL_CLSBOX')||Object.hasOwn(defs,'VRL_NO_EVENTS')||
    P.edit?.active||P.edit?.data||P.edit?.maskOnly||
    u.editMask?.value||u.editMaskOnly?.value||u.bakeCut?.value||u.limOn?.value||
    u.diag?.value!==0||u.useCls?.value!==1||u.distInCls?.value!==1||
    !(u.sliceOpacity?.value>0)||!(u.planeCount?.value>0)||
    !(u.sliceSegOnly?.value===1&&u.ctShade?.value>0.5||
      u.sliceSegOnly?.value===0&&visibleSlicesInTissue(u,defs))||
    u.clsTex?.value!==t.combo)return false;
 const meta=exactTexture(t.combo,P,4,linear);
 if(!meta)return false;
 const four=meta.chan.includes(3);
 if(four!==Object.hasOwn(defs,'VRL_CLS4')||
    (four&&(u.cls4Tex?.value!==t.cls4||exactTexture(t.cls4,P,1,linear)!==meta)))return false;
 const half=u.halfExt?.value,texDims=u.texDims?.value,chan=u.clsChan?.value,visible=u.segA?.value;
 if(!half||!texDims||!chan||!visible)return false;
 const c=out.c,h=out.h;let any=false;
 for(let k=0;k<3;k++){
  if(!Number.isFinite(vec(half,k))||!(vec(half,k)>0)||
     t.dims?.[k]!==meta.dims[k]||vec(texDims,k)!==meta.dims[k]||
     t.combo.image.width!==meta.dims[0]||t.combo.image.height!==meta.dims[1]||t.combo.image.depth!==meta.dims[2])return false;
  c[k]=1;h[k]=0;
 }
 for(let s=0;s<4;s++){
  const ch=meta.chan[s], enabled=visible[s]?.w;
  if(vec(chan,s)!==ch||!Number.isFinite(enabled)||(enabled>0.5&&ch<0))return false;
  if(enabled<=0.5)continue;
  const b=meta.channels[ch];
  if(!b)continue; // certified empty channel
  any=true;
  for(let k=0;k<3;k++){c[k]=Math.min(c[k],b[k]);h[k]=Math.max(h[k],b[k+3]);}
 }
 if(!any)return false; // do not omit a draw completely in the optional path
 if(c[0]===0&&c[1]===0&&c[2]===0&&h[0]===1&&h[1]===1&&h[2]===1)return false;
 for(let k=0;k<3;k++){
  const l=c[k],r=h[k],s=vec(half,k);
  c[k]=(l+r-1)*s*(k===1?-1:1);
  // Slice queue admits a crossing within 1e-5 of its ray interval and
  // samples clamped class texels there. Enclose that object-space halo too.
  h[k]=(r-l)*s+2e-5;
 }
 return true;
}
// The pinhole projection of a convex box strictly between near/far has
// support within the projected eight-corner rectangle. Refuse odd matrices,
// near-eye volume, and clipped support instead of solving a near-plane hull.
export function supportProjectionOk(m,v,p,b,fullHalf){
 if(p[11]!==-1||p[15]!==0||p[3]!==0||p[7]!==0||m[3]!==0||m[7]!==0||m[11]!==0||m[15]!==1||
    v[3]!==0||v[7]!==0||v[11]!==0||v[15]!==1)return false;
 for(let i=0;i<16;i++)if(!Number.isFinite(m[i])||!Number.isFinite(v[i])||!Number.isFinite(p[i]))return false;
 const near=p[14]/(p[10]-1),far=p[10]===-1?Infinity:p[14]/(p[10]+1);
 if(!(near>0)||!(far>near))return false;
 const z0=-(v[2]*m[0]+v[6]*m[1]+v[10]*m[2]),z1=-(v[2]*m[4]+v[6]*m[5]+v[10]*m[6]),z2=-(v[2]*m[8]+v[6]*m[9]+v[10]*m[10]);
 const zt=-(v[2]*m[12]+v[6]*m[13]+v[10]*m[14]+v[14]),nearGuard=Math.max(near,0.03)+0.001;
 // The full proxy may enclose the eye even when the small support does not.
 if(!(zt-Math.abs(z0)*fullHalf[0]-Math.abs(z1)*fullHalf[1]-Math.abs(z2)*fullHalf[2]>nearGuard))return false;
 const z=zt+z0*b.c[0]+z1*b.c[1]+z2*b.c[2],r=Math.abs(z0)*b.h[0]+Math.abs(z1)*b.h[1]+Math.abs(z2)*b.h[2];
 return z-r>nearGuard&&z+r<far-0.001;
}
export function intersectSupportScissor(oldRect,bounded) {
 const x=Math.max(oldRect[0],bounded[0]),y=Math.max(oldRect[1],bounded[1]);
 const r=Math.min(oldRect[0]+oldRect[2],bounded[0]+bounded[2]),t=Math.min(oldRect[1]+oldRect[3],bounded[1]+bounded[3]);
 if(!(r>x&&t>y))return false; // fall back rather than omitting an eye entirely
 oldRect[0]=x;oldRect[1]=y;oldRect[2]=r-x;oldRect[3]=t-y;
 return true;
}

// An older derived cache can lack a certificate. Inspect its accepted class
// bytes (not the raw CT or min/max cache) only in a bounded natural-idle slice.
export function recoverCachedClassSupport(P,dims,{alive,mayRun,queueIdle,cancelIdle,now=()=>performance.now()}){
 const {cls,dist}=P,data=cls?.data,dd=dist?.data,C=cls?.C,chan=cls?.chan;
 if(!cls||!dist||dist.classSupport||P.edit?.active||P.edit?.data||P.edit?.maskOnly||!queueIdle||!cancelIdle||!alive())return null;
 const existing=recoveredSupport.get(dist);if(existing)return existing;
 if(!Array.isArray(dims)||dims.length!==3||dims.some(n=>!Number.isInteger(n)||n<2||n>256)||
    ![1,2,4].includes(C)||!(data instanceof Uint8Array)||data.length!==dims[0]*dims[1]*dims[2]*C||
    !Array.isArray(chan)||chan.length!==4||chan.some(c=>!Number.isInteger(c)||c< -1||c>=C)||
    !(dd instanceof Uint8Array)||dd.length!==data.length||dist.C!==C||
    !Array.isArray(dist.chan)||dist.chan.length!==4||dist.chan.some((v,i)=>v!==chan[i]))return null;
 const [w,h,d]=dims,rows=h*d,A=Array.from({length:C},()=>[w,h,d,-1,-1,-1]),ch=[...chan],ds=[...dims];
 const ticket={result:null,cancel:null};let row=0,id=null,stopped=false;
 recoveredSupport.set(dist,ticket);
 const current=()=>!stopped&&alive()&&P.cls===cls&&P.dist===dist&&cls.data===data&&dist.data===dd&&
  data.length===w*h*d*C&&dd.length===data.length&&cls.C===C&&dist.C===C&&
  ch.every((v,i)=>v===cls.chan?.[i]&&v===dist.chan?.[i])&&ds.every((v,i)=>v===dims[i])&&!dist.classSupport&&
  !P.edit?.active&&!P.edit?.data&&!P.edit?.maskOnly;
 const stop=()=>{
  stopped=true;if(id!==null)cancelIdle(id);id=null;ticket.cancel=null;
  if(recoveredSupport.get(dist)===ticket)recoveredSupport.delete(dist);
 };
 ticket.cancel=stop;
 function go(idle){
  id=null;if(!current()){stop();return}
  if(!idle.didTimeout&&mayRun()){
   const until=now()+Math.min(.5,Math.max(0,idle.timeRemaining()-1.5));
   while(row<rows&&now()<until&&idle.timeRemaining()>1.5){
    const y=row%h,z=(row/h)|0,off=row*w*C;
    for(let x=0,i=off;x<w;x++,i+=C)for(let c=0;c<C;c++){
     if(data[i+c]<127)continue;const a=A[c];
     if(x<a[0])a[0]=x;if(y<a[1])a[1]=y;if(z<a[2])a[2]=z;
     if(x>a[3])a[3]=x;if(y>a[4])a[4]=y;if(z>a[5])a[5]=z;
    }
    row++;
   }
  }
  if(row<rows){id=queueIdle(go);return}
  if(!current()){stop();return}
  const out={version:1,dims:ds,chan:ch,channels:A.map(a=>a[3]<0?null:[
   Math.max(0,(a[0]-1.5)/w),Math.max(0,(a[1]-1.5)/h),Math.max(0,(a[2]-1.5)/d),
   Math.min(1,(a[3]+2.5)/w),Math.min(1,(a[4]+2.5)/h),Math.min(1,(a[5]+2.5)/d)])};
  if(!classSupportMeta(out,cls,dist,dims)){stop();return}
  ticket.result=dist.classSupport=out;ticket.cancel=null;
 }
 id=queueIdle(go);return ticket;
}
