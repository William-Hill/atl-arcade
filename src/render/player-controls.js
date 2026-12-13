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

// Both desktop players have two baked hem poses and eight rigid wheels.
export function playerControls(face, setWeight, wheels, gaze = null) {
  let trail, drop, lastSpeed;
  function reset() {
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
  return { face, gaze, reset, advanceJacket, wheelGaps: wheels ? wheelProbe(wheels) : null };
}

// Number the four wheels on each skate by their bind-pose quadrant.
// On each frame, sample the terrain once per wheel at its lowest point
// along the local ground normal. The wheels are rigidly bound to the feet.
export function wheelQuadrants(wheels) {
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
  return sides.map((side, i) => {
    point.fromBufferAttribute(position, i).sub(centers[side]);
    return 4 * side + (point.x > 0 ? 2 : 0) + (point.z > 0 ? 1 : 0);
  });
}

function wheelProbe(wheels) {
  const wheelIds = wheelQuadrants(wheels);
  const point = wheels.position.clone();
  const supports = Array.from({ length: 8 }, () => point.clone());
  const low = new Float64Array(8);
  return (ground, normal) => {
    low.fill(Infinity);
    for (let i = 0; i < wheelIds.length; i++) {
      wheels.getVertexPosition(i, point).applyMatrix4(wheels.matrixWorld);
      const projected = point.x * normal[0] + point.y * normal[1] + point.z * normal[2];
      const id = wheelIds[i];
      if (projected < low[id]) {
        low[id] = projected;
        supports[id].copy(point);
      }
    }
    const gaps = [Infinity, Infinity];
    for (const [i, p] of supports.entries()) {
      if (!Number.isFinite(low[i])) continue;
      const hit = ground(p.x, p.z, p.y + 0.3);
      const side = i < 4 ? 0 : 1;
      if (hit) gaps[side] = Math.min(gaps[side], p.y - hit.height);
    }
    return gaps;
  };
}
