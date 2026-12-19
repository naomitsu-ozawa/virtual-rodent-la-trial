import {readFileSync as read} from 'node:fs';
import assert from 'node:assert/strict';
const [baseline,candidate,queueFile]=process.argv.slice(2);assert.ok(baseline&&candidate&&queueFile,'expected released viewer, candidate viewer, actual sliced queue files');
const stem="const prefix=\"\\nfunction makeSimulation(delivery=72,requested=72){\\n const sectionCadence=typeof createSectionCadence==='function'?createSectionCadence():null;\\n let now=0, request=false, busy=false, programReady=false, copies=0, allocations=0, controller=0, prepareAge=0, lastCopies=0;\\n const session={visibilityState:'visible'},running={session};\\n const performance={now:()=>now},vrSaveGate={frame:{live:true,fast:1000/delivery,slow:1000/delivery,last:0,n:50}},targetRate=()=>requested,frameFault='';\\n const uploadQueue={pending:0},ui={swapBusy:false},hist={isOpen:false},bench={},anBench={},selfCheck={},pending=[],maxPendingTimers=13,shotRequested=false;\\n const gl={isContextLost:()=>false},sectionDirectTarget=()=>true,cellInputBusy=()=>busy,section={on:true},settings={cut:true,skipDiag:0};\\n const partLogEv=()=>{},setKey='C',gpu={segCutWarm:new Map([['C|combined',()=>programReady]])},dims=[2,2,12],len=dims.reduce((n,d)=>n*d,1);\\n const slabBox={min:{set(){}},max:{set(){}}},slabAt={set(){}};\\n const renderer={copyTextureToTexture(){copies++}},THREE={RedFormat:1,UnsignedByteType:1,LinearFilter:1,ClampToEdgeWrapping:1};\\n const P={cls:{data:new Uint8Array(len*2),C:2,chan:[0,1,-1,-1]},child:{rg:new Uint8Array(len*2)},dist:{}};\\n const comboT={dims,combo:{}},getRb=t=>t.rb??=( {segCutPort:()=>({})} );\\n const diagAn={},parts=[],msets=new Map(),hideFreeOf=()=>null,sectionWarmKey=(key,nh,part)=>key+(nh?'N':'')+(part?'|part':'');\\n const segCutMaterials=(key,nh,limit,uniforms)=>({vars:{full:{uniforms}},rays:{}});\\n const v=value=>({value}),cutPlanes=[{set(){throw Error('ordinary plane must not be parked')}},{set(){}}];\\n const unifs={planeCount:v(1),planeCut:v(1),cutPlanes:v(cutPlanes),segA:v([{w:1},{w:1},{w:0},{w:0}]),distInCls:v(1),useCls:v(1),capOn:v(1),useSkip:v(0)};\\n const material={uniforms:unifs},PLANE_PARK_W=-1e4,MAX_SECTION_PLANES=10,ja=true;\\n const planes=[],gpuSegmentOrder=()=>['soft','bone'],shownMask=()=>3;\\n\\n const stubV=()=>({x:1,setScalar(){},copy(){return this},subVectors(){return this},normalize(){return this}});\\n THREE.Vector3=function(){return stubV()};\\n const MAX_PLANES=10,sweepOn=false,head=stubV(),tmpA=stubV(),tmpB=stubV(),holder={scale:stubV(),getWorldPosition(){},attach(){}},scene={add(){}},menu={refresh(){}};\\n const makePlane=(color,cut)=>({color,cut,tg:{},obj:{position:stubV(),scale:stubV(),quaternion:{setFromUnitVectors(){}}}}),nextPlaneColor=()=>0x1144cc;\\n const cancelSceneBenchOnPoseChange=()=>{},canAddDedicatedSection=()=>true,sliceReady=()=>true,readHead=()=>{},planeFrameLocalScale=()=>1;\\n const planeStartOwner=()=>false,partStartHolder=()=>null,chooseSide=()=>{},refreshHandles=()=>{},emit=()=>{};\\n const segAvail=Boolean,segmentState={soft:{},bone:{}},segMode={},childList=[{key:'child',segMask:1}],variantKey=()=>'combined';\\n const dummyEdit={},skipDummy=()=>null,cellAnswer=()=>{},cellSource=()=>null,dropCellUpload=()=>{},segCut={active:false,status:''};\\n let segCutDispose=()=>{},segCutDropUnused=()=>{},segCutTick=()=>{},segCutSet=()=>null;\\n // Fake worker only: its phase advances as the actual host requests or polls.\\n const createSegCutField=()=>{\\n  let state='idle',mask=0,step=0;\\n  return {get state(){return state},get kids(){return true},get fed(){return Math.min(step,2)/2},\\n   request(m){mask=m;state='feeding';step=0;copies=0;},dispose(){state='error'},\\n   tick(){if(state==='idle'||state==='ready'||state==='error')return null;step++;if(step===2)state='building';\\n    if(step===4){state='ready';return {mask,workerMs:0,totalMs:0,bytes:new Uint8Array(len)}}return null;}\\n  };\\n };\\n // Fake GL storage and transfer only. Use the actual upload queue/gates below.\\n const slicedTexture=(k,bytes,d,bpp,format,type,filter,made,reuse,q)=>{\\n  const tex=reuse||{image:{width:d[0],height:d[1],depth:d[2]},dispose(){}};if(!reuse)allocations++;\\n  q.add({key:k,dims:d,depth:d[2],bytesPerSlice:d[0]*d[1]*bpp,tex,src:{}});return tex;\\n };\\n\";\nconst post=\"\\n const snapshot=()=>({requested:request,busy,warm:programReady,active:!!segCut.active,ordinary:!!(unifs.planeCut.value&1),copies,total:dims[2],allocations,controller,lastCopies,status:segCut.status,exposedField:!!unifs.segCutMask?.value,fieldMask:unifs.segCutMask?.value??0,planeMask:unifs.planeCut.value,segPlane:unifs.segPlane?.value.slice()??[],slots:unifs.segA.value.map(x=>x.w)});\\n function frame(dt=1000/delivery,valid=true){now+=dt;vrSaveGate.frame.last=now;sectionCadence?.observe(now,valid);if(request&&++prepareAge>=3)programReady=true;\\n  unifs.planeCount.value=planes.length;unifs.planeCut.value=planes.reduce((mask,p,i)=>p.cut?mask|(1<<i):mask,0);\\n  const c=copies;segCutTick();lastCopies=Math.max(0,copies-c);return snapshot();\\n }\\n addPlane();return {snapshot,frame,requestCut(){request=true;prepareAge=0;return addPlane(null,true,{target:{kind:'preset',key:'soft'}});},closeCut(){request=false;prepareAge=0;planes.splice(1);return frame()},\\n  input(b=true){busy=b;if(b)controller++;return snapshot()}};\\n}\\n\";\nfunction simulator";
const cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert(i>=0&&j>i,a);return s.slice(i,j)};
const pref=Function(cut(stem,'const prefix=','const post=')+';return prefix;')()
 .replace('makeSimulation(delivery=72,requested=72)','makeSimulation(delivery=72,requested=72,withKids=true)')
 .replace('dims=[2,2,12]', 'dims=[2,2,256]')
 .replace('bytesPerSlice:d[0]*d[1]*bpp', 'bytesPerSlice:65536')
 .replace('copyTextureToTexture(){copies++}', 'copyTextureToTexture(_src,_dst,_box,_at){order.push(["copy",slabBox.start,slabBox.extent]);copies+=slabBox.extent-slabBox.start}')
 .replace('min:{set(){}}', 'min:{set(x,y,z){slabBox.start=z}},start:0')
 .replace('max:{set(){}}', 'max:{set(x,y,z){slabBox.extent=z}},extent:0')
 .replace("const session={visibilityState:'visible'}","const session={visibilityState:'visible',frameRate:requested}")
 .replace(' let now=0,',' let now=0,age=0,frameNo=0,hide=false,warmLive=true,planned=3,visible=3; const requests=[],order=[]; let ')
 .replace('vars:{full:{uniforms}}', 'vars:{full:{uniforms},combined:{uniforms}}')
 .replace("['C|combined',()=>programReady]", "['C|combined',()=>programReady&&warmLive]")
 .replace('const diagAn={},parts=[]', 'const diagAn={},parts=[],pair=null,pageHides=()=>hide')
 .replace('let segCutDispose=()=>{},', 'let segCutStageEarly=()=>{},segCutDispose=()=>{},')
 .replace('performance={now:()=>now}', 'performance={now:()=>now+age}')
 .replace('len*2),C:2,chan:[0,1,-1,-1]},child:{rg:new Uint8Array(len*2)}','len*3),C:3,chan:[0,1,2,-1]},child:withKids?{rg:new Uint8Array(len*2)}:null')
 .replace('dims,combo:{}','dims,combo:{image:{data:new Uint8Array(4*len)}}')
 .replace("['soft','bone'],shownMask=()=>3","['soft','bone','third'],shownMask=()=>planned")
 .replace('segmentState={soft:{},bone:{}}','segmentState={soft:{},bone:{},third:{}}')
 .replace('request(m){mask=m;','request(m){requests.push(m);order.push(["request",m]);mask=m;')
 .replace("step++;if(step===2)state='building';", "step++;order.push([state,step]);if(step===2)state='building';")
 .replace('if(!reuse)allocations++;', 'if(!reuse)allocations++;order.push(["stage"]);');
