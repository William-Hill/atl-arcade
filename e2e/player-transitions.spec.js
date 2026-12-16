import { expect, test } from "@playwright/test";

// Run the player mixer with the same stepped flat-ground setup as the
// Swag Surf replay. Check actual wheel vertices even on the compact rig.
for (const skater of ["nia", "marcus"]) for (const small of [false, true]) {
  test(`${skater} ${small ? "compact" : "desktop"} recovers from a spin and a held grab`, async ({ page }) => {
    await page.route("**/blank.html", route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await page.goto("/blank.html");
    const { turns, grabs, carve, glance } = await page.evaluate(async ({ skater, small }) => {
      const { loadSkaterModel } = await import("/src/render/skater-model.js");
      const { createSkaterView } = await import("/src/render/skater-view.js");
      const { FLAT_GROUND } = await import("/src/sim/skate/controller.js");
      const { bodyFor, skateFor } = await import("/src/sim/skate/body.js");
      const { createSkater, stepSkater } = await import("/src/sim/skate/skater.js");
      const { supportProbe } = await import("/scripts/stride/replay.js");
      const model = await loadSkaterModel(skater, null, { small, chase: true });
      const view = createSkaterView({ footIk: !small, sampleGround: FLAT_GROUND.sampleGround });
      view.attachModel(model);
      const gaps = ["LeftFoot", "RightFoot"].map(name =>
        supportProbe(model, model.skinnedMesh.skeleton.bones.find(b => b.name.endsWith(name))));
      const wrists = ["LeftHand", "RightHand"].map(name =>
        model.skinnedMesh.skeleton.bones.find(b => b.name.endsWith(name)));
      const env = { skater, bpm: 100, skate: skateFor(bodyFor(skater)), tricks: true };
      function ride(button, direction) {
        const spin = button === "style2";
        const carve = button === "steer";
        const start = spin ? 0 : 8;
        let s = { ...createSkater(null), speed: 10 };
        view.respawn(s);
        const frames = [];
        let previous;
        for (let t = -36; t < 55; t++) {
          const input = {
            jump: !carve && t === (spin ? 17 : 0),
            [button]: carve ? (t >= 0 ? -1 : 0) : t >= start && t < (spin ? 17 : 40),
            flick: !carve && t === start ? { [button]: direction } : null,
          };
          s = stepSkater(s, input, 1 / 60, FLAT_GROUND, env);
          view.sync(s, 1 / 60, { time: (t + 36) / 60, bpm: env.bpm });
          view.group.updateMatrixWorld(true);
          if (t < 0) continue;
          const hands = wrists.map(w => w.getWorldPosition(view.group.position.clone()).sub(view.group.position));
          frames.push({
            handStep: previous ? Math.max(...hands.map((v, i) => v.distanceTo(previous[i]))) : 0,
            clip: view.clip, turn: view.group.rotation.y - s.yaw,
            support: Math.min(...gaps.map(read => read())), prep: view.weights.land ?? 0,
          });
          previous = hands;
        }
        return frames;
      }
      // Compare the actual player head keys. Preserve the glance at the
      // midpoint and bring it back to neutral on both rigs.
      let glance;
      if (skater === "marcus") {
        const manual = model.animations.find(clip => clip.name === "manual");
        const head = manual.tracks.find(track => track.name.endsWith("Head.quaternion"));
        const sample = head.createInterpolant();
        const rotation = time => view.group.quaternion.clone().fromArray(sample.evaluate(time)).normalize();
        glance = [0.5, 1].map(t => rotation(0).angleTo(rotation(t)));
      }
      return {
        glance,
        carve: ride("steer"),
        turns: ["l", "d"].map(dir => ride("style2", dir)),
        grabs: ["u", "n", "l", "r", "d"].map(dir => ride("style1", dir)),
      };
    }, { skater, small });
    if (skater === "marcus") {
      expect(glance[0]).toBeCloseTo(7 * Math.PI / 180, 3);
      expect(glance[1]).toBeLessThan(0.001);
    }
    expect(carve.at(-1).clip).toBe("carve_right");
    expect(Math.max(...carve.map(f => Math.abs(f.support)))).toBeLessThan(0.01);
    for (const frames of turns) {
      expect(frames[16].turn).toBeCloseTo(16 * Math.PI / 18);
      expect(frames[17].clip).toBe("jump");
      for (let i = 17; i <= 36; i++) {
        expect(frames[i].handStep).toBeLessThan(0.26);
        const step = frames[i].turn - frames[i - 1].turn;
        expect(Math.abs(Math.atan2(Math.sin(step), Math.cos(step)))).toBeLessThan(0.18);
      }
      expect(frames[36].turn).toBeCloseTo(0);
    }
    for (const frames of grabs) {
      const impact = frames.findIndex(f => f.clip === "land_stumble");
      expect(impact).toBeGreaterThan(20);
      expect(frames[impact - 1].clip).toMatch(/^air_/);
      expect(frames[impact - 1].prep).toBeGreaterThan(0.8);
      expect(Math.abs(frames[impact].support)).toBeLessThan(0.01);
    }
  });
}
