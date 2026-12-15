import * as THREE from "three";
import { concreteClassPatch, windowLightPatch } from "./landmark-models.js";
import { createFarTrees } from "./far-trees.js";
import { atlasMaterial } from "./ped-variants.js";

// The High Eastside GLBs download only after frame one. Submit their program
// variants while the level builds. Three keys on texture slots, vertex layout,
// side and draw type; compile needs neither image data nor the real vertices.
export function prepareOpeningPrograms({ renderer, scene, lights }) {
  const camera = new THREE.PerspectiveCamera();
  const target = new THREE.WebGLRenderTarget(1, 1);
  const previous = renderer.getRenderTarget();
  const geometry = new THREE.PlaneGeometry();
  const map = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  map.needsUpdate = true;
  const maps = { map, normalMap: map, roughnessMap: map, metalnessMap: map };
  const standard = (options) => new THREE.MeshStandardMaterial(options);
  const double = { side: THREE.DoubleSide };
  const batch = new THREE.BatchedMesh(1, 4, 6);
  const instance = batch.addInstance(batch.addGeometry(geometry));
  const prop = new THREE.InstancedMesh(geometry, standard({ ...maps, ...double }), 1);
  const depth = (side) => new THREE.MeshDepthMaterial({ map, side, depthPacking: THREE.BasicDepthPacking });
  try {
    renderer.setRenderTarget(target);
    // Vehicles, instanced props, the near walker rigs and stroller, and
    // their shadow variants. The crowd batch also carries the outfit tile.
    const pedestrian = standard({ ...maps, ...double });
    const rig = new THREE.SkinnedMesh(geometry, pedestrian);
    renderer.compile(rig, camera, scene);
    renderer.compile(new THREE.Mesh(geometry, pedestrian), camera, scene);
    renderer.compile(prop, camera, scene);
    batch.material = pedestrian;
    renderer.compile(batch, camera, scene);
    const shadow = depth(THREE.DoubleSide);
    prop.material = shadow;
    batch.material = shadow;
    renderer.compile(prop, camera, lights);
    renderer.compile(batch, camera, lights);
    renderer.compile(new THREE.Mesh(geometry, shadow), camera, lights);
    renderer.compile(new THREE.Mesh(geometry, depth(THREE.BackSide)), camera, lights);
    batch.setColorAt(instance, new THREE.Color());
    renderer.compile(batch, camera, lights);
    batch.material = atlasMaterial(pedestrian, map);
    renderer.compile(batch, camera, scene);
    const crowd = batch.material;

    // Landmark GLBs use both RGB and RGBA vertex colors. Bridge concrete
    // and lit windows have distinct shader patches even with the same maps.
    for (const size of [3, 4]) {
      geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(4 * size), size));
      const surface = { vertexColors: true };
      const masonry = { ...surface, ...maps };
      const glass = standard({ ...masonry, emissiveMap: map });
      windowLightPatch(glass, { value: 0 });
      const materials = [standard(surface), standard(masonry), glass];
      if (size === 4) materials.push(
        concreteClassPatch(standard(masonry)),
        standard({ ...masonry, ...double }),
        standard({ ...surface, ...double }),
        standard({ ...surface, ...double, map, normalMap: map }),
      );
      renderer.compile(new THREE.Mesh(geometry, materials), camera, scene);
    }
    const distant = standard({ map, emissiveMap: map, vertexColors: true });
    windowLightPatch(distant, { value: 0 }, true);
    geometry.deleteAttribute("color");
    const street = [standard({ map }), standard(maps), standard(double), standard({ map, normalMap: map, ...double })];
    renderer.compile(new THREE.Mesh(geometry, [distant, ...street]), camera, scene);
    const grassShadow = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, depthPacking: THREE.BasicDepthPacking });
    renderer.compile(new THREE.Mesh(geometry, grassShadow), camera, lights);
    const far = createFarTrees([], {}, { near: 0, look: "pbr", map });
    renderer.compile(far.mesh, camera, scene);
    far.mesh.dispose();
    far.mesh.geometry.dispose();
    renderer.getContext().flush();
    // On ANGLE the first draw also specializes the vertex input layout.
    // Exercise both walker paths and the street signs. A compile alone
    // still leaves a D3D stall when the first sign comes into view.
    return (sign) => {
      const previous = renderer.getRenderTarget();
      const sample = new THREE.Scene();
      sample.fog = scene.fog;
      sample.environment = scene.environment;
      const group = lights.clone();
      for (const light of group.children) {
        if (light.castShadow) light.shadow.mapSize.set(1, 1);
      }
      sample.add(group);
      const bone = new THREE.Bone();
      rig.add(bone);
      rig.bind(new THREE.Skeleton([bone]));
      rig.frustumCulled = false;
      geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Uint16Array(16), 4));
      geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
      batch.material = crowd;
      sample.add(batch, rig);
      if (sign) {
        const tile = sign.clone();
        tile.frustumCulled = false;
        sample.add(tile);
      }
      camera.position.z = 2;
      try {
        renderer.setRenderTarget(target);
        renderer.render(sample, camera);
      } finally {
        renderer.setRenderTarget(previous);
        rig.skeleton.dispose();
        for (const light of group.children) light.shadow?.dispose();
        map.dispose();
        target.dispose();
        batch.dispose();
        prop.dispose();
        geometry.dispose();
      }
    };
  } finally {
    renderer.setRenderTarget(previous);
  }
}
