// Full southbound phone residency check, based on the project's Nia
// continuity route. The held clock stresses streaming, not frame pacing.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import baseline from "../reports/eastside-baseline/replay.json" with { type: "json" };
import { createLevelEnv } from "../src/level/ground.js";
import { followLineScript } from "../src/playtest/trail-script.js";
import { bodyFor, skateFor } from "../src/sim/skate/body.js";
import { level } from "./zones/eastside-zone-6/geometry.mjs";

const env = createLevelEnv(level);
const {
  position: [x, , z],
  yaw,
} = baseline.rides.south.start;
const start = { position: [x, env.sampleGround(x, z).height, z], yaw };
const meters = baseline.markers.at(-1).distance - 0.1;
const { script, state } = followLineScript(baseline.trail, start, env, {
  meters,
  frames: 18000,
  finishPushStrokes: true,
  k: skateFor(bodyFor("nia")),
});
const ticks = script.reduce((n, r) => n + r.frames, 0);
const root = process.env.RESIDENCY_OUT ?? "reports/residency";
mkdirSync(root, { recursive: true });
const params =
  "?level=beltline&quality=phone&look=pbr&run=free&seed=123&npcseed=1&skater=nia&intro=0&buildin=0&teach=0&governor=0&facts=offline&date=06-21&time=12&weather=clear&mute=1&residency=1";
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  const p = await browser.newPage({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error" || /prewarming failed/.test(m.text())) errors.push(m.text().slice(-600));
  });
  await p.goto((process.env.DETAIL_URL ?? "http://127.0.0.1:5481/") + params);
  await p.waitForFunction(
    () => window.__atl?.ready && __atl.frames > 40 && __atl.skaterModel.loaded && __atl.level.props.loaded,
  );
  await p.evaluate(({ position, yaw }) => __atl.resetSkater(position, yaw), start);
  await p.waitForFunction(() => performance.getEntriesByName("atl:eastside-zone-1-art").length > 0);
  await p.waitForTimeout(1800);
  const result = await p.evaluate(
    async ({ start, script, ticks }) => {
      const a = __atl,
        samples = [];
      a.capture.hold(12);
      const ride = a.runScript(script, start);
      for (let i = 0; i <= Math.ceil(ticks / 5); i++) {
        await a.capture.step(1);
        const r = a.residency,
          t = a.textureMemory;
        samples.push([
          a.skater.tick,
          ...a.skater.position.map((x) => +x.toFixed(2)),
          t.MB,
          r.unique,
          r.queued,
          r.pending,
          a.rendererInfo.calls, a.rendererInfo.triangles,
        ]);
      }
      const end = await ride;
      a.capture.release();
      return { samples, peak: Math.max(...samples.map((r) => r[4])), end: end.position, stats: end.stats };
    },
    { start, script, ticks },
  );
  await p.waitForTimeout(1600);
  const settled = await p.evaluate(() => {
    const a = __atl;
    const packages = [];
    a.scene.traverse((o) => {
      if (o.userData.activationId) packages.push(o.userData.activationId);
    });
    return {
      mb: a.textureMemory.MB,
      manager: a.residency,
      packages,
      failed: a.level.landmarks.failed,
      zones: [2, 3, 4, 5, 6, 7].map((n) => a.level["zone" + n]),
    };
  });
  const evidence = {
    params,
    meters,
    ticks,
    start,
    expected: state.position,
    columns: ["tick", "x", "y", "z", "MiB", "unique", "queued", "pending", "calls", "triangles"],
    ...result,
    settled,
    errors,
  };
  assert.ok(result.samples.every((r) => r.length === evidence.columns.length));
  writeFileSync(root + "/continuous.json", JSON.stringify(evidence) + "\n");
  console.log({
    meters,
    ticks,
    peak: result.peak,
    end: result.end,
    stats: result.stats,
    expected: state.position,
    settled: settled.mb,
    packages: settled.packages.length,
    manager: settled.manager,
    errors,
  });
  assert.equal(settled.failed, 0);
  assert.ok(!settled.zones.some((z) => Object.values(z ?? {}).includes("failed")));
  assert.equal(settled.manager.errors, 0);
  assert.ok(result.peak < 400 && settled.mb < 400);
  assert.ok(Math.hypot(...state.position.map((v, i) => v - result.end[i])) < 0.3);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
