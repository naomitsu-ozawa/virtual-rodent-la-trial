// The extra outline of a dedicated section. Cover a narrow band around the
// square, then share a one-pixel stroke between adjacent pixels in each eye.
// Keep the centre empty even when a frame fills the view.
export function makeSectionOutline(THREE, halfSide) {
  const positions = [], indices = [];
  for (const [y, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    positions.push(0, y * 1.12, z * 1.12, 0, y * .88, z * .88);
  }
  for (let i = 0; i < 8; i += 2) {
    const j = (i + 2) % 8;
    indices.push(i, j, i + 1, i + 1, j, j + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    toneMapped: false, forceSinglePass: true,
    uniforms: { tint: { value: new THREE.Color() }, fade: { value: 1 } },
    vertexShader: `
      varying vec2 local;
      void main() {
        local = position.yz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 local;
      uniform vec3 tint;
      uniform float fade;
      void main() {
        vec2 dx = dFdx(local), dy = dFdy(local);
        vec2 unitsPerPixel = max(sqrt(dx * dx + dy * dy), vec2(1e-7));
        vec2 distancePx = (abs(local) - 1.0) / unitsPerPixel;
        float coverage = max(0.0, 1.0 - abs(max(distancePx.x, distancePx.y)));
        gl_FragColor = vec4(tint, coverage * fade);
        #include <colorspace_fragment>
      }`
  });
  const inner = new THREE.Mesh(geometry, material);
  inner.scale.setScalar(halfSide);
  inner.renderOrder = 2;
  return inner;
}
