import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";
import baseline from "../../reports/eastside-baseline/replay.json" with { type: "json" };
import { createLevelEnv } from "../../src/level/ground.js";
import { followLineScript, projectOnLine } from "../../src/playtest/trail-script.js";
import { bodyFor, skateFor } from "../../src/sim/skate/body.js";
import { checkColdRide } from "./route-proof.mjs";
import { frameStats } from "../perf-lib.mjs";
import { level } from "./eastside-zone-6/geometry.mjs";

const out = process.env.CONTINUITY_OUT || "reports/capture/continuity";
mkdirSync(out, { recursive: true });
const save = (name, data) => writeFileSync(`${out}/${name}.json`, JSON.stringify(data, null, 2) + "\n");
const proof = process.argv[2] === "proof";
// Alternate hardware backends are opt-in for rendered proof only. Keep
// the existing benchmark renderer and software transfer paths unchanged.
const hardware = proof && process.env.CONTINUITY_GPU === "vulkan"
  ? { args: ["--use-angle=vulkan", "--enable-features=Vulkan"], renderer: /Vulkan.*NVIDIA Tesla T4/i }
  : proof && process.env.CONTINUITY_GPU === "metal"
    ? { args: ["--use-angle=metal"], renderer: /ANGLE Metal Renderer: Apple/i }
    : { args: ["--use-angle=d3d11"], renderer: /Tesla T4.*D3D11/i };
const software = process.env.CONTINUITY_GPU === "software";
const env = createLevelEnv(level);
const distance = baseline.markers.at(-1).distance;
const station = ([x, , z]) => projectOnLine(baseline.trail, x, z);

function mainRide(name, skater) {
  const { position: [x, , z], yaw } = baseline.rides[name].start;
  const start = { position: [x, env.sampleGround(x, z).height, z], yaw };
  const line = name === "south" ? baseline.trail : baseline.trail.toReversed();
  const { script, state } = followLineScript(line, start, env, {
    meters: distance - 0.1, frames: 18000, finishPushStrokes: true, k: skateFor(bodyFor(skater)),
  });
  assert.ok(Math.abs(station(state.position).s - (name === "south" ? distance : 0)) < 0.3);
  return { name, start, script, line, expected: state.position };
}

function packageNames() {
  const sources = readdirSync("src/render").filter(name => /^(eastside-zone-?\d|zone7-view)\.js$/.test(name));
  return new Set(sources.flatMap(file => {
    const code = readFileSync("src/render/" + file, "utf8");
    return [...code.matchAll(/\/([\w-]+)\.glb"/g)].map(m => m[1]);
  }));
}

// A previous page-load idle event cannot certify a later ride. Count HTTP
// requests from dispatch (including time before headers) through completion.
async function network(page) {
  const cdp = await page.context().newCDPSession(page);
  const requests = new Map();
  const pending = new Map();
  const failures = [];
  let lastChange = 0;
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  cdp.on("Network.requestWillBeSent", ({ requestId, request, redirectResponse }) => {
    if (!/^https?:/.test(request.url)) return;
    // Redirects reuse an ID and would overwrite the first response.
    if (redirectResponse) failures.push("Redirect to " + new URL(request.url).pathname);
    pending.set(requestId, new URL(request.url).pathname);
    lastChange = performance.now();
  });
  cdp.on("Network.responseReceived", ({ requestId, response }) => {
    if (!pending.has(requestId)) return;
    const encoding = response.headers["content-encoding"] ?? response.headers["Content-Encoding"] ?? "identity";
    requests.set(requestId, {
      path: pending.get(requestId), status: response.status, encoding, protocol: response.protocol,
    });
  });
  cdp.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
    if (!pending.delete(requestId)) return;
    lastChange = performance.now();
    const file = requests.get(requestId);
    if (file) file.bytes = encodedDataLength;
    else failures.push("Missing response " + requestId);
  });
  cdp.on("Network.loadingFailed", ({ requestId, errorText }) => {
    if (!pending.has(requestId)) return;
    failures.push(pending.get(requestId) + " " + errorText);
    pending.delete(requestId);
    lastChange = performance.now();
  });
  async function settle() {
    const start = performance.now();
    lastChange = start;
    while (pending.size || performance.now() - lastChange < 1000) {
      assert.ok(performance.now() - start < 60000, "Network did not settle: " + [...pending.values()]);
      await delay(100);
    }
    assert.deepEqual(failures, []);
    return Math.round(performance.now() - start);
  }
  return { requests, settle };
}

