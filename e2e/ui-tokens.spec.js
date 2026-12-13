import { expect as baseExpect, test, devices } from "@playwright/test";
import { contrastReport, lowContrast } from "./a11y-helpers.js";

// The remainders of #302 and the settings row of #502:
// - the full map, the minimap, the spot icons and the banner accent read
//   the style tokens (src/ui/canvas-tokens.js); a change of a token on the
//   root draws the maps and the icons again with the new value;
// - the settings menu has an "Effect time" row (smooth or stepped). It
//   applies at once and stays after a reload; the URL flag ?fxtime wins;
// - pictures of the changed screens on the high tier, a phone in portrait
//   and a phone in landscape, with no overlap of the HUD items and texts
//   at 4.5:1 or more.
//
//   UI_SHOTS=before npx playwright test e2e/ui-tokens.spec.js -g pictures
// saves the "before" pictures with no check (run it on the commit before
// this change). Pictures: e2e/__screenshots__/ui-tokens-<before|after>-<view>-<screen>.jpg.
//
// The look is Toon: the PBR look is very slow on the software renderer of
// a cloud computer (docs/decisions.md, 2026-12-09, #519).

const expect = baseExpect.configure({ timeout: 30000 });
const MODE = process.env.UI_SHOTS === "before" ? "before" : "after";
const SHOTS = "e2e/__screenshots__";
const QUERY = "level=beltline-eastside&mute=1&look=toon&governor=0&weather=clear&time=14&cars=0&npcs=0&peds=0&skaters=0&traffic=0&intro=0";
const { defaultBrowserType, ...pixel } = devices["Pixel 7"]; // eslint-disable-line no-unused-vars

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

async function ready(page, query = "") {
  await page.goto(`/?${QUERY}${query}`);
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5 && window.__atl.minimap?.state.draws > 0, null, { timeout: 300000 });
}

// The count of pixels of a canvas with the color [r, g, b] (± 2).
async function pixelsOf(page, selector, rgb) {
  return page.evaluate(({ selector, rgb }) => {
    const c = document.querySelector(selector);
    const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - rgb[0]) <= 2 && Math.abs(data[i + 1] - rgb[1]) <= 2 && Math.abs(data[i + 2] - rgb[2]) <= 2) n += 1;
    return n;
  }, { selector, rgb });
}

test("the Effect time row applies at once and stays after a reload", async ({ page }) => {
  test.setTimeout(600000);
  const errors = collectErrors(page);
  await ready(page);
  const mode = () => page.evaluate(() => window.__atl.effects.info.clock.mode);
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("atl.settings.v1") ?? "{}").fxTime ?? null);
  expect(await mode()).toBe("smooth");

  await page.keyboard.press("KeyO");
  const menu = page.getByRole("dialog", { name: "SETTINGS" });
  await expect(menu).toBeVisible();
  const row = menu.getByRole("group", { name: "Effect time" });
  await expect(row).toBeVisible();
  await expect(row.getByRole("radio", { name: /Smooth/ })).toBeChecked();
  await row.getByRole("radio", { name: /Stepped/ }).check();
  // At once: no reload, no "Reload now".
  expect(await mode()).toBe("stepped");
  expect(await saved()).toBe("stepped");
  await expect(page.locator("#settings-status")).toHaveText("Saved. Applied.");
  await expect(page.locator("#settings-reload")).toBeHidden();
  await page.screenshot({ path: `${SHOTS}/ui-tokens-after-high-settings-fx-time.jpg`, type: "jpeg", quality: 80 });
  await page.keyboard.press("Escape");

  // After a reload the saved choice runs, and the row shows it.
  await page.reload();
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 300000 });
  expect(await mode()).toBe("stepped");
  await page.evaluate(() => window.__atl.settings.open());
  await expect(page.locator("#settings-fx-time-stepped")).toBeChecked();
  await expect(page.locator("#settings-fx-time-note")).toBeHidden();
  await page.locator("#settings-fx-time-smooth").check();
  expect(await mode()).toBe("smooth");
  expect(await saved()).toBe("smooth");
  await page.evaluate(() => window.__atl.settings.close());

  // The URL flag wins over the saved value, and the row says so.
  await ready(page, "&fxtime=stepped");
  expect(await mode()).toBe("stepped");
  await page.evaluate(() => window.__atl.settings.open());
  await expect(page.locator("#settings-fx-time-stepped")).toBeChecked();
  await expect(page.locator("#settings-fx-time-note")).toHaveText(/page address/);
  // Reduce motion keeps the effects smooth, and the row says so.
  await page.locator("#settings-reduce-motion").check();
  expect(await mode()).toBe("smooth");
  await expect(page.locator("#settings-fx-time-note")).toHaveText(/Reduce motion is on/);
  await page.locator("#settings-reduce-motion").uncheck();
  expect(await mode()).toBe("stepped");
  expect(errors, errors.join(" | ")).toEqual([]);
});

