// Optional proof for a data-driven section prefix. Never changes child bytes,
// visibility, ordinary material readiness, texture uploads or disposal.
export const UNKNOWN = Object.freeze([0,0,0,0,0,0,0]);
const EPS = 2**-24;
function wrapWithin(x,a,b){return Math.min(b,Math.max(a,x))}

function shapeOf(dims) {
  if (!dims || dims.length !== 3 || ![...dims].every(n=>Number.isSafeInteger(n)&&n>0&&n<=16384)) return null;
  return [dims[0],dims[1],dims[2]];
}
function edge(x,n,up) {
  const q=x/n, f=Math.fround(q);
  if (!up && f>q) return wrapWithin(Math.fround(f-EPS),0,1);
  if (up && f<q) return wrapWithin(Math.fround(f+EPS),0,1);
  return f;
}
function prefixFromBox(dims,min,max) {
  if(max[0]<0)return Object.freeze([0,0,0,2,0,0,0]); // Exact empty texture, never an absent/failed one.
  return Object.freeze([...min.map((i,a)=>edge(i,dims[a],false)),1,...max.map((i,a)=>edge(i+1,dims[a],true))]);
}

export function fusedChildPack(idx,ordinaryPack) {
  if (!idx) return idx;
  const {ids,hide,...rest}=idx,dims=shapeOf(idx.dims);
  if (!dims || !(ids instanceof Uint8Array) || (hide!=null&&!(hide instanceof Uint8Array))) return ordinaryPack(idx);
  const [w,h,d]=dims, n=w*h*d;
  if (ids.length!==n) return ordinaryPack(idx);
  const g=hide?.length===n?hide:ids,rg=new Uint8Array(2*n);
  let x0=w,x1=-1,y0=h,y1=-1,z0=d,z1=-1;
  for(let z=0,i=0,o=0;z<d;z++)for(let y=0;y<h;y++){
    let a=w,b=-1;
    for(let x=0;x<w;x++,i++,o+=2){
      const r=ids[i],v=g[i];
      rg[o]=r;rg[o+1]=v;
      if(r|v){if(a===w)a=x;b=x}
    }
    if(b>=0){if(a<x0)x0=a;if(b>x1)x1=b;if(y<y0)y0=y;if(y>y1)y1=y;if(z<z0)z0=z;z1=z}
  }
  return {...rest,rg,prefix:prefixFromBox(dims,[x0,y0,z0],[x1,y1,z1])};
}

// Receipt is bound only after the already-existing upload/installed path
// says this exact child texture is complete. Version alone cannot see GPU
// copyTextureToTexture, so callers must not publish on allocation/queuing.
export function makeChildPrefixGate(C) {
  let epoch=0, pending=null, accepted=null;
  const invalidate=()=>{epoch++;pending=null;accepted=null};
  const begin=(owner,child,tex)=>{
    epoch++;pending=null;accepted=null;
    const dims=shapeOf(child?.dims);
    if(!owner||!dims||!tex)return null;
    const t={epoch,owner,child,tex,dims,version:tex.version,data:child.rg};pending=t;return t;
  };
  const cancel=t=>{if(t&&t===pending){epoch++;pending=null}};
  const inspect=(child,tex,dims)=>{
    const im=tex.image,s=child.prefix;
    if(!im||im.data!==child.rg||!(im.data instanceof Uint8Array)||im.data.length!==2*dims[0]*dims[1]*dims[2]||
       im.width!==dims[0]||im.height!==dims[1]||im.depth!==dims[2]||
       dims[0]!==child.dims[0]||dims[1]!==child.dims[1]||dims[2]!==child.dims[2]||
       tex.format!==C.RGFormat||tex.type!==C.UnsignedByteType||
       tex.minFilter!==C.NearestFilter||tex.magFilter!==C.NearestFilter||
       tex.wrapS!==C.ClampToEdgeWrapping||tex.wrapT!==C.ClampToEdgeWrapping||tex.wrapR!==C.ClampToEdgeWrapping||
       tex.generateMipmaps!==false||tex.flipY!==false||tex.unpackAlignment!==1||
       !Array.isArray(s)||s.length!==7||s.some(x=>!Number.isFinite(x))||(s[3]!==1&&s[3]!==2))return false;
    if(s[3]===1)for(let a=0;a<3;a++)if(s[a]<0||!(s[a]<s[a+4])||s[a+4]>1)return false;
    return true;
  };
  return {
    begin,cancel,invalidate,
    commit(t,{ready=false,contextAlive=true}={}){
      if(!t||pending!==t||t.epoch!==epoch||!ready||!contextAlive)return false;
      if(t.version!==t.tex.version||t.data!==t.child.rg||!inspect(t.child,t.tex,t.dims))return false;
      pending=null;
      accepted={...t,prefix:Object.freeze([...t.child.prefix])};
      return true;
    },
    select({owner,child,tex,lut,u,primary,rays,parts=0,baked=false,partner=false,swapping=false,contextAlive=true,atlas=false,capture=false}){
      return this.choose(owner,child,tex,lut,u,primary,rays,!(capture||parts||baked||partner||swapping||!contextAlive),atlas);
    },
    choose(owner,child,tex,lut,u,primary,rays,on,atlas){
      if(!on||!accepted||
         owner!==accepted.owner||child!==accepted.child||tex!==accepted.tex||
         u!==primary||(atlas&&rays!==u)||u?.childTex?.value!==tex||!lut||u?.childLut?.value!==lut||
         tex.version!==accepted.version||child.rg!==accepted.data||!inspect(child,tex,accepted.dims)){
        return UNKNOWN;
      }
      return accepted.prefix;
    }
  };
}

