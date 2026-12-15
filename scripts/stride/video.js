import * as THREE from "three";
import { skateContacts } from "../../src/render/marcus-detail.js";
import { FLAT_GROUND } from "../../src/sim/skate/controller.js";
import { danceReplay } from "./dance.js";
import { replay } from "./replay.js";

export function replayStudio(width = 416) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(width, 540);
  const camera = new THREE.PerspectiveCamera(33, width / 540, 0.05, 60);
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

  function capture(target, offset) {
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
    sun.target.position.copy(target);
    sun.position.copy(camera.position).add(new THREE.Vector3(1, 4, 1));
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL("image/jpeg", 0.96).split(",")[1];
  }
  return { scene, renderer, capture };
}

// The camera follows only the simulated path. A pose change cannot
// reframe one of the columns or change which ticks are shown.
export async function renderComparison({ scenario, weights, fit, variants }) {
  const play = fit ? danceReplay : replay;
  const { scene, renderer, capture } = replayStudio();
  for (const variant of variants) {
    let index = 0;
    let player;
    const params = fit ?? (variant === "model" ? weights : null);
    await play(false, scenario, variant, params, async (group, state, tick, model) => {
      if (!player) {
        player = group;
        scene.add(group);
        model.contacts = skateContacts(model);
        model.contacts(FLAT_GROUND.sampleGround);
      }
      if (tick % 2) return;
      const target = new THREE.Vector3(...state.position);
      const take = async (name, height, offset) => {
        target.y = height;
        const jpeg = capture(target, offset.applyAxisAngle(scene.up, state.yaw));
        await window.saveFrame(variant, name, index, jpeg);
      };
      if (fit) {
        await take("front", 0.93, new THREE.Vector3(3.94, 0.42, 0.30));
        if (scenario.clip === "dance_bankhead") {
          await take("side", 0.93, new THREE.Vector3(0.55, 0.24, 3.94));
        } else {
          await take("back", 0.93, new THREE.Vector3(-3.9, 0.56, -0.92));
        }
      } else {
        await take("back", 0.94, new THREE.Vector3(-5.08, 0.93, 1.34));
        await take("front", 0.39, new THREE.Vector3(2.5, 1.26, 0.39));
      }
      index++;
    });
    scene.remove(player);
  }
  renderer.dispose();
}
