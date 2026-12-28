import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { expect, test } from "@playwright/test";
import { endSample, packageBreaks, rideBreaks } from "../src/playtest/continuity-check.js";
import { projectOnLine } from "../src/playtest/trail-script.js";

// #477, the desktop part: the skater rides the Eastside route from Ponce
// City Market to Krog Street with no break.
//
// The rides: the full route in both directions, a turn back at each package
// boundary, and each side path of the 7 zones (scripts/zones/ponce-krog-plans.mjs).
// Each ride is one `__atl.runScript(script, start)` with no reset.
//
// The clock: the stepped capture clock at 12 frames in 1 s (5 sim ticks for
// each frame), so the ride is the same on a slow software renderer. The ride
// runs in a small viewport. A screenshot is taken in a larger viewport at each
// location: each 75 m of the main legs, and the start, the middle (or the
// turn) and the end of the other rides.
//
// A break is a stop, a fall through the ground, an end far from the planned
// end, or an art package that fails to load (src/playtest/continuity-check.js).
// A package that loads at the end of a ride gets 20 s of wall time to be ready.
// KNOWN_BREAKS lists the breaks that have an issue. A new break fails the
// spec. A known break that is gone also fails the spec: remove its line.
//
// The output goes to CONTINUITY_OUT (the default is the Playwright output
// directory): results.json and shots/. scripts/zones/ponce-krog-report.mjs
// makes the report from results.json.

const KNOWN_BREAKS = {
};

const SKATER = process.env.CONTINUITY_SKATER ?? "nia";
const QUERY = `level=beltline&run=free&quality=phone&look=pbr&skater=${SKATER}&mute=1&governor=0&npcseed=1&skaters=1`;
const RIDE_VIEW = { width: 320, height: 180 };
const SHOT_VIEW = { width: 640, height: 360 };
const CLOCK_FPS = 12;
const OUT = process.env.CONTINUITY_OUT || "e2e/.output/ponce-krog-continuity";
const ONLY = process.env.CONTINUITY_ONLY ? new RegExp(process.env.CONTINUITY_ONLY) : null;

const started = Date.now();
const note = (text) => console.log(`[ponce-krog ${Math.round((Date.now() - started) / 1000)} s] ${text}`);

let data = null; // The plans file.
const results = {}; // name -> the result of one ride.
const tracks = {}; // name -> the positions of one ride, for the fallback compare.
let meta = null;

function loadPlans() {
  if (data) return data;
  const file = `${mkdtempSync(`${tmpdir()}/ponce-krog-`)}/plans.json`;
  // The planner rides each path in the pure controller (about 20 s).
  execFileSync(process.execPath, ["scripts/zones/ponce-krog-plans.mjs", file, SKATER], { stdio: "inherit" });
  data = JSON.parse(readFileSync(file, "utf8"));
  return data;
}

