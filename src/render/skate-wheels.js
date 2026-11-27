import * as THREE from "three";

// The skate wheels turn with the speed. scripts/blender/skates.py gives a
// skater 8 wheel bones (skate_wheel_<L|R>_<front|rear>_<a|b>) under the ankle
// bones. Each bone points along its axle, so a turn about the bone +Y axis
// rolls the wheel. No clip keys these bones, so the mixer leaves them alone.

export const WHEEL_PREFIX = "skate_wheel_";
// The wheel radius in meters (assets/skaters/nia/skates.json).
export const WHEEL_RADIUS = 0.036;
// Off the ground (in the air, on a rail) the wheels coast down: the rate
// falls by this factor each second.
export const WHEEL_COAST = 0.35;

const TAU = Math.PI * 2;
const AXLE = new THREE.Vector3(0, 1, 0);
const turn = new THREE.Quaternion();

export function createWheelSpin() {
  return { angle: 0, rate: 0 };
}

// Pure: the next wheel angle and rate (rad/s). On the ground the wheels roll
// at speed / radius. +Y points to the skater's right, so a forward roll is a
// negative turn. `facing` is the model turn in the skater (pi rides backward).
export function stepWheelSpin(spin, state, dt, { facing = 0, radius = WHEEL_RADIUS } = {}) {
  if (!(dt > 0)) return spin;
  const rate = state.state === "rolling" ? (-state.speed / radius) * Math.cos(facing) : spin.rate * WHEEL_COAST ** dt;
  let angle = (spin.angle + rate * dt) % TAU;
  if (angle < 0) angle += TAU;
  return { angle, rate };
}

// The wheel bones of a loaded skater, with their rest rotations.
export function findWheels(root) {
  const out = [];
  root.traverse((o) => {
    if (o.isBone && o.name.startsWith(WHEEL_PREFIX)) out.push({ bone: o, rest: o.quaternion.clone() });
  });
  return out;
}

// Turns every wheel to `angle` about its axle.
export function applyWheelSpin(wheels, angle) {
  turn.setFromAxisAngle(AXLE, angle);
  for (const w of wheels) w.bone.quaternion.copy(w.rest).multiply(turn);
}
