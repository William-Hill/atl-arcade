import { readFileSync } from "node:fs";
import { expect as baseExpect, test, devices } from "@playwright/test";
import { fixtureFacts } from "../src/facts/client.js";
import { FACTS_LINK_TEXT, FACTS_PAGE } from "../src/ui/front-screen-text.js";
import { axeScan, blocking, contrastReport, focusRing, lowContrast, runningMotion, settle, settled } from "./a11y-helpers.js";

// The WCAG 2.1 AA check (#259): axe-core on the start screen, the settings
// menu, the map and its Guide tab, the results screen, the fact cards and
// the story cards; the text contrast over any scene; keyboard-only use of
// the menus with a visible focus; reduced motion; and the accessible text
// page (facts.html). Screenshots: e2e/__screenshots__/a11y-*.jpg.
//
// The look is Toon: on the software renderer of a cloud computer the PBR
// look is very slow (docs/decisions.md, 2026-12-09, #519). The menus are
// DOM and do not change with the look.

const expect = baseExpect.configure({ timeout: 30000 });
const SHOTS = "e2e/__screenshots__";
const QUERY = "level=beltline-eastside&mute=1&look=toon&governor=0&weather=clear&time=14&cars=0&npcs=0&peds=0";
const { defaultBrowserType, ...pixel } = devices["Pixel 7"]; // eslint-disable-line no-unused-vars
const PHONE = { ...pixel, viewport: { width: 390, height: 844 } };

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const SPOTS = read("levels/beltline-eastside/landmarks.json").spots;
const FACTS = fixtureFacts(read("levels/beltline-eastside/facts.json").cards, read("src/facts/fixtures/beltline-eastside.json"));
const HARD = "ponce-city-market"; // a hard spot: the foil edge
const EASY = "studioplex";
const FOUND = "krog-street-market";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

async function open(page, extra = "") {
  await page.goto(`/?${QUERY}${extra}`);
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 3, null, { timeout: 240000 });
}

// The software renderer is slow: stop the render for the checks and the picture.
// Before the render stops, the page shows its current state (settle, #714).
const hold = async (page, on) => {
  if (on) await settle(page);
  await page.evaluate((v) => (window.__atl.renderPaused = v), on);
};

// One screen: no serious or critical axe violation, and each text in `root`
// has a contrast of 4.5:1 or more over any scene. Saves a picture.
// The check waits for the settled screen first (#751): the load screen is
// gone, the round end callout is done and no text of `root` fades.
// `shot: false` saves no picture.
async function checkScreen(page, name, root, { shot = true } = {}) {
  // The scan of axe-core reads the full page, not only `root`: each view shows
  // the current state, and the entry animation of a card (teach-in, 0.25 s)
  // is done (#714).
  await settle(page);
  await settled(page, root);
  const scan = await axeScan(page);
  expect(blocking(scan), `${name}: axe violations`).toEqual([]);
  // A lower impact (moderate, minor) must not pass in silence.
  expect(scan.violations, `${name}: axe violations of a lower impact`).toEqual([]);
  const report = await contrastReport(page, { root });
  expect(report.rows.length, `${name}: texts measured in ${root}`).toBeGreaterThan(0);
  expect(lowContrast(report), `${name}: text under 4.5:1`).toEqual([]);
  if (shot) await page.screenshot({ path: `${SHOTS}/a11y-${name}.jpg`, type: "jpeg", quality: 80 });
  return { scan, report };
}

// A new run with 2 claims (one is a hard spot) and 1 found spot.
async function claimSpots(page) {
  await page.evaluate(() => window.__atl.landmarks.reset());
  await page.evaluate(() => window.__atl.goals.replay());
  await page.waitForFunction(() => window.__atl.goals.phase === "play", null, { timeout: 30000 });
  await page.evaluate(({ HARD, EASY, FOUND }) => {
    const L = window.__atl.landmarks;
    L.claim(EASY);
    L.claim(HARD);
    L.find(FOUND);
  }, { HARD, EASY, FOUND });
}

