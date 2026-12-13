import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sidewalkLayout } from "../../src/level/geo/curbs.js";
import { projectOnLine } from "../../src/playtest/trail-script.js";
import { level } from "./geometry.mjs";
import { launchBrowser, openCapture, startRide, stepRide, viewport } from "./capture-session.mjs";
import { plans } from "./routes.mjs";

const [reportDir, filmDir] = process.argv.slice(2);
if (!reportDir) throw new Error("Usage: node scripts/zone7/verify.mjs <report-dir> [film-frames-dir]");
mkdirSync(reportDir, { recursive: true });
if (filmDir) mkdirSync(filmDir, { recursive: true });
const browser = await launchBrowser();
const qa = { browser: browser.version(), viewport, rides: {} };

async function finishLoading(page) {
  await page.waitForFunction(() => {
    const statuses = Object.values(__atl.level.zone7 ?? {});
    return !statuses.includes("loading");
  }, null, { polling: 50 });
  assert.ok(!Object.values(await page.evaluate(() => __atl.level.zone7 ?? {})).includes("failed"));
}

async function ride(page, route, { frameStep = 8, shot = () => {} } = {}) {
  await startRide(page, route.script, route.spawn, route.speed);
  const samples = [await stepRide(page, 1)];
  await finishLoading(page);
  await shot(1, samples[0]);
  for (let i = 1; i < route.frames;) {
    const step = Math.min(frameStep, route.frames - i);
    i += step;
    const sample = await stepRide(page, step);
    samples.push(sample);
    await shot(i, sample);
  }
  const end = samples.at(-1);
  const endError = Math.hypot(...end.position.map((coord, i) => coord - route.expected[i]));
  assert.ok(endError < 0.01, `Browser endpoint differs by ${endError} m`);
  const stats = await page.evaluate(() => __atl.skater.stats);
  assert.equal(stats.falls, 0);
  assert.equal(stats.respawns, 0);
  const surfaces = Object.groupBy(samples, ({ ground }) => ground ?? "air");
  const offTrack = Math.max(...samples.map(({ position: [x, , z] }) => projectOnLine(route.line, x, z).d));
  assert.ok(offTrack <= 1.65, `Left mapped approach by ${offTrack} m`);
  return { samples, end: end.position, stats, endError, offTrack,
    surfaces: Object.fromEntries(Object.entries(surfaces).map(([id, hits]) => [id, hits.length])) };
}

async function walkProbe(page) {
  const probes = new Set(["trail-join", "w742982436", "w1386521196"]);
  const ramps = [...sidewalkLayout(level)].flatMap(([, { ramps }]) => ramps.filter(r => probes.has(r.source)));
  assert.equal(ramps.length, 8);
  const points = ramps.map(({ a, b }) => [0.12, 0.62, 0.96].map(t => a.map((v, i) => v + (b[i] - v) * t)));
  const heights = await page.evaluate(points => points.map(ramp => ramp.map(([x, z]) => __atl.level.sample(x, z))), points);
  for (const samples of heights) {
    assert.ok(samples[0].height - samples[2].height > 0.035);
    assert.ok(samples[0].height - samples[2].height < 0.16);
  }
  const landing = await page.evaluate(() => __atl.level.sample(-98.24, 807.16));
  assert.equal(landing.id, "zone7-krog-west-landing");
  return { points, ramps: ramps.map((ramp, i) => ({ id: ramp.id, source: ramp.source, samples: heights[i] })), landing };
}

async function overview(page, name, pose, readyChunk) {
  await page.evaluate(coords => {
    __atl.renderPaused = false;
    __atl.setFixedCamera(...coords);
  }, pose);
  await stepRide(page, 2);
  if (readyChunk) {
    await finishLoading(page);
    assert.equal(await page.evaluate(chunk => __atl.level.zone7[chunk], readyChunk), "ready");
  }
  await stepRide(page, 3);
  await page.screenshot({ path: join(reportDir, name + ".jpg"), quality: 92 });
}

