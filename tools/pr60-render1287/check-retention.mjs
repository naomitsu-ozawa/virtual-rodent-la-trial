import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
const source=readFileSync(join(process.argv[2],'vr-view-compare-1287.js'),'utf8');
const tick=source.slice(source.indexOf('  segCutTick=()=>{'),source.indexOf('\n  // the coarse step of a switch:'));
assert(tick.includes('presentedCuts.get(planes[i])'));
const make=Function(`
 const fields=[];const presentedCuts=new Map();let presentedSource=null;
 const scS={ready:null,gen:0,tex:null,want:'',pendingField:null,texSource:null,texOthers:0,lastMs:-1,upRetryUsed:0,upRetryAt:0,upRetryKey:'',upFailKey:'',skip:null};
 const segCut={};const settings={data:1,diag:0};let warm=true,farOk=false,nextFailed=false;
 const PLANE_PARK_W=1024;
 const wrap=(value)=>({value});const dummyEdit={dummy:true};const skipDummy=()=>dummyEdit;
 const names=['A','B','C','D'];let planes=[];const verts=Array.from({length:10},()=>({x:0,y:0,z:-1,w:.3,set(x,y,z,w){Object.assign(this,{x,y,z,w})}}));
 const u={segA:wrap(names.map(()=>({w:1}))),planeCount:wrap(0),planeCut:wrap(0),cutPlanes:wrap(verts),segPlane:wrap(new Array(10).fill(0)),segCutMask:wrap(0),segKidsAll:wrap(0),segCutKids:wrap(0),segCutField:wrap(dummyEdit),segCutSkip:wrap(0),segCutSkipTex:wrap(dummyEdit),capOn:wrap(1),distInCls:wrap(1),useDist:wrap(1),useCls:wrap(1)};
 const material={uniforms:u},dims=[1,1,1], comboT={dims,rb:{}};
 const childList=[{key:'kidA',segMask:1},{key:'kidB',segMask:2}];
 let P={cls:{chan:[0,1,2,3],data:[0],C:1},dist:{},child:{rg:[]}};
 const end=()=>{
  const g=scS.gen;
  Object.assign(scS,{ready:null,mgr:null,src:null,tex:null,want:'',pendingField:null,texSource:null,texOthers:0,texKey:'',upTex:null,upKey:'',upSource:null,lastMs:-1,upRetryUsed:0,upRetryAt:0,upRetryKey:'',upFailKey:'',skip:null,gen:g});
  u.segCutField.value=dummyEdit;
 };
 const scUni=()=>{},segCutDropUnused=()=>{},gpuSegmentOrder=()=>names,variantKey=()=>warm?'combined':'combined4';
 const fullReady=false,diagAn={},ui={},showAll=()=>u.segA.value.reduce((mask,v,i)=>mask|(v.w>0?1<<i:0),0);
 const ja=false,scSelect=()=>warm?{limit:0,exact:false}:null,shownMask=showAll,segAvail=()=>true,segmentState={},segMode={},setKey='C';
 const segCutFarOnly=(kids,other)=>{if(!farOk||kids||other)return false;end();scS.tex={constant:255};scS.texKey=scS.want='constant255';return true;};
 const segCutDispose=end,getRb=()=>({segCutPort:()=>({})}),cellAnswer=()=>{},cellSource=()=>undefined;
 const createSegCutField=({slot})=>({state:nextFailed?'error':'working',tick:()=>undefined,fed:0,request(mask){fields.push([slot,mask]);}});
 const segCutRetryIdle=()=>false,segCutFeedIdle=()=>false,tickSegCutUpload=()=>{},stageSegCutUpload=()=>{},partLogEv=()=>{};
 let segCutTick=()=>{};
 ${tick}
 return {
  set(values,visibility=15){planes=values;u.planeCount.value=values.length;u.planeCut.value=(1<<values.length)-1;u.segA.value.forEach((e,i)=>{e.w=(visibility>>i)&1});},
  run(){u.planeCut.value=(1<<planes.length)-1;verts.forEach((v,i)=>v.set(0,0,-1,.3+i*.01));segCutTick();const n=planes.length;
   return {active:segCut.active,requests:segCut.requestedMask,sp:u.segPlane.value.slice(0,n),field:u.segCutMask.value,tex:u.segCutField.value,clip:u.planeCut.value,parked:verts.slice(0,n).map(v=>v.w===PLANE_PARK_W),status:segCut.status,childAll:u.segKidsAll.value};},
  ready(mask=15){const key=scS.want;Object.assign(scS,{tex:{key},texKey:key,texSource:scS.src,texOthers:mask});},invalidate(mask=0){scS.texOthers=mask;scS.texKey='superseded';},
  switchData(){P={cls:{chan:[0,1,2,3],data:[0],C:1},dist:{},child:{rg:[]}};},childRebuild(){P.child={rg:[]};},warm(v){warm=v;},noKids(){P.child=null},far(v){farOk=v},fail(v){nextFailed=v}
 };
`);
let assertions=0;
function eq(a,b){assert.deepEqual(a,b);assertions++}
const pl=(key,kind='preset')=>({target:Object.freeze({kind,key})});
for(let n=1;n<=4;n++){
 const h=make();const a=['A','B','C','D'].slice(0,n).map(k=>pl(k));h.set(a);
 let r=h.run();eq([r.active,r.field,r.parked],[false,0,a.map(()=>true)]);
 h.ready();r=h.run();eq([r.active,r.field,r.sp],[true,1,a.map((_,i)=>1+i)]);
 if(n===1)continue;
 h.set(a.slice(1));
 for(let j=0;j<3;j++){
  r=h.run();eq([r.active,r.field,r.sp,r.parked],[true,0,a.slice(1).map((_,i)=>2+i),a.slice(1).map(()=>false)]);
  eq(r.tex,{dummy:true});eq(r.clip,0);
 }
 h.ready();r=h.run();eq([r.active,r.field,r.sp],[true,2,a.slice(1).map((_,i)=>2+i)]);
}
{
 const h=make(),a=pl('A'),b=pl('B'),k=pl('kidB','child'),c=pl('C'),o={target:null};
 h.set([a,b,k,o]);h.run();h.ready();eq(h.run().sp,[1,2,18,0]);
 a.target=Object.freeze({kind:'preset',key:'D'});
 h.set([a,b,k,o]);let r=h.run();eq([r.sp,r.parked,r.clip,r.field,r.childAll],[[0,2,18,0],[true,false,false,false],8,0,2]);
 h.set([a,b,k,o,c]);r=h.run();eq([r.sp,r.parked,r.clip],[[0,2,18,0,0],[true,false,false,false,true],8]);
 h.childRebuild();r=h.run();eq([r.sp,r.field,r.tex],[[0,2,18,0,0],0,{dummy:true}]);
 h.ready();r=h.run();eq([r.sp,r.field],[[4,2,18,0,3],8]);
 h.set([a,b,k,o,c],13);h.invalidate(15);r=h.run();eq([r.active,r.field],[true,8]);
 h.warm(false);r=h.run();eq([r.active,r.parked],[false,[true,true,true,false,true]]);h.warm(true);
 h.switchData();r=h.run();eq([r.active,r.parked,r.field],[false,[true,true,true,false,true],0]);
 h.set([]);h.run();h.set([b]);r=h.run();eq([r.active,r.parked],[false,[true]]);
}
{
 const h=make(),a=pl('A'),b=pl('B');h.set([a,b]);h.run();h.ready(15);h.run();
 h.fail(true);h.set([b]);const r=h.run();eq([r.status.includes('failed to build the field'),r.sp,r.field],[true,[2],0]);
}
{
 const h=make(),a=pl('A');h.noKids();h.far(true);h.set([a],1);const r=h.run();eq([r.active,r.field,r.tex],[true,1,{constant:255}]);
}
console.log('PASS: '+assertions+' dedicated cut host lifecycle assertions');