// The location GLB files: the names in the zone views of src/render.
function packageNames() {
  const sources = readdirSync("src/render").filter((name) => /^(eastside-zone-?\d|zone7-view)\.js$/.test(name));
  return new Set(sources.flatMap((file) => [...readFileSync(`src/render/${file}`, "utf8").matchAll(/\/([\w-]+)\.glb"/g)].map((m) => m[1])));
}

async function openGame(page, { fallback = false } = {}) {
  const errors = [];
  const blocked = new Set();
  if (fallback) {
    const names = packageNames();
    await page.route(/\.glb(\?|$)/, (route) => {
      const path = new URL(route.request().url()).pathname;
      // A build adds a hash to the name. The plain name is tried first, because
      // a name such as "legacy-junction" also looks like a name with a hash.
      const base = path.split("/").pop().replace(/\.glb$/, "");
      const key = names.has(base) ? base : base.replace(/-[\w-]{8}$/, "");
      // "<file>.glb?import&url" is a module of the page: only the file itself is stopped.
      if (!names.has(key) || /[?&]import/.test(route.request().url())) return route.continue();
      blocked.add(path);
      return route.abort("failed");
    });
  }
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    // A stopped package file gives a network error line in the fallback run.
    if (fallback && /Failed to load resource|net::ERR_FAILED/.test(msg.text())) return;
    errors.push(msg.text());
  });
  await page.setViewportSize(RIDE_VIEW);
  await page.goto(`/?${QUERY}`);
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.level.props?.loaded && window.__atl.skaterModel.loaded, null, { timeout: 300000, polling: 500 });
  await page.evaluate(async (fps) => {
    const { projectOnLine } = await import("/src/playtest/trail-script.js");
    const a = window.__atl;
    const packages = () => {
      const out = {};
      for (const n of [1, 2, 3, 4, 5, 6, 7]) for (const [id, state] of Object.entries(a.level[`zone${n}`] ?? {})) out[`zone${n}/${id}`] = state;
      return out;
    };
    const tool = {
      ride: null,
      packages,
      // Puts the skater at the start and steps frames until no package loads (at most `ms`).
      async settle(start, ms) {
        a.capture.hold(fps);
        a.resetSkater(start.position, start.yaw);
        const t0 = performance.now();
        let frames = 0;
        do {
          await a.capture.step(1);
          frames += 1;
        } while ((frames < 5 || Object.values(packages()).includes("loading")) && performance.now() - t0 < ms);
        return { frames, ms: Math.round(performance.now() - t0), packages: packages() };
      },
      begin({ script, start, speed, line }) {
        const ride = { samples: [], log: [], done: false, finish: null, tick0: a.ticks, bumps0: a.npcs?.bumps ?? 0, line, t0: performance.now(), frames: 0 };
        tool.ride = ride;
        a.runScript(script, start).then((s) => {
          ride.finish = [...s.position];
          // The end state: the ground under the end position, and the counters
          // at the moment that the script ends.
          const [x, y, z] = ride.finish;
          // The state that runScript returns is a copy from the last tick of
          // the script, so an event after the script is not in its counters.
          const st = s.stats;
          ride.terminal = { ground: a.level.sample(x, z, y)?.height ?? null, bonks: st.bonks ?? 0, slides: st.slides ?? 0, falls: st.falls ?? 0, respawns: st.respawns ?? 0 };
          ride.done = true;
        });
        a.skater.speed = speed;
        tool.sample();
      },
      sample() {
        const ride = tool.ride;
        const s = a.skater;
        const [x, y, z] = s.position;
        const on = projectOnLine(ride.line, x, z);
        const p = a.projectSkater();
        const sample = {
          tick: a.ticks - ride.tick0, position: [x, y, z], yaw: s.yaw, speed: s.speed, state: s.state, groundId: s.groundId ?? null,
          ground: a.level.sample(x, z, y)?.height ?? null, bonks: s.stats.bonks ?? 0, slides: s.stats.slides ?? 0, falls: s.stats.falls ?? 0,
          respawns: s.stats.respawns ?? 0, bumps: (a.npcs?.bumps ?? 0) - ride.bumps0, s: on.s, off: on.d,
          outOfView: Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) > 1,
        };
        ride.samples.push(sample);
        if (ride.samples.length % 12 === 1) ride.log.push({ tick: sample.tick, packages: packages() });
        return sample;
      },
      // Steps frames until the ride is done, `maxFrames` ran, or the next mark is reached.
      //   mark: { tick } or { s, sign }: a script tick, or a distance along the line.
      async run(mark, maxFrames) {
        const ride = tool.ride;
        let last = ride.samples[ride.samples.length - 1];
        const reached = (m) => m && (m.tick !== undefined ? last.tick >= m.tick : m.sign * (last.s - m.s) >= 0);
        for (let i = 0; i < maxFrames && !ride.done && !reached(mark); i += 1) {
          await a.capture.step(1);
          ride.frames += 1;
          last = tool.sample();
        }
        return { done: ride.done, reached: Boolean(reached(mark)), last, frames: ride.frames };
      },
      // Draws one frame and returns the game canvas as a JPEG (base64). The
      // canvas is read in the animation frame that draws it. The HUD is not in
      // the canvas, so the picture shows the scene only.
      async shot(quality) {
        const ride = tool.ride;
        await a.capture.step(1);
        if (!ride.done) {
          ride.frames += 1;
          tool.sample();
        }
        const s = a.skater;
        return {
          jpeg: document.querySelector("#stage").toDataURL("image/jpeg", quality).split(",")[1],
          at: { tick: a.ticks - ride.tick0, position: [...s.position], yaw: s.yaw, state: s.state, groundId: s.groundId ?? null },
        };
      },
      // A package load takes wall time, and the game clock is stepped. Thus a
      // package that starts to load near the end of a short ride can be in
      // the "loading" state at the last tick. Frames are stepped (at most
      // `ms` of wall time) until no package loads; a package that is not
      // ready then is a break (#726: a run of one zone found this on
      // `3-park-return-to-trail`, the first ride near zone3/arboretum).
      async end(ms = 20000) {
        const ride = tool.ride;
        const t0 = performance.now();
        while (Object.values(packages()).includes("loading") && performance.now() - t0 < ms) await a.capture.step(1);
        ride.log.push({ tick: ride.samples[ride.samples.length - 1].tick, packages: packages() });
        return { samples: ride.samples, log: ride.log, finish: ride.finish, terminal: ride.terminal ?? null, frames: ride.frames, ms: Math.round(performance.now() - ride.t0) };
      },
    };
    window.__continuity = tool;
  }, CLOCK_FPS);
  const info = await page.evaluate(() => ({
    gpu: window.__atl.gpu, render: window.__atl.render, player: window.__atl.skaterModel.name,
    crowd: window.__atl.npcs?.count ?? 0, peds: window.__atl.peds?.count ?? 0, carsMoving: window.__atl.cars?.moving ?? 0, carsParked: window.__atl.cars?.parked ?? 0,
    npcSkaters: window.__atl.skaters?.loaded ?? 0,
  }));
  return { errors, blocked, info };
}

