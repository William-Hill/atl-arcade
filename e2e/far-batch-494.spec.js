import { expect, test } from "@playwright/test";

// #494: the far ground tiles are one batch (src/render/tile-batch.js). This
// spec opens the same fixed views with one mesh for each tile (?farbatch=0,
// "before") and with the batch ("after"), on the desktop tier and on the low
// tier. It saves matched screenshots, and it compares the draw calls and the
// triangles of the frame (?perf=1, src/perf/draw-split.js), without the
// shadow pass: the far ground casts no shadow.
//
// The scene has no people, no cars, no weather, no wind, no fact cards and
// no sky dome (the clouds of the desktop tier move with the time), so the
// two pictures of a view differ only by the batch.

const STILL = "level=beltline-eastside&mute=1&governor=0&perf=1&view=fixed&skater=capsule&peds=0&cars=0&npcs=0&weather=0&wind=0&fx=0&facts=0&teach=0&sky=0&run=free";
const VIEWS = [
  // The default fixed view: the spawn on the trail from the south-west.
  { name: "spawn", query: "" },
  // A view along the trail at 6 m over the ground, from the spawn.
  { name: "trail", query: "&cam=337,6,-1,150,2,-250" },
];
const TIERS = [
  { name: "desktop", query: "&quality=high&look=pbr" },
  { name: "low", query: "&quality=low&look=pbr" },
];

async function shot(page, query, path) {
  const errors = [];
  page.on("console", (msg) => msg.type() === "error" && errors.push(msg.text()));
  page.on("pageerror", (err) => errors.push(String(err)));
  await page.goto(`/?${query}`, { waitUntil: "commit", timeout: 300000 });
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.frames > 3, null, { timeout: 600000, polling: 500 });
  await page.waitForFunction(() => window.__atl.level.props?.loaded || window.__atl.level.props?.error, null, { timeout: 600000, polling: 500 });
  // Wait until the late loads end: no zone package is in download, and the
  // draw calls and the triangles are the same for 10 frames and 10 s. A
  // software GPU can take seconds for one frame, so time alone is not enough.
  await page.waitForFunction(() => {
    const a = window.__atl;
    const zones = [a.level.zone2, a.level.zone3, a.level.zone4, a.level.zone5, a.level.zone6, a.level.zone7];
    const loading = zones.some((z) => z && Object.values(z).includes("loading"));
    const now = loading ? null : JSON.stringify(a.drawSplit.total);
    const w = (window.__settle ??= { key: null, frame: 0, time: 0 });
    if (now === null || now !== w.key) Object.assign(w, { key: now, frame: a.frames, time: performance.now() });
    return now !== null && a.frames - w.frame >= 10 && performance.now() - w.time >= 10000;
  }, null, { timeout: 900000, polling: 500 });
  const data = await page.evaluate(() => {
    const a = window.__atl;
    const split = a.drawSplit;
    // The far tiles cast no shadow. A landmark sign can come late into the
    // shadow pass, so the comparison uses the other passes.
    const rows = split.rows.filter((r) => !r.pass.includes("shadow"));
    const total = { calls: rows.reduce((n, r) => n + r.calls, 0), triangles: rows.reduce((n, r) => n + r.triangles, 0) };
    return { total, withShadow: split.total, far: rows.filter((r) => /surface-far/.test(r.kind)), other: rows.filter((r) => !/surface-far/.test(r.kind)).map((r) => `${r.pass} ${r.kind} ${r.calls} ${r.triangles}`).sort(), terrainLod: a.level.terrainLod };
  });
  const png = await page.screenshot({ path });
  page.removeAllListeners("console");
  page.removeAllListeners("pageerror");
  return { ...data, png: png.toString("base64"), errors };
}

// The pixels of two PNG pictures that differ by more than `limit` (the sum
// of the red, green and blue differences), counted in the page.
async function changedPixels(page, a, b, limit = 24) {
  return page.evaluate(async ({ a, b, limit }) => {
    const pixels = async (base64) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
      const canvas = new OffscreenCanvas(image.width, image.height);
      const g = canvas.getContext("2d");
      g.drawImage(image, 0, 0);
      return g.getImageData(0, 0, image.width, image.height).data;
    };
    const [p, q] = [await pixels(a), await pixels(b)];
    let changed = 0;
    for (let i = 0; i < p.length; i += 4) {
      if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > limit) changed += 1;
    }
    return { changed, total: p.length / 4 };
  }, { a, b, limit });
}

for (const tier of TIERS) {
  test(`${tier.name} tier: the far ground batch gives the same picture with fewer draw calls`, async ({ page }) => {
    test.setTimeout(2400000);
    for (const view of VIEWS) {
      const query = `${STILL}${tier.query}${view.query}`;
      const before = await shot(page, `${query}&farbatch=0`, `e2e/__screenshots__/far-batch-494-${tier.name}-${view.name}-before.png`);
      const after = await shot(page, query, `e2e/__screenshots__/far-batch-494-${tier.name}-${view.name}-after.png`);
      const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
      const report = {
        tier: tier.name,
        view: view.name,
        farTiles: [before.terrainLod.far, after.terrainLod.far],
        farCalls: [sum(before.far, "calls"), sum(after.far, "calls")],
        farTriangles: [sum(before.far, "triangles"), sum(after.far, "triangles")],
        calls: [before.total.calls, after.total.calls],
        triangles: [before.total.triangles, after.total.triangles],
        callsWithShadow: [before.withShadow.calls, after.withShadow.calls],
        trianglesWithShadow: [before.withShadow.triangles, after.withShadow.triangles],
      };
      console.log(`#494 ${JSON.stringify(report)}`);
      expect(before.errors, `before: ${before.errors.join(" | ")}`).toEqual([]);
      expect(after.errors, `after: ${after.errors.join(" | ")}`).toEqual([]);

      // Before: one mesh and one draw call for each far tile in the view.
      expect(before.far.every((r) => r.kind === "mesh:surface-far")).toBe(true);
      expect(before.terrainLod.batches).toBe(0);
      expect(report.farCalls[0]).toBeGreaterThan(1);
      // After: one batch and one draw call, with the same far tiles and the
      // same triangles (the same tiles are culled).
      expect(after.far.map((r) => r.kind)).toEqual(["batched:surface-far"]);
      expect(after.terrainLod.batches).toBe(1);
      expect(report.farTiles[1]).toBe(report.farTiles[0]);
      expect(report.farCalls[1]).toBe(1);
      expect(report.farTriangles[1]).toBe(report.farTriangles[0]);
      // No other family changes (all the passes but the shadow pass).
      expect(after.other).toEqual(before.other);
      expect(report.calls[1]).toBe(report.calls[0] - report.farCalls[0] + 1);
      expect(report.triangles[1]).toBe(report.triangles[0]);

      // The same picture: materials and visibility did not change.
      const diff = await changedPixels(page, before.png, after.png);
      console.log(`#494 ${tier.name} ${view.name}: ${diff.changed} of ${diff.total} pixels differ`);
      expect(diff.changed).toBeLessThanOrEqual(diff.total * 0.001);
    }
  });
}
