import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import { rides, geometryReport } from "./routes.mjs";

const capture = process.argv.includes("--comparison");
const out = resolve(process.env.ATL_ZONE4_REPORT ?? "reports/eastside-zone4");
const server = process.env.ATL_ZONE4_URL ?? `http://127.0.0.1:${capture ? 5244 : 5245}/`;
const viewport = { width: 1280, height: 720 };
const plans = rides();
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-unsafe-swiftshader"] });
const report = { browser: browser.version(), viewport, errors: [], rides: {} };
const checks = {
  "bridge-to-inman-village": ["w44062174", "w44062166", "w93729375"],
  "bridge-to-alaska": ["w638316217", "w1510444346", "zone4:alaska:east-landing", "w9278236"],
  "alaska-crosswalk": ["w638312732", "w41545422", "zone4:highland:north-landing", "w1510444346"],
  "bernina-neighborhood": ["w83291377", "w1431135523", "w1043074286"],
  "steel-at-grade-access": ["w83291377", "w1431140283", "w208783340", "w44062166"],
  "freedom-park-to-sampson": ["w44851091", "w30977521"],
  "montag-access": ["w83291377", "w1431135522", "w9239208"],
  "through-zone": ["w83291377"],
};
const stops = {
  "bridge-to-inman-village": [110, "bridge-eastbound"],
  "bridge-to-inman-village-return": [930, "inman-westbound"],
  "bridge-to-alaska": [155, "bridge-westbound"],
  "alaska-crosswalk": [140, "alaska-crossing"],
  "bernina-neighborhood": [320, "bernina-approach"],
  "steel-at-grade-access": [52, "steel-approach"],
  "freedom-park-to-sampson": [260, "freedom-park-trail"],
  "montag-access": [230, "montag-turn"],
  "through-zone": [1100, "painted-park"],
};
mkdirSync(out, { recursive: true });

function write(name, data) {
  writeFileSync(join(out, name), JSON.stringify(data, null, 2) + "\n");
}

async function open(search, fixedClock = true) {
  const page = await browser.newPage({ viewport });
  page.on("pageerror", (e) => report.errors.push(String(e)));
  page.on("console", (m) => {
    if (["warning", "error"].includes(m.type()) && /Eastside Zone 4|WebGL context lost/.test(m.text())) report.errors.push(m.text());
  });
  if (fixedClock) await page.addInitScript(() => {
    let nextId = 0;
    let queued = new Map();
    let time;
    window.requestAnimationFrame = (callback) => (queued.set(++nextId, callback), nextId);
    window.cancelAnimationFrame = (id) => queued.delete(id);
    window.stepZone4 = (n = 1) => {
      time = (time ?? performance.now()) + n * (1000 / 60 + 1e-7);
      const callbacks = queued;
      queued = new Map();
      for (const callback of callbacks.values()) callback(time);
    };
  });
  await page.goto(new URL(`?${search}`, server).href);
  await page.waitForFunction((stepped) => {
    if (stepped) window.stepZone4();
    return window.__atl?.skaterModel?.loaded && __atl.level.props?.loaded;
  }, fixedClock, { timeout: 75000, polling: 100 });
  return page;
}

async function position(page, start) {
  await page.evaluate(({ position, yaw }) => {
    __atl.resetSkater(position, yaw);
    window.stepZone4();
  }, start);
}

async function art(page, keys) {
  await page.waitForFunction((keys) => keys.every((key) => __atl.level.zone4[key] === "ready"), keys, { timeout: 45000, polling: 100 });
}

async function start(page, plan) {
  await page.evaluate(({ script, start }) => { window.zone4Result = __atl.runScript(script, start); }, plan);
}

async function runTo(page, tick) {
  return page.evaluate((tick) => {
    const surfaces = {};
    let air = 0;
    __atl.recorder.start(1);
    while (__atl.skater.tick < tick) {
      window.stepZone4(Math.min(3, tick - __atl.skater.tick));
      const { groundId, state } = __atl.skater;
      if (groundId) surfaces[groundId] = (surfaces[groundId] ?? 0) + 1;
      if (state === "air") air++;
    }
    const camera = __atl.recorder.stop();
    const deck = camera.filter(({ skater: [x, y, z] }) => x > 104 && x < 190 && y > 32.5 && z > 367 && z < 388);
    return { surfaces, air, wallHits: camera.filter(({ wallHit }) => wallHit !== null).length, cameraFrames: camera.length,
      deckFrames: deck.length, deckOffscreen: deck.filter(({ x, y, z }) => Math.abs(x) >= 1 || Math.abs(y) >= 1 || z >= 1 || z <= -1).length,
      deckClipped: deck.filter(({ camera, skater }) => Math.hypot(...camera.map((v, i) => v - skater[i])) < 2.5).length };
  }, tick);
}

