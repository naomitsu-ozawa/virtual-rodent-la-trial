import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

// The flat sheets of a section plane (glow band, glass, number handle, target tag) are transparent DoubleSide materials. three.js draws such a material twice (back faces, then front faces) unless
// forceSinglePass is set. The sheets are flat, so every triangle of one has the same facing: one of the two draws is always empty, and a single DoubleSide draw is the same picture. Checked here: the flag is set
// on all four, nothing else about the materials changed, and every triangle of the geometries they use faces the same way.
const src = readFileSync(new URL('../../docs/vr-view.js', import.meta.url), 'utf8');

const signs = geo => {
  const pos = geo.attributes.position, idx = geo.index, out = new Set(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const tri = (i, j, k) => { a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, j); c.fromBufferAttribute(pos, k); n.crossVectors(b.clone().sub(a), c.clone().sub(a)); out.add(Math.sign(Math.round(n.z * 1e9))); };
  if (idx) for (let t = 0; t < idx.count; t += 3) tri(idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)); else for (let t = 0; t < pos.count; t += 3) tri(t, t + 1, t + 2);
  return [...out];
};

describe('section plane sheets are drawn in one pass', () => {
  const a = src.indexOf(' const makePlane=(color,cut)=>{'), b = src.indexOf('  pl.tg={mat,inner,lab', a);
  const body = src.slice(a, b);
  it('the glow, glass, handle and target tag set forceSinglePass; their other material state is the one it was', () => {
    expect(a).toBeGreaterThan(0); expect(b).toBeGreaterThan(a);
    for (const [name, order] of [['glow', 3], ['glass', 1], ['handle', 3], ['lab', 3]]) {
      expect(body).toContain(`${name}.rotation.y=Math.PI/2;${name}.material.forceSinglePass=true;${name}.renderOrder=${order};`);
    }
    expect(src.match(/material\.forceSinglePass=true/g)).toHaveLength(4);
    expect(src).toMatch(/MeshBasicMaterial\(\{color:0xffffff,transparent:true,opacity:0\.95,side:THREE\.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false\}\)/);
    expect(src).toContain('MeshBasicMaterial({color,transparent:true,opacity:0.07,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false})');
    expect(src).toContain('MeshBasicMaterial({map:tex,transparent:true,toneMapped:false,side:THREE.DoubleSide,depthTest:false,depthWrite:false})');
  });
  it('a material with the flag is still transparent, DoubleSide and never writes depth', () => {
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false });
    expect(m.forceSinglePass).toBe(false);
    m.forceSinglePass = true;
    expect([m.transparent, m.side, m.depthWrite, m.depthTest, m.opacity]).toEqual([true, THREE.DoubleSide, false, false, 0.95]);
  });
  it('every triangle of each sheet geometry has the same facing (the other face pass of three.js would draw nothing)', () => {
    const h = 0.12, go = h + 0.0015, gi = h - 0.0015;
    const gs = new THREE.Shape([new THREE.Vector2(-go, -go), new THREE.Vector2(go, -go), new THREE.Vector2(go, go), new THREE.Vector2(-go, go)]);
    gs.holes.push(new THREE.Path([new THREE.Vector2(-gi, -gi), new THREE.Vector2(-gi, gi), new THREE.Vector2(gi, gi), new THREE.Vector2(gi, -gi)]));
    for (const g of [new THREE.ShapeGeometry(gs), new THREE.PlaneGeometry(2 * h, 2 * h), new THREE.PlaneGeometry(0.034, 0.034), new THREE.PlaneGeometry(0.2, 0.04)]) {
      const s = signs(g);
      expect(s).toHaveLength(1); expect(s[0]).not.toBe(0);
    }
  });
});
