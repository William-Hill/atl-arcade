import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { parseGlb } from "../scripts/assets/glb-anim-dedup.js";
import { createLevelEnv } from "../src/level/ground.js";
import { withCanopy } from "../src/level/levels.js";
import { RALPH_BRIDGE } from "../src/level/geo/zone3/placements.js";
import { chainStrips, followLineScript, projectOnLine } from "../src/playtest/trail-script.js";
import { bodyFor, skateFor } from "../src/sim/skate/body.js";

// #475: a failed or slow approach package. Nia rides the Eastside Trail north
// from the spawn to the Ralph McGill bridge, through two packages of the
// zone 3 art (src/render/eastside-zone3.js):
//   corridor      the trail art from Freedom Park to the bridge. Each request
//                 fails (blocked), so the geodata ground stays the surface.
//   ralph-mcgill  the bridge art. The first request is held past the loader
//                 stall timeout. The loader retries with a new URL, uses the retry,
//                 and frees the held copy when it arrives later.
// Each frame of the ride samples the ground under the skater. The ride must
// stay on a surface, and no console error or page error may come.

const NIA = skateFor(bodyFor("nia"));
const LEVEL = withCanopy(
  JSON.parse(readFileSync(new URL("../levels/beltline-eastside/level.json", import.meta.url), "utf8")),
  JSON.parse(readFileSync(new URL("../levels/beltline-eastside/canopy.json", import.meta.url), "utf8")),
);
const QUERY = "level=beltline-eastside&quality=low&governor=0&run=free&mute=1&time=14&weather=clear&npcs=0&peds=0&cars=0&skaters=0&wind=0";
// The ride: from the spawn to the middle of the bridge deck.
const RIDE_FRAMES = 2400;
// A tick of the ride in the blocked corridor (about z -120), for a picture.
const CORRIDOR_TICK = 1000;
// A short retry policy, so the ride sees the timeout and the retry.
const RETRY = { timeoutMs: 4000, delaysMs: [500, 1000], maxAttempts: 3 };
const HOLD_FIRST_MS = 12000;
// Only the GLB requests. The dev server serves "<file>.glb?import&url" as a
// module of the page, and a hold on that request stops the page load.
const BLOCKED = /\/eastside-zone3\/corridor\.glb(\?retry=\d+)?$/;
const DELAYED = /\/ralph-mcgill-bridge\.glb(\?retry=\d+)?$/;
// The browser reports an aborted request as a console error. That is the
// blocked package itself, not a fault of the game.
const NETWORK_ERROR = /^Failed to load resource: net::ERR_FAILED$/;

function collect(page) {
  const out = { errors: [], warnings: [] };
  page.on("console", (msg) => {
    if (msg.type() === "error") out.errors.push(msg.text());
    if (msg.type() === "warning") out.warnings.push(msg.text());
  });
  page.on("pageerror", (err) => out.errors.push(`pageerror: ${err}`));
  return out;
}

function shotPath(testInfo, name) {
  if (process.env.APPROACH_SHOTS !== "1") return testInfo.outputPath(name);
  mkdirSync("e2e/__screenshots__", { recursive: true });
  return `e2e/__screenshots__/${name}`;
}

// A smaller canvas: the ride is some 2400 frames on a software GPU.
test.use({ viewport: { width: 960, height: 540 } });

