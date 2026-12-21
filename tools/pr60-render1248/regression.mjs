import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const v=readFileSync(process.argv[2]||0,'utf8');
function extract(begin,end){
 const a=v.indexOf(begin),b=v.indexOf(end,a+begin.length);assert(a>=0&&b>a,begin);
 return v.slice(a,b)
}
const defs=extract(' const startBench=',' const stopSceneBench=');
const grab=extract(' const regrab=',' const dropPairGrips=');
const frame=extract('    const pOn=!!pair?.on;if(pOn){pair.mesh.updateWorldMatrix','      if(hq){');
const ownerStart=frame.indexOf('     if(pOn');assert(ownerStart>0);const owners=frame.slice(ownerStart);
function setup({full=true,owns='main',show=false}={}){
 return new Function('full','owns','show',`
 const vec=x=>({x,clone(){return vec(this.x)},copy(v){this.x=v.x;return this},setScalar(n){this.x=n;return this},applyMatrix4(){return this}});
 const scene={attach(o){attached.push(o.position.x);o.parent=this}},hand={attach(o){o.parent=this}},attached=[];
 const holder={position:vec(4),quaternion:vec(7),scale:vec(.04),parent:scene,rotateY(){}};
 const part={on:true,mesh:{parent:holder}},parts=[part],MAX_PLANES=10;
 const mk=i=>({own:owns==='pair',ownFlash:23,part:owns==='part'?part:null,px:i,py:0,pz:0,obj:{parent:holder,position:vec(i),quaternion:vec(i+1),scale:vec(.3),visible:show}});
 const planes=Array.from({length:full?MAX_PLANES:3},(_,i)=>mk(i+1)),section={on:show,selected:planes[0]};
 const pair=owns==='part'?null:{on:true,apos:vec(11),aquat:vec(22),mesh:{matrix:{}}};let pairHeld=null;
 const tmpIm={copy(){return this},invert(){return this}};
 const bench={active:false},anBench={active:false},selfCheck={active:false},ui={},pairLoading=false,mesh={}, settings={vres:2},segMode={},SEGMENT_PRESET_ORDER=[],segmentState={};
 const NORM_LONG=3.3,zoomClamp=x=>x,benchReceipt=()=>({}),sliceReady=()=>true,segAvail=()=>false,endAllDrags=()=>{},applyQuality=()=>{},refreshHandles=()=>{},menu={refresh(){}},L={benchRun:'',pt:''};
 const addPlane=()=>{const p=mk(44);planes.push(p);section.on=true;section.selected=p;return p};
 const removePlane=p=>{planes.splice(planes.indexOf(p),1);section.selected=planes.at(-1)||null};
 let carryOwn,carryPart;
 const pairPose=()=>{carryOwn=planes[0].own},partPose=()=>{carryPart=planes[0].part};
 const planePart=p=>p.part&&p.part.on&&p.part.mesh.parent?p.part:null;
 const planeOwnerNow=p=>!p.own,setPlaneOwner=(p,x)=>{p.own=x;p.ownFlash=99},partHolderNow=p=>p.part?null:part;
 const showOwnership=pl=>{
  const pOn=!!pair?.on;
  ${owners}
  }
 };
 let cancelSceneBenchOnPoseChange=()=>{},flash=0;const flashMsg=()=>flash++,ja=true;
 const grabbing=new Set(),grabKind=new Map(),grabP=vec(0),grabQ=vec(0);
 let grab1=null,grabN=0,twoHand=null,zoomWaitRelease=false;
 const scaleChanged=()=>false,emit=()=>{},poseMoved=()=>false,holdOf=()=>hand,pairGrabPlan=()=>({moveMain:true}),handDist=()=>1;
 ${grab}
 ${defs}
 return {bench,holder,hand,scene,attached,grabbing,planes,section,part,parts,carry:()=>[carryOwn,carryPart],flash:()=>flash,startBench,finishBench,showOwnership,regrab};
 `)(full,owns,show)
}
for(const owns of ['main','pair','part']) for(const full of [true,false]){
 const t=setup({owns,full}),pl=t.planes[0],original=[pl.own,pl.part,pl.px,pl.obj.position.x,pl.ownFlash];
 t.startBench();assert(t.bench.active);pl.obj.position.x=900;t.showOwnership(pl);
 assert.deepEqual([pl.own,pl.part,pl.px,pl.ownFlash],original.filter((_,i)=>i!==3));
 pl.own=!pl.own;pl.ownFlash=99;pl.part=null;pl.px=990;t.finishBench(false);
 assert.deepEqual([pl.own,pl.part,pl.px,pl.obj.position.x,pl.ownFlash],original);
 assert.equal(t.section.selected,pl);assert.equal(t.section.on,false);
 const [own,part]=t.carry();assert.equal(part,original[1]);if(owns!=='part')assert.equal(own,original[0]);
}
const s=setup();
s.grabbing.add(s.hand);s.holder.parent=s.hand;s.startBench();
assert(!s.bench.active);assert.equal(s.flash(),1);
s.grabbing.clear();s.holder.parent=s.scene;s.startBench();assert(s.bench.active);
s.holder.position.x=30;s.grabbing.add(s.hand);s.regrab();
assert(!s.bench.active);assert.deepEqual(s.attached,[4]);assert.equal(s.holder.parent,s.hand);
s.grabbing.clear();s.regrab();assert.equal(s.holder.parent,s.scene);
const p=setup({owns:'part'});p.part.held={};p.startBench();assert(!p.bench.active);
delete p.part.held;p.startBench();assert(p.bench.active);
p.parts.splice(0);p.part.on=false;p.planes[0].part=null;p.planes[0].obj.position.x=3;p.finishBench(false);
assert.equal(p.planes[0].part,null);assert.equal(p.planes[0].obj.position.x,3);
console.log('PASS six owner/slot cases and two grip/removed-part scenarios');
