// Browser evidence for Eastside Zone 6 (#509).
//
//   npm run build
//   node scripts/zones/eastside-zone-6/verify.mjs compiled     (serves dist/ itself)
//   node scripts/zones/eastside-zone-6/verify.mjs comparison   (needs the Vite dev server)
//
// ATL_ZONE6_DEV_URL sets the dev server (default http://127.0.0.1:5174/).
// The script fails on a fall, a respawn, route drift, or a mismatched replay.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { chromium } from "@playwright/test";
import { preview as servePreview } from "vite";
import { projectOnLine } from "../../../src/playtest/trail-script.js";
import { checks } from "./geometry.mjs";
import { routes } from "./routes.mjs";

const mode = process.argv[2] ?? "all";
const out = resolve(process.env.ATL_ZONE6_EVIDENCE ?? "reports/eastside-zone-6");
const dev = process.env.ATL_ZONE6_DEV_URL ?? "http://127.0.0.1:5174/";
const viewport = { width: 1280, height: 720 };
const flags = "level=beltline&run=free&quality=high&mute=1&facts=offline&governor=0&npcseed=1&carseed=1";
const files = { "inman-village": "village", "ladybird-grove": "ladybird", "lake-avenue-mid": "mid", "lake-avenue-east": "east", mariposa: "mariposa" };
const packages = Object.values(files);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ["--use-angle=metal"] });

