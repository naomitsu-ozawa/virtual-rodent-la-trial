import {describe,expect,test} from 'vitest';
import {recoverCachedClassSupport,tagClassSupportTexture,ctShadedSupport} from '../../docs/vr-ct-scissor.js';

function fixture(C=4){
 const dims=[11,7,9],n=dims.reduce((a,b)=>a*b),chan=[0,C>=2?1:-1,C>=4?2:-1,C>=4?3:-1],data=new Uint8Array(n*C);
 for(let c=0;c<C;c++)data[((29+12*c)*C)+c]=127+c;
 const cls={data,C,chan};
 const P={cls,dist:{data:new Uint8Array(data.length),C,chan:chan.slice()},edit:{data:null,active:0,maskOnly:0}};
 return {P,dims};
}
function fakeIdle(){
 const pending=new Map();let stamp=0,n=0,on=true,can=true;
 const opts={alive:()=>on,mayRun:()=>can,now:()=>stamp+=.11,queueIdle:fn=>{pending.set(++n,fn);return n},cancelIdle:id=>pending.delete(id)};
 const step=(budget=40,didTimeout=false)=>{const [[id,f]]=pending;pending.delete(id);f({didTimeout,timeRemaining:()=>budget})};
 let count=0,finish=()=>{while(pending.size){step();if(++count>1024)throw Error('no finish')}return count};
 return {opts,pending,step,finish,block:()=>{can=false},unblock:()=>{can=true},invalidate:()=>{on=false}};
}
function signature(P,dims,tag=true){
 const L=12,[width,height,depth]=dims,n=width*height*depth;
 const tex=lanes=>({image:{data:new Uint8Array(n*lanes),width,height,depth},version:3,minFilter:L,magFilter:L});
 const four=P.cls.C===4,t={dims,combo:tex(4),cls4:four?tex(1):null};
 if(tag){tagClassSupportTexture(t.combo,P,dims,4);if(four)tagClassSupportTexture(t.cls4,P,dims,1)}
 const vec=a=>Object.fromEntries(a.map((e,i)=>['xyzw'[i],e]));
 const u=Object.fromEntries(Object.entries({editMask:0,editMaskOnly:0,bakeCut:0,limOn:0,diag:0,useCls:1,distInCls:1,ctShade:1,sliceSegOnly:1,sliceOpacity:1,planeCount:2,
  clsTex:t.combo,cls4Tex:t.cls4,segA:P.cls.chan.map(c=>({w:c>=0?1:0})),halfExt:{x:1,y:1,z:1},texDims:vec(dims),clsChan:vec(P.cls.chan)}).map(([key,value])=>[key,{value}]));
 const defs={VRL_NO_GENERAL:'',VRL_OPAQUE:'',...(four?{VRL_CLS4:''}:{})};
 return {t,canDraw:(out={c:[0,0,0],h:[0,0,0]})=>ctShadedSupport(P,t,u,defs,L,out)};
}
describe('natural idle recovery of accepted cached classifications',()=>{
 test.each([1,2,4])('encloses the known exact support in %d channels',C=>{
  const {P,dims}=fixture(C),h=fakeIdle(),expected=Array.from({length:C},(_,c)=>{
   const i=29+12*c,[w,k]=dims,v=[i%w,Math.floor(i/w)%k,Math.floor(i/(w*k))];
   return [...v.map((x,n)=>Math.max(0,(x-1.5)/dims[n])),...v.map((x,n)=>Math.min(1,(x+2.5)/dims[n]))];
  });
  const r=recoverCachedClassSupport(P,dims,h.opts),s=signature(P,dims);
  expect(recoverCachedClassSupport(P,dims,h.opts)).toBe(r);
  expect(s.canDraw()).toBe(false);
  expect(h.finish()).toBeGreaterThan(1);
  expect(r.result.channels).toEqual(expected);
  expect(s.canDraw()).toBe(true);
 });
 test('no progress while idle support is unavailable or frame cadence is strained',()=>{
  const {P,dims}=fixture(),h=fakeIdle(),r=recoverCachedClassSupport(P,dims,h.opts);
  for(let i=0;i<70;i++){h.step(.5);h.step(40,true)}
  h.block();for(let i=0;i<70;i++)h.step();
  expect(r.result).toBeNull();expect(h.pending.size).toBe(1);h.unblock();h.finish();
  expect(r.result).not.toBeNull();expect(h.pending.size).toBe(0);
 });
 test('cancel and retry has one callback and only enables the original bound bytes and version',()=>{
  const {P,dims}=fixture(),h=fakeIdle(),early=signature(P,dims);
  const abandoned=recoverCachedClassSupport(P,dims,h.opts),s=signature(P,dims),changed=signature(P,dims);
  h.step();abandoned.cancel();expect(h.pending.size).toBe(0);
  const r=recoverCachedClassSupport(P,dims,h.opts);h.finish();
  expect(r).not.toBe(abandoned);expect(abandoned.result).toBeNull();expect(s.canDraw()).toBe(true);expect(early.canDraw()).toBe(false);
  changed.t.combo.version++;expect(changed.canDraw()).toBe(false);
  s.t.combo.image.data=s.t.combo.image.data.slice();expect(s.canDraw()).toBe(false);
 });
 test.each(['source','generation','edited'])('discards in-progress metadata when %s changes',reason=>{
  const {P,dims}=fixture(),h=fakeIdle(),r=recoverCachedClassSupport(P,dims,h.opts);
  h.step();
  if(reason==='generation')h.invalidate();
  else if(reason==='source')P.cls.data=P.cls.data.slice();
  else P.edit.active=1;
  h.step();expect(h.pending.size).toBe(0);expect(r.result).toBeNull();expect(P.dist.classSupport).toBeUndefined();
 });
 test('no synthetic timer fallback',()=>{
  const {P,dims}=fixture(),h=fakeIdle();
  expect(recoverCachedClassSupport(P,dims,{...h.opts,queueIdle:undefined})).toBeNull();
  expect(h.pending.size).toBe(0);
 });
});

describe('CT scissor during staged distance-alpha rebuild',()=>{
 test('the busy flag alone does not change the bound of still-exact tagged textures',()=>{
  const {P,dims}=fixture(),h=fakeIdle();
  recoverCachedClassSupport(P,dims,h.opts);h.finish();
  const s=signature(P,dims),idle={c:[0,0,0],h:[0,0,0]},busy={c:[0,0,0],h:[0,0,0]};
  expect(s.canDraw(idle)).toBe(true);
  s.t.rb={busy:true};
  expect(s.canDraw(busy)).toBe(true);
  expect(busy).toEqual(idle);
 });
 test.each(['untagged','combo-version','fourth-version','replaced-bytes','edited'])('still rejects %s while rebuilding',reason=>{
  const {P,dims}=fixture(),h=fakeIdle();
  recoverCachedClassSupport(P,dims,h.opts);h.finish();
  const s=signature(P,dims,reason!=='untagged');
  s.t.rb={busy:true};
  if(reason==='combo-version')s.t.combo.version++;
  else if(reason==='fourth-version')s.t.cls4.version++;
  else if(reason==='replaced-bytes')s.t.combo.image.data=s.t.combo.image.data.slice();
  else if(reason==='edited')P.edit.active=1;
  expect(s.canDraw()).toBe(false);
 });
});
