// Play the recorded input plans in the normal level and capture a 30 fps matched cut.
// Start Vite on loopback before running this script.
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { chromium } from "@playwright/test";
import { rides } from "./replay.mjs";
import { projectOnLine } from "../../src/playtest/trail-script.js";

const options = new Set(process.argv.slice(2));
const captureOnly = options.has("--capture-only");
const verifyOnly = options.has("--verify-only");
const output = resolve(process.env.ATL_ZONE3_EVIDENCE ?? "reports/eastside-zone3");
const server = process.env.ATL_ZONE3_URL ?? "http://127.0.0.1:5193/";
const ffmpeg = process.env.ATL_ZONE3_FFMPEG ?? "ffmpeg";
const videoCache = mkdtempSync(join(tmpdir(), "eastside-zone3-frames-"));
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--use-angle=metal", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"],
});
const viewport = { width: 1280, height: 720 };
const plans = rides();
const comparison = plans[0];
const desktopFlags = "level=beltline&skater=nia&quality=high&governor=0&run=free&mute=1";
const report = { rides: {}, errors: [] };
mkdirSync(output, { recursive: true });

async function open(settings = "", controlled = true) {
  const page = await browser.newPage({ viewport });
  page.on("pageerror", (error) => report.errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error" && /Eastside zone 3|Blender detail failed|WebGL/.test(message.text())) report.errors.push(message.text());
  });
  if (controlled) await page.addInitScript(() => {
    let serial = 0;
    let pending = new Map();
    let time;
    const dt = 1000 / 60 + 0.0000001;
    window.requestAnimationFrame = (callback) => (pending.set(++serial, callback), serial);
    window.cancelAnimationFrame = (id) => pending.delete(id);
    window.captureTick = (steps = 1) => {
      time = (time ?? performance.now()) + steps * dt;
      const callbacks = pending;
      pending = new Map();
      for (const callback of callbacks.values()) callback(time);
    };
  });
  await page.goto(new URL(`?${desktopFlags}${settings}`, server).href);
  await page.waitForFunction(() => window.__atl?.skaterModel?.loaded && window.__atl?.level.props?.loaded,
    null, { polling: 100, timeout: 60000 });
  if (controlled) await page.evaluate(() => window.captureTick());
  return page;
}

async function waitForArt(page, names) {
  await page.waitForFunction((assets) => assets.every((key) => __atl.level.zone3[key] === "ready"), names,
    { polling: 100, timeout: 45000 });
}

async function startRide(page, ride, assets = []) {
  await page.evaluate((start) => {
    __atl.resetSkater(start.position, start.yaw);
    window.captureTick();
  }, ride.start);
  if (assets.length) await waitForArt(page, assets);
  await page.evaluate(({ script, start }) => { window.rideDone = __atl.runScript(script, start); }, ride);
}

function assertEnd(ride, result) {
  const distance = Math.hypot(...ride.end.map((value, index) => value - result.end[index]));
  assert.ok(distance < 0.12, `${ride.name} browser end was ${distance.toFixed(3)} m from plan`);
  assert.equal(result.stats.falls + result.stats.respawns, 0, ride.name);
  assert.ok(result.camera.every(({ x, y, z }) => Math.abs(x) < 1 && Math.abs(y) < 1 && z < 1),
    `${ride.name} kept Nia in frame`);
}

const pictures = {
  "comparison-75m": ["ralph-southbound", 566],
  "ralph-northbound": ["ralph-northbound", 620],
  "willoughby-to-skatepark": ["willoughby-turn", 158],
  "park-pad": ["skatepark-pad", 112],
  "park-bank": ["skatepark-bank", 68],
  "park-return-to-trail": ["skatepark-east-exit", 625],
  "freedom-east-path": ["freedom-east-path", 289],
  "east-avenue-curb-ramps": ["east-avenue-crossing", 160],
  "willoughby-street-to-field": ["willoughby-public-drive", 1220],
};

const needed = {
  "comparison-75m": ["ralph-mcgill", "corridor"],
  "ralph-northbound": ["ralph-mcgill", "corridor"],
  "corridor-to-spawn": ["ralph-mcgill", "corridor"],
  "willoughby-to-skatepark": ["corridor", "skatepark"],
  "park-pad": ["skatepark"], "park-bank": ["skatepark"],
  "park-return-to-trail": ["skatepark", "freedom"],
  "freedom-east-path": ["freedom", "south-join"], "freedom-east-return": ["freedom", "south-join"],
  "freedom-to-south-seam": ["freedom", "south-join"],
  "east-avenue-curb-ramps": ["south-join"],
  "willoughby-street-to-field": ["skatepark"],
};

