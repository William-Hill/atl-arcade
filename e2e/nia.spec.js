import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { treeTrunkRadius } from "../src/level/geo/trees.js";
import { SKATE } from "../src/sim/skate/constants.js";

test("Eastside follow camera clears the grove pine and keeps its heading after a slow Mute", async ({ page }, testInfo) => {
  test.setTimeout(180000);
  await page.goto("/?level=beltline-eastside&skater=nia&quality=high&look=pbr&run=free");
  await page.waitForFunction(() => window.__atl?.ready && __atl.level.props?.loaded && __atl.skaterModel.loaded, null, { timeout: 90000 });

  // Stop next to the pine from the Game Studio ride. Its trunk must clear
  // the skater's width along the sightline, even after the camera settles.
  const pine = { x: 349.54, z: -67.75, kind: "tree_tall", species: "pine", scale: 1.3 };
  const grove = await page.evaluate(async () => {
    __atl.capture.hold(15);
    __atl.resetSkater([348.25, 24.24, -67.28], -2.96213);
    await __atl.capture.step(30);
    return { feet: __atl.skater.position, camera: __atl.cameraPosition };
  });
  await page.screenshot({ path: testInfo.outputPath("grove.png") });
  const [x, , z] = grove.feet;
  const dx = grove.camera[0] - x;
  const dz = grove.camera[2] - z;
  const distance = Math.hypot(dx, dz);
  expect(distance).toBeGreaterThan(3);
  const clearance = Math.abs(dx * (pine.z - z) - dz * (pine.x - x)) / distance;
  expect.soft(clearance).toBeGreaterThan(treeTrunkRadius(pine) + SKATE.bodyRadius);

  const yaw = -2.97442;
  const result = await page.evaluate(async (yaw) => {
    __atl.runScript([
      { frames: 11, input: { push: true } }, { frames: 1, input: { jump: true } },
      { frames: 5 }, { frames: 18, input: { style1: true } }, { frames: 155 },
    ], { position: [297.6, 21.8, -58.6], yaw });
    const clips = new Set();
    let alignment = 1;
    for (let i = 0; i < 50; i++) {
      await __atl.capture.step();
      clips.add(__atl.skaterModel.clip);
      alignment = Math.min(alignment, Math.cos(__atl.skater.yaw - yaw), Math.cos(__atl.cameraState.yaw - yaw));
    }
    return { clips: [...clips], alignment, speed: __atl.skater.speed, camera: __atl.cameraPosition, feet: __atl.skater.position };
  }, yaw);
  await page.screenshot({ path: testInfo.outputPath("mute-stop.png") });
  expect(result.clips).toContain("air_mute");
  expect(result.speed).toBeLessThan(SKATE.stopSpeed);
  expect(result.alignment).toBeGreaterThan(0.99);
  const behind = (result.feet[0] - result.camera[0]) * Math.cos(yaw) - (result.feet[2] - result.camera[2]) * Math.sin(yaw);
  expect(behind).toBeGreaterThan(3);
});

test("Nia's cuffs relax at bind and the shared eyelet material leaves the hubs rigid", async ({ page }) => {
  await page.goto("/skater.html?skater=nia&look=pbr");
  const result = await page.evaluate(async () => {
    const { loadSkaterModel } = await import("/src/render/skater-model.js");
    const model = await loadSkaterModel("nia", null, { chase: true });
    model.controls.flexBoots();
    const joggers = model.skinnedMeshes.find((m) => m.material.name.includes("forest joggers"));
    const metal = model.skinnedMeshes.find((m) => m.material.name.includes("gold hubs"));
    const { position } = metal.geometry.attributes;
    let lowestMovingPoint = Infinity;
    for (const delta of metal.geometry.morphAttributes.position) {
      for (let i = 0; i < position.count; i++) {
        if (delta.getX(i) || delta.getY(i) || delta.getZ(i)) lowestMovingPoint = Math.min(lowestMovingPoint, position.getY(i));
      }
    }
    return { weights: joggers.morphTargetInfluences, lowestMovingPoint };
  });
  expect(result.weights).toHaveLength(8);
  for (const value of result.weights) expect(value).toBeCloseTo(0, 5);
  // Only eyelets above the skate hardware move.
  expect(result.lowestMovingPoint).toBeGreaterThan(0.13);
  expect(result.lowestMovingPoint).toBeLessThan(0.23);
});

