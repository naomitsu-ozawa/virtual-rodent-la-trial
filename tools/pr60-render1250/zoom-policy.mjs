import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const s=readFileSync(process.argv[2]||0,'utf8');
const range=(from,to)=>{const i=s.indexOf(from),j=s.indexOf(to,i+from.length);assert(i>=0&&j>i);return s.slice(i,j)};
const policy=range(' const NORMAL_ZOOM_M=', ' let zoomEpoch=');
const bounds=range(' const zoomBound=', ' const zoomExtended=');
const label=range(' const zoomCapLabel=', ' const zoomClamp=');
const {normalZoomM,zoomBound,zoomCapLabel}=new Function(`const NORM_LONG=3.3;\n${policy}\n${bounds}\n${label}\nreturn {normalZoomM,zoomBound,zoomCapLabel};`)();
const mm=512*.118;
assert.equal(mm,60.416);
const approx=(a,b)=>assert(Math.abs(a-b)<1e-10,`${a} != ${b}`);
approx(normalZoomM(mm),.181);
assert(normalZoomM(mm)<=mm*3/1000);
assert.equal(zoomCapLabel(normalZoomM(mm)),'18.1 cm');
for(const n of [1,40,125,180,181,NaN,Infinity,-7,0,undefined])approx(normalZoomM(n),.181);
for(const mm of [182,200,299,300,301,570])approx(normalZoomM(mm),Math.min(.3,mm/1000));
for(const mm of [60.416,245,460])approx(zoomBound(true,mm,null),.30);
for(const [main,otherM,ratio] of [[60.416,60.416,.9],[60.416,245,1.4],[245,60.416,1.4],[80,400,3],[400,80,.3]]){
 const other={longMm:otherM,longUnits:ratio*3.3};
 approx(zoomBound(false,main,other),Math.min(normalZoomM(main),normalZoomM(otherM)/ratio));
 approx(zoomBound(true,main,other),Math.min(.30,.30/ratio));
}
assert(!policy.includes('__vrlOpenSample'));
const consent=range(' const acceptZoomOverride=', ' // Only a draw of this board');
assert(!/holder\.|\.scale\./.test(consent),'consent must not resize the model');
console.log('PASS 18.1 cm shared cap; real-size floor; 30 cm safety cap; pair bounds; no auto-size on consent');
