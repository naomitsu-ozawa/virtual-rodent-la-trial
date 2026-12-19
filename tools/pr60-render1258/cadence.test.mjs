import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const [oldPath,newPath]=process.argv.slice(2);
assert.ok(oldPath&&newPath,'usage: node cadence.test.mjs <1257 viewer> <1258 viewer>');
const old=readFileSync(oldPath,'utf8'), next=readFileSync(newPath,'utf8');
function pick(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i,a);return s.slice(i,j)}
const makeCadence=new Function(pick(next,'function createSectionCadence()','function sectionDirectTarget')+';return createSectionCadence')();
const oldTracking=pick(old,'  {const fr=vrSaveGate.frame,nf=performance.now()','  frameGaps.tick(');
const oldGate=pick(old,'  const segCutRetryIdle=','  const tickSegCutUpload=');
const makeOld=new Function('requested',
'let now=1000;const performance={now:()=>now},targetRate=()=>requested,vrSaveGate={frame:{live:false,fast:0,slow:0,last:0,n:0,target:0}};'+
'const sectionAlive=()=>true,frameFault="",session={visibilityState:"visible"},uploadQueue={},ui={},hist={},bench={},anBench={},selfCheck={},shotRequested=false,cellInputBusy=()=>false,pending=[],maxPendingTimers=13,gl={isContextLost:()=>false};'+
oldGate+';return {advance(dt){now+=dt;'+oldTracking+';return segCutRetryIdle({});}}');
function runPair(deltas,requested=72){
 const o=makeOld(requested),n=makeCadence();let now=1000;
 return deltas.map(dt=>{now+=dt;n.observe(now,true);return [o.advance(dt),n.allow(now)]});
}
const stable=Array(95).fill(1000/36);
const suspended=runPair([...stable,750,...Array(8).fill(1000/36)]);
assert.deepEqual(suspended[stable.length-1],[true,true]);
assert.deepEqual(suspended[stable.length],[true,false], '1257 falsely opens immediately after gap');
assert.ok(suspended.slice(stable.length+1,-1).every(x=>!x[1]),'no candidate transfer before eight fresh intervals');
assert.equal(suspended.at(-1)[1],true);
const alternating=runPair(Array.from({length:240},(_,i)=>i%2?50:14));
const oldFalseOpens=alternating.filter(x=>x[0]).length;
assert.ok(oldFalseOpens>80,'actual 1257 averages allow alternating 14/50ms');
assert.ok(alternating.every(x=>x[1]===false),'candidate blocks all alternating cycles');
for(const [requested,delivered] of [[72,72],[72,36],[72,24],[120,40]]) {
 const dt=1000/delivered,a=runPair(Array(16).fill(dt),requested);
 assert.ok(a.slice(0,8).every(x=>!x[1]),'not before eight measured deltas');
 assert.ok(a.slice(8).every(x=>x[1]),'must not starve steady lower cadence');
}
assert.ok(runPair(Array(32).fill(1000/22)).every(x=>!x[1]));
const benign=runPair(Array.from({length:40},(_,i)=>i%2?29:26));assert.ok(benign.slice(8).every(x=>x[1]));
const jitter=runPair(Array.from({length:40},(_,i)=>i%2?30:20));assert.ok(jitter.every(x=>!x[1]),'wide jitter rejected even if no delta exceeds 42ms');
const c=makeCadence();let now=0;
c.observe(now,true); for(let i=0;i<8;i++){now+=14;c.observe(now,true)}
assert.equal(c.allow(now),true);assert.equal(c.allow(now+7.5),true);assert.equal(c.allow(now+7.8),false);assert.equal(c.allow(now-0.1),false);
c.observe(now+=14,false);assert.equal(c.allow(now),false,'no pose or hidden');
c.observe(now+=14,true);for(let i=0;i<7;i++){now+=14;c.observe(now,true);assert.equal(c.allow(now),false)}
c.observe(now+=14,true);assert.equal(c.allow(now),true);
c.observe(now+=60,true);assert.equal(c.allow(now),false,'gap below 500 but above bound');
console.log(JSON.stringify({longGap1257Permitted:suspended[stable.length][0],longGap1258Permitted:suspended[stable.length][1],alternate1257Permitted:oldFalseOpens,alternate1258Permitted:0,fullAndStableLower:[72,36,24,40],recoverAfterNewSamples:8,stalled22Blocked:true,hiddenReset:true,validAgeChecked:true}));

