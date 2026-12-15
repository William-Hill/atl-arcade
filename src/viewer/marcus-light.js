import * as THREE from "three";

// Soft key, cool fill and a narrower back edge for the portrait viewer.
export function lightPortrait(model, scene, renderer, sun, height) {
  scene.background.set(0x363d41);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.03;
  sun.color.set(0xfff1df);
  sun.intensity = 2.75;
  sun.position.set(1.1, 0.98, 0.91);
  sun.target.position.set(0, height, 0);
  sun.position.add(sun.target.position);
  scene.add(sun.target);
  const bounds = sun.shadow.camera;
  Object.assign(bounds, { left: -0.29, right: 0.29, top: 0.29, bottom: -0.29, near: 0.1, far: 3 });
  bounds.updateProjectionMatrix();
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = 0.00064;
  sun.shadow.bias = -0.00006;
  sun.shadow.radius = 4;
  for (const m of model.skinnedMeshes) m.castShadow = m.receiveShadow = true;
  for (const light of scene.children) {
    if (light.isHemisphereLight) {
      light.intensity = 1.03;
      light.color.set(0xd7e6ff);
      light.groundColor.set(0xb5a698);
    }
  }
  const fill = new THREE.DirectionalLight(0xbdd9ff, 0.53);
  fill.position.set(0.75, 0.23, -0.98);
  const edge = new THREE.DirectionalLight(0xffefda, 3.2);
  edge.position.set(-0.65, 0.45, -0.64);
  scene.add(fill, edge);
}
