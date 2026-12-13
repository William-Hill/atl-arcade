import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// Issue #502: stepped effect time at 12 fps and a cosmetic hit stop on a
// grind start and on a hard landing (src/render/effects/effect-clock.js,
// src/sim/skate/hit-stop.js). The tests:
// - with ?fxtime=stepped the effect time moves in steps of 1/12 s, a grind
//   start and a hard landing hold it, and the skater moves on each tick of
//   the hold (the sim and the input are continuous). The pictures are a
//   frame in each hold;
// - with prefers-reduced-motion the time is smooth and no hit stop starts;
// - the saved setting `fxTime: "stepped"` (src/ui/settings.js) selects the
//   stepped time, and the URL flag ?fxtime=smooth wins over it;
// - a ride with held keys through the Autopilot bridge (a push, a grind with
//   no balance input that ends in a fall, two hops) has the same falls, the
//   same movement and the same event ticks with smooth time, with stepped
//   time and with ?fx=0. A key press starts the beat clock, and the beat
//   bonus of a move comes from the audio clock, so the points are not the
//   same from run to run; the test does not compare them. ?hitstop=0 turns
//   the PERFECT hit stop of the sim (#338) off, because it also comes from
//   the audio clock.
//
// The capture clock (`__atl.capture`) holds the game, so a frame is a known
// number of simulation ticks. ?look=toon: the pbr look is very slow on
// SwiftShader (docs/decisions.md, 2026-12-09, #519).

const BASE = "/?level=beltline-eastside&mute=1&time=14&weather=clear&governor=0&run=free&peds=0&skaters=0&traffic=0&minimap=0&quality=high&look=toon";
const OUT = "reports/effect-clock";
// The curb ledge of e2e/skate-fx.spec.js.
const START = { x: -214.9, z: 772.84, yaw: 1.5525 };
const VIEW = { width: 960, height: 540 };
const CLOSED = "ws://127.0.0.1:9/v1/bridge";

async function ready(page) {
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 300000 });
}

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

// Plays `script` from `START` (lifted by `lift` m) one tick a frame, to
// `after` ticks after the first tick where the hit stop count goes up.
// Returns a row for each tick: the skater and the effect clock.
async function playToStop(page, script, lift, after) {
  return page.evaluate(
    async ({ script, lift, after, from }) => {
      const atl = window.__atl;
      const ground = atl.level.sample(from.x, from.z)?.height ?? 0;
      atl.capture.hold(60);
      let done = false;
      atl.runScript(script, { position: [from.x, ground + lift, from.z], yaw: from.yaw }).then(() => {
        done = true;
      });
      const stops0 = atl.effects.info.clock.stops;
      const rows = [];
      let stopAt = -1;
      for (let i = 0; i < 400 && !done; i += 1) {
        await atl.capture.step(1);
        const s = atl.skater;
        const c = atl.effects.info.clock;
        rows.push({ tick: s.tick, state: s.state, x: s.position[0], y: s.position[1], z: s.position[2], time: c.time, shown: c.shown, stopLeft: c.stopLeft, stops: c.stops - stops0 });
        if (stopAt < 0 && c.stops > stops0) stopAt = rows.length - 1;
        if (stopAt >= 0 && rows.length - 1 >= stopAt + after) break;
      }
      return { rows, stopAt, mode: atl.effects.info.clock.mode };
    },
    { script, lift, after, from: START },
  );
}

async function finish(page) {
  await page.evaluate(async () => {
    const atl = window.__atl;
    atl.capture.release();
    atl.renderPaused = false;
  });
}

const moved = (a, b) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
const GRIND = [
  { frames: 50, input: { push: true } },
  { frames: 60, input: { grind: true } },
];
const DROP = [{ frames: 80, input: {} }];

