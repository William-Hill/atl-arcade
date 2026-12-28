// #775 positive control. Reuse the three approaches and wall probe from
// the original OpenCities trial. Run separately from the trail benchmark.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { cpus, loadavg } from "node:os";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { frameStats } from "./perf-lib.mjs";
import { crowdDraws, frameTail, installStudyProbe, order, packageMismatch } from "./glen-iris-study.mjs";

const { values } = parseArgs({ options: {
  dist: { type: "string" }, out: { type: "string", default: "reports/glen-iris" },
  port: { type: "string", default: "5913" }, gpu: { type: "boolean" }, time: { type: "boolean" },
} });
assert(values.dist, "Supply --dist <OpenCities study build>");
const { out, time } = values;
const port = Number(values.port);
const views = {
  north: [-406, -955, -37, 60],
  corner: [-407, -936, -30, 52],
  south: [-409, -824, -17, -39],
  wall: [-413, -875, -1, 0],
};
const devices = { desktop: [1280, 720, "high"], phone: [393, 852, "phone"] };
const report = { views, devices, cpus: cpus().length, results: {} };
mkdirSync(out, { recursive: true });
function save() {
  writeFileSync(out + (time ? "/timing.json" : "/views.json"), JSON.stringify(report, null, 2) + "\n");
}

async function measureRide() {
  const a = window.__atl;
  const x = -408.5, z = -955;
  const spawn = { position: [x, a.level.sample(x, z).height, z], yaw: Math.atan2(-1, -0.015) };
  const script = [{ frames: 360, input: { push: true } }];
  await a.runScript(script, spawn);
  a.perf.reset();
  a.fps.start();
  const end = await a.runScript(script, spawn);
  return {
    intervals: a.fps.stop(), draw: a.rendererInfo, split: a.drawSplit, systems: a.perf.report(),
    scene: window.glenIrisProbe.snapshot(end),
    resourceBytes: performance.getEntriesByType("resource").reduce((sum, r) => sum + r.encodedBodySize, 0),
  };
}

async function holdView({ pose, ticks }) {
  const a = window.__atl;
  const [x, z, dx, dz] = pose;
  const spawn = { position: [x, a.level.sample(x, z).height, z], yaw: Math.atan2(-dz, dx) };
  a.runScript([{ frames: ticks + 1, input: { push: true } }], spawn);
  const samples = [];
  for (let i = 0; i < ticks; i++) {
    await a.capture.step();
    const s = a.skater;
    samples.push([[...s.position], s.groundId, s.bonked, s.wallSlide]);
  }
  const { tiles, packages, landmarks } = window.glenIrisProbe.snapshot(a.skater);
  return {
    pose: { samples, camera: a.cameraPosition, look: a.cameraLook, fov: a.fov, clip: a.skaterModel.clip, stats: a.skater.stats },
    draw: a.rendererInfo, tiles, packages, landmarks,
  };
}

