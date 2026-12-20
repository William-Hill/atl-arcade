import { expect as baseExpect, test, devices } from "@playwright/test";
import { axeScan, contrastReport, lowContrast, settle } from "./a11y-helpers.js";

// The menu and HUD style pass (#302): pictures of each screen of src/ui/ on
// the high tier, a phone in portrait and a phone in landscape, and the
// checks of the pass: each text has a contrast of 4.5:1 or more over any
// scene, axe-core finds no violation, and the HUD items do not overlap
// (#245, #277).
//
//   STYLE_SHOTS=before npx playwright test e2e/style-pass.spec.js
// saves the "before" pictures with no check (run it on the commit before
// the pass). With no variable the spec saves the "after" pictures and runs
// the checks. Pictures: e2e/__screenshots__/style-<before|after>-<view>-<screen>.jpg.
//
// The look is Toon: the PBR look is very slow on the software renderer of
// a cloud computer (docs/decisions.md, 2026-12-09, #519).

const expect = baseExpect.configure({ timeout: 30000 });
const MODE = process.env.STYLE_SHOTS === "before" ? "before" : "after";
const SHOTS = "e2e/__screenshots__";
const QUERY = "level=beltline-eastside&mute=1&look=toon&governor=0&weather=clear&time=14&cars=0&npcs=0&peds=0";
const { defaultBrowserType, ...pixel } = devices["Pixel 7"]; // eslint-disable-line no-unused-vars
const HARD = "ponce-city-market";
const EASY = "studioplex";

const VIEWS = [
  { name: "high", use: { viewport: { width: 1280, height: 720 } }, query: "&quality=high", touch: false },
  { name: "phone-portrait", use: { ...pixel, viewport: { width: 390, height: 844 } }, query: "", touch: true },
  { name: "phone-landscape", use: { ...pixel, viewport: { width: 844, height: 390 } }, query: "", touch: true },
];

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

// The items of the play screen that a player reads or touches. No 2 of
// them may overlap.
const HUD_ITEMS = {
  score: "#hud-score", timer: "#hud-timer", style: ".hud-style", pulse: "#hud-pulse", goals: "#hud-goals", fact: "#fact-popup",
  credit: "#attribution .attr-short", nia: '#skater-select button[data-skater="nia"]', marcus: '#skater-select button[data-skater="marcus"]',
  minimap: "#minimap", help: "#shell-info", settings: "#settings-toggle", photo: "#photo-toggle", tricks: "#tricks-toggle", fullscreen: "#fullscreen-toggle",
  stick: ".touch-stick-base", jump: ".touch-jump", grind: ".touch-grind", groove: ".touch-style1", spin: ".touch-style2", switch: ".touch-switch",
};