test("stepped time moves in steps of 1/12 s; a grind start and a hard landing hold it, and the skater goes on", async ({ page }) => {
  // Headless Chromium renders on the CPU: the rides are slow.
  test.setTimeout(2400000);
  mkdirSync(OUT, { recursive: true });
  await page.setViewportSize(VIEW);
  const errors = collectErrors(page);
  await page.goto(`${BASE}&fxtime=stepped`);
  await ready(page);
  const shot = (name) => page.screenshot({ path: `e2e/__screenshots__/effect-clock-${name}.jpg`, type: "jpeg", quality: 85, timeout: 300000 });

  // The grind start: 50 ms of hit stop, 3 frames of 16.67 ms.
  const grind = await playToStop(page, GRIND, 0, 2);
  expect(grind.mode).toBe("stepped");
  expect(grind.stopAt, "the grind start started no hit stop").toBeGreaterThan(0);
  const g = grind.rows;
  const gs = grind.stopAt;
  expect(g[gs].state).toBe("grind");
  // The row is after the frame of the snap tick: that frame took 16.67 ms
  // of the 50 ms, and gave the effects no time.
  expect(g[gs].stopLeft).toBeCloseTo(50 - 1000 / 60, 6);
  expect(g[gs].time).toBe(g[gs - 1].time);
  // Before the hold: the shown time is on the steps of 1/12 s, never ahead
  // of the time and less than one step behind it.
  for (const r of g.slice(0, gs)) {
    expect(Math.abs(r.shown * 12 - Math.round(r.shown * 12))).toBeLessThan(1e-6);
    expect(r.shown).toBeLessThanOrEqual(r.time + 1e-9);
    expect(r.time - r.shown).toBeLessThan(1 / 12 + 1e-9);
  }
  // One frame is one tick: 5 frames for each step.
  expect(new Set(g.slice(0, gs).map((r) => r.shown.toFixed(6))).size).toBe(Math.round((g[gs - 1].shown - g[0].shown) * 12) + 1);
  expect(gs).toBeGreaterThanOrEqual(5 * Math.round((g[gs - 1].shown - g[0].shown) * 12));
  // In the hold the effect time stays and the skater moves on each tick.
  for (let i = gs + 1; i <= gs + 2; i += 1) {
    expect(g[i].time).toBe(g[gs].time);
    expect(g[i].stopLeft).toBeLessThan(g[i - 1].stopLeft);
    expect(g[i].tick).toBe(g[i - 1].tick + 1);
    expect(moved(g[i - 1], g[i])).toBeGreaterThan(0.05);
  }
  await shot("grind-start");
  await finish(page);

  // The hard landing: a drop from 3 m, 80 ms of hit stop.
  const drop = await playToStop(page, DROP, 3, 3);
  expect(drop.stopAt, "the hard landing started no hit stop").toBeGreaterThan(25);
  const d = drop.rows;
  const ds = drop.stopAt;
  expect(d[ds].stopLeft).toBeCloseTo(80 - 1000 / 60, 6);
  expect(d[ds].time).toBe(d[ds - 1].time);
  expect(d[ds].state).toBe("rolling");
  for (let i = ds + 1; i <= ds + 3; i += 1) {
    expect(d[i].time).toBe(d[ds].time);
    expect(d[i].tick).toBe(d[i - 1].tick + 1);
  }
  await shot("hard-landing");
  // After the hold the time goes on.
  const after = await page.evaluate(async () => {
    const atl = window.__atl;
    await atl.capture.step(12);
    return atl.effects.info.clock;
  });
  expect(after.stopLeft).toBe(0);
  expect(after.time).toBeGreaterThan(d[ds].time + 0.1);
  await finish(page);

  writeFileSync(`${OUT}/stepped.json`, `${JSON.stringify({ date: new Date().toISOString(), start: START, grind: { stopAt: gs, rows: g.slice(Math.max(0, gs - 12)) }, drop: { stopAt: ds, rows: d.slice(Math.max(0, ds - 12)) } }, null, 2)}\n`);
  expect(errors, `page errors: ${errors.join(" | ")}`).toEqual([]);
});

test("prefers-reduced-motion: smooth time and no hit stop", async ({ page }) => {
  test.setTimeout(1200000);
  await page.setViewportSize(VIEW);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`${BASE}&fxtime=stepped`);
  await ready(page);
  const out = await page.evaluate(
    async ({ script, from }) => {
      const atl = window.__atl;
      const ground = atl.level.sample(from.x, from.z)?.height ?? 0;
      atl.capture.hold(12);
      let done = false;
      let landed = false;
      atl.runScript(script, { position: [from.x, ground + 3, from.z], yaw: from.yaw }).then(() => {
        done = true;
      });
      let maxStop = 0;
      for (let i = 0; i < 60 && !done; i += 1) {
        await atl.capture.step(1);
        maxStop = Math.max(maxStop, atl.effects.info.clock.stopLeft);
        landed ||= atl.events.some((e) => e.type === "land");
      }
      atl.capture.release();
      return { clock: atl.effects.info.clock, reduced: atl.effects.info.reducedMotion, maxStop, landed };
    },
    { script: DROP, from: START },
  );
  expect(out.reduced).toBe(true);
  expect(out.landed).toBe(true);
  expect(out.clock.mode).toBe("smooth");
  expect(out.clock.stops).toBe(0);
  expect(out.maxStop).toBe(0);
  expect(out.clock.shown).toBe(out.clock.time);
});

// The ride of the Autopilot evidence, as held keys for a number of frames
// of 5 ticks. A push, a grind with no balance input (the skater falls off
// the ledge), then two hops.
const RIDE = [
  { keys: ["W"], frames: 10 },
  { keys: ["F"], frames: 24 },
  { keys: ["W"], frames: 6 },
  { keys: ["W", "Space"], frames: 1 },
  { keys: ["W"], frames: 10 },
  { keys: ["W", "Space"], frames: 1 },
  { keys: [], frames: 12 },
];