async function open(browser, skater, fallback = false) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(2000);
    document.addEventListener("webglcontextlost", () => { window.lostContext = true; }, true);
  });
  // A software renderer draws this scene at about 0.3 frames in a second, so
  // a ride takes hours. The byte count does not need the pixels: the game
  // asks for its files from the skater position. Skip the WebGL draw calls.
  if (software) await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    for (const name of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced", "drawRangeElements"]) gl[name] = () => {};
    const getExtension = gl.getExtension;
    gl.getExtension = function (name) {
      const extension = getExtension.call(this, name);
      if (extension && /multi_draw/i.test(name)) {
        for (const key of ["multiDrawElementsWEBGL", "multiDrawArraysWEBGL", "multiDrawElementsInstancedWEBGL", "multiDrawArraysInstancedWEBGL"]) extension[key] = () => {};
      }
      return extension;
    };
  });
  const workers = new Map();
  page.on("worker", worker => workers.set(worker.url(), (workers.get(worker.url()) ?? 0) + 1));
  const blocked = new Set();
  if (fallback) {
    const names = packageNames();
    await page.route(/\.glb(\?|$)/, route => {
      const path = new URL(route.request().url()).pathname;
      const base = path.split("/").pop().replace(/\.glb$/, "");
      const key = names.has(base) ? base : base.replace(/-[\w-]{8}$/, "");
      if (!names.has(key)) return route.continue();
      blocked.add(path);
      return route.abort("failed");
    });
  }
  page.on("console", msg => {
    if (msg.text().includes("level worker failed")) errors.push(msg.text());
    if (msg.type() !== "error") return;
    const path = new URL(msg.location().url || "about:blank").pathname;
    if (!blocked.has(path)) errors.push(msg.text());
  });
  const { requests, settle } = await network(page);
  const url = process.env.EASTSIDE_URL || "http://127.0.0.1:4173/";
  await page.goto(url + "?level=beltline&run=free&quality=high&look=pbr&governor=0&mute=1&npcseed=1&skaters=1&skater=" + skater, { timeout: 120000 });
  await page.waitForFunction(() => window.__atl?.level.props?.loaded && __atl.skaterModel.loaded &&
    __atl.frames > 30 && __atl.skaters?.settled, null, { timeout: 180000 });
  const meta = await page.evaluate(() => {
    const gl = document.querySelector("#stage").getContext("webgl2");
    return {
      origin: location.origin,
      bundle: new URL(document.querySelector('script[type="module"][src*="main-"]').src).pathname,
      renderer: gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL),
      firstFrameMs: performance.getEntriesByName("atl:first-frame")[0].startTime,
      player: __atl.skaterModel.name, render: __atl.render, crowd: __atl.npcs.count, peds: __atl.peds.count, cars: __atl.cars.moving,
      parked: __atl.cars.parked, skaters: __atl.skaters.loaded,
    };
  });
  meta.chrome = browser.version();
  if (process.env.EXPECT_BUNDLE) assert.equal(meta.bundle, "/assets/" + process.env.EXPECT_BUNDLE);
  console.log(meta);
  // CONTINUITY_GPU=software: a byte count on a machine with no GPU (#477).
  // The frame times of such a run are not evidence.
  meta.software = software;
  if (!software) assert.match(meta.renderer, hardware.renderer);
  assert.equal(meta.player, skater);
  assert.equal(meta.render.look, "pbr");
  assert.equal(meta.render.quality, "high");
  assert.ok(meta.crowd && meta.peds && meta.cars && meta.skaters);
  await page.waitForTimeout(2000);
  return { page, meta, errors, requests, blocked, settle, workers };
}