// The marks of one ride, in ride order: where a screenshot is taken.
function marksOf(plan, trailMeters) {
  if (plan.group === "main") {
    const stations = [];
    for (let m = 0; m < trailMeters; m += 75) stations.push(m);
    stations.push(trailMeters);
    const south = plan.name === "south";
    // The line of the plan starts at the start of the ride, so `s` counts up in both directions.
    return stations.map((m) => ({ label: String(Math.round(m)).padStart(4, "0"), s: Math.max(0, Math.min(trailMeters - 0.3, south ? m : trailMeters - m)), sign: 1, station: m }))
      .sort((a, b) => a.s - b.s);
  }
  let middle = Math.round(plan.ticks / 2);
  let label = "middle";
  if (plan.group === "turn") {
    // The turn in place: the first entry that brakes and steers.
    let tick = 0;
    for (const e of plan.script) {
      if (e.input.brake && e.input.steer) {
        middle = tick + Math.round(e.frames / 2);
        label = "turn";
        break;
      }
      tick += e.frames;
    }
  }
  return [{ label: "start", tick: 0 }, { label, tick: middle }, { label: "end", tick: plan.ticks }];
}

async function shoot(page, plan, mark, folder) {
  const file = `${plan.name}-${mark.label}.jpg`;
  await page.setViewportSize(SHOT_VIEW);
  // One frame in the larger viewport (5 more ticks of the ride).
  const { jpeg, at } = await page.evaluate(() => window.__continuity.shot(0.8));
  await page.setViewportSize(RIDE_VIEW);
  const bytes = Buffer.from(jpeg, "base64");
  // The file is written first, so a blank picture is there to look at.
  writeFileSync(`${OUT}/${folder}/${file}`, bytes);
  // A blank canvas compresses to less than 3 kB. A view that one object fills
  // (the camera is in a tree, for example) compresses to less than 8 kB.
  expect(bytes.length, `${file} is a blank picture`).toBeGreaterThan(3000);
  const hidden = bytes.length <= 8000;
  const known = KNOWN_VIEWS[file.replace(/\.jpg$/, "")];
  expect(hidden && !known, `${file}: one object fills the view (${bytes.length} bytes), and no issue is named for it`).toBe(false);
  return { file: `${folder}/${file}`, label: mark.label, tick: at.tick, seconds: +(at.tick / 60).toFixed(2), position: at.position.map((v) => +v.toFixed(2)), yaw: +at.yaw.toFixed(3), state: at.state, groundId: at.groundId, bytes: bytes.length, hidden, issue: hidden ? known.issue : null };
}

