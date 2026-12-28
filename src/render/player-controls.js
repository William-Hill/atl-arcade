import { BufferGeometry, MathUtils, Matrix4, Quaternion, Vector3, Vector4 } from "three";

// Blender gives every material every shape. Three allocates a full
// floating-point texture layer for each, even on the rigid parts. Keep
// only nonempty layers on the player, sharing the original vertex data.
export function playerGeometry(mesh) {
  const source = mesh.geometry;
  const geometry = new BufferGeometry();
  geometry.attributes = { ...source.attributes };
  geometry.setIndex(source.index);
  geometry.morphTargetsRelative = source.morphTargetsRelative;
  const positions = [];
  const normals = [];
  const dictionary = {};
  for (const [name, index] of Object.entries(mesh.morphTargetDictionary)) {
    const delta = source.morphAttributes.position[index];
    if (delta.array.some((value) => value !== 0)) {
      dictionary[name] = positions.length;
      positions.push(delta);
      if (source.morphAttributes.normal) normals.push(source.morphAttributes.normal[index]);
    }
  }
  if (positions.length) geometry.morphAttributes.position = positions;
  if (normals.length) geometry.morphAttributes.normal = normals;
  mesh.morphTargetDictionary = dictionary;
  mesh.morphTargetInfluences = new Array(positions.length).fill(0);
  mesh.geometry = geometry;
  return geometry;
}

// glTF gives every material every target, even when the deltas are zero.
// Bind each control only to the parts it actually deforms.
export function bindShapes(meshes) {
  const bindings = new Map();
  for (const mesh of meshes) {
    for (const [name, index] of Object.entries(mesh.morphTargetDictionary ?? {})) {
      const delta = mesh.geometry.morphAttributes.position[index];
      if (!delta.array.some((v) => Math.abs(v) > 1e-6)) continue;
      if (!bindings.has(name)) bindings.set(name, []);
      bindings.get(name).push({ mesh, index });
    }
  }
  return (name, value) => {
    for (const { mesh, index } of bindings.get(name) ?? []) mesh.morphTargetInfluences[index] = value;
  };
}

// The high top and lower calf share a bend below the rig's ankle pivot.
// Measure shin tilt in the boot's bind axes after mixing and terrain IK.
// Both bones inherit the same world rotation, so only the local foot
// quaternion changes each frame. The tread and wheels have zero deltas.
function bootMotion({ bones, boneInverses }, setWeight, gather) {
  const boots = ["Left", "Right"].map((side) => {
    const index = bones.findIndex((bone) => bone.name.endsWith(side + "Foot"));
    const foot = bones[index];
    const shinIndex = bones.indexOf(foot.parent);
    return {
      foot,
      up: new Vector3(0, 1, 0).transformDirection(boneInverses[shinIndex]),
      bind: new Quaternion().setFromRotationMatrix(boneInverses[index]).invert(),
      pitch: "CuffPitch." + side[0],
      lateral: "CuffSide." + side[0],
      fold: "AnkleFold." + side[0],
    };
  });
  const inverse = new Quaternion();
  const tilt = new Vector3();
  return () => {
    for (const boot of boots) {
      inverse.copy(boot.foot.quaternion).invert();
      tilt.copy(boot.up).applyQuaternion(inverse).applyQuaternion(boot.bind);
      setWeight(boot.pitch, -tilt.z);
      setWeight(boot.lateral, tilt.x);
      // Nia's jogger stacks above the boot in either direction of bend.
      if (gather) setWeight(boot.fold, Math.min(1, Math.hypot(tilt.x, tilt.z) / 0.85));
    }
  };
}

