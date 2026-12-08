import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { chromium } from "@playwright/test";
import { projectOnLine } from "../../../src/playtest/trail-script.js";
import { checks } from "./geometry.mjs";
import { routes } from "./routes.mjs";

const mode = process.argv[2] ?? "all";
const out = resolve(process.env.ATL_ZONE5_EVIDENCE ?? "reports/eastside-zone-5");
const dev = process.env.ATL_ZONE5_DEV_URL ?? "http://127.0.0.1:5395/";
const preview = process.env.ATL_ZONE5_PREVIEW_URL ?? "http://127.0.0.1:5396/";
const viewport = { width: 1280, height: 720 };
const flags = "level=beltline&run=free&quality=high&mute=1&facts=offline&governor=0&npcseed=1&carseed=1";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ["--use-angle=metal"] });

async function open(server, query = "", configure) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors = [], delivered = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/Eastside Zone 5/.test(message.text()) && ["error", "warning"].includes(message.type())) errors.push(message.text());
  });
  page.on("response", response => {
    const match = /\/(?:eastside-zone-5\/)?(dobbs|west-blocks)(?:-[\w-]+)?\.glb(?:\?|$)/.exec(response.url());
    if (match && response.request().resourceType() === "fetch") delivered.push({ id: match[1], status: response.status(), path: new URL(response.url()).pathname });
  });
  await configure?.(page);
  await page.addInitScript(() => {
    const nativeRAF = requestAnimationFrame.bind(window);
    const nativeCancel = cancelAnimationFrame.bind(window);
    const now = performance.now.bind(performance);
    const pending = new Map();
    let id = -1;
    let mark;
    // Keep native frames through boot, then drive the normal render loop
    // with exact fixed-step wall time for both takes.
    window.requestAnimationFrame = fn => {
      if (mark === undefined) return nativeRAF(fn);
      pending.set(id, fn);
      return id--;
    };
    window.cancelAnimationFrame = key => key < 0 ? pending.delete(key) : nativeCancel(key);
    window.zone5Clock = {
      lock() {
        mark = now();
        performance.now = () => mark;
      },
      frame(ticks = 1) {
        mark += ticks * (1000 / 60) + 1e-7;
        const callbacks = [...pending.values()];
        pending.clear();
        for (const fn of callbacks) fn(mark);
      },
    };
  });
  await page.goto(new URL("?" + flags + query, server).href);
  await page.waitForFunction(() => window.__atl?.skaterModel.loaded && __atl.level.props?.loaded,
    null, { polling: 100, timeout: 90000 });
  await page.evaluate(() => {
    zone5Clock.lock();
    __atl.renderPaused = true;
  });
  await page.waitForTimeout(60);
  // Hide game overlays in the evidence without changing the playable scene.
  await page.addStyleTag({ content: "body > :not(#stage):not(#attribution) { visibility: hidden !important }" });
  assert.equal(await page.evaluate(() => __atl.look), "pbr");
  assert.equal(await page.evaluate(() => __atl.skaterModel.name), "nia");
  return { page, errors, delivered };
}

async function unpause(page) {
  await page.evaluate(() => { __atl.renderPaused = false; });
}
async function waitUntilReady(page, zone, id) {
  await page.waitForFunction(([zone, id]) => __atl.level[zone]?.[id] === "ready", [zone, id],
    { polling: 100, timeout: 90000 });
}
async function start(page, ride) {
  await page.evaluate(({ script, spawn, speed }) => {
    __atl.renderPaused = false;
    window.zone5Finish = null;
    __atl.runScript(script, spawn).then(result => { window.zone5Finish = result; });
    __atl.skater.speed = speed;
  }, ride);
}
async function step(page, ticks = 1, frames = 1) {
  return page.evaluate(([ticks, frames]) => Array.from({ length: frames }, () => {
    zone5Clock.frame(ticks);
    return {
      xyz: [...__atl.skater.position], yaw: __atl.skater.yaw, speed: __atl.skater.speed,
      ground: __atl.skater.groundId, pushing: __atl.skater.pushing,
      camera: __atl.cameraPosition, target: __atl.cameraLook, fov: __atl.fov,
      clip: __atl.skaterModel.clip, weights: __atl.skaterModel.weights, lean: __atl.skaterModel.lean,
      bonked: __atl.skater.bonked, tick: __atl.ticks,
    };
  }), [ticks, frames]);
}
const shot = (page, name) => page.screenshot({ path: join(out, name + ".jpg"), quality: 91, timeout: 60000 });

function save(name, data) {
  writeFileSync(join(out, name + ".json"), JSON.stringify(data, null, 2) + "\n");
}
function tally(values) {
  return Object.fromEntries(Object.entries(Object.groupBy(values, v => v)).map(([id, list]) => [id, list.length]));
}

