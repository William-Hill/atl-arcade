import { expect, test } from "@playwright/test";

// Use the same hardware path as the capture script where available.
// Allow a software fallback on machines without accelerated WebGL.
test.use({ launchOptions: { args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] } });

for (const tier of ["high", "phone"]) {
  test(`Eastside golden hour and garden comparison on ${tier}`, async ({ page }, testInfo) => {
    test.setTimeout(300000);
    await page.setViewportSize(tier === "phone" ? { width: 844, height: 390 } : { width: 960, height: 540 });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", msg => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    const load = async gardens => {
      const query = `capture=1&light=golden&quality=${tier}&look=pbr&level=beltline-eastside&view=fixed&cam=338.6,1.3,-6,342,1,-16&gardens=${gardens}`;
      await page.goto("/?" + query);
      // Let the same models settle as in the matched capture before
      // holding the clock or navigating away from the first view.
      await page.waitForFunction(() => {
        const a = window.__atl;
        return a?.level.props?.loaded && a.skaterModel.loaded
          && (!a.pedModels || a.pedModels.loaded || a.pedModels.error)
          && (a.skaters?.settled ?? true) && (a.level.landmarks?.loaded ?? true);
      }, null, { timeout: 120000 });
      const state = await page.evaluate(async () => {
        const a = window.__atl;
        a.capture.hold();
        await a.capture.step(3);
        return {
          clock: a.weather, render: a.render, cut: a.trees.leafCut, props: a.level.props,
          trees: a.level.propsNear(337, 0, 80).filter(p => p.species),
        };
      });
      await page.screenshot({ path: testInfo.outputPath(`${tier}-gardens-${gardens}.jpg`) });
      return state;
    };
    const on = await load(1);
    expect(on.clock).toMatchObject({ kind: "clear", hour: 18.5, wet: 0 });
    expect(on.clock.elevation).toBeGreaterThan(7);
    expect(on.clock.elevation).toBeLessThan(9);
    expect(on.render.lite).toBe(tier === "phone");
    expect(on.cut).toBe(tier === "phone" ? "baked" : "procedural");
    expect(on.props.groundLight.shrubs).toBeGreaterThan(0);
    expect(on.trees.length).toBeGreaterThan(0);
    const off = await load(0);
    expect(off.props.beds).toBeUndefined();
    expect(off.props.groundLight.shrubs).toBeUndefined();
    expect(off.trees).toEqual(on.trees);
    expect(off.props.instances + on.props.beds).toBe(on.props.instances);
    expect(off.props.groundLight.gpuBytes).toBe(on.props.groundLight.gpuBytes);
    expect(errors).toEqual([]);
  });
}
