import { EYES, MOUTHS } from "./face-anim.js";

// Only the full player has shape keys. Blender exports the same list on
// each primitive, with zero deltas for the keys that do not affect it.
export function marcusControls(meshes) {
  if (!meshes.some((m) => m.morphTargetDictionary?.HemDrop !== undefined)) return null;
  const bindings = new Map();
  for (const mesh of meshes) {
    for (const [name, index] of Object.entries(mesh.morphTargetDictionary ?? {})) {
      const delta = mesh.geometry.morphAttributes.position[index];
      if (!delta.array.some((value) => Math.abs(value) > 1e-6)) continue;
      if (!bindings.has(name)) bindings.set(name, []);
      bindings.get(name).push({ mesh, index });
    }
  }

  function setWeight(name, value) {
    for (const { mesh, index } of bindings.get(name) ?? []) mesh.morphTargetInfluences[index] = value;
  }

  const values = new Map();
  const face = {
    eyes: "open",
    mouth: "neutral",
    set(eyes, mouth, dt) {
      if (!EYES.includes(eyes)) throw new Error(`Unknown eye state: ${eyes}`);
      if (!MOUTHS.includes(mouth)) throw new Error(`Unknown mouth state: ${mouth}`);
      face.eyes = eyes;
      face.mouth = mouth;
      // Explicit viewer poses snap. Gameplay eases each side separately.
      function approach(key, goal, seconds) {
        const old = values.get(key);
        const value = dt == null || old == null ? goal : goal + (old - goal) * Math.exp(-dt / seconds);
        values.set(key, value);
        setWeight(key, value);
      }

      const happy = eyes === "happy";
      const grin = mouth === "smile";
      const cheering = happy && mouth === "open";
      const resting = mouth === "neutral";
      const blink = { open: 0, closed: 1, half: 0.52, happy: 0.105 }[eyes];
      let smile = resting ? 0.085 : 0.03;
      if (grin) smile = happy ? 0.91 : 0.52;
      if (cheering) smile = 0.76;
      const arch = happy ? 0.42 : grin ? 0.15 : 0.05;
      for (const side of ["L", "R"]) {
        const left = side === "L";
        approach("Blink." + side, blink, eyes === "closed" ? 0.013 : 0.028);
        approach("Smile." + side, smile * (left ? 1 : 0.89), left ? 0.097 : 0.128);
        approach("Arch." + side, arch * (left ? 0.78 : 1), 0.09);
      }
      const jaw = mouth === "open" ? 0.49 : happy && grin ? 0.29 : 0;
      approach("Wide", mouth === "open" && eyes === "open" ? 0.42 : 0, 0.066);
      approach("Jaw", cheering ? 0.67 : jaw, 0.084);
      approach("LipLift", cheering ? 0.67 : happy && grin ? 0.65 : 0, 0.109);
      approach("Concern", mouth === "open" && eyes === "closed" ? 0.44 : 0, 0.084);
      approach("Purse", resting ? 0.025 : 0, 0.11);
      approach("Focus", resting ? 0.12 : 0, 0.14);
    },
  };

  let trail, drop, lastSpeed;
  function reset() {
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
  const wheels = meshes.find((m) => m.material.name === "Skates - teal urethane");
  return { face, reset, advanceJacket, wheelGaps: wheels ? wheelProbe(wheels) : null };
}

// Number the four wheels on each skate by their bind-pose quadrant.
// On each frame, sample the terrain once per wheel at its lowest point
// along the local ground normal. The wheels are rigidly bound to the feet.
function wheelProbe(wheels) {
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
  const wheelIds = sides.map((side, i) => {
    point.fromBufferAttribute(position, i).sub(centers[side]);
    return 4 * side + (point.x > 0 ? 2 : 0) + (point.z > 0 ? 1 : 0);
  });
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
