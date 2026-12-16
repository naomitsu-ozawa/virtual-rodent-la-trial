import { readFileSync } from 'node:fs';
import { it } from 'vitest';
import assert from 'node:assert/strict';
import * as THREE from '../../docs/vendor/three@0.186.0/build/three.module.js';

const read = url => readFileSync(new URL(url, import.meta.url), 'utf8');
const module = read('../../docs/vr-view.js');
const renderer = read('../../docs/vendor/three@0.186.0/build/three.module.js');
const names = ['handle', 'lab', 'glass', 'glow'];
const bounds = (s, from, to) => {
  const i=s.indexOf(from), j=s.indexOf(to,i);
  assert(i>=0 && j>i);
  return s.slice(i,j);
};
const fakeDocument = {createElement: () => ({getContext: () => ({})})};
const makePlaneCode = bounds(module, ' const square=(h)=>', ' const disposePlane=');
const setTargetCode = bounds(module, ' const setPlaneTarget=(pl,target)=>', ' // number + corner of every handle');
const construct = Function('THREE','document','ARROW_LEN','TARGET_TAG_W','TARGET_TAG_H','drawTargetTag',
  makePlaneCode+setTargetCode+'\nreturn {makePlane,setPlaneTarget};');
const {makePlane, setPlaneTarget}=construct(THREE,fakeDocument,.085,.13,.13*96/512,()=>{});
const renderObject = Function('_nodesHandler','_this','DoubleSide','BackSide','FrontSide',
  bounds(renderer,'function renderObject( object, scene, camera, geometry, material, group ) {','function getProgram( material, scene, object ) {')+'\nreturn renderObject;');
const materialOf = (p, name) => (name === 'lab' ? p.tg.lab : p[name]).material;
const meshOf = (p, name) => name === 'lab' ? p.tg.lab : p[name];

function signedArea(g, i){
  const p=g.getAttribute('position'), k=g.index;
  const [a,b,c]=[k.getX(i),k.getX(i+1),k.getX(i+2)];
  assert.equal(p.getZ(a),0);assert.equal(p.getZ(b),0);assert.equal(p.getZ(c),0);
  return ((p.getX(b)-p.getX(a))*(p.getY(c)-p.getY(a))-(p.getY(b)-p.getY(a))*(p.getX(c)-p.getX(a)))/2;
}

function projectPasses(plane, name, camera, single, out, sideLog){
  const mesh=meshOf(plane,name), m=mesh.material;
  m.forceSinglePass=single;
  let total=0;
  const version=m.version;
  const mock={renderBufferDirect(cam, ignored, g, material, object) {
    assert(cam===camera&&g===mesh.geometry&&object===mesh&&m===material);
    total++;
    const pos=g.getAttribute('position'), index=g.index;
    const v=(n)=>new THREE.Vector3().fromBufferAttribute(pos,index.getX(n)).applyMatrix4(mesh.matrixWorld).project(camera);
    const flip=mesh.matrixWorld.determinantAffine()<0;
    for(let i=0;i<index.count;i+=3){
      const [a,b,c]=[v(i),v(i+1),v(i+2)];
      const area=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
      assert(Math.abs(area)>1e-8,'only finite, actual non-degenerate projected samples in this proof');
      const front=(area>0)!==flip;
      sideLog.add(front);
      if(material.side===THREE.DoubleSide || material.side===(front?THREE.FrontSide:THREE.BackSide)){
        out.push({name,tri:i/3, p:[a,b,c], color:[material.color.r,material.color.g,material.color.b], alpha:material.opacity, map:!!material.map, depthTest:material.depthTest});
      }
    }
  }};
  const render=renderObject(null,mock,THREE.DoubleSide,THREE.BackSide,THREE.FrontSide);
  render(mesh,new THREE.Scene(),camera,mesh.geometry,m,null);
  assert.equal(m.side,THREE.DoubleSide);
  assert.equal(m.version-version,single?0:2);
  return total;
}

function blendPixels(draws) {
  const res=[];
  const S=35;
  let colored=0, overlap=0, occluded=0;
  for(let iy=0;iy<S;iy++)for(let ix=0;ix<S;ix++){
    const x=2*(ix+.5)/S-1, y=2*(iy+.5)/S-1;
    const depth=.56+0.44*(ix+.5)/S, C=[.1,.2,.3,.4];
    let touched=0;
    for(const draw of draws){
      const [a,b,c]=draw.p;
      const det=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
      const u=((x-a.x)*(c.y-a.y)-(y-a.y)*(c.x-a.x))/det;
      const v=((b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x))/det;
      if(u<0||v<0||u+v>1)continue;
      const z=(a.z*(1-u-v)+b.z*u+c.z*v+1)/2;
      if(z<0||z>1)continue;
      if(draw.depthTest&&z>depth){occluded++;continue;}
      const alpha=draw.alpha*(draw.map ? (u>.1&&v>.07?.64:.12) : 1);
      for(let k=0;k<3;k++)C[k]=C[k]*(1-alpha)+draw.color[k]*alpha;
      C[3]=C[3]*(1-alpha)+alpha;touched++;
    }
    if(touched)colored++;
    if(touched>1)overlap++;
    // Every overlay is depthWrite:false: pre-existing scene depth remains.
    res.push([C.map(a=>Math.round(a*255)),Math.round(depth*16777215)]);
  }
  return {colored,overlap,occluded,res};
}