async function rideInProduction(session, name, ride) {
  const { page } = session;
  await start(page, ride);
  const samples = await step(page);
  if (name === "krogSeam") await waitUntilReady(page, "zone7", "irwin-krog");
  else await waitUntilReady(page, "zone5", name === "dobbsEast" || name === "mcGruderEast" ? "west" : "dobbs");
  let photographed = false;
  const pictureGround = { dobbsEast: "w217602874", dobbsWest: "w1390910905", mcGruderEast: "w217602876", mcGruderWest: "w217602877", sampsonCross: "w1386510623", krogSeam: "w742982445" };
  const ticksPerFrame = name === "sampsonCross" ? 2 : 5;
  for (let i = 1; i < ride.frames;) {
    const frames = Math.min(10, Math.floor((ride.frames - i) / ticksPerFrame));
    const ticks = frames ? ticksPerFrame : ride.frames - i;
    const batch = await step(page, ticks, frames || 1);
    samples.push(...batch);
    i += ticks * (frames || 1);
    if (!photographed && batch.some(({ ground }) => ground === pictureGround[name])) {
      await shot(page, name);
      photographed = true;
    }
  }
  await step(page);
  const end = await page.evaluate(() => window.zone5Finish);
  assert.ok(end, name + " did not finish the input script");
  const far = samples.map(p => ({ ...p, deviation: projectOnLine(ride.line, p.xyz[0], p.xyz[2]).d }))
    .sort((a, b) => b.deviation - a.deviation)[0];
  const offTrack = far.deviation;
  const station = ([x, , z]) => projectOnLine(ride.line, x, z).s;
  const distance = station(end.position) - station(ride.spawn.position);
  assert.equal(end.stats.falls, 0, name);
  assert.equal(end.stats.respawns, 0, name);
  assert.ok(offTrack < 1.65, name + " deviated " + offTrack + " m at " + far.xyz.join(", ") + " on " + far.ground);
  assert.ok(Math.abs(ride.distance - distance) < 1.6, name + " covered " + distance + " m");
  const population = await page.evaluate(() => ({
    walkers: __atl.peds?.count, movingCars: __atl.cars?.moving, parkedCars: __atl.cars?.parked,
    propsLoaded: __atl.level.props?.loaded,
  }));
  assert.ok(population.walkers > 0 && population.movingCars > 0 && population.propsLoaded, name);
  const ground = tally(samples.map(({ ground }) => ground ?? "air"));
  const required = {
    dobbsEast: ["w9267764", "w1390910905", "w217602874", "w83291377"],
    dobbsWest: ["w83291377", "w217602874", "w1390910905", "w9267764", "w1386528071"],
    mcGruderEast: ["w1386521191", "w217602877", "w217602876", "w83291377"],
    mcGruderWest: ["w83291377", "w217602876", "w217602877", "w1386521191"],
    sampsonCross: ["w9277810", "w1386510623", "w1390910905"],
    krogSeam: ["w83291377", "w742982445", "w1043756762"],
  };
  for (const id of required[name]) assert.ok(ground[id], name + " missed " + id);
  const { script, spawn, speed, line, frames } = ride;
  return { distance, offTrack, end: end.position, stats: end.stats, sampleBonks: samples.filter(p => p.bonked).length,
    ground, population, script, spawn, speed, line, frames };
}