// CDP includes protocol overhead. Resource Timing supplies the encoded
// body size. Preserve repeated fetches of the same path in request order.
async function inventory(page, requests) {
  const timings = await page.evaluate(() => ["navigation", "resource"]
    .flatMap(type => performance.getEntriesByType(type))
    .filter(e => /^https?:/.test(e.name) && e.encodedBodySize > 0)
    .map(e => ({ path: new URL(e.name).pathname, bodyBytes: e.encodedBodySize })));
  const bodies = Map.groupBy(timings, t => t.path);
  const files = [...requests.values()].map(file => {
    const timing = bodies.get(file.path)?.shift();
    assert.ok(timing, "Missing encoded body size: " + file.path);
    return { ...file, bodyBytes: timing.bodyBytes };
  });
  assert.deepEqual([...bodies.values()].flat(), [], "Resource Timing entries missing from CDP");
  return files.sort((a, b) => b.bytes - a.bytes);
}

async function benchmark(browser, skater) {
  // Run once with CONTINUITY_LEG=south and once with CONTINUITY_LEG=north in separate output
  // directories for two independent cold loads. Default to the round trip.
  const legs = process.env.CONTINUITY_LEG ? [process.env.CONTINUITY_LEG] : ["south", "north"];
  assert.ok(legs.every(name => name === "south" || name === "north"));
  const rides = legs.map(name => mainRide(name, skater));
  const { page, requests, errors, meta, settle, workers } = await open(browser, skater);
  const results = {};
  for (const { name, script, start, expected } of rides) {
    console.log("Starting", name);
    const { positions, times, finish, counters, events } = await page.evaluate(async ({ script, start }) => {
      __atl.recorder.start(1);
      __atl.fps.start();
      const finish = await __atl.runScript(script, start);
      const times = __atl.fps.stop();
      const positions = __atl.recorder.stop().map(s => s.skater);
      return { positions, times, finish: finish.position, counters: finish.stats, events: __atl.events };
    }, { script, start });
    assert.equal(positions.length, times.length);
    let ms = 0;
    const frames = times.map((dt, i) => {
      ms += dt;
      return { dt, ms, position: positions[i], station: station(positions[i]).s };
    });
    const settleMs = await settle();
    assert.deepEqual(errors, []);
    const files = await inventory(page, requests);
    assert.ok(files.every(f => f.bytes > 0 && f.status === 200));
    // This build ships the mesh workers inline in one shared JS module.
    // A change to external workers would need separate CDP target accounting.
    assert.equal(files.filter(f => f.path.includes("/geo-mesh-worker-")).length, 1);
    assert.ok(workers.size && [...workers.keys()].every(url => url.startsWith("blob:")));
    meta.blobWorkerCountsByURL = [...workers.values()];
    const bytes = files.reduce((n, f) => n + f.bytes, 0);
    const bodyBytes = files.reduce((n, f) => n + f.bodyBytes, 0);
    const stats = frameStats(times);
    const { landmarks, ponce } = await page.evaluate(() => ({ landmarks: __atl.level.landmarks, ponce: __atl.level.zone1 }));
    results[name] = { stats, counters, landmarks, ponce, ms, settleMs, responses: files.length, bytes, bodyBytes, start, finish, expected, events,
      over50: times.filter(t => t > 50).length, over100: times.filter(t => t > 100).length,
      worst: frames.toSorted((a, b) => b.dt - a.dt).slice(0, 10) };
    console.log(name, stats, { bytes, bodyBytes, settleMs }, finish, expected, errors);
    save(skater + "-" + name + "-frames", frames);
    save(skater + "-bench", { meta, results, errors, files });
    checkColdRide(files, counters, landmarks, ponce);
    assert.ok(Math.hypot(...finish.map((v, i) => v - expected[i])) < 0.5);
  }
  await page.close();
}

