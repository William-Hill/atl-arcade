import { test, expect } from "@playwright/test";

// Exercise the real player loader and both dynamic animation imports together.
// Switching back must reuse Nia's model, including the selected motion set.
for (const quality of ["phone", "high"]) {
  for (const enabled of [false, true]) {
    test(`${quality} player switches with dance and trick previews ${enabled ? "on" : "off"}`, async ({ browser }) => {
      test.setTimeout(150000);
      const phone = quality === "phone";
      const page = await browser.newPage(phone
        ? { isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } }
        : { viewport: { width: 1280, height: 720 } });
      const requests = [], errors = [];
      page.on("request", req => requests.push(new URL(req.url()).pathname));
      page.on("pageerror", error => errors.push(error.message));
      try {
        const flags = enabled ? "&trickpreview=1&dancetrial=1" : "";
        await page.goto(`/?level=greybox&skater=nia&quality=${quality}&intro=0&mute=1${flags}`);
        await page.waitForFunction(() => window.__atl && (__atl.skaterModel.loaded || __atl.skaterModel.error));
        for (const [swaps, name] of ["nia", "marcus", "nia"].entries()) {
          if (swaps) {
            await page.locator(`#skater-select button[data-skater="${name}"]`).click();
            await page.waitForFunction(n => __atl.skaterModel.swaps === n || __atl.skaterModel.error, swaps);
          }
          expect(await page.evaluate(() => {
            const { name, small, error, loaded } = __atl.skaterModel;
            return { name, small, error, loaded };
          })).toEqual({ name, small: phone, error: null, loaded: true });
        }
        const players = ["nia", "marcus"];
        const base = players.map(name => phone ? name + "/skater-1024.glb" : enabled
          ? "repair-preview/" + name + ".glb" : (name === "nia" ? "nia/hero" : name) + "/skater-transfer.glb");
        const patches = enabled ? players.map(name => "trick-preview/" + name + (phone ? "-compact.glb" : "-desktop.glb")) : [];
        const files = requests.filter(p => p.includes("/skaters/") && p.endsWith(".glb"));
        expect(files.sort()).toEqual([...base, ...patches].map(f => "/assets/skaters/" + f).sort());
        expect(requests.includes("/src/render/dance-trials.js")).toBe(enabled);
        expect(errors).toEqual([]);
      } finally {
        await page.close();
      }
    });
  }
}
