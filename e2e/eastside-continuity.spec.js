import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { resolve, sep } from "node:path";
import { preview } from "vite";
import { expect, test } from "@playwright/test";

// #477, desktop part: the Ponce-to-Krog continuity check after the location
// packages of zones 1 to 7 landed.
//
// 1. The full-route transfer on the production build (dist/): the page
//    visits the whole trail and every side path, and the spec adds the bytes
//    on the wire. Budget: 25 MB (#18).
// 2. Loading fallback: with the package files held back, the geodata level
//    stays in view and under the skater; after the release the art arrives.
// 3. A continuous ride of the full route, southbound and northbound, with a
//    capture every 75 m and the checks of each frame: falls, respawns,
//    camera wall hits, camera clearance, the skater in the frame and not
//    hidden, the crowd bumps, and the art states.
// 4. Each mapped side path that leaves the trail (out and back), and a turn
//    back at two package boundaries (the zone 2/3 and zone 3/4 seams).
//
// The spec writes reports/eastside-continuity/*.json and the captures.
// Run `npm run build` first for test 1. On a software GPU the rides take
// about 2 hours: run them one at a time with --grep.

const OUT = "reports/eastside-continuity";
const QUERY = "level=beltline&skater=nia&quality=low&governor=0&run=free&mute=1";
const VIEWPORT = { width: 960, height: 540 };
const BUDGET_MB = 25;
const SHOT_EVERY = 75;
// The camera stays this far over the ground under it.
const CAMERA_CLEARANCE = 0.5;
// The skater is at least this part of the screen height (feet to head).
const SILHOUETTE_MIN = 0.06;
// The longest time (ticks at 60 Hz) a mesh can hide the skater: 0.5 s, as
// in e2e/zone3-geometry.spec.js.
const HIDDEN_TICKS = 30;

// The Eastside trail polyline of the baseline replay, north (Ponce City
// Market) to south (Krog District access), 2,045.5 m.
const BASELINE = JSON.parse(readFileSync("reports/eastside-baseline/replay.json", "utf8"));
const TRAIL = BASELINE.trail;
const MARKERS = BASELINE.markers;
// The package boundaries for the turn back (meters along TRAIL, found at run
// time from the z of each seam).
const SEAMS = [{ name: "zone 2 / zone 3", z: -275 }, { name: "zone 3 / zone 4", z: 195 }];

