import { BufferAttribute, BufferGeometry, MathUtils, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { wheelQuadrants } from "./player-controls.js";

// Blender gives every material all 26 shapes. Three allocates a full
// floating-point texture layer for each, even on the rigid parts. Keep
// only nonempty layers on the player, sharing the original vertex data.
function playerGeometry(mesh) {
  const source = mesh.geometry;
  const geometry = new BufferGeometry();
  geometry.attributes = { ...source.attributes };
  geometry.setIndex(source.index);
  geometry.morphTargetsRelative = source.morphTargetsRelative;
  const positions = [];
  const dictionary = {};
  for (const [name, index] of Object.entries(mesh.morphTargetDictionary)) {
    const delta = source.morphAttributes.position[index];
    if (delta.array.some((value) => value !== 0)) {
      dictionary[name] = positions.length;
      positions.push(delta);
    }
  }
  if (positions.length) geometry.morphAttributes.position = positions;
  mesh.morphTargetDictionary = dictionary;
  mesh.morphTargetInfluences = new Array(positions.length).fill(0);
  mesh.geometry = geometry;
  return geometry;
}

// The extra accessors index the same Draco vertices, UVs, weights and
// correctives. Swap only the index buffer before all passes, including
// outlines and the shadow map. Hysteresis keeps camera bumps from popping.
export async function prepareMarcusDetail(gltf, meshes) {
  const indices = gltf.userData.chaseIndices;
  if (!indices) return null;
  const parts = [];
  for (const mesh of meshes) {
    const geometry = playerGeometry(mesh);
    const id = indices[mesh.material.name];
    if (id == null) continue;
    const reduced = await gltf.parser.getDependency("accessor", id);
    parts.push({ geometry, full: geometry.index, reduced });
  }
  const center = new Vector3();
  let distant = false;
  return (camera, root) => {
    root.getWorldPosition(center);
    center.y += 1;
    const distance = camera.position.distanceTo(center) / camera.zoom;
    const next = distance > (distant ? 4.5 : 5);
    if (next === distant) return;
    distant = next;
    for (const { geometry, full, reduced } of parts) geometry.setIndex(distant ? reduced : full);
  };
}

// Eight feathered patches in one draw. Wheel centres follow the final
// foot matrices, including the correction made after the terrain solve.
export function skateContacts({ root, skinnedMeshes }) {
  const wheels = skinnedMeshes.find((mesh) => mesh.material.name.startsWith("Skates - teal urethane"));
  const { position, skinIndex } = wheels.geometry.attributes;
  const hubs = Array.from({ length: 8 }, () => ({ local: new Vector3(), count: 0 }));
  const point = new Vector3();
  wheelQuadrants(wheels).forEach((id, vertex) => {
    const hub = hubs[id];
    hub.local.add(point.fromBufferAttribute(position, vertex));
    hub.count++;
    hub.bone = skinIndex.getX(vertex);
  });
  for (const hub of hubs) {
    hub.local.divideScalar(hub.count).applyMatrix4(wheels.bindMatrix).applyMatrix4(wheels.skeleton.boneInverses[hub.bone]);
  }

  const geometry = new BufferGeometry();
  const ring = Array.from({ length: 10 }, (_, i) => {
    const angle = (2 * Math.PI * i) / 10;
    return new Vector3(Math.cos(angle), 0, Math.sin(angle));
  });
  const vertices = hubs.length * (1 + ring.length);
  const points = new BufferAttribute(new Float32Array(vertices * 3), 3);
  const colors = new BufferAttribute(new Float32Array(vertices * 4), 4);
  const indices = [];
  hubs.forEach((hub, i) => {
    const base = i * (ring.length + 1);
    hub.base = base;
    for (let j = 0; j < ring.length; j++) indices.push(base, base + 1 + ((j + 1) % ring.length), base + 1 + j);
  });
  geometry.setIndex(indices);
  geometry.setAttribute("position", points);
  geometry.setAttribute("color", colors);
  const shadow = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  shadow.name = "Wheel contact";
  shadow.frustumCulled = false;
  shadow.userData.overlay = true;
  shadow.visible = false;
  root.add(shadow);

  const feet = new Set(hubs.map(({ bone }) => wheels.skeleton.bones[bone]));
  const inverse = new Matrix4();
  const edge = new Vector3();
  return (ground) => {
    shadow.visible = false;
    if (!ground) return;
    for (const foot of feet) foot.updateWorldMatrix(true, false);
    inverse.copy(root.matrixWorld).invert();
    for (const { local, bone, base } of hubs) {
      const foot = wheels.skeleton.bones[bone];
      point.copy(local).applyMatrix4(foot.matrixWorld);
      const hit = ground(point.x, point.z, point.y + 0.04);
      const gap = hit ? point.y - hit.height - 0.029 : Infinity;
      const opacity = 0.42 * (1 - MathUtils.smoothstep(Math.abs(gap), 0.003, 0.115));
      colors.setW(base, opacity);
      if (!opacity) continue;
      shadow.visible = true;
      point.y = hit.height + 0.003;
      edge.copy(point).applyMatrix4(inverse).toArray(points.array, 3 * base);
      const [nx, ny, nz] = hit.normal ?? [0, 1, 0];
      for (let j = 0; j < ring.length; j++) {
        edge.copy(ring[j]).multiplyScalar(0.093 + gap * 0.24);
        edge.y = -(edge.x * nx + edge.z * nz) / Math.max(ny, 0.35);
        edge.add(point).applyMatrix4(inverse).toArray(points.array, 3 * (base + j + 1));
      }
    }
    colors.needsUpdate = points.needsUpdate = true;
  };
}