// Project each joint's local Y onto its rest axis. A twist about
// the limb does not compress the sleeve, shorts or joggers.
export function fabricMotion(meshes, setWeight, sleeveStart = 0.94, sleeveFull = 0.02) {
  const cuff = meshes.find((m) => m.morphTargetDictionary?.["CuffPitch.L"] !== undefined);
  const gather = meshes.some((m) => m.morphTargetDictionary?.["AnkleFold.L"] !== undefined);
  const boots = cuff && bootMotion(cuff.skeleton, setWeight, gather);
  const folds = [
    ["ForeArm", "Sleeve", sleeveStart, sleeveFull],
    ["Leg", "Shorts", 0.94, 0.02],
    // Leave room for the deeper bend from a rolling stance into a grab.
    ["Leg", "KneeFold", 0.985, -0.275],
  ];
  const joints = [];
  for (const side of ["Left", "Right"]) {
    for (const [part, shape, startCos, fullCos] of folds) {
      const key = shape + "." + side[0];
      const mesh = meshes.find((m) => m.morphTargetDictionary?.[key] !== undefined);
      if (!mesh) continue;
      const { bones, boneInverses } = mesh.skeleton;
      const index = bones.findIndex((bone) => bone.name.endsWith(side + part));
      const bone = bones[index];
      const rest = new Vector3(0, 1, 0)
        .transformDirection(boneInverses[index].clone().invert())
        .transformDirection(boneInverses[bones.indexOf(bone.parent)]);
      joints.push({ bone, rest, key, startCos, fullCos });
    }
  }
  if (!boots && !joints.length) return;
  const axis = new Vector3();
  return () => {
    boots?.();
    for (const { bone, rest, key, startCos, fullCos } of joints) {
      axis.set(0, 1, 0).applyQuaternion(bone.quaternion);
      setWeight(key, MathUtils.clamp((startCos - axis.dot(rest)) / (startCos - fullCos), 0, 1));
    }
  };
}

// Both desktop players have two baked hem poses and eight rigid wheels.
export function playerControls(face, setWeight, wheels, gaze = null, motion = null) {
  let trail, drop, lastSpeed;
  function reset() {
    motion?.reset();
    gaze?.reset();
    face.set("open", "neutral");
    trail = 0;
    drop = 0.65;
    lastSpeed = undefined;
    setWeight("HemDrop", drop);
    setWeight("HemTrail", trail);
  }
  function advanceJacket(state, dt) {
    if (!(dt > 0)) return;
    const speed = Math.abs(state.speed);
    const accel = (speed - (lastSpeed ?? speed)) / dt;
    lastSpeed = speed;
    const airflow = Math.min(1, speed * speed / 90 + Math.min(0.42, Math.max(0, accel * 0.04)));
    trail += (airflow - trail) * (1 - Math.exp(-9 * dt));
    const gravity = state.state === "air" ? 0 : state.landing?.result === "stumble" ? 1 : 0.73;
    drop += (gravity * (1 - trail) - drop) * (1 - Math.exp(-14 * dt));
    setWeight("HemDrop", Math.min(1 - trail, drop));
    setWeight("HemTrail", trail);
  }

  reset();
  // wheelSpread: the lowest and the highest wheel of each skate, for the
  // animation lab (#700).
  return {
    face,
    gaze,
    reset,
    advanceJacket,
    wheelGaps: wheels ? wheelProbe(wheels) : null,
    wheelSpread: wheels ? wheelSpreadProbe(wheels) : null,
    rollWheels: motion?.advance,
  };
}

// The wheels are rigidly bound to the feet.
function wheelLayout(wheels) {
  const { position, skinIndex } = wheels.geometry.attributes;
  const point = wheels.position.clone();
  const centers = [point.clone().setScalar(0), point.clone().setScalar(0)];
  const counts = [0, 0];
  const sides = Array.from({ length: position.count }, (_, i) => {
    const side = wheels.skeleton.bones[skinIndex.getX(i)].name.includes("Left") ? 0 : 1;
    centers[side].add(point.fromBufferAttribute(position, i));
    counts[side]++;
    return side;
  });
  centers.forEach((center, i) => center.divideScalar(counts[i]));
  return { centers, sides };
}

// Number the four wheels on each skate by their bind-pose quadrant.
export function wheelQuadrants(wheels) {
  const { centers, sides } = wheelLayout(wheels);
  const { position } = wheels.geometry.attributes;
  const point = new Vector3();
  return sides.map((side, i) => {
    point.fromBufferAttribute(position, i).sub(centers[side]);
    return 4 * side + (point.x > 0 ? 2 : 0) + (point.z > 0 ? 1 : 0);
  });
}

