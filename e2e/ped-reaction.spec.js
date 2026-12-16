import { test, expect } from "@playwright/test";

// Exercise the shipped skeleton and mixer, including promotion from the
// baked pool mid-cheer. The Eastside follow-camera rides are in the report.
test("a newly visible walker joins the current gesture and settles into idle", async ({ page }) => {
  await page.route("**/blank.html", route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
  await page.goto("/blank.html");
  const result = await page.evaluate(async () => {
    const { createPedModels, PED_MODEL_URLS } = await import("/src/render/ped-models.js");
    const { cueCheers, stepCheer } = await import("/src/sim/npc/reaction.js");
    const { POSE } = await import("/src/sim/ped-activity.js");
    const models = createPedModels({ urls: { elder_polo: PED_MODEL_URLS.elder_polo }, variants: {}, variantUrls: {} });
    await models.ready;
    const p = { id: 0, x: 0, z: 0, fx: 1, fz: 0, speed: 1, phase: 0, pose: POSE.walk, cheer: 2.5, look: 7, lead: -1, with: -1 };
    const nia = [0, 0, 4];
    const visible = models.rig("elder_polo");
    const entering = models.rig("elder_polo");
    const height = rig => {
      rig.root.updateMatrixWorld(true);
      let y;
      rig.root.traverse(bone => {
        if (bone.name.endsWith("LeftHand")) y = bone.matrixWorld.elements[13];
      });
      return y;
    };
    const pace = r => models.pace(r, p.speed, 1 / 60, 3, p.pose, p.reaction);
    cueCheers([p], [0], nia);
    const samples = [];
    for (let tick = 1; tick <= 280; tick++) {
      // After the arms settle, bank again during the turn back.
      if (tick === 124) {
        p.cheer = 2.5;
        cueCheers([p], [0], nia);
      }
      if (p.cheer > 0) stepCheer(p, nia, 1 / 60);
      pace(visible);
      if (tick === 42) {
        pace(entering);
        samples.push(height(visible), height(entering));
      }
      if (tick === 1 || tick === 123 || tick === 165 || tick === 280) samples.push(height(visible));
    }
    return { samples, heading: p.fx, idle: visible.idle.getEffectiveWeight(), weight: visible.poseAction("cheer").getEffectiveWeight() };
  });
  const [start, raised, joined, settled, repeated, end] = result.samples;
  expect(raised).toBeGreaterThan(start + 0.6);
  expect(joined).toBeCloseTo(raised, 4);
  expect(repeated).toBeGreaterThan(settled + 0.6);
  expect(end).toBeLessThan(raised - 0.6);
  expect(result.heading).toBeCloseTo(1);
  expect(result.idle).toBe(1);
  expect(result.weight).toBe(0);
});
