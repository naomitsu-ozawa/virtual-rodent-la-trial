// a part just cut out waits (q.wait) until its own bytes and the body's cut are baked; until then the body draws its target as before the cut, and both change in one step.
// The rules are run from the real source of docs/vr-view.js (the blocks named below) against a small stand-in of the session.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from '../../docs/vendor/three@0.186.0/build/three.module.js';
import { patchRegionLutMany, patchChildLutMany, markCutRegionLut, markCutChildLut, bakeRegionLut, bakeChildLut, partOwnRegionLut, partOwnChildLut, partHideOnlyRegionLut, partHideOnlyChildLut, bakeRegionAnyHidden, bakeChildAnyHidden, partSpreadDist, PART_CUT_REGION_BIT, PART_CUT_CHILD_BIT } from '../../docs/vr-part-view.js';
import { regionLutAlpha, regionLutHiddenSlots } from '../../docs/region-visibility.js';

const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); if (a < 0 || b < 0) throw new Error('not in the source: ' + (a < 0 ? from : to)); return src.slice(a, b) + '\n'; };
const blocks = [
  cut('const pbBoundOf=', '   const pbUnbind='),
  cut('const bakeSet=on=>{', '   // n740: the baked cut is lit'),
  cut('const bakeDrop=()=>{', '   partBakeDrop=()=>{'),
  cut('const bakeOkNow=r=>{', '   // ---- an earlier change: each detached part drawn by the ORDINARY program'), // partBakeCan, partCutHeld, partHideLoose, the wait, partPlain, bodyBakeFrame
  cut('partBakeFrame=()=>{partWaitFrame();', '   let cfgChain='),
  cut('partBodyDraws=partBodySetRaw;', '   // the program variant of a part'),
  cut('const partShow=q=>{', '   const partTargetOfRing='), // partShow, partHide, partFree
  cut('partFrame=()=>{\n', '   partRender=low=>{'),
  cut('const pfUid=new Set()', '   // the laser on the parts (CPU'), // partPatchRegion, partPatchChild
];
const attachSrc = cut('const attach=why=>{', '     const early='), attachAllSrc = cut('const attachAll=()=>{', "     cutStage('calc');\n     const shown=await partApply(()=>[...parts,...made");
const pageHidesSrc = cut('const pageHides=()=>{', '\n');

