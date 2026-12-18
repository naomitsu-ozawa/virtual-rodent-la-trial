import assert from 'node:assert/strict';
const limit=Math.fround(1e30),lo=-limit,hi=limit;
const values=[-Infinity,lo,Math.fround(-100),-0,0,Math.fround(2**-149),Math.fround(.99999994),1,Math.fround(1.00000012),100,hi,Infinity,NaN];
let trueByEndpoints=0,oldScans=0,newScans=0,n=0;
function ordinaryRender(ts,values,mask){
 let l=hi,h=lo;
 for(let i=0;i<values.length;i++)if((mask>>i)&1){
  const x=values[i];if(x>lo&&x<hi){l=Math.min(l,x);h=Math.max(h,x)}
 }
 if(ts>lo&&ts<hi){
  if(ts===l||ts===h){trueByEndpoints++;return true}
  if(!(ts>l&&ts<h))return false;
 }
 newScans++;return values.some((x,i)=>((mask>>i)&1)&&x===ts);
}
for(let i=0;i<values.length**4;i++){
 const ds=Array.from({length:4},(_q,k)=>values[Math.floor(i/values.length**k)%values.length]);
 for(let mask=0;mask<16;mask++)for(const ts of values){
  const old=ds.some((x,i)=>((mask>>i)&1)&&x===ts);oldScans++;
  assert.equal(ordinaryRender(ts,ds,mask),old);n++;
 }
}
console.log(JSON.stringify({n,oldScans,newScans,trueByEndpoints,includesSignedZeroNaNInfAndAdjacentFloat:true}));