// The overlaps that the screens had before the style pass (the "before" run
// prints the same lists at the commit of #259). The style pass must add
// none. They are layout findings, not style findings: see the pull request.
// The beat pulse shows only on a beat and its box touches a skater button
// (before and after), so the comparison does not include it.
const KNOWN_OVERLAPS = {
  high: { hud: [], fact: [] },
  "phone-portrait": { hud: [], fact: ["fact over settings", "fact over photo", "fact over tricks", "fact over fullscreen"] },
  "phone-landscape": { hud: [], fact: [] },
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

for (const view of VIEWS) {
  test.describe(`style pass, ${view.name}`, () => {
    test.use(view.use);
    test(`each screen (${MODE})`, async ({ page }) => {
      test.setTimeout(1200000);
      const errors = collectErrors(page);
      // Before the render stops, the page shows its current state (settle, #714).
      const hold = async (on) => {
        if (on) await settle(page);
        await page.evaluate((v) => (window.__atl.renderPaused = v), on);
      };
      const press = (sel) => (view.touch ? page.locator(sel).tap() : page.locator(sel).click());
      // One screen: the picture, and after the pass the checks.
      async function screen(name, root = "body") {
        await hold(true);
        await page.screenshot({ path: `${SHOTS}/style-${MODE}-${view.name}-${name}.jpg`, type: "jpeg", quality: 80 });
        if (MODE === "after") {
          const scan = await axeScan(page);
          expect.soft(scan.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.join(", ")}`), `${name}: axe violations`).toEqual([]);
          const report = await contrastReport(page, { root });
          expect(report.rows.length, `${name}: texts measured`).toBeGreaterThan(0);
          expect.soft(lowContrast(report).filter((line) => !line.startsWith("#callout")), `${name}: text under 4.5:1`).toEqual([]);
        }
        await hold(false);
      }

      await page.goto(`/?${QUERY}${view.query}&intro=title`);
      await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 3, null, { timeout: 300000 });
      await page.waitForFunction(() => window.__atl.skaterModel.loaded, null, { timeout: 180000 });
      // The load screen fades for 0.35 s after the skater model is there, then
      // it goes out of the page. Before that, its text is on the start screen (#714).
      await expect(page.locator("#loader")).toHaveCount(0);
      if (!view.touch) expect(await page.evaluate(() => window.__atl.render.quality)).toBe("high");

      // The start screen with the skater select.
      await screen("start");
      await press("#front .front-settings");
      await expect(page.locator("#settings-menu")).toBeVisible();
      await screen("settings");
      await press("#settings-controls-open");
      await expect(page.locator("#controls-menu")).toBeVisible();
      await screen("controls");
      await page.keyboard.press("Escape");
      if (await page.locator("#controls-menu").isVisible()) await page.keyboard.press("Escape");
      if (await page.locator("#settings-menu").isVisible()) await page.evaluate(() => window.__atl.settings.close());
      await page.evaluate(() => window.__atl.front.press());
      await page.waitForFunction(() => window.__atl.front.phase === "play");

      // The HUD, alone and with a fact card. No 2 items overlap.
      // The Found banner of the first spot at its full opacity, then the HUD
      // with no banner and no callout. The contrast check does not measure
      // a callout: its text has an ink outline of 0.1 em, which the check
      // cannot model.
      const banner = await page.waitForFunction(() => { const b = document.querySelector("#landmark-banner"); return Boolean(b) && !b.hidden && Number(b.style.opacity) >= 0.99; }, null, { timeout: 8000 }).then(() => true, () => false);
      if (banner) await screen("hud-banner");
      await page.waitForFunction(() => document.querySelector("#landmark-banner")?.hidden !== false && document.querySelector("#callout")?.hidden !== false, null, { timeout: 60000 });
      await screen("hud");
      const o = await overlaps(page);
      console.log(`OVERLAP ${MODE} ${view.name} hud: ${JSON.stringify(o.hits)} off: ${JSON.stringify(o.off)}`);
      o.hits = o.hits.filter((h) => !h.startsWith("pulse over"));
      if (MODE === "after") {
        expect(o.count, "HUD items on the screen").toBeGreaterThan(6);
        expect.soft(o.hits, "HUD overlap").toEqual(KNOWN_OVERLAPS[view.name].hud);
        expect.soft(o.off, "HUD items off the screen").toEqual([]);
      }
      await page.evaluate(() => window.__atl.resetSkater(window.__atl.facts.cards[0].position, 0));
      await page.waitForFunction(() => window.__atl.facts.popup.visible, null, { timeout: 30000 });
      await hold(true);
      const allWithFact = (await overlaps(page)).hits;
      console.log(`OVERLAP ${MODE} ${view.name} hud-fact: ${JSON.stringify(allWithFact)}`);
      const withFact = allWithFact.filter((h) => !h.startsWith("pulse over"));
      if (MODE === "after") expect.soft(withFact, "HUD overlap with a fact card").toEqual(KNOWN_OVERLAPS[view.name].fact);
      await screen("hud-fact");

      // The trick list and the photo panel.
      await page.evaluate(() => window.__atl.trickHud.trickList.open());
      await expect(page.locator("#trick-list")).toBeVisible();
      await screen("trick-list");
      await page.evaluate(() => window.__atl.trickHud.trickList.close());
      await page.evaluate(() => window.__atl.photo.open());
      await expect(page.locator("#photo-panel")).toBeVisible();
      await screen("photo");
      await page.evaluate(() => window.__atl.photo.close());

      // The map: the Guide tab with a story card.
      await page.evaluate(() => window.__atl.landmarks.reset());
      await page.evaluate(() => window.__atl.goals.replay());
      await page.waitForFunction(() => window.__atl.goals.phase === "play", null, { timeout: 30000 });
      await page.evaluate(({ HARD, EASY }) => {
        window.__atl.landmarks.claim(EASY);
        window.__atl.landmarks.claim(HARD);
      }, { HARD, EASY });
      await page.evaluate(() => window.__atl.fullmap.open());
      await page.evaluate(() => window.__atl.fullmap.setTab("guide"));
      await expect(page.locator("#fullmap-guide")).toBeVisible();
      await screen("map-guide", "#fullmap");
      await page.evaluate((id) => window.__atl.fullmap.openSpot(id), HARD);
      await expect(page.locator("#fullmap .fullmap-card")).toHaveClass(/is-story/);
      await screen("story-card", "#fullmap");
      await page.evaluate(() => window.__atl.fullmap.close());

      // The results screen and its story card.
      await page.evaluate(() => window.__atl.goals.setTimeLeft(0));
      await page.waitForFunction(() => window.__atl.goals.shown, null, { timeout: 60000 });
      await expect(page.locator("#results-spots .results-spot")).toHaveCount(2);
      await screen("results");
      // The panel stays on the screen and clear of the minimap (M1-05).
      if (MODE === "after") {
        const fit = await page.evaluate(() => {
          const c = document.querySelector(".results-card").getBoundingClientRect();
          const m = document.querySelector("#minimap")?.getBoundingClientRect();
          return { inView: c.left >= 0 && c.top >= 0 && c.right <= innerWidth && c.bottom <= innerHeight, overMap: Boolean(m && m.width > 0 && c.left < m.right && m.left < c.right && c.top < m.bottom && m.top < c.bottom) };
        });
        expect.soft(fit).toEqual({ inView: true, overMap: false });
      }
      await press(`.results-spot[data-spot="${HARD}"]`);
      await expect(page.locator("#story-view .fullmap-card")).toBeVisible();
      await screen("results-story-card", "#story-view");
      expect(errors, errors.join(" | ")).toEqual([]);
    });
  });
}
