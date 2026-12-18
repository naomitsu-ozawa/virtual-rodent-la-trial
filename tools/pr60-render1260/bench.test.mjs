import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const s=readFileSync(process.argv[2]||new URL('./viewer.mjs',import.meta.url),'utf8');
const body=s.slice(s.indexOf(' let dedicatedBench=null;'),s.indexOf(' const startBench=()=>{'));
assert.ok(body.length>2000);
const app=new vm.Script(`
 let time=0,frameNo=0,lastBench=null,phaseOpen=true;
 const performance={now:()=>time};
 const ja=true,zoomEpoch=1;const settings={data:0,vres:1,quality:2,sliceOpacity:.6,foveation:3};
 const vrWindow={c:42,w:1700},menu={refresh(){}},ui={};const section={on:true};
 const u=Object.fromEntries(Object.entries({ctShade:1,ctShadeBright:1,ctShadeContrast:1,capOn:1,texDims:{x:512,y:512,z:512},stepSize:.003,segA:[{w:1},{w:1},{w:0},{w:0}],segPlane:[1,2,0,0]}).map(([k,value])=>[k,{value}]));
 const gpuSegmentOrder=()=>["bone","soft",null,null],childList=[],hideBitsC=[];
 const material={uniforms:u},planes=[{target:{kind:'preset',key:'bone'},obj:{visible:true}},{target:{kind:'preset',key:'soft'},obj:{visible:true}}];
 const part=Object.create(null),parts=[],pair=null,grabbing=new Set(),controllers=[],segCut={requestedMask:3};
 const rs={eff:.9,per:.6},benchReceipt=()=>({build:'test'}),benchTitle=x=>x;
 const planePart=pl=>pl.part,planeOwnerPair=pl=>!!pl.own;
 const flashMsg=()=>{};const localStorage={setItem(){}};const console={log(){}};
 ${body}
 ({startDedicatedBench,stopDedicatedBench,settings,u,planes,segCut,grabbing,rs,get:()=>lastBench,
   frame(end,submitted=true,low=false,query=true){time=end;frameNo++;
    sampleDedicatedBench(time,time,time-5,72,submitted,low,false);
    if(query){if(low) dedicatedBenchGpu('vol',3,frameNo,true);dedicatedBenchGpu('main',4,frameNo,low);}
   }})
`);
const boot=()=>app.runInNewContext();
const run=(a,fn=()=>{})=>{assert.equal(a.startDedicatedBench(),true);for(let i=1;i<=560;i++){fn(i,a);a.frame(i*15)};return a.get().dedicated};
let n=0;
{
 const r=run(boot(),(i,a)=>{if(i===250)a.grabbing.add(1)});
 assert.equal(r.valid,true);assert.equal(r.steady.p95,15);assert.equal(r.moving.cpuP95,5);assert.equal(r.gpuP95,4);assert.equal(r.config.grid,'512×512×512');n++;
}
{
 const a=boot();a.startDedicatedBench();for(let i=1;i<537;i++)a.frame(i*15,i!==20);
 const r=a.get().dedicated;assert.equal(r.valid,false);assert.equal(r.lost,1);assert.equal(r.steady,null);n++;
}
{
 const r=run(boot(),(i,a)=>{if(i===50)a.u.segPlane.value[1]=16});
 assert.equal(r.valid,false);assert.ok(r.lost>0);n++;
}
{
 const r=run(boot(),(i,a)=>{if(i===100)a.u.stepSize.value=.006});
 assert.equal(r.valid,false);assert.ok(r.changed>0);n++;
}
{
 const a=boot();a.startDedicatedBench();for(let i=1;i<537;i++)a.frame(i*15,true,true);
 const r=a.get().dedicated;assert.equal(r.valid,true);assert.equal(r.gpuP95,7);n++;
}
{
 const a=boot();a.startDedicatedBench();for(let i=1;i<537;i++)a.frame(i*15,true,false,false);
 const r=a.get().dedicated;assert.equal(r.valid,true);assert.equal(r.gpuP95,null);n++;
}
{
 const r=run(boot(),(i,a)=>{if(i===50)a.settings.quality=3});
 assert.equal(r.valid,false);n++;
}
console.log('dedicated benchmark:',n,'gated observation scenarios passed');