async function endRun(page) {
  await page.evaluate(() => window.__atl.goals.setTimeLeft(0));
  await page.waitForFunction(() => window.__atl.goals.shown, null, { timeout: 60000 });
  await expect(page.locator("#results")).toBeVisible();
}

// The map, the Guide tab, a story card, a plain card, a fact card, the
// results screen and its story card.
async function checkGameScreens(page, tag) {
  // A fact card: the pop-up shows for 2 s, so the render stops for the check.
  // resetSkater() starts a new run, so this check comes before the claims.
  await page.evaluate(() => window.__atl.resetSkater(window.__atl.facts.cards[0].position, 0));
  await page.waitForFunction(() => window.__atl.facts.popup.visible, null, { timeout: 30000 });
  await hold(page, true);
  await expect(page.locator("#fact-popup .fact-text")).toHaveText(FACTS[0].text);
  await expect(page.locator("#fact-popup .fact-source")).toHaveAttribute("href", FACTS[0].sourceUrl);
  await checkScreen(page, `${tag}-fact-card`, "#fact-popup");
  await hold(page, false);

  await claimSpots(page);
  await page.evaluate(() => window.__atl.fullmap.open());
  await expect(page.locator("#fullmap")).toBeVisible();
  await checkScreen(page, `${tag}-map`, "#fullmap");
  await page.evaluate(() => window.__atl.fullmap.setTab("guide"));
  await expect(page.locator("#fullmap-guide")).toBeVisible();
  await checkScreen(page, `${tag}-guide`, "#fullmap");
  await page.evaluate((id) => window.__atl.fullmap.openSpot(id), HARD);
  const card = page.locator("#fullmap .fullmap-card");
  await expect(card).toHaveClass(/is-story/);
  await expect(card).toHaveAttribute("data-foil", "1");
  await expect(card.locator(".fullmap-card-facts li")).toHaveCount(SPOTS.find((s) => s.id === HARD).card.length);
  await checkScreen(page, `${tag}-story-card-map`, "#fullmap .fullmap-card");
  await page.evaluate((id) => window.__atl.fullmap.openSpot(id), FOUND);
  await expect(card).not.toHaveClass(/is-story/);
  await checkScreen(page, `${tag}-found-card-map`, "#fullmap .fullmap-card");
  await page.evaluate(() => window.__atl.fullmap.close());

  await endRun(page);
  await expect(page.locator("#results-spots .results-spot")).toHaveCount(2);
  await checkScreen(page, `${tag}-results`, "#results");
  await page.locator(`.results-spot[data-spot="${HARD}"]`).click();
  await expect(page.locator("#story-view .fullmap-card")).toBeVisible();
  await checkScreen(page, `${tag}-story-card-results`, "#story-view");
  await page.keyboard.press("Escape");
  await expect(page.locator("#story-view")).toBeHidden();
}

