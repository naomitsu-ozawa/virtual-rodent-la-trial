import assert from 'node:assert/strict';
import {it} from 'vitest';
import {readFileSync} from 'node:fs';
import * as scale from '../../docs/vr-render-scale.js';

const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const cut=(s,a,b,at=0)=>{const i=s.indexOf(a,at),j=s.indexOf(b,i+a.length);assert(i>=0&&j>i);return s.slice(i,j)};
const next=read('docs/vr-view.js');
// Locked reference: preserve the old shared-column policy inside the same
// production draw function, including the old second-eye automatic clears.
const base=next.replace('const eye=solo&&(!shared||cleanShared)&&i<2?rsEyes[i]:null;',
 'const eye=solo&&!shared&&i<2?rsEyes[i]:null;')
 .replace('if(reuse&&(!shared||cleanShared)&&insideClear)renderer.autoClear=false;',
  'if(reuse&&!shared&&insideClear)renderer.autoClear=false;');
assert.notEqual(base,next);
const vendor=read('docs/vendor/three@0.186.0/build/three.module.js');
const webglBackground=cut(vendor,'function render( scene ) {','function addToRenderList(',vendor.indexOf('function WebGLBackground('));
const bg=Function('s','env','with(env){'+webglBackground+'render(s)}');
const makeDraw=s=>Function('ctx','with(ctx){'+cut(s,'     const drawEyes=(target,scale,peripheral)=>{','     const lowEyes=')+'return drawEyes}');
const old=makeDraw(base),cand=makeDraw(next);
const sc=read('docs/vr-ct-scissor.js');
const intersectSupportScissor=Function(cut(sc,'export function intersectSupportScissor(','\n}',0).replace('export ','')+'\n}\nreturn intersectSupportScissor')();
function v4(x=0,y=0,z=0,w=0){return {x,y,z,w,set(a,b,c,d){Object.assign(this,{x:a,y:b,z:c,w:d});return this},fromArray(a,i=0){return this.set(a[i],a[i+1],a[i+2],a[i+3])},copy(v){return this.set(v.x,v.y,v.z,v.w)}}}
function run(draw,o){
 const W=o.w||104,H=o.h||100,A=W*2+16,G=H+12, f=o.f??.46875, fp=o.per?f*(o.k||.5):f;
 const cams=[{viewport:v4(o.x||0,o.y||0,W,H),id:0,matrixWorldInverse:{elements:[0]},projectionMatrix:{elements:[]}},{viewport:v4((o.x||0)+W+(o.adj||0),(o.y||0)+(o.yd||0),W,H),id:1,matrixWorldInverse:{elements:[1]},projectionMatrix:{elements:[]}}];
 const es=[0,1].map(i=>o.seam&&i===0?{x0:W-W/4,y0:0,x1:W,y1:H,inside:false}:o.box===false?{inside:false,cover:0}:{x0:20+i*9,y0:9+i*20,x1:W-26,y1:H-18,inside:false});
 for(const e of es)if(e.cover==null)e.cover=(e.x1-e.x0)*(e.y1-e.y0);
 const supports=es.map(e=>e.cover>0?{...e,x0:e.x0+3,x1:e.x1-4,y0:e.y0+3,y1:e.y1-4}:e);
 const rsFov=cams.map(({viewport:v})=>{const R=[];scale.foveaRect(W*.5,H*.5,W,H,R);for(const i of [0,2])R[i]+=v.x;for(const i of [1,3])R[i]+=v.y;return R});
 const target={width:A,height:G,scissor:v4(0,0,o.clipped?Math.ceil(W*fp)-1:Math.ceil(A*fp)+2,Math.ceil(G*fp)+2),viewport:v4(),scissorTest:true};
 const rgba=new Uint32Array(A*G).fill(0x180043ad),depth=new Uint32Array(A*G).fill(0xbadd00), summaries={pixels:0,actualClears:0,draws:0,groups:0,seamClears:0};
 function each(rect,fn){for(let y=Math.max(0,Math.floor(rect.y));y<Math.min(G,rect.y+rect.w);y++)for(let x=Math.max(0,Math.floor(rect.x));x<Math.min(A,rect.x+rect.z);x++)fn(x,y,y*A+x)}
 const SC=()=>target.scissorTest?target.scissor:v4(0,0,A,G);
 function clearCurrent(){each(SC(),(_x,_y,n)=>{rgba[n]=0;depth[n]=0xffffff})}
 clearCurrent();

 const root={children:[],background:null};const ray={visible:true,material:{visible:true,defines:{VRL_SEGCUT:''}},layers:{test:()=>true},matrixWorld:{elements:[]}};root.children.push(ray);
 const renderer={autoClear:!o.autoOff,autoClearColor:true,autoClearDepth:true,autoClearStencil:false,
  xr:{getEnvironmentBlendMode:()=>o.reuse===false?'additive':(o.blend||'opaque')},
  getPixelRatio:()=>o.dpr||1,
  clear(){summaries.actualClears++;if(eye.id===1&&target.scissor.x===Math.floor(eye.viewport.x*fp))summaries.seamClears++;clearCurrent()},
  setRenderTarget(t){assert(t===target)},
  render(scene,camera){assert(scene===root);drawOne(camera)}
 };
 const coverage=cams.map((c,i)=>{const e=(o.ct?supports:es)[i],v=c.viewport;if(e.cover===0)return null;
  const vx=Math.floor(v.x*fp),vy=Math.floor(v.y*fp),vw=Math.ceil(v.z*fp),vh=Math.ceil(v.w*fp);
  return [vx+Math.ceil(e.x0*vw/v.z),vy+Math.ceil(e.y0*vh/v.w),vx+Math.floor(e.x1*vw/v.z),vy+Math.floor(e.y1*vh/v.w)];
 });
 let eye;
 function drawOne(c){eye=c; const S=SC(), V=target.viewport;
  bg(root,{renderer,getBackground:()=>null,clearColor:null,clearAlpha:0,premultipliedAlpha:true,setClear(){},state:{buffers:{depth:{setTest(){},setMask(){}},color:{setClear(){},setMask(){}}}}});
  summaries.draws++;summaries.pixels+=S.z*S.w;
  const p=coverage[c.id];
  if(!p)return;
  each(S,(x,y,n)=>{if(x>=V.x&&x<V.x+V.z&&y>=V.y&&y<V.y+V.w&&x>=p[0]&&x<p[2]&&y>=p[1]&&y<p[3]) {
    const d=(c.id===0?0x450000:0x680000)+((x+y)%1337);
    // Ray material uses depth testing: identical writes must survive existing earlier-eye pixels.
    if(d<=depth[n]){rgba[n]=((c.id===0?0xff177700:0xff642100)+(x*23+y*19)%255)>>>0;depth[n]=d}
  }});
 }
 const drawRects=new Int32Array(16);
 draw({renderer,lim:false,cams,volScene:root,pair:null,parts:[],session:{environmentBlendMode:o.blend|| (o.reuse===false?'additive':'opaque')},solo:o.solo!==false,
  rsEyes:es,fov:!!o.fov,rsFov,ctScissor:!!o.ct,w:A,h:G,ctScRects:new Int32Array(4),ctScBox:{},ctScEye:{},rsHalf:{},rsDims:{},supportProjectionOk:()=>true,eyeMetrics:(m,half,d,vi,pr,w,h,out)=>Object.assign(out,supports[vi[0]]),intersectSupportScissor,rayMesh:ray,lu:{planeCount:{value:o.cuts??2},segPlane:{value:[1,o.same?1:2]}},
  benchOn:false,ui:{swapBusy:false},diagAn:{noRegion:false},drawRects,volumeScissors:scale.volumeScissors,
  submitRing(t,c,n){summaries.groups++;for(let j=0;j<n;j+=4){target.scissor.fromArray(drawRects,j);drawOne(c)}}})(target,fp,!!o.per);
 return {rgba,depth,stats:summaries};
}
it('keeps both eye color and depth while avoiding untouched fractional atlas seam overdraw',()=>{
const boxes=[];
for(const f of [.5,.46875,.719,.75])for(const fov of [false,true])for(const per of [false,true])for(const same of [false,true])if(!per||fov)boxes.push({f,fov,per,same});
for(const extra of [{seam:true},{adj:1},{adj:-1},{yd:3},{clipped:true},{autoOff:true},{reuse:false},{solo:false},{box:false},{dpr:2},{blend:'alpha-blend'}]) for(const per of [false,true])boxes.push({f:.469,fov:per,per,...extra});
for(const ct of [false,true])for(const cuts of [0,1,2])for(const per of [false,true])for(const f of [.5,.469])boxes.push({f,ct,cuts,per,fov:per});
let changed=0, ring=0, unchanged=0, rayPx0=0,rayPx1=0;
const details=[];
for(const o of boxes){
 const a=run(old,o),b=run(cand,o);const delta=a.stats.pixels-b.stats.pixels;
 assert.deepEqual(b.rgba,a.rgba,'full RGBA target: '+JSON.stringify(o));
 assert.deepEqual(b.depth,a.depth,'full depth target: '+JSON.stringify(o));
 assert(b.stats.actualClears<=a.stats.actualClears);
 assert(delta>=0);
 const disabled=o.seam||o.adj||o.yd||o.clipped||o.autoOff||o.reuse===false||o.solo===false||o.dpr===2;
 if(disabled)assert.deepEqual(b.stats,a.stats,JSON.stringify(o));
 else if(delta>0){changed++;if(a.stats.groups||b.stats.groups)ring++;rayPx0+=a.stats.pixels;rayPx1+=b.stats.pixels}
 else unchanged++;
 details.push({o,baseline:a.stats,candidate:b.stats});
}
assert(changed>0&&ring>0&&unchanged>0);
});