async function verifyRide(page, ride) {
  await startRide(page, ride, needed[ride.name] ?? []);
  const [image, tick] = pictures[ride.name] ?? [];
  const batches = [
    Math.min(tick ?? 0, ride.ticks),
    ride.ticks + 1,
  ];
  const result = { camera: [], grounds: {}, height: -Infinity, airborneSamples: 0, maxPathError: 0 };
  for (const limit of batches) {
    const samples = await page.evaluate((limit) => {
      const samples = [];
      __atl.recorder.start(1);
      while (__atl.skater.tick < limit) {
        window.captureTick(Math.min(3, limit - __atl.skater.tick));
        const { position, groundId, state } = __atl.skater;
        samples.push({ position, groundId, state });
      }
      return { samples, camera: __atl.recorder.stop() };
    }, limit);
    result.camera.push(...samples.camera);
    for (const { position, groundId, state } of samples.samples) {
      result.height = Math.max(result.height, position[1]);
      result.maxPathError = Math.max(result.maxPathError, projectOnLine(ride.line, position[0], position[2]).d);
      if (groundId) result.grounds[groundId] = (result.grounds[groundId] ?? 0) + 1;
      if (state === "air") result.airborneSamples += 1;
    }
    if (image && limit === tick) await page.screenshot({ path: join(output, `${image}.png`) });
  }
  const end = await page.evaluate(async () => {
    const state = await window.rideDone;
    return { end: state.position, stats: state.stats, events: __atl.events, colliders: __atl.physics.colliderCount, render: __atl.rendererInfo };
  });
  Object.assign(result, end);
  assertEnd(ride, result);
  const expectedGrounds = Object.entries(ride.surfaces).filter(([id, count]) => id !== "air" && count >= 10);
  for (const [id] of expectedGrounds) assert.ok(result.grounds[id], `${ride.name} rolled on ${id}`);
  assert.ok(result.maxPathError <= Math.max(1.35, ride.offPath + 0.16), `${ride.name} stayed on the intended line`);
  const count = result.camera.length;
  const wallHits = result.camera.filter(({ wallHit }) => wallHit).length;
  delete result.camera;
  report.rides[ride.name] = { ...result, cameraSamples: count, wallHits };
  console.log(`${ride.name} · ${ride.s.toFixed(2)} m · ${count} camera samples`);
}

async function verifyLevel() {
  const page = await open("", false);
  await waitForArt(page, ["freedom", "skatepark"]);
  const opening = await page.evaluate(() => ({
    spawn: __atl.level.spawn, quality: __atl.quality, look: __atl.look, gpu: __atl.gpu, skater: __atl.skaterModel.name,
    art: __atl.level.zone3, colliders: __atl.physics.colliderCount, camera: __atl.cameraPosition,
  }));
  assert.deepEqual(opening.spawn.position, [337.07, 24.26, -1.3]);
  assert.equal(opening.look, "pbr");
  assert.equal(opening.skater, "nia");
  await page.screenshot({ path: join(output, "freedom-normal-spawn.png") });
  report.opening = opening;
  await page.close();

  const play = await open("&npcs=0&cars=0");
  for (const ride of plans) await verifyRide(play, ride);
  assert.deepEqual(report.rides["park-pad"].events.filter(({ type }) => type === "snap").map(({ id }) => id),
    ["zone3:skatepark:manual-pad"]);
  assert.ok(report.rides["park-pad"].events.some(({ type, groundId }) => type === "land" && groundId === "zone3:skatepark:street-course"));
  assert.ok(report.rides["park-bank"].height >= plans.find(({ name }) => name === "park-bank").start.position[1] + 0.55);
  assert.equal(report.rides["corridor-to-spawn"].airborneSamples, 0);
  assert.equal(report.rides["ralph-northbound"].airborneSamples, 0);
  await play.close();

  const overhead = await open("&view=fixed&npcs=0&cars=0");
  await waitForArt(overhead, ["freedom", "skatepark"]);
  await overhead.evaluate(() => {
    __atl.setFixedCamera(259, 133, 34, 267, 22, -35);
    window.captureTick();
  });
  await overhead.screenshot({ path: join(output, "skatepark-overhead.png") });
  await overhead.close();
}

