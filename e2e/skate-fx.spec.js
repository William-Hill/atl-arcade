import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { GRIND } from "../src/sim/skate/constants.js";

// Issue #501: grind sparks, carve sparks and skate trails
// (src/render/effects/skate-fx.js). The tests:
// - real rides on the high tier in the toon look and the pbr look (and on
//   the phone tier in the toon look): a grind on a curb ledge, and a hard
//   carve at full push on the trail. The page freezes on a frame of each (`renderPaused`), so the
//   picture is a frame of the game, not a hook;
// - the phone tier (#495): the same layered sequence (sparks, trails, dust,
//   wall sparks, speed lines) with the effects on and with
//   prefers-reduced-motion, with matched pictures, the frame times, and the
//   measured fill of the effect quads; the low tier draws nothing;
// - a stress run (#492): 40 rounds of every emitter. It records the spawn
//   counts, the slow frames and the tier settings, and checks the pool cap,
//   the reset, and the reuse, also with reduced motion.
// The walkers, the NPC skaters, and the moving cars are off, so the pictures
// are stable.

const BASE = "/?level=beltline-eastside&mute=1&time=14&weather=clear&governor=0&run=free&peds=0&skaters=0&traffic=0&minimap=0";
// The grind: a 65 m curb ledge (OSM way 1386510618). 50 ticks of push from
// 10 m before its end, then grind with the steer that holds the balance.
const LEDGE = "ledge:curb:w1386510618";
const GRIND_RIDE = {
  start: { x: -214.9, z: 772.84, yaw: 1.5525 },
  script: [
    { frames: 50, input: { push: true } },
    { frames: 150, input: { grind: true, steer: GRIND.balanceDrift / GRIND.balanceCorrect } },
  ],
};
const MAX = 96;

async function ready(page) {
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 300000 });
}

async function nextFrames(page, n) {
  const f = await page.evaluate(() => window.__atl.frames);
  await page.waitForFunction(([f0, k]) => window.__atl.frames >= f0 + k, [f, n], { timeout: 600000 });
}

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

function report(name, data) {
  mkdirSync("reports/fx", { recursive: true });
  writeFileSync(`reports/fx/${name}.json`, `${JSON.stringify(data, null, 2)}\n`);
}