test("#475: a blocked and a slow approach package keep the ride on a surface", async ({ page }, testInfo) => {
  test.setTimeout(600000);
  const log = collect(page);
  const requests = { blocked: [], delayed: [] };
  await page.route(BLOCKED, (route) => {
    requests.blocked.push(new URL(route.request().url()).search);
    return route.abort("failed");
  });
  await page.route(DELAYED, async (route) => {
    const { search } = new URL(route.request().url());
    requests.delayed.push(search);
    // The first attempt waits past the timeout; a retry waits 1 s.
    await new Promise((resolve) => setTimeout(resolve, search ? 1000 : HOLD_FIRST_MS));
    await route.continue().catch(() => {});
  });

  await page.goto(`/?${QUERY}`);
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.frames > 5, null, { timeout: 240000, polling: 200 });
  await page.evaluate(async (retry) => {
    const { APPROACH_RETRY } = await import("/src/render/approach-loader.js");
    Object.assign(APPROACH_RETRY, retry);
  }, RETRY);
  const collidersBefore = await page.evaluate(() => window.__atl.physics.liveColliderCount);
  expect(await page.evaluate(() => window.__atl.level.zone3["ralph-mcgill"])).toBe("idle");

  const env = createLevelEnv(LEVEL);
  const [trail] = chainStrips(LEVEL.strips, "trail");
  const plan = followLineScript(trail, LEVEL.spawn, env, { frames: RIDE_FRAMES, k: NIA, cruise: 9 });

  // The ride, with a sample of the ground under the skater on each frame. It
  // runs in the page; the test takes a picture on the way.
  const started = Date.now();
  await page.evaluate(({ script, start, bridgeId }) => {
    const atl = window.__atl;
    const fallback = atl.scene.getObjectByName(`building-${bridgeId}`);
    if (!fallback) throw new Error(`Missing geodata bridge ${bridgeId}`);
    const out = { frames: 0, noGround: 0, minGap: Infinity, maxGap: -Infinity, states: {}, falls: 0, zone3: [], track: [], colliders: [] };
    const loading = { frames: 0, minYaw: Infinity, maxYaw: -Infinity, maxGap: 0, missingFallback: 0 };
    out.loading = loading;
    let running = true;
    let last = "";
    const sample = () => {
      if (!running) return;
      const s = atl.skater;
      const [x, y, z] = s.position;
      const ground = atl.level.sample(x, z, y + 1);
      out.frames += 1;
      const colliders = atl.physics.liveColliderCount;
      if (!out.colliders.includes(colliders)) out.colliders.push(colliders);
      out.states[s.state] = (out.states[s.state] ?? 0) + 1;
      if (s.justFell || s.respawned) out.falls += 1;
      if (!ground) out.noGround += 1;
      else if (s.state === "rolling") {
        out.minGap = Math.min(out.minGap, y - ground.height);
        out.maxGap = Math.max(out.maxGap, y - ground.height);
      }
      const zone3 = atl.level.zone3;
      if (zone3["ralph-mcgill"] !== "ready" && !fallback.visible) loading.missingFallback++;
      if (zone3["ralph-mcgill"] === "loading" && ground && s.state === "rolling") {
        loading.frames++;
        loading.minYaw = Math.min(loading.minYaw, s.yaw);
        loading.maxYaw = Math.max(loading.maxYaw, s.yaw);
        loading.maxGap = Math.max(loading.maxGap, Math.abs(y - ground.height));
      }
      const zone = JSON.stringify(zone3);
      if (zone !== last) {
        out.zone3.push({ tick: atl.ticks, z: Math.round(z), state: JSON.parse(zone) });
        last = zone;
      }
      if (out.frames % 20 === 0) out.track.push([x, z]);
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    const t0 = atl.ticks;
    window.__approachRide = { t0, done: atl.runScript(script, start).then((end) => {
      running = false;
      return { ...out, end: { position: end.position, state: end.state } };
    }) };
  }, { script: plan.script, start: LEVEL.spawn, bridgeId: RALPH_BRIDGE });
  // In the blocked corridor: the geodata ground is the surface.
  await page.waitForFunction((tick) => window.__atl.ticks - window.__approachRide.t0 >= tick, CORRIDOR_TICK, { timeout: 600000, polling: 100 });
  await page.screenshot({ path: shotPath(testInfo, "approach-load-corridor-fallback.jpg"), type: "jpeg", quality: 85 });
  const ride = await page.evaluate(() => window.__approachRide.done);
  const rideSeconds = (Date.now() - started) / 1000;
  // On the bridge: the art of the retry.
  await page.screenshot({ path: shotPath(testInfo, "approach-load-bridge-retry.jpg"), type: "jpeg", quality: 85 });
  // The held first copy of the bridge arrives after the retry. Wait until no
  // attempt of the bridge is in flight (its download and its decode), so the
  // copy count below sees the late copy freed or attached.
  await page.waitForFunction(async () => {
    const { approachAttempts } = await import("/src/render/approach-loader.js");
    const bridge = approachAttempts()["Eastside zone 3"]?.["ralph-mcgill"];
    return window.__atl.level.zone3["ralph-mcgill"] === "ready" && bridge?.attempts === 2 && bridge.inFlight === 0;
  }, null, { timeout: 300000, polling: 500 });

  const after = await page.evaluate(async () => {
    const atl = window.__atl;
    const { approachAttempts } = await import("/src/render/approach-loader.js");
    const bridgeAttempts = approachAttempts()["Eastside zone 3"]["ralph-mcgill"];
    let bridges = 0;
    atl.scene.traverse((o) => { if (o.name === "ralph-mcgill") bridges += 1; });
    let shown = 0;
    atl.scene.traverse((o) => {
      if (o.name !== "ralph-mcgill") return;
      for (let p = o; p; p = p.parent) if (!p.visible) return;
      shown += 1;
    });
    return { zone3: atl.level.zone3, colliders: atl.physics.liveColliderCount, bridges, shown, bridgeAttempts };
  });
  const report = { rideSeconds, ride: { ...ride, track: undefined }, after, requests, warnings: log.warnings.filter((w) => /zone 3/.test(w)).map((w) => w.split("\n")[0]), errors: log.errors };
  writeFileSync(testInfo.outputPath("approach-load.json"), `${JSON.stringify(report, null, 2)}\n`);

  // The skater stays on a surface through the whole ride: a ground under her
  // on each frame, never under it, and no fall or respawn.
  expect(ride.frames).toBeGreaterThan(100);
  expect(ride.noGround).toBe(0);
  expect(ride.falls).toBe(0);
  expect(ride.minGap).toBeGreaterThan(-0.05);
  expect(Object.keys(ride.states)).not.toContain("fallen");
  // The ride follows the trail to the bridge, as planned.
  const offTrail = Math.max(...ride.track.map(([x, z]) => projectOnLine(trail, x, z).d));
  expect(offTrail).toBeLessThan(3);
  expect(Math.hypot(ride.end.position[0] - plan.state.position[0], ride.end.position[2] - plan.state.position[2])).toBeLessThan(6);
  // The colliders do not change with the art: the live count on each frame.
  expect(ride.colliders).toEqual([collidersBefore]);
  expect(after.colliders).toBe(collidersBefore);
  // The rider follows the bend on the geodata surface during the stalled load.
  expect(ride.loading.frames).toBeGreaterThan(1);
  expect(ride.loading.missingFallback).toBe(0);
  expect(ride.loading.maxYaw - ride.loading.minYaw).toBeGreaterThan(0.001);
  expect(ride.loading.maxGap).toBeLessThan(0.05);

  // The blocked package: the loader tried each attempt of the policy and then
  // kept the fallback. The retries of a plain failure keep the URL.
  expect(after.zone3.corridor).toBe("failed");
  expect(requests.blocked.length).toBeGreaterThanOrEqual(2);
  expect(requests.blocked.every((search) => search === "")).toBe(true);
  // The slow package: stalled, retried with a new URL, ready, in one copy.
  expect(ride.zone3.some(({ state }) => state["ralph-mcgill"] === "failed")).toBe(true);
  expect(after.zone3["ralph-mcgill"]).toBe("ready");
  expect(requests.delayed).toEqual(["", "?retry=2"]);
  expect(after.bridgeAttempts).toEqual({ attempts: 2, failures: 1, inFlight: 0 });
  expect(after.bridges).toBe(1);
  expect(after.shown).toBe(1);
  // The other packages of the zone load as normal.
  expect(after.zone3.skatepark).toBe("ready");

  // Warnings, not errors: the game goes on.
  expect(log.warnings.some((w) => /Eastside zone 3 corridor could not load/.test(w))).toBe(true);
  expect(log.warnings.some((w) => /Eastside zone 3 ralph-mcgill got no bytes for 4000 ms/.test(w))).toBe(true);
  expect(log.errors.filter((text) => !NETWORK_ERROR.test(text))).toEqual([]);
});