async function open(server, query = "", configure) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors = [], delivered = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/Eastside Zone 6/.test(message.text()) && ["error", "warning"].includes(message.type())) errors.push(message.text());
  });
  page.on("response", response => {
    const match = /\/(?:eastside-zone-6\/)?(inman-village|ladybird-grove|lake-avenue-mid|lake-avenue-east|mariposa)(?:-[\w]+)?\.glb(?:\?|$)/.exec(response.url());
    if (!match || response.request().resourceType() !== "fetch") return;
    const item = { id: files[match[1]], file: match[1], status: response.status(), path: new URL(response.url()).pathname };
    delivered.push(item);
    response.body().then(body => { item.bytes = body.length; }).catch(() => {});
  });
  await configure?.(page);
  await page.addInitScript(() => {
    const nativeRAF = requestAnimationFrame.bind(window);
    const nativeCancel = cancelAnimationFrame.bind(window);
    const now = performance.now.bind(performance);
    const pending = new Map();
    let id = -1;
    let mark;
    // Keep native frames through boot. Then drive the normal render loop
    // with exact fixed-step wall time for both takes.
    window.requestAnimationFrame = fn => {
      if (mark === undefined) return nativeRAF(fn);
      pending.set(id, fn);
      return id--;
    };
    window.cancelAnimationFrame = key => key < 0 ? pending.delete(key) : nativeCancel(key);
    window.zone6Clock = {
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
    null, { polling: 100, timeout: 120000 });
  const boot = await page.evaluate(() => ({ zone6: __atl.level.zone6, skater: [...__atl.skater.position] }));
  await page.evaluate(() => {
    zone6Clock.lock();
    __atl.renderPaused = true;
  });
  await page.waitForTimeout(60);
  // Hide the game overlays in the evidence. The playable scene does not change.
  await page.addStyleTag({ content: "body > :not(#stage):not(#attribution) { visibility: hidden !important }" });
  assert.equal(await page.evaluate(() => __atl.look), "pbr");
  assert.equal(await page.evaluate(() => __atl.skaterModel.name), "nia");
  return { page, errors, delivered, boot };
}

async function waitUntilReady(page, zone, id) {
  await page.waitForFunction(([zone, id]) => __atl.level[zone]?.[id] === "ready", [zone, id],
    { polling: 100, timeout: 90000 });
}
async function start(page, ride) {
  await page.evaluate(({ script, spawn, speed }) => {
    __atl.renderPaused = false;
    window.zone6Finish = null;
    __atl.runScript(script, spawn).then(result => { window.zone6Finish = result; });
    __atl.skater.speed = speed;
  }, ride);
}
async function step(page, ticks = 1, frames = 1) {
  return page.evaluate(([ticks, frames]) => Array.from({ length: frames }, () => {
    zone6Clock.frame(ticks);
    return {
      xyz: [...__atl.skater.position], yaw: __atl.skater.yaw, speed: __atl.skater.speed,
      ground: __atl.skater.groundId, pushing: __atl.skater.pushing,
      camera: __atl.cameraPosition, target: __atl.cameraLook, fov: __atl.fov,
      clip: __atl.skaterModel.clip, weights: __atl.skaterModel.weights, lean: __atl.skaterModel.lean,
      bonked: __atl.skater.bonked, tick: __atl.ticks, triangles: __atl.rendererInfo.triangles,
    };
  }), [ticks, frames]);
}
const shot = (page, name) => page.screenshot({ path: join(out, name + ".jpg"), quality: 88, timeout: 60000 });

function save(name, data) {
  writeFileSync(join(out, name + ".json"), JSON.stringify(data, null, 2) + "\n");
}
function tally(values) {
  return Object.fromEntries(Object.entries(Object.groupBy(values, v => v)).map(([id, list]) => [id, list.length]));
}

// The package to wait for, the ground IDs that the ride must touch, and the
// part of the ride at which the skate-height picture is taken.
const rides = {
  trailSouth: { ready: "village", ground: ["w83291377"], picture: 0.45 },
  trailNorth: { ready: "village", ground: ["w83291377"], picture: 0.3 },
  curveWalk: { ready: "village", ground: ["inman-curve-sidewalk"], picture: 0.3 },
  curveWalkBack: { ready: "village", ground: ["inman-curve-sidewalk"], picture: 0.25 },
  houseWalk: { ready: "village", ground: ["inman-townhome-sidewalk"], picture: 0.5 },
  eastToTrail: { ready: "village", ground: ["w1384938388", "inman-way-far-curve", "w1384938389", "inman-townhome-sidewalk", "inman-trail-north-landing", "w83291377"], picture: 0.62 },
  trailToEast: { ready: "village", ground: ["w83291377", "inman-trail-south-landing", "inman-curve-sidewalk", "w334597491", "w1384938389"], picture: 0.55 },
  lakeAvenue: { ready: "east", ground: ["w742982443"], picture: 0.2 },
  lakeCross: { ready: "east", ground: ["w1384831585", "w44331706", "w282324125"], picture: 0.82 },
  ashlandWest: { ready: "village", ground: ["w1384940340"], picture: 0.5 },
};

async function rideInProduction(session, name, ride) {
  const { page } = session;
  const spec = rides[name];
  await start(page, ride);
  const samples = await step(page);
  await waitUntilReady(page, "zone6", spec.ready);
  let photographed = false;
  const ticksPerFrame = 5;
  for (let i = 1; i < ride.frames;) {
    const frames = Math.min(10, Math.floor((ride.frames - i) / ticksPerFrame));
    const ticks = frames ? ticksPerFrame : ride.frames - i;
    samples.push(...await step(page, ticks, frames || 1));
    i += ticks * (frames || 1);
    if (!photographed && i >= ride.frames * spec.picture) {
      await shot(page, "ride-" + name);
      photographed = true;
    }
  }
  await step(page);
  const end = await page.evaluate(() => window.zone6Finish);
  assert.ok(end, name + " did not finish the input script");
  const far = samples.map(p => ({ ...p, deviation: projectOnLine(ride.line, p.xyz[0], p.xyz[2]).d }))
    .sort((a, b) => b.deviation - a.deviation)[0];
  const offTrack = far.deviation;
  const station = ([x, , z]) => projectOnLine(ride.line, x, z).s;
  const distance = station(end.position) - station(ride.spawn.position);
  assert.equal(end.stats.falls, 0, name);
  assert.equal(end.stats.respawns, 0, name);
  assert.ok(offTrack < 1.65, name + " deviated " + offTrack + " m at " + far.xyz.join(", ") + " on " + far.ground);
  assert.ok(Math.abs(ride.distance - distance) < 1.6, name + " covered " + distance + " m of " + ride.distance);
  const population = await page.evaluate(() => ({
    walkers: __atl.peds?.count, movingCars: __atl.cars?.moving, parkedCars: __atl.cars?.parked,
    propsLoaded: __atl.level.props?.loaded,
  }));
  assert.ok(population.walkers > 0 && population.movingCars > 0 && population.propsLoaded, name);
  const ground = tally(samples.map(({ ground }) => ground ?? "air"));
  for (const id of spec.ground) assert.ok(ground[id], name + " missed " + id + ": " + JSON.stringify(ground));
  const { script, spawn, speed, line, frames } = ride;
  return { distance, planned: ride.distance, offTrack, end: end.position, stats: end.stats,
    sampleBonks: samples.filter(p => p.bonked).length, peakTriangles: Math.max(...samples.map(p => p.triangles)),
    ground, population, script, spawn, speed, line, frames };
}

async function compiled() {
  const server = await servePreview({ preview: { port: 5398, strictPort: true, host: "127.0.0.1" }, logLevel: "warn" });
  const url = "http://127.0.0.1:5398/";
  const report = { browser: browser.version(), viewport, flags, budget: { triangles: 1300000, source: "docs/perf/budget.json high/pbr" }, rides: {} };
  let release;
  const withheld = new Promise(resolve => { release = resolve; });
  try {
    const session = await open(url, "", page => page.route(/\/inman-village-[\w-]+\.glb$/, async route => {
      await withheld;
      await route.continue();
    }));
    const { page, errors, delivered, boot } = session;
    assert.equal(await page.locator('script[src^="/assets/main-"]').count(), 1);
    // At the normal spawn, no Zone 6 package is requested.
    assert.deepEqual(boot.zone6, Object.fromEntries(packages.map(id => [id, "idle"])));
    assert.deepEqual(delivered, []);
    const comparison = routes.comparison();
    await start(page, { ...comparison, script: [] });
    await step(page);
    assert.equal(await page.evaluate(() => __atl.level.zone6.village), "loading");
    await shot(page, "fallback-loading");
    release();
    await waitUntilReady(page, "zone6", "village");
    await step(page);
    await shot(page, "fallback-replaced");
    report.streaming = { spawn: boot.skater, atSpawn: boot.zone6, pending: "loading", ready: await page.evaluate(() => __atl.level.zone6) };

    // Each curb ramp of the zone goes down from the sidewalk to the street.
    report.rampProbes = await page.evaluate(ramps => ramps.map(ramp => {
      const samples = [0.1, 0.5, 0.9].map(t => {
        const x = ramp.from[0] + (ramp.to[0] - ramp.from[0]) * t;
        const z = ramp.from[2] + (ramp.to[2] - ramp.from[2]) * t;
        const hit = __atl.level.sample(x, z);
        return { x, z, offset: hit.height - __atl.level.terrainHeight(x, z), id: hit.id };
      });
      return { id: ramp.id, source: ramp.source, width: ramp.width, samples };
    }), checks.ramps);
    report.rampSummary = { total: report.rampProbes.length, graded: 0, other: [] };
    for (const ramp of report.rampProbes) {
      const [top, middle, bottom] = ramp.samples.map(s => s.offset);
      if (top > middle && middle > bottom && top - bottom > 0.06) report.rampSummary.graded++;
      else report.rampSummary.other.push({ id: ramp.id, source: ramp.source, offsets: [top, middle, bottom], ids: ramp.samples.map(s => s.id) });
    }
    // The surface under each mapped crossing, near its two ends and at its middle.
    report.crossingProbes = await page.evaluate(crossings => crossings.map(({ id, points }) => {
      const a = points[0], b = points.at(-1);
      return { id, surfaces: [0.08, 0.5, 0.92].map(t => {
        const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
        const hit = __atl.level.sample(x, z);
        return { id: hit.id, offset: hit.height - __atl.level.terrainHeight(x, z) };
      }) };
    }), checks.crossings);
    // The roadway is under the middle of each crossing. A "ground" sample at an
    // end is the verge between the curb ramp and the roadway; the report counts them.
    for (const crossing of report.crossingProbes) {
      assert.ok(/^(w\d+|junction:|inman-)/.test(crossing.surfaces[1].id), "crossing " + crossing.id + ": " + JSON.stringify(crossing.surfaces));
    }
    report.crossingSummary = { total: report.crossingProbes.length,
      withVergeSample: report.crossingProbes.filter(c => c.surfaces.some(s => s.id === "ground")).map(c => c.id) };
    save("production-browser", report);

    for (const name of Object.keys(rides)) {
      const result = await rideInProduction(session, name, routes[name]());
      report.rides[name] = result;
      save("production-browser", report);
      console.log(name, result.distance.toFixed(2), result.offTrack.toFixed(3), result.peakTriangles, result.stats);
    }
    for (const id of packages) assert.ok(delivered.some(item => item.id === id && item.status === 200), id);
    assert.deepEqual(errors, []);
    report.delivered = delivered;
    report.transferBytes = delivered.reduce((sum, item) => sum + (item.bytes ?? 0), 0);
    report.peakTriangles = Math.max(...Object.values(report.rides).map(r => r.peakTriangles));
    assert.ok(report.peakTriangles < report.budget.triangles, "peak triangles " + report.peakTriangles);
    report.errors = errors;
    await page.close();

    const overhead = await open(url, "&view=fixed");
    await overhead.page.evaluate(() => { __atl.renderPaused = false; });
    for (const [name, pose, ready] of [
      ["overhead-curve", [10, 120, 530, 10, 30, 515], "village"],
      ["overhead-village", [60, 260, 620, 60, 30, 600], "village"],
      ["overhead-ladybird", [-70, 95, 600, -80, 33, 562], "ladybird"],
      ["overhead-lake-avenue", [230, 260, 640, 230, 30, 620], "mid"],
      ["overhead-east", [400, 240, 640, 400, 30, 620], "east"],
      ["skate-inman-way", [30, 31, 478, 10, 29.5, 505], "village"],
      ["skate-curve-townhomes", [0, 31, 520, 25, 32, 535], "village"],
      ["skate-ladybird", [-55, 33, 555, -85, 33, 560], "ladybird"],
      ["skate-zone5-seam", [-36, 32.4, 548, -62, 31, 575], "village"],
      ["skate-zone4-seam", [58, 30.6, 458, 30, 29, 482], "village"],
    ]) {
      assert.ok(await overhead.page.evaluate(pose => __atl.setFixedCamera(...pose), pose));
      await step(overhead.page);
      await waitUntilReady(overhead.page, "zone6", ready);
      await step(overhead.page, 1, 10);
      await overhead.page.waitForTimeout(1500);
      await step(overhead.page, 1, 10);
      await shot(overhead.page, name);
    }
    assert.deepEqual(overhead.errors, []);
    await overhead.page.close();
    save("production-browser", report);
  } finally {
    release();
    await new Promise(done => server.httpServer.close(done));
  }
}

function ffmpeg(args) {
  const result = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.error ?? result.stderr);
}

