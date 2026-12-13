import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createGroundCull } from "./ground-cull.js";
import { createViewCull } from "./view-cull.js";

function camera(lookZ = -10) {
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 650);
  cam.position.set(0, 2, 0);
  cam.lookAt(0, 2, lookZ);
  return cam;
}

// A strip of ground from (x0, z0) to (x1, z1), 4 m wide.
function strip(x0, z0, x1, z1, { castShadow = false } = {}) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([x0 - 2, 0, z0, x0 + 2, 0, z0, x1 - 2, 0, z1, x1 + 2, 0, z1]), 3));
  geometry.setIndex([0, 1, 2, 1, 3, 2]);
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  mesh.castShadow = castShadow;
  return mesh;
}

const shown = (mesh, cam) => mesh.layers.test(cam.layers);

describe("ground cull", () => {
  it("seats wheels on visible concrete while preserving the collision sample and overhead decks", () => {
    const cull = createGroundCull();
    const art = new THREE.Group();
    const concrete = strip(0, 0, 0, 10);
    concrete.name = "Trail_Freedom_scored_concrete";
    concrete.position.y = 0.03;
    const bridge = concrete.clone();
    bridge.position.y = 3;
    art.add(concrete, bridge);
    cull.add(art);
    const ground = Object.freeze({ id: "trail", height: 0, normal: [0, 1, 0] });
    expect(cull.skateGround(ground, 0, 5).height).toBeCloseTo(0.03);
    expect(cull.skateGround(ground, 3, 5)).toBe(ground);
    concrete.visible = false;
    expect(cull.skateGround(ground, 0, 5)).toBe(ground);
    concrete.visible = true;
    art.visible = false;
    expect(cull.skateGround(ground, 0, 5)).toBe(ground);
    expect(cull.skateGround(null, 0, 5)).toBeNull();
  });

  it("hides a long strip that the sphere test of the renderer keeps", () => {
    // The strip runs 300 m along x, 40 m behind the camera. Its sphere
    // (radius 150 m) holds the camera; its box is behind the view.
    const behind = strip(-150, 40, 150, 40);
    const ahead = strip(-150, -40, 150, -40);
    const scene = new THREE.Scene();
    scene.add(behind, ahead);
    const cam = camera();
    cam.updateMatrixWorld();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    expect(frustum.intersectsObject(behind)).toBe(true);

    const view = createViewCull();
    const cull = createGroundCull();
    cull.add(scene);
    view.update(cam);
    cull.update(view);
    expect(shown(behind, cam)).toBe(false);
    expect(shown(ahead, cam)).toBe(true);
    expect(cull.info).toEqual({ meshes: 2, hidden: 1 });
  });

  it("shows the strip again when the camera looks back", () => {
    const behind = strip(-150, 40, 150, 40);
    const scene = new THREE.Scene();
    scene.add(behind);
    const view = createViewCull();
    const cull = createGroundCull();
    cull.add(scene);
    view.update(camera());
    cull.update(view);
    expect(cull.info.hidden).toBe(1);
    const back = camera(10);
    view.update(back);
    cull.update(view);
    expect(shown(behind, back)).toBe(true);
    expect(cull.info.hidden).toBe(0);
  });

  it("keeps a moving mesh (the build-in) shown until it stops", () => {
    const behind = strip(-150, 40, 150, 40);
    behind.userData.moving = true;
    const scene = new THREE.Scene();
    scene.add(behind);
    const view = createViewCull();
    const cull = createGroundCull();
    cull.add(scene);
    const cam = camera();
    view.update(cam);
    cull.update(view);
    expect(shown(behind, cam)).toBe(true);
    delete behind.userData.moving;
    cull.update(view);
    expect(shown(behind, cam)).toBe(false);
  });

  it("does not register a shadow caster", () => {
    const wall = strip(-150, 40, 150, 40, { castShadow: true });
    const scene = new THREE.Scene();
    scene.add(wall);
    const cam = camera();
    const view = createViewCull();
    const cull = createGroundCull();
    cull.add(scene);
    view.update(cam);
    cull.update(view);
    expect(cull.info.meshes).toBe(0);
    expect(shown(wall, cam)).toBe(true);
  });

  it("uses the world place of a moved package", () => {
    const group = new THREE.Group();
    group.position.set(0, 0, -80); // The strip moves from behind to ahead.
    const mesh = strip(-20, 40, 20, 40);
    group.add(mesh);
    const cam = camera();
    const view = createViewCull();
    const cull = createGroundCull();
    cull.add(group);
    view.update(cam);
    cull.update(view);
    expect(shown(mesh, cam)).toBe(true);
  });

  it("does not change `visible`, and reset() shows each mesh", () => {
    const behind = strip(-150, 40, 150, 40);
    behind.visible = false;
    const cam = camera();
    const view = createViewCull();
    const cull = createGroundCull();
    cull.add(behind);
    view.update(cam);
    cull.update(view);
    expect(behind.visible).toBe(false);
    cull.reset();
    expect(shown(behind, cam)).toBe(true);
    expect(cull.info.hidden).toBe(0);
  });

  it("shows everything before the first camera update", () => {
    const behind = strip(-150, 40, 150, 40);
    const cull = createGroundCull();
    cull.add(behind);
    cull.update(createViewCull());
    expect(cull.info.hidden).toBe(0);
  });
});