test.describe("the accessible text page", () => {
  test("holds each fact and each story card with its source, and passes the checks", async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto(`/${FACTS_PAGE}`);
    await expect(page.locator("h1")).toHaveCount(1);
    // The page has no script of its own (the dev server adds its client).
    await expect(page.locator('script:not([src*="@vite"])')).toHaveCount(0);
    // Each fact card of the game, with its source link.
    const body = await page.locator("main").innerText();
    for (const f of FACTS) {
      expect(body).toContain(f.text);
      await expect(page.locator(`main a[href="${f.sourceUrl}"]`).first()).toBeVisible();
    }
    // Each landmark, each fact of its story card, and each source.
    await expect(page.locator("main article.story")).toHaveCount(SPOTS.length);
    for (const s of SPOTS) {
      const story = page.locator("main article.story", { has: page.getByRole("heading", { name: s.name, exact: true }) });
      await expect(story.locator("ol.facts > li")).toHaveCount(s.card.length);
      for (const [i, f] of s.card.entries()) {
        const li = story.locator("ol.facts > li").nth(i);
        await expect(li.locator(".fact")).toHaveText(f.text);
        await expect(li.locator(".source a")).toHaveText(f.source.name);
        await expect(li.locator(".source a")).toHaveAttribute("href", new URL(f.source.url).href);
      }
    }
    await checkScreen(page, "text-page-desktop", "body");

    // Keyboard: the first Tab stop is the skip link; it shows and it works.
    await page.keyboard.press("Tab");
    let ring = await focusRing(page);
    expect(ring.text).toBe("Skip to the content");
    expect(ring.visible && ring.inView, JSON.stringify(ring)).toBe(true);
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => document.activeElement.id)).toBe("main");
    // Each later stop is a link with a visible focus ring.
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      ring = await focusRing(page);
      expect(ring.tag, JSON.stringify(ring)).toBe("a");
      expect(ring.visible, JSON.stringify(ring)).toBe(true);
    }
    // The link back to the game.
    await expect(page.getByRole("link", { name: "Play Skate ATL" })).toHaveAttribute("href", "./");

    // A narrow screen (320 CSS px, WCAG 1.4.10): no sideways scroll.
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await checkScreen(page, "text-page-320", "body");
    // Text at 200% (WCAG 1.4.4): still no sideways scroll at 640 px.
    await page.setViewportSize({ width: 640, height: 800 });
    await page.evaluate(() => (document.documentElement.style.fontSize = "36px"));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors, errors.join(" | ")).toEqual([]);
  });
});

// #751: on a fast computer the check ran while a layer of the game hid the
// screen, and the contrast check measured 0 texts. This test makes the 2
// layers stay for a known time, on any computer.
test.describe("the check waits for the settled screen", () => {
  test("the load screen over the start screen, and the round end callout over the results card", async ({ page }) => {
    test.setTimeout(900000);
    const errors = collectErrors(page);
    // The load screen goes 0.4 s after it starts to fade (src/ui/loader.js).
    // Here it stays until the test lets it go.
    await page.addInitScript(() => {
      const timeout = window.setTimeout;
      window.__heldTimers = [];
      window.setTimeout = (fn, ms, ...rest) => (ms === 400 && window.__heldTimers ? window.__heldTimers.push(fn) : timeout(fn, ms, ...rest));
      window.__releaseTimers = (after) =>
        timeout(() => {
          const held = window.__heldTimers;
          window.__heldTimers = null;
          for (const fn of held) fn();
        }, after);
    });
    await open(page, "&intro=title");
    await page.waitForFunction(() => window.__atl.skaterModel.loaded, null, { timeout: 120000 });
    await expect(page.locator('#loader[data-hidden="1"]')).toHaveCount(1);
    // The cause: each text of the start screen is behind the load screen.
    const start = await contrastReport(page, { root: "#front" });
    expect(start.rows.length, "texts measured under the load screen").toBe(0);
    expect(start.behind.length, "texts behind the load screen").toBeGreaterThan(0);
    await page.evaluate(() => window.__releaseTimers(1500));
    const first = await checkScreen(page, "settled-start", "#front", { shot: false });
    expect(first.report.behind).toEqual([]);

    // The round end callout plays very slowly, so it does not end
    // before the results card shows. The card then has an opacity of 0.
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__atl.front.phase === "play");
    await claimSpots(page);
    await page.evaluate(() => window.__atl.callouts.maxStep(0.00001));
    await page.evaluate(() => window.__atl.goals.setTimeLeft(0));
    await page.waitForFunction(() => window.__atl.goals.shown, null, { timeout: 60000 });
    await expect(page.locator("body")).toHaveClass(/callout-end/);
    expect(await page.locator("#results .results-card").evaluate((n) => getComputedStyle(n).opacity)).toBe("0");
    const results = await contrastReport(page, { root: "#results" });
    expect(results.rows.length, "texts measured under the round end callout").toBe(0);
    await page.evaluate(() => setTimeout(() => window.__atl.callouts.maxStep(null), 1500));
    await checkScreen(page, "settled-results", "#results", { shot: false });
    expect(await page.locator("#results .results-card").evaluate((n) => getComputedStyle(n).opacity)).toBe("1");
    expect(errors, errors.join(" | ")).toEqual([]);
  });
});

