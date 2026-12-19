import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
const [mode,site]=process.argv.slice(2);
assert(mode==='--check'||mode==='--emit'&&site&&process.env.PR_NUMBER==='60');
const hash=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const pin=(s,h)=>{assert.equal(hash(s),h);return s};
const read=(p,h)=>pin(readFileSync(p,'utf8'),h);
const replace=(s,a,b,n=1)=>{const parts=s.split(a);assert.equal(parts.length,n+1,'invalid anchor '+a.slice(0,70));return parts.join(b)};
const apply=(s,edits)=>edits.reduce((x,[y,z,n])=>replace(x,y,z,n),s);
const json=p=>JSON.parse(readFileSync(p,'utf8'));
const base='552769c5b1b768bd89711c550564112d5e933376';
function original(){
 if(mode==='--emit')return read(join(site,'vr-view-compare-1222.js'),base);
 const c=json('tools/pr60-canonical1218/spec.json'),hz=json('tools/pr60-hz1219/edits.json'),g=json('tools/pr60-grab1220/edits.json'),fr=json('tools/pr60-frame1221/edits.json'),n=json('tools/pr60-noise1222/edits.json');
 return pin([c.viewer,hz,g.hover,g.grab,fr,n.viewer.replacements].reduce(apply,read('docs/vr-view.js','d9ccdcc4acdb55633510315d66023df0306fdfd1')),base);
}
const edits=[
 [
  "uniform int boxEntry;\nvec2 hitContent(vec3 o,vec3 d){\n vec3 inv=1.0/d;vec3 a=(boxC-boxH-o)*inv;vec3 b=(boxC+boxH-o)*inv;\n vec3 lo=min(a,b);vec3 hi=max(a,b);\n",
  "uniform int boxEntry;\nuniform vec3 segBoxC, segBoxH;\nvec2 hitContent(vec3 o,vec3 d){\n bool segBox=boxEntry==0&&segBoxH.x>0.0;vec3 c=segBox?segBoxC:boxC,h=segBox?segBoxH:boxH;\n vec3 inv=1.0/d;vec3 a=(c-h-o)*inv;vec3 b=(c+h-o)*inv;\n vec3 lo=min(a,b);vec3 hi=max(a,b);\n"
 ],
 [
  " float t=max(bounds.x,0.0);float endT=bounds.y;float step=max(stepSize,1e-5);\n if(boxH.x>0.0){vec2 cb=hitContent(o,dir);if(cb.x>cb.y||cb.y<0.0)discard;endT=min(endT,cb.y);if(boxEntry==1)t=max(t,cb.x);}\n if(limOn==1){float dw=texelFetch(limTex,ivec2(gl_FragCoord.xy),0).r;if(dw<1.0){float vz=-projectionMatrix[3][2]/(dw*2.0-1.0+projectionMatrix[2][2]);float zd=dot(vec3(modelViewMatrix[0][2],modelViewMatrix[1][2],modelViewMatrix[2][2]),dir);if(abs(zd)>1e-8){float lt=(vz-(modelViewMatrix*vec4(o,1.0)).z)/zd;if(lt>=0.0)endT=min(endT,lt+2.0*step+depthBias(dir));}}} // the window depth of the parts -> view z -> this ray's t; the margin: the depth bias the hit's depth carries and two steps\n",
  " float t=max(bounds.x,0.0);float endT=bounds.y;float step=max(stepSize,1e-5);\n if(boxH.x>0.0||(boxEntry==0&&segBoxH.x>0.0)){vec2 cb=hitContent(o,dir);if(cb.x>cb.y||cb.y<0.0)discard;endT=min(endT,cb.y);if(boxEntry==1)t=max(t,cb.x);}\n if(limOn==1){float dw=texelFetch(limTex,ivec2(gl_FragCoord.xy),0).r;if(dw<1.0){float vz=-projectionMatrix[3][2]/(dw*2.0-1.0+projectionMatrix[2][2]);float zd=dot(vec3(modelViewMatrix[0][2],modelViewMatrix[1][2],modelViewMatrix[2][2]),dir);if(abs(zd)>1e-8){float lt=(vz-(modelViewMatrix*vec4(o,1.0)).z)/zd;if(lt>=0.0)endT=min(endT,lt+2.0*step+depthBias(dir));}}} // the window depth of the parts -> view z -> this ray's t; the margin: the depth bias the hit's depth carries and two steps\n"
 ],
 [
  "const PART_CUT_STAGES=['prep','calc','finish']; // n736: the stages of the cut-out board (PART_TEXT cutPrep / cutCalc / cutFinish)\nconst volumeUniforms=(vd,full,settings)=>({vol:{value:full.v},bricks:{value:full.b},halfExt:{value:new THREE.Vector3(...vd.halfExt)},boxC:{value:new THREE.Vector3()},boxH:{value:new THREE.Vector3()},boxEntry:{value:0},texDims:{value:new THREE.Vector3(...vd.dims)},brickDims:{value:new THREE.Vector3(...vd.brickDims)},\n stepSize:{value:vd.step},diag:{value:0},calib:{value:new THREE.Vector3(...vd.calibration)},segA:{value:[0,1,2,3].map(()=>new THREE.Vector4())},segC:{value:[0,1,2,3].map(()=>new THREE.Vector4())},ctShade:{value:1},ctShadeBright:{value:1.8},ctShadeContrast:{value:1.7},ctShadeRange:{value:[0,1,2,3].map(()=>new THREE.Vector2(0,1))},sliceSegOnly:{value:0},segM:{value:[0,1,2,3].map(()=>new THREE.Vector4(...materialVec('standard')))},\n",
  "const PART_CUT_STAGES=['prep','calc','finish']; // n736: the stages of the cut-out board (PART_TEXT cutPrep / cutCalc / cutFinish)\nconst volumeUniforms=(vd,full,settings)=>({vol:{value:full.v},bricks:{value:full.b},halfExt:{value:new THREE.Vector3(...vd.halfExt)},boxC:{value:new THREE.Vector3()},boxH:{value:new THREE.Vector3()},segBoxC:{value:new THREE.Vector3()},segBoxH:{value:new THREE.Vector3()},boxEntry:{value:0},texDims:{value:new THREE.Vector3(...vd.dims)},brickDims:{value:new THREE.Vector3(...vd.brickDims)},\n stepSize:{value:vd.step},diag:{value:0},calib:{value:new THREE.Vector3(...vd.calibration)},segA:{value:[0,1,2,3].map(()=>new THREE.Vector4())},segC:{value:[0,1,2,3].map(()=>new THREE.Vector4())},ctShade:{value:1},ctShadeBright:{value:1.8},ctShadeContrast:{value:1.7},ctShadeRange:{value:[0,1,2,3].map(()=>new THREE.Vector2(0,1))},sliceSegOnly:{value:0},segM:{value:[0,1,2,3].map(()=>new THREE.Vector4(...materialVec('standard')))},\n"
 ],
 [
  "  // data count even when the shader's are off (editDiag 2 with the classification: its bytes keep the mask) - maskAny, conservative\n  refreshContentBox=()=>{\n",
  "  // data count even when the shader's are off (editDiag 2 with the classification: its bytes keep the mask) - maskAny, conservative\n  const segBoxOut={c:[0,0,0],h:[0,0,0]};\n  const setSliceSegBox=(u,active,he,lo,hi)=>{\n   const b=active?boxFromRange(he,lo,hi,segBoxOut):null;\n   if(!b||b.full||b.empty){if(u.segBoxH.value.x)u.segBoxH.value.set(0,0,0);return}\n   u.segBoxC.value.set(b.c[0],b.c[1],b.c[2]);u.segBoxH.value.set(b.h[0],b.h[1],b.h[2]);\n  };\n  let cbSliceSegOnly=false;\n  refreshContentBox=()=>{\n"
 ],
 [
  "   }\n   if(!cbDirty)return;cbDirty=false;\n",
  "   }\n   const segOnly=!off&&cbSegOk&&cbSl&&u.sliceSegOnly.value>=0.5;\n   if(cbDirty||segOnly!==cbSliceSegOnly){setSliceSegBox(u,segOnly,vd.halfExt,cbSegLo,cbSegHi);cbSliceSegOnly=segOnly}\n   if(!cbDirty)return;cbDirty=false;\n"
 ],
 [
  "   }else{\n    const u=unifs;u.halfExt.value.set(...vd.halfExt);u.calib.value.set(...vd.calibration);u.boxC.value.set(0,0,0);u.boxH.value.set(0,0,0);u.useSkip.value=0;u.skipTex.value=skipDummy();u.distInCls.value=0;u.useDist.value=0;u.useCls.value=0;\n    u.clsTex.value=dummyEdit;u.cls4Tex.value=dummyEdit;u.editTex.value=dummyEdit;u.distTex.value=dummyEdit;u.regionTex.value=dummyEdit;u.childTex.value=dummyEdit;\n",
  "   }else{\n    const u=unifs;u.halfExt.value.set(...vd.halfExt);u.calib.value.set(...vd.calibration);u.boxC.value.set(0,0,0);u.boxH.value.set(0,0,0);u.segBoxH.value.set(0,0,0);cbSliceSegOnly=false;u.useSkip.value=0;u.skipTex.value=skipDummy();u.distInCls.value=0;u.useDist.value=0;u.useCls.value=0;\n    u.clsTex.value=dummyEdit;u.cls4Tex.value=dummyEdit;u.editTex.value=dummyEdit;u.distTex.value=dummyEdit;u.regionTex.value=dummyEdit;u.childTex.value=dummyEdit;\n"
 ],
 [
  "   const r=pt.cb.step({grid:pt.grid,halfExt:pt.halfExt,segA:u2.segA.value,editMaskOnly:u2.editMaskOnly.value,slices:u2.planeCount.value>0&&u2.sliceOpacity.value>0,air:+u2.sliceAir.value,off:(settings.boxDiag|0)===1});\n   if(r.changed){u2.boxC.value.set(r.c[0],r.c[1],r.c[2]);u2.boxH.value.set(r.h[0],r.h[1],r.h[2])}\n",
  "   const r=pt.cb.step({grid:pt.grid,halfExt:pt.halfExt,segA:u2.segA.value,editMaskOnly:u2.editMaskOnly.value,slices:u2.planeCount.value>0&&u2.sliceOpacity.value>0,air:+u2.sliceAir.value,off:(settings.boxDiag|0)===1});\n   const segOnly=(settings.boxDiag|0)!==1&&pt.cb.segOk&&pt.cb.sl&&u2.sliceSegOnly.value>=0.5;\n   if(r.changed||segOnly!==pt.cbSliceSegOnly){setSliceSegBox(u2,segOnly,pt.halfExt,pt.cb.segLo,pt.cb.segHi);pt.cbSliceSegOnly=segOnly}\n   if(r.changed){u2.boxC.value.set(r.c[0],r.c[1],r.c[2]);u2.boxH.value.set(r.h[0],r.h[1],r.h[2])}\n"
 ],
 [
  "   for(const k of ['vol','bricks','sliceVol','clsTex','cls4Tex','regionTex'])pt.u[k].value=dummyEdit; // the uniforms stop pointing at the textures first\n   pt.u.useSkip.value=0;pt.u.skipTex.value=skipDummy();pt.u.boxC.value.set(0,0,0);pt.u.boxH.value.set(0,0,0);pt.t.skip?.dispose();pt.t.skip=null; // the partner's creep-skip bits (a GPU texture) go with it\n   for(const m of Object.values(pt.vars))m.dispose();for(const m of Object.values(pt.rays))m.dispose();pt.comp.dispose();pt.lut.dispose();\n",
  "   for(const k of ['vol','bricks','sliceVol','clsTex','cls4Tex','regionTex'])pt.u[k].value=dummyEdit; // the uniforms stop pointing at the textures first\n   pt.u.useSkip.value=0;pt.u.skipTex.value=skipDummy();pt.u.boxC.value.set(0,0,0);pt.u.boxH.value.set(0,0,0);pt.u.segBoxH.value.set(0,0,0);pt.cbSliceSegOnly=false;pt.t.skip?.dispose();pt.t.skip=null; // the partner's creep-skip bits (a GPU texture) go with it\n   for(const m of Object.values(pt.vars))m.dispose();for(const m of Object.values(pt.rays))m.dispose();pt.comp.dispose();pt.lut.dispose();\n"
 ]
];
const viewer=pin(apply(original(),edits),'5e13c6704cad50d35572bdec85385f9118d23cd6');
execFileSync(process.execPath,['--input-type=module','--check'],{input:viewer});
if(mode==='--emit'){
 const nav=apply(read(join(site,'index.html'),'ead8b38773e931fa1253d9b7f7bf3b13fcb7998a'),[
  ['href="./1222.html"','href="./1223.html"'],['>ノイズ診断ログ版を開く</a>','>1223：断面の軽量化版を開く</a>']]);
 const html=apply(read(join(site,'1222.html'),'5b6345289a14efc5c557bc17d34830e430993add'),[
  ['compare-1222','compare-1223',3],['VRL 診断版','VRL 比較版'],['1222：ノイズ診断ログ版。','1223：断面の軽量化候補。'],['./1221.html','./1222.html'],['1221に戻る','1222に戻る']]);
 const app=replace(read(join(site,'app-compare-1222.js'),'16a463470c3c03417f3d089c8571af40af37e77a'),'./vr-view-compare-1222.js?v=compare-1222','./vr-view-compare-1223.js?v=compare-1223');
 execFileSync(process.execPath,['--input-type=module','--check'],{input:app});
 const out=[['1223.html',html],['app-compare-1223.js',app],['vr-view-compare-1223.js',viewer]];
 for(const [name,bytes] of out)writeFileSync(join(site,name),bytes,{flag:'wx'});
 writeFileSync(join(site,'index.html'),nav);
 console.log(JSON.stringify(Object.fromEntries([...out,['index.html',nav]].map(([p,b])=>[p,hash(b)]))));
}