async function run(browser, device, building) {
  const [width, height, quality] = devices[device];
  const mobile = device === "phone";
  const page = await browser.newPage({
    viewport: { width, height }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: mobile ? 2 : 1,
  });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.addInitScript(installStudyProbe);
  await page.addInitScript(() => performance.setResourceTimingBufferSize(2000));
  const base = "level=beltline&run=free&look=pbr&seed=123&npcseed=1&governor=0&intro=0&teach=0&buildin=0&facts=offline&mute=1&wind=0&camfx=0&date=06-21&time=12&weather=clear";
  const mode = time ? "&perf=1" : "&capture=1&cars=0&npcs=0&skaters=0&peds=0";
  const query = base + "&quality=" + quality + mode + (building ? "&opencities=" + building : "");
  await page.goto(`http://127.0.0.1:${port}/?${query}`);
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.frames > 40 && window.glenIrisProbe.ready(), null, { timeout: 90000 });
  const meta = await page.evaluate(() => {
    const a = window.__atl, c = document.querySelector("#stage");
    return { gpu: a.gpu, render: a.render, canvas: [c.width, c.height], building: a.level.roofStudy,
      module: performance.getEntriesByType("resource").some(e => e.name.includes("/glen-iris-")) };
  });
  assert.equal(meta.building, building, "Expected an OpenCities study build");
  assert.equal(meta.module, !!building);
  assert.equal(meta.render.quality, quality);
  assert.equal(meta.render.look, "pbr");
  // The Ponce packages are outside the normal spawn. Wait for their actual attachment.
  await page.evaluate(([x, z]) => {
    const a = window.__atl;
    a.resetSkater([x, a.level.sample(x, z).height, z], -2);
  }, views.north);
  await page.waitForFunction(() => performance.getEntriesByName("atl:eastside-zone-1-art").length && window.glenIrisProbe.ready(), null, { timeout: 90000 });
  assert.equal(await page.evaluate(() => window.__atl.level.landmarks.failed), 0);
  const startPackages = await page.evaluate(() => window.glenIrisProbe.packages());
  assert.equal(packageMismatch(startPackages), null);
  const data = { query, meta, startPackages, load: loadavg()[0] };
  if (time) {
    const { intervals, ...ride } = await page.evaluate(measureRide);
    data.ride = { ...ride, frame: frameStats(intervals), tail: frameTail(intervals) };
    console.log(device, building, data.ride.frame, ride.draw);
  } else {
    data.physics = await page.evaluate(() => {
      const a = window.__atl;
      a.capture.hold(60);
      const samples = [-885, -875, -860].flatMap(z => [-418, -419, -419.5, -420, -422].map(x => a.level.sample(x, z)));
      return { count: a.physics.liveColliderCount, ids: a.physics.collidersById, grindables: a.level.grindables, samples };
    });
    data.views = {};
    for (const [name, pose] of Object.entries(views)) {
      const ticks = name === "wall" ? 140 : 35;
      const frame = await page.evaluate(holdView, { pose, ticks });
      data.views[name] = frame;
      console.log(device, building, name, frame.draw);
      if (name === "wall") continue;
      const path = `${out}/${device}-${name}-${building ? "on" : "off"}`;
      await page.screenshot({ path: path + ".png" });
      if (name === "corner") {
        await page.evaluate(() => document.body.classList.remove("capture"));
        await page.screenshot({ path: path + "-hud.png" });
        await page.evaluate(() => document.body.classList.add("capture"));
      }
    }
  }
  assert.deepEqual(errors, []);
  await page.close();
  return data;
}

const server = await preview({
  build: { outDir: resolve(values.dist) }, preview: { host: "127.0.0.1", port, strictPort: true },
});
let browser;
try {
  browser = await chromium.launch({ args: values.gpu
    ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]
    : ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
  report.browser = browser.version();
  for (const device of Object.keys(devices)) {
    const runs = report.results[device] = [];
    for (const building of time ? order : order.slice(0, 2)) {
      runs.push(await run(browser, device, building));
      save();
    }
    const [a, b] = runs;
    for (const row of runs) assert.deepEqual(row.startPackages, a.startPackages);
    if (time) {
      for (const { ride } of runs) {
        assert.ok(ride.scene.finish);
        assert.deepEqual(ride.scene.crowd, a.ride.scene.crowd);
        assert.deepEqual(crowdDraws(ride.split), crowdDraws(a.ride.split));
        assert.equal(packageMismatch(ride.scene.packages), null);
        assert.deepEqual(ride.scene.finish, a.ride.scene.finish);
        assert.deepEqual(ride.scene.packages, a.ride.scene.packages);
        assert.deepEqual(ride.scene.tiles, a.ride.scene.tiles);
        assert.ok(ride.scene.tiles.includes("building--4,-8"), "Glen Iris tile is out of view");
        assert.deepEqual(ride.scene.landmarks, { loaded: true, failed: 0 });
        assert.ok(ride.frame.frames > 0);
      }
    } else {
      assert.deepEqual(a.physics, b.physics);
      for (const name of Object.keys(views)) {
        const frame = a.views[name];
        assert.equal(packageMismatch(frame.packages), null);
        assert.deepEqual(frame.packages, b.views[name].packages);
        for (const view of [frame, b.views[name]]) assert.deepEqual(view.landmarks, { loaded: true, failed: 0 });
        assert.deepEqual(frame.pose, b.views[name].pose);
        assert.deepEqual(frame.tiles, b.views[name].tiles);
        assert.ok(frame.tiles.includes("building--4,-8"), "Glen Iris tile is out of view");
        assert.equal(frame.pose.stats.respawns, 0);
        assert.equal(frame.pose.stats.falls, 0);
      }
      assert.ok(a.views.wall.pose.samples.some(([, , hit]) => hit), "Expected a wall contact");
    }
  }
  report.passed = true;
  save();
} finally {
  await browser?.close();
  await server.close();
}