async function capture(variant) {
  const rendered = join(videoCache, variant);
  mkdirSync(rendered);
  const page = await open(`&npcs=0&cars=0${variant === "base" ? "&zone3=base" : ""}`);
  await page.addStyleTag({ content: "#hud, #shell-info { visibility: hidden; }" });
  await page.evaluate((name) => {
    const label = document.createElement("div");
    label.textContent = name;
    label.style.cssText = "position:fixed;bottom:20px;left:20px;padding:8px 14px;color:white;background:#17252b;font:600 15px system-ui;border-radius:4px;z-index:100";
    document.body.append(label);
  }, variant === "base" ? "Base Eastside PBR" : "Zone 3 PBR");
  await startRide(page, comparison, variant === "base" ? [] : needed[comparison.name]);
  const session = await page.context().newCDPSession(page);
  // Keep the normal game camera and animation. Advance two 60 Hz ticks
  // between each 30 fps native-resolution capture.
  const frames = Math.floor(comparison.ticks / 2);
  const camera = [];
  for (let i = 0; i < frames; i += 1) {
    const state = await page.evaluate(() => {
      window.captureTick();
      window.captureTick();
      return {
        position: __atl.skater.position, camera: __atl.cameraPosition, tick: __atl.skater.tick,
        clip: __atl.skaterModel.clip,
      };
    });
    const shot = await session.send("Page.captureScreenshot", { format: "jpeg", quality: 90, fromSurface: true });
    writeFileSync(join(rendered, `frame-${String(i + 1).padStart(4, "0")}.jpg`), shot.data, "base64");
    camera.push(state);
    if ((i + 1) % 90 === 0) console.log(`${variant} comparison · ${i + 1}/${frames} frames`);
  }
  await page.evaluate(() => window.captureTick(2));
  const result = await page.evaluate(async () => {
    const state = await window.rideDone;
    return { end: state.position, stats: state.stats, colliders: __atl.physics.colliderCount };
  });
  assertEnd(comparison, { ...result, camera: [] });
  await page.screenshot({ path: join(output, `ralph-comparison-${variant}.png`) });
  await page.close();
  return { camera, ...result };
}

try {
  if (!captureOnly) await verifyLevel();
  if (!verifyOnly) {
    const base = await capture("base");
    const art = await capture("pbr");
    assert.equal(art.colliders, base.colliders);
    assert.deepEqual(art.end, base.end);
    assert.ok(art.camera.every((frame, i) => frame.tick === base.camera[i].tick && frame.clip === base.camera[i].clip));
    const maxCameraDelta = Math.max(...art.camera.map(({ camera }, i) => Math.hypot(...camera.map((v, k) => v - base.camera[i].camera[k]))));
    const maxPositionDelta = Math.max(...art.camera.map(({ position }, i) => Math.hypot(...position.map((v, k) => v - base.camera[i].position[k]))));
    assert.ok(maxCameraDelta < 0.001 && maxPositionDelta < 0.001);
    const movie = join(output, "ralph-mcgill-75m-comparison.mp4");
    const result = spawnSync(ffmpeg, [
      "-hide_banner", "-loglevel", "error", "-y",
      "-framerate", "30", "-i", join(videoCache, "base", "frame-%04d.jpg"),
      "-framerate", "30", "-i", join(videoCache, "pbr", "frame-%04d.jpg"),
      "-filter_complex", "[0:v][1:v]hstack=inputs=2", "-c:v", "libx264", "-preset", "medium", "-crf", "20",
      "-pix_fmt", "yuv420p", "-movflags", "+faststart", movie,
    ], { stdio: "inherit" });
    assert.equal(result.status, 0, String(result.error ?? "FFmpeg comparison encoding failed"));
    report.comparison = { frames: art.camera.length, meters: comparison.s, maxCameraDelta, maxPositionDelta,
      position: art.end, colliders: art.colliders, firstClip: art.camera[0].clip, lastClip: art.camera.at(-1).clip,
      clips: [...new Set(art.camera.map(({ clip }) => clip))], viewport, fps: 30 };
  }
  assert.deepEqual(report.errors, []);
} finally {
  await browser.close();
  writeFileSync(join(output, captureOnly ? "comparison.json" : "browser-qa.json"), JSON.stringify(report, null, 2) + "\n");
  writeFileSync(join(output, "replay.json"), JSON.stringify({ hz: 60, rides: plans }, null, 2) + "\n");
}
