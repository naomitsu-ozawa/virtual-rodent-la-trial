import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const s=readFileSync(process.argv[2]||new URL('./followup-metrics.mjs',import.meta.url),'utf8');
const body=s.slice(s.indexOf(' let dedicatedBench=null;'),s.indexOf(' const startBench=()=>{'));
assert.ok(body.length>3000);
const app=new vm.Script(`
 let time=0,frameNo=0,lastBench=null;
 const performance={now:()=>time};
 const ja=true,zoomEpoch=1,P={key:'test-grid'};const settings={data:0,vres:1,quality:2,sliceOpacity:.6,foveation:3};
 const vrWindow={c:42,w:1700},menu={refresh(){}},ui={};const pairLoading=false,loadInfo=null,shotRequested=false;const section={on:true};
 const effKids=new Float32Array(3072);
 const u=Object.fromEntries(Object.entries({ctShade:1,ctShadeBright:1,ctShadeContrast:1,capOn:1,texDims:{x:512,y:512,z:512},stepSize:.003,
 segA:[{w:1},{w:1},{w:0},{w:0}],segC:[{w:0},{w:0},{w:0},{w:0}],segPlane:[1,2,0,0],sliceTint:.7,sliceOpacity:.6,sliceSegOnly:0,sliceAir:-500,childLut:{image:{data:effKids}}}).map(([k,value])=>[k,{value}]));
 const material={uniforms:u},planes=[{target:{kind:'preset',key:'bone'},obj:{visible:true},cut:true},{target:{kind:'preset',key:'soft'},obj:{visible:true},cut:true}];
 const parts=[],pair=null,grabbing=new Set(),controllers=[],segCut={requestedMask:3};
 const gpuSegmentOrder=()=>['bone','soft','',''],childList=[{key:'leaf',segMask:2}],segMode={};
 const rs={eff:.9,per:.6},benchReceipt=()=>({build:'test'}),benchTitle=x=>x;
 const planePart=pl=>pl.part,planeOwnerPair=pl=>!!pl.own;
 const flashMsg=()=>{};const localStorage={setItem(){}};const console={log(){}};
 ${body}
 ({startDedicatedBench,stopDedicatedBench,settings,u,planes,segCut,grabbing,rs,effKids,get:()=>lastBench,bench:()=>dedicatedBench,benchmarkProofMask,
   frame(end,submitted=true,low=false,query=true){time=end;frameNo++;
    sampleDedicatedBench(time,time,time-5,72,submitted,low,false,null);
    if(query){if(low) dedicatedBenchGpu('vol',3,frameNo,true);dedicatedBenchGpu('main',4,frameNo,low);}
   }})
`);
const boot=()=>app.runInNewContext();
const run=(a,fn=()=>{},options={})=>{assert.equal(a.startDedicatedBench(),true);
 for(let i=1;i<=570;i++){fn(i,a);a.frame(i*15,options.submitted?.(i)??true,!!options.low,options.query?.(i)??true)}
 return a.get().dedicated;
};
let n=0;
{
 const a=boot(),r=run(a,(i,q)=>{if(i===270)q.grabbing.add(1)});
 assert.equal(r.timingValid,true);assert.equal(r.steady.p95,15);assert.equal(r.moving.cpuP95,5);assert.equal(r.gpuP95,4);
 assert.equal(r.config.grid,'512×512×512');assert.equal(r.targets[1].key,'soft');assert.equal(r.comparisonEligible,false);n++;
}
{
 const r=run(boot(),()=>{},{submitted:i=>i!==80});assert.equal(r.timingValid,false);assert.equal(r.lost,1);assert.equal(r.steady,null);n++;
}
{
 const r=run(boot(),(i,a)=>{if(i===200)a.u.segPlane.value[1]=16});
 assert.equal(r.timingValid,false);assert.ok(r.lost>0);n++;
}
for(const [key,value] of [['stepSize',.006],['sliceTint',.3],['sliceSegOnly',1],['sliceAir',-300]]){
 const r=run(boot(),(i,a)=>{if(i===50)a.u[key].value=value});
 assert.equal(r.timingValid,false);assert.ok(r.changed>0);n++;
}
{
 const r=run(boot(),(i,a)=>{if(i===50)a.u.segC.value[1].w=1});
 assert.equal(r.timingValid,false);assert.ok(r.changed>0);n++;
}
{
 const r=run(boot(),()=>{},{low:true});assert.equal(r.timingValid,true);assert.equal(r.gpuValid,true);assert.equal(r.gpuP95,7);n++;
}
for(const query of [()=>false,i=>i%4===0]){
 const r=run(boot(),()=>{},{query});assert.equal(r.timingValid,true);assert.equal(r.gpuValid,false);assert.equal(r.gpuP95,null);n++;
}
{
 const a=boot();a.startDedicatedBench();a.frame(15);a.frame(510);a.frame(7510);a.frame(9000);
 const r=a.get().dedicated;assert.equal(r.timingValid,false);assert.equal(r.steady,null);n++;
}
{
 const a=boot();
 a.planes[1].target={kind:'child',key:'leaf'};a.u.segPlane.value[1]=17;
 const r=run(a,(i,q)=>{if(i===50)q.effKids[1031]=2});
 assert.equal(r.timingValid,false);assert.ok(r.lost>0);n++;
}
{
 const a=boot();assert.equal(a.benchmarkProofMask(Uint8Array.from([3,0,0,255,0,1,0,255,128,0,0,32])),259);n++;
}
console.log('dedicated benchmark:',n,'gated observation scenarios passed');