test("the maps and the spot icons draw with the tokens, and again after a theme change", async ({ page }) => {
  test.setTimeout(600000);
  const errors = collectErrors(page);
  await ready(page);
  const RED = [255, 0, 0];
  const GREEN = [0, 255, 0];
  // The minimap ground is --ui-map-bg (#1d2033).
  expect(await pixelsOf(page, "#minimap canvas", [0x1d, 0x20, 0x33])).toBeGreaterThan(100);
  expect(await pixelsOf(page, "#minimap canvas", RED)).toBe(0);
  await page.evaluate(() => window.__atl.fullmap.open());
  await page.waitForFunction(() => window.__atl.fullmap.state.draws > 0);
  // The plan map (2D) draws the base image; the 3D map is baked tiles.
  if ((await page.evaluate(() => window.__atl.fullmap.state.layer)) !== "plan") await page.evaluate(() => window.__atl.fullmap.setLayer("plan"));
  expect(await page.evaluate(() => window.__atl.fullmap.state.layer)).toBe("plan");
  const legendIcon = '#fullmap .fullmap-legend-row[data-key="unknown"] canvas';
  expect(await pixelsOf(page, legendIcon, GREEN)).toBe(0);

  // A theme change: 2 tokens get new values on the root.
  const themes0 = await page.evaluate(() => window.__atl.minimap.state.themes);
  await page.evaluate(() => {
    document.documentElement.style.setProperty("--ui-map-bg", "#ff0000");
    document.documentElement.style.setProperty("--ui-icon-unknown", "#00ff00");
  });
  await page.waitForFunction((t) => window.__atl.minimap.state.themes > t, themes0);
  // The legend icon of an Unknown spot has the new fill at once.
  expect(await pixelsOf(page, legendIcon, GREEN)).toBeGreaterThan(20);
  // The full map draws its base again with the new ground.
  const draws = await page.evaluate(() => window.__atl.fullmap.state.draws);
  await page.waitForFunction((d) => window.__atl.fullmap.state.draws > d, draws);
  expect(await pixelsOf(page, "#fullmap canvas.fullmap-canvas", RED)).toBeGreaterThan(1000);
  await page.evaluate(() => window.__atl.fullmap.close());
  // The minimap draws again with the new ground on the next frame.
  await page.waitForFunction(() => {
    const c = document.querySelector("#minimap canvas");
    const d = c.getContext("2d").getImageData(1, 1, 1, 1).data;
    return d[0] === 255 && d[1] === 0 && d[2] === 0;
  }, null, { timeout: 30000 });

  // Back to the sheet values: the old ground again.
  await page.evaluate(() => document.documentElement.removeAttribute("style"));
  await page.waitForFunction(() => {
    const c = document.querySelector("#minimap canvas");
    const d = c.getContext("2d").getImageData(1, 1, 1, 1).data;
    return d[0] === 0x1d && d[1] === 0x20 && d[2] === 0x33;
  }, null, { timeout: 30000 });
  expect(errors, errors.join(" | ")).toEqual([]);
});

// The items of the play screen that a player reads or touches (the list of
// e2e/style-pass.spec.js). No 2 of them may overlap.
const HUD_ITEMS = {
  score: "#hud-score", timer: "#hud-timer", style: ".hud-style", goals: "#hud-goals",
  credit: "#attribution .attr-short", nia: '#skater-select button[data-skater="nia"]', marcus: '#skater-select button[data-skater="marcus"]',
  minimap: "#minimap", help: "#shell-info", settings: "#settings-toggle", photo: "#photo-toggle", tricks: "#tricks-toggle", fullscreen: "#fullscreen-toggle",
  stick: ".touch-stick-base", jump: ".touch-jump", grind: ".touch-grind", groove: ".touch-style1", spin: ".touch-style2", switch: ".touch-switch",
};

