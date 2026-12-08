import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { rides } from "./replay.mjs";

const mode = process.argv[2];
if (!["review", "compiled", "compare"].includes(mode)) {
  throw new Error("Usage: node scripts/zones/eastside-zone-2/browser.mjs review|compiled|compare");
}
const origin = process.env.ZONE2_ORIGIN ?? ("http://127.0.0.1:" + (mode === "compiled" ? 42626 : 42625));
const evidence = resolve(process.env.ZONE2_EVIDENCE ?? "reports/eastside-zone-2");
await mkdir(evidence, { recursive: true });
const scratch = await mkdtemp(join(tmpdir(), "eastside-zone2-"));
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-webgl", "--disable-dev-shm-usage"] });
const faults = [];
const requests = {};
const plans = Object.fromEntries(rides().map((ride) => [ride.name, ride]));

function options(before, fixed, population) {
  const opts = new URLSearchParams({ mute: "1", governor: "0", quality: "high", date: "05-20", time: "15.25" });
  if (!population) Object.entries({ npcs: "0", skaters: "0", cars: "0" }).forEach(([key, value]) => opts.set(key, value));
  if (before) opts.set("eastside-art", "before");
  if (fixed) {
    opts.set("view", "fixed");
    opts.set("cam", fixed.join(","));
  }
  return opts;
}