async function compiled() {
  const report = { browser: browser.version(), viewport, flags, rides: {} };
  let release;
  const withheld = new Promise(resolve => { release = resolve; });
  try {
    const session = await open(preview, "", page => page.route(/\/dobbs-[\w-]+\.glb$/, async route => {
      await withheld;
      await route.continue();
    }));
    const { page, errors, delivered } = session;
    assert.equal(await page.locator('script[src^="/assets/main-"]').count(), 1);
    const boot = await page.evaluate(() => __atl.level.zone5);
    assert.deepEqual(boot, { dobbs: "idle", west: "idle" });
    const comparison = routes.comparison();
    await start(page, { ...comparison, script: [] });
    await step(page);
    assert.equal(await page.evaluate(() => __atl.level.zone5.dobbs), "loading");
    await shot(page, "fallback-loading");
    release();
    await waitUntilReady(page, "zone5", "dobbs");
    await step(page);
    await shot(page, "fallback-replaced");
    report.streaming = { boot, pending: "loading", ready: await page.evaluate(() => __atl.level.zone5) };
    report.rampProbes = await page.evaluate(ramps => ramps.map(ramp => {
      const samples = [0.1, 0.5, 0.9].map(t => {
        const x = ramp.from[0] + (ramp.to[0] - ramp.from[0]) * t;
        const z = ramp.from[2] + (ramp.to[2] - ramp.from[2]) * t;
        const hit = __atl.level.sample(x, z);
        return { x, z, offset: hit.height - __atl.level.terrainHeight(x, z), id: hit.id };
      });
      return { source: ramp.source, width: ramp.width, samples };
    }), checks.ramps);
    assert.equal(report.rampProbes.length, 3);
    for (const ramp of report.rampProbes) {
      const [top, middle, bottom] = ramp.samples.map(sample => sample.offset);
      assert.ok(top > middle && middle > bottom && top - bottom > 0.06, ramp.source);
    }
    for (const name of ["mcGruderEast", "mcGruderWest", "dobbsEast", "dobbsWest", "sampsonCross", "krogSeam"]) {
      const result = await rideInProduction(session, name, routes[name]());
      report.rides[name] = result;
      save("production-browser", report);
      console.log(name, result.distance.toFixed(2), result.offTrack.toFixed(3), result.stats);
    }
    for (const id of ["dobbs", "west-blocks"]) assert.ok(delivered.some(item => item.id === id && item.status === 200), id);
    assert.deepEqual(errors, []);
    report.delivered = delivered;
    report.errors = errors;
    await page.close();
  } finally {
    release();
  }

  const overhead = await open(preview, "&view=fixed");
  await unpause(overhead.page);
  for (const [name, pose] of [
    ["overhead-dobbs", [-154, 110, 647, -142, 32, 611]],
    ["overhead-mcgruder", [-158, 108, 740, -158, 32, 702]],
    ["overhead-west-dogleg", [-436, 110, 613, -427, 44, 595]],
  ]) {
    assert.ok(await overhead.page.evaluate(pose => __atl.setFixedCamera(...pose), pose));
    await step(overhead.page);
    await waitUntilReady(overhead.page, "zone5", name === "overhead-west-dogleg" ? "west" : "dobbs");
    if (name === "overhead-mcgruder") await waitUntilReady(overhead.page, "zone7", "mcgruder");
    await step(overhead.page, 1, 10);
    await shot(overhead.page, name);
  }
  assert.deepEqual(overhead.errors, []);
  await overhead.page.close();
  save("production-browser", report);
}

function ffmpeg(args) {
  const result = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.error ?? result.stderr);
}

async function comparison() {
  const ride = routes.comparison();
  const scratch = mkdtempSync(join(tmpdir(), "atl-zone5-replay-"));
  const clips = {};
  for (const name of ["before", "after"]) {
    const { page, errors, delivered } = await open(dev, name === "before" ? "&eastside-art=before" : "");
    await start(page, { ...ride, script: [] });
    await step(page);
    await waitUntilReady(page, "zone7", "mcgruder");
    if (name === "after") await waitUntilReady(page, "zone5", "dobbs");
    else assert.equal(await page.evaluate(() => __atl.level.zone5), null);
    await step(page, 1, 10);
    await start(page, ride);
    clips[name] = [];
    for (let frame = 1; frame <= ride.frames; frame++) {
      clips[name].push(...await step(page));
      if (frame % 2 === 0) {
        await page.screenshot({ path: join(scratch, name + String(frame / 2).padStart(4, "0") + ".jpg"), quality: 90,
          timeout: 60000 });
      }
    }
    await step(page);
    const finish = await page.evaluate(() => window.zone5Finish);
    assert.ok(finish && finish.stats.falls === 0 && finish.stats.respawns === 0);
    assert.deepEqual(errors, []);
    if (name === "before") assert.deepEqual(delivered, []);
    console.log(name, ride.frames, finish.position);
    await page.close();
  }

  const relativeTicks = samples => samples.map(({ tick, ...frame }) => ({ ...frame, tick: tick - samples[0].tick }));
  assert.deepEqual(relativeTicks(clips.before), relativeTicks(clips.after));
  const still = "0200";
  ffmpeg(["-i", join(scratch, "before" + still + ".jpg"), "-i", join(scratch, "after" + still + ".jpg"),
    "-filter_complex", "hstack", "-frames:v", "1", "-q:v", "2", join(out, "matched-dobbs.jpg")]);
  ffmpeg(["-framerate", "30", "-start_number", "1", "-i", join(scratch, "before%04d.jpg"),
    "-framerate", "30", "-start_number", "1", "-i", join(scratch, "after%04d.jpg"),
    "-filter_complex", "hstack,scale=1920:-2", "-c:v", "libx264", "-crf", "24", "-pix_fmt", "yuv420p",
    "-movflags", "+faststart", join(out, "matched-dobbs.mp4")]);
  const { script, spawn, speed, distance, frames } = ride;
  save("matched-replay", { browser: browser.version(), viewport, flags, simulationFps: 60, filmFps: 30, frames,
    distance, script, spawn, speed, clipFrames: tally(clips.after.map(sample => sample.clip)),
    maxCameraDelta: 0, maxTargetDelta: 0, maxPositionDelta: 0, matchedFrames: clips.after.length,
    end: clips.after.at(-1).xyz });
}

try {
  save("joins-and-paint", checks);
  if (mode === "all" || mode === "compiled") await compiled();
  if (mode === "all" || mode === "comparison") await comparison();
} finally {
  await browser.close();
}