it('flat section overlay materials preserve rendering and picks with one stereo submission per visible object',()=>{
  assert.equal(THREE.REVISION,'186');
  assert(/material\.side === DoubleSide\s*\? disable\( gl\.CULL_FACE \)\s*:\s*enable\( gl\.CULL_FACE \)/m.test(renderer));
  assert(renderer.includes('renderScene( currentRenderList, scene, camera2, camera2.viewport );'));
  assert(renderer.includes('material.transparent === true && material.side === DoubleSide && material.forceSinglePass === false'));
  const p=makePlane(0x73bd9a,true);
  setPlaneTarget(p,{kind:'preset',key:'bone'});
  assert(!p.glow.visible&&!p.glass.visible);
  assert.equal(p.frameLine.material.forceSinglePass,false);
  assert.equal(p.arrow.material.forceSinglePass,false);
  for(const n of names){
    const mesh=meshOf(p,n),g=mesh.geometry,m=materialOf(p,n);
    assert.equal(m.type,'MeshBasicMaterial');
    assert.equal(m.side,THREE.DoubleSide);
    assert.equal(m.forceSinglePass,true);assert.equal(m.clone().forceSinglePass,true);
    assert(m.transparent&&!m.depthWrite&&!m.toneMapped);
    assert(m.envMap===null&&m.lightMap===null&&m.aoMap===null);
    const areas=Array.from({length:g.index.count/3},(_,i)=>signedArea(g,i*3));
    assert(areas.length>=2&&areas.every(a=>a>0),n);
    if(n==='glow')assert(Math.abs(areas.reduce((a,b)=>a+b,0)-(4*.1215**2-4*.1185**2))<1e-7);
    else assert.equal(areas.length,2,n);
    // A point in the real first triangle (the centre is a hole in glow).
    mesh.visible=true;mesh.updateWorldMatrix(true,false);
    const s=g.getAttribute('position'), ix=g.index;
    const point=new THREE.Vector3();
    for(let i=0;i<3;i++)point.add(new THREE.Vector3().fromBufferAttribute(s,ix.getX(i)));
    point.multiplyScalar(1/3).applyMatrix4(mesh.matrixWorld);
    const normal=new THREE.Vector3(0,0,1).transformDirection(mesh.matrixWorld);
    for(const side of [-1,1]){
      const o=point.clone().addScaledVector(normal,.3*side),ray=new THREE.Raycaster(o,normal.clone().multiplyScalar(-side));
      m.forceSinglePass=false;
      const b=ray.intersectObject(mesh,false).map(x=>[x.distance,x.point.toArray(),x.faceIndex]);
      m.forceSinglePass=true;
      const a=ray.intersectObject(mesh,false).map(x=>[x.distance,x.point.toArray(),x.faceIndex]);
      assert(b.length>0,n+' pick side '+side);assert.deepEqual(a,b);
    }
  }
  const detail=[];
  const sideLog=new Set();
  for(const [count,owners] of [[1,1],[2,1],[2,2],[3,2]]){
    const planes=Array.from({length:count},(_,i)=>{
      const p=makePlane(0xa9bfeb-i*0x1a200,true);
      setPlaneTarget(p,{kind:'preset',key:owners>1&&i%2?'soft':'bone'});
      p.obj.position.set(.018*i,.015*i,-.018*i);
      p.obj.rotation.y=-.08*i;
      if(i===2)p.obj.scale.y=-1; // mirrored, same catch of renderer frontFaceCW.
      for(const name of names){const q=meshOf(p,name);q.visible=true;q.material.depthTest=i%2===1}
      p.obj.updateMatrixWorld(true);
      return p;
    });
    for(const side of [-1,1])for(const phase of ['fixed','hover']){
      let oldCalls=0,newCalls=0,ss=0,overlap=0,occluded=0;
      for(const eye of [-1,1]){
        const e=new THREE.PerspectiveCamera(45,1,.025,10);
        e.position.set(.40*side,.035*eye,.059);e.lookAt(0,0,0);e.updateMatrixWorld(true);
        const old=[],candidate=[];
        // Existing sorted relative order, including layered frames and glow.
        for(const name of phase==='fixed'?names.slice(0,2):['glass','glow','handle','lab'])for(const p of planes){
          oldCalls+=projectPasses(p,name,e,false,old,sideLog);
          newCalls+=projectPasses(p,name,e,true,candidate,sideLog);
        }
        assert.deepEqual(candidate,old,'same contributing triangles and blend order');
        const A=blendPixels(old),B=blendPixels(candidate);
        assert.deepEqual(B,A,'same overlapping RGBA8 and depth over existing volume depth');
        ss+=A.colored;overlap+=A.overlap;occluded+=A.occluded;
      }
      assert(ss>0);if(count>1&&phase==='hover')assert(overlap>0&&occluded>0);
      assert.equal(oldCalls,count*(phase==='fixed'?2:4)*4);
      assert.equal(newCalls,count*(phase==='fixed'?2:4)*2);
      detail.push({count,owners,side,phase,draws:[oldCalls,newCalls],covered:ss,overlap,occluded});
    }
  }
  assert.deepEqual([...sideLog].sort(),[false,true]);
  if(process.env.VRL_SINGLE_PASS_REPORT==='1')console.log(JSON.stringify(detail));
});
