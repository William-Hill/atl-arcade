// Serialized by Playwright. Keep imports inside the browser context.
export async function replayQuad({ skater, small, audit = false }) {
  const { loadSkaterModel } = await import("/src/render/skater-model.js");
  const { createSkaterView } = await import("/src/render/skater-view.js");
  const { createSkater, stepSkater } = await import("/src/sim/skate/skater.js");
  const { bodyFor, skateFor } = await import("/src/sim/skate/body.js");
  const { FLAT_GROUND } = await import("/src/sim/skate/controller.js");
  const { ANIM } = await import("/src/render/skater-anim.js");
  const { supportProbe } = await import("/scripts/stride/replay.js");
  const name = "dance_smoothquad";
  const load = () => loadSkaterModel(skater, null, { small, chase: true });
  const model = await load();
  const clip = model.animations.find((c) => c.name === name);
  const duration = clip.duration / ANIM.clipBeat;
  const vec = () => model.root.position.clone();
  const quat = () => model.root.quaternion.clone();
  const deg = 180 / Math.PI;
  const world = (joint) => joint.getWorldQuaternion(quat()).normalize();
  const short = (b) => b.name.replace(/^mixamorig[:_]?/, "");
  const bones = (m) => m.skinnedMesh.skeleton.bones.filter((b) => !/Hand.+[0-9]$/.test(b.name));
  const all = (m) => Object.fromEntries(bones(m).map((b) => [short(b), world(b).toArray()]));
  const rest = all(model);
  const parents = Object.fromEntries(bones(model).map((b) => [short(b), short(b.parent)]));
  // Signed angular velocities in the parent frame at both ends of each track.
  const velocity = (a, b, dt) => {
    const q = b.clone().multiply(a.clone().invert()).normalize();
    const v = vec().set(q.x, q.y, q.z);
    return v.setLength(((q.w < 0 ? -1 : 1) * 2 * Math.atan2(v.length(), Math.abs(q.w)) * deg) / dt);
  };
  const keys = clip.tracks
    .filter((t) => t.name.endsWith(".quaternion"))
    .map((track) => {
      const interp = track.createInterpolant();
      const q = (t) => quat().fromArray(interp.evaluate(t)).normalize();
      const dt = ANIM.clipBeat / 36;
      const t = clip.duration;
      const a = q(0),
        b = q(t);
      const vin = velocity(q(t - dt), b, dt),
        vout = velocity(a, q(dt), dt);
      return [
        track.name.split(".")[0].replace(/^mixamorig[:_]?/, ""),
        a.angleTo(b) * deg,
        vin.length(),
        vout.length(),
        vin.distanceTo(vout),
      ];
    });
  const controls =
    audit &&
    model.animations
      .filter((c) => c !== clip)
      .map((c) => [c.name, c.duration, c.tracks.map((t) => [t.name, Array.from(t.times), Array.from(t.values)])]);
  const cases = [];
  for (const bpm of [90, 115, 130])
    for (const push of [false, true]) {
      const player = await load();
      const view = createSkaterView({ footIk: !small, sampleGround: FLAT_GROUND.sampleGround });
      const bone = (n) => bones(player).find((j) => short(j) === n);
      const feet = ["Left", "Right"].map((side) => {
        const foot = bone(side + "Foot");
        const bind = world(foot).invert();
        const gap = supportProbe(player, foot);
        return () => {
          const forward = vec().set(1, 0, 0).applyQuaternion(world(foot).multiply(bind));
          return [
            gap(),
            Math.atan2(-forward.z, forward.x) * deg,
            Math.asin(forward.y) * deg,
            ...foot.getWorldPosition(vec()).toArray(),
          ];
        };
      });
      const pelvis = bone("Hips"),
        chest = bone("Spine2");
      const chestBind = world(chest).invert();
      const env = { skater, bpm, skate: skateFor(bodyFor(skater)), tricks: true };
      const step = Math.ceil(7200 / bpm);
      let state = { ...createSkater(null), speed: 10 };
      view.attachModel(player);
      view.respawn(state);
      const frames = [];
      for (let tick = -36; tick < step * 5 + 40; tick++) {
        const input = {
          push: (push && tick < 0) || (tick >= step && tick < 4 * step),
          style2: tick >= 0 && tick < step * 5 - 2,
          flick: tick === 0 ? { style2: "r" } : null,
        };
        state = stepSkater(state, input, 1 / 60, FLAT_GROUND, env);
        view.sync(state, 1 / 60, { time: (tick + 36) / 60, bpm });
        view.group.updateMatrixWorld(true);
        frames.push({
          tick,
          clip: view.clip,
          weight: view.weights[name] ?? 0,
          points: state.justStyled?.points,
          pos: state.position,
          feet: feet.map((f) => f()),
          hip: pelvis.getWorldPosition(vec()).z,
          tilt: vec().set(0, 0, -1).applyQuaternion(world(chest).multiply(chestBind)).y,
          turn: view.group.rotation.y,
          rot: audit && all(player),
        });
      }
      cases.push({ bpm, push, step, frames });
    }
  return { keys, duration, rest, parents, controls, cases };
}
