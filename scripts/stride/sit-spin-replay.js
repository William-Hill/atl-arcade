// Runs inside Playwright on the same flat 60 Hz controller replay as #618.
export async function replaySitSpin({ skater, small, audit = false }) {
  const { loadSkaterModel } = await import("/src/render/skater-model.js");
  const { createSkaterView } = await import("/src/render/skater-view.js");
  const { createSkater, stepSkater } = await import("/src/sim/skate/skater.js");
  const { bodyFor, skateFor } = await import("/src/sim/skate/body.js");
  const { FLAT_GROUND } = await import("/src/sim/skate/controller.js");

  const load = () => loadSkaterModel(skater, null, { small, chase: true });
  const model = await load();
  const vec = () => model.root.position.clone();
  const world = (b) => b.getWorldQuaternion(model.root.quaternion.clone()).normalize();
  const short = (b) => b.name.replace(/^mixamorig[:_]?/, "");
  const bones = (m) => m.skinnedMesh.skeleton.bones.filter((b) => !/Hand.+[0-9]$/.test(b.name));
  const rotations = (m) => Object.fromEntries(bones(m).map((b) => [short(b), world(b).toArray()]));
  const rest = rotations(model);
  const parents = Object.fromEntries(bones(model).map((b) => [short(b), short(b.parent)]));
  const tracks = audit && model.animations.filter(c => c.name !== "dance_sitspin")
    .map(c => [c.name, c.duration, c.tracks.map(t => [t.name, Array.from(t.times), Array.from(t.values)])]);

  const controls = audit && Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode(JSON.stringify(tracks)))), b => b.toString(16).padStart(2, "0")).join("");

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
    const points = front.concat(rear);
    const point = vec();
    const low = (points) => points.reduce((y, v) => Math.min(y, point.copy(v).applyMatrix4(foot.matrixWorld).y), Infinity);
    return (origin, turn) => {
      const gap = low(front), back = low(rear);
      const c = Math.cos(turn), s = Math.sin(turn);
      let inner = Infinity, outer = -Infinity;
      // Center the bottom 2 mm of the loaded contact patch in boot axes.
      const min = vec().setScalar(Infinity), max = vec().setScalar(-Infinity);
      const inv = world(foot).invert();
      for (const v of points) {
        point.copy(v).applyMatrix4(foot.matrixWorld);
        const side = (point.x - origin.x) * s + (point.z - origin.z) * c;
        inner = Math.min(inner, side);
        outer = Math.max(outer, side);
        if (point.y > Math.min(gap, back) + 0.002) continue;
        point.sub(origin).applyQuaternion(inv);
        min.min(point);
        max.max(point);
      }
      const center = min.lerp(max, 0.5).applyQuaternion(inv.invert());
      return { pivot: [center.x, center.z], front: gap, rear: back, inner, outer, stop: small ? null : low(stop) };
    };
  }

  const bind = Object.fromEntries(bones(model).map(b => [short(b), b.getWorldPosition(vec()).toArray()]));
  const cases = [];
  for (const bpm of [90, 115, 130]) for (const push of [false, true]) for (const mode of ["repeat", "tap", "jump"]) {
    const interrupt = mode === "jump";
    const player = await load();
    player.root.updateMatrixWorld(true);
    const view = createSkaterView({ footIk: !small, sampleGround: FLAT_GROUND.sampleGround });
    const bone = (n) => bones(player).find((j) => short(j) === n);
    const readLeft = probe(player, bone("LeftFoot"));
    const readRight = probe(player, bone("RightFoot"));
    const [pivot, raised] = skater === "nia" ? ["Right", "Left"] : ["Left", "Right"];
    const joints = ["Hips", pivot+"Foot", raised+"Foot", "LeftHand", "RightHand",
      pivot+"Leg", raised+"Leg", raised+"UpLeg"].map(bone);
    const env = { skater, bpm, skate: skateFor(bodyFor(skater)), tricks: true };
    const step = Math.ceil(3600 / bpm);
    const cut = interrupt ? Math.round(step * (push ? 0.65 : 0.45)) : mode === "tap" ? step : 3 * step;
    let state = { ...createSkater(null), speed: 10 };
    view.attachModel(player);
    view.respawn(state);
    const frames = [];
    for (let tick = -36; tick < cut + (interrupt ? 70 : 40); tick++) {
      state = stepSkater(state, {
        push: push && tick < 0,
        style2: tick >= 0 && tick < (mode === "tap" ? 1 : cut - (interrupt ? 0 : 2)),
        flick: tick === 0 ? { style2: "d" } : null,
        jump: interrupt && tick === cut,
      }, 1 / 60, FLAT_GROUND, env);
      view.sync(state, 1 / 60, { time: (tick + 36) / 60, bpm });
      view.group.updateMatrixWorld(true);
      const origin = vec().fromArray(state.position);
      const turn = view.group.rotation.y - state.yaw;
      const left = readLeft(origin, turn), right = readRight(origin, turn);
      const [support, free] = skater === "nia" ? [right, left] : [left, right];
      frames.push({
        tick, clip: view.clip, weight: view.weights.dance_sitspin ?? 0,
        points: state.justStyled?.points, turn,
        ground: state.state === "rolling", ...support, free: Math.min(free.front, free.rear),
        clearance: right.inner - left.outer, freeStop: free.stop,
        joints: joints.map(b => b.getWorldPosition(vec()).sub(origin).toArray()),
        rot: audit && rotations(player),
      });
    }
    cases.push({ mode, bpm, push, interrupt, step, cut, frames });
  }
  return { skater, bind, rest, parents, controls, cases };
}