const tex = n => ({ image: { data: new Float32Array(n) }, needsUpdate: false });
// kinds: one 'region' / 'child' per target. The session: a clock, the page's hidden results, the two tables written as refreshRegionLut / refreshChildLut write them (the page's state, then the part patch, then the baked copy)
function session(kinds) {
  const body = `
  const pi=()=>{},partLogEv=(...a)=>{log.push(a.join(' '))},skipTick=pi,bakeLight=pi,partClsSync=pi,readHead=pi,partRehomeFrames=pi,fieldDrop=pi,bakeStep=pi,bakeFree=b=>{if(b)b.freed=true},regionColorSeen=()=>true,childColorSeen=()=>true;
  const performance={now:()=>S.now},console={warn:e=>{throw e}},ui={swapBusy:false},diagAn={noRegion:false},planes=[],n0={parts:new Set()},setKey='RC',four=false,running=true,PART_OUT_M=0.1;
  const anyHiddenIn=(a,n)=>{for(let i=1;i<=n;i++)if(regionLutHiddenSlots(a[i*4+3]))return 1;return 0};
  const scene=new THREE.Group(),holder=new THREE.Group(),mesh=new THREE.Mesh(),volScene=new THREE.Group(),head=new THREE.Vector3(0,0,2),partV=new THREE.Vector3(),partV2=new THREE.Vector3();scene.add(holder);holder.add(mesh);
  const uni={clsTex:{value:null},cls4Tex:{value:null},distInCls:{value:1},useCls:{value:1}},material={uniforms:uni},unifs=uni;
  const comboT={combo:{},comboMask:3,rb:null},hideBitsR=new Uint8Array(256),hideBitsC=new Uint8Array(256);let comboMask=3,bakeGen=0,bakeApplying=0;uni.clsTex.value=comboT.combo;
  const regionList=[],childList=[],tabR=new Float32Array(1024),tabC=new Float32Array(3072);
  const partRes={lutR:tex(1024),lutC:tex(3072),lutBakeR:tex(1024),lutBakeC:tex(3072),body:{ok:true},bodySet:{},bodyGen:1,bakeSkip:-1,bake:null,held:null,boundB:null,bakeBound:false};
  let parts=[],partBakeOn=()=>!!partRes.bakeBound,partBakeCan,partHideLoose,partPlain,partBakeFrame,partBodyDraws,partBodySet,partFrame,partPatchRegion,partPatchChild,partPose=()=>{S.posed++};
  const partHideSrc=()=>null,partVariantKey=()=>'noEvents',nxReady=()=>S.compiled,nEnsureX=()=>{S.asked++},nxComing=()=>S.coming,nFailed=new Set(),segCutHoldsBake=()=>S.holds,msets=new Map([['RC',{compiled:{has:()=>S.compiled}}]]),partBodySetRaw=vk=>parts.length&&partRes.body.ok?{k:vk}:null;
  const pbFrame=()=>{S.order.push('parts')},pbDrop=q=>{q.pb=null;q.pbOld=null},bakeInPlace=(r,b)=>{S.written++;b.upd.tex=null;b.upd=null;b.patch=null;b.ready=true};
  const bakeStart=r=>{S.order.push('body');r.bake={gen:bakeGen,bodyGen:r.bodyGen,mask:3,src:comboT.combo,tex:{},uids:new Set(parts.map(q=>q.uid)),ready:false}};
  const refreshRegionLut=()=>{S.tables++;tabR.fill(0);regionList.forEach((e,i)=>{const hid=S.hidden.has(e.rid);tabR[(i+1)*4+3]=regionLutAlpha(1,{shown:true,hidden:hid});hideBitsR[i+1]=hid?1:0});partPatchRegion(tabR)};
  const refreshChildLut=()=>{if(!childList.length)return;tabC.fill(0);childList.forEach((e,j)=>{tabC[(j+1)*4+3]=1});partPatchChild(tabC)};
  ${pageHidesSrc}${blocks.join('')}
  const made=[],t0=0,cutInfo={t0:0};
  const mk=kind=>{const list=kind==='region'?regionList:childList,index=list.length,uid=made.length+1,id=index+1;list.push(kind==='region'?{rid:'r'+id}:{key:'c'+id});
   const own=()=>({regionAnyHidden:{value:0},childAnyHidden:{value:0}}),q={uid,target:{kind,index,id,rid:'r'+id,key:'c'+id},mask:1,c:new THREE.Vector3(0.1*uid,0,0),box:{h:[0.1,0.1,0.1]},apos:new THREE.Vector3(),aquat:new THREE.Quaternion(),mesh:new THREE.Mesh(),rayMesh:new THREE.Mesh(),u:own(),nu:own(),
    lutOwnR:{...tex(1024),dispose:pi},lutOwnC:{...tex(3072),dispose:pi},mats:{vars:{},rays:{}},geo:{dispose:pi},on:false,held:null,anim:null,pf:null,pfE:null,bkey:'',pbSkip:'',pb:null,pbOld:null,freed:false};made.push(q);return q};
  kinds.forEach(mk);
  // the set with the part(s) is installed (partApply: every part has its field, bodyGen), then done() shows them
  const install=qs=>{for(const q of [...parts,...qs]){q.pf=q.pf||{};q.bkey=q.bkey||'k'+q.uid}partRes.bodyGen++};
  const attachOne=q=>{${attachSrc}attach('set')};
  const attachEvery=()=>{${attachAllSrc}attachAll()};
  const frame=()=>{S.now+=14;S.order.length=0;partPose();partBakeFrame();partFrame()};
  const bakePart=q=>{q.pb={bkey:q.bkey,bound:true,org:[0,0,0]}};
  refreshRegionLut();refreshChildLut();
  // what the body draws of a part's target now: baked = the bytes of the bound bake and the baked copy of the table; the VRL_PART body = the field; else its table
  const hiddenIn=(q,R,C)=>q.target.kind==='region'?regionLutHiddenSlots(R[q.target.id*4+3])!==0:C[1024+q.target.id*4+3]!==0;
  const inBody=q=>partRes.bakeBound?!partRes.boundB.uids.has(q.uid)&&!hiddenIn(q,partRes.lutBakeR.image.data,partRes.lutBakeC.image.data):partBodySet('combined')&&q.pf?false:!hiddenIn(q,tabR,tabC);
  return {S,q:made,partRes,comboT,uni,holder,tabR,tabC,install,attachOne,attachEvery,frame,bakePart,inBody,refreshRegionLut,refreshChildLut,partWaitDone,partFree,
   parts:()=>parts,remove:q=>{parts.splice(parts.indexOf(q),1);partFree(q)},plain:()=>partPlain(),bodySet:()=>partBodySet('combined'),loose:()=>partHideLoose(true)};`;
  const log = [], S = { now: 1000, compiled: true, coming: true, asked: 0, holds: false, written: 0, hidden: new Set(), posed: 0, tables: 0, order: [], log };
  const env = { THREE, S, log, tex, kinds, patchRegionLutMany, patchChildLutMany, markCutRegionLut, markCutChildLut, bakeRegionLut, bakeChildLut, partOwnRegionLut, partOwnChildLut, partHideOnlyRegionLut, partHideOnlyChildLut, bakeRegionAnyHidden, bakeChildAnyHidden, partSpreadDist, regionLutAlpha, regionLutHiddenSlots };
  return new Function(...Object.keys(env), body)(...Object.values(env));
}
const once = (s, q) => expect(s.inBody(q), 'u' + q.uid + ': drawn by the body or as a part, never both, never neither').toBe(!q.on);
const cutOut = (s, q) => { s.install([q]); s.attachOne(q); };
// one part out and baked, as after a finished cut-out
const withOneOut = kinds => { const s = session(kinds), [a] = s.q; cutOut(s, a); s.frame(); s.bakePart(a); s.partRes.bake.ready = true; s.frame(); expect(a.on && s.partRes.bakeBound).toBe(true); return s; };