const post=Function(cut(stem,'const post=','function simulator')+';return post;')()
 .replace('controller,lastCopies,status:','controller,lastCopies,requests:[...requests],order:order.splice(0),status:')
 .replace('unifs.planeCount.value=planes.length;','unifs.segA.value.forEach((x,i)=>x.w=!!(visible&(1<<i))?1:0);unifs.planeCount.value=planes.length;')
 .replace('frame(dt=1000/delivery,valid=true){now+=dt;', 'frame(dt=1000/delivery,valid=true,earlyAge=0,lateAge=earlyAge){frameNo++;now+=dt;')
 .replace('const c=copies;segCutTick();','const c=copies;age=earlyAge;if(segCut.requestedMask)segCutStageEarly(unifs,gpuSegmentOrder(),planned);age=lateAge;segCutTick();')
 .replace('input(b=true){',`vis(v,sh){visible=v;planned=sh}, target(k){planes.at(-1).target={kind:'preset',key:k}}, hide(on){hide=on}, warm(on){warmLive=on}, modeChange(){comboT.rb=null}, input(b=true){`);
const queue=cut(read(queueFile,'utf8'),'export function createUploadQueue','// The page is quiet').replace('export ','');
function make(s){return Function(queue+cut(s,'function createSectionCadence()','function sectionDirectTarget')+pref+cut(s,'  const sectionUploadQueue=createUploadQueue','  // Optional 1-byte/4^3 proof')+cut(s,'  const disposeSegCutSkip=','  // the coarse step of a switch:')+cut(s,' const addPlane=(c=null',' const detachPlane=')+cut(s,' const setPlaneTarget=(pl,target)=>',' // number + corner')+post+';return makeSimulation')();}


