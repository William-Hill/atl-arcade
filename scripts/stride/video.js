import * as THREE from "three";
import { skateContacts } from "../../src/render/marcus-detail.js";
import { FLAT_GROUND } from "../../src/sim/skate/controller.js";
import { replay } from "./replay.js";

// The camera follows only the simulated path. A pose change cannot
// reframe one of the columns or change which ticks are shown.
export async function renderComparison(scenario, weights) {
  const count = scenario.steps.reduce((sum, step) => sum + step[0], 0) / 2;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(416, 540);
  const camera = new THREE.PerspectiveCamera(33, 416 / 540, 0.05, 60);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xd4e1e6);
  scene.fog = new THREE.Fog(0xd4e1e6, 4, 14);
  scene.add(new THREE.HemisphereLight(0xfff9ef, 0xbbc8db, 1.8));
  const sun = new THREE.DirectionalLight(0xfff6ea, 2.2);
  scene.add(sun, sun.target);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshBasicMaterial({ color: 0xafbec7 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.006;
  scene.add(floor, new THREE.GridHelper(100, 50, 0x8da1af, 0x8da1af));

  for (const variant of ["original", "manual", "model"]) {
    let player;
    await replay(false, scenario, variant, variant === "model" ? weights : null, async (group, state, tick, model) => {
      if (!player) {
        player = group;
        scene.add(group);
        model.contacts = skateContacts(model);
        model.contacts(FLAT_GROUND.sampleGround);
      }
      if (tick % 2) return;
      const target = new THREE.Vector3(...state.position);
      // Widen the full-body take for the outside arm on a deep bank.
      target.y = 0.94;
      const look = new THREE.Vector3(-5.08, 0.93, 1.34).applyAxisAngle(scene.up, state.yaw);
      camera.position.copy(target).add(look);
      camera.lookAt(target);
      sun.target.position.copy(target);
      sun.position.copy(camera.position).add(new THREE.Vector3(1, 4, 1));
      renderer.render(scene, camera);
      const save = index => window.saveFrame(variant, index, renderer.domElement.toDataURL("image/jpeg", 0.96).split(",")[1]);
      await save(tick / 2);
      // Repeat the same transitions from the front to see the skate heading.
      target.y = 0.39;
      camera.position.copy(target).add(new THREE.Vector3(2.5, 1.26, 0.39).applyAxisAngle(scene.up, state.yaw));
      camera.lookAt(target);
      renderer.render(scene, camera);
      await save(count + tick / 2);
    });
    scene.remove(player);
  }
  renderer.dispose();
}