describe('a part just cut out waits, and the body keeps its target', () => {
  for (const kind of ['region', 'child']) it(kind + ': nothing changes on the screen while it waits (tables, programs, the part itself)', () => {
    const s = session([kind, kind]), [q] = s.q, R = s.tabR.slice(), C = s.tabC.slice();
    cutOut(s, q);
    expect(q.wait).toBe(true); expect(s.parts()).toEqual([q]);
    for (let i = 0; i < 5; i++) {
      s.frame(); once(s, q); expect(q.on).toBe(false); expect(q.mesh.parent).toBe(null); expect(q.rayMesh.parent).toBe(null);
      expect(s.bodySet()).toBe(null); expect(s.plain()).toBe(true); // the ordinary (hide-free) program, not VRL_PART
      expect(s.tabR).toEqual(R); expect(s.tabC).toEqual(C); // no hidden bit, no cut bit, its colour as it was
    }
    expect(s.S.order).toEqual(['parts']); // both bakes are asked for meanwhile, the part's first; the body's was started in the first frame
    expect(s.partRes.bake).not.toBe(null);
  });
  it('the part\'s own table is ready while it waits (its target is shown in it)', () => {
    const s = session(['region', 'child']); s.install(s.q); for (const q of s.q) s.attachOne(q);
    expect(regionLutHiddenSlots(s.q[0].lutOwnR.image.data[7])).toBe(0); expect(s.q[1].lutOwnC.image.data[1024 + 7]).toBe(0);
  });
});

