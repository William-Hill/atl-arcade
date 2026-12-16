import { expect, test } from "@playwright/test";

test.use({ launchOptions: { args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] } });

for (const tier of ["phone", "high"]) {
  test(`Eastside planting keeps both LODs and the shared ground map on ${tier}`, async ({ page }, testInfo) => {
    test.setTimeout(180000);
    await page.setViewportSize(tier === "phone" ? { width: 844, height: 390 } : { width: 1280, height: 720 });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", msg => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    const season = tier === "phone" ? "fall" : "spring";
    await page.goto(`/?level=beltline&look=pbr&quality=${tier}&season=${season}&time=14&weather=clear&intro=0&governor=0&mute=1&capture=1&view=fixed`);
    await page.waitForFunction(() => window.__atl?.level.props?.loaded && __atl.skaterModel.loaded, null, { timeout: 120000 });
    // The same sightline as the pass 3 trail shot. Pull back across
    // the shrub and tree transitions, without changing the render ranges.
    for (const z of [-6, 16, 57]) {
      const state = await page.evaluate(async z => {
        const a = window.__atl;
        a.capture.hold(60);
        if (!a.setFixedCamera(338.6, 25.6, z, 342, 25.45, -16)) throw Error("fixed camera unavailable");
        await a.capture.step(25);
        return { trees: a.trees, props: a.level.props };
      }, z);
      const { groundLight, beds, farTrees, drawn, lod0 } = state.props;
      expect(groundLight.shrubs).toBeGreaterThan(0);
      expect(groundLight.meadow).toBeGreaterThan(0);
      expect(groundLight.shrubs + groundLight.meadow).toBe(beds);
      expect(groundLight.patches).toBe(farTrees.trees);
      expect(groundLight.gpuBytes).toBe(2 * groundLight.width * groundLight.height);
      expect(lod0).toBeGreaterThan(0);
      expect(drawn).toBeGreaterThan(lod0);
      expect(state.trees.impostorKinds).toBe(tier === "phone" ? 0 : 18);
      expect(state.trees.leafCut).toBe(tier === "phone" ? "baked" : "procedural");
      await page.screenshot({ path: testInfo.outputPath(`${tier}-${season}-${z}.jpg`) });
    }
    expect(errors).toEqual([]);
  });
}
