import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const old=read(process.argv[2]+'/vr-view-compare-1270.js','utf8');
const candidate=read(process.argv[2]+'/vr-view-compare-1271.js','utf8');
function load(s,raw,available=true) {
 const start=s.indexOf('function loadSettings()');
 const next=s.indexOf('\n',start);
 const norm=s.includes('const savedBodyGrid')?s.split('\n').find(x=>x.startsWith('const savedBodyGrid')):'';
 return Function('localStorage',`const DEFAULT_WHEEL=[];const DEFAULTS={data:1,wheel:[]};const SETTINGS_KEY='now',OLD_KEYS=[];const normalizeWheelItems=x=>x,migrateStartValues=()=>false,migrateWheelSectionFlip=()=>({wheel:[],wheelMig:0,changed:false});${norm}\n${s.slice(start,next)}\nconst loaded=loadSettings();return {data:loaded.data,actual:(!${available}||(loaded.data|0)===1)?256:512};`)({getItem:()=>raw});
}
for(const value of [null,false,'',[],{},'junk',0.2,8,-1,true,'1',1,0,'0',undefined]) {
 const raw=JSON.stringify({data:value});
 const actual=load(candidate,raw);
 assert.equal(actual.actual,value===0||value==='0'?512:256);
 assert.equal(load(candidate,raw,false).actual,256);
 console.log(JSON.stringify({saved:value??null,before:load(old,raw).actual,after:actual.actual}));
}
assert.equal(load(candidate,'bad-json').actual,256);
