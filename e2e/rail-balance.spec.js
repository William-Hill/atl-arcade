import { expect, test } from "@playwright/test";

for (const name of ["nia", "marcus"]) {
  test(name + " balances in each grind and recovers from clean and stumble landings", async ({ page }) => {
    test.setTimeout(90000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/skater.html?skater=" + name);
    const { rows, landings, flicks, spins, impacts } = await page.evaluate(async (name) => {
      const { loadSkaterModel } = await import("/src/render/skater-model.js");
      const { createSkaterView } = await import("/src/render/skater-view.js");
      const { GRIND_CLIPS } = await import("/src/render/skater-anim.js");
      const { compactSkateHeight } = await import("/src/render/marcus-motion.js");
      const { SKATE } = await import("/src/sim/skate/constants.js");
      const rows = [];
      const landings = [];
      const flicks = [];
      const spins = [];
      const impacts = [];
      const floor = () => ({ height: 0, normal: [0, 1, 0] });
      for (const small of [false, true]) {
        const model = await loadSkaterModel(name, null, { small });
        const rail = { id: "bar", kind: "rail", radius: 0.025, total: 3 };
        const view = createSkaterView({ grindables: [rail], fxScale: 0, sampleGround: floor, footIk: !small });
        view.attachModel(model);
        const { skeleton, bindMatrix } = model.skinnedMesh;
        const bone = (part) => skeleton.bones.find((b) => b.name.endsWith(part));
        const position = (part) => bone(part).getWorldPosition(model.root.position.clone());
        for (const clip of GRIND_CLIPS) {
          const left = (name === "nia") !== (clip === "grind_royale");
          const side = left ? "Left" : "Right";
          const foot = bone(side + "Foot");
          const plate = foot.position.clone();
          if (small) {
            if (name === "nia") plate.fromArray(left ? [0.201, 0.073, 0.055] : [-0.198, 0.072, 0.055]);
            else plate.fromArray(left ? [0.217, 0.078, 0.020] : [-0.228, 0.076, 0.040]);
          } else if (name === "nia") plate.set(left ? 0.136 : -0.136, 0.04, 0.035);
          else plate.set(left ? 0.218 : -0.218, 0.059, 0.031);
          plate.applyMatrix4(bindMatrix).applyMatrix4(skeleton.boneInverses[skeleton.bones.indexOf(foot)]);
          if (name === "marcus" && clip === "grind_frontside") {
            const spin = {
              state: "rolling", position: [0, 0, 0], velocity: [6, 0, 0], yaw: 0, tick: 0, speed: 6,
              style: { clip: "dance_spin", time: 0.3, duration: 0.6 },
            };
            view.respawn(spin);
            view.sync(spin);
            const start = view.group.rotation.y;
            for (let tick = 1; tick <= 8; tick++) {
              view.sync({
                ...spin, style: null, tick, state: "grind", position: [tick / 10, 0, 0],
                grind: { id: rail.id, balance: 0, time: (tick - 1) / 60, s: tick / 10, direction: 1 },
                trick: { clip },
              }, tick <= 2 ? 0 : 1 / 60);
            }
            const point = foot.localToWorld(plate.clone());
            spins.push({ small, start, yaw: view.group.rotation.y, error: Math.hypot(point.y, point.z) });
          }
          const pose = (balance) => {
            const state = {
              state: "grind", position: [0, 0, 0], yaw: 0, tick: 60, speed: 6, velocity: [6, 0, 0],
              grind: { id: rail.id, balance, time: 1 }, trick: { clip },
            };
            view.respawn(state);
            view.sync(state);
            const hip = position("Hips");
            return {
              hip, foot: position(side + "Foot"), plate: plate.clone().applyMatrix4(foot.matrixWorld),
              chest: position("Spine2").sub(hip), hand: position(side + "Hand").sub(hip),
            };
          };
          const neutral = pose(0);
          for (const sign of [-1, 1]) {
            const p = pose(sign * 0.9);
            rows.push({
              clip, small, sign, shift: sign * (p.hip.z - neutral.hip.z),
              chest: sign * (p.chest.z - neutral.chest.z), hand: p.hand.distanceTo(neutral.hand),
              drift: p.foot.distanceTo(neutral.foot), error: Math.hypot(p.plate.y, p.plate.z),
            });
          }
        }
        // The touch stance resolves eight ticks after the Frontside snap.
        // Compare the lifting ankle relative to the moving skater.
        const ankle = name === "nia" ? "RightFoot" : "LeftFoot";
        const approach = { state: "air", position: [0, 0, 0], velocity: [6, 0, 0], yaw: 0, speed: 6, tick: 0 };
        view.respawn(approach);
        let before;
        for (let tick = 1; tick <= 9; tick++) {
          view.sync({
            ...approach, tick, state: "grind", position: [tick / 10, 0, 0],
            grind: { id: rail.id, balance: 0, time: (tick - 1) / 60, s: tick / 10, direction: 1 },
            trick: { clip: tick < 9 ? "grind_frontside" : "grind_makio" },
          });
          if (tick === 8) before = position(ankle).sub(view.group.position);
        }
        flicks.push({ small, displacement: position(ankle).sub(view.group.position).distanceTo(before) });
        const compactHeight = small ? compactSkateHeight(model.skinnedMeshes) : null;
        for (const result of ["clean", "stumble"]) {
          const air = {
            state: "air", airFrom: "grind", position: [0, 0.8, 0], velocity: [6, -4, 0],
            yaw: 0, speed: 6, tick: 0,
          };
          view.respawn(air);
          for (let tick = 1; tick < 12; tick++) {
            view.sync({ ...air, tick, position: [tick / 10, (12 - tick) / 15, 0] });
          }
          const prepared = view.weights.land;
          const impact = {
            state: "rolling", position: [1.2, 0, 0], velocity: [6, 0, 0],
            yaw: 0, speed: 6, tick: 12, landing: { result },
          };
          view.sync(impact);
          view.group.updateMatrixWorld(true);
          const gap = small ? compactHeight() : Math.min(...model.controls.wheelGaps(floor, [0, 1, 0]));
          const clip = view.clip;
          let recovery = 0;
          while (view.clip === clip && recovery < 40) {
            recovery++;
            view.sync({ ...impact, tick: 12 + recovery });
          }
          landings.push({ result, small, prepared, gap, clip, recovery });
        }
        if (name !== "marcus") continue;

        const roll = { state: "rolling", yaw: 0, speed: 6, position: [0, 0, 0], velocity: [6, 0, 0], tick: 0 };
        function drop(landFall, result, interrupt = false) {
          // Sample the descent from the apex. A held grab produces the
          // stumble, but the landing result only exists at contact.
          const air = (tick) => {
            const seconds = -tick / 60;
            return {
              ...roll, state: "air", tick, trick: result === "stumble" ? { clip: "air_mute" } : null,
              position: [tick / 10, landFall * seconds - 0.5 * SKATE.gravity * seconds ** 2, 0],
              velocity: [6, SKATE.gravity * seconds - landFall, 0],
            };
          };
          const start = -Math.floor(60 * landFall / SKATE.gravity);
          view.respawn(air(start));
          for (let t = start; t < 0; t++) view.sync(air(t));
          const prepared = view.weights.land ?? 0;
          const hitStop = landFall >= 9 ? 5 : 0;
          let minHip = Infinity;
          let gap = 0;
          for (let tick = 0; tick < 40; tick++) {
            const dt = tick < hitStop ? 0 : 1 / 60;
            view.sync({ ...roll, tick, landFall, landing: tick === 0 ? { result } : null }, dt);
            if (view.clip === "coast") return { prepared, gap, minHip, recovery: tick - hitStop };
            view.group.updateMatrixWorld(true);
            const height = small ? compactHeight() : Math.min(...model.controls.wheelGaps(floor, [0, 1, 0]));
            gap = Math.max(gap, Math.abs(height));
            minHip = Math.min(minHip, position("Hips").y);
            if (interrupt && tick === 11) {
              view.sync({ ...roll, tick: 12, state: "air", velocity: [6, 5, 0] });
              const jump = view.clip;
              view.respawn(roll);
              return { jump, weights: view.weights };
            }
          }
          throw Error("Landing never released");
        }
        impacts.push({
          small, hop: drop(2.5, "clean"), hard: drop(9, "clean"),
          stumble: drop(9, "stumble"), cut: drop(9, "clean", true),
        });
      }
      return { rows, landings, flicks, spins, impacts };
    }, name);
    expect(rows).toHaveLength(20);
    for (const row of rows) {
      expect(row.shift).toBeGreaterThan(0.07);
      expect(row.chest).toBeLessThan(0);
      expect(row.hand).toBeGreaterThan(0.01);
      expect(row.drift).toBeLessThan(0.002);
      expect(row.error, JSON.stringify(row)).toBeLessThan(0.002);
    }
    for (const spin of spins) {
      expect(spin.start).toBeCloseTo(Math.PI);
      expect(spin.error, JSON.stringify(spin)).toBeLessThan(0.002);
      expect(spin.yaw).toBeCloseTo(0);
    }
    for (const flick of flicks) {
      expect(flick.displacement, JSON.stringify(flick)).toBeLessThan(0.04);
    }
    expect(landings).toHaveLength(4);
    for (const landing of landings) {
      const clean = landing.result === "clean";
      expect(landing.prepared).toBeGreaterThan(0.9);
      expect(landing.clip).toBe(clean ? "land" : "land_stumble");
      expect(Math.abs(landing.gap), JSON.stringify(landing)).toBeLessThan(0.003);
      // First coast tick at 60 Hz, measured with the original clip locks.
      expect(landing.recovery).toBe(clean ? 20 : 26);
    }
    if (name === "marcus") expect(impacts).toHaveLength(2);
    for (const { hop, hard, stumble, cut } of impacts) {
      for (const contact of [hop, hard, stumble]) {
        expect(contact.prepared).toBeGreaterThan(0.9);
        expect(contact.gap).toBeLessThan(0.003);
      }
      expect(hop.minHip - hard.minHip).toBeGreaterThan(0.08);
      // A hard clean landing plays `land_hard` (#107): the hand goes to the
      // ground, so its hips are the lowest. The stumble stays the longer one.
      expect(hard.minHip).toBeLessThan(stumble.minHip);
      expect(stumble.minHip).toBeLessThan(hop.minHip);
      expect(hard.recovery - hop.recovery).toBeGreaterThan(8);
      expect(stumble.recovery).toBeGreaterThan(hard.recovery);
      expect(cut).toEqual({ jump: "jump", weights: { coast: 1 } });
    }
    expect(errors).toEqual([]);
  });
}

test("a held grab stumbles on either simulation tick of a 30 fps frame", async ({ page }) => {
  test.setTimeout(90000);
  await page.goto("/?level=greybox&skater=marcus&capture=1&hitstop=0&intro=0&mute=1");
  await page.waitForFunction(() => window.__atl?.ready && __atl.skaterModel.loaded);
  const clips = await page.evaluate(async () => {
    __atl.capture.hold(30);
    const results = [];
    for (const delay of [2, 3]) {
      __atl.runScript([
        { frames: delay, input: {} },
        { frames: 1, input: { jump: true } },
        { frames: 8, input: {} },
        { frames: 30, input: { style1: true } },
      ]);
      await __atl.capture.step(18);
      results.push(__atl.skaterModel.clip);
    }
    return results;
  });
  expect(clips).toEqual(["land_stumble", "land_stumble"]);
});
