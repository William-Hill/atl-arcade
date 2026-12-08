import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, devices } from "@playwright/test";
import { createServer } from "vite";
import baked from "../../../levels/beltline-eastside/level.json" with { type: "json" };
import canopy from "../../../levels/beltline-eastside/canopy.json" with { type: "json" };
import { FORD_PLACE_CROSSING, GRADED_WALK, NORTH_EAST_BRIDGE, withEastsideZone1 } from "../../../src/level/geo/eastside-zone-1.js";
import { terrainOf } from "../../../src/level/geo/terrain.js";
import { createLevelEnv } from "../../../src/level/ground.js";
import { withCanopy } from "../../../src/level/levels.js";
import { followLineScript, pointAt, projectOnLine } from "../../../src/playtest/trail-script.js";
import { createSkateState, stepSkate, yawFromHeading } from "../../../src/sim/skate/controller.js";

const port = Number(process.env.ZONE1_PORT ?? 5196);
const out = resolve(process.env.ZONE1_EVIDENCE ?? "/tmp/atl-zone1-evidence", "qa");
const film = process.argv.includes("--film");
const software = process.argv.includes("--software");
const level = withEastsideZone1(withCanopy(baked, canopy));
const env = createLevelEnv(level);
const strip = (id) => level.strips.find((candidate) => candidate.id === id);
const eastApproach = [
  [24, -719.65], [14.7, -719.63], [7.27, -719.6], [6.58, -722.11],
  [-51.22, -724.89], ...strip(NORTH_EAST_BRIDGE).points,
  ...strip("w741961707").points.slice(1), ...strip("w83294499").points.slice(6, 8),
];
const westBridge = [...strip("w83291378").points, ...strip("w83294497").points.slice(1), ...strip("w83294499").points.slice(1, 8)];
const northWest = [[-103, -709.36], ...strip("w1216499871").points.slice(-1), ...strip("w782645243").points.slice(1)];
const westPonce = strip("w824056132").points;

function plan(line, { origin = line[0], distance, cruise, lookAhead, surface = Infinity }) {
  const begin = projectOnLine(line, ...origin).s;
  const [x, z] = pointAt(line, begin);
  const [nx, nz] = pointAt(line, begin + 0.35);
  const start = { position: [x, env.sampleGround(x, z, surface).height, z], yaw: yawFromHeading(nx - x, nz - z) };
  const planned = followLineScript(line, start, env, { frames: 2800, cruise, lookAhead, gain: 3, finishPushStrokes: true });
  let state = createSkateState(start);
  let maxOffset = 0;
  let meters = 0;
  let frames = 0;
  const script = [];
  for (const step of planned.script) {
    const entry = { frames: 0, input: step.input };
    for (let index = 0; index < step.frames && meters < distance; index++) {
      state = stepSkate(state, step.input, 1 / 60, env);
      entry.frames++;
      frames++;
      const track = projectOnLine(line, state.position[0], state.position[2]);
      maxOffset = Math.max(maxOffset, track.d);
      meters = track.s - begin;
    }
    if (entry.frames) script.push(entry);
    if (meters >= distance) break;
  }
  assert.ok(meters >= distance, `Stopped at ${meters.toFixed(2)} m of a ${distance} m route`);
  return { line, cruise, start, script, frames, meters, maxOffset, expectedEnd: state.position };
}

const rides = {
  approach: plan(eastApproach, { distance: 130, cruise: 5, lookAhead: 3.6 }),
  return: plan(eastApproach.slice().reverse(), { origin: [-43.6, -684], distance: 118, cruise: 4.5, lookAhead: 3.8 }),
  comparison: plan(eastApproach, { origin: pointAt(eastApproach, 39), distance: 75, cruise: 6.4, lookAhead: 3.6 }),
  ponce: plan(westPonce, { origin: pointAt(westPonce, 4), distance: 36, cruise: 4.5, lookAhead: 2.7 }),
  underpass: plan(northWest, { distance: 80, cruise: 6, lookAhead: 4, surface: 10 }),
  mainBridge: plan(westBridge, { origin: [-70, -750], distance: 75, cruise: 5, lookAhead: 3 }),
};