async function open(label, { before = false, fixed = null, population = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1152, height: 648 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const receipts = requests[label] = [];
  page.on("pageerror", (error) => faults.push(`${label}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" || message.text().includes("could not load")) faults.push(`${label}: ${message.text()}`);
  });
  page.on("response", (response) => {
    const asset = new URL(response.url()).pathname;
    if (/\/(park|east|gateway|west|legacy-angier|legacy-junction|legacy-common-ground|legacy-factory)(-[\w-]+)?\.glb$/.test(asset)) {
      receipts.push({ asset: asset.split("/").at(-1), status: response.status() });
    }
  });
  await page.addInitScript(() => {
    const native = window.requestAnimationFrame.bind(window);
    let frame;
    let now;
    window.requestAnimationFrame = (fn) => native((time) => {
      if (now === undefined) fn(time);
      else frame = fn;
    });
    window.zone2Clock = {
      async pause() {
        if (now !== undefined) return;
        now = await new Promise(native);
        while (!frame) await new Promise(native);
        window.requestAnimationFrame = (fn) => { frame = fn; };
      },
      synchronize() {
        now = 1000;
        frame(now);
      },
      step(ticks = 1) {
        now += ticks * 1000 / 60;
        frame(now);
      },
    };
  });
  await page.goto(`${origin}/?${options(before, fixed, population)}`);
  await page.waitForFunction(() => window.__atl?.skaterModel.loaded && __atl.level.props.loaded && __atl.frames > 20,
    null, { timeout: 120000 });
  assert.equal(await page.evaluate(() => __atl.look), "pbr");
  await page.addStyleTag({ content: "body * { visibility: hidden !important } canvas { visibility: visible !important }" });
  return { page, context, cdp: await context.newCDPSession(page), receipts };
}

async function ready(page, expected) {
  await page.waitForFunction((ids) => ids.every((id) => __atl.level.zone2[id] === "ready"),
    expected, { timeout: 120000 });
}

async function screenshot(session, path) {
  const { data } = await session.cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 94 });
  await writeFile(path, Buffer.from(data, "base64"));
}

async function play(session, plan, { frameDir, milestone } = {}) {
  const { page } = session;
  if (frameDir) await mkdir(frameDir);
  await page.evaluate(async ({ script, start, synchronize }) => {
    await zone2Clock.pause();
    if (synchronize) {
      // The paused game clears its fixed-step accumulator on a rendered
      // frame. Reset the replay clock as well so clip locks and blends
      // see identical render intervals in Before and After.
      __atl.photo.open();
      zone2Clock.synchronize();
      __atl.photo.close();
    }
    window.zone2Replay = __atl.runScript(script, start);
  }, { ...plan, synchronize: Boolean(frameDir) });
  const samples = [];
  let visitedPark = false;
  let seenCrossing = false;
  let maxProjection = 0;
  let shot = false;
  let captureIndex = 0;
  let nonRolling = 0;
  const stride = frameDir ? 4 : 90;
  for (let i = 0; i < plan.ticks; i += stride) {
    const sample = await page.evaluate(({ count, simStepsPerFrame }) => {
      const surfaces = [];
      let maxProjection = 0;
      let nonRolling = 0;
      for (let frame = 0; frame < count; frame += simStepsPerFrame) {
        zone2Clock.step(Math.min(simStepsPerFrame, count - frame));
        if (__atl.skater.state !== "rolling") nonRolling++;
        const ndc = __atl.projectSkater();
        maxProjection = Math.max(maxProjection, Math.abs(ndc.x), Math.abs(ndc.y));
        surfaces.push(__atl.skater.groundId);
      }
      const { tick, position, yaw, state, stats } = __atl.skater;
      return { tick, position, yaw, state, stats, maxProjection, nonRolling, surfaces, camera: __atl.cameraPosition,
        cameraState: __atl.cameraState, pose: __atl.skaterRotation, clip: __atl.skaterModel.clip, weights: __atl.skaterModel.weights };
    }, { count: Math.min(stride, plan.ticks - i), simStepsPerFrame: frameDir ? 1 : 4 });
    maxProjection = Math.max(maxProjection, sample.maxProjection);
    nonRolling += sample.nonRolling;
    if (frameDir) {
      captureIndex++;
      await screenshot(session, join(frameDir, `${String(captureIndex).padStart(4, "0")}.jpg`));
      samples.push(sample);
    }
    seenCrossing ||= sample.surfaces.includes("w9276186");
    visitedPark ||= sample.surfaces.includes("w182470303") || sample.surfaces.includes("w182470301");
    if (milestone && !shot && sample.tick >= milestone.tick) {
      await screenshot(session, join(evidence, milestone.name + ".jpg"));
      shot = true;
    }
    if (sample.tick % 1800 < stride && sample.tick >= 1800 && !frameDir) console.log(plan.name, sample.tick);
  }
  const state = await page.evaluate(async () => {
    zone2Clock.step();
    zone2Clock.step();
    const { tick, position, stats, state } = await zone2Replay;
    return { tick, position, stats, state, events: __atl.events.map(({ type }) => type) };
  });
  assert.equal(state.tick, plan.ticks);
  const delta = Math.hypot(...state.position.map((value, i) => value - plan.end[i]));
  assert.ok(delta < 0.015, `${plan.name} diverged ${delta.toFixed(4)} m from controller plan at ${state.position} vs ${plan.end}`);
  assert.equal(state.stats.falls + state.stats.respawns + state.stats.bonks, 0, plan.name);
  assert.equal(state.state, "rolling");
  assert.equal(nonRolling, 0, `${plan.name} left rolling state`);
  assert.ok(maxProjection < 1, `${plan.name} lost Nia from the camera (${maxProjection})`);
  if (/trail-to-park|park-to-trail/.test(plan.name)) assert.ok(visitedPark && seenCrossing);
  return { ...state, ...(!frameDir ? {} : { samples }), maxProjection, delta, visitedPark, seenCrossing };
}

const fixedShots = {
  "park-overhead": [-218, 87, -417, -165, 3.5, -421],
  "park-waterside": [-170.5, 5.45, -504.6, -166.2, 3.8, -475.6],
  "park-south-terraces": [-177.8, 11.0, -345.8, -158.5, 5.5, -369.6],
  "north-angier-crossing": [-29, 13.5, -491, -53, 9.9, -483.6],
  "gateway-overhead": [-5, 78, -529, 1, 13.0, -487],
  "angier-springs-frontage": [147, 25.8, -493, 111.1, 24.0, -462.8],
  "telephone-factory-frontage": [250.4, 23.2, -310, 234.9, 26.6, -343.2],
};

async function stills() {
  const session = await open("fixed-cameras", { fixed: fixedShots["park-overhead"] });
  for (const [name, pose] of Object.entries(fixedShots)) {
    await session.page.evaluate((pose) => { __atl.setFixedCamera(...pose); }, pose);
    const required = name.startsWith("park") ? ["park"] : ["gateway", ...(name.startsWith("telephone") ? ["east"] : [])];
    await ready(session.page, required);
    await session.page.evaluate(async () => {
      for (let i = 0; i < 16; i++) await new Promise(requestAnimationFrame);
    });
    await screenshot(session, join(evidence, name + ".jpg"));
  }
  await session.context.close();
}

function ffmpeg(args) {
  const result = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || result.error?.message || "FFmpeg could not encode the comparison");
}

let finished = false;
try {
  if (mode === "review") await stills();
  if (mode === "compiled") {
    const session = await open("compiled");
    const start = await session.page.evaluate(() => ({ zone2: __atl.level.zone2, render: __atl.render, gpu: __atl.gpu, skater: __atl.skaterModel.name }));
    assert.ok(Object.values(start.zone2).every((state) => state === "idle"));
    assert.equal(session.receipts.length, 0);
    // Hold the replacement response once. The baked trail and playable
    // ground must remain available until the asset can attach.
    let unblock;
    const gate = new Promise((resolve) => { unblock = resolve; });
    await session.page.route(/\/gateway-[\w-]+\.glb$/, async (route) => {
      await gate;
      await route.continue();
    });
    await session.page.evaluate(() => __atl.fastTravel(41, -528));
    await session.page.waitForFunction(() => __atl.level.zone2.gateway === "loading");
    assert.equal(await session.page.evaluate(() => __atl.scene.getObjectByName("Eastside Zone 2 gateway") === undefined), true);
    assert.equal(await session.page.evaluate(() => __atl.level.sample(45.44, -520.99).id), "w83294499");
    await screenshot(session, join(evidence, "streaming-fallback.jpg"));
    unblock();
    await ready(session.page, ["gateway", "legacy-junction"]);
    const results = {};
    for (const name of ["trail-to-park", "park-to-trail", "park-lower-loop", "angier-springs", "ralph-bridge-handoff", "ralph-bridge-northbound"]) {
      const shot = name === "park-lower-loop" ? { tick: 540, name: "park-skate-height" } :
        name === "trail-to-park" ? { tick: 1190, name: "gateway-skate-height" } : null;
      results[name] = await play(session, plans[name], { milestone: shot });
      console.log("compiled", name, JSON.stringify({ end: results[name].position, delta: results[name].delta }));
    }
    const loaded = await session.page.evaluate(() => __atl.level.zone2);
    assert.ok(["park", "gateway", "legacy-angier", "legacy-junction", "legacy-common-ground"].every((id) => loaded[id] === "ready"));
    await session.context.close();
    await stills();
    const populated = await open("compiled-populated", { population: true });
    await populated.page.evaluate(() => __atl.fastTravel(41, -528));
    await ready(populated.page, ["gateway", "legacy-junction"]);
    const populatedRun = await play(populated, plans["trail-to-park"]);
    await populated.context.close();
    assert.deepEqual(faults, []);
    assert.ok(Object.values(requests).flat().every(({ status }) => status === 200 || status === 304));
    await writeFile(join(evidence, "compiled.json"), JSON.stringify({ start, loaded, requests, results, populatedRun, faults }, null, 2) + "\n");
    await writeFile(join(evidence, "route-inputs.json"), JSON.stringify(Object.values(plans)) + "\n");
  }
  if (mode === "compare") {
    const plan = plans["comparison-75m"];
    const results = {};
    for (const name of ["before", "after"]) {
      const session = await open(name, { before: name === "before" });
      await session.page.evaluate(([x, , z]) => __atl.fastTravel(x, z), plan.start.position);
      if (name === "after") await ready(session.page, ["park"]);
      const statuses = await session.page.evaluate(() => __atl.level.zone2);
      assert.equal(Object.hasOwn(statuses, "gateway"), name === "after");
      results[name] = await play(session, plan, { frameDir: join(scratch, name) });
      await writeFile(join(scratch, name + ".json"), JSON.stringify(results[name]));
      console.log(name, results[name].samples.length, "frames");
      await session.context.close();
    }
    const { samples, ...finish } = results.after;
    const prior = results.before.samples;
    assert.equal(prior.length, samples.length);
    const max = { positionMeters: 0, cameraMeters: 0, targetMeters: 0, rotationRadians: 0, animationWeight: 0 };
    const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
    for (const [i, after] of samples.entries()) {
      const before = prior[i];
      assert.equal(after.tick, before.tick);
      assert.equal(after.clip, before.clip, `clip at sample ${i}, tick ${after.tick}`);
      assert.equal(after.state, before.state);
      assert.deepEqual(after.surfaces, before.surfaces);
      max.positionMeters = Math.max(max.positionMeters, distance(after.position, before.position));
      max.cameraMeters = Math.max(max.cameraMeters, distance(after.camera, before.camera));
      max.targetMeters = Math.max(max.targetMeters, distance(after.cameraState.lookAt, before.cameraState.lookAt));
      max.rotationRadians = Math.max(max.rotationRadians, distance(Object.values(after.pose), Object.values(before.pose)));
      const names = new Set([...Object.keys(after.weights), ...Object.keys(before.weights)]);
      max.animationWeight = Math.max(max.animationWeight,
        ...[...names].map((name) => Math.abs((after.weights[name] ?? 0) - (before.weights[name] ?? 0))));
    }
    assert.ok(max.positionMeters < 1e-8 && max.cameraMeters < 1e-5 && max.targetMeters < 1e-5 &&
      max.rotationRadians < 1e-5 && max.animationWeight < 0.002, JSON.stringify(max));
    assert.ok(new Set(samples.map(({ clip }) => clip)).size >= 2);
    assert.deepEqual(faults, []);
    const stack = "[0:v][1:v]hstack=inputs=2";
    ffmpeg(["-framerate", "15", "-i", join(scratch, "before/%04d.jpg"), "-framerate", "15", "-i", join(scratch, "after/%04d.jpg"),
      "-filter_complex", stack, "-c:v", "libx264", "-crf", "24", "-maxrate", "4800k", "-bufsize", "9600k", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
      join(evidence, "matched-75m.mp4")]);
    const plate = String(Math.ceil(samples.length * 0.52)).padStart(4, "0") + ".jpg";
    ffmpeg(["-i", join(scratch, "before", plate), "-i", join(scratch, "after", plate), "-filter_complex", stack,
      "-frames:v", "1", join(evidence, "matched-75m.jpg")]);
    await writeFile(join(evidence, "comparison.json"), JSON.stringify({
      frames: samples.length, fps: 15, distance: plan.distance, fixedHz: 60, matched: true, maximumDifferences: max,
      clips: [...new Set(samples.map(({ clip }) => clip))], finish, requests, faults, samples,
    }) + "\n");
  }
  assert.deepEqual(faults, []);
  finished = true;
} finally {
  await browser.close();
  if (finished || mode !== "compare") await rm(scratch, { recursive: true, force: true });
  else console.log("Retained incomplete capture at", scratch);
}
