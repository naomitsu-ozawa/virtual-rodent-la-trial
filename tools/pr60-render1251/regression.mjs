import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const v=readFileSync(process.argv[2]||0,'utf8'),old=process.argv[3]==='old';
function span(from,to){const i=v.indexOf(from),j=v.indexOf(to,i+from.length);assert(i>=0&&j>i,from);return v.slice(i,j)}
const scroll=span('  // thumbstick scroll:', '  // Highlight the outline');
const setupScroll=new Function(`
 let scrollAfterBench;const controllers=[],parts=[],pair=null,vrHalfExt=null,sweepOn=false,SCROLL_SPEED=1,tmpS=null,emit=()=>{};
 const mk=()=>({obj:{visible:true,parent:null,position:{x:0,y:0,z:0},translateX(m){this.position.x+=m}}});
 const A=mk(),B=mk(),T=mk(),planes=[A,B,T],bench={active:true},section={on:true,selected:null};
 const cancelSceneBenchOnPoseChange=()=>{bench.active=false;planes.pop();section.selected=A;};
 const tick=(scroll,scrollHeld=true,dt=1)=>{${scroll}};
 return {A,B,T,planes,bench,section,tick,set:n=>{section.selected=n}};
`);
const x=setupScroll();x.set(x.B);x.tick(1);x.tick(1);
const y=setupScroll();y.set(y.T);y.tick(1);y.tick(0,true);y.tick(1);
if(old){assert.deepEqual([x.A.obj.position.x,x.B.obj.position.x],[-2,0]);assert.equal(y.A.obj.position.x,-2)}
else{
 assert.deepEqual([x.A.obj.position.x,x.B.obj.position.x],[0,-2]);
 assert.equal(y.A.obj.position.x,0);
 y.tick(0,false);y.tick(1);assert.equal(y.A.obj.position.x,-1);
 const z=setupScroll();z.set(z.B);z.tick(1);z.planes.splice(z.planes.indexOf(z.B),1);z.tick(1);assert.equal(z.A.obj.position.x,0);
 assert(v.includes('else{scrollHeld=true;scroll+=ws.sign*wristScrollGain'));
 assert(v.includes('if(am>0.15)scrollHeld=true'));
}
const edit=span(' const deleteSection=', ' // the release of a section drag');
const setupUndo=new Function('kind','replace',`
 const history=[];let undoAt=null,flash='';
 const undoBtn={hide(){},show(){}},secUndo={push(snap){history.push({snap})},pop(){return history.pop()},peek(){return history.at(-1)}};
 const performance={now:()=>0},canAddDedicatedSection=()=>true,MAX_PLANES=10,FLING_UNDO_MS=3500,ja=true,bench={active:false};
 const tr=k=>k,flashMsg=x=>{flash=x},menu={refresh(){}},HAPTIC={ringConfirm:{}},pulse=()=>{},showUndoBoard=()=>{},readHead=()=>{},head=null;
 const holder={add:o=>{o.parent=holder},scale:{x:.04}},planeFrameLocalScale=()=>.3,vrHalfExt=[2,2,2];
 // A rotated rigid pose: transform positions in 2D and compose orientation angles.
 function q(a=0){return {a,x:0,y:0,z:1,w:1,copy(r){this.a=r.a;return this},invert(){this.a*=-1;return this},
  multiply(r){this.a+=r.a;return this},premultiply(r){return this.multiply(r)},set(x,y,z,w){this.a=w;return this}}}
 function p(x=0,y=0,z=0){return {x,y,z,set(x,y,z){Object.assign(this,{x,y,z});return this},
 applyMatrix4(m){const c=Math.cos(m.a),s=Math.sin(m.a);return this.set(c*this.x-s*this.y+m.x,s*this.x+c*this.y+m.y,this.z)}}}
 let nextPair=10;const mkPair=(x=1,y=3,a=Math.PI/2,gen=nextPair++)=>({on:true,job:{gen},mesh:{parent:holder,matrix:{x,y,a},quaternion:q(a)}});
 let pair=mkPair(),parts=[],owner;
 if(kind==='part'){owner={...mkPair(),uid:20};parts=[owner];pair=null}else owner=kind==='pair'?pair:null;
 const mk=()=>({obj:{position:p(),quaternion:q(),scale:{setScalar(){}}},cut:true,side:1,own:false,part:null});
 const pl=mk();pl.obj.position.set(1,0,0);pl.obj.quaternion.a=.24;
 if(owner){pl.obj.position.applyMatrix4(owner.mesh.matrix);pl.obj.quaternion.premultiply(owner.mesh.quaternion)}
 pl.own=kind==='pair';pl.part=kind==='part'?owner:null;
 const planes=[pl],section={on:true,selected:pl},planePart=pl=>pl.part,planeOwnerPair=pl=>pl.own,planeStartOwner=()=>!!pair,partStartHolder=()=>parts[0]||null;
 const tmpIv=p(),tmpIq=q(),tmpIm={copy(m){Object.assign(this,m);return this},invert(){const r=p(-this.x,-this.y).applyMatrix4({a:-this.a,x:0,y:0});this.a*=-1;this.x=r.x;this.y=r.y;return this}};
 const intoBox=(fn,pos)=>pos,snapPlaneCenterIntoBox=(pos)=>pos,qRot=()=>({}),cancelSceneBenchOnPoseChange=()=>{},refreshHandles=()=>{};
 const makeSectionSnapshot=z=>Object.freeze({...z,position:{...z.position},quaternion:{...z.quaternion,w:z.quaternion.a}});
 const restorePlan=()=>({ok:true,color:1,index:0}),makePlane=mk,setPlaneTarget=()=>{},startFly=()=>{},disposePlane=()=>{},detachPlane=p=>{planes.splice(planes.indexOf(p),1);section.selected=null};
 ${edit}
 deleteSection(pl);
 const snap=history[0].snap;
 if(owner){
  owner.mesh.matrix={x:-4,y:1,a:-Math.PI/2};owner.mesh.quaternion.a=-Math.PI/2;
  if(replace){if(pair)pair=mkPair();else parts=[{...mkPair(),uid:21}]}
 }
 const ok=restoreSection();const r=planes[0],o=r?.obj.position;
 return {ok,flash,snapKind:snap.ownerKind,snapId:snap.ownerId,part:r?.part?.uid||null,pair:!!r?.own,point:o&&[o.x,o.y],q:r?.obj.quaternion.a,coords:r&&[r.px,r.py,r.pz]};
`);
const primary=setupUndo('main',false);
if(old)assert.equal(primary.pair,true);
else{
 assert.equal(primary.pair,false);assert.equal(primary.snapKind,'main');
 for(const kind of ['pair','part']){
  const s=setupUndo(kind,false);assert(s.ok);assert.equal(s.snapKind,kind);
  assert.equal(s.pair,kind==='pair');assert.equal(s.part,kind==='part'?20:null);
  assert(Math.hypot(s.point[0]+4,s.point[1])<1e-9);
  assert(Math.abs(s.q-(.24-Math.PI/2))<1e-9);
  assert.deepEqual(s.coords,[...s.point,0]);
  const stale=setupUndo(kind,true);assert(!stale.ok);assert.equal(stale.point,undefined);assert(stale.flash);
 }
 assert(v.includes('pOn&&!bench.active&&pl.undoPairGen!==pair.job.gen'));
 assert.equal(v.split('pl.undoPairGen=null;').length,3);
}
console.log(old?'Reproduced old scroll retargeting and Undo picking the wrong model':'PASS latched stick/wrist target; live owner pose; removed/replaced owner rejection; ordinary primary Undo');