// Both desktop skaters ride 58 mm wheels. The shader for each UV layout
// reads the same pair of signed angles, left first.
export function wheelTravel(wheels, angles) {
  const { skeleton } = wheels;
  // The four wheels on each foot are rigid. Track the centre between
  // the trucks in foot space, so a crossover doesn't swap the sides.
  const { centers } = wheelLayout(wheels);
  const skates = ["Left", "Right"].map((side, i) => {
    const index = skeleton.bones.findIndex((bone) => bone.name.endsWith(side + "Foot"));
    const inverse = skeleton.boneInverses[index].clone().multiply(wheels.bindMatrix);
    return {
      foot: skeleton.bones[index],
      center: centers[i].applyMatrix4(inverse),
      forward: new Vector3(0, 0, 1).transformDirection(inverse),
      point: new Vector3(),
      previous: new Vector3(),
      speed: 0,
      planted: false,
    };
  });
  const direction = new Vector3();
  const delta = new Vector3();
  function reset() {
    angles.fill(0);
    for (const skate of skates) {
      skate.speed = 0;
      skate.planted = false;
    }
  }
  function advance(state, dt, clearance) {
    if (!(dt > 0)) return;
    const rolling = state.state === "rolling";
    if (rolling) {
      for (const skate of skates) {
        skate.foot.updateWorldMatrix(true, false);
        skate.point.copy(skate.center).applyMatrix4(skate.foot.matrixWorld);
      }
      // With foot IK off, use the lower truck as the support plane.
      if (!clearance) {
        const difference = skates[0].point.y - skates[1].point.y;
        clearance = [difference, -difference];
      }
    }
    for (const [i, skate] of skates.entries()) {
      const planted = rolling && clearance[i] <= 0.005;
      if (planted) {
        direction.copy(skate.forward).transformDirection(skate.foot.matrixWorld);
        // Project onto the rolling axis. A sideways slide adds no spin.
        // On touchdown there is no previous contact point to measure from.
        skate.speed = skate.planted
          ? delta.subVectors(skate.point, skate.previous).dot(direction) / dt
          : state.speed * (state.backward ? -1 : 1);
        skate.previous.copy(skate.point);
      } else {
        // A lifted foot or a grind coasts on the bearings. Ignore the
        // leg swing and the skater's changing heading until contact.
        skate.speed *= Math.exp(-0.55 * dt);
      }
      if (rolling && state.speed === 0 && !state.style) skate.speed = 0;
      skate.planted = planted;
      angles[i] = (angles[i] + skate.speed * dt / 0.029) % (2 * Math.PI);
    }
  }
  return { advance, reset };
}

// The lowest point of each of the 8 wheels over the ground under it, then
// the lowest and the highest of these values for each skate (left first).
// A skate that is flat on a slope has the two values near 0. wheelProbe
// gives only the lowest wheel, which cannot show a skate that does not tilt.
export function spreadOf(wheelIds, heights) {
  const low = new Array(8).fill(Infinity);
  for (let i = 0; i < wheelIds.length; i++) {
    if (Number.isFinite(heights[i]) && heights[i] < low[wheelIds[i]]) low[wheelIds[i]] = heights[i];
  }
  return [0, 1].map((side) => {
    const skate = low.slice(4 * side, 4 * side + 4).filter(Number.isFinite);
    return skate.length ? { low: Math.min(...skate), high: Math.max(...skate) } : null;
  });
}

function wheelSpreadProbe(wheels) {
  const wheelIds = wheelQuadrants(wheels);
  const point = wheels.position.clone();
  const heights = new Float64Array(wheelIds.length);
  return (ground) => {
    for (let i = 0; i < wheelIds.length; i++) {
      wheels.getVertexPosition(i, point).applyMatrix4(wheels.matrixWorld);
      const hit = ground(point.x, point.z, point.y + 0.3);
      heights[i] = hit ? point.y - hit.height : NaN;
    }
    return spreadOf(wheelIds, heights);
  };
}