test.describe("WCAG 2.1 AA on a desktop", () => {
  test("the start screen, the settings menu, the map, the cards and the results screen", async ({ page }) => {
    test.setTimeout(900000);
    const errors = collectErrors(page);
    await open(page, "&intro=title");
    await expect(page.locator("#front")).toHaveAttribute("data-phase", "title");
    await page.waitForFunction(() => window.__atl.skaterModel.loaded, null, { timeout: 120000 });

    // The start screen, with the link to the text page.
    const link = page.locator("#front a.front-facts");
    await expect(link).toHaveText(FACTS_LINK_TEXT);
    await expect(link).toHaveAttribute("href", FACTS_PAGE);
    expect((await page.request.get(new URL(FACTS_PAGE, page.url()).href)).ok()).toBe(true);
    await hold(page, true);
    await checkScreen(page, "desktop-start", "#front");
    await hold(page, false);

    // The settings menu and its dialogs.
    await page.keyboard.press("KeyO");
    await expect(page.locator("#settings-menu")).toBeVisible();
    await checkScreen(page, "desktop-settings", "#settings-menu");
    await page.locator("#settings-reset").click();
    await expect(page.locator("#settings-reset-dialog")).toBeVisible();
    await checkScreen(page, "desktop-settings-reset", "#settings-reset-dialog");
    await page.keyboard.press("Escape");
    await page.locator("#settings-version").click();
    await expect(page.locator("#whats-new")).toBeVisible();
    await checkScreen(page, "desktop-whats-new", "#whats-new");
    await page.keyboard.press("Escape");
    await expect(page.locator("#whats-new")).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(page.locator("#settings-menu")).toBeHidden();

    // A click on the link does not start the game: it opens the text page.
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__atl.front.phase === "play");
    await checkGameScreens(page, "desktop");
    expect(errors, errors.join(" | ")).toEqual([]);
  });

  test("keyboard only: each menu works and each focus stop shows a ring", async ({ page }) => {
    test.setTimeout(900000);
    const errors = collectErrors(page);
    await open(page, "&intro=title");
    await page.waitForFunction(() => window.__atl.skaterModel.loaded, null, { timeout: 120000 });
    const key = (k) => page.keyboard.press(k);
    const active = (sel) => page.evaluate((s) => Boolean(document.activeElement?.matches(s)), sel);
    const expectRing = async (where) => {
      const ring = await focusRing(page);
      expect(ring.visible && ring.inView, `${where}: ${JSON.stringify(ring)}`).toBe(true);
      return ring;
    };
    // Tab until the focus is on `sel`. Each stop on the way must show a ring.
    async function tabTo(sel, where, { max = 40, shift = false } = {}) {
      for (let i = 0; i < max; i++) {
        await key(shift ? "Shift+Tab" : "Tab");
        if (await page.evaluate(() => document.activeElement === document.body)) continue;
        await expectRing(where);
        if (await active(sel)) return;
      }
      throw new Error(`${where}: Tab did not reach ${sel}`);
    }
    // The Tab stops of the open screen: one full round.
    async function round(where, inside, max = 60) {
      const stops = [];
      for (let i = 0; i < max; i++) {
        await key("Tab");
        if (await page.evaluate(() => document.activeElement === document.body)) continue;
        const ring = await expectRing(where);
        const id = `${ring.uid}|${ring.id}|${ring.text}`;
        if (stops.includes(id)) break;
        stops.push(id);
        if (inside) expect(await active(`${inside}, ${inside} *`), `${where}: the focus left ${inside} (${id})`).toBe(true);
      }
      return stops;
    }

    // The start screen: the skaters, Settings and the text page link.
    const start = await round("start screen", null, 12);
    expect(start.join(" ")).toContain("Nia");
    expect(start.join(" ")).toContain("Marcus");
    expect(start.join(" ")).toContain("SETTINGS");
    expect(start.join(" ")).toContain(FACTS_LINK_TEXT);
    await tabTo("#front .front-facts", "start screen");
    await hold(page, true);
    await page.screenshot({ path: `${SHOTS}/a11y-keyboard-start-focus.jpg`, type: "jpeg", quality: 80 });
    await hold(page, false);
    // Enter on Marcus selects him; the start screen stays.
    await tabTo('#front button[data-skater="marcus"]', "start screen", { shift: true });
    await key("Enter");
    await expect(page.locator('#front button[data-skater="marcus"]')).toHaveAttribute("aria-pressed", "true", { timeout: 120000 });
    expect(await page.evaluate(() => window.__atl.front.phase)).toBe("title");
    // Enter on Settings opens the dialog; the focus stays in it; Escape
    // closes it and the focus goes back to the button.
    await tabTo("#front .front-settings", "start screen");
    await key("Enter");
    await expect(page.locator("#settings-menu")).toBeVisible();
    const settings = await round("settings", "#settings-menu");
    expect(settings.length).toBeGreaterThan(8);
    await page.screenshot({ path: `${SHOTS}/a11y-keyboard-settings-focus.jpg`, type: "jpeg", quality: 80 });
    // Space changes a check box from the keyboard.
    await tabTo("#settings-reduce-motion", "settings");
    const before = await page.locator("#settings-reduce-motion").isChecked();
    await key("Space");
    expect(await page.locator("#settings-reduce-motion").isChecked()).toBe(!before);
    await key("Space");
    await key("Escape");
    await expect(page.locator("#settings-menu")).toBeHidden();
    expect(await active("#front .front-settings")).toBe(true);
    // Space presses the button too: the game input does not cancel it.
    await key("Space");
    await expect(page.locator("#settings-menu")).toBeVisible();
    await key("Escape");
    await expect(page.locator("#settings-menu")).toBeHidden();
    expect(await active("#front .front-settings")).toBe(true);
    await expectRing("start screen, after the settings");
    expect(await page.evaluate(() => window.__atl.front.phase)).toBe("title");
    // A key that is not Enter, Space or Tab starts the game.
    await key("KeyW");
    expect(await page.evaluate(() => window.__atl.front.phase)).toBe("play");
    await expect(page.locator("#front")).toHaveCount(0);

    // In the game: O opens the settings; the Controls, Trick list and
    // version dialogs open from it.
    await key("KeyO");
    await expect(page.locator("#settings-menu")).toBeVisible();
    await tabTo("#settings-controls-open", "settings");
    await key("Enter");
    await expect(page.locator("#controls-menu")).toBeVisible();
    expect((await round("controls", "#controls-menu")).length).toBeGreaterThan(3);
    await key("Escape");
    await expect(page.locator("#controls-menu")).toBeHidden();
    // Chromium can still deliver keys to a hidden Controls button until
    // focus leaves the closed dialog. It would swallow O (#713).
    await page.waitForFunction(() => !document.activeElement?.closest("#controls-menu"));
    await key("KeyO");
    await expect(page.locator("#settings-menu")).toBeVisible();
    await expect(page.locator("#settings-menu :focus")).toHaveCount(1);
    await tabTo("#settings-version", "settings");
    await key("Enter");
    await expect(page.locator("#whats-new")).toBeVisible();
    expect((await round("what is new", "#whats-new", 12)).length).toBeGreaterThan(0);
    await key("Escape");
    await expect(page.locator("#whats-new")).toBeHidden();
    expect(await active("#settings-version")).toBe(true);
    await tabTo("#settings-tricks-open", "settings");
    await key("Enter");
    await expect(page.locator("#trick-list")).toBeVisible();
    expect((await round("trick list", "#trick-list")).length).toBeGreaterThan(3);
    await key("Escape");
    await expect(page.locator("#trick-list")).toBeHidden();
    if (await page.locator("#settings-menu").isVisible()) await key("Escape");
    await expect(page.locator("#settings-menu")).toBeHidden();

    // The map: M opens it, G shows the Guide, Enter on a row opens the card.
    await claimSpots(page);
    await key("KeyM");
    await expect(page.locator("#fullmap")).toBeVisible();
    await expectRing("map, at open");
    expect((await round("map", "#fullmap")).length).toBeGreaterThan(4);
    await key("KeyG");
    await expect(page.locator("#fullmap-guide")).toBeVisible();
    await tabTo(`.fullmap-guide-row[data-spot="${HARD}"]`, "guide");
    await page.screenshot({ path: `${SHOTS}/a11y-keyboard-guide-focus.jpg`, type: "jpeg", quality: 80 });
    await key("Enter");
    const card = page.locator("#fullmap .fullmap-card");
    await expect(card).toBeVisible();
    expect(await active("#fullmap .fullmap-card-close")).toBe(true);
    await expectRing("story card, at open");
    await tabTo("#fullmap .fullmap-card-source a", "story card");
    await page.screenshot({ path: `${SHOTS}/a11y-keyboard-story-card-focus.jpg`, type: "jpeg", quality: 80 });
    await key("Escape");
    await expect(card).toBeHidden();
    expect(await active(`.fullmap-guide-row[data-spot="${HARD}"]`)).toBe(true);
    await key("Escape");
    await expect(page.locator("#fullmap")).toBeHidden();

    // The results screen: the focus starts on "Skate again"; a card of the
    // row opens with Enter and closes with Escape; Enter starts a new run.
    await endRun(page);
    expect(await active("#results-replay")).toBe(true);
    await expectRing("results, at open");
    const results = await round("results", null);
    for (const id of [EASY, HARD]) expect(results.join(" ")).toContain(SPOTS.find((s) => s.id === id).name);
    expect(results.join(" ")).toContain("#results-track");
    await tabTo(`.results-spot[data-spot="${HARD}"]`, "results");
    await page.screenshot({ path: `${SHOTS}/a11y-keyboard-results-focus.jpg`, type: "jpeg", quality: 80 });
    await key("Enter");
    await expect(page.locator("#story-view")).toBeVisible();
    expect(await active("#story-view .fullmap-card-close")).toBe(true);
    await expectRing("results story card, at open");
    expect((await round("results story card", "#story-view", 12)).length).toBeGreaterThan(1);
    await key("Escape");
    await expect(page.locator("#story-view")).toBeHidden();
    expect(await active(`.results-spot[data-spot="${HARD}"]`)).toBe(true);
    await tabTo("#results-replay", "results");
    await key("Enter");
    await expect(page.locator("#results")).toBeHidden();
    await page.waitForFunction(() => window.__atl.goals.phase === "play", null, { timeout: 30000 });
    expect(errors, errors.join(" | ")).toEqual([]);
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("the device setting stops the intro, the title pulse, the foil and the camera effects", async ({ page }) => {
    test.setTimeout(900000);
    const errors = collectErrors(page);
    // ?intro=1 asks for the intro flight: with reduced motion the title shows at once.
    await open(page, "&intro=1");
    await expect(page.locator("#front")).toHaveAttribute("data-phase", "title");
    expect(await page.evaluate(() => window.__atl.front.state.reason ?? null)).not.toBe("flag");
    await expect(page.locator("body")).toHaveClass(/reduced-motion/);
    expect(await page.locator("#front .front-press").evaluate((n) => getComputedStyle(n).animationName)).toBe("none");
    expect(await runningMotion(page), "start screen").toEqual([]);
    // The settings menu shows the choice: it follows the device.
    await page.keyboard.press("KeyO");
    await expect(page.locator("#settings-reduce-motion")).toBeChecked();
    await expect(page.locator("#settings-reduce-motion-hint")).toContainText("Follows your device (on)");
    expect(await runningMotion(page), "settings").toEqual([]);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__atl.front.phase === "play");
    expect(await page.evaluate(() => window.__atl.cameraFx.reduced)).toBe(true);

    // The foil edge of a hard story card does not move, on the map and on the results screen.
    await claimSpots(page);
    await page.evaluate(() => window.__atl.fullmap.open());
    await page.evaluate((id) => window.__atl.fullmap.openSpot(id), HARD);
    const card = page.locator("#fullmap .fullmap-card");
    await expect(card).toHaveAttribute("data-foil", "1");
    await expect(card).toHaveAttribute("data-motion", "reduced");
    expect(await card.evaluate((n) => getComputedStyle(n).animationName)).toBe("none");
    expect(await runningMotion(page), "map story card").toEqual([]);
    await page.screenshot({ path: `${SHOTS}/a11y-reduced-motion-story-card.jpg`, type: "jpeg", quality: 80 });
    await page.evaluate(() => window.__atl.fullmap.close());
    await endRun(page);
    // The results card shows at once after the round end callout: no fade (#751).
    expect(await page.locator("#results .results-card").evaluate((n) => getComputedStyle(n).transitionDuration)).toBe("0s");
    expect(await runningMotion(page), "results").toEqual([]);
    await page.locator(`.results-spot[data-spot="${HARD}"]`).click();
    expect(await page.locator("#story-view .fullmap-card").evaluate((n) => getComputedStyle(n).animationName)).toBe("none");
    expect(await runningMotion(page), "results story card").toEqual([]);
    expect(errors, errors.join(" | ")).toEqual([]);
  });

  test("with no reduced motion the same items move (the check can fail)", async ({ browser }) => {
    test.setTimeout(900000);
    const context = await browser.newContext({ reducedMotion: "no-preference" });
    const page = await context.newPage();
    await open(page, "&intro=title");
    expect(await page.locator("#front .front-press").evaluate((n) => getComputedStyle(n).animationName)).toBe("front-pulse");
    expect((await runningMotion(page)).join(" ")).toContain("front-pulse");
    await context.close();
  });
});

