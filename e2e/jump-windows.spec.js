import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { SKATE } from "../src/sim/skate/constants.js";
import { bufferRide, coyoteRide, curb, replan } from "./jump-windows-ride.js";

// #472: coyote time and the landing jump buffer in the browser, on the walk
// curb of the first Ponce block. The input device is the keyboard (Space).
// The page replays a script to a point before the window, and then reads the
// real keyboard. Each run must give the jump and landing ticks of the pure
// simulation (jump-windows-ride.js).
//
// - Held clock at 60 frames a second: one frame is one simulation tick, thus
//   the key goes down on an exact tick. Coyote: no press, tick 1, tick 8
//   (last accepted), tick 9 (first refused), and a held key. Buffer: no
//   press, 0, 5 (last accepted) and 6 (first refused) ticks before the
//   landing tick, and a held key.
// - Held clock at 12 frames a second: one frame is 5 ticks. The key goes down
//   between two frames.
// - Real time: the key goes down when the page shows the skater in the air.
//   The page gives the ticks of the key events, and the pure simulation with
//   these ticks must give the same jumps.
//
// EVIDENCE=1 also writes reports/jump-windows-472/ (the timing table and two
// clips when ffmpeg is there). The spec uses the toon look: on the software
// GPU of the cloud container the pbr look draws about 1 frame a second.
// ?hitstop=0: a PERFECT landing does not stop the simulation steps, so one
// held frame is one tick in each run.

const EVIDENCE = process.env.EVIDENCE === "1";
const OUT = "reports/jump-windows-472";
const shot = (name) => `e2e/__screenshots__/jump-windows-${name}.jpg`;
const MS = 1000 / 60;

function collectErrors(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

// The page loads after the first one, with their addresses. The rides need
// one page for the whole spec: a second load stops a page.evaluate() with
// "Execution context was destroyed" (#562).
const reloads = [];

async function open(page) {
  await page.goto("/?level=beltline-eastside&look=toon&quality=low&mute=1&governor=0&weather=clear&time=14&teach=0&cars=0&npcs=0&hitstop=0");
  // "domcontentloaded" comes only for a new document, not for a change of
  // the address with history.replaceState().
  page.on("domcontentloaded", () => {
    reloads.push(page.url());
    console.warn(`jump-windows: the page loaded again (${page.url()}). The rides need one page (#562).`);
  });
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 180000 });
  await page.waitForFunction(() => window.__atl.level.skateObjects?.view && (window.__atl.level.skateObjects.view.loaded || window.__atl.level.skateObjects.view.error), null, { timeout: 180000 });
  // The ticks of the key events of Space: the next sample is tick + 1.
  await page.evaluate(() => {
    window.__keys = [];
    for (const type of ["keydown", "keyup"]) {
      window.addEventListener(
        type,
        (e) => {
          if (e.code === "Space" && !e.repeat) window.__keys.push({ type, tick: window.__atl.skater.tick, ms: performance.now() });
        },
        true,
      );
    }
  });
}