async function ride(page, plan) {
  await position(page, plan.start);
  await start(page, plan);
  const [tick, still] = stops[plan.name] ?? [0, null];
  const first = await runTo(page, tick);
  if (still) await page.screenshot({ path: join(out, `${still}.jpg`), quality: 92 });
  const last = await runTo(page, plan.ticks + 1);
  const result = await page.evaluate(async () => {
    const state = await window.zone4Result;
    return { end: state.position, stats: state.stats, colliders: __atl.physics.colliderCount, art: __atl.level.zone4 };
  });
  result.distance = plan.distance;
  result.ticks = plan.ticks;
  result.endDelta = Math.hypot(...result.end.map((n, i) => n - plan.end[i]));
  const ids = new Set([...Object.keys(first.surfaces), ...Object.keys(last.surfaces)]);
  result.surfaces = Object.fromEntries([...ids].map((id) => [id, (first.surfaces[id] ?? 0) + (last.surfaces[id] ?? 0)]));
  for (const metric of ["air", "wallHits", "cameraFrames", "deckFrames", "deckOffscreen", "deckClipped"]) result[metric] = first[metric] + last[metric];
  report.rides[plan.name] = result;
  assert.equal(result.stats.falls + result.stats.respawns, 0, plan.name);
  assert.ok(result.endDelta < 0.18, `${plan.name} deviated by ${result.endDelta.toFixed(2)} m`);
  assert.equal(result.deckOffscreen + result.deckClipped, 0, `${plan.name} lost the close camera on the bridge`);
  for (const id of checks[plan.name.replace(/-return$/, "")] ?? []) assert.ok(result.surfaces[id] > 0, `${plan.name} missed ${id}`);
  console.log(`${plan.name} ${result.distance.toFixed(2)} m · ${result.air} airborne samples · ${result.wallHits} camera wall contacts`);
}

const playFlags = "level=beltline&quality=high&run=free&governor=0&mute=1";
const clear = "&cars=0&npcs=0&peds=0";
const hidePrompts = "#hud, #shell-info, #landmark-banner, #teach { visibility: hidden; }";

async function compiled() {
  const smoke = await open(playFlags, false);
  report.defaultSpawn = await smoke.evaluate(() => ({ name: __atl.skaterModel.name, look: __atl.look, gpu: __atl.gpu,
    position: __atl.level.spawn.position, assets: __atl.level.zone4 }));
  assert.equal(report.defaultSpawn.name, "nia");
  assert.equal(report.defaultSpawn.look, "pbr");
  assert.equal(report.defaultSpawn.assets.highland, "idle");
  let release;
  const pausedTransfer = new Promise((resolve) => { release = resolve; });
  await smoke.route("**/highland-current-*.glb", async (route) => {
    await pausedTransfer;
    await route.continue();
  }, { times: 1 });
  const start = plans.find(({ name }) => name === "bridge-to-inman-village").start;
  await smoke.evaluate(({ position, yaw }) => __atl.resetSkater(position, yaw), start);
  try {
    await smoke.waitForFunction(() => __atl.level.zone4.highland === "loading", null, { timeout: 12000 });
    report.whileHighlandLoads = await smoke.evaluate(([x, y, z]) => ({ status: __atl.level.zone4.highland, deck: __atl.level.sample(x, z, y) }), start.position);
    assert.equal(report.whileHighlandLoads.deck.id, "w44062174");
    await smoke.screenshot({ path: join(out, "highland-fallback.jpg"), quality: 92 });
  } finally {
    release();
  }
  await art(smoke, ["highland", "landings", "south-trail", "painted-park"]);
  report.atHighland = await smoke.evaluate(() => __atl.level.zone4);
  report.bridgeOverlayMeshes = await smoke.evaluate(() => {
    const highland = __atl.scene.getObjectByName("Eastside Zone 4").getObjectByName("highland");
    const meshes = {};
    highland.traverse(({ isMesh, visible, name, userData }) => {
      if (isMesh && /roadway asphalt|sidewalk concrete|painted handrail/.test(userData.name ?? name)) {
        meshes[userData.name ?? name] = visible;
      }
    });
    return meshes;
  });
  assert.deepEqual(report.bridgeOverlayMeshes, {
    "Trail_Highland roadway asphalt PBR": false,
    "Trail_Highland sidewalk concrete PBR": false,
    "Highland painted handrail PBR": true,
  });
  await smoke.close();

  const page = await open(playFlags + clear);
  const comparison = plans[0];
  await position(page, comparison.start);
  await art(page, ["highland", "landings", "south-trail", "painted-park"]);
  for (const plan of plans.slice(1)) await ride(page, plan);
  await art(page, ["bernina", "steel", "freedom-west"]);
  await page.close();

  const overhead = await open(playFlags + clear + "&view=fixed");
  await overhead.addStyleTag({ content: hidePrompts });
  for (const [name, camera, assets] of [
    ["highland-overhead", [133, 136, 454, 153, 29, 373], ["highland", "landings", "south-trail"]],
    ["bernina-overhead", [264, 97, 221, 289, 25, 182], ["bernina", "steel"]],
    ["alaska-stair", [59.4, 32.3, 417.6, 55.65, 30.57, 425.03], ["landings", "south-trail"]],
  ]) {
    await overhead.evaluate((args) => { __atl.setFixedCamera(...args); window.stepZone4(); }, camera);
    await art(overhead, assets);
    await overhead.evaluate(() => window.stepZone4());
    await overhead.screenshot({ path: join(out, `${name}.jpg`), quality: 92 });
  }
  await overhead.close();
  write("seams.json", geometryReport());
  write("replay.json", { hz: 60, rides: plans });
}