test.describe("WCAG 2.1 AA on a phone in portrait", () => {
  test.use({ ...PHONE });
  test("the start screen, the settings menu, the map, the cards and the results screen", async ({ page }) => {
    test.setTimeout(900000);
    const errors = collectErrors(page);
    await open(page, "&intro=title");
    await page.waitForFunction(() => window.__atl.skaterModel.loaded, null, { timeout: 120000 });
    await expect(page.locator("#front .front-press")).toHaveText("Tap to start");
    // The row of the start screen stays on the screen, and its items do not overlap.
    const boxes = await page.locator("#front .front-row > *, #front .front-row button").evaluateAll((ns) => ns.filter((n) => n.matches("button, a")).map((n) => n.getBoundingClientRect().toJSON()));
    expect(boxes.length).toBe(4);
    for (const [i, a] of boxes.entries()) {
      expect(a.left >= 0 && a.right <= 390 && a.bottom <= 844, JSON.stringify(a)).toBe(true);
      expect(a.height, "a touch target of 44 px").toBeGreaterThanOrEqual(44);
      for (const b of boxes.slice(i + 1)) expect(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom, "overlap").toBe(false);
    }
    await hold(page, true);
    await checkScreen(page, "phone-start", "#front");
    await hold(page, false);
    await page.locator("#front .front-settings").tap();
    await expect(page.locator("#settings-menu")).toBeVisible();
    await checkScreen(page, "phone-settings", "#settings-menu");
    await page.evaluate(() => window.__atl.settings.close());
    // A tap on the link opens the text page and does not start the game.
    await page.locator("#front a.front-facts").tap();
    await page.waitForURL(new RegExp(`${FACTS_PAGE}$`));
    await expect(page.locator("h1")).toContainText("Atlanta facts");
    await checkScreen(page, "phone-text-page", "body");
    await page.getByRole("link", { name: "Play Skate ATL" }).tap();
    await page.waitForFunction(() => window.__atl && window.__atl.ready, null, { timeout: 240000 });

    await open(page, "");
    await checkGameScreens(page, "phone");
    expect(errors, errors.join(" | ")).toEqual([]);
  });
});
