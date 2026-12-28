import { test, expect } from "@playwright/test";

// #458 and #459. Send identical inputs through the same controller with and
// without the flag. Compare the actual requests, including the phone tier.
for (const skater of ["nia", "marcus"]) {
  for (const quality of ["high", "phone"]) {
    test(`skinpreview on ${quality} for ${skater}`, async ({ browser }, info) => {
      test.setTimeout(180000);
      const phone = quality === "phone";
      const viewport = phone ? { width: 390, height: 844 } : { width: 1280, height: 720 };
      const runs = [];
      for (const preview of [false, true]) {
        const page = await browser.newPage({ viewport, hasTouch: phone, isMobile: phone });
        const errors = [], requests = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("request", (req) => {
          const path = new URL(req.url()).pathname;
          if (path.includes("/skaters/") && path.endsWith(".glb")) requests.push(path);
        });
        try {
          const flag = preview ? "&skinpreview=1" : "";
          await page.goto(`/?level=beltline-eastside&npcs=0&peds=0&cars=0&time=14&weather=clear&skater=${skater}&quality=${quality}&seed=458&capture=1${flag}`);
          await page.waitForFunction(() => window.__atl?.ready && (__atl.skaterModel.loaded || __atl.skaterModel.error));
          expect(await page.evaluate(() => __atl.skaterModel.error)).toBeNull();
          const run = await page.evaluate(async () => {
            const a = window.__atl;
            a.capture.hold(30);
            a.runScript([{ frames: 120, input: { push: true } }]);
            await a.capture.step(30);
            const push = { clip: a.skaterModel.clip, position: [...a.skater.position], tick: a.run.tick };
            return { name: a.skaterModel.name, small: a.skaterModel.small, push };
          });
          const label = preview ? "candidate" : "baseline";
          await page.screenshot({ path: info.outputPath(label + "-push.png") });
          run.coast = await page.evaluate(async () => {
            const a = window.__atl;
            await a.capture.step(45);
            return { clip: a.skaterModel.clip, position: [...a.skater.position], score: a.run.combo.score, tick: a.run.tick };
          });
          await page.screenshot({ path: info.outputPath(label + "-coast.png") });
          expect(run).toMatchObject({ name: skater, small: phone, push: { tick: 60 }, coast: { tick: 150 } });
          expect(run.push.clip).toMatch(/^push(_relaxed)?$/);
          expect(run.coast.clip).toBe("coast");
          const normal = skater === "nia" ? "nia/hero" : "marcus";
          const player = phone ? skater + "/skater-1024.glb" : preview ? "repair-preview/" + skater + ".glb" : normal + "/skater-transfer.glb";
          expect(requests).toEqual(["/assets/skaters/" + player]);
          expect(errors).toEqual([]);
          await info.attach(label, { body: JSON.stringify({ run, requests, viewport }), contentType: "application/json" });
          runs.push(run);
        } finally {
          await page.close();
        }
      }
      expect(runs[1]).toEqual(runs[0]);
    });
  }
}


for (const quality of ["high", "phone"]) {
  test(`skinpreview retains the ${quality} variant when switching skaters`, async ({ page }) => {
    test.setTimeout(120000);
    const requests = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.includes("/skaters/") && path.endsWith(".glb")) requests.push(path);
    });
    await page.goto(`/?level=greybox&skater=nia&quality=${quality}&intro=0&mute=1&skinpreview=1`);
    await page.waitForFunction(() => window.__atl?.skaterModel.loaded);
    for (const [name, count] of [["marcus", 1], ["nia", 2]]) {
      await page.locator(`#skater-select button[data-skater="${name}"]`).click();
      await page.waitForFunction((n) => __atl.skaterModel.swaps === n, count);
      expect(await page.evaluate(() => __atl.skaterModel.name)).toBe(name);
    }
    expect(requests).toEqual(["nia", "marcus"].map((name) => quality === "high"
      ? `/assets/skaters/repair-preview/${name}.glb`
      : `/assets/skaters/${name}/skater-1024.glb`));
  });
}
