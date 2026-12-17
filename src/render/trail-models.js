import * as THREE from "three";
import { POSE } from "../sim/ped-activity.js";
import { streamTurn } from "./stream-budget.js";
import { leashPoints } from "./leash.js";
import { equipRider } from "./trail-rider.js";

const NEAR = 75;
const TURN = 2 * Math.PI;

// A role has a fixed outfit even when it leaves the view or the ride resets.
// The second member and dog stay inside the same simulation footprint.
function trailLook(n) {
  const variant = n.id % 4;
  switch (n.type) {
    case "dogWalker": return { kind: "dog_walker", variant, partner: "dog" };
    case "family": return { kind: "elder_polo", variant, partner: "walker_sundress" };
    case "walker": return { kind: n.id % 2 ? "walker_sundress" : "elder_polo", variant: Math.floor(n.id / 2) % 4 };
    case "skater": return { kind: "stroller_dad", variant: n.id % 3 };
    case "cyclist": return { kind: "stroller_dad", variant: n.id % 3, partner: "city_bike" };
    default: return { kind: "jogger", variant };
  }
}

function dogLead(group, person, dog) {
  const hand = person.root.getObjectByName("LeftHand");
  const collar = dog.root.getObjectByName("neck");
  const points = Array.from({ length: 13 }, () => new THREE.Vector3());
  const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x762329 }));
  line.frustumCulled = false;
  group.add(line);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  return () => {
    group.worldToLocal(hand.getWorldPosition(a));
    group.worldToLocal(collar.getWorldPosition(b));
    leashPoints(a, b, 0.97, 12, points);
    line.geometry.setFromPoints(points);
  };
}

function trailBike(gltf) {
  const root = gltf.scene.clone();
  const mixer = new THREE.AnimationMixer(root);
  const ride = THREE.AnimationClip.findByName(gltf.animations, "ride");
  mixer.clipAction(ride).play();
  const lods = [0, 1].map((index) => {
    const mesh = root.getObjectByName(`city_bike_lod${index}`);
    return { mesh, distance: mesh.userData.lodDistance };
  });
  root.traverse((node) => {
    if (node.isMesh) node.castShadow = node.receiveShadow = true;
  });
  return { root, mixer, lods, duration: ride.duration };
}

function actor(n, models, bike) {
  const group = new THREE.Group();
  group.name = `trail-${n.type}-${n.id}`;
  const look = trailLook(n);
  const person = models.rig(look.kind, look.variant);
  const cycling = n.type === "cyclist";
  let partner = null;
  if (cycling) partner = trailBike(bike);
  else if (look.partner) partner = models.rig(look.partner, (n.id + 1) % 4);
  const rider = cycling || n.type === "skater" ? equipRider(person, partner, n.id) : null;
  group.add(person.root);
  if (rider) group.add(rider.gear);
  else if (partner) group.add(partner.root);
  let leash;
  if (n.type === "dogWalker") {
    person.root.position.x = -0.25;
    partner.root.position.set(0.31, 0, 0.18);
    leash = dogLead(group, person, partner);
  }
  if (n.type === "family") {
    person.root.position.x = -0.34;
    partner.root.position.set(0.34, 0, -0.08);
    partner.root.scale.setScalar(0.9);
  }
  const pose = n.type === "jogger" ? POSE.jog : POSE.walk;
  let phase = n.phase;

  function update(n, distance, dt) {
    group.position.set(n.x, n.y, n.z);
    group.rotation.set(0, Math.atan2(n.fx, n.fz), (n.lean ?? 0) * Math.sin(n.bump * 18), "YXZ");
    if (rider) {
      phase = (phase + dt * n.speed * TURN / (cycling ? 4.4 : 5.2)) % TURN;
      if (cycling) {
        partner.mixer.setTime(phase / TURN * partner.duration);
        models.selectLod(partner, distance);
      }
      models.selectLod(person, distance);
      rider.update(phase, n.speed);
    } else {
      models.pace(person, n.speed, dt, distance, n.speed < 0.3 ? POSE.walk : pose);
      if (partner) models.pace(partner, n.speed, dt, distance);
      leash?.();
    }
  }
  return { group, update };
}

export function createTrailModels(models, props) {
  const group = new THREE.Group();
  group.name = "trail-models";
  const actors = new Map();
  const drawn = new Set();
  let preparing = false;

  // Share the pedestrian pool's loading policy. Prepare one actor per
  // stream turn, nearest first. Continue through the full roster so a
  // fast travel or a camera cut can use a rig immediately.
  async function prepare(n) {
    preparing = true;
    try {
      await streamTurn();
      actors.set(n.id, actor(n, models, props?.bike));
    } catch (err) {
      // Keep the instanced figure if an asset lacks an expected joint.
      actors.set(n.id, null);
      console.warn("Trail model unavailable", n.type, err);
    } finally {
      preparing = false;
    }
  }

  return {
    group,
    drawn,
    update(state, camera, dt, view) {
      drawn.clear();
      if (!models.stats.loaded) return;
      let next;
      let closest = Infinity;
      for (const n of state.npcs) {
        const d = Math.hypot(n.x - camera.x, n.z - camera.z);
        const a = actors.get(n.id);
        if (a === null) continue;
        if (!a) {
          if (d < closest && (n.type !== "cyclist" || props?.bike)) {
            closest = d;
            next = n;
          }
          continue;
        }
        if (d >= NEAR || !view.sees(n.x, n.y + 0.9, n.z, 2)) {
          a.group.removeFromParent();
          continue;
        }
        if (!a.group.parent) group.add(a.group);
        a.update(n, d, dt);
        drawn.add(n.id);
      }
      if (next && !preparing) prepare(next);
    },
  };
}