async function rideOne(page, plan, { folder = "shots", shots = true } = {}) {
  const { trail, trailMeters } = loadPlans();
  mkdirSync(`${OUT}/${folder}`, { recursive: true });
  const settle = await page.evaluate(({ start }) => window.__continuity.settle(start, 20000), plan);
  await page.evaluate((p) => window.__continuity.begin(p), { script: plan.script, start: plan.start, speed: plan.speed, line: plan.line });
  const marks = shots ? marksOf(plan, trailMeters) : [];
  const taken = [];
  const began = Date.now();
  for (;;) {
    const r = await page.evaluate(({ mark }) => window.__continuity.run(mark, 120), { mark: marks[0] ?? null });
    if (marks.length && (r.reached || r.done)) {
      // At the end of the ride, the marks that remain are one shot of the end.
      const mark = r.reached ? marks.shift() : marks.pop();
      if (!r.reached) marks.length = 0;
      taken.push({ ...(await shoot(page, plan, mark, folder)), station: mark.station ?? null });
    }
    if (r.done && marks.length === 0) break;
    if (Date.now() - began > 40 * 60000) throw new Error(`${plan.name}: the ride did not end in 40 minutes`);
  }
  const { samples: all, log, finish, terminal, frames, ms } = await page.evaluate(() => window.__continuity.end());
  expect(finish, `${plan.name}: the script did not end`).not.toBeNull();
  // The samples of the script only. The last sample is the end state of runScript.
  const samples = all.filter((s) => s.tick < plan.ticks);
  // The end sample: the end position of runScript, the ground under that
  // position, and the counters at the moment that the script ended.
  samples.push(endSample(samples[samples.length - 1], { tick: plan.ticks, position: finish, ...terminal }));
  const target = plan.target ?? plan.expected;
  const { breaks, summary } = rideBreaks(samples, { script: plan.script, expected: target });
  if (summary.falls) breaks.push({ kind: "fall", detail: `The rider fell ${summary.falls} time(s).` });
  const packages = packageBreaks(log);
  for (const name of packages.failed) breaks.push({ kind: "package", tick: null, seconds: null, position: null, yaw: null, detail: `The package ${name} failed to load.` });
  // A package that started to load and is not ready at the end is also a break.
  for (const name of packages.loadingAtEnd.filter((n) => !packages.failed.includes(n))) breaks.push({ kind: "package", tick: null, seconds: null, position: null, yaw: null, detail: `The package ${name} started to load and was not ready at the end of the ride.` });
  const end = samples[samples.length - 1];
  const result = {
    name: plan.name, group: plan.group, zone: plan.zone, boundary: plan.boundary, start: plan.start, planned: plan.expected, target: plan.target,
    finish: finish ? finish.map((v) => +v.toFixed(3)) : null,
    replayError: finish ? +Math.hypot(finish[0] - plan.expected[0], finish[2] - plan.expected[2]).toFixed(3) : null,
    ...summary,
    bumps: end.bumps, outOfView: samples.filter((s) => s.outOfView).length, maxOffLine: +Math.max(...samples.map((s) => s.off)).toFixed(2),
    station: plan.group === "side" ? null : [samples[0], end].map((s) => +projectOnLine(trail, s.position[0], s.position[2]).s.toFixed(1)),
    breaks, packages, settle: { frames: settle.frames, ms: settle.ms }, frames, wallMs: ms, shots: taken,
    verdict: breaks.length ? "BREAK" : "CLEAN",
    // The revision and the time of the run that made this ride.
    run: { commit: meta?.commit ?? null, date: new Date().toISOString(), query: QUERY, clockFps: CLOCK_FPS, gpu: meta?.gpu ?? null },
  };
  note(`${plan.name}: ${result.verdict} ${summary.meters} m, ${summary.seconds} s of game time in ${Math.round(ms / 1000)} s; bonks ${summary.bonks}, slides ${summary.slides}, end error ${summary.finishError} m${breaks.length ? `; ${breaks.map((b) => b.kind).join(", ")}` : ""}`);
  return { result, samples };
}

function save() {
  mkdirSync(OUT, { recursive: true });
  const file = `${OUT}/results.json`;
  // A run of a part of the spec keeps the other rides of the file.
  const old = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { rides: {} };
  const rides = { ...old.rides, ...results };
  writeFileSync(file, `${JSON.stringify({ meta: meta ?? old.meta, query: QUERY, clockFps: CLOCK_FPS, rideView: RIDE_VIEW, shotView: SHOT_VIEW, known: KNOWN_BREAKS, rides }, null, 1)}\n`);
}

// The pictures in which one object fills the view, each with its issue.
// A picture with this fault and no line here fails the test.
const KNOWN_VIEWS = {};

function check(result) {
  const kinds = [...new Set(result.breaks.map((b) => b.kind))].sort();
  const known = [...(KNOWN_BREAKS[result.name]?.kinds ?? [])].sort();
  expect(kinds, `${result.name}: ${JSON.stringify(result.breaks)}`).toEqual(known);
}