async function overlaps(page) {
  return page.evaluate((sels) => {
    const boxes = [];
    for (const [name, sel] of Object.entries(sels)) {
      const el = document.querySelector(sel);
      if (!el || !el.checkVisibility({ visibilityProperty: true })) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      boxes.push({ name, l: r.left, t: r.top, r: r.right, b: r.bottom });
    }
    const hits = [];
    const off = [];
    for (const [i, a] of boxes.entries()) {
      if (a.l < -0.5 || a.t < -0.5 || a.r > innerWidth + 0.5 || a.b > innerHeight + 0.5) off.push(a.name);
      for (const b of boxes.slice(i + 1)) if (a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5) hits.push(`${a.name} over ${b.name}`);
    }
    return { hits, off, count: boxes.length };
  }, HUD_ITEMS);
}

const VIEWS = [
  { name: "high", use: { viewport: { width: 1280, height: 720 } }, query: "&quality=high", touch: false },
  { name: "phone-portrait", use: { ...pixel, viewport: { width: 390, height: 844 } }, query: "", touch: true },
  { name: "phone-landscape", use: { ...pixel, viewport: { width: 844, height: 390 } }, query: "", touch: true },
];

for (const view of VIEWS) {
  test.describe(`pictures, ${view.name}`, () => {
    test.use(view.use);
    test(`the changed screens (${MODE})`, async ({ page }) => {
      test.setTimeout(900000);
      const errors = collectErrors(page);
      const hold = (on) => page.evaluate((v) => (window.__atl.renderPaused = v), on);
      const shot = (name) => page.screenshot({ path: `${SHOTS}/ui-tokens-${MODE}-${view.name}-${name}.jpg`, type: "jpeg", quality: 80 });
      await ready(page, view.query);
      await page.waitForFunction(() => window.__atl.skaterModel.loaded, null, { timeout: 180000 });

      // The HUD with the minimap. No 2 items overlap, and none is off the screen.
      await hold(true);
      await shot("hud");
      const o = await overlaps(page);
      console.log(`OVERLAP ${MODE} ${view.name}: ${JSON.stringify(o.hits)} off: ${JSON.stringify(o.off)}`);
      if (MODE === "after") {
        expect(o.count, "HUD items on the screen").toBeGreaterThan(5);
        expect.soft(o.hits, "HUD overlap").toEqual([]);
        expect.soft(o.off, "HUD items off the screen").toEqual([]);
      }
      await hold(false);

      // The settings menu, scrolled to the Effects and Effect time rows.
      await page.evaluate(() => window.__atl.settings.open());
      await expect(page.locator("#settings-menu")).toBeVisible();
      if (MODE === "after") {
        const row = page.locator("#settings-fx-time");
        await row.scrollIntoViewIfNeeded();
        await expect(row).toBeVisible();
        // The menu stays on the screen, and each option of the row is a
        // touch target of 44 px or more on a touch screen.
        const fit = await page.evaluate(() => {
          const m = document.querySelector("#settings-menu").getBoundingClientRect();
          return m.left >= 0 && m.top >= 0 && m.right <= innerWidth && m.bottom <= innerHeight;
        });
        expect(fit, "the settings menu fits the screen").toBe(true);
        if (view.touch) {
          for (const id of ["smooth", "stepped"]) {
            const box = await page.locator(`#settings-fx-time-${id}`).locator("xpath=..").boundingBox();
            expect(box.height, `${id} row height`).toBeGreaterThanOrEqual(44);
          }
        }
      } else {
        await page.locator("#settings-effects").scrollIntoViewIfNeeded();
      }
      await hold(true);
      await shot("settings");
      if (MODE === "after") {
        const report = await contrastReport(page, { root: "#settings-menu" });
        expect(report.rows.length, "texts measured").toBeGreaterThan(0);
        expect.soft(lowContrast(report), "text under 4.5:1").toEqual([]);
      }
      await hold(false);
      await page.evaluate(() => window.__atl.settings.close());

      // The full map with the legend icons.
      await page.evaluate(() => window.__atl.fullmap.open());
      await page.waitForFunction(() => window.__atl.fullmap.state.draws > 0);
      await hold(true);
      await shot("fullmap");
      await hold(false);
      await page.evaluate(() => window.__atl.fullmap.close());
      expect(errors, errors.join(" | ")).toEqual([]);
    });
  });
}