test("phone Nia pushes on the compact rig without the desktop clothing controls", async ({ page }) => {
  test.setTimeout(90000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const downloads = [];
  page.on("response", (response) => {
    const path = new URL(response.url()).pathname;
    if (path.includes("/nia/") && path.endsWith(".glb")) downloads.push(path);
  });
  await page.goto("/?capture=1&level=greybox&skater=nia&quality=phone");
  await page.waitForFunction(() => window.__atl?.ready && (__atl.skaterModel.loaded || __atl.skaterModel.error));
  const result = await page.evaluate(async () => {
    __atl.capture.hold(30);
    __atl.runScript([{ frames: 90, input: { push: true } }]);
    await __atl.capture.step(20);
    const { small, clip, error } = __atl.skaterModel;
    return { small, clip, error };
  });
  expect(result).toEqual({ small: true, clip: "push", error: null });
  expect(downloads).toEqual(["/assets/skaters/nia/skater-1024.glb"]);
  expect(errors).toEqual([]);
});

test("desktop Nia flexes her cuffs and joggers with planted wheels through Eastside turns", async ({ page }) => {
  // The software renderer needs more than 2 minutes for the packages and
  // about 1 s for each of the 500 frames.
  test.setTimeout(1500000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const download = page.waitForResponse((r) => r.url().endsWith("/nia/hero/skater-transfer.glb"), { timeout: 90000 });
  await page.goto("/?capture=1&level=beltline-eastside&skater=nia&quality=high&look=pbr&skaters=0&pedrigs=0&traffic=0&crowd=0");
  const origin = JSON.parse(readFileSync(new URL("../assets/skaters/nia/hero/provenance.json", import.meta.url), "utf8"));
  expect(createHash("sha256").update(await (await download).body()).digest("hex")).toBe(origin.transfer_packaging.sha256);
  await page.waitForFunction(() => window.__atl?.ready && (__atl.skaterModel.loaded || __atl.skaterModel.error), null, { timeout: 90000 });
  expect(await page.evaluate(() => __atl.skaterModel.error)).toBeNull();

  const steps = [
    [60, {}], [110, { push: true }], [55, {}],
    [34, { steer: 0.68 }], [54, { steer: -0.8 }], [33, { steer: 0.8 }], [33, {}],
    [2, { style2: true }], [84, {}], [72, { push: true }], [2, { jump: true }], [6, {}], [32, { style1: true }], [50, {}],
  ];
  // All the packages of the ride must be in the scene before the panel list
  // below. She skates from the freedom package onto the corridor package.
  await page.waitForFunction(() => ["freedom", "corridor", "skatepark"].every((name) => __atl.level.zone3?.[name] === "ready"), null, { timeout: 400000 });
  await page.evaluate(async (steps) => {
    // Compare to the actual streamed panels as well as the collision
    // surface. The concrete at Freedom sits about 30 mm above the latter.
    const { heightNear, isPavement, triangleGrid, worldTriangles } = await import("/src/render/overlay-depth.js");
    const panels = [];
    __atl.scene.traverseVisible((mesh) => {
      if (mesh.isMesh && isPavement(mesh.name)) panels.push(triangleGrid([worldTriangles(mesh)]));
    });
    window.pavementHeight = (x, y, z) => {
      let top = y;
      for (const grid of panels) {
        const h = heightNear(grid, x, y, z);
        if (h !== null && h > top && h < y + 0.06) top = h;
      }
      return top;
    };
    __atl.capture.hold(30);
    __atl.runScript(steps.map(([frames, input]) => ({ frames, input })));
  }, steps);
  const count = Math.floor(steps.reduce((sum, [frames]) => sum + frames, 0) / 2);
  const samples = [];
  for (let i = 0; i < count; i++) {
    samples.push(await page.evaluate(async () => {
      await __atl.capture.step();
      const model = __atl.scene.getObjectByName("skater-facing");
      const meshes = [];
      model.traverse((m) => {
        if (m.isSkinnedMesh && !m.userData.outlineOf) meshes.push(m);
      });
      const wheels = meshes.find((m) => m.material.name.includes("honey urethane"));
      const jacket = meshes.find((m) => m.material.name.startsWith("Peach nylon"));
      const weight = (key) => jacket.morphTargetInfluences[jacket.morphTargetDictionary[key]];
      const hem = ["HemDrop", "HemTrail"].map(weight);
      const sleeves = ["Sleeve.L", "Sleeve.R"].map(weight);
      const joggers = meshes.find((m) => m.material.name.includes("forest joggers"));
      const folds = Object.fromEntries(Object.entries(joggers.morphTargetDictionary).map(
        ([name, index]) => [name, joggers.morphTargetInfluences[index]],
      ));
      const normals = joggers.geometry.morphAttributes.normal.length;
      const wheelShapes = wheels.morphTargetInfluences.length;
      const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
      wheels.material.onBeforeCompile(shader);
      const angles = shader.uniforms.wheelAngles.value.slice();
      // Check all wheel vertices against the level, independently of the
      // eight support points selected by the runtime.
      const p = wheels.position.clone();
      const gaps = [Infinity, Infinity];
      let lift = 0;
      const { position, skinIndex } = wheels.geometry.attributes;
      for (let v = 0; v < position.count; v++) {
        const side = wheels.skeleton.bones[skinIndex.getX(v)].name.includes("Left") ? 0 : 1;
        wheels.getVertexPosition(v, p).applyMatrix4(wheels.matrixWorld);
        const ground = __atl.level.sample(p.x, p.z, p.y + 0.3);
        if (!ground) continue;
        const surface = window.pavementHeight(p.x, ground.height, p.z);
        lift = Math.max(lift, surface - ground.height);
        gaps[side] = Math.min(gaps[side], p.y - surface);
      }
      const { clip, weights } = __atl.skaterModel;
      return { clip, weight: weights[clip], gaps, lift, angles, hem, sleeves, folds, normals, wheelShapes, state: __atl.skater.state };
    }));
    if (i === 65) await page.screenshot({ path: test.info().outputPath("push.png") });
  }
  // Hold Smooth Quad past three scoring windows and the 149-frame
  // authored loop. The action should keep playing across each repeat.
  const repeats = await page.evaluate(async () => {
    __atl.runScript([
      { frames: 20 }, { frames: 66, input: { push: true } },
      { frames: 2, input: { style2: true, flick: { style2: "r" } } },
      { frames: 240, input: { style2: true, push: true } },
    ]);
    await __atl.capture.step(44);
    const entry = __atl.skaterModel.weights;
    const times = [];
    for (let i = 0; i < 3; i++) {
      await __atl.capture.step(36);
      times.push({ time: __atl.skater.style?.time, weight: __atl.skaterModel.weights.dance_smoothquad });
    }
    const model = __atl.scene.getObjectByName("skater-facing");
    const ankles = ["LeftFoot", "RightFoot"].map((side) => model.getObjectByName("mixamorig" + side));
    const pose = () => {
      const origin = model.position.clone().fromArray(__atl.skater.position);
      return ankles.map((ankle) => ankle.getWorldPosition(ankle.position.clone()).sub(origin));
    };
    let previous = pose();
    let peak = 0;
    for (let i = 0; i < 6; i++) {
      await __atl.capture.step();
      const next = pose();
      peak = Math.max(peak, ...next.map((p, side) => p.distanceTo(previous[side])));
      previous = next;
    }
    __atl.capture.release();
    return { entry, times, peak };
  });
  expect(repeats.entry.push).toBeGreaterThan(0.9);
  expect(repeats.entry.dance_smoothquad).toBeGreaterThan(0);
  for (const { time, weight } of repeats.times) {
    expect(time).toBeCloseTo(1 / 60);
    expect(weight).toBe(1);
  }
  expect(repeats.peak).toBeLessThan(0.02);
  expect(errors).toEqual([]);
  expect([...new Set(samples.map((s) => s.clip))]).toEqual(expect.arrayContaining([
    "idle", "push", "coast", "carve_left", "carve_right", "land_stumble", "dance_crisscross",
  ]));
  expect(samples.every(({ hem: [drop, trail] }) => drop >= 0 && trail >= 0 && drop + trail <= 1)).toBe(true);
  expect(Math.max(...samples.map((s) => s.hem[1]))).toBeGreaterThan(0.15);
  expect(samples.every((s) => s.wheelShapes === 0)).toBe(true);
  expect(Math.max(...samples.map((s) => s.lift))).toBeGreaterThan(0.025);
  expect(samples.some((s) => s.clip === "push" && Math.abs(s.angles[0] - s.angles[1]) > 0.1)).toBe(true);
  for (const side of [0, 1]) {
    expect(samples.slice(0, 20).every((s) => s.angles[side] === 0)).toBe(true);
    expect(new Set(samples.filter((s) => s.state === "air").map((s) => s.angles[side])).size).toBeGreaterThan(5);
  }
  expect(samples[0].normals).toBe(8);
  for (const key of ["CuffPitch", "CuffSide", "AnkleFold", "KneeFold"]) {
    for (const side of ["L", "R"]) {
      const values = samples.map((s) => s.folds[key + "." + side]);
      expect(Math.min(...values)).toBeGreaterThanOrEqual(key.startsWith("Cuff") ? -1 : 0);
      expect(Math.max(...values)).toBeLessThanOrEqual(1);
      expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.05);
    }
    expect(samples.some(({ folds }) => Math.abs(folds[key + ".L"] - folds[key + ".R"]) > 0.05)).toBe(true);
  }
  for (const side of [0, 1]) {
    const folds = samples.map((s) => s.sleeves[side]);
    expect(Math.min(...folds)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...folds)).toBeLessThanOrEqual(1);
    expect(Math.max(...folds) - Math.min(...folds)).toBeGreaterThan(0.1);
  }
  expect(samples.some(({ sleeves: [l, r] }) => Math.abs(l - r) > 0.1)).toBe(true);
  const rolling = samples.filter((s) => s.state === "rolling");
  const glides = rolling.filter((s) => ["idle", "coast", "carve_left", "carve_right"].includes(s.clip) && s.weight === 1);
  expect(glides.length).toBeGreaterThan(50);
  const supportError = Math.max(...rolling.map((s) => Math.abs(Math.min(...s.gaps))));
  const glideError = Math.max(...glides.flatMap((s) => s.gaps.map(Math.abs)));
  console.log({ rolling: rolling.length, supportError, glides: glides.length, glideError });
  expect(supportError).toBeLessThan(0.005);
  expect(glideError).toBeLessThan(0.005);
});