// Starts the script of the ride. With `fps` the clock is held and the frames wait for stepTo().
async function start(page, ride, fps = 0) {
  await page.evaluate(
    ({ script, from, fps }) => {
      const atl = window.__atl;
      if (fps) atl.capture.hold(fps);
      window.__keys.length = 0;
      const ride = { states: [], frames: [], at: performance.now() };
      atl.runScript(script, from);
      window.__ride = ride;
      if (!fps) {
        // Real time: the tick and the time of each frame.
        const watch = (now) => {
          if (window.__ride !== ride) return;
          ride.frames.push([atl.skater.tick, Math.round((now - ride.at) * 10) / 10, atl.skater.state]);
          requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
      }
    },
    { script: ride.script, from: ride.start, fps },
  );
}

// Held clock: draws frames until the skater is at `tick` or later. Returns the skater tick.
const stepTo = (page, tick) =>
  page.evaluate(async (tick) => {
    const atl = window.__atl;
    while (atl.skater.tick < tick) {
      await atl.capture.step(1);
      const s = atl.skater;
      window.__ride.states.push([s.tick, s.state, ...s.position]);
      await new Promise((r) => setTimeout(r, 0));
    }
    return atl.skater.tick;
  }, tick);

async function finish(page, held) {
  return page.evaluate((held) => {
    const atl = window.__atl;
    const ride = window.__ride;
    window.__ride = null;
    if (held) atl.capture.release();
    return { events: atl.events.map((e) => ({ ...e })), states: ride.states, frames: ride.frames, keys: window.__keys.map((k) => ({ ...k })) };
  }, held);
}

const ticksOf = (got, type, ride) => got.events.filter((e) => e.type === type && e.tick <= ride.ticks).map((e) => e.tick);

// The first sample tick with the key down, and the first with the key up again.
function keyTicks(got) {
  const down = got.keys.find((k) => k.type === "keydown");
  const up = got.keys.find((k) => k.type === "keyup");
  return { press: down ? down.tick + 1 : 0, release: up ? up.tick + 1 : 0, downMs: down?.ms, upMs: up?.ms };
}

// Plays the ride on the held clock. The key goes down before the frame of ride.press.
async function playHeld(page, ride, fps, { frames = null, pictureAt = null, name = "" } = {}) {
  await start(page, ride, fps);
  let i = 0;
  const to = async (tick) => {
    if (!frames) return stepTo(page, tick);
    let at = await page.evaluate(() => window.__atl.skater.tick);
    while (at < tick) {
      at = await stepTo(page, at + 1);
      if (at > ride.lead - 20) await page.screenshot({ path: `${frames}/f-${String(i++).padStart(4, "0")}.jpg`, quality: 80 });
    }
    return at;
  };
  if (ride.press > 0) {
    // The last frame before the press. At 60 frames a second it ends on the tick before the press.
    let at = await page.evaluate(() => window.__atl.skater.tick);
    const step = 60 / fps;
    while (at + step < ride.press) at = await to(at + step);
    await page.keyboard.down("Space");
    const held = Math.max(step, ride.release - ride.press);
    at = await to(at + held);
    await page.keyboard.up("Space");
  }
  if (pictureAt) {
    await to(pictureAt);
    await page.screenshot({ path: shot(name), quality: 85 });
  }
  await to(ride.ticks);
  return finish(page, true);
}

test("coyote time and the jump buffer on the Ponce curb give the ticks of the pure simulation", async ({ page }) => {
  test.setTimeout(1800000);
  await page.setViewportSize({ width: 960, height: 540 });
  const errors = collectErrors(page);
  const c = curb();
  const lastCoyote = Math.round(SKATE.coyoteTime * 60) + 1;
  const lastBuffer = Math.round(SKATE.jumpBuffer * 60) - 1;

  // The plan. The drop at the end of the curb is over the drop threshold, thus the roll off is an "edge" air.
  expect(c.drop).toBeGreaterThan(SKATE.dropThreshold);
  const plain = coyoteRide(null);
  expect(plain.want.airFrom).toBe("edge");
  expect(plain.want.jumps).toEqual([]);
  // The fall from the curb is shorter than the two windows together: no press in the fall is lost.
  expect(plain.fall).toBeLessThanOrEqual(lastCoyote + lastBuffer);
  expect(coyoteRide(lastCoyote).want.jumps).toEqual([plain.leave + lastCoyote]);
  expect(coyoteRide(lastCoyote + 1).want.jumps).toEqual([plain.leave + plain.fall + 1]);
  expect(bufferRide(lastBuffer).want.jumps).toHaveLength(2);
  expect(bufferRide(lastBuffer + 1).want.jumps).toHaveLength(1);

  await open(page);
  const report = {
    level: "beltline-eastside",
    query: "look=toon&quality=low&cars=0&npcs=0&hitstop=0",
    device: "keyboard, Space (Playwright key events into headless Chromium)",
    constants: { coyoteTime: SKATE.coyoteTime, jumpBuffer: SKATE.jumpBuffer },
    curb: { id: c.id, dropMeters: Number(c.drop.toFixed(3)), fallTicks: plain.fall, leaveTick: plain.leave },
    held60: [],
    held12: [],
    realTime: [],
  };
  const frameDir = "e2e/.output/jump-windows-frames";

  // 1. The held clock at 60 frames a second: the key goes down on an exact tick.
  const cases = [
    { ride: coyoteRide(null), name: "coyote-none" },
    { ride: coyoteRide(1), name: "coyote-1" },
    { ride: coyoteRide(lastCoyote), name: "coyote-last", picture: 12, clip: "coyote-accepted" },
    { ride: coyoteRide(lastCoyote + 1), name: "coyote-expired", picture: plain.fall + 12 },
    { ride: coyoteRide(3, 40), name: "coyote-held" },
    { ride: bufferRide(null), name: "buffer-none" },
    { ride: bufferRide(0), name: "buffer-0" },
    { ride: bufferRide(lastBuffer), name: "buffer-last", picture: 12, clip: "buffer-accepted" },
    { ride: bufferRide(lastBuffer + 1), name: "buffer-expired", picture: 12 },
    { ride: bufferRide(3, 40), name: "buffer-held" },
  ];
  for (const { ride, name, picture, clip } of cases) {
    const zero = ride.kind === "coyote" ? ride.leave : ride.land;
    let frames = null;
    if (clip && EVIDENCE) {
      frames = `${frameDir}/${clip}`;
      rmSync(frames, { recursive: true, force: true });
      mkdirSync(frames, { recursive: true });
    }
    const got = await playHeld(page, ride, 60, { frames, pictureAt: picture ? zero + picture : null, name });
    // The key samples are the planned ticks.
    const keys = keyTicks(got);
    if (ride.press > 0) expect([keys.press, keys.release], `${name}: key ticks`).toEqual([ride.press, ride.release]);
    else expect(got.keys, `${name}: no key`).toEqual([]);
    const jumps = ticksOf(got, "jump", ride);
    const lands = ticksOf(got, "land", ride);
    expect(jumps, `${name}: jump ticks`).toEqual(ride.want.jumps);
    expect(lands, `${name}: landing ticks`).toEqual(ride.want.lands);
    // The skater of each frame is the skater of the pure simulation at that tick.
    const stateAt = new Map(ride.want.states.map((s) => [s[0], s]));
    expect(got.states.length, `${name}: one frame for each tick`).toBe(ride.ticks);
    for (const [tick, state, x, y, z] of got.states) {
      const pure = stateAt.get(tick);
      expect(state, `${name}, tick ${tick}`).toBe(pure[1]);
      expect(Math.hypot(x - pure[2], y - pure[3], z - pure[4]), `${name}, tick ${tick}`).toBeLessThan(1e-6);
    }
    report.held60.push({
      name,
      pressTick: ride.press > 0 ? ride.press - zero : null,
      pressMs: ride.press > 0 ? Number(((ride.press - zero) * MS).toFixed(1)) : null,
      heldTicks: ride.press > 0 ? ride.release - ride.press : 0,
      jumpTicks: jumps.map((t) => t - zero),
      landTicks: lands.map((t) => t - zero),
      zero: ride.kind === "coyote" ? "the leave tick" : "the landing tick",
      sameAsPure: true,
    });
    if (frames) {
      mkdirSync(OUT, { recursive: true });
      const ffmpeg = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "30", "-i", `${frames}/f-%04d.jpg`, "-vf", "scale=640:-2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "30", `${OUT}/${clip}-half-speed.mp4`]);
      if (ffmpeg.status !== 0) console.warn(`jump-windows: no clip (${ffmpeg.error?.message ?? ffmpeg.stderr})`);
    }
  }

  // 2. The held clock at 12 frames a second: the key goes down between two
  // frames, and the 5 ticks of the next frame read it.
  for (const [name, plan, at] of [
    ["coyote-12fps", coyoteRide(null), plain.leave + 1],
    ["buffer-12fps", bufferRide(null), bufferRide(null).land - 4],
  ]) {
    // Coyote: the first frame that starts in the air. Buffer: the frame that holds tick `at`.
    const press = (plan.kind === "coyote" ? Math.ceil((at - 1) / 5) : Math.floor((at - 1) / 5)) * 5 + 1;
    if (plan.kind === "coyote") expect(press - plan.leave, `${name}: the press is in the coyote window`).toBeLessThanOrEqual(lastCoyote);
    else expect(plan.land - press, `${name}: the press is in the buffer window`).toBeLessThanOrEqual(lastBuffer);
    const ride = { ...plan, press, release: press + 5 };
    const got = await playHeld(page, ride, 12);
    const keys = keyTicks(got);
    expect([keys.press, keys.release], `${name}: key ticks`).toEqual([press, press + 5]);
    const pure = replan(ride, keys.press, keys.release);
    const jumps = ticksOf(got, "jump", ride);
    expect(jumps, `${name}: jump ticks`).toEqual(pure.jumps);
    expect(ticksOf(got, "land", ride), `${name}: landing ticks`).toEqual(pure.lands);
    // One press gives one jump more than the plan with no press.
    expect(jumps.length, `${name}: one jump for the press`).toBe(plan.want.jumps.length + 1);
    const zero = ride.kind === "coyote" ? ride.leave : ride.land;
    report.held12.push({ name, pressTick: press - zero, heldTicks: 5, jumpTicks: jumps.map((t) => t - zero), sameAsPure: true });
  }

  // 3. Real time: the key goes down when the page shows the window.
  for (const [name, plan, holdMs] of [
    ["coyote-real-time", coyoteRide(null), 100],
    ["buffer-real-time", bufferRide(null), 100],
    ["coyote-real-time-held", coyoteRide(null), 900],
  ]) {
    const ride = plan;
    await start(page, ride);
    if (ride.kind === "coyote") await page.waitForFunction((lead) => window.__atl.skater.tick > lead && window.__atl.skater.state === "air", ride.lead, { polling: "raf", timeout: 120000 });
    else await page.waitForFunction((tick) => window.__atl.skater.tick >= tick, ride.land - 8, { polling: "raf", timeout: 120000 });
    await page.keyboard.down("Space");
    await page.waitForTimeout(holdMs);
    await page.keyboard.up("Space");
    await page.waitForFunction((tick) => window.__atl.skater.tick >= tick, ride.ticks, { polling: "raf", timeout: 120000 });
    const got = await finish(page, false);
    const keys = keyTicks(got);
    expect(keys.press, `${name}: the key went down`).toBeGreaterThan(ride.lead);
    const pure = replan(ride, keys.press, keys.release);
    const jumps = ticksOf(got, "jump", ride);
    expect(jumps, `${name}: jump ticks`).toEqual(pure.jumps);
    expect(ticksOf(got, "land", ride), `${name}: landing ticks`).toEqual(pure.lands);
    const zero = ride.kind === "coyote" ? ride.leave : ride.land;
    const mine = jumps.filter((t) => t >= keys.press);
    // One press gives one jump or none, also with the key held.
    expect(mine.length, `${name}: jumps for one press`).toBeLessThanOrEqual(1);
    const frameMs = got.frames.slice(1).map((f, i) => f[1] - got.frames[i][1]).sort((a, b) => a - b);
    const path = !mine.length ? "no jump" : ride.kind === "buffer" ? (keys.press <= ride.land ? "jump buffer" : "ground jump") : keys.press - zero <= lastCoyote ? "coyote time" : keys.press - zero <= ride.fall ? "jump buffer" : "ground jump";
    report.realTime.push({
      name,
      medianFrameMs: Number(frameMs[Math.floor(frameMs.length / 2)].toFixed(1)),
      pressTick: keys.press - zero,
      pressMs: Number(((keys.press - zero) * MS).toFixed(1)),
      heldTicks: keys.release - keys.press,
      heldMs: Math.round(keys.upMs - keys.downMs),
      jumpTicks: mine.map((t) => t - zero),
      path,
      zero: ride.kind === "coyote" ? "the leave tick" : "the landing tick",
      sameAsPure: true,
    });
  }

  if (EVIDENCE) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}/timing.json`, `${JSON.stringify(report, null, 1)}\n`);
  }
  expect(reloads, "page loads after the first").toEqual([]);
  expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
});