async function comparison() {
  const ride = routes.comparison();
  const scratch = mkdtempSync(join(tmpdir(), "atl-zone6-replay-"));
  const clips = {};
  for (const name of ["before", "after"]) {
    const { page, errors, delivered } = await open(dev, name === "before" ? "&zone6=before" : "");
    await start(page, { ...ride, script: [] });
    await step(page);
    if (name === "after") await waitUntilReady(page, "zone6", "village");
    else assert.equal(await page.evaluate(() => __atl.level.zone6), null);
    await page.waitForTimeout(2500);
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
    const finish = await page.evaluate(() => window.zone6Finish);
    assert.ok(finish && finish.stats.falls === 0 && finish.stats.respawns === 0);
    assert.deepEqual(errors, []);
    if (name === "before") assert.deepEqual(delivered, []);
    console.log(name, ride.frames, finish.position);
    await page.close();
  }

  // The two takes have the same skater, camera and clip state on each frame.
  const relative = samples => samples.map(({ tick, triangles, ...frame }) => ({ ...frame, tick: tick - samples[0].tick }));
  assert.deepEqual(relative(clips.before), relative(clips.after));
  for (const still of ["0060", "0150", "0230"]) {
    ffmpeg(["-i", join(scratch, "before" + still + ".jpg"), "-i", join(scratch, "after" + still + ".jpg"),
      "-filter_complex", "hstack", "-frames:v", "1", "-q:v", "3", join(out, "matched-inman-curve-" + still + ".jpg")]);
  }
  const film = join(out, "matched-inman-curve.mp4");
  ffmpeg(["-framerate", "30", "-start_number", "1", "-i", join(scratch, "before%04d.jpg"),
    "-framerate", "30", "-start_number", "1", "-i", join(scratch, "after%04d.jpg"),
    "-filter_complex", "hstack,scale=1920:-2", "-c:v", "libx264", "-crf", "27", "-pix_fmt", "yuv420p",
    "-movflags", "+faststart", film]);
  const { script, spawn, speed, distance, frames } = ride;
  save("matched-replay", { browser: browser.version(), viewport, flags, before: "zone6=before (development)", simulationFps: 60,
    filmFps: 30, filmBytes: statSync(film).size, frames, distance, script, spawn, speed,
    clipFrames: tally(clips.after.map(sample => sample.clip)),
    maxCameraDelta: 0, maxTargetDelta: 0, maxPositionDelta: 0, matchedFrames: clips.after.length,
    peakTriangles: { before: Math.max(...clips.before.map(s => s.triangles)), after: Math.max(...clips.after.map(s => s.triangles)) },
    end: clips.after.at(-1).xyz });
}

try {
  save("handoff", checks);
  if (mode === "all" || mode === "compiled") await compiled();
  if (mode === "all" || mode === "comparison") await comparison();
} finally {
  await browser.close();
}
