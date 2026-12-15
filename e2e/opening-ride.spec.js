import { expect, test } from "@playwright/test";

// The timings in #613 need cold GPU processes and compositor traces.
// Exercise the functional contract here, including a failed desktop GLB.
test.describe("Eastside opening ride", () => {
  test.setTimeout(240000);

  for (const skater of ["nia", "marcus", "fallback"]) {
    test(`${skater} can push while the populated trail streams in`, async ({ page }, testInfo) => {
      const errors = [];
      page.on("pageerror", (err) => errors.push(err.message));
      const fallback = skater === "fallback";
      if (fallback) await page.route("**/skater-transfer*.glb*", (route) => route.abort());
      const selected = fallback ? "nia" : skater;
      await page.addInitScript(() => {
        const request = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = (callback) => request((time) => {
          const game = window.__atl;
          const loaded = game?.skaterModel.loaded;
          callback(time);
          if (game?.frames === 1) window.openingDetail ??= loaded;
        });
      });
      await page.goto(`/?level=beltline-eastside&look=pbr&quality=high&run=free&mute=1&skater=${selected}`);
      await page.waitForFunction(() => window.__atl?.frames && !document.querySelector("#loader"), null, { timeout: 120000 });
      const start = await page.evaluate(() => {
        const { skaterModel, skater } = window.__atl;
        return { name: skaterModel.name, loaded: window.openingDetail, error: skaterModel.error, position: [...skater.position] };
      });
      expect(start.name).toBe(selected);
      expect(start.loaded).toBe(!fallback);
      expect(Boolean(start.error)).toBe(fallback);

      await page.keyboard.down("w");
      await page.waitForFunction(([x, , z]) => {
        const p = window.__atl.skater.position;
        return Math.hypot(p[0] - x, p[2] - z) > 0.1;
      }, start.position);
      await page.keyboard.up("w");
      await page.waitForFunction(() => {
        const { level, pedModels, meshyProps } = window.__atl;
        return level.props.drawn && level.landmarks.glb.models === 8 && pedModels.loaded &&
          pedModels.drawn && pedModels.crowd && meshyProps.loaded === meshyProps.kinds;
      }, null, { timeout: 90000 });
      const state = await page.evaluate(() => {
        const { level, pedModels, render } = window.__atl;
        return { facade: level.facadeGlb.loaded, props: level.props.error, peds: pedModels.error, post: render.post, look: render.look };
      });
      expect(state).toEqual({ facade: true, props: null, peds: null, post: "full", look: "pbr" });
      expect(errors).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath(`opening-${skater}.png`) });
    });
  }
});
