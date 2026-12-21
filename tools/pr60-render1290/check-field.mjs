import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
const site=process.argv[2];assert(site);
const read=(f)=>readFileSync(join(site,f),'utf8');
const cache=new Map();
function embed(name){
 if(cache.has(name))return cache.get(name);
 const code=read(name).replace(/(\bfrom\s+['"])\.\/([\w.-]+\.js)(?:\?[^'"]*)?(['"])/g,(_,a,dep,z)=>a+embed(dep)+z);
 const url='data:text/javascript;base64,'+Buffer.from(code).toString('base64');cache.set(name,url);return url;
}
const files=['distance-field','vr-segcut-field','vr-combo-rebuild'];
const base=await Promise.all(files.map(n=>import(embed(n+'-compare-1281.js'))));
const next=await Promise.all(files.map(n=>import(embed(n+'-compare-1290.js'))));
const V=read('vr-view-compare-1290.js'),B=read('vr-view-compare-1289.js');
assert.equal(V.replace(/(vr-(?:segcut-field|combo-rebuild)-compare-)1290\.js\?v=compare-1290/g,(_,p)=>p+'1281.js?v=compare-1281'),B,'viewer must differ only in its two imports');
for (const name of ['vr-combo-rebuild','vr-segcut-field'])assert(V.includes("from './"+name+"-compare-1290.js?v=compare-1290'"),name+' is not live');
for(const n of files.slice(1))assert(read(n+'-compare-1290.js').includes("from './distance-field-compare-1290.js?v=compare-1290'"));
assert(read('vr-combo-rebuild-compare-1290.js').includes("from './vr-segcut-field-compare-1290.js?v=compare-1290'"));
let seed=1290;const rn=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
let count=0,workerCount=0;
const eq=(a,b)=>assert.equal(Buffer.compare(Buffer.from(a),Buffer.from(b)),0);
function run(soft,kids,dim){
 const n=soft.length,col=Array.from({length:3},()=>Uint8Array.from({length:n},()=>rn()>>>24));
 const ref=base[1].segCutFieldBytes,alt=next[1].segCutFieldBytes;
 const a={},b={};
 for(let mask=0;mask<8;mask++){
  const cs=col.filter((_,i)=>mask&(1<<i));eq(ref(soft,kids,cs,dim,a),alt(soft,kids,cs,dim,b));count++;
 }
 if(kids&&16*Math.ceil(dim[0]/32)<=dim[0]){
  const p=next[1].packedCutFieldBytes(soft,kids,dim);assert(p);eq(p,ref(soft,kids,[],dim));
 }
}
for(const w of [1,15,16,17,31,32,33,63,64,65,96,129,256,513])for(const h of [1,3,11])for(const d of [1,4])for(const density of [0,1,80,255,256]){
 const n=w*h*d,S=new Uint8Array(n),K=new Uint8Array(n);for(let i=0;i<n;i++){S[i]=rn()>>>24;K[i]=(rn()>>>24)<density?(rn()>>>24||1):0}
 if(density===256)S.fill((w&1)?255:0);
 run(S,K,[w,h,d]);
}
const small=[37,7,4],n=small.reduce((a,b)=>a*b,1);
const soft=Uint8Array.from({length:n},()=>rn()>>>24),kids=Uint8Array.from({length:n},()=>rn()>>>24);
run(soft,null,small);
const cn=4,dist=Uint8Array.from({length:n*cn},()=>rn()>>>24);
for(const resident of [false,true])for(const withKids of [false,true]){
 let refs=null;
 for(const mods of [base,next]){
  const replies=[],self={postMessage(m){replies.push(m)}};
  runInNewContext(mods[2].comboWorkerSource(),{self,Uint8Array,Uint16Array,Int32Array,Float64Array,Uint32Array,Date,performance});
  const post=async data=>{await self.onmessage({data})}; const input=17;
  await post({t:'init',bytes:dist.length,C:cn});await post({t:'slab',buf:dist.slice().buffer,at:0});
  await post({t:'scinit',input,n,dims:small});
  if(withKids) for(const [name,v] of [['soft',soft],['kids',kids]]) await post({t:'scslab',input,name,buf:v.slice().buffer,at:0});
  if(!resident)for(let c=0;c<cn;c++)await post({t:'scslab',input,name:'d'+c,at:0,buf:Uint8Array.from({length:n},(_,i)=>dist[cn*i+c]).buffer});
  let id=0;const out=[];
  for(const chans of [[1],[2,3],[0,1,3],[0],[1]]){
   await post({t:'scbuild',input,id:++id,resident,kids:withKids,chans});
   const m=replies.pop();assert.equal(m.t,'scfield');assert.equal(m.input,input);assert.equal(m.id,id);out.push(new Uint8Array(m.buf));workerCount++;
  }
  await post({t:'scbuild',input:input+1,id:620,chans:[1],kids:withKids,resident});assert.equal(replies.pop().t,'scerror');
  if(refs)refs.forEach((r,i)=>eq(r,out[i]));else refs=out;
 }
}
console.log('1290 exact field: '+count+' scalar/packed byte comparisons, '+workerCount+' serialized-worker replies; source identity and stale replies checked.');