// Cached bytes stay on their original Uint8Array. This optional cursor is
// never stepped on first draw/cache open, and drops the exact old identity
// on cancel/swap. Full-area interior rows require no reads once covered.
export function createChildPrefixCursor(child) {
  const d=shapeOf(child?.dims),raw=child?.rg;
  if(!d||!(raw instanceof Uint8Array)||raw.length!==2*d[0]*d[1]*d[2])return null;
  const [w,h,dep]=d;
  let row=0,x0=w,x1=-1,y0=h,y1=-1,z0=dep,z1=-1;
  const live=()=>child.rg===raw&&child.dims[0]===w&&child.dims[1]===h&&child.dims[2]===dep;
  return{
   step(count){
    if(!live())return false;
    const end=Math.min(h*dep,row+count);
    for(;row<end;row++){
     const y=row%h,z=(row/h)|0,o=2*row*w;
     const test=x=>raw[o+2*x]||raw[o+2*x+1];
     let any=false;
     for(let x=0;x<x0;x++)if(test(x)){x0=x;any=true;break}
     for(let x=w-1;x>x1;x--)if(test(x)){x1=x;any=true;break}
     if(!any&&(y<y0||y>y1||z<z0||z>z1))
      for(let x=x0;x<=x1;x++)if(test(x)){any=true;break}
     if(any){if(y<y0)y0=y;if(y>y1)y1=y;if(z<z0)z0=z;z1=z}
    }
    return row===h*dep;
   },
   result(){return row===h*dep&&live()?prefixFromBox(d,[x0,y0,z0],[x1,y1,z1]):null}
  };
}
export function recoverChildPrefixIdle(child,{
 queueIdle,cancelIdle,alive,mayRun,done,
 now=()=>performance.now(),budget=0.75,
}){
  if(child?.prefix||typeof queueIdle!=='function'||typeof cancelIdle!=='function')return null;
  const job=createChildPrefixCursor(child);
  if(!job)return null;
  let current=null,cancelled=false;
  function run(deadline){
    current=null;
    if(cancelled||!alive())return;
    const limit=now()+budget,rows=Math.max(1,Math.min(8,Math.floor(2048/child.dims[0])));
    if(mayRun())for(let calls=0;calls<8&&deadline.timeRemaining()>1.0&&now()<limit;calls++){
      if(job.step(rows)){
        const p=job.result();
        if(p&&alive()&&!cancelled){child.prefix=p;done?.()}
        return;
      }
    }
    if(!cancelled&&alive())current=queueIdle(run);
  }
  current=queueIdle(run);
  return {child,cancel(){cancelled=true;if(current!==null){cancelIdle(current);current=null}}};
}

// The stock prep Worker is assembled from the actual functions. Declare
// exactly the small, self-contained dependencies of the fused child pack.
export const childPrefixWorkerSource=()=>[
 'const EPS=2**-24;',wrapWithin,shapeOf,edge,prefixFromBox,fusedChildPack,
].map(f=>typeof f==='string'?f:f.toString()).join('\n');