await mkdir(out, { recursive: true });
const server = await createServer({ server: { host: "127.0.0.1", port, strictPort: true }, logLevel: "silent" });
await server.listen();
let browser;
const errors = [];
const loads = {};
const origin = `http://127.0.0.1:${port}/?level=beltline&governor=0&mute=1&npcs=0&skaters=0&cars=0`;

async function session(name, { before = false, phone = false, fixed = false } = {}) {
  const context = await browser.newContext(phone ? { ...devices["Pixel 7"], viewport: { width: 844, height: 390 } } : { viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const requests = [];
  loads[name] = requests;
  page.on("pageerror", (error) => errors.push(`${name}: ${error}`));
  page.on("requestfailed", (request) => errors.push(`${name}: ${request.url()} ${request.failure()?.errorText}`));
  page.on("console", (message) => { if (message.type() === "error") errors.push(`${name}: ${message.text()}`); });
  page.on("response", (response) => {
    if (/\/(?:ponce-trial\/ponce-trail|eastside-zone-1\/[\w-]+)\.glb(\?|$)/.test(response.url())) {
      requests.push({ asset: new URL(response.url()).pathname.split("/").at(-1), status: response.status() });
    }
  });
  await page.addInitScript(() => {
    const native = window.requestAnimationFrame.bind(window);
    let frame;
    let now;
    window.requestAnimationFrame = (callback) => native((time) => {
      if (now === undefined) callback(time);
      else frame = callback;
    });
    window.captureClock = {
      async pause() {
        now = await new Promise(native);
        while (!frame) await new Promise(native);
        window.requestAnimationFrame = (callback) => { frame = callback; };
      },
      step(count) {
        for (let i = 0; i < count; i++) {
          now += 1000 / 60;
          frame(now);
        }
      },
    };
  });
  const quality = phone ? "phone" : software ? "low" : "high";
  const cam = fixed ? "&view=fixed&cam=-110,115,-760,-65,0,-710" : "";
  await page.goto(`${origin}&quality=${quality}${before ? "&zone1=before" : ""}${cam}`);
  await page.waitForFunction(() => window.__atl?.skaterModel.loaded && __atl.level.props.loaded && __atl.frames > 12, null, { timeout: 90000 });
  assert.equal(await page.evaluate(() => __atl.look), "pbr");
  if (!fixed) {
    assert.deepEqual(requests, [], "Art should load on approach, away from the normal spawn");
    await page.evaluate(() => __atl.fastTravel(24, -719.6));
  }
  await page.waitForFunction(() => performance.getEntriesByName("atl:eastside-zone-1-art").length === 1, null, { timeout: 90000 });
  assert.deepEqual(requests.map(({ asset }) => asset).sort(), before ? ["ponce-trail.glb"] : ["north-approaches.glb", "ponce-approaches.glb", "ponce-trail.glb"]);
  assert.ok(requests.every(({ status }) => status === 200));
  await page.evaluate(async () => {
    await captureClock.pause();
    captureClock.step(4);
  });
  return { context, page, cdp: await context.newCDPSession(page) };
}

async function saveShot(cdp, file, format = "png") {
  const { data } = await cdp.send("Page.captureScreenshot", { format, ...(format === "jpeg" ? { quality: 95 } : {}) });
  await writeFile(file, Buffer.from(data, "base64"));
}

async function verifyRide({ page, cdp }, ride, { name, video = false, image = false }) {
  const dir = resolve(out, name);
  if (video) await mkdir(dir, { recursive: true });
  await page.evaluate(({ script, start }) => {
    __atl.resetSkater(start.position, start.yaw);
    captureClock.step(120);
    window.rideDone = __atl.runScript(script, start);
  }, ride);
  const checkpoints = [];
  let remaining = ride.frames;
  const stride = video ? 2 : 6;
  while (remaining > 0) {
    const count = Math.min(remaining, stride);
    const sample = await page.evaluate((count) => {
      const states = [];
      for (let i = 0; i < count; i++) {
        captureClock.step(1);
        const { position, tick, groundId, state } = __atl.skater;
        states.push({ position, tick, groundId, grounded: state === "rolling" });
      }
      return { states, projected: __atl.projectSkater(), camera: __atl.cameraPosition, clip: __atl.skaterModel.clip };
    }, count);
    checkpoints.push(sample);
    remaining -= count;
    if (video) await saveShot(cdp, resolve(dir, `${String(checkpoints.length).padStart(4, "0")}.jpg`), "jpeg");
    if (remaining <= 0 && image) await saveShot(cdp, resolve(out, `${name}.png`));
  }
  // If the virtual clock rounded one interval down, run its final step.
  const end = await page.evaluate(async () => {
    captureClock.step(2);
    const { position, tick } = await rideDone;
    return { position, tick };
  });
  const events = await page.evaluate(() => __atl.events.filter(({ type }) => ["fall", "respawn", "jump"].includes(type)));
  const states = checkpoints.flatMap(({ states }) => states);
  assert.equal(end.tick, ride.frames);
  assert.ok(Math.hypot(...end.position.map((p, i) => p - ride.expectedEnd[i])) < 0.01, `${name} diverged from controller plan`);
  assert.deepEqual(events, []);
  assert.ok(states.every(({ grounded }) => grounded), `${name} left the ground`);
  assert.ok(checkpoints.every(({ projected }) =>
    Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1 && projected.z < 1), `${name} lost Nia from the frame`);
  const surfaces = [...new Set(states.map(({ groundId }) => groundId))];
  const clips = [...new Set(checkpoints.map(({ clip }) => clip))];
  console.log(name, JSON.stringify({ ...end, surfaces, clips }));
  return { ...end, surfaces, clips, checkpoints: checkpoints.map(({ states, camera }) => ({ tick: states.at(-1).tick, camera })) };
}

async function fixedShots(session) {
  const shots = [
    ["north-overhead", [-61, 89, -706, -57, 11, -720]],
    ["north-ford-place", [27, 16.9, -716.2, -40, 13.8, -724]],
    ["north-west-approach", [-119, 8.9, -712.5, -61, 10, -710]],
    ["north-south-landing", [-48, 16.3, -681, -68, 15.1, -714]],
    ["ponce-glen-iris", [-399, 10.2, -952, -368, 11.8, -936]],
    ["ponce-roadside", [-187, 11.0, -950, -125, 13.2, -951]],
  ];
  for (const [name, camera] of shots) {
    await session.page.evaluate((camera) => {
      assertCamera(camera);
      captureClock.step(3);
      function assertCamera(placement) {
        if (!__atl.setFixedCamera(...placement)) throw Error("Fixed camera failed");
      }
    }, camera);
    await saveShot(session.cdp, resolve(out, `${name}.png`));
  }
}

function maxGrade(points) {
  return Math.max(...points.slice(1).map(([x, y, z], index) => {
    const [px, py, pz] = points[index];
    return Math.abs(y - py) / Math.hypot(x - px, z - pz);
  }));
}

async function gradeChecks(page) {
  const raw = baked.strips.find(({ id }) => id === "w1118174881");
  const points = Array.from({ length: 109 }, (_, i) => pointAt(raw.points, i / 2));
  const sample = await page.evaluate(({ points, crossing }) => {
    return {
      roadbed: [-714, -710, -705].map((z) => Array.from({ length: 81 }, (_, i) => {
        const x = -76 + i / 2;
        return [x, __atl.level.sample(x, z, 8).height, z];
      })),
      grade: points.map(([x, z]) => [x, __atl.level.sample(x, z).height, z]),
      crossing: Array.from({ length: 25 }, (_, i) => {
        const x = crossing.points[0][0] - 1.45 + i * 0.28;
        const z = crossing.points[0][1];
        const { id, height, normal } = __atl.level.sample(x, z);
        return { position: [x, height, z], id, normal };
      }),
    };
  }, { points, crossing: FORD_PLACE_CROSSING });
  assert.ok(Math.max(...sample.roadbed.map(maxGrade)) < 0.13, "Both North Avenue lanes must roll under the spans without a terrain hump");
  assert.ok(maxGrade(sample.grade) < 0.09, "The main access run should remain under 9%");
  assert.ok(sample.crossing.some(({ id }) => id === "w9277776"), "Ford Place street must remain exposed between its curb ramps");
  assert.ok(sample.crossing[0].normal[0] > 0.06 && sample.crossing.at(-1).normal[0] < -0.06, "Both crossing endpoints must be sloped");
  assert.ok(sample.crossing.every(({ id }) => id !== "ground"), "The sidewalk and crossing must cover the full span");
  // The curb cuts remove 12 cm at the street edge in addition to the terrain slope.
  const { points: [[west, z], [east]] } = FORD_PLACE_CROSSING;
  const xr = [west - 1.2, west, east, east + 1.2];
  const h = await page.evaluate(({ xr, z }) => xr.map((x) => __atl.level.sample(x, z).height), { xr, z });
  const adjustments = h.map((y, index) => y - terrainOf(level).height(xr[index], z));
  assert.ok(adjustments[0] - adjustments[1] > 0.08);
  assert.ok(adjustments[3] - adjustments[2] > 0.08);
  return { ...sample, mainAccessMaximum: maxGrade(sample.grade), curbOffsets: adjustments };
}

try {
  browser = await chromium.launch({ headless: true, args: [
    "--no-sandbox", "--disable-dev-shm-usage",
    ...(software ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]),
  ] });
  const results = {};
  const desktop = await session("after");
  const device = await desktop.page.evaluate(() => ({ gpu: __atl.gpu, skater: __atl.skaterModel.name, look: __atl.look, render: __atl.render }));
  assert.equal(device.skater, "nia");
  results.comparison = await verifyRide(desktop, rides.comparison, { name: "after", video: film, image: true });
  for (const name of ["approach", "return", "ponce", "underpass", "mainBridge"]) {
    results[name] = await verifyRide(desktop, rides[name], { name, image: true });
  }
  for (const result of [results.approach, results.return]) {
    for (const id of ["w1389258256", "w9277776", GRADED_WALK, NORTH_EAST_BRIDGE]) {
      assert.ok(result.surfaces.includes(id), `The side route did not reach ${id}`);
    }
  }
  const grades = await gradeChecks(desktop.page);
  await desktop.context.close();

  const before = await session("before", { before: true });
  const reference = await verifyRide(before, rides.comparison, { name: "before", video: film, image: true });
  const cameraDeltas = [];
  assert.ok(results.comparison.clips.includes("push") && results.comparison.clips.includes("coast"));
  assert.deepEqual(results.comparison.clips, reference.clips);
  for (const [i, { camera, tick }] of results.comparison.checkpoints.entries()) {
    assert.equal(tick, reference.checkpoints[i].tick);
    const delta = Math.hypot(...camera.map((y, axis) => y - reference.checkpoints[i].camera[axis]));
    cameraDeltas.push(delta);
    assert.ok(delta < 0.01, `Camera mismatch at tick ${tick}: ${delta} m`);
  }
  await before.context.close();
  results.comparison.maxCameraDelta = Math.max(...cameraDeltas);

  const fixed = await session("fixed", { fixed: true });
  await fixedShots(fixed);
  await fixed.context.close();

  const phone = await session("phone", { phone: true });
  results.phone = await verifyRide(phone, rides.approach, { name: "phone", image: true });
  await phone.context.close();
  assert.deepEqual(errors, []);

  await writeFile(resolve(out, "replay.json"), JSON.stringify({ fixedHz: 60, filmFps: 30, rides }, null, 2) + "\n");
  await writeFile(resolve(out, "browser-qa.json"), JSON.stringify({ device, browser: browser.version(), loads, results, grades, errors }, null, 2) + "\n");
  if (film) {
    const encode = spawnSync("ffmpeg", [
      "-y", "-loglevel", "error", "-framerate", "30", "-i", resolve(out, "before/%04d.jpg"),
      "-framerate", "30", "-i", resolve(out, "after/%04d.jpg"), "-filter_complex", "hstack",
      "-c:v", "libx264", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
      resolve(out, "north-avenue-75m-ab.mp4"),
    ], { stdio: "inherit" });
    assert.equal(encode.status, 0);
  }
} finally {
  await browser?.close();
  await server.close();
}