async function comparisonTake(plan, variant, folder) {
  const page = await open(playFlags + clear + (variant === "before" ? "&eastside-art=before" : ""));
  await position(page, plan.start);
  if (variant === "before") {
    assert.ok(Object.values(await page.evaluate(() => __atl.level.zone4)).every((state) => state === "disabled"));
  } else await art(page, ["landings", "highland", "painted-park", "south-trail"]);
  await page.addStyleTag({ content: hidePrompts });
  await page.evaluate((variant) => {
    const label = document.createElement("div");
    label.textContent = variant === "before" ? "Existing Eastside PBR" : "Zone 4 PBR";
    label.style.cssText = "position:fixed;bottom:22px;left:22px;padding:9px 14px;background:#162424;color:white;font:600 15px system-ui;border-radius:4px;z-index:100";
    document.body.append(label);
  }, variant);
  await start(page, plan);
  const session = await page.context().newCDPSession(page);
  const frames = [];
  for (let frame = 0; frame < Math.floor(plan.ticks / 2); frame++) {
    frames.push(await page.evaluate(() => {
      window.stepZone4();
      window.stepZone4();
      return { position: __atl.skater.position, camera: __atl.cameraPosition, tick: __atl.skater.tick, clip: __atl.skaterModel.clip };
    }));
    const shot = await session.send("Page.captureScreenshot", { format: "jpeg", quality: 90, fromSurface: true });
    writeFileSync(join(folder, `${variant}-${String(frame + 1).padStart(4, "0")}.jpg`), shot.data, "base64");
    if (frame === 79) await page.screenshot({ path: join(folder, `${variant}-still.jpg`), quality: 94 });
    if ((frame + 1) % 100 === 0) console.log(`${variant} ${frame + 1} frames`);
  }
  await page.evaluate(() => window.stepZone4(3));
  const result = await page.evaluate(async () => {
    const state = await window.zone4Result;
    return { end: state.position, stats: state.stats, colliders: __atl.physics.colliderCount };
  });
  await page.close();
  return { frames, ...result };
}

async function compare() {
  const plan = plans[0];
  const folder = mkdtempSync(join(tmpdir(), "atl-eastside-zone4-frames-"));
  try {
    const before = await comparisonTake(plan, "before", folder);
    const after = await comparisonTake(plan, "after", folder);
    assert.deepEqual(before.end, after.end);
    assert.equal(before.colliders, after.colliders);
    assert.equal(before.frames.length, after.frames.length);
    let maxCameraDelta = 0;
    for (let i = 0; i < after.frames.length; i++) {
      const a = after.frames[i];
      const b = before.frames[i];
      assert.equal(a.tick, b.tick);
      assert.equal(a.clip, b.clip);
      assert.deepEqual(a.position, b.position);
      maxCameraDelta = Math.max(maxCameraDelta, Math.hypot(...a.camera.map((v, k) => v - b.camera[k])));
    }
    assert.ok(maxCameraDelta < 0.001, `Matched camera positions differ by ${maxCameraDelta} m`);
    assert.equal(after.stats.falls + after.stats.respawns, 0);
    const ffmpeg = process.env.ATL_ZONE4_FFMPEG ?? "ffmpeg";
    execFileSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-framerate", "30",
      "-i", join(folder, "before-%04d.jpg"), "-framerate", "30", "-i", join(folder, "after-%04d.jpg"),
      "-filter_complex", "hstack=inputs=2", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", join(out, "highland-75m.mp4")]);
    execFileSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-i", join(folder, "before-still.jpg"),
      "-i", join(folder, "after-still.jpg"), "-filter_complex", "hstack=inputs=2", "-q:v", "2", join(out, "highland-matched.jpg")]);
    report.comparison = { distance: plan.distance, frames: after.frames.length, fps: 30, maxSkaterPositionDelta: 0, maxCameraDelta,
      collidersEach: after.colliders, matchedClips: [...new Set(after.frames.map(({ clip }) => clip))], end: after.end };
  } finally {
    rmSync(folder, { force: true, recursive: true });
  }
}

try {
  if (capture) await compare();
  else await compiled();
  assert.deepEqual(report.errors, []);
} finally {
  await browser.close();
  write(capture ? "comparison.json" : "browser.json", report);
}
