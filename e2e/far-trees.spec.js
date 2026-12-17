import { expect, test } from "@playwright/test";
import { QUALITY } from "../src/render/quality.js";

test.use({ launchOptions: { args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] } });

for (const [tier, flag, enabled] of [
  ["high", "", true],
  ["high", "&farTrees=0", false],
  ["phone", "", true],
  ["low", "", false],
  ["low", "&farTrees=1", true],
]) {
  test(`Eastside far trees on ${tier}${flag}`, async ({ page }) => {
    test.setTimeout(180000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setViewportSize(tier === "high" ? { width: 1280, height: 720 } : { width: 844, height: 390 });
    await page.goto(`/?level=beltline&view=fixed&quality=${tier}&look=pbr&capture=1&time=14&weather=clear${flag}`);
    await page.waitForFunction(() => window.__atl?.level.props?.loaded, null, { timeout: 120000 });
    const state = await page.evaluate(async () => {
      const a = window.__atl;
      a.capture.hold(60);
      a.setFixedCamera(126.4, 75, -271.7, 124.6, 59, -120);
      await a.capture.step(2);
      const mesh = a.scene.getObjectByName("far-trees");
      const layer = a.level.props.farTrees;
      const canopy = { kinds: a.trees.impostorKinds, patches: a.level.props.groundLight.patches };
      if (!mesh || !layer) return { mesh: !!mesh, layer: !!layer, canopy };
      let extended = 0;
      const m = mesh.instanceMatrix.array;
      for (let i = 0; i < mesh.count; i++) {
        const distance = Math.hypot(m[16 * i + 12] - 126.4, m[16 * i + 14] + 271.7);
        if (distance > 450 && distance < 590) extended++;
      }
      const { near, far } = a.scene.fog;
      return { near, far, layer, canopy, visible: mesh.visible, count: mesh.count, extended, fade: mesh.material.uniforms.uFade.value.toArray() };
    });
    // Explicit PBR uses the full atlas even on Low. Only Phone defaults to lite.
    expect(state.canopy.kinds).toBe(tier === "phone" ? 0 : 18);
    expect(state.canopy.patches).toBeGreaterThan(0);
    if (enabled) {
      const { far, fogNear } = QUALITY[tier];
      expect(state).toMatchObject({ near: fogNear, far, layer: { near: 200, far } });
      expect(state.fade).toEqual([180, 200, far - (tier === "high" ? 60 : 1), far]);
      expect(state.visible).toBe(true);
      expect(state.layer.trees).toBe(state.canopy.patches);
      expect(state.count).toBe(state.layer.picked);
      expect(state.count).toBeGreaterThan(0);
      expect(state.extended > 0).toBe(tier === "high");
    } else {
      expect(state).toMatchObject({ mesh: false, layer: false });
    }
    expect(errors).toEqual([]);
  });
}