test.describe("Ponce City Market to Krog Street continuity (#477)", () => {
  let page;
  let errors;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600000);
    loadPlans();
    page = await browser.newPage({ baseURL: test.info().project.use.baseURL });
    const game = await openGame(page);
    errors = game.errors;
    meta = { ...game.info, commit: execFileSync("git", ["rev-parse", "HEAD"]).toString().trim(), date: new Date().toISOString() };
    note(`the game is open: ${meta.gpu}, ${JSON.stringify(meta.render)}`);
    expect(meta.player).toBe(data.skater);
  });

  test.afterAll(async () => {
    save();
    await page?.close();
  });

  async function rideGroup(pick) {
    const plans = data.plans.filter((p) => pick(p) && (!ONLY || ONLY.test(p.name)));
    test.skip(plans.length === 0, "CONTINUITY_ONLY selects no ride of this group");
    for (const plan of plans) {
      const { result, samples } = await rideOne(page, plan);
      results[plan.name] = result;
      tracks[plan.name] = samples;
      save();
    }
    for (const plan of plans) check(results[plan.name]);
    expect(errors).toEqual([]);
  }

  for (const leg of ["south", "north"]) {
    test(`the full route, ${leg === "south" ? "Ponce City Market to Krog Street" : "Krog Street to Ponce City Market"}`, async () => {
      test.setTimeout(45 * 60000);
      await rideGroup((p) => p.group === "main" && p.name === leg);
      const result = results[leg];
      if (!result) return;
      // The uninterrupted ride: the full trail line, and a shot at each 75 m.
      expect(result.meters).toBeGreaterThan(data.trailMeters - 10);
      expect(result.shots.length).toBe(Math.ceil(data.trailMeters / 75) + 1);
      // Each package that started to load on the way is in the scene at the end.
      expect(result.packages.ready).toEqual(expect.arrayContaining(["zone1/legacy", "zone1/north", "zone1/ponce"]));
      expect(result.packages.failed).toEqual([]);
      expect(result.packages.loadingAtEnd).toEqual([]);
    });
  }

  test("a turn back at each package boundary", async () => {
    test.setTimeout(45 * 60000);
    await rideGroup((p) => p.group === "turn");
  });

  for (const zone of [1, 2, 3, 4, 5, 6, 7]) {
    test(`the side paths of zone ${zone}`, async () => {
      test.setTimeout(90 * 60000);
      await rideGroup((p) => p.group === "side" && p.zone === zone);
    });
  }

  test("the full route with the location packages stopped (the loading fallback)", async ({ browser }) => {
    test.setTimeout(60 * 60000);
    const plans = data.plans.filter((p) => p.group === "main" && (!ONLY || ONLY.test(p.name)));
    test.skip(plans.length === 0, "CONTINUITY_ONLY selects no main leg");
    const fallbackPage = await browser.newPage({ baseURL: test.info().project.use.baseURL });
    try {
      const game = await openGame(fallbackPage, { fallback: true });
      for (const plan of plans) {
        const { result, samples } = await rideOne(fallbackPage, plan, { folder: "fallback" });
        const name = `fallback-${plan.name}`;
        // The loaded ride of this run, when it ran: the same ticks, the same positions.
        const loaded = tracks[plan.name];
        let largest = null;
        if (loaded) {
          const byTick = new Map(loaded.map((s) => [s.tick, s.position]));
          largest = 0;
          for (const s of samples) {
            const p = byTick.get(s.tick);
            if (p) largest = Math.max(largest, Math.hypot(s.position[0] - p[0], s.position[1] - p[1], s.position[2] - p[2]));
          }
        }
        // A stopped package is the test condition here, not a break.
        const breaks = result.breaks.filter((b) => b.kind !== "package");
        results[name] = { ...result, name, group: "fallback", breaks, verdict: breaks.length ? "BREAK" : "CLEAN", stopped: [...game.blocked].sort(), differenceFromLoaded: largest };
        save();
        note(`${name}: ${game.blocked.size} package files stopped; the largest difference from the loaded ride is ${largest === null ? "not measured" : `${largest.toFixed(4)} m`}`);
      }
      expect(game.blocked.size).toBeGreaterThan(0);
      for (const plan of plans) {
        const result = results[`fallback-${plan.name}`];
        // The base world carries the ride: no break without the packages.
        expect(result.breaks, JSON.stringify(result.breaks)).toEqual([]);
        expect(result.meters).toBeGreaterThan(data.trailMeters - 10);
        if (result.differenceFromLoaded !== null) expect(result.differenceFromLoaded).toBeLessThan(0.01);
      }
      expect(game.errors).toEqual([]);
    } finally {
      await fallbackPage.close();
    }
  });
});