// Starts a script in the page. The page freezes on the first frame where
// `stop` is true: "grind" (0.5 s into the grind) or "carve"
// (16 ticks of carve sparks). It keeps the most effect instances of a frame.
// `from` is { x, z, yaw } (the page puts the skater on the ground there), or
// nothing for the spawn.
async function ride(page, script, from, stop) {
  await page.evaluate(
    ({ script, from, stop }) => {
      const atl = window.__atl;
      const at = from ? { position: [from.x, atl.level.sample(from.x, from.z)?.height ?? 0, from.z], yaw: from.yaw } : undefined;
      const r = { running: true, stopped: false, maxInstances: 0, maxDraws: 0 };
      const watch = () => {
        const s = atl.skater;
        const info = atl.effects.info;
        r.maxInstances = Math.max(r.maxInstances, info.bursts);
        r.maxDraws = Math.max(r.maxDraws, info.draws);
        const hit = stop === "grind" ? s.state === "grind" && s.grind.time >= 0.5 : info.triggers.carveSparks >= 16;
        if (!r.stopped && hit) {
          r.stopped = true;
          r.at = { state: s.state, speed: s.speed, tick: s.tick, grind: s.grind?.id ?? null };
          r.info = info;
          atl.renderPaused = true;
        }
        if (r.running) requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
      r.done = atl.runScript(script, at).then((end) => {
        r.running = false;
        return { state: end.state, position: end.position };
      });
      window.__skfx = r;
    },
    { script, from, stop },
  );
  await page.waitForFunction(() => window.__skfx.stopped || !window.__skfx.running, null, { timeout: 1500000 });
  expect(await page.evaluate(() => window.__skfx.stopped), `the ride ended with no ${stop} frame`).toBe(true);
  return page.evaluate(() => ({ at: window.__skfx.at, info: window.__skfx.info }));
}

// The ride goes on to its end. Returns the effect info after it.
async function finish(page) {
  await page.evaluate(() => {
    window.__atl.renderPaused = false;
  });
  await page.evaluate(() => window.__skfx.done);
  return page.evaluate(() => ({ info: window.__atl.effects.info, maxInstances: window.__skfx.maxInstances, maxDraws: window.__skfx.maxDraws }));
}

// A hard carve: full push along the trail from the spawn, then a full left
// steer. 170 ticks of push reach more than 10 m/s.
const CARVE = [
  { frames: 170, input: { push: true } },
  { frames: 60, input: { push: true, steer: 1 } },
];

// #604. Read the actual burst attributes after a deterministic, full-steer
// turn and a jump. The two skates have different sample counts in a turn.
async function trailFrame(page, ticks) {
  return page.evaluate(async ticks => {
    const a = window.__atl;
    await a.capture.step(ticks);
    const g = a.scene.getObjectByName("fx-bursts").geometry;
    const { center, axis, edges, params, orient } = g.attributes;
    const ribbons = [];
    for (let i = 0; i < g.instanceCount; i++) {
      if (params.getZ(i) !== 6) continue;
      ribbons.push({
        tail: [center.getX(i), center.getY(i), center.getZ(i), edges.getX(i), edges.getY(i), orient.getX(i)],
        head: [axis.getX(i), axis.getY(i), axis.getZ(i), edges.getZ(i), edges.getW(i), orient.getY(i)],
        alpha: params.getY(i),
      });
    }
    return { state: a.skater.state, ribbons };
  }, ticks);
}

async function checkTrailBreak(page, testInfo, segs) {
  await page.evaluate(() => {
    const a = window.__atl;
    a.capture.hold(60);
    a.runScript([
      { frames: 170, input: { push: true } },
      { frames: 30, input: { push: true, steer: 1 } },
      { frames: 1, input: { push: true, jump: true } },
      { frames: 60, input: { push: true } },
    ]);
  });
  const carve = await trailFrame(page, 200);
  expect(carve.state).toBe("rolling");
  expect(carve.ribbons.length).toBeGreaterThan(segs);
  expect(carve.ribbons.length).toBeLessThanOrEqual(2 * segs);
  const heads = carve.ribbons.filter(r => r.head[5] === 1);
  expect(heads).toHaveLength(2);
  for (const [i, r] of carve.ribbons.entries()) {
    if (!heads.includes(r)) expect(r.head).toEqual(carve.ribbons[i - 1].tail);
  }
  await page.screenshot({ path: testInfo.outputPath("tight-turn.jpg"), quality: 95 });
  const air = await trailFrame(page, 7);
  expect(air.state).toBe("air");
  expect(air.ribbons.length).toBeGreaterThan(0);
  // Both tips stay on the last contact, even if a partial quad was live.
  for (const h of heads) {
    const old = air.ribbons.find(r => r.head.slice(0, 3).every((v, i) => v === h.head[i]));
    expect(old?.alpha).toBeGreaterThan(0);
    expect(old.alpha).toBeLessThan(h.alpha);
  }
  await page.screenshot({ path: testInfo.outputPath("takeoff.jpg"), quality: 95 });
  expect(await trailFrame(page, 22)).toEqual({ state: "air", ribbons: [] });
  expect((await trailFrame(page, 17)).ribbons.length).toBeGreaterThan(0);
}

for (const [quality, look] of [
  ["high", "toon"],
  ["high", "pbr"],
  ["phone", "toon"],
]) {
  test(`a grind and a hard carve make sparks and trails (${quality}, ${look})`, async ({ page }, testInfo) => {
    // Headless Chromium renders on the CPU: the rides are slow.
    test.setTimeout(3000000);
    const errors = collectErrors(page);
    await page.goto(`${BASE}&quality=${quality}&look=${look}`);
    await ready(page);
    const shot = (name) => page.screenshot({ path: `e2e/__screenshots__/skate-fx-${name}-${quality}-${look}.png`, timeout: 300000 });

    const full = quality === "high";
    const grind = await ride(page, GRIND_RIDE.script, GRIND_RIDE.start, "grind");
    expect(grind.at.grind.startsWith(LEDGE)).toBe(true);
    expect(grind.info.triggers.grindSparks).toBeGreaterThanOrEqual(25);
    expect(grind.info.pool.sparks).toBeGreaterThan(full ? 8 : 3);
    expect(grind.info.skate).toBeGreaterThan(full ? 8 : 3);
    expect(grind.info.visible.bursts).toBe(true);
    await shot("grind");
    const afterGrind = await finish(page);

    // The hard carve, with the trails behind the skates.
    const carve = await ride(page, CARVE, undefined, "carve");
    expect(carve.at.state).toBe("rolling");
    expect(carve.at.speed).toBeGreaterThan(8.5);
    expect(carve.info.triggers.carveSparks).toBeGreaterThanOrEqual(16);
    expect(carve.info.triggers.trails).toBeGreaterThanOrEqual(1);
    expect(carve.info.pool.sparks).toBeGreaterThan(full ? 4 : 1);
    // The 2 ribbons and the sparks.
    expect(carve.info.skate).toBeGreaterThan(full ? 14 : 8);
    await shot("carve");
    const afterCarve = await finish(page);

    for (const run of [afterGrind, afterCarve]) {
      expect(run.maxInstances).toBeLessThanOrEqual(MAX);
      // The effect meshes: at most 2 draw calls a pass (the screen mesh and
      // the burst mesh). The high tier draws the scene in up to 3 passes.
      expect(run.maxDraws).toBeLessThanOrEqual(6);
    }
    await checkTrailBreak(page, testInfo, full ? 10 : 5);
    report(`skate-fx-rides-${quality}-${look}`, { date: new Date().toISOString(), tier: quality, look, grind, carve, afterGrind, afterCarve });
    expect(errors, `page errors: ${errors.join(" | ")}`).toEqual([]);
  });
}

// The layered sequence of #495, from the hooks, held still: grind sparks,
// carve sparks, trails, landing dust, wall sparks, and the speed lines.
async function layered(page) {
  await page.evaluate(() => {
    const fx = window.__atl.effects;
    fx.clear();
    fx.hold(true);
    fx.trigger("speed");
    fx.trigger("trails");
    fx.trigger("grindSparks");
    fx.trigger("carveSparks");
    window.__atl.feel.trigger("dust", { strength: 1 });
    window.__atl.feel.trigger("sparks", { strength: 1 });
  });
  await nextFrames(page, 3);
  return page.evaluate(() => ({ info: window.__atl.effects.info, overdraw: window.__atl.effects.overdraw() }));
}

// The fill of each effect alone (#495: isolated toggles), held still.
const KINDS = ["speed", "dust", "sparks", "grindSparks", "carveSparks", "trails"];
async function isolated(page) {
  const out = {};
  for (const kind of KINDS) {
    await page.evaluate((k) => {
      const fx = window.__atl.effects;
      fx.clear();
      fx.hold(true);
      if (k === "dust" || k === "sparks") window.__atl.feel.trigger(k, { strength: 1 });
      else fx.trigger(k);
    }, kind);
    await nextFrames(page, 3);
    out[kind] = await page.evaluate(() => {
      const o = window.__atl.effects.overdraw();
      return { fill: o.fill, fragments: o.fragments, maxLayers: o.maxLayers, instances: o.instances.screen + o.instances.bursts };
    });
  }
  return out;
}

// The frame times (ms) of `n` rendered frames.
async function frameTimes(page, n = 40) {
  const times = await page.evaluate(
    (count) =>
      new Promise((resolve) => {
        const out = [];
        let last = performance.now();
        const tick = (now) => {
          out.push(now - last);
          last = now;
          if (out.length >= count) resolve(out);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame((now) => {
          last = now;
          requestAnimationFrame(tick);
        });
      }),
    n,
  );
  const sorted = [...times].sort((a, b) => a - b);
  return { frames: n, median: Number(sorted[Math.floor(n / 2)].toFixed(2)), p95: Number(sorted[Math.floor(n * 0.95)].toFixed(2)), slow: times.filter((t) => t >= 50).length };
}

test("the phone tier: fewer sparks, shorter trails, the measured fill, and nothing with reduced motion", async ({ page }) => {
  test.setTimeout(1800000);
  const errors = collectErrors(page);
  const out = { date: new Date().toISOString(), viewport: "1280x720, device pixel ratio 1, SwiftShader" };

  // The high tier, for the comparison.
  await page.goto(`${BASE}&quality=high&look=toon`);
  await ready(page);
  await nextFrames(page, 6);
  out.high = await layered(page);
  await page.screenshot({ path: "e2e/__screenshots__/skate-fx-layered-high-toon.png", timeout: 300000 });
  out.high.isolated = await isolated(page);

  await page.goto(`${BASE}&quality=phone&look=toon`);
  await ready(page);
  await nextFrames(page, 6);
  out.phone = await layered(page);
  out.phone.frames = await frameTimes(page);
  await page.screenshot({ path: "e2e/__screenshots__/skate-fx-layered-phone-toon.png", timeout: 300000 });
  out.phone.isolated = await isolated(page);
  await layered(page);

  // The same page with prefers-reduced-motion: the effects go at once.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await nextFrames(page, 3);
  out.reduced = await layered(page);
  out.reduced.frames = await frameTimes(page);
  await page.screenshot({ path: "e2e/__screenshots__/skate-fx-layered-phone-toon-reduced.png", timeout: 300000 });

  // The low tier.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(`${BASE}&quality=low&look=toon`);
  await ready(page);
  await nextFrames(page, 6);
  out.low = await layered(page);
  report("skate-fx-overdraw", out);

  const { high, phone, reduced, low } = out;
  expect(phone.info.policy).toMatchObject({ grindSparks: 24, carveSparks: 16, trails: 5 });
  expect(high.info.policy).toMatchObject({ grindSparks: 60, carveSparks: 40, trails: 10 });
  expect(phone.info.skate).toBeGreaterThan(8);
  expect(phone.info.skate).toBeLessThan(high.info.skate);
  expect(phone.info.pool.spawned.grind).toBeLessThanOrEqual(high.info.pool.spawned.grind / 2);
  expect(phone.info.pool.spawned.carve).toBeLessThanOrEqual(high.info.pool.spawned.carve / 2);
  for (const run of [high, phone]) {
    expect(run.info.bursts).toBeLessThanOrEqual(MAX);
    expect(run.overdraw.instances.bursts).toBe(run.info.bursts);
    expect(run.overdraw.fragments).toBeGreaterThan(0);
  }
  // The budget of the phone tier (#495): the quads of the 3 skate effects
  // together rasterize less than 1.5 % of the screen, and each less than
  // on the high tier. The layered sequence stays under the high tier.
  const skateFill = (run) => run.isolated.grindSparks.fill + run.isolated.carveSparks.fill + run.isolated.trails.fill;
  out.skateFill = { phone: skateFill(phone), high: skateFill(high) };
  report("skate-fx-overdraw", out);
  for (const kind of ["grindSparks", "carveSparks", "trails"]) {
    expect(phone.isolated[kind].fragments, kind).toBeGreaterThan(0);
    expect(phone.isolated[kind].fill, kind).toBeLessThan(high.isolated[kind].fill);
  }
  expect(skateFill(phone)).toBeLessThan(0.015);
  expect(phone.overdraw.fill).toBeLessThan(high.overdraw.fill);
  for (const run of [reduced, low]) {
    expect(run.info.enabled).toBe(false);
    expect(run.info.bursts).toBe(0);
    expect(run.info.pool.instances).toBe(0);
    expect(run.info.visible).toEqual({ screen: false, bursts: false });
    expect(run.overdraw.fragments).toBe(0);
  }
  expect(errors, `page errors: ${errors.join(" | ")}`).toEqual([]);
});

test("a stress run of every emitter stays in the pool, resets, and is used again", async ({ page }) => {
  test.setTimeout(1800000);
  const errors = collectErrors(page);
  await page.goto(`${BASE}&quality=phone&look=toon`);
  await ready(page);
  await nextFrames(page, 6);

  // 40 rounds: a grind start burst, grind sparks, carve sparks, trails,
  // dust and wall sparks, with 2 rendered frames between the rounds.
  const stress = () =>
    page.evaluate(async () => {
      const atl = window.__atl;
      const fx = atl.effects;
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      const heap = () => performance.memory?.usedJSHeapSize ?? null;
      const before = fx.info;
      const heap0 = heap();
      let maxInstances = 0;
      let slow = 0;
      let frames = 0;
      let last = performance.now();
      for (let round = 0; round < 40; round += 1) {
        fx.trigger("grind");
        fx.trigger("grindSparks");
        fx.trigger("carveSparks", undefined, { side: round % 2 ? 1 : -1 });
        fx.trigger("trails");
        atl.feel.trigger("dust", { strength: 1 });
        atl.feel.trigger("sparks", { strength: 1 });
        for (let i = 0; i < 2; i += 1) {
          await frame();
          const now = performance.now();
          if (now - last >= 50) slow += 1;
          last = now;
          frames += 1;
          maxInstances = Math.max(maxInstances, fx.info.bursts);
        }
      }
      const after = fx.info;
      fx.clear();
      await frame();
      await frame();
      const cleared = fx.info;
      fx.trigger("grindSparks");
      await frame();
      await frame();
      const reused = fx.info;
      fx.clear();
      return { before, after, cleared, reused, maxInstances, slow, frames, heapDelta: heap0 === null ? null : heap() - heap0 };
    });

  const on = await stress();
  expect(on.after.policy).toMatchObject({ grindSparks: 24, carveSparks: 16, trails: 5, dust: 4, sparks: 2 });
  const spawned = (r) => ({ grind: r.after.pool.spawned.grind - r.before.pool.spawned.grind, carve: r.after.pool.spawned.carve - r.before.pool.spawned.carve, trail: r.after.pool.spawned.trail - r.before.pool.spawned.trail });
  // 24 ticks a round at 24 and at 16 sparks per second.
  expect(spawned(on).grind).toBeGreaterThanOrEqual(40 * 9);
  expect(spawned(on).carve).toBeGreaterThanOrEqual(40 * 6);
  expect(spawned(on).trail).toBeGreaterThan(40 * 2);
  expect(on.maxInstances).toBeGreaterThan(20);
  expect(on.maxInstances).toBeLessThanOrEqual(MAX);
  expect(on.after.pool.sparks).toBeLessThanOrEqual(on.after.pool.budget.sparks);
  expect(on.cleared.bursts).toBe(0);
  expect(on.cleared.pool.instances).toBe(0);
  expect(on.reused.pool.sparks).toBeGreaterThan(0);
  expect(on.reused.skate).toBeGreaterThan(0);

  // The same run with prefers-reduced-motion: no spawn at all.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await nextFrames(page, 3);
  const reduced = await stress();
  expect(spawned(reduced)).toEqual({ grind: 0, carve: 0, trail: 0 });
  expect(reduced.maxInstances).toBe(0);
  expect(reduced.reused.pool.sparks).toBe(0);

  report("skate-fx-stress", { date: new Date().toISOString(), tier: "phone", look: "toon", rounds: 40, on: { spawned: spawned(on), ...on }, reduced: { spawned: spawned(reduced), ...reduced } });
  expect(errors, `page errors: ${errors.join(" | ")}`).toEqual([]);
});
