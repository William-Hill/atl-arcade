import { Quaternion, Vector3 } from "three";
import { createSkater, stepSkater } from "../../src/sim/skate/skater.js";
import { bodyFor, skateFor, modelScale } from "../../src/sim/skate/body.js";
import { FLAT_GROUND } from "../../src/sim/skate/controller.js";
import { loadSkaterModel } from "../../src/render/skater-model.js";
import { createSkaterView } from "../../src/render/skater-view.js";
import { correction } from "./correction.js";

const body = bodyFor("marcus");
const environment = { skate: skateFor(body) };
const world = bone => bone.getWorldPosition(new Vector3());
const up = new Vector3(0, 1, 0);

// Same rigid support geometry as compactSkateHeight, split by foot so
// lifting one skate cannot hide a loss of contact on the other.
export function supportProbe(model, foot) {
  const vertices = [];
  const point = new Vector3();
  for (const mesh of model.skinnedMeshes) {
    if (model.controls && !mesh.material.name.includes("urethane")) continue;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    const index = mesh.skeleton.bones.indexOf(foot);
    if (index < 0) continue;
    const inverse = mesh.skeleton.boneInverses[index].clone().multiply(mesh.bindMatrix);
    for (let i = 0; i < position.count; i++) {
      if (skinWeight.getX(i) === 1 && skinIndex.getX(i) === index) {
        vertices.push(point.fromBufferAttribute(position, i).applyMatrix4(inverse).clone());
      }
    }
  }
  if (!vertices.length) throw Error("Missing support vertices for " + foot.name);
  return () => {
    let y = Infinity;
    for (const v of vertices) y = Math.min(y, point.copy(v).applyMatrix4(foot.matrixWorld).y);
    return y;
  };
}

// Marcus bind-space ankle to truck midpoint, as in marcus-strides.mjs.
// Track a rolling wheel's axis, not the direction of the player capsule.
export function truck(model, foot) {
  const bind = foot.getWorldQuaternion(new Quaternion()).normalize().invert();
  const center = new Vector3(0.053, -0.290815, 0).multiplyScalar(modelScale(body));
  const gap = supportProbe(model, foot);
  return (measure = false) => {
    const turn = foot.getWorldQuaternion(new Quaternion()).normalize().multiply(bind);
    const point = world(foot).add(center.clone().applyQuaternion(turn));
    const axis = new Vector3(1, 0, 0).applyQuaternion(turn);
    return { x: point.x, z: point.z, yaw: Math.atan2(-axis.z, axis.x), gap: measure ? gap() : undefined };
  };
}

export async function replay(small, scenario, variant, weights, draw) {
  const model = await loadSkaterModel("marcus", null, { small });
  const bone = name => model.skinnedMesh.skeleton.bones.find(b => b.name.endsWith(name));
  const hips = bone("Hips");
  const trucks = ["Left", "Right"].map(side => truck(model, bone(side + "Foot")));
  const apply = correction(trucks, bone, weights);
  const frames = [];
  let inputs, cost;
  const view = createSkaterView({
    footIk: !small,
    sampleGround: FLAT_GROUND.sampleGround,
    strideLayer: variant === "original" ? null : pose => {
      const start = performance.now();
      inputs = apply(pose);
      cost = performance.now() - start;
    },
  });
  view.attachModel(model);
  let state = { ...createSkater(null), speed: scenario.speed };
  view.respawn(state);
  for (const [ticks, pushing, steer] of scenario.steps) {
    for (let i = 0; i < ticks; i++) {
      state = stepSkater(state, { push: pushing, steer }, 1 / 60, FLAT_GROUND, environment);
      view.sync(state);
      if (variant !== "original" && !inputs) throw Error("Stride layer inactive");
      const hip = world(hips).sub(view.group.position).applyAxisAngle(up, -state.yaw).z;
      frames.push({ hip, feet: trucks.map(read => read(true)), inputs, cost, clip: view.clip });
      if (draw) await draw(view.group, state, frames.length, model);
    }
  }
  return frames;
}