describe('both change in one step', () => {
  it('the body\'s cut is ready first: it is not used until the part\'s own bytes and their program are ready', () => {
    const s = session(['region']), [q] = s.q; cutOut(s, q); s.frame(); s.partRes.bake.ready = true; s.S.compiled = false;
    for (let i = 0; i < 3; i++) { s.frame(); once(s, q); expect(s.partRes.bakeBound).toBe(false); expect(q.on).toBe(false); }
    s.bakePart(q); s.frame(); expect(s.partRes.bakeBound).toBe(false); expect(q.on).toBe(false); once(s, q); // the program is still being compiled
    s.S.compiled = true; s.frame();
    expect(s.partRes.bakeBound).toBe(true); expect(q.on).toBe(true); expect(q.wait).toBe(false); expect(q.mesh.parent).toBe(s.holder); once(s, q);
    expect(s.uni.clsTex.value).toBe(s.partRes.boundB.tex);
  });
  it('the part\'s bytes are ready first: it is not shown until the body\'s cut is', () => {
    const s = session(['child']), [q] = s.q; cutOut(s, q); s.bakePart(q);
    for (let i = 0; i < 3; i++) { s.frame(); expect(q.on).toBe(false); once(s, q); }
    s.partRes.bake.ready = true; s.frame(); expect(q.on).toBe(true); expect(s.partRes.bakeBound).toBe(true); once(s, q);
  });
  it('a part whose own bytes cannot be made (pbSkip of this very field) does not hold the body', () => {
    const s = session(['region']), [q] = s.q; cutOut(s, q); s.frame(); s.partRes.bake.ready = true; q.pbSkip = 'another field'; s.frame(); expect(q.on).toBe(false);
    q.pbSkip = q.bkey; s.frame(); expect(q.on).toBe(true); expect(s.partRes.bakeBound).toBe(true); once(s, q);
  });
  it('a held bake of an earlier field (pbOld) is not the part\'s bytes yet', () => {
    const s = session(['region']), [q] = s.q; cutOut(s, q); s.frame(); s.partRes.bake.ready = true; s.bakePart(q); q.pbOld = q.pb; q.pb = null; s.frame(); expect(q.on).toBe(false); once(s, q);
  });
  it('it starts where its target is in the body at that moment, not where it was when the wait began', () => {
    const s = session(['region']), [q] = s.q; cutOut(s, q); s.frame(); s.holder.position.set(0, 1, 0); s.bakePart(q); s.partRes.bake.ready = true; s.frame();
    expect(q.anim.from.toArray().map(v => +v.toFixed(6))).toEqual([0.1, 1, 0]); expect(q.anim.t0).toBe(s.S.now);
  });
  it('the bake rewritten in the texture the body is drawn from: nothing is written while the second part waits (it was: the part was drawn nowhere)', () => {
    const s = withOneOut(['region', 'child']), [a, b] = s.q, bound = s.partRes.boundB; cutOut(s, b); s.frame();
    const nb = s.partRes.bake; expect(nb).not.toBe(bound); nb.tex = bound.tex; nb.upd = bound; nb.patch = {};
    for (let i = 0; i < 3; i++) { s.frame(); expect(s.S.written).toBe(0); expect(bound.tex).not.toBe(null); expect(b.on).toBe(false); once(s, a); once(s, b); }
    s.bakePart(b); s.frame(); expect(s.S.written).toBe(1); expect(b.on).toBe(true); expect(s.partRes.boundB).toBe(nb); once(s, a); once(s, b);
  });
  it('a program that failed or cannot be linked here is asked for, and not waited for', () => {
    const s = session(['region']), [q] = s.q; cutOut(s, q); s.frame(); s.partRes.bake.ready = true; s.bakePart(q); s.S.compiled = false; s.frame(); expect(q.on).toBe(false); expect(s.S.asked).toBeGreaterThan(0);
    s.S.coming = false; s.frame(); expect(q.on).toBe(true); once(s, q);
  });
  it('the dedicated sections\' field without the target is waited for', () => {
    const s = session(['child']), [q] = s.q; cutOut(s, q); s.frame(); s.partRes.bake.ready = true; s.bakePart(q); s.S.holds = true; s.frame(); expect(q.on).toBe(false); once(s, q);
    s.S.holds = false; s.frame(); expect(q.on).toBe(true); expect(s.partRes.bakeBound).toBe(true); once(s, q);
  });
  it('the bake is dropped and none can come: the parts that wait are shown in that very frame', () => {
    const s = withOneOut(['region', 'region']), b = s.q[1]; cutOut(s, b); s.frame(); expect(b.wait).toBe(true); s.comboT.comboMask = 1; s.frame(); expect(s.partRes.bakeBound).toBe(false); expect(b.on).toBe(true); once(s, b);
  });
  it('a second part, the body\'s next bake in a texture of its own: the first stays out, the second waits in the body until that bake, and is drawn once in every frame', () => {
    const s = withOneOut(['region', 'child']), [a, b] = s.q; cutOut(s, b); expect(b.wait).toBe(true);
    for (let i = 0; i < 3; i++) { s.frame(); once(s, a); once(s, b); expect(a.on).toBe(true); expect(b.on).toBe(false); expect(s.partRes.bakeBound).toBe(true); expect(s.plain()).toBe(true); }
    s.partRes.bake.ready = true; s.frame(); expect(b.on).toBe(false); once(s, b);
    s.bakePart(b); s.frame(); expect(b.on).toBe(true); once(s, a); once(s, b); expect(s.partRes.boundB.uids.has(b.uid)).toBe(true);
  });
});

