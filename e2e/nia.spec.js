import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

test("desktop Nia rides the Eastside with a moving hem and planted wheels through turns", async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const download = page.waitForResponse((r) => r.url().endsWith("/nia/hero/skater.glb"), { timeout: 90000 });
  await page.goto("/?capture=1&level=beltline-eastside&skater=nia&quality=high&skaters=0&pedrigs=0&traffic=0&crowd=0");
  const origin = JSON.parse(readFileSync(new URL("../assets/skaters/nia/hero/provenance.json", import.meta.url), "utf8"));
  expect(createHash("sha256").update(await (await download).body()).digest("hex")).toBe(origin.candidate_sha256);
  await page.waitForFunction(() => window.__atl?.ready && (__atl.skaterModel.loaded || __atl.skaterModel.error), null, { timeout: 90000 });
  expect(await page.evaluate(() => __atl.skaterModel.error)).toBeNull();

  const steps = [
    [60, {}], [110, { push: true }], [55, {}],
    [34, { steer: 0.68 }], [54, { steer: -0.8 }], [33, { steer: 0.8 }], [33, {}],
    [2, { style2: true }], [84, {}], [72, { push: true }], [2, { jump: true }], [6, {}], [32, { style1: true }], [50, {}],
  ];
  await page.evaluate((steps) => {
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
      const hem = ["HemDrop", "HemTrail"].map((key) => jacket.morphTargetInfluences[jacket.morphTargetDictionary[key]]);
      // Check all wheel vertices against the level, independently of the
      // eight support points selected by the runtime.
      const p = wheels.position.clone();
      const gaps = [Infinity, Infinity];
      const { position, skinIndex } = wheels.geometry.attributes;
      for (let v = 0; v < position.count; v++) {
        const side = wheels.skeleton.bones[skinIndex.getX(v)].name.includes("Left") ? 0 : 1;
        wheels.getVertexPosition(v, p).applyMatrix4(wheels.matrixWorld);
        const ground = __atl.level.sample(p.x, p.z, p.y + 0.3);
        if (ground) gaps[side] = Math.min(gaps[side], p.y - ground.height);
      }
      const { clip, weights } = __atl.skaterModel;
      return { clip, weight: weights[clip], gaps, hem, state: __atl.skater.state };
    }));
    if (i === 65) await page.screenshot({ path: test.info().outputPath("push.png") });
  }
  await page.evaluate(() => __atl.capture.release());
  expect(errors).toEqual([]);
  expect([...new Set(samples.map((s) => s.clip))]).toEqual(expect.arrayContaining([
    "idle", "push", "coast", "carve_left", "carve_right", "land_stumble", "dance_crisscross",
  ]));
  expect(samples.every(({ hem: [drop, trail] }) => drop >= 0 && trail >= 0 && drop + trail <= 1)).toBe(true);
  expect(Math.max(...samples.map((s) => s.hem[1]))).toBeGreaterThan(0.15);
  const rolling = samples.filter((s) => s.state === "rolling");
  const glides = rolling.filter((s) => ["idle", "coast", "carve_left", "carve_right"].includes(s.clip) && s.weight === 1);
  expect(glides.length).toBeGreaterThan(50);
  const supportError = Math.max(...rolling.map((s) => Math.abs(Math.min(...s.gaps))));
  const glideError = Math.max(...glides.flatMap((s) => s.gaps.map(Math.abs)));
  console.log({ rolling: rolling.length, supportError, glides: glides.length, glideError });
  expect(supportError).toBeLessThan(0.005);
  expect(glideError).toBeLessThan(0.005);
});
