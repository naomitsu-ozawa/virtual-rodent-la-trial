import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const v=readFileSync(process.argv[2]||0,'utf8');
const mode=process.argv[3]||'fixed';
const span=(s,e)=>{const i=v.indexOf(s),j=v.indexOf(e,i+s.length);assert(i>=0&&j>i,s);return v.slice(i,j)};
const s=span(' const startBench=', ' const finishBench=');
const del=span(' const deleteSection=', ' const restoreSection=');
const undo=span(' const restoreSection=', ' // the release of a section drag');
const make=new Function('assert','caseName','input',`
 const close=(a,b)=>Math.abs(a-b)<1e-9;
 const q=(a=0)=>({a,x:0,y:0,z:0,w:1,set(x,y,z,w){Object.assign(this,{x,y,z,w});return this},clone(){return q(this.a)},copy(z){this.a=z.a;return this},invert(){this.a*=-1;return this}});
 const p=(x=0,y=0,z=0)=>({x,y,z,clone(){return p(this.x,this.y,this.z)},copy(v){return this.set(v.x,v.y,v.z)},set(x,y,z){Object.assign(this,{x,y,z});return this},
   setScalar(x){return this.set(x,x,x)},addScaledVector(v,t){return this.set(this.x+t*v.x,this.y+t*v.y,this.z+t*v.z)},
   applyQuaternion(q){const c=Math.cos(q.a),s=Math.sin(q.a);return this.set(c*this.x-s*this.y,s*this.x+c*this.y,this.z)},
   applyMatrix4(m){return this.applyQuaternion(q(m.a)).addScaledVector(m.t,1)}
 });
 const mat=(a,t)=>({a,t});const tmpIm={copy(m){this.a=m.a;this.t=m.t.clone();return this},invert(){this.a=-this.a;this.t.applyQuaternion(q(this.a));this.t.set(-this.t.x,-this.t.y,-this.t.z);return this}};
 const tmpQa=q(),tmpB=p(),scene={}, holder={parent:scene,position:p(),quaternion:q(),scale:p(.04,.04,.04),rotateY(a){this.quaternion.a+=a}};
 const part={on:true,box:{h:[.08,.015,.04]},c:p(.8,-.65,.2),mesh:{parent:holder,quaternion:q(.31),matrix:mat(.31,p(1.1,-.52,.07))}};
 const support=.6*.08+.8*.015,theta=Math.atan2(.8,.6),n=p(.6,.8,0),base=part.c.clone().addScaledVector(n,.0148);
 const MAX_PLANES=10, NORM_LONG=3.3, pair=null, parts=caseName==='sweep'?[part]:[], section={on:true,selected:null};
 const mk=(i,owner=null)=>({part:owner,own:false,color:100+i,cut:true,side:1,hand:'',obj:{parent:holder,position:p(i),quaternion:q(),scale:p(1,1,1),visible:true}});
 const planes=Array.from({length:caseName==='sweep'?MAX_PLANES:1},(_,i)=>mk(i,parts[0]));section.selected=planes[0];
 if(caseName==='sweep'){planes[0].obj.position.copy(base).applyMatrix4(part.mesh.matrix);planes[0].obj.quaternion.a=theta+.31}
 const anBench={active:false},selfCheck={active:false},ui={},pairLoading=false,mesh={},sliceReady=()=>true,grabbing=new Set(),partCutLive=()=>input==='cut',
 bench={active:false},zoomClamp=x=>x,segAvail=()=>false,SEGMENT_PRESET_ORDER=[],segMode={},segmentState={},settings={vres:1},endAllDrags=()=>{},refreshHandles=()=>{},applyQuality=()=>{},menu={refresh(){}},L={benchRun:''},ja=true;
 let now=0;const performance={now:()=>now},benchReceipt=()=>({epoch:0}),zoomEpoch=0,zoomLimit=()=>.30,comboT=null;
 const planePart=pl=>pl.part&&pl.part.on&&pl.part.mesh.parent?pl.part:null;
 const addPlane=()=>{const a=mk(5);planes.push(a);return a};const pairPose=()=>assert.fail('no pair');
 // A world-anchored part moves oppositely in the holder as the holder turns.
 const refreshPart=()=>{const a=holder.quaternion.a,m=part.mesh;
   m.quaternion.a=.31-a;m.matrix=mat(.31-a,p(1.1,-.52,.07).applyQuaternion(q(-a)));planes[0].obj.quaternion.a=theta+.31-a;
 };
 const undoHistory=[],flying=[],undoBtn={show(){},hide(){}},secUndo={
   push(s){undoHistory.push({snap:s})},peek(){return undoHistory.at(-1)},pop(){return undoHistory.pop()}
 };
 let disposed=0;const disposePlane=()=>disposed++,detachPlane=pl=>{planes.splice(planes.indexOf(pl),1);if(section.selected===pl)section.selected=planes[0]||null};
 const startFly=pl=>flying.push(pl),showUndoBoard=()=>{},flashMsg=()=>{},tr=k=>k,FLING_UNDO_MS=1,HAPTIC={ringConfirm:{amp:0,ms:0}},pulse=()=>{};
 const vrHalfExt=null,makeSectionSnapshot=x=>({...x,position:x.position.clone(),quaternion:x.quaternion.clone()}), planeOwnerPair=()=>false;
 const canAddDedicatedSection=()=>true,restorePlan=(snap,colors,len)=>({ok:len<MAX_PLANES,index:snap.index,color:snap.color}),makePlane=color=>mk(color-100),
 setPlaneTarget=()=>{},planeFrameLocalScale=()=>1,planeStartOwner=()=>false,partStartHolder=()=>null,readHead=()=>{},undoAt=null,head=null;
 holder.add=o=>{o.parent=holder};
 const finishBench=()=>{if(!bench.active)return;bench.active=false;if(bench.tempPlane&&planes.includes(bench.tempPlane)){detachPlane(bench.tempPlane);disposePlane(bench.tempPlane)}bench.tempPlane=null};
 const cancelSceneBenchOnPoseChange=()=>{if(bench.active)finishBench(false)};
 ${s}
 ${del}
 ${undo}
 if(caseName==='sweep'){
   startBench();assert(bench.active);const samples=[];
   for(now of [0,625,1250,1875,2500,4375]){
    if(typeof benchTurn==='function'){assert(benchTurn());refreshPart();benchPlacePlane()}
    else {refreshPart();benchTick()}
    const b=planes[0].obj.position.clone().applyMatrix4(tmpIm.copy(part.mesh.matrix).invert());
    samples.push((b.x-part.c.x)*n.x+(b.y-part.c.y)*n.y);
   }
   return {samples,support};
 }
 if(caseName==='cut'){startBench();return bench.active}
 const original=planes[0];startBench();
 const target=input==='normal'?original:bench.tempPlane;
 const ok=deleteSection(target,input==='throw'?{vel:p(2,3,4)}:{});
 const restored=restoreSection(null);
 return {ok,restored,count:planes.length,active:bench.active,undos:undoHistory.length,fly:flying.length,disposed};
`).bind(null,assert);
const sweep=make('sweep');
if(mode==='old'){
 assert(sweep.samples.some(x=>Math.abs(x)>sweep.support),'old part sweep reproduces out-of-box frame');
 assert.equal(make('delete','temp').restored,true,'old temporary frame is resurrected by undo');
 assert.equal(make('cut','cut'),true,'old bench starts during extraction');
 console.log('Reproduced all three old benchmark races');
}else{
 assert(sweep.samples.every(x=>Math.abs(x)<sweep.support));
 assert(Math.abs(sweep.samples[0]-.0148)<1e-9);
 assert(Math.max(...sweep.samples)-Math.min(...sweep.samples)>.09);
 for(const path of ['temp','throw'])assert.deepEqual(make('delete',path),{ok:true,restored:false,count:1,active:false,undos:0,fly:0,disposed:1});
 assert.deepEqual(make('delete','normal'),{ok:true,restored:true,count:1,active:false,undos:0,fly:0,disposed:2});
 assert.equal(make('cut','cut'),false);
 const a=v.indexOf('const benchMotion=benchTurn()'),b=v.indexOf('if(benchMotion)benchPlacePlane()',a),p=v.indexOf('   for(const pl of planes){',b);
 assert(a>0&&b>a&&p>b&&v.slice(a,b).includes('partPose()')&&v.slice(a,b).includes('pairPose()'));
 assert.equal(v.split("cancelSceneBenchOnPoseChange();partBusy=true;flashMsg(PT.preparing").length,3);
 console.log('PASS rotated small-part sweep (six frames), temp deletion and throw, real undo, pending and new extraction guards');
}
if(mode!=='old'){
 const fist=span(' const startFistSection=',' const updateFistDrag=');
 for(const transient of [true,false]){
  const result=new Function('transient',`
    const trace=[],pl={obj:{position:{x:1,y:2,z:3},quaternion:{}},hand:''},planes=[pl],vrHalfExt=[1,1,1],c={userData:{}},section={selected:pl};
    const draggedBy=()=>false,cancelSceneBenchOnPoseChange=()=>{trace.push('cancel');if(transient)planes.length=0};
    const anchorInHolder=()=>{trace.push('anchor');return{p:{},q:{}}},drawHandle=()=>{},emit=()=>{},sectionFollowStart=()=>({}),pulse=()=>{},menu={refresh(){}},HAPTIC={select:{}};
    ${fist}
    return [startFistSection(c,pl),trace,!!c.userData.drag];
  `)(transient);
  assert.deepEqual(result,transient?[true,['cancel'],false]:[true,['cancel','anchor'],true]);
 }
 assert(v.includes("if(bench.active&&section.on&&section.selected&&scroll&&dt)cancelSceneBenchOnPoseChange();\n  const sp=section.selected;"));
 console.log('PASS manual palm grab and scroll cannot edit the temporary benchmark frame');
}
