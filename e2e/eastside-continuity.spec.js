import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { pointAt, projectOnLine } from "../src/playtest/trail-script.js";

if (process.env.CHROME) {
  test.use({ launchOptions: {
    executablePath: process.env.CHROME,
    args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"],
  } });
}

const { trail } = JSON.parse(readFileSync("reports/eastside-baseline/replay.json"));
const joint = projectOnLine(trail, 207.7612, -323.5431).s;
const points = Array.from({ length: 161 }, (_, i) => pointAt(trail, joint - 20 + i / 4));

for (const fit of [false, true]) test(fit ? "Krog paint follows the cast sidewalk with krogpaint=1" : "Eastside north joint and Krog paint stay within the documented fault envelopes", async ({ page }, info) => {
  test.setTimeout(240000);
  await page.goto("/?level=beltline&run=free&quality=high&skater=nia&look=pbr&mute=1&governor=0" + (fit ? "&krogpaint=1" : ""));
  await page.waitForFunction(() => window.__atl?.skaterModel.loaded, null, { timeout: 120000 });
  const grade = await page.evaluate(points => {
    const samples = points.map(([x, z]) => ({ x, z, ...__atl.level.sample(x, z) }));
    const spans = samples.slice(4).map((to, i) => {
      const from = samples[i];
      return { from, to, rise: to.height - from.height };
    });
    return spans.sort((a, b) => Math.abs(b.rise) - Math.abs(a.rise))[0];
  }, points);
  await page.evaluate(() => {
    const x = -99.61, z = 807.79;
    __atl.resetSkater([x, __atl.level.sample(x, z).height, z], 0);
  });
  await page.waitForFunction(() => __atl.level.zone7?.["irwin-krog"] === "ready", null, { timeout: 90000 });
  const paint = await page.evaluate(async () => {
    const { heightNear, isPavement, triangleGrid, worldTriangles } = await import("/src/render/overlay-depth.js");
    const root = __atl.scene.getObjectByName("Eastside Zone 7 irwin-krog");
    root.updateWorldMatrix(true, true);
    const pavement = [];
    root.traverse(mesh => {
      if (mesh.isMesh && isPavement(mesh.name)) pavement.push({ name: mesh.name, grid: triangleGrid([worldTriangles(mesh)]) });
    });
    const bars = worldTriangles(root.getObjectByName("Trail_Z7_crossing_bars"));
    const buried = [], strip = [];
    for (let i = 0; i < bars.length; i += 9) {
      const [x, y, z] = [0, 1, 2].map(axis => (bars[i + axis] + bars[i + 3 + axis] + bars[i + 6 + axis]) / 3);
      for (const { name, grid } of pavement) {
        const h = heightNear(grid, x, y, z);
        if (h !== null && /cast_sidewalk/i.test(name) && x > -97.25 && x < -96.7 && z > 806.5 && z < 808.9) strip.push((y - h) * 1000);
        if (h !== null && h > y && h - y < 0.3) buried.push({ name, x, y, z, mm: (h - y) * 1000 });
      }
    }
    return { triangles: bars.length / 9, surfaces: pavement.map(p => p.name), strip, buried };
  });
  const report = JSON.stringify({ grade, paint }, null, 2);
  console.log(report);
  await info.attach("eastside-probes", { body: report, contentType: "application/json" });
  expect(grade.from.id).toBe("w83291376");
  expect(Math.abs(grade.rise)).toBeLessThan(0.47);
  expect(paint.triangles).toBeGreaterThan(0);
  expect(paint.surfaces.some(name => /sidewalk/i.test(name))).toBe(true);
  expect(paint.buried.length).toBeLessThanOrEqual(6);
  for (const hit of paint.buried) expect(hit.mm).toBeLessThan(7.3);
  if (fit) {
    expect(paint.buried).toEqual([]);
    expect(paint.strip.length).toBeGreaterThanOrEqual(6);
    for (const mm of paint.strip) {
      expect(mm).toBeGreaterThan(0);
      expect(mm).toBeLessThan(1.1);
    }
  }
});