// Rigid wheel vertices share the same foot transform. Compute each bone
// matrix once per probe, keeping the same operation order as SkinnedMesh.
// A blended or morphing wheel stays on Three's general vertex path.
export function rigidWheelProbe(wheels) {
  const { geometry, skeleton } = wheels;
  const { position, skinIndex, skinWeight } = geometry.attributes;
  if (!wheels.isSkinnedMesh || !skinWeight) return null;
  // Nia's wheels inherit 28 body morph slots, all with zero position
  // deltas. Inspect values once, including interleaved attributes.
  for (const delta of geometry.morphAttributes.position ?? []) {
    if (!geometry.morphTargetsRelative) return null;
    for (let i = 0; i < delta.count; i++) {
      if (delta.getX(i) !== 0 || delta.getY(i) !== 0 || delta.getZ(i) !== 0) return null;
    }
  }
  const transforms = new Map();
  const matrices = [];
  const bound = new Vector4();
  for (let i = 0; i < position.count; i++) {
    if (skinWeight.getX(i) !== 1 || skinWeight.getY(i) || skinWeight.getZ(i) || skinWeight.getW(i)) return null;
    const id = skinIndex.getX(i);
    if (!transforms.has(id)) transforms.set(id, new Matrix4());
    matrices.push(transforms.get(id));
  }
  return {
    refresh() {
      for (const [id, matrix] of transforms) {
        matrix.multiplyMatrices(skeleton.bones[id].matrixWorld, skeleton.boneInverses[id]);
      }
    },
    read(i, point) {
      bound.set(position.getX(i), position.getY(i), position.getZ(i), 1);
      bound.applyMatrix4(wheels.bindMatrix).applyMatrix4(matrices[i]);
      return point.copy(bound).applyMatrix4(wheels.bindMatrixInverse);
    },
  };
}

function wheelProbe(wheels) {
  const wheelIds = wheelQuadrants(wheels);
  const rigid = rigidWheelProbe(wheels);
  const point = wheels.position.clone();
  const supports = Array.from({ length: 8 }, () => point.clone());
  const low = new Float64Array(8);
  const vertices = new Float64Array(wheelIds.length * 3);
  const edges = new Uint8Array(8);
  function acrossEdge(hit, x, z, y, ground) {
    const adjacent = ground(x, z, y);
    return adjacent?.id !== hit.id || adjacent?.pavement !== hit.pavement;
  }
  return (ground, normal) => {
    low.fill(Infinity);
    rigid?.refresh();
    for (let i = 0; i < wheelIds.length; i++) {
      if (rigid) rigid.read(i, point);
      else wheels.getVertexPosition(i, point);
      point.applyMatrix4(wheels.matrixWorld);
      point.toArray(vertices, 3 * i);
      const projected = point.x * normal[0] + point.y * normal[1] + point.z * normal[2];
      const id = wheelIds[i];
      if (projected < low[id]) {
        low[id] = projected;
        supports[id].copy(point);
      }
    }
    const gaps = [Infinity, Infinity];
    edges.fill(0);
    for (const [i, p] of supports.entries()) {
      if (!Number.isFinite(low[i])) continue;
      const hit = ground(p.x, p.z, p.y + 0.3);
      const side = i < 4 ? 0 : 1;
      if (!hit) continue;
      gaps[side] = Math.min(gaps[side], p.y - hit.height);
      // Probe just beyond the 28 mm radius to catch the leading rim
      // reaching a step before any wheel's lowest point crosses it.
      if (hit.id && (
        acrossEdge(hit, p.x - 0.04, p.z - 0.04, p.y + 0.3, ground) ||
        acrossEdge(hit, p.x + 0.04, p.z - 0.04, p.y + 0.3, ground) ||
        acrossEdge(hit, p.x - 0.04, p.z + 0.04, p.y + 0.3, ground) ||
        acrossEdge(hit, p.x + 0.04, p.z + 0.04, p.y + 0.3, ground)
      )) edges[i] = 1;
    }
    // Where a wheel straddles a step, its rim can touch the higher
    // surface even though its lowest point is still on the lower one.
    if (edges.includes(1)) {
      for (let i = 0; i < wheelIds.length; i++) {
        if (!edges[wheelIds[i]]) continue;
        const side = wheelIds[i] < 4 ? 0 : 1;
        point.fromArray(vertices, 3 * i);
        const hit = ground(point.x, point.z, point.y + 0.3);
        if (hit) gaps[side] = Math.min(gaps[side], point.y - hit.height);
      }
    }
    return gaps;
  };
}
