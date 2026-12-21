import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [before,after,transfer]=process.argv.slice(2);
if(!before||!after||!transfer)throw Error('usage: node activation.test.mjs <1257-viewer.mjs> <1258-viewer.mjs> <vr-data-switch.js>');
function splice(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i,a);return s.slice(i,j)}
const queue=splice(readFileSync(transfer,'utf8'),'export function createUploadQueue','// The page is quiet').replace('export ','');
const prefix="\nfunction makeSimulation(delivery=72,requested=72){\n const sectionCadence=typeof createSectionCadence==='function'?createSectionCadence():null;\n let now=0, request=false, busy=false, programReady=false, copies=0, allocations=0, controller=0, prepareAge=0, lastCopies=0;\n const session={visibilityState:'visible'},running={session};\n const performance={now:()=>now},vrSaveGate={frame:{live:true,fast:1000/delivery,slow:1000/delivery,last:0,n:50}},targetRate=()=>requested,frameFault='';\n const uploadQueue={pending:0},ui={swapBusy:false},hist={isOpen:false},bench={},anBench={},selfCheck={},pending=[],maxPendingTimers=13,shotRequested=false;\n const gl={isContextLost:()=>false},sectionDirectTarget=()=>true,cellInputBusy=()=>busy,section={on:true},settings={cut:true,skipDiag:0};\n const partLogEv=()=>{},setKey='C',gpu={segCutWarm:new Map([['C|combined',()=>programReady]])},dims=[2,2,12],len=dims.reduce((n,d)=>n*d,1);\n const slabBox={min:{set(){}},max:{set(){}}},slabAt={set(){}};\n const renderer={copyTextureToTexture(){copies++}},THREE={RedFormat:1,UnsignedByteType:1,LinearFilter:1,ClampToEdgeWrapping:1};\n const P={cls:{data:new Uint8Array(len*2),C:2,chan:[0,1,-1,-1]},child:{rg:new Uint8Array(len*2)},dist:{}};\n const comboT={dims,combo:{}},getRb=t=>t.rb??=( {segCutPort:()=>({})} );\n const diagAn={},parts=[],msets=new Map(),hideFreeOf=()=>null,sectionWarmKey=(key,nh,part)=>key+(nh?'N':'')+(part?'|part':'');\n const segCutMaterials=(key,nh,limit,uniforms)=>({vars:{full:{uniforms}},rays:{}});\n const v=value=>({value}),cutPlanes=[{set(){throw Error('ordinary plane must not be parked')}},{set(){}}];\n const unifs={planeCount:v(1),planeCut:v(1),cutPlanes:v(cutPlanes),segA:v([{w:1},{w:1},{w:0},{w:0}]),distInCls:v(1),useCls:v(1),capOn:v(1),useSkip:v(0)};\n const material={uniforms:unifs},PLANE_PARK_W=-1e4,MAX_SECTION_PLANES=10,ja=true;\n const planes=[],gpuSegmentOrder=()=>['soft','bone'],shownMask=()=>3;\n\n const stubV=()=>({x:1,setScalar(){},copy(){return this},subVectors(){return this},normalize(){return this}});\n THREE.Vector3=function(){return stubV()};\n const MAX_PLANES=10,sweepOn=false,head=stubV(),tmpA=stubV(),tmpB=stubV(),holder={scale:stubV(),getWorldPosition(){},attach(){}},scene={add(){}},menu={refresh(){}};\n const makePlane=(color,cut)=>({color,cut,tg:{},obj:{position:stubV(),scale:stubV(),quaternion:{setFromUnitVectors(){}}}}),nextPlaneColor=()=>0x1144cc;\n const cancelSceneBenchOnPoseChange=()=>{},canAddDedicatedSection=()=>true,sliceReady=()=>true,readHead=()=>{},planeFrameLocalScale=()=>1;\n const planeStartOwner=()=>false,partStartHolder=()=>null,chooseSide=()=>{},refreshHandles=()=>{},emit=()=>{};\n const segAvail=Boolean,segmentState={soft:{},bone:{}},segMode={},childList=[{key:'child',segMask:1}],variantKey=()=>'combined';\n const dummyEdit={},skipDummy=()=>null,cellAnswer=()=>{},cellSource=()=>null,dropCellUpload=()=>{},segCut={active:false,status:''};\n let segCutDispose=()=>{},segCutDropUnused=()=>{},segCutTick=()=>{},segCutSet=()=>null;\n // Fake worker only: its phase advances as the actual host requests or polls.\n const createSegCutField=()=>{\n  let state='idle',mask=0,step=0;\n  return {get state(){return state},get kids(){return true},get fed(){return Math.min(step,2)/2},\n   request(m){mask=m;state='feeding';step=0;copies=0;},dispose(){state='error'},\n   tick(){if(state==='idle'||state==='ready'||state==='error')return null;step++;if(step===2)state='building';\n    if(step===4){state='ready';return {mask,workerMs:0,totalMs:0,bytes:new Uint8Array(len)}}return null;}\n  };\n };\n // Fake GL storage and transfer only. Use the actual upload queue/gates below.\n const slicedTexture=(k,bytes,d,bpp,format,type,filter,made,reuse,q)=>{\n  const tex=reuse||{image:{width:d[0],height:d[1],depth:d[2]},dispose(){}};if(!reuse)allocations++;\n  q.add({key:k,dims:d,depth:d[2],bytesPerSlice:d[0]*d[1]*bpp,tex,src:{}});return tex;\n };\n";
const post="\n const snapshot=()=>({requested:request,busy,warm:programReady,active:!!segCut.active,ordinary:!!(unifs.planeCut.value&1),copies,total:dims[2],allocations,controller,lastCopies,status:segCut.status,exposedField:!!unifs.segCutMask?.value,fieldMask:unifs.segCutMask?.value??0,planeMask:unifs.planeCut.value,segPlane:unifs.segPlane?.value.slice()??[],slots:unifs.segA.value.map(x=>x.w)});\n function frame(dt=1000/delivery,valid=true){now+=dt;vrSaveGate.frame.last=now;sectionCadence?.observe(now,valid);if(request&&++prepareAge>=3)programReady=true;\n  unifs.planeCount.value=planes.length;unifs.planeCut.value=planes.reduce((mask,p,i)=>p.cut?mask|(1<<i):mask,0);\n  const c=copies;segCutTick();lastCopies=Math.max(0,copies-c);return snapshot();\n }\n addPlane();return {snapshot,frame,requestCut(){request=true;prepareAge=0;return addPlane(null,true,{target:{kind:'preset',key:'soft'}});},closeCut(){request=false;prepareAge=0;planes.splice(1);return frame()},\n  input(b=true){busy=b;if(b)controller++;return snapshot()}};\n}\n";
function simulator(file){
 const s=readFileSync(file,'utf8');
 const activate=splice(s,'  const sectionUploadQueue=createUploadQueue','  // Optional 1-byte/4^3 proof');
 const load=splice(s,'  const disposeSegCutSkip=','  // the coarse step of a switch:');
 const create=splice(s,' const addPlane=(c=null',' const detachPlane=');
 const assignTarget=splice(s,' const setPlaneTarget=(pl,target)=>',' // number + corner');
 const cadence=s.includes('function createSectionCadence()')?splice(s,'function createSectionCadence()','function sectionDirectTarget'):'';
 if(cadence)assert.match(s,/sectionCadence\.observe\(vrSaveGate\.frame\.last,hasViewerPose&&document\.visibilityState!==['"]hidden['"]&&session\.visibilityState===['"]visible['"]\)/);
 return new Function(queue+cadence+prefix+activate+load+create+assignTarget+post+';return makeSimulation')();
}
const refs=[['1257',simulator(before)],['1258',simulator(after)]];
for(const [requested,hz] of [[72,72],[72,36],[72,24],[120,40],[72,22],[120,20]])for(const [name,make] of refs){
 const sim=make(hz,requested);assert.equal(sim.frame().ordinary,true);
 const plane=sim.requestCut();assert.deepEqual(plane.target,{kind:'preset',key:'soft'});assert.ok(Object.isFrozen(plane.target));
 let state,previous=0,firstActive=-1,firstCopy=-1;
 for(let i=0;i<120;i++){
  if(i===8)sim.input(true);if(i===13)sim.input(false);
  state=sim.frame();await Promise.resolve();
  if(i>=8&&i<13)assert.equal(state.copies,previous,'active input holds transfer');
  assert.equal(state.ordinary,true);assert.equal(state.planeMask,1);
  assert.deepEqual(state.slots,[1,1,0,0], 'target and spectator visibility stay on');
  assert.ok(state.copies-previous<=1,'one R8 slice maximum per frame');previous=state.copies;
  if(state.copies!==state.total)assert.equal(state.active,false,'no accelerated draw before all required slices');
  if(state.copies>0&&firstCopy<0)firstCopy=i;
  if(!state.active){assert.equal(state.fieldMask,0);assert.deepEqual(state.segPlane.slice(0,2),[0,0]);continue;}
  if(firstActive<0)firstActive=i;
  assert.equal(state.fieldMask,1,'R8 acceleration serves only selected soft tissue');
  assert.deepEqual(state.segPlane.slice(0,2),[0,1],'ordinary index remains non-dedicated; only soft tissue slot 1 is requested');
  assert.ok(!state.segPlane.includes(2),'spectator bone slot 2 never designated');
 }
 const active=hz>=24;
 assert.equal(state.active,active);
 assert.equal(state.copies,active?12:0);
 if(active)assert.ok(firstActive>firstCopy);
 console.log(JSON.stringify({name,requested,delivered:hz,activated:state.active,slices:state.copies,firstCopy,firstActive,fieldMask:state.fieldMask,ordinary:state.ordinary,spectatorUntouched:!state.segPlane.includes(2)}));
}

for(const [name,make] of refs){
 const sim=make(36,72);sim.requestCut();let s;
 for(let i=0;i<40;i++){s=sim.frame();await Promise.resolve();if(s.copies===1)break;}
 assert.equal(s.copies,1,'transfer had started before interruption');
 s=sim.frame(750);await Promise.resolve();
 assert.equal(s.copies,name==='1257'?2:1,'first resumed frame after long gap');
 assert.equal(s.active,false);
 if(name==='1258'){
  for(let i=0;i<7;i++){s=sim.frame();await Promise.resolve();assert.equal(s.copies,1);}
  s=sim.frame();await Promise.resolve();assert.equal(s.copies,2);
  s=sim.frame(1000/36,false);await Promise.resolve();assert.equal(s.copies,2,'invalid viewer pose cannot upload');
  for(let i=0;i<8;i++){s=sim.frame();await Promise.resolve();assert.equal(s.copies,2);}
  s=sim.frame();await Promise.resolve();assert.equal(s.copies,3);
 }
 console.log(JSON.stringify({name,longGapFirstResumeCopies:name==='1257'?2:1,newFreshSamplesBeforeResuming:name==='1257'?0:8}));
}