try {
  const { page, errors } = await openCapture(browser);
  qa.boot = await page.evaluate(() => ({
    look: __atl.look, skater: __atl.skaterModel.name, gpu: __atl.gpu,
    packages: __atl.level.zone7, originalLandmarkModels: __atl.level.landmarks.towers,
  }));
  assert.equal(qa.boot.look, "pbr");
  assert.equal(qa.boot.skater, "nia");
  assert.deepEqual(new Set(Object.values(qa.boot.packages)), new Set(["idle"]));
  qa.probes = await walkProbe(page);

  for (const name of ["seamToKrog", "crossingMarketSouth", "marketCanopy", "krogToSouthTrail", "studioplex", "auburn", "euclid"]) {
    const route = plans[name]();
    const { samples, ...result } = await ride(page, route, { frameStep: 10 });
    await page.screenshot({ path: join(reportDir, name + ".jpg"), quality: 92 });
    qa.rides[name] = { ...result, meters: route.station, start: route.spawn, startSpeed: route.speed,
      frames: route.frames, input: route.script, packageStates: await page.evaluate(() => __atl.level.zone7) };
    console.log(name, JSON.stringify({ end: result.end, meters: route.station, offTrack: result.offTrack, respawns: result.stats.respawns }));
  }
  assert.ok(qa.rides.crossingMarketSouth.surfaces.w742982445 > 0);
  assert.ok(qa.rides.crossingMarketSouth.surfaces.w742982435 > 0);
  assert.ok(qa.rides.marketCanopy.surfaces["zone7-market-forecourt"] > 0);
  assert.ok(qa.rides.studioplex.surfaces.w1396654868 > 0);
  assert.deepEqual(errors, []);
  await page.close();

  const fixed = await openCapture(browser, "&view=fixed");
  await overview(fixed.page, "overhead", [-151, 137, 762, -151, 35, 827], "irwin-krog");
  await overview(fixed.page, "market-front", [-30, 35.3, 863, -48, 32, 857], "irwin-krog");
  await overview(fixed.page, "studioplex-and-stove-works", [-152, 48, 873, -177, 38, 941], "irwin-krog");
  await overview(fixed.page, "auburn-approach", [-327, 75, 869, -286, 40, 862], "west");
  await overview(fixed.page, "euclid-approach", [433, 78, 857, 383, 40, 937], "east");
  assert.deepEqual(fixed.errors, []);
  await fixed.page.close();

  const route = plans.comparison();
  const pair = {};
  for (const variant of ["before", "after"]) {
    const { page, errors } = await openCapture(browser, variant === "before" ? "&zone7=before" : "");
    pair[variant] = await ride(page, route, {
      frameStep: 1,
      shot: async i => {
        if (filmDir) {
          await page.screenshot({ path: join(filmDir, variant + String(i).padStart(4, "0") + ".jpg"), quality: 90 });
        }
        if (i === 220) {
          await page.screenshot({ path: join(reportDir, "irwin-" + variant + ".jpg"), quality: 94 });
        }
      },
    });
    assert.deepEqual(errors, []);
    await page.close();
  }

  let maxCameraDelta = 0;
  for (const [i, a] of pair.after.samples.entries()) {
    const b = pair.before.samples[i];
    assert.deepEqual(a.position, b.position);
    assert.equal(a.yaw, b.yaw);
    assert.equal(a.clip, b.clip);
    assert.ok(Math.abs(a.fov - b.fov) < 1e-6);
    assert.ok(Math.abs(a.screen.x) <= 1 && Math.abs(a.screen.y) <= 1);
    maxCameraDelta = Math.max(maxCameraDelta, Math.hypot(...a.camera.map((coordinate, j) => coordinate - b.camera[j])));
  }
  assert.ok(maxCameraDelta < 1e-6);
  qa.comparison = {
    fps: 60, frames: route.frames, meters: route.station, maxCameraDelta,
    clips: Object.fromEntries(Object.entries(Object.groupBy(pair.after.samples, sample => sample.clip)).map(([k, v]) => [k, v.length])),
    spawn: route.spawn, startSpeed: route.speed, input: route.script, samples: pair.after.samples,
  };
  console.log("comparison", JSON.stringify({ frames: route.frames, meters: route.station, maxCameraDelta, clips: qa.comparison.clips }));
  writeFileSync(join(reportDir, "replay.json"), JSON.stringify(qa, null, 2) + "\n");
} finally {
  await browser.close();
}