// The normal free-skate view and population stay on. Only the render clock
// is stepped. Read the stage in the same animation callback as the draw.
async function step(film) {
  const a = window.__atl;
  await a.capture.step(1);
  if (window.lostContext) throw new Error("WebGL context lost during the ride");
  const { position, groundId, state, speed, stats, yaw } = a.skater;
  const [x, y, z] = position;
  let nearest = null;
  function check(group, id, px, py, pz) {
    if (Math.abs(py - y) > 1) return;
    const gap = Math.hypot(px - x, pz - z);
    if (!nearest || gap < nearest.gap) nearest = { group, id, gap, px, py, pz };
  }
  // The crowd's y is relative to the terrain. Use its own soft-contact
  // counter below and measure world-space proximity for peds and skaters.
  for (const p of a.peds.list) check("ped", p.id, p.x, p.y, p.z);
  for (const p of a.skaters.list) check("skater", p.id, ...p.position);
  return {
    position, groundId, state, speed, stats, yaw, nearest, bumps: a.npcs.bumps, screen: a.projectSkater(),
    camera: a.cameraPosition, clip: a.skaterModel.clip, height: a.skaterScreenHeight(),
    jpeg: film ? document.querySelector("#stage").toDataURL("image/jpeg", 0.92).split(",")[1] : null,
  };
}

async function capture(page, ride, folder, film) {
  const { name, start, script, line, expected, speed = 0 } = ride;
  const main = name === "south" || name === "north";
  const fps = main ? 30 : Number(process.env.SIDE_FPS || 12);
  const total = Math.ceil(script.reduce((sum, e) => sum + e.frames, 0) * fps / 60);
  const shots = [];
  const samples = [];
  const marks = [];
  if (main) {
    for (let m = 0; m < distance; m += 75) marks.push(m);
    marks.push(distance);
    if (name === "north") marks.reverse();
  }
  // Allow the start package to stream before taking the first frame.
  await page.evaluate(({ start, fps }) => {
    __atl.capture.hold(fps);
    __atl.resetSkater(start.position, start.yaw);
    return __atl.capture.step(5);
  }, { start, fps });
  await page.evaluate(n => __atl.capture.step(n), main ? 100 : 20);
  await page.evaluate(({ script, start, speed }) => {
    window.rideFinish = null;
    __atl.runScript(script, start).then(s => { window.rideFinish = s.position; });
    __atl.skater.speed = speed;
  }, { script, start, speed });
  let travelled = 0;
  let last = start.position;
  let next = 0;
  let crossing = false;
  const began = Date.now();
  for (let i = 1; i <= total; i++) {
    const { jpeg, ...sample } = await page.evaluate(step, film);
    if (film) {
      const bytes = Buffer.from(jpeg, "base64");
      assert.ok(bytes.length > 10000, "Blank stage at frame " + i);
      writeFileSync(`${out}/frames/${i}.jpg`, bytes);
    }
    const { position } = sample;
    travelled += Math.hypot(position[0] - last[0], position[2] - last[2]);
    last = position;
    const projection = projectOnLine(line, position[0], position[2]);
    const m = main ? station(position).s : travelled;
    Object.assign(sample, { frame: i, t: i / fps, m, drift: projection.d });
    samples.push(sample);
    const p = sample.screen;
    const atCrossing = name === "7-crossingMarketSouth" && position[0] >= -104 && !crossing;
    if (atCrossing) crossing = true;
    if (Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) > 1 ||
        (sample.stats.bonks && !samples.at(-2)?.stats.bonks) || atCrossing) {
      await page.screenshot({ path: folder + "/" + name + "-frame" + i + ".jpg", quality: 92 });
    }
    // Keep the last station for the actual finish, in both directions.
    const reached = marks.length > 1 && (name === "north" ? m <= marks[0] : m >= marks[0]);
    if ((main ? reached || i === 1 : m >= next) || i === total || (ride.boundary && i === Math.round(total / 2))) {
      const mark = main ? marks.shift() ?? m : m;
      const file = name + "-" + String(Math.round(mark)).padStart(4, "0") + ".jpg";
      await page.screenshot({ path: folder + "/" + file, quality: 92 });
      const zones = await page.evaluate(() => [2, 3, 4, 5, 6, 7].map(n => __atl.level["zone" + n]));
      shots.push({ file, mark, zones, ...sample });
      next += 75;
      if (main) console.log(file, i, m.toFixed(1), sample.clip, Math.round((Date.now() - began) / 1000));
    }
  }
  const finish = await page.evaluate(async () => {
    for (let i = 0; i < 60 && !window.rideFinish; i++) await __atl.capture.step(1);
    return window.rideFinish;
  });
  assert.ok(finish, name + " did not finish");
  const end = samples.at(-1);
  const error = Math.hypot(...expected.map((v, i) => v - finish[i]));
  const events = await page.evaluate(() => __atl.events);
  if (main) assert.equal(marks.length, 0, name + " missed review stations");
  const outside = samples.filter(({ screen: p }) => Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) > 1);
  const close = samples.filter(s => s.nearest?.gap < 0.55);
  const worst = samples.reduce((a, b) => a.drift > b.drift ? a : b);
  const closest = samples.reduce((a, b) => (a.nearest?.gap ?? Infinity) < (b.nearest?.gap ?? Infinity) ? a : b);
  const strikes = samples.filter((s, i) => s.stats.bonks > (samples[i - 1]?.stats.bonks ?? 0));
  const wallMs = Date.now() - began;
  console.log(name, travelled.toFixed(1), error.toFixed(2), end.stats.bonks, close.length, outside.length);
  writeFileSync(folder + "/" + name + ".json", JSON.stringify(samples));
  return { name, fps, total, wallMs, travelled, error, start, expected, target: ride.target, finish, end, shots, events, worst,
    closest, outside: outside.length, close: close.length, strikes: strikes.slice(0, 3) };
}