const started = Date.now();
const log = (text) => console.log(`[continuity ${Math.round((Date.now() - started) / 1000)} s] ${text}`);
const meta = () => ({ issue: 477, date: new Date().toISOString() });
const save = (name, data) => {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/${name}.json`, JSON.stringify({ ...meta(), ...data }, null, 2) + "\n");
};

function lengthOf(line) {
  let n = 0;
  for (let i = 1; i < line.length; i += 1) n += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  return n;
}
function pointAt(line, s) {
  let acc = 0;
  for (let i = 0; i < line.length - 1; i += 1) {
    const len = Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
    if (acc + len >= s) {
      const t = len ? (s - acc) / len : 0;
      return [line[i][0] + t * (line[i + 1][0] - line[i][0]), line[i][1] + t * (line[i + 1][1] - line[i][1])];
    }
    acc += len;
  }
  return line.at(-1);
}
function station(line, [x, z]) {
  let best = { s: 0, d: Infinity };
  let acc = 0;
  for (let i = 0; i < line.length - 1; i += 1) {
    const [ax, az] = line[i];
    const [bx, bz] = line[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (!len) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (len * len)));
    const d = Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az));
    if (d < best.d) best = { s: acc + t * len, d };
    acc += len;
  }
  return best;
}
function slice(line, a, b) {
  const out = [pointAt(line, a)];
  let acc = 0;
  for (let i = 0; i < line.length - 1; i += 1) {
    acc += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
    if (acc > a && acc < b) out.push(line[i + 1]);
  }
  out.push(pointAt(line, b));
  return out;
}
// The meters along TRAIL where it crosses z (the trail runs north to south).
function seamStation(z) {
  for (let i = 0, acc = 0; i < TRAIL.length - 1; i += 1) {
    const [ax, az] = TRAIL[i];
    const [bx, bz] = TRAIL[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if ((az - z) * (bz - z) <= 0 && az !== bz) return acc + (len * (z - az)) / (bz - az);
    acc += len;
  }
  return null;
}
// The mapped side paths of the raw level (the OSM ways): path and sidewalk
// ways 15 m or longer with one end within 4 m of the trail, oriented from
// the trail. The ride tests take the same list from the built level.
const SIDE_PATHS = JSON.parse(readFileSync("levels/beltline-eastside/level.json", "utf8")).strips.flatMap((w) => {
  if (w.kind !== "path" && w.kind !== "sidewalk") return [];
  if (lengthOf(w.points) < 15) return [];
  const a = station(TRAIL, w.points[0]);
  const b = station(TRAIL, w.points.at(-1));
  if (Math.min(a.d, b.d) >= 4) return [];
  return [{ id: w.id, points: a.d <= b.d ? w.points : w.points.slice().reverse(), station: a.d <= b.d ? a.s : b.s }];
});
const nearestMarker = (s) => MARKERS.reduce((m, k) => (Math.abs(k.distance - s) < Math.abs(m.distance - s) ? k : m), MARKERS[0]).name;

// The page tools of the ride tests (dev server): the level, the side paths,
// a closed-loop planner on the live sampler, and a frame monitor.
async function openRidePage(browser, extra = "") {
  const page = await browser.newPage({ viewport: VIEWPORT });
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.goto(`/?${QUERY}${extra}`);
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.level.props?.loaded && window.__atl.skaterModel?.loaded, null, { timeout: 300000, polling: 500 });
  await page.evaluate(async (TRAIL) => {
    const { LEVELS } = await import("/src/level/levels.js");
    const { createSkateState, stepSkate, yawFromHeading } = await import("/src/sim/skate/controller.js");
    const body = await import("/src/sim/skate/body.js");
    const { BRIDGE_HEADROOM } = await import("/src/level/geo/geo-ground.js");
    const THREE = await import("/@id/three");
    const level = await LEVELS["beltline-eastside"]();
    const k = body.skateFor(body.bodyFor("nia"));
    const env = { sampleGround: (x, z, y) => window.__atl.level.sample(x, z, y), bounds: window.__atl.level.bounds, spawn: window.__atl.level.spawn };
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const densify = (points, step) => {
      const out = [points[0]];
      for (let i = 1; i < points.length; i += 1) {
        const [ax, az] = points[i - 1];
        const [bx, bz] = points[i];
        const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
        for (let j = 1; j <= n; j += 1) out.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n]);
      }
      return out;
    };
    // A closed-loop plan with the real controller on the live sampler. The
    // way point index only goes forward, so a line that comes back on
    // itself (a turn back) is followed in order. Returns an input script
    // for __atl.runScript() and the planned end.
    function plan(points, { cruise = 7, look = 3, gain = 2.5, startSpeed = 0 } = {}) {
      const way = densify(points, 0.5);
      const [x, z] = way[0];
      const spawn = { position: [x, window.__atl.level.sample(x, z)?.height ?? 0, z], yaw: yawFromHeading(way[2][0] - x, way[2][1] - z) };
      let s = createSkateState(spawn);
      s.speed = startSpeed;
      const script = [];
      let i = 0;
      let meters = 0;
      let prev = [x, z];
      let offTrack = 0;
      const dt = 1 / 60;
      for (let tick = 0; tick < 200000; tick += 1) {
        const here = [s.position[0], s.position[2]];
        meters += dist(here, prev);
        prev = here;
        while (i < way.length - 1 && dist(here, way[i]) < look) i += 1;
        if (i >= way.length - 1 && dist(here, way.at(-1)) < Math.max(1, look * 0.5)) break;
        offTrack = Math.max(offTrack, Math.min(dist(here, way[Math.max(0, i - 1)]), dist(here, way[i])));
        const target = way[i];
        const err = wrap(yawFromHeading(target[0] - here[0], target[1] - here[1]) - s.yaw);
        const steer = Math.round(Math.max(-1, Math.min(1, err * gain)) * 100) / 100;
        const sharp = Math.abs(err) > 1.0;
        const last = script.at(-1);
        const finishing = last?.input.push && s.pushCooldown > dt + 1e-8;
        const input = { steer, push: Boolean(finishing) || (!sharp && s.speed < cruise) || s.speed < 1.2, brake: sharp && s.speed > 2.5 };
        if (input.brake) input.push = false;
        if (last && last.input.steer === input.steer && last.input.push === input.push && last.input.brake === input.brake) last.frames += 1;
        else script.push({ frames: 1, input });
        s = stepSkate(s, input, dt, env, k);
      }
      return { spawn, script, end: s.position, meters, offTrack, ticks: script.reduce((n, e) => n + e.frames, 0) };
    }
    // The mapped side paths: path ways that end within 4 m of the trail,
    // 15 m or longer. Each one gets an out-and-back line from the trail.
    const project = (line, x, z) => {
      let best = { s: 0, d: Infinity };
      let acc = 0;
      for (let j = 0; j < line.length - 1; j += 1) {
        const [ax, az] = line[j];
        const [bx, bz] = line[j + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (!len) continue;
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (len * len)));
        const d = Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az));
        if (d < best.d) best = { s: acc + t * len, d };
        acc += len;
      }
      return best;
    };
    const sidePaths = [];
    for (const s of level.strips) {
      if (s.kind !== "path" && s.kind !== "sidewalk") continue;
      const len = s.points.slice(1).reduce((n, p, j) => n + dist(p, s.points[j]), 0);
      if (len < 15) continue;
      const a = project(TRAIL, ...s.points[0]);
      const b = project(TRAIL, ...s.points.at(-1));
      if (Math.min(a.d, b.d) >= 4) continue;
      const points = a.d <= b.d ? s.points : s.points.slice().reverse();
      const at = Math.min(a.d, b.d) === a.d ? a : b;
      sidePaths.push({ id: s.id, kind: s.kind, name: s.name ?? null, length: len, station: at.s, points });
    }
    sidePaths.sort((p, q) => p.station - q.station);

    const shown = (o) => {
      if ([o.material].flat().every((m) => m?.visible === false)) return false;
      for (let p = o; p; p = p.parent) if (!p.visible) return false;
      return true;
    };
    // The frame monitor: one record per drawn frame.
    function watch() {
      const scene = window.__atl.scene;
      // The occluders: the drawn meshes, not the skater. The batched and
      // instanced meshes (trees, props, building modules, the crowd) are
      // included: their raycast skips the hidden instances.
      const occluders = [];
      scene.traverse((o) => {
        if (o.isMesh && !o.isSkinnedMesh && o.geometry?.attributes?.position) occluders.push(o);
      });
      const ray = new THREE.Raycaster();
      const cam = new THREE.Vector3();
      const chest = new THREE.Vector3();
      const frames = [];
      let n = 0;
      let on = true;
      const art = () => Object.fromEntries(["zone2", "zone3", "zone4", "zone5", "zone6", "zone7"].map((z) => [z, window.__atl.level[z]]));
      const look = () => {
        if (!on) return;
        const s = window.__atl.skater;
        const c = window.__atl.cameraPosition;
        // The ground at or under the camera: the sampler gives a bridge deck
        // up to BRIDGE_HEADROOM over the probe height, so the probe is that
        // much lower. A building footprint is given at all heights.
        const g = window.__atl.level.sample(c[0], c[2], c[1] - BRIDGE_HEADROOM);
        const under = window.__atl.level.sample(s.position[0], s.position[2], s.position[1] + 0.5);
        const f = { tick: window.__atl.ticks, skater: [...s.position], camera: c, clearance: g ? c[1] - g.height : null, cameraGround: g?.id ?? null, height: window.__atl.skaterScreenHeight(), screen: window.__atl.projectSkater(), state: s.state, ground: s.groundId, groundUnder: under?.id ?? null, bumps: window.__atl.npcs?.bumps ?? null };
        if (n % 10 === 0) f.art = art();
        if (n++ % 3 === 0) {
          cam.set(...c);
          chest.set(s.position[0], s.position[1] + 1.0, s.position[2]);
          const d = cam.distanceTo(chest);
          ray.set(cam, chest.clone().sub(cam).normalize());
          ray.far = d - 0.4;
          const hit = ray.intersectObjects(occluders.filter(shown), false)[0];
          f.hidden = hit ? hit.object.name || hit.object.parent?.name || "mesh" : null;
        }
        frames.push(f);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
      return { frames, stop: () => (on = false) };
    }
    window.__cont = { level, plan, sidePaths, watch, project };
  }, TRAIL);
  return { page, errors };
}

// Plays a planned ride in the page, with captures at the given meters along
// `line`. Returns the checks of the ride.
async function ride(page, name, planned, { line, shots = [], shotName = (m) => `${name}-${String(Math.round(m)).padStart(4, "0")}m` }) {
  log(`${name}: ${planned.meters.toFixed(1)} m planned, ${planned.ticks} ticks`);
  await page.evaluate(({ spawn }) => window.__atl.resetSkater(spawn.position, spawn.yaw), planned);
  await page.evaluate(({ script, spawn }) => {
    window.__w = window.__cont.watch();
    window.__atl.recorder.start(1);
    window.__atl.fps.start();
    window.__rideDone = false;
    window.__ride = window.__atl.runScript(script, spawn).then((end) => {
      window.__rideDone = true;
      window.__w.stop();
      return { position: end.position, stats: end.stats };
    });
  }, planned);
  const captures = [];
  for (const at of shots) {
    await page.waitForFunction(({ line, at }) => {
      const p = window.__atl.skater.position;
      return window.__rideDone || window.__cont.project(line, p[0], p[2]).s >= at;
    }, { line, at }, { timeout: 3600000, polling: 250 });
    if (await page.evaluate(() => window.__rideDone)) break;
    const file = `${shotName(at)}.jpg`;
    await page.screenshot({ path: `${OUT}/${file}`, type: "jpeg", quality: 70 });
    const state = await page.evaluate(() => ({ skater: window.__atl.skater.position, art: Object.fromEntries(["zone2", "zone3", "zone4", "zone5", "zone6", "zone7"].map((z) => [z, window.__atl.level[z]])) }));
    captures.push({ at: Math.round(at), file, skater: state.skater.map((v) => Math.round(v * 100) / 100), loading: Object.entries(state.art).flatMap(([z, s]) => Object.entries(s ?? {}).filter(([, v]) => v === "loading").map(([a]) => `${z}:${a}`)) });
    if (captures.length % 5 === 0) log(`${name}: capture at ${Math.round(at)} m`);
  }
  const end = await page.evaluate(async () => {
    const end = await window.__ride;
    const samples = window.__atl.recorder.stop();
    const frameMs = window.__atl.fps.stop();
    return { ...end, frames: window.__w.frames, wallHits: samples.filter((s) => s.wallHit).map((s) => s.skater), frameMs };
  });
  const frames = end.frames;
  const lowest = frames.reduce((m, f) => (f.clearance !== null && f.clearance < m.clearance ? f : m), { clearance: Infinity });
  const smallest = frames.reduce((m, f) => (f.height < m.height ? f : m), { height: Infinity });
  const out = frames.filter((f) => !(Math.abs(f.screen.x) < 1 && Math.abs(f.screen.y) < 1 && f.screen.z < 1));
  const where = (f) => ({ at: f.skater.map((v) => Math.round(v * 10) / 10), meters: Math.round(station(TRAIL, [f.skater[0], f.skater[2]]).s), near: nearestMarker(station(TRAIL, [f.skater[0], f.skater[2]]).s), tick: f.tick });
  const hidden = frames.filter((f) => f.hidden);
  // The runs of hidden samples (every third frame is a sample) in ticks.
  const samples = frames.filter((f) => "hidden" in f);
  const spans = [];
  for (let i = 0; i < samples.length; i += 1) {
    if (!samples[i].hidden) continue;
    const first = i;
    while (i + 1 < samples.length && samples[i + 1].hidden) i += 1;
    const next = samples[i + 1] ?? samples[i];
    spans.push({ by: [...new Set(samples.slice(first, i + 1).map((f) => f.hidden))], ...where(samples[first]), ticks: next.tick - samples[first].tick });
  }
  const noGround = frames.filter((f) => !f.groundUnder);
  const sorted = end.frameMs.slice().sort((a, b) => a - b);
  const medianMs = sorted[Math.floor(sorted.length / 2)] ?? null;
  const loads = [];
  let lastArt = null;
  for (const f of frames) {
    if (!f.art) continue;
    const key = JSON.stringify(f.art);
    if (key !== lastArt) loads.push({ ...where(f), art: f.art });
    lastArt = key;
  }
  const result = {
    planned: { meters: Math.round(planned.meters * 100) / 100, ticks: planned.ticks, end: planned.end, offTrack: Math.round(planned.offTrack * 100) / 100 },
    end: end.position,
    endError: Math.round(Math.hypot(end.position[0] - planned.end[0], end.position[2] - planned.end[2]) * 100) / 100,
    falls: end.stats.falls,
    respawns: end.stats.respawns,
    frames: frames.length,
    medianFps: medianMs ? Math.round((1000 / medianMs) * 10) / 10 : null,
    wallHits: end.wallHits.length,
    wallHitsAt: end.wallHits.slice(0, 20),
    minClearance: Math.round(lowest.clearance * 1000) / 1000,
    minClearanceAt: lowest.skater ? { ...where(lowest), camera: lowest.camera.map((v) => Math.round(v * 10) / 10), cameraGround: lowest.cameraGround } : null,
    minScreenHeight: Math.round(smallest.height * 1000) / 1000,
    minScreenHeightAt: smallest.skater ? where(smallest) : null,
    outOfFrame: out.length,
    outOfFrameAt: out.slice(0, 10).map(where),
    hiddenFrames: hidden.length,
    hiddenSpans: spans.filter((h) => h.ticks > HIDDEN_TICKS),
    longestHiddenTicks: spans.reduce((m, h) => Math.max(m, h.ticks), 0),
    hiddenBy: Object.entries(hidden.reduce((m, f) => ({ ...m, [f.hidden]: [...(m[f.hidden] ?? []), where(f)] }), {})).map(([mesh, list]) => ({ mesh, frames: list.length, first: list[0], last: list.at(-1) })),
    noGroundFrames: noGround.length,
    crowdBumps: frames.at(-1)?.bumps ?? null,
    grounds: [...new Set(frames.map((f) => f.ground))],
    airFrames: frames.filter((f) => f.state === "air").length,
    artChanges: loads,
    captures,
  };
  log(`${name}: ${JSON.stringify({ ...result, captures: result.captures.length, artChanges: loads.length, hiddenBy: result.hiddenBy.map((h) => h.mesh) })}`);
  return result;
}

function checkRide(name, r) {
  expect.soft(r.falls + r.respawns, `${name}: falls and respawns`).toBe(0);
  expect.soft(r.endError, `${name}: end against the plan (m)`).toBeLessThan(2);
  expect.soft(r.wallHits, `${name}: camera wall hits at ${JSON.stringify(r.wallHitsAt)}`).toBe(0);
  expect.soft(r.minClearance, `${name}: camera over the ground at ${JSON.stringify(r.minClearanceAt)}`).toBeGreaterThanOrEqual(CAMERA_CLEARANCE);
  expect.soft(r.outOfFrame, `${name}: skater out of the frame at ${JSON.stringify(r.outOfFrameAt)}`).toBe(0);
  expect.soft(r.minScreenHeight, `${name}: skater silhouette size at ${JSON.stringify(r.minScreenHeightAt)}`).toBeGreaterThanOrEqual(SILHOUETTE_MIN);
  expect.soft(r.longestHiddenTicks, `${name}: skater hidden by ${JSON.stringify(r.hiddenSpans)}`).toBeLessThanOrEqual(HIDDEN_TICKS);
  expect.soft(r.noGroundFrames, `${name}: frames with no ground under the skater`).toBe(0);
}

test.describe("production build", () => {
  test("full-route transfer is under the 25 MB budget", async ({ browser }) => {
    test.setTimeout(3600000);
    const dist = resolve("dist");
    test.skip(!existsSync(`${dist}/index.html`), "Run npm run build first: this test serves dist/.");
    // Gzip the .wasm files as the host does (scripts/load-check.mjs).
    const wasmGzip = {
      name: "continuity-wasm-gzip",
      configurePreviewServer(server) {
        const cache = new Map();
        server.middlewares.use((req, res, next) => {
          const path = (req.url ?? "").split("?")[0];
          if (!path.endsWith(".wasm") || !/gzip/.test(req.headers["accept-encoding"] ?? "")) return next();
          const file = resolve(dist, `.${decodeURIComponent(path)}`);
          if (!file.startsWith(`${dist}${sep}`)) return next();
          try {
            if (!cache.has(path)) cache.set(path, gzipSync(readFileSync(file)));
          } catch {
            return next();
          }
          res.setHeader("Content-Type", "application/wasm");
          res.setHeader("Content-Encoding", "gzip");
          res.end(cache.get(path));
        });
      },
    };
    const port = 5791;
    const server = await preview({ plugins: [wasmGzip], build: { outDir: dist }, preview: { port, strictPort: true }, logLevel: "error" });
    const ctx = await browser.newContext({ viewport: VIEWPORT });
    try {
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (err) => errors.push(String(err)));
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
      const files = new Map();
      // Open requests by id. A redirect keeps its id. data: and blob: URLs
      // do not go on the network.
      const pending = new Map();
      const stalled = [];
      let lastNet = Date.now();
      let stop = "start";
      cdp.on("Network.requestWillBeSent", (e) => {
        if (/^(data|blob):/.test(e.request.url)) return;
        pending.set(e.requestId, { url: e.request.url, since: Date.now() });
        lastNet = Date.now();
      });
      cdp.on("Network.responseReceived", (e) => files.set(e.requestId, { url: e.response.url, status: e.response.status, stop }));
      const done = (e, failed) => {
        if (!pending.delete(e.requestId)) return;
        lastNet = Date.now();
        const f = files.get(e.requestId);
        if (f) {
          if (failed) f.failed = e.errorText;
          else f.bytes = e.encodedDataLength;
        }
      };
      cdp.on("Network.loadingFinished", (e) => done(e, false));
      cdp.on("Network.loadingFailed", (e) => done(e, true));
      // The desktop default quality: no quality parameter.
      await page.goto(`http://localhost:${port}/?level=beltline-eastside&skater=nia&mute=1`);
      await page.waitForFunction(() => window.__atl?.ready && window.__atl.skaterModel?.loaded, null, { timeout: 600000, polling: 500 });
      const quality = await page.evaluate(() => ({ quality: window.__atl.quality, look: window.__atl.look, gpu: window.__atl.gpu }));
      log(`production page ready ${JSON.stringify(quality)}`);
      const settle = async () => {
        await page.waitForFunction(() => ["zone2", "zone3", "zone4", "zone5", "zone6", "zone7"].every((z) => !Object.values(window.__atl.level[z] ?? {}).includes("loading")), null, { timeout: 600000, polling: 500 });
        // A request open for 60 s is a stream or a hung request: record it
        // and do not wait for it.
        const t0 = Date.now();
        for (;;) {
          const now = Date.now();
          for (const [id, r] of pending) {
            if (now - r.since > 60000) {
              stalled.push({ url: r.url, stop });
              log(`stalled request at ${stop}: ${r.url}`);
              pending.delete(id);
            }
          }
          if (pending.size === 0 && now - lastNet >= 2500) break;
          if (now - t0 > 600000) throw new Error(`network did not settle at ${stop}: ${[...pending.values()].map((r) => r.url).join(", ")}`);
          await page.waitForTimeout(250);
        }
      };
      await settle();
      // The stops: every 50 m of the trail, and the far end of each side path.
      const total = lengthOf(TRAIL);
      const stops = [];
      for (let s = 0; s <= total; s += 50) stops.push({ name: `trail ${Math.round(s)} m`, at: pointAt(TRAIL, s) });
      stops.push({ name: "trail end", at: TRAIL.at(-1) });
      for (const p of SIDE_PATHS) stops.push({ name: `side path ${p.id}`, at: p.points.at(-1) });
      const byStop = [];
      for (const s of stops) {
        stop = s.name;
        const before = [...files.values()].reduce((n, f) => n + (f.bytes ?? 0), 0);
        await page.evaluate(([x, z]) => window.__atl.resetSkater([x, (window.__atl.level.sample(x, z)?.height ?? 20) + 0.1, z], 0), s.at);
        await page.waitForTimeout(1500);
        await settle();
        const after = [...files.values()].reduce((n, f) => n + (f.bytes ?? 0), 0);
        byStop.push({ stop: s.name, at: s.at.map((v) => Math.round(v * 10) / 10), newMB: Math.round(((after - before) / 1e6) * 1000) / 1000, totalMB: Math.round((after / 1e6) * 1000) / 1000 });
        if (after > before) log(`${s.name}: +${((after - before) / 1e6).toFixed(2)} MB, ${(after / 1e6).toFixed(2)} MB in all`);
      }
      // The page session does not get the end of a worker script request.
      // Add the gzip size of each stalled file of dist/ as an estimate.
      for (const r of stalled) {
        const file = resolve(dist, `.${decodeURIComponent(new URL(r.url).pathname)}`);
        if (!file.startsWith(`${dist}${sep}`) || !existsSync(file)) continue;
        r.estimatedBytes = gzipSync(readFileSync(file)).length;
        files.set(`stalled-${files.size}`, { url: r.url, status: 200, stop: r.stop, bytes: r.estimatedBytes, estimated: true });
      }
      const list = [...files.values()].filter((f) => f.bytes != null && !f.url.startsWith("data:"));
      const bytes = list.reduce((n, f) => n + f.bytes, 0);
      const byType = {};
      for (const f of list) {
        const ext = (new URL(f.url).pathname.match(/\.([a-z0-9]+)$/i)?.[1] ?? "other").toLowerCase();
        byType[ext] = Math.round(((byType[ext] ?? 0) + f.bytes / 1e6) * 1000) / 1000;
      }
      const result = {
        build: "dist (vite build), served by vite preview with gzip",
        page: quality,
        budgetMB: BUDGET_MB,
        transferMB: Math.round((bytes / 1e6) * 1000) / 1000,
        transferMiB: Math.round((bytes / 1048576) * 1000) / 1000,
        requests: list.length,
        failed: [...files.values()].filter((f) => f.failed || f.status >= 400).map((f) => ({ url: f.url, status: f.status, failed: f.failed ?? null })),
        byType,
        files: list.sort((a, b) => b.bytes - a.bytes).map((f) => ({ file: new URL(f.url).pathname, MB: Math.round((f.bytes / 1e6) * 1000) / 1000, firstAt: f.stop, ...(f.estimated ? { estimated: true } : {}) })),
        stops: byStop,
        stalled,
        errors,
      };
      save("transfer", result);
      log(`transfer ${result.transferMB} MB in ${result.requests} requests`);
      expect.soft(result.failed, "failed requests").toEqual([]);
      expect(result.transferMB, `full-route transfer (MB); the largest files are in ${OUT}/transfer.json`).toBeLessThan(BUDGET_MB);
    } finally {
      await ctx.close();
      await new Promise((r) => server.httpServer.close(r));
    }
  });
});

