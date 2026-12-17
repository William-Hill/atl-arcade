// Runs inside Playwright on the same flat 60 Hz controller replay as #618.
export async function replayToeSpin({ skater, small, audit = false }) {
  const { loadSkaterModel } = await import("/src/render/skater-model.js");
  const { createSkaterView } = await import("/src/render/skater-view.js");
  const { createSkater, stepSkater } = await import("/src/sim/skate/skater.js");
  const { bodyFor, skateFor } = await import("/src/sim/skate/body.js");
  const { FLAT_GROUND } = await import("/src/sim/skate/controller.js");
  const { supportProbe } = await import("/scripts/stride/replay.js");
  const load = () => loadSkaterModel(skater, null, { small, chase: true });
  const model = await load();
  const vec = () => model.root.position.clone();
  const world = (b) => b.getWorldQuaternion(model.root.quaternion.clone()).normalize();
  const short = (b) => b.name.replace(/^mixamorig[:_]?/, "");
  const bones = (m) => m.skinnedMesh.skeleton.bones.filter((b) => !/Hand.+[0-9]$/.test(b.name));
  const rotations = (m) => Object.fromEntries(bones(m).map((b) => [short(b), world(b).toArray()]));
  const rest = rotations(model);
  const parents = Object.fromEntries(bones(model).map((b) => [short(b), short(b.parent)]));
  const controls = audit && model.animations.filter(c => c.name !== "dance_spin")
    .map(c => [c.name, c.duration, c.tracks.map(t => [t.name, Array.from(t.times), Array.from(t.values)])]);

  // Sample the geometry independently of the authored ankle targets.
  // Split at the arch in bind space, before the skate turns.
  function probe(player, foot) {
    const front = [], rear = [], stop = [];
    const ankle = foot.getWorldPosition(vec());
    for (const mesh of player.skinnedMeshes) {
      const rubber = mesh.material.name.includes("stop");
      if (!small && !rubber && !mesh.material.name.includes("urethane")) continue;
      const index = mesh.skeleton.bones.indexOf(foot);
      if (index < 0) continue;
      const transform = mesh.skeleton.boneInverses[index].clone().multiply(mesh.bindMatrix);
      const { position, skinWeight, skinIndex } = mesh.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        if (skinWeight.getX(i) !== 1 || skinIndex.getX(i) !== index) continue;
        const point = vec().fromBufferAttribute(position, i).applyMatrix4(transform);
        const bind = point.clone().applyMatrix4(foot.matrixWorld);
        if (bind.y > 0.06) continue;
        (rubber ? stop : bind.x - ankle.x > 0.05 ? front : rear).push(point);
      }
    }
    if (!front.length || !rear.length || (!small && !stop.length)) throw Error("Missing contact geometry");
    const point = vec();
    const low = (points) => points.reduce((y, v) => Math.min(y, point.copy(v).applyMatrix4(foot.matrixWorld).y), Infinity);
    return (origin) => {
      const gap = low(front);
      // Center the bottom 2 mm of the front contact patch in boot axes.
      const min = vec().setScalar(Infinity), max = vec().setScalar(-Infinity);
      const inv = world(foot).invert();
      for (const v of front) {
        point.copy(v).applyMatrix4(foot.matrixWorld);
        if (point.y > gap + 0.002) continue;
        point.sub(origin).applyQuaternion(inv);
        min.min(point);
        max.max(point);
      }
      const center = min.lerp(max, 0.5).applyQuaternion(inv.invert());
      return { pivot: [center.x, center.z], front: gap, rear: low(rear), stop: small ? null : low(stop) };
    };
  }

  const cases = [];
  for (const bpm of [90, 115, 130]) for (const push of [false, true]) for (const interrupt of [false, true]) {
    const player = await load();
    player.root.updateMatrixWorld(true);
    const view = createSkaterView({ footIk: !small, sampleGround: FLAT_GROUND.sampleGround });
    const bone = (n) => bones(player).find((j) => short(j) === n);
    const support = probe(player, bone("LeftFoot"));
    const free = supportProbe(player, bone("RightFoot"));
    const joints = ["Hips", "LeftFoot", "RightFoot", "LeftHand", "RightHand"].map(bone);
    const env = { skater, bpm, skate: skateFor(bodyFor(skater)), tricks: true };
    const step = Math.ceil(3600 / bpm);
    const cut = interrupt ? Math.round(step * (push ? 0.65 : 0.45)) : 3 * step;
    let state = { ...createSkater(null), speed: 10 };
    view.attachModel(player);
    view.respawn(state);
    const frames = [];
    for (let tick = -36; tick < cut + (interrupt ? 70 : 40); tick++) {
      state = stepSkater(state, {
        push: push && tick < 0,
        style2: tick >= 0 && tick < cut - (interrupt ? 0 : 2),
        flick: tick === 0 ? { style2: "l" } : null,
        jump: interrupt && tick === cut,
      }, 1 / 60, FLAT_GROUND, env);
      view.sync(state, 1 / 60, { time: (tick + 36) / 60, bpm });
      view.group.updateMatrixWorld(true);
      const origin = vec().fromArray(state.position);
      frames.push({
        tick, clip: view.clip, weight: view.weights.dance_spin ?? 0,
        points: state.justStyled?.points, turn: view.group.rotation.y - state.yaw,
        ground: state.state === "rolling", ...support(origin), free: free(),
        joints: joints.map(b => b.getWorldPosition(vec()).sub(origin).toArray()),
        rot: audit && rotations(player),
      });
    }
    cases.push({ bpm, push, interrupt, step, cut, frames });
  }
  return { rest, parents, controls, cases };
}