describe('shown at once where the wait would not help', () => {
  const atOnce = (s, q) => { cutOut(s, q); expect(q.wait).toBe(false); expect(q.on).toBe(true); once(s, q); };
  it('the page hides a result', () => { const s = session(['region', 'region']); s.S.hidden.add('r2'); s.refreshRegionLut(); atOnce(s, s.q[0]); expect(s.tabR[7] & PART_CUT_REGION_BIT).toBe(PART_CUT_REGION_BIT); });
  it('the body cannot be baked (a failed try for this set, no combined texture, the classification off)', () => {
    { const s = session(['child']), q = s.q[0]; s.install([q]); s.partRes.bakeSkip = s.partRes.bodyGen; s.attachOne(q); expect(q.on).toBe(true); once(s, q); expect(s.tabC[1024 + 7] & PART_CUT_CHILD_BIT).toBe(PART_CUT_CHILD_BIT); }
    { const s = session(['region']); s.uni.distInCls.value = 0; atOnce(s, s.q[0]); }
    { const s = session(['region']); s.uni.useCls.value = 0; atOnce(s, s.q[0]); }
  });
  it('another part is out and the body is not baked: the field body would leave a hole where the new target is', () => {
    const s = withOneOut(['region', 'region']); s.comboT.comboMask = 1; s.frame(); expect(s.partRes.bakeBound).toBe(false); s.comboT.comboMask = 3; atOnce(s, s.q[1]);
  });
});