test.describe("rides", () => {
  // The places of the fallback test, on the trail line at the baseline
  // markers: Ponce City Market, the Ralph McGill south landing, the North
  // Highland area and the Krog District access.
  const at = (name, offset = 0) => pointAt(TRAIL, MARKERS.find((m) => m.name === name).distance + offset);
  const PLACES = { ponce: at("Ponce City Market", 10), "ralph-landing": at("Ralph McGill south landing"), "north-highland": at("North Highland area"), krog: at("Krog District access", -5) };

  test("loading fallback: the geodata level stays under the skater while the packages load", async ({ browser }) => {
    test.setTimeout(3600000);
    mkdirSync(OUT, { recursive: true });
    const page = await browser.newPage({ viewport: VIEWPORT });
    const errors = [];
    page.on("pageerror", (err) => errors.push(String(err)));
    // Hold every package file. Only the .glb paths: the dev server serves
    // "<file>.glb?import&url" as a module of the page.
    let open = false;
    const waiting = [];
    const held = new Set();
    await page.route(/\/assets\/landmarks\/.*\.glb$/, (route) => {
      held.add(new URL(route.request().url()).pathname);
      if (open) route.continue();
      else waiting.push(route);
    });
    await page.goto(`/?${QUERY}&npcs=0&peds=0&cars=0&skaters=0`);
    await page.waitForFunction(() => window.__atl?.ready && window.__atl.level.props?.loaded && window.__atl.skaterModel?.loaded, null, { timeout: 300000, polling: 500 });
    const art = () => page.evaluate(() => Object.fromEntries(["zone2", "zone3", "zone4", "zone5", "zone6", "zone7"].map((z) => [z, window.__atl.level[z]])));
    const surfaceShown = () => page.evaluate(() => {
      let shown = 0;
      window.__atl.scene.traverse((o) => {
        if (!o.isMesh || !/^surface-/.test(o.name)) return;
        for (let p = o; p; p = p.parent) if (!p.visible) return;
        shown += 1;
      });
      return shown;
    });
    const results = {};
    for (const [name, [x, z]] of Object.entries(PLACES)) {
      await page.evaluate(([x, z]) => window.__atl.resetSkater([x, (window.__atl.level.sample(x, z)?.height ?? 20) + 0.1, z], 0), [x, z]);
      await page.waitForTimeout(4000);
      const state = await page.evaluate(([x, z]) => ({ ground: window.__atl.level.sample(x, z)?.id ?? null, skater: window.__atl.skater.position, falls: window.__atl.skater.stats.falls }), [x, z]);
      await page.screenshot({ path: `${OUT}/fallback-${name}.jpg`, type: "jpeg", quality: 70 });
      results[name] = { held: { ...state, art: await art(), surfaceMeshes: await surfaceShown() } };
      log(`fallback ${name}: ${JSON.stringify(results[name].held)}`);
    }
    open = true;
    await Promise.all(waiting.splice(0).map((route) => route.continue()));
    for (const [name, [x, z]] of Object.entries(PLACES)) {
      await page.evaluate(([x, z]) => window.__atl.resetSkater([x, (window.__atl.level.sample(x, z)?.height ?? 20) + 0.1, z], 0), [x, z]);
      await page.waitForTimeout(1500);
      await page.waitForFunction(() => ["zone2", "zone3", "zone4", "zone5", "zone6", "zone7"].every((z) => !Object.values(window.__atl.level[z] ?? {}).includes("loading")), null, { timeout: 600000, polling: 1000 });
      await page.waitForTimeout(3000);
      const state = await page.evaluate(([x, z]) => ({ ground: window.__atl.level.sample(x, z)?.id ?? null, skater: window.__atl.skater.position, falls: window.__atl.skater.stats.falls }), [x, z]);
      await page.screenshot({ path: `${OUT}/loaded-${name}.jpg`, type: "jpeg", quality: 70 });
      results[name].loaded = { ...state, art: await art(), surfaceMeshes: await surfaceShown() };
      log(`loaded ${name}: ${JSON.stringify(results[name].loaded)}`);
    }
    save("fallback", { held: [...held].sort(), places: results, errors });
    await page.close();
    expect(held.size, "package files held back").toBeGreaterThan(0);
    for (const [name, r] of Object.entries(results)) {
      expect.soft(r.held.ground, `${name}: ground under the skater while the files are held`).not.toBeNull();
      expect.soft(r.held.surfaceMeshes, `${name}: geodata ground shown while the files are held`).toBeGreaterThan(0);
      expect.soft(r.held.ground, `${name}: the same ground after the files arrive`).toBe(r.loaded.ground);
      expect.soft(Object.values(r.loaded.art).flatMap((s) => Object.values(s ?? {})).filter((s) => s === "failed"), `${name}: failed packages`).toEqual([]);
    }
    expect(errors).toEqual([]);
  });

  for (const direction of ["southbound", "northbound"]) {
    test(`the full route ${direction}, with a capture every ${SHOT_EVERY} m`, async ({ browser }) => {
      test.setTimeout(7200000);
      mkdirSync(OUT, { recursive: true });
      const { page, errors } = await openRidePage(browser);
      const line = direction === "southbound" ? TRAIL : TRAIL.slice().reverse();
      const planned = await page.evaluate((line) => window.__cont.plan(line, { cruise: 8, look: 3.5 }), line);
      const length = lengthOf(line);
      const shots = [];
      for (let m = SHOT_EVERY; m < length; m += SHOT_EVERY) shots.push(m);
      const result = await ride(page, direction, planned, { line, shots, shotName: (m) => `${direction}-${String(Math.round(m)).padStart(4, "0")}m` });
      result.routeMeters = Math.round(length * 10) / 10;
      result.errors = errors;
      save(`ride-${direction}`, { gpu: await page.evaluate(() => window.__atl.gpu), viewport: VIEWPORT, query: QUERY, ride: result });
      await page.close();
      checkRide(direction, result);
      expect.soft(planned.meters, `${direction}: the plan covers the route`).toBeGreaterThan(length - 5);
      expect(errors).toEqual([]);
    });
  }

  test("each side path out and back, and a turn back at two package boundaries", async ({ browser }) => {
    test.setTimeout(14400000);
    mkdirSync(OUT, { recursive: true });
    const { page, errors } = await openRidePage(browser);
    const sides = await page.evaluate(() => window.__cont.sidePaths.map(({ id, kind, name, length, station, points }) => ({ id, kind, name, length, station, points })));
    const results = {};
    const rides = [];
    for (const p of sides) {
      // From 12 m north on the trail, out along the path (at most 40 m),
      // back, and 12 m south on the trail.
      const reach = Math.min(p.length - 0.5, 40);
      const out = slice(p.points, 0, reach);
      const line = [...slice(TRAIL, Math.max(0, p.station - 12), p.station), ...out, ...out.slice().reverse().slice(1), ...slice(TRAIL, p.station, Math.min(lengthOf(TRAIL), p.station + 12))];
      rides.push({ name: `side-${p.id}`, line, shot: 12 + reach, info: { id: p.id, kind: p.kind, name: p.name, trailMeters: Math.round(p.station), near: nearestMarker(p.station), length: Math.round(p.length), out: Math.round(reach) } });
    }
    for (const seam of SEAMS) {
      const s = seamStation(seam.z);
      // From 30 m north of the seam to 20 m past it, back north 50 m.
      const go = slice(TRAIL, s - 30, s + 20);
      rides.push({ name: `seam-${seam.name.replace(/[^0-9a-z]+/gi, "-")}`, line: [...go, ...go.slice().reverse().slice(1)], shot: 50, info: { seam: seam.name, z: seam.z, trailMeters: Math.round(s), near: nearestMarker(s) } });
    }
    for (const r of rides) {
      const planned = await page.evaluate(({ line }) => window.__cont.plan(line, { cruise: 4.5, look: 2.2 }), r);
      const result = await ride(page, r.name, planned, { line: r.line, shots: [r.shot], shotName: () => `${r.name}-turn` });
      results[r.name] = { ...r.info, ...result };
      save("rides-side", { gpu: await page.evaluate(() => window.__atl.gpu), viewport: VIEWPORT, query: QUERY, rides: results, errors });
      checkRide(r.name, result);
      expect.soft(planned.meters, `${r.name}: the plan covers the line`).toBeGreaterThan(lengthOf(r.line) - 8);
    }
    await page.close();
    expect(errors).toEqual([]);
  });
});
