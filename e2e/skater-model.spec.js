import { expect, test } from "@playwright/test";

const VIEWS = ["front", "back", "left", "right", "three-quarter"];
import { SKATER_BODIES, SKATE_STACK } from "../src/sim/skate/body.js";

// The height range (m) of each skater, with the skates: the dossier height
// plus the skate (src/sim/skate/body.js), +-3 cm.
const SKATERS = Object.fromEntries(Object.entries(SKATER_BODIES).map(([n, b]) => [n, [b.height + SKATE_STACK - 0.03, b.height + SKATE_STACK + 0.03]]));

test("an NPC download cannot replace either player variant of Nia", async ({ page }) => {
  await page.goto("/skater.html?skater=marcus");
  const result = await page.evaluate(async () => {
    const { cloneSkaterModel, fetchSkaterModel, loadSkaterModel } = await import("/src/render/skater-model.js");
    const npcBytes = fetchSkaterModel("nia", null, { npc: true });
    const first = await cloneSkaterModel("nia", npcBytes, { lod1: true });
    const hero = await loadSkaterModel("nia", fetchSkaterModel("nia"));
    const phone = await loadSkaterModel("nia", fetchSkaterModel("nia", null, { small: true }));
    const second = await cloneSkaterModel("nia", npcBytes, { lod1: true });
    const triangles = (m) => m.skinnedMeshes.reduce((sum, part) => sum + part.geometry.index.count / 3, 0);
    const durations = Object.fromEntries(phone.animations.map((clip) => [clip.name, clip.duration]));
    // A held first frame makes the groove fall behind on each repeat.
    const mistimed = hero.animations.filter((clip) =>
      !clip.tracks.every((track) => track.times[0] === 0) ||
      Math.abs(clip.duration - (durations[clip.name] ?? Infinity)) >= 1e-6
    );
    return {
      mistimed: mistimed.map((clip) => clip.name),
      triangles: [first, hero, phone, second].map(triangles),
      far: first.lod1Mesh?.skeleton === first.skinnedMesh.skeleton,
      shared: first.skinnedMesh.geometry === second.skinnedMesh.geometry,
      independent: first.skinnedMesh.skeleton !== second.skinnedMesh.skeleton,
      modeled: Boolean(hero.garment && hero.face && !phone.garment && phone.face),
    };
  });
  expect(result).toEqual({ mistimed: [], triangles: [23472, 196206, 23472, 23472], far: true, shared: true, independent: true, modeled: true });
});

for (const [name, [minH, maxH]] of Object.entries(SKATERS)) {

test(`the ${name} GLB loads skinned with Draco and no console errors`, async ({ page }) => {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  const cdn = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.protocol.startsWith("http") && url.hostname !== "localhost") cdn.push(req.url());
  });

  await page.goto(`/skater.html?skater=${name}`);
  await page.waitForFunction(() => window.__skater && (window.__skater.ready || window.__skater.error), null, {
    timeout: 30000,
  });
  const info = await page.evaluate(() => ({ error: window.__skater.error, ...window.__skater.info }));
  expect(info.error).toBeNull();
  expect(info.skinned).toBe(true);
  expect(info.bones).toBe(65);
  // Count every primitive, including Nia's separately skinned hair and clothing.
  expect(info.triangles).toBe(name === "nia" ? 196206 : 39074);
  // The dossier height, wheels on the ground, centered on the origin.
  expect(info.min[1]).toBeCloseTo(0, 1);
  expect(info.max[1] - info.min[1]).toBeGreaterThan(minH);
  expect(info.max[1] - info.min[1]).toBeLessThan(maxH);

  for (const view of VIEWS) {
    await page.evaluate((v) => window.__skater.setView(v), view);
    await page.waitForTimeout(100);
    await page.screenshot({ path: test.info().outputPath(`${name}-${view}.png`) });
  }

  expect(cdn, `requests off localhost: ${cdn.join(" | ")}`).toEqual([]);
  expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
});
}