describe('the wait always ends', () => {
  const waiting = () => { const s = session(['region', 'region']), q = s.q[0]; cutOut(s, q); s.frame(); expect(q.wait).toBe(true); return [s, q]; };
  const shownNow = (s, q) => { const n = s.S.tables; s.frame(); expect(q.wait).toBe(false); expect(q.on).toBe(true); once(s, q); expect(s.S.tables).toBeGreaterThan(n); }; // the tables are written again in that step
  it('the page hides a result meanwhile', () => { const [s, q] = waiting(); s.S.hidden.add('r2'); s.refreshRegionLut(); shownNow(s, q); });
  it('the body\'s bake fails meanwhile', () => { const [s, q] = waiting(); s.partRes.bakeSkip = s.partRes.bodyGen; shownNow(s, q); });
  it('the combined texture goes out of use meanwhile', () => { const [s, q] = waiting(); s.uni.distInCls.value = 0; shownNow(s, q); });
  it('after 20 seconds, not before', () => { const [s, q] = waiting(), t = q.waitT; s.S.now = t + 19900; s.frame(); expect(q.on).toBe(false); s.S.now = t + 20000; shownNow(s, q); expect(s.S.log.at(-1)).toMatch(/^waitEnd u1 .* late$/); });
  it('whoever waits for it goes on: when it is shown, when it is taken away, and when nothing was waited for', async () => {
    { const [s, q] = waiting(); let n = 0; const p = [s.partWaitDone(q).then(() => n++), s.partWaitDone(q).then(() => n++)]; await null; expect(n).toBe(0); s.bakePart(q); s.partRes.bake.ready = true; s.frame(); await Promise.all(p); expect(n).toBe(2); await s.partWaitDone(q); }
    { const [s, q] = waiting(), p = s.partWaitDone(q); s.remove(q); await p; expect(q.freed).toBe(true); expect(q.wait).toBe(false); expect(q.on).toBe(false); s.refreshRegionLut(); once(s, q); s.frame(); expect(q.on).toBe(false); }
  });
});

describe('すべて切り出す: all of them wait, and are shown together', () => {
  it('one step for all; one of them not ready holds them all', () => {
    const s = session(['region', 'child', 'region']); s.install(s.q); s.attachEvery();
    expect(s.q.every(q => q.wait && !q.on)).toBe(true); s.frame(); s.partRes.bake.ready = true; s.bakePart(s.q[0]); s.bakePart(s.q[2]); s.frame();
    for (const q of s.q) { expect(q.on).toBe(false); once(s, q); }
    s.bakePart(s.q[1]); s.frame(); for (const q of s.q) { expect(q.on).toBe(true); once(s, q); }
  });
  it('none waits where the wait is not possible', () => { const s = session(['region', 'child']); s.uni.distInCls.value = 0; s.install(s.q); s.attachEvery(); for (const q of s.q) { expect(q.wait).toBe(false); expect(q.on).toBe(true); expect(q.anim).not.toBe(null); once(s, q); } });
});

describe('the callers (source)', () => {
  it('the cut-out ends (partBusy, the board, the message) only after the wait, and looks again whether the part and the session are still there', () => {
    expect(src).toContain("if(q.wait){cutStage('finish');await partWaitDone(q);if(q.freed||!running||P!==P0||partRes!==res)return false}");
    const d = src.slice(src.indexOf('const partDetach=async tg=>{'), src.indexOf('const partHold='));
    expect(d.indexOf('await partWaitDone(q)')).toBeLessThan(d.indexOf('flashMsg(PT.done,3500)'));
    expect(src).toContain('await Promise.all(made.map(partWaitDone));if(!running||P!==P0||partRes!==res||!material||made.some(q=>q.freed))');
  });
  it('a waiting part is not touched by the laser, the points, the cards, the ray budget or the sections (each asks q.on), and the frame does not show it', () => {
    for (const s of ["if(q.on&&q.mesh.parent&&q.target.kind==='child'&&partIdAt(q,l))return q;", "if(q.on&&q.mesh.parent&&q.target.kind==='region'&&partIdAt(q,l))return q;", 'if(q.on&&q.mesh.parent&&t.kind===kind&&', 'if(!q.on||!q.mesh.parent||!q.skip||(skipHeld&&q.held))continue;',
      'if(!q.on||!q.mesh.parent||!q.box)continue;', 'if(partBoxHas(partLocalOf(q,pos,tmpPv),q.box))', 'q.wait)continue;\n     if(!q.on)partShow(q);']) expect(src).toContain(s);
    const holder = src.slice(src.indexOf('// ---- an earlier change: the sections of the parts that are out.'), src.indexOf('const partOfFrame='));
    expect(holder.match(/for\(const q of parts\)\{if\(!q\.on\|\|!q\.mesh\.parent\)continue;/g)).toHaveLength(2);
  });
});