async function evidence(browser, mode, skater) {
  const side = mode.startsWith("sides");
  const fallback = mode.endsWith("fallback");
  const { sideRides, turns } = await import("./continuity-routes.mjs");
  const rides = side ? sideRides() : ["south", "north"].map(d => mainRide(d, skater)).concat(turns(skater));
  const { page, meta, errors, requests, blocked } = await open(browser, skater, fallback);
  const label = skater + "-" + mode + (process.env.ONLY ? "-subset" : "");
  const folder = out + "/" + label;
  mkdirSync(folder, { recursive: true });
  mkdirSync(out + "/frames", { recursive: true });
  const results = [];
  for (const ride of rides) {
    if (process.env.ONLY && !new RegExp(process.env.ONLY).test(ride.name)) continue;
    const film = mode === "loaded" && skater === "nia" && ride.name === "south";
    results.push(await capture(page, ride, folder, film));
    save(label, { meta, results, errors, blocked: [...blocked], files: [...requests.values()] });
  }
  await page.close();
  assert.ok(results.length);
  if (fallback) assert.ok(blocked.size, "No packages intercepted");
  assert.deepEqual(errors, []);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: software ? ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"]
    : ["--enable-gpu", "--ignore-gpu-blocklist", ...hardware.args],
});
try {
  const [mode, skater = "nia"] = process.argv.slice(2);
  assert.ok(["proof", "bench", "loaded", "fallback", "sides", "sides-fallback"].includes(mode));
  assert.ok(["nia", "marcus"].includes(skater));
  if (mode.startsWith("sides")) assert.equal(skater, "nia", "Side plans use Nia's controller");
  if (mode === "bench") await benchmark(browser, skater);
  else if (proof) {
    const { runProof, runBranches } = await import("./route-proof.mjs");
    const name = process.env.CONTINUITY_LEG;
    assert.ok(["north", "south", "branches"].includes(name) && !software && process.env.EXPECT_BUNDLE,
      "proof requires a leg, a hardware renderer and EXPECT_BUNDLE");
    const fallback = process.argv[4] === "fallback";
    assert.ok(fallback || !process.argv[4]);
    const folder = out + "/" + skater + "-" + name + (fallback ? "-fallback" : "");
    if (name === "branches") {
      assert.ok(!fallback && process.env.CONTINUITY_PLANS, "Supply #477 plans for the selected skater");
      await runBranches({ browser, open, skater, folder, plansFile: process.env.CONTINUITY_PLANS });
    } else {
      await runProof({ browser, open, skater, ride: mainRide(name, skater), distance, inventory, folder, fallback });
    }
  } else await evidence(browser, mode, skater);
} finally {
  await browser.close();
}