// The two packages at the spawn use some of the same maps. Derive their
// content-addressed URLs from the packed assets so a repack can rename them.
test("#477: shared maps retry a failed download and reuse a successful one", async ({ page }) => {
  test.setTimeout(300000);
  function maps(name) {
    const glb = new URL(`../assets/eastside/eastside-zone3/${name}.glb`, import.meta.url);
    const { json } = parseGlb(readFileSync(glb));
    return json.images.filter(image => image.uri).map(image => image.uri.split("/").pop());
  }
  const corridor = new Set(maps("corridor"));
  const [retry, shared] = maps("skatepark").filter(file => corridor.has(file));
  expect(shared).toBeTruthy();

  const requests = [];
  await page.route(url => url.pathname.includes("/eastside/shared/") && !url.searchParams.has("import"), route => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    const fail = name === retry && !requests.includes(name);
    requests.push(name);
    return fail ? route.abort("failed") : route.continue();
  });
  await page.goto(`/?${QUERY}`);
  await page.waitForFunction(() => {
    const zone = window.__atl?.level.zone3;
    return zone?.corridor === "ready" && zone.skatepark === "ready";
  }, null, { timeout: 240000 });
  expect(requests.filter(file => file === retry)).toHaveLength(2);
  expect(requests.filter(file => file === shared)).toHaveLength(1);
});