const results=[];
const routes=[['released',read(baseline,'utf8')],['candidate',read(candidate,'utf8')]];
const hz72=1000/72;
const jitter=i=>(i%7===0?2:1)*hz72;
const jitterAfterWarm=i=>i<14?hz72:jitter(i);
const cases=[
 {name:'stable72',d:()=>hz72,expect:[true,true]},
 {name:'stable72LateStage',d:()=>hz72,ages:()=>[7.45,7.65],expect:[true,true]},
 {name:'strictOneBriefOpeningAfterJitter',d:i=>i>=90&&i<=103?hz72:jitter(i),expect:[true,true]},
 {name:'jitterAfterStrictAllocation',d:jitterAfterWarm,expect:[true,true]},
 {name:'jitterNeverStrict',d:jitter,expect:[false,false]},
 {name:'jitterLateCopy',d:jitterAfterWarm,ages:i=>i<14?[0,0]:[2.01,2.01],expect:[false,false]},
 {name:'longGap',d:i=>i===59?100:hz72,expect:[true,true]},
 {name:'invalidPose',d:()=>hz72,valid:false,expect:[false,false]},
 {name:'slow22',d:()=>1000/22,expect:[false,false]},
 {name:'activeInput',d:()=>hz72,input:true,expect:[false,false]},
 {name:'laterInput',d:jitterAfterWarm,act:(i,q)=>{if(i===14)q.input(true)},expect:[false,false]},
 {name:'targetChangeBeforeEarlyStage',d:()=>hz72,ages:()=>[7.45,7.65],act:(i,q)=>{if(i===58)q.target('bone')},expect:[true,true],expectedPlane:2},
 {name:'visibilityChangeBeforeEarlyStage',d:()=>hz72,ages:()=>[7.45,7.65],act:(i,q)=>{if(i===58)q.vis(7,7)},expect:[true,true]},
 {name:'comboReplacementBeforeEarlyStage',d:()=>hz72,ages:()=>[7.45,7.65],act:(i,q)=>{if(i===58)q.modeChange()},expect:[true,true]},
 {name:'programLostBeforeEarlyStage',d:()=>hz72,ages:()=>[7.45,7.65],act:(i,q)=>{if(i===60)q.warm(false)},expect:[false,false]},
 {name:'visibilityChangeDuringUpload',d:()=>hz72,ages:()=>[7.45,7.65],act:(i,q)=>{if(i===70)q.vis(7,7)},expect:[false,true],after:70},
 {name:'dynamicHidesKeepLatePhase',d:()=>hz72,ages:()=>[7.45,7.65],act:(i,q)=>q.hide(true),expect:[false,false]},
];
for(const [version,s] of routes)for(const test of cases){
 const q=make(s)(72,72);q.frame();q.requestCut();if(test.input)q.input(true);
 let first=-1,transferFrames=0,total=0,beforeSwap=0,afterSwap=0,max=0,firstCopy=-1,trace=[],copyAfter12=0,maxAfter12=0,allocation=-1;
 for(let i=0;i<1300;i++){
  test.act?.(i,q);
  const [early,late]=test.ages?.(i)||[0,0];
  const v=q.frame(test.d(i),test.valid!==false,early,late);await Promise.resolve();
  const staged=v.order.filter(e=>e[0]==='stage').length;
  if(staged){assert.equal(staged,1);assert.equal(v.lastCopies,0,'no copy on allocation frame');allocation=i;}
  if(v.lastCopies){transferFrames++;firstCopy=firstCopy<0?i:firstCopy;assert.equal(v.order.filter(e=>e[0]==='copy').length,1,'at most one copyTextureToTexture call per frame');}
  total+=v.lastCopies;if(i<(test.after??0))beforeSwap+=v.lastCopies;else afterSwap+=v.lastCopies;max=Math.max(max,v.lastCopies);
  if(i>=14){copyAfter12+=v.lastCopies;maxAfter12=Math.max(maxAfter12,v.lastCopies);}
  if(v.active){if(first<0){first=i;assert.equal(afterSwap,256);assert.deepEqual(v.segPlane.slice(0,2),[0,test.expectedPlane||1]);}assert.equal(v.fieldMask,test.expectedPlane||1)}
  else assert.equal(v.fieldMask,0);
  assert.equal(v.planeMask,1);
  if(test.name==='longGap'&&i>=59&&i<67)assert.equal(v.lastCopies,0);
  for(const e of v.order)if(e[0]!=='copy')trace.push([i,...e]);
 }
 assert.equal(first>=0,test.expect[version==='released'?0:1],JSON.stringify({version,test:test.name,first,total,trace}));
 if(test.name==='jitterNeverStrict'&&version==='candidate'){assert.ok(trace.some(e=>e[1]==='feeding'));assert.equal(allocation,-1)}
 if(test.name==='jitterAfterStrictAllocation'&&version==='candidate'){assert.equal(allocation,11);assert.equal(maxAfter12,1)}
 if(test.name==='jitterLateCopy'||test.name==='laterInput')assert.equal(copyAfter12,0);
 if(test.name.endsWith('BeforeEarlyStage')&&test.name!=='programLostBeforeEarlyStage'&&version==='candidate')assert.ok(allocation>=58&&trace.filter(e=>e[1]==='request').length===2);

 if(test.after){assert.equal(beforeSwap,36);assert.equal(afterSwap,version==='released'?0:256);}
 results.push({version,case:test.name,first,total,transferFrames,max,allocation,firstCopy,trace});
}
console.log(JSON.stringify(results.map(({version,case:c,first,total,max})=>({version,c,first,total,max}))));
