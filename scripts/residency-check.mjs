// Build and preview first. Run --peak, --ride and --views serially.
// The peak sampler traverses the scene, so keep it out of the timing run.
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
// Use --effects only on a build containing the separate visual study.
// For ground batching, keep residency enabled in both runs.
// For the memory experiment, keep both draw and triangle optimizations fixed.
const lean = process.argv.includes("--leanphone");
const triangles = lean || process.argv.includes("--triangles");
const drawpack = triangles || process.argv.includes("--drawpack");
const effects = process.argv.includes("--effects");
const root = (process.env.RESIDENCY_OUT ?? "reports/residency") + "/";
mkdirSync(root, { recursive: true });
const mode = process.argv[2]?.slice(2);
assert.ok(["peak", "ride", "views"].includes(mode));
const profiles = { phone: [393, 852, "phone"], desktop: [1280, 720, "high"] };
const base = process.env.DETAIL_URL ?? "http://127.0.0.1:5481/";
const stops = {
  freedom: [337.07, -1.3, 1.464],
  trail: [166.9, -371, -0.86],
  ford: [-121, -917, -0.95],
  north: [-30, -650, 1.25],
  park: [323, -80, 1.17],
  highland: [250, 220, 2.12],
  village: [66.5, 451.16, 2.36],
  dobbs: [-80, 605, 2.25],
  irwin: [-152, 799, 1.62],
  krog: [-16, 865, 2.91],
  return: [166.9, -371, -0.86],
};
const views = ["trail", "ford", "village", "krog", "return"];
let route;
if (mode === "ride") {
  const { turns } = await import("./zones/continuity-routes.mjs");
  route = turns("nia").find((r) => r.name === "turn-470");
}
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const results = [];
function save() {
  writeFileSync(
    root + mode + ".json",
    JSON.stringify({ browser: browser.version(), profiles, stops, results }, null, 2) + "\n",
  );
}
async function run(device, variant) {
  const [width, height, quality] = profiles[device],
    phone = device === "phone",
    enabled = variant === "after";
  const p = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: phone ? 2 : 1,
    isMobile: phone,
    hasTouch: phone,
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.stack));
  p.on("console", (m) => {
    if (m.type() === "error" || /prewarming failed/.test(m.text())) errors.push(m.text().slice(-900));
  });
  const params =
    "?level=beltline&look=pbr&run=free&skater=nia&seed=123&npcseed=1&governor=0&intro=0&teach=0&buildin=0&facts=offline&mute=1&wind=0&camfx=0&date=06-21&weather=clear&time=12&quality=" +
    quality +
    (effects ? "&canopy=1&pavement=1&fronts=1&bounce=1" : "") +
    (drawpack || enabled ? "&residency=1" : "") +
    (drawpack && (triangles || enabled) ? "&drawpack=1" : "") +
    (lean && enabled ? "&leanphone=1" : "") +
    (drawpack && !lean && !(triangles && enabled) ? "&trianglepack=0" : "") +
    (mode === "views" ? "&capture=1&cars=0&npcs=0&peds=0&skaters=0" : "&perf=1");
  await p.goto(base + params);
  if (mode === "peak")
    await p.evaluate(() => {
      window.trace = [];
      function observe() {
        const a = window.__atl;
        if (a?.ready) {
          const { MB, count } = a.textureMemory;
          const n = a.residency;
          window.trace.push([Math.round(performance.now()), MB, count, n?.pending ?? 0, n?.queued ?? 0]);
        }
        requestAnimationFrame(observe);
      }
      requestAnimationFrame(observe);
    });
  await p.waitForFunction(
    () => window.__atl?.ready && __atl.frames > 40 && __atl.skaterModel.loaded && __atl.level.props.loaded,
    null,
    { timeout: 90000 },
  );
  const meta = await p.evaluate(() => {
    const a = __atl,
      c = document.querySelector("#stage");
    return { gpu: a.gpu, render: a.render, canvas: [c.width, c.height], flags: a.detailStudy, shared: a.leanPhone?.triangles ?? 0, packed: !!a.phoneDraw, trimming: !!a.phoneDraw?.trimming, active: !!a.residency };
  });
  assert.equal(meta.active, phone && (drawpack || enabled));
  assert.equal(meta.packed, phone && drawpack && (triangles || enabled));
  assert.equal(meta.trimming, phone && (lean || (triangles && enabled)));
  assert.equal(meta.shared > 0, phone && lean && enabled);
  assert.equal(meta.render.quality, quality);
  if (effects) assert.deepEqual(meta.flags, { canopy: true, pavement: true, fronts: true, bounce: true });
  const row = { device, variant, params, meta, errors, frames: {} };
  async function move(pose) {
    await p.evaluate(([x, z, yaw]) => {
      const a = __atl;
      if (a.capture.held) a.capture.release();
      a.resetSkater([x, a.level.sample(x, z).height, z], yaw);
    }, pose);
    await p.waitForTimeout(1550);
    await p.waitForFunction(
      () => {
        const a = __atl,
          r = a.residency;
        const states = [2, 3, 4, 5, 6, 7].flatMap((k) => Object.values(a.level["zone" + k] ?? {}));
        return a.level.landmarks.loaded && !states.includes("loading") && (!r || (!r.queued && !r.pending));
      },
      null,
      { timeout: 45000 },
    );
    if (pose === stops.ford)
      await p.waitForFunction(() => performance.getEntriesByName("atl:eastside-zone-1-art").length > 0);
    await p.waitForTimeout(350);
  }
  if (mode === "ride") {
    const { start, script, boundary } = route;
    await move([start.position[0], start.position[2], start.yaw]);
    const ride = await p.evaluate(
      async ({ start, script }) => {
        const a = __atl;
        const checkpoint = a.textureMemory.MB;
        const zs = [];
        let done = false;
        function sample() {
          zs.push(a.skater.position[2]);
          if (!done) requestAnimationFrame(sample);
        }
        a.perf.reset();
        a.fps.start();
        const endPromise = a.runScript(script, start);
        sample();
        const end = await endPromise;
        done = true;
        const times = a.fps.stop();
        return {
          times,
          checkpoint,
          final: a.textureMemory.MB,
          min: Math.min(...zs),
          max: Math.max(...zs),
          end: end.position,
          stats: end.stats,
          draw: a.rendererInfo,
          manager: a.residency,
        };
      },
      { start, script },
    );
    const times = ride.times.slice(5),
      sorted = times.slice().sort((a, b) => a - b);
    const q = (f) => +sorted[Math.ceil(f * sorted.length) - 1].toFixed(2);
    row.ride = {
      ...ride,
      summary: {
        frames: times.length,
        p50: q(0.5),
        p95: q(0.95),
        p99: q(0.99),
        worst: q(1),
        over25: times.filter((t) => t > 25).length,
      },
    };
    console.log(variant, row.ride.summary, ride.min, ride.max, ride.end);
    assert.ok(!ride.manager?.errors && !ride.manager?.unmanaged);
    assert.ok(ride.min < boundary && ride.max > boundary && ride.end[2] < boundary);
  } else {
    let at = 0;
    for (const [name, pose] of Object.entries(stops)) {
      if (mode === "views" && !views.includes(name)) continue;
      await move(pose);
      const frame = await p.evaluate(
        async ({ pose: [x, z, yaw], mode, at }) => {
          const a = __atl;
          if (mode === "views") {
            a.capture.hold(60);
            a.runScript([{ frames: 41, input: { push: true } }], { position: [x, a.level.sample(x, z).height, z], yaw });
            await a.capture.step(40);
          }
          const packages = [];
          a.scene.traverse((o) => {
            if (o.userData.activationId) packages.push(o.userData.activationId);
          });
          const memory = a.textureMemory;
          return {
            pose: {
              position: a.skater.position,
              camera: a.cameraPosition,
              look: a.cameraLook,
              fov: a.fov,
              clip: a.skaterModel.clip,
              ground: a.skater.groundId,
              colliders: a.physics.liveColliderCount,
            },
            draw: a.rendererInfo,
            manager: a.residency,
            batch: a.phoneDraw,
            packages: packages.sort(),
            failed: a.level.landmarks.failed,
            mb: memory.MB,
            peak: mode === "peak" ? Math.max(...window.trace.slice(at).map((r) => r[1]), memory.MB) : undefined,
            to: window.trace?.length,
          };
        },
        { pose, mode, at },
      );
      at = frame.to;
      row.frames[name] = frame;
      if (mode === "views") {
        await p.screenshot({ path: root + [device, name, variant].join("-") + ".png" });
        if (name === "return") {
          await p.evaluate(() => document.body.classList.remove("capture"));
          await p.screenshot({ path: root + [device, "hud", variant].join("-") + ".png" });
        }
      }
      console.log(device, variant, name, frame.mb, frame.peak, frame.packages.length, frame.manager?.errors);
      assert.equal(frame.failed, 0);
      assert.ok(frame.packages.length > 0);
      if (mode === "peak" && name === "return") assert.equal(frame.packages.length, 30);
      assert.ok(!frame.manager?.errors && !frame.manager?.unmanaged);
    }
    if (mode === "peak") row.trace = await p.evaluate(() => window.trace);
  }
  results.push(row);
  save();
  await p.close();
  assert.deepEqual(errors, []);
}
try {
  for (const device of mode === "views" ? ["phone", "desktop"] : ["phone"]) {
    for (const variant of mode === "ride" ? ["before", "after", "after", "before"] : ["before", "after"])
      await run(device, variant);
  }
  for (const r of results) {
    const ctrl = results.find((c) => c.device === r.device && c.variant === "before");
    assert.deepEqual(r.meta.canvas, ctrl.meta.canvas);
    if (mode === "ride") assert.deepEqual(r.ride.end, ctrl.ride.end);
    else
      for (const [name, f] of Object.entries(r.frames)) {
        const ref = ctrl.frames[name];
        if (mode === "views") assert.deepEqual(f.pose, ref.pose);
        assert.deepEqual(f.packages, ref.packages);
        if (mode === "peak" && (drawpack || r.variant === "after")) assert.ok(f.peak < 400, name + " at " + f.peak);
      }
  }
  console.log("Matched", results.length, "runs");
} finally {
  await browser.close();
}
