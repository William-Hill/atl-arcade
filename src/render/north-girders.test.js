import { expect, it } from "vitest";
import * as THREE from "three";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco from "draco3dgltf";
import { CAMERA } from "../sim/skate/constants.js";
import { loadLevel } from "../level/levels.js";
import { createGeoGroundSampler } from "../level/geo/geo-ground.js";
import { bridgeMeshes } from "../level/geo/geo-mesh.js";
import { createPhysicsWorld, initPhysics } from "../physics/world.js";
import { createFollowCamera } from "./follow-camera.js";
import { fitNorthGirders } from "./landmark-models.js";
import sites from "../../assets/landmarks/sites.json";

const key = "bridge-north-ave";
const site = sites.bridges[key];
const z = -710.06;

// Use the shipped indexed triangles, including the stiffeners on LOD0.
async function model() {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "draco3d.decoder": await draco.createDecoderModule() });
  const doc = await io.read(`assets/landmark-ride/${key}.glb`);
  const root = new THREE.Group();
  root.position.set(...site.origin);
  for (const node of doc.getRoot().listNodes()) {
    const lod = new THREE.Group();
    root.add(lod);
    for (const p of node.getMesh().listPrimitives()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(p.getAttribute("POSITION").getArray(), 3));
      g.setIndex(new THREE.BufferAttribute(p.getIndices().getArray(), 1));
      const material = new THREE.MeshBasicMaterial({ name: p.getMaterial().getName(), side: THREE.DoubleSide });
      lod.add(new THREE.Mesh(g, material));
    }
  }
  root.updateMatrixWorld();
  return root;
}

// Measure both sides of both decks. The footprint must still be covered.
function clearance(group, ground) {
  const distances = [];
  for (let i = 0; i <= 3000; i++) {
    const x = -70 + i / 100;
    const origin = new THREE.Vector3(x, ground(x, z, 10).height, z);
    const [hit] = new THREE.Raycaster(origin, new THREE.Vector3(0, 1, 0)).intersectObject(group);
    if (hit) distances.push(hit.distance);
  }
  return { count: distances.length, min: Math.min(...distances) };
}

function blocked(mesh, a, b) {
  const dir = b.clone().sub(a);
  const length = dir.length();
  return new THREE.Raycaster(a, dir.normalize(), 0, length).intersectObject(mesh).length > 0;
}

it("clears both North Avenue spans in either direction without moving the rails (#791)", async () => {
  const root = await model();
  expect(root.children).toHaveLength(2);
  for (const search of ["", "?girderclear=0"]) fitNorthGirders(key, root, search);
  fitNorthGirders("bridge-ponce", root, "?girderclear=1");
  root.traverse((o) => { if (o.isMesh) expect(o.matrix.equals(new THREE.Matrix4())).toBe(true); });
  const level = await loadLevel("beltline-eastside");
  const ground = createGeoGroundSampler(level);
  const fitted = root.clone();
  fitNorthGirders(key, fitted, "?girderclear=1");
  fitted.updateMatrixWorld();
  for (const [i, lod] of fitted.children.entries()) {
    for (const m of lod.children) {
      if (m.material.name !== "lm_steel_green") expect(m.matrix.equals(new THREE.Matrix4())).toBe(true);
    }
    const before = clearance(root.children[i], ground);
    const after = clearance(lod, ground);
    expect(before.min).toBeLessThan(1.6);
    expect(after.count).toBe(before.count);
    expect(after.min).toBeGreaterThan(CAMERA.height);
  }

  // Only the stock bridge structures participate in camera collision.
  // Sweep the road at 6 m/s and test sight lines to the feet and head.
  const geoMeshes = site.decks.map(({ osm }) => ({
    material: "building", tile: osm,
    mesh: bridgeMeshes(level, level.strips.find((s) => s.id === osm)).structure,
  }));
  const RAPIER = await initPhysics();
  const { world } = createPhysicsWorld(RAPIER, { ...level, objects: [] }, { geoMeshes });
  try {
    for (const dir of [-1, 1]) {
      const rays = [];
      for (const aspect of [16 / 9, 9 / 16]) {
        const camera = new THREE.PerspectiveCamera(60, aspect);
        let follow;
        for (let i = 0; i <= 420; i++) {
          const x = -56.26 + dir * (i / 10 - 21);
          const { height, normal } = ground(x, z, 10);
          const skater = { position: [x, height, z], groundNormal: normal, yaw: dir < 0 ? Math.PI : 0, speed: 6, velocity: [6 * dir, 0, 0] };
          follow ??= createFollowCamera(camera, { RAPIER, world, skater });
          follow.update(skater, 1 / 60);
          for (const y of [0.1, 1.9]) rays.push([camera.position.clone(), new THREE.Vector3(x, height + y, z)]);
        }
      }
      for (const [i, lod] of fitted.children.entries()) {
        expect(rays.some(([a, b]) => blocked(root.children[i], a, b))).toBe(true);
        expect(rays.some(([a, b]) => blocked(lod, a, b))).toBe(false);
      }
    }
  } finally {
    world.free();
  }
});