test("the saved setting fxTime selects the stepped time, and the URL flag wins", async ({ page }) => {
  test.setTimeout(1200000);
  await page.setViewportSize(VIEW);
  const errors = collectErrors(page);
  await page.addInitScript(() => window.localStorage.setItem("atl.settings.v1", JSON.stringify({ fxTime: "stepped" })));
  await page.goto(BASE);
  await ready(page);
  expect(await page.evaluate(() => window.__atl.effects.info.clock.mode)).toBe("stepped");
  await page.goto(`${BASE}&fxtime=smooth`);
  await ready(page);
  expect(await page.evaluate(() => window.__atl.effects.info.clock.mode)).toBe("smooth");
  expect(errors).toEqual([]);
});

test("Autopilot bridge ride: the same falls, movement and event ticks with smooth time, stepped time and no effects", async ({ browser }) => {
  test.setTimeout(3000000);
  mkdirSync(OUT, { recursive: true });
  const runs = {};
  for (const [variant, query] of [
    ["smooth", "&fxtime=smooth"],
    ["stepped", "&fxtime=stepped"],
    ["nofx", "&fx=0"],
  ]) {
    const context = await browser.newContext({ viewport: VIEW });
    const page = await context.newPage();
    const errors = collectErrors(page);
    await page.goto(`${BASE}${query}&hitstop=0&autopilot=1&autopilot_url=${encodeURIComponent(CLOSED)}`);
    await ready(page);
    await page.waitForFunction(() => window.__autopilot, null, { timeout: 30000 });
    runs[variant] = await page.evaluate(
      async ({ ride, from }) => {
        const atl = window.__atl;
        const key = (args) => window.__autopilot.handle("key", args);
        const ground = atl.level.sample(from.x, from.z)?.height ?? 0;
        atl.capture.hold(12);
        // Put the skater at the start (a script of 1 tick with no input).
        const placed = atl.runScript([{ frames: 1, input: {} }], { position: [from.x, ground, from.z], yaw: from.yaw });
        await atl.capture.step(1);
        await placed;
        const stops0 = atl.effects.info.clock.stops;
        const trace = [];
        for (const part of ride) {
          await key({ mode: "release_all" });
          for (let f = 0; f < part.frames; f += 1) {
            // Each frame holds the keys again, so the lease of the bridge does not end on a slow frame.
            for (const k of part.keys) await key({ key: k, mode: "hold", lease: 10 });
            await atl.capture.step(1);
            const s = atl.skater;
            trace.push([s.tick, s.state, ...s.position, s.speed, atl.combo.bails, atl.combo.active]);
          }
        }
        await key({ mode: "release_all" });
        atl.capture.release();
        const events = atl.events.map((e) => ({ ...e }));
        const of = (type) => events.filter((e) => e.type === type).map((e) => e.tick);
        return {
          trace,
          events,
          falls: of("fall"),
          bails: of("bail"),
          snaps: of("snap"),
          lands: of("land"),
          moves: events.filter((e) => e.type === "move").map((e) => `${e.tick}:${e.name}`),
          banks: of("bank"),
          // The timing of each event, with no points and no beat result.
          timing: events.map((e) => `${e.tick}:${e.type}:${e.name ?? e.id ?? ""}`),
          score: atl.combo.score,
          clock: { mode: atl.effects.info.clock.mode, stops: atl.effects.info.clock.stops - stops0 },
        };
      },
      { ride: RIDE, from: START },
    );
    expect(errors, `page errors: ${errors.join(" | ")}`).toEqual([]);
    await context.close();
  }
  const { smooth, stepped, nofx } = runs;
  // The ride has a grind, a fall and scored moves, so the check has content.
  expect(smooth.snaps.length).toBeGreaterThanOrEqual(1);
  expect(smooth.falls.length).toBeGreaterThanOrEqual(1);
  expect(smooth.moves.length).toBeGreaterThanOrEqual(1);
  expect(smooth.clock).toMatchObject({ mode: "smooth" });
  expect(stepped.clock).toMatchObject({ mode: "stepped" });
  // The hit stops ran with the effects (the grind start), not with ?fx=0.
  expect(smooth.clock.stops).toBeGreaterThanOrEqual(1);
  expect(stepped.clock.stops).toBe(smooth.clock.stops);
  expect(nofx.clock.stops).toBe(0);
  // No change in the falls, the combo timing or the movement.
  const sim = (r) => ({ trace: r.trace, timing: r.timing, falls: r.falls, banks: r.banks });
  expect(sim(stepped)).toEqual(sim(smooth));
  expect(sim(nofx)).toEqual(sim(smooth));
  const brief = (r) => ({ ticks: r.trace.at(-1)[0], falls: r.falls, bails: r.bails, snaps: r.snaps, lands: r.lands, moves: r.moves, banks: r.banks, score: r.score, clock: r.clock });
  writeFileSync(`${OUT}/bridge-ride.json`, `${JSON.stringify({ date: new Date().toISOString(), start: START, ride: RIDE, same: true, smooth: brief(smooth), stepped: brief(stepped), nofx: brief(nofx) }, null, 2)}\n`);
});
