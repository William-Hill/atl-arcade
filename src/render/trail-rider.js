import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { solveTwoBone } from "./foot-ik.js";

// All targets are in the actor's frame, in meters, +z forward. The city
// bike uses the saddle and pedal spacing from scripts/blender/people_ik.py.
// Fit the already decoded hoodie rig to the handlebars and moving crank.
const pos = (bone) => new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
const HELMET_COLORS = [0x16bcbc, 0xe74d39, 0xf8bc39, 0x534c85];

function aim(bone, child, target) {
  const origin = pos(bone);
  const from = pos(child).sub(origin).normalize();
  const to = new THREE.Vector3().fromArray(target).sub(origin).normalize();
  const parent = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(bone.parent.matrixWorld));
  const turn = new THREE.Quaternion().setFromUnitVectors(from, to);
  bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
  bone.updateMatrixWorld(true);
}

function reach(end, target, pole) {
  const middle = end.parent;
  const upper = middle.parent;
  const solution = solveTwoBone(pos(upper).toArray(), pos(middle).toArray(), pos(end).toArray(), target, pole);
  aim(upper, middle, solution.knee);
  aim(middle, end, solution.ankle);
}

function skateGeometry() {
  const plate = new THREE.BoxGeometry(0.093, 0.018, 0.224).translate(0, 0.066, 0.047);
  const parts = [plate];
  for (const x of [-0.049, 0.049]) {
    for (const z of [-0.034, 0.122]) {
      parts.push(new THREE.CylinderGeometry(0.033, 0.033, 0.031, 12).rotateZ(Math.PI / 2).translate(x, 0.033, z));
    }
  }
  return mergeGeometries(parts);
}

// The parked asset has solid wedges between spokes, conspicuous when
// spinning. Replace only the two rotating meshes on the moving clone.
function spokeWheel() {
  const parts = [new THREE.TorusGeometry(0.33, 0.019, 8, 48).rotateY(Math.PI / 2)];
  for (let i = 0; i < 10; i++) {
    parts.push(new THREE.CylinderGeometry(0.002, 0.002, 0.65, 4).rotateX(i * Math.PI / 10));
  }
  return mergeGeometries(parts);
}

function helmet(head, color) {
  // The Meshy joints use centimeters.
  const shell = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, 1.64);
  shell.scale(11.8, 13, 14.5);
  const rim = new THREE.TorusGeometry(1, 0.072, 6, 24).rotateX(Math.PI / 2).scale(11.8, 10, 14.5);
  const mesh = new THREE.Mesh(mergeGeometries([shell, rim]), new THREE.MeshStandardMaterial({ color, roughness: 0.48 }));
  mesh.position.set(-0.6, 16, 5.6);
  mesh.rotation.x = -0.1;
  head.add(mesh);
}

// Start on the idle clip, keeping the relaxed elbows and hands. Solve the
// legs from the same pose each frame so an idle or paused rider never drifts.
export function equipRider(person, bike, id) {
  const root = person.root;
  const joint = (name) => root.getObjectByName(name);
  const hips = joint("Hips");
  const spine = joint("Spine");
  const neck = joint("neck");
  const sides = ["Left", "Right"].map((side, i) => {
    const foot = joint(side + "Foot");
    return { sign: i ? -1 : 1, foot, hand: joint(side + "Hand"), arm: joint(side + "Arm"), sole: foot.getWorldQuaternion(new THREE.Quaternion()) };
  });
  person.walk.setEffectiveWeight(0);
  person.idle.setEffectiveWeight(1);
  person.mixer.update(0);
  // The first spine joint sits high in this rig. Hinge at the hips to
  // put both grips within arm's reach, then lift the head to look ahead.
  if (bike) hips.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.61));
  spine.rotateX(0.28);
  neck.rotateX(bike ? -0.68 : -0.2);
  const gear = new THREE.Group();
  const crank = bike?.root.getObjectByName("city_bike_crank");
  const pedal = new THREE.Vector3();
  helmet(joint("Head"), HELMET_COLORS[id % HELMET_COLORS.length]);
  if (bike) {
    const tire = new THREE.MeshStandardMaterial({ color: 0x211f25 });
    const wheel = spokeWheel();
    for (const name of ["city_bike_wheel_front", "city_bike_wheel_rear"]) {
      const part = bike.root.getObjectByName(name);
      part.geometry = wheel;
      part.material = tire;
      part.scale.setScalar(part.position.y / 0.349);
    }
    gear.add(bike.root);
    hips.position.set(0, 94, -30);
    // Target the wrists just behind and above the grips. This rig has
    // a single joint per hand, so turn the whole palm down onto the bar.
    root.updateMatrixWorld(true);
    for (const { sign, hand } of sides) {
      reach(hand, [0.26 * sign, 1.09, 0.18], [0.7 * sign, 0.4, -0.6]);
      hand.rotateY(Math.PI);
    }
  } else {
    const geometry = skateGeometry();
    const material = new THREE.MeshStandardMaterial({ color: 0xf65b31, roughness: 0.48 });
    for (const side of sides) {
      side.skate = new THREE.Mesh(geometry, material);
      gear.add(side.skate);
      side.swing = side.arm.quaternion.clone();
    }
  }
  for (const s of sides) {
    s.thigh = s.foot.parent.parent.quaternion.clone();
    s.shin = s.foot.parent.quaternion.clone();
  }
  const frame = new THREE.Quaternion();
  const rotation = new THREE.Matrix4();
  function update(phase, speed) {
    const strength = Math.min(1, speed / 2);
    const push = Math.sin(phase) * strength;
    if (!bike) hips.position.set(-5 * push, 91 - 2 * push * push, -4);
    // Work in the unplaced model frame, then the scene's normal matrix
    // update applies the trail position and heading to rider and equipment.
    root.matrixWorld.identity();
    for (const s of sides) {
      s.foot.parent.parent.quaternion.copy(s.thigh);
      s.foot.parent.quaternion.copy(s.shin);
      if (!bike) {
        s.arm.quaternion.copy(s.swing);
        s.arm.rotateZ(0.38 * push);
      }
    }
    for (const child of root.children) child.updateMatrixWorld(true);
    for (const { sign, foot, skate, sole } of sides) {
      let target;
      if (bike) {
        // Follow the animated crank, with the shoe's ball on the pedal.
        pedal.set(0.14 * sign, 0, -0.137 * sign).applyQuaternion(crank.quaternion).add(crank.position);
        target = [pedal.x, pedal.y + 0.108, pedal.z - 0.055];
      } else {
        const outward = Math.max(0, push * sign);
        const lift = Math.max(0, -sign * Math.cos(phase)) * outward * 0.12;
        skate.position.set(sign * (0.106 + 0.15 * outward), lift, -0.035 - 0.14 * sign * push);
        skate.rotation.y = sign * outward * 0.36;
        target = [skate.position.x, 0.18 + lift, skate.position.z];
      }
      reach(foot, target, [0.15 * sign, 0.6, 1.5]);
      frame.setFromRotationMatrix(rotation.extractRotation(foot.parent.matrixWorld));
      foot.quaternion.copy(frame.invert());
      if (skate) foot.quaternion.multiply(skate.quaternion);
      foot.quaternion.multiply(sole);
    }
  }
  return { gear, update };
}
