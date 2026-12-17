import { test, expect } from "@playwright/test";
import { rideIntoGap, startAt } from "./landmark-rides.js";

test.setTimeout(300000);
const bridge = "freedom-parkway-bridge";
const views = [
  { width: 844, height: 390, touch: true },
  { width: 390, height: 844, touch: true },
  { width: 1280, height: 720, touch: false },
];

async function load(page, query) {
  await page.goto("/?" + query);
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.skaterModel.loaded && window.__atl.frames > 4);
}

// Use the actual painted rectangles, including the animated card, and the
// projected torso. A hidden tutorial must not pass as zero overlap.
function collisions() {
  const items = [];
  const errors = [];
  const selectors = [
    "#teach", "#flick-card", "#landmark-banner", ".co-card", "#turn-hint", "#hud-goals", "#hud-goal", "#hud-met",
    "#hud-combo", "#hud-tag", "#hud-pending", "#hud-hint", ".hud-style", "#hud-balance",
    ".touch-stick-base", ".touch-btn", "#minimap", "#skater-select", "#settings-toggle",
    "#tricks-toggle", "#fullscreen-toggle", "#photo-toggle", "#hud-timer", "#hud-score",
  ];
  for (const sel of selectors) {
    for (const element of document.querySelectorAll(sel)) {
      if (!element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      if (["#hud-combo", "#hud-tag", "#hud-pending"].includes(sel) && !element.textContent) continue;
      const box = element.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) errors.push(sel + " clipped");
      items.push([sel, box]);
    }
  }
  const player = window.__atl.projectSkater();
  const x = (player.x + 1) * innerWidth / 2;
  const y = (1 - player.y) * innerHeight / 2;
  const height = window.__atl.skaterScreenHeight() * innerHeight;
  items.push(["skater", new DOMRect(x - height * 0.12, y - height * 0.42, height * 0.24, height * 0.84)]);
  for (const [i, [name, a]] of items.entries()) {
    for (const [other, b] of items.slice(i + 1)) {
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) errors.push(name + " covers " + other);
    }
  }
  return errors;
}

for (const { width, height, touch } of views) {
  test.describe(`${width} × ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    for (const mode of ["timed", "free"]) {
      test(`${mode} title, first push, delayed find`, async ({ page }) => {
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await load(page, "level=beltline&intro=1" + (mode === "free" ? "&run=free" : ""));
        if (await page.evaluate(() => window.__atl.front.phase === "intro")) await page.keyboard.press("Space");
        const start = page.locator(".front-press");
        await expect(start).toBeVisible();
        await page.evaluate(() => document.addEventListener("pointerdown", () => { window.started = performance.now(); }, { once: true, capture: true }));
        if (touch) await start.tap();
        else await start.click();
        await page.waitForFunction(() => performance.now() - window.started >= 800);
        await expect(page.locator("#teach")).toHaveAttribute("data-step", "push");
        await expect(page.locator("#teach")).toBeVisible();
        await expect(page.locator("#landmark-banner")).toBeHidden();
        expect(await page.evaluate(collisions)).toEqual([]);
        expect(await page.evaluate((id) => window.__atl.landmarks.states()[id], bridge)).toBe("found");
        if (mode === "timed") {
          await page.waitForFunction(() => window.__atl.callouts.state.seen.includes("SKATE!"));
          expect(await page.evaluate(collisions)).toEqual([]);
        }
        await page.waitForFunction(() => window.__atl.landmarkFx.banner.opacity > 0.95);
        await expect(page.locator("#landmark-banner")).toHaveAttribute("data-spot", bridge);
        expect(await page.evaluate(collisions)).toEqual([]);
        await expect(page.locator("#landmark-banner")).toBeHidden({ timeout: 60000 });
        await expect(page.locator("#teach")).toBeVisible();
        const result = await page.evaluate(() => ({
          shown: window.__atl.landmarkFx.banner.found,
          found: window.__atl.events.filter((e) => e.type === "landmark-found").map((e) => e.id),
          timed: window.__atl.landmarkFx.timed,
          guide: window.__atl.landmarkFx.goalLine,
          count: window.__atl.callouts.state.seen,
        }));
        expect(result.shown).toBe(1);
        expect(result.found).toEqual([bridge]);
        expect(result.timed).toBe(mode === "timed");
        expect(result.guide).toMatch(mode === "timed" ? /hop under/i : /timed run/i);
        expect(result.count).toEqual(mode === "timed" ? ["3", "2", "1", "SKATE!"] : []);
        expect(errors).toEqual([]);
      });
    }
  });
}

test("practice park from the title, settings, retry and skip on touch", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  await load(page, "level=beltline&intro=1&run=free&skater=marcus&unrelated=1#discard");
  const origin = new URL(page.url()).origin;
  await page.getByRole("button", { name: /practice park/i }).tap();
  await page.waitForURL(/level=greybox/);
  expect(new URL(page.url()).origin).toBe(origin);
  expect(new URL(page.url()).hash).toBe("");
  expect(page.url()).not.toContain("unrelated");
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.teach.visible);
  expect(await page.evaluate(() => window.__atl.skaterModel.name)).toBe("marcus");
  await expect(page.locator("#teach")).toHaveAttribute("data-rm", "1");
  await expect(page.locator("#teach-pin")).toHaveText("Rail 8 m");
  expect(await page.evaluate(collisions)).toEqual([]);
  await page.locator("#settings-toggle").tap();
  await expect(page.locator("#teach")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("#teach")).toBeVisible();
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 85, y: 720 }] });
  await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 85, y: 660 }] });
  await expect(page.locator(".touch-grind")).toHaveAttribute("data-teach", "1");
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.getByRole("button", { name: "Retry combo lesson" }).tap();
  await expect(page.locator("#teach")).toHaveAttribute("data-step", "push");
  await page.getByRole("button", { name: "Skip lesson" }).tap();
  await expect(page.locator("#teach")).toBeHidden();
  await page.getByRole("button", { name: "JUMP" }).tap();
  await page.waitForFunction(() => window.__atl.events.some((e) => e.type === "jump"));
  await page.locator("#settings-toggle").tap();
  await page.getByRole("button", { name: "New run · BeltLine" }).tap();
  await page.waitForURL(/level=beltline/);
  expect(page.url()).toContain("run=free");
  expect(page.url()).not.toContain("teach=park");
  await page.close();
});

test("the actual practice line scores three links and retries from the rail approach", async ({ page }) => {
  await load(page, "level=greybox&teach=park&mute=1");
  await expect(page.locator("#teach .teach-icon")).toHaveText("W");
  await expect(page.locator("#hud-timer")).toBeHidden();
  const result = await page.evaluate(async () => {
    const a = window.__atl;
    await a.runScript([
      { frames: 80, input: { push: true } },
      { frames: 35, input: { push: true, grind: true } },
      { frames: 1, input: { jump: true } },
      { frames: 49, input: {} },
      { frames: 1, input: { style1: true } },
      { frames: 150, input: {} },
    ]);
    return { events: a.events, score: a.combo.score };
  });
  const moves = result.events.filter((e) => e.type === "move");
  expect(moves.map((e) => e.move)).toEqual(["grind", "air", "style"]);
  expect(result.score).toBe(moves.reduce((sum, e) => sum + e.earned, 0) * 3);
  console.log("practice route, 60 Hz ticks", { snap: result.events.find((e) => e.type === "snap").tick, linked: moves[2].tick, bank: result.events.find((e) => e.type === "bank").tick, score: result.score });
  await expect(page.locator(".teach-title")).toHaveText("3-link combo!");
  await expect(page.locator(".teach-hint")).toHaveText(`${result.score.toLocaleString("en-US")} points banked`);
  expect(await page.evaluate(collisions)).toEqual([]);
  await page.getByRole("button", { name: "Retry combo lesson" }).press("Space");
  await expect(page.locator("#teach")).toHaveAttribute("data-step", "push");
  expect(await page.evaluate(() => window.__atl.skater.position)).toEqual([-28, 0, -2]);
  await page.getByRole("button", { name: "Skip lesson" }).press("Enter");
  await expect(page.locator("#teach")).toBeHidden();
});

test("a real bridge hop preserves discovery, challenge, bank and medal credit", async ({ page }) => {
  const ride = rideIntoGap(bridge, startAt(336, 45, Math.PI / 2));
  await load(page, "level=beltline&intro=title&mute=1&cars=0&npcs=0&peds=0");
  await page.keyboard.press("Space");
  const run = await page.evaluate(async ({ start, script }) => {
    const a = window.__atl;
    a.landmarks.reset();
    await a.runScript(script, start);
    return {
      events: a.events.filter((e) => ["landmark-found", "gap", "landmark-claimed", "bank"].includes(e.type)),
      gaps: a.goals.state.gaps, score: a.combo.score, medal: a.goals.results.medalScore,
    };
  }, ride);
  expect(run.events.filter((e) => e.type === "landmark-found").map((e) => e.id)).toEqual([bridge]);
  expect(run.events.filter((e) => e.type === "landmark-claimed").map((e) => e.id)).toEqual([bridge]);
  expect(run.gaps).toEqual(["gap-freedom-parkway"]);
  expect(run.events.filter((e) => e.type === "bank").map((e) => e.score)).toEqual([run.score]);
  expect(run.score).toBe(run.events.find((e) => e.type === "bank").points + 200);
  expect(run.medal).toBe(run.score);
  await page.waitForFunction(() => window.__atl.landmarkFx.banner.type === "claimed");
  expect(await page.evaluate(collisions)).toEqual([]);
});

test("a held controller button cannot start a move on leaving the title", async ({ page }) => {
  await page.addInitScript(() => {
    const pad = { index: 0, id: "Standard", connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    window.holdButton = (i, down) => { pad.buttons[i] = { pressed: down, value: Number(down) }; };
    navigator.getGamepads = () => [pad];
  });
  await load(page, "level=beltline&intro=title&run=free");
  await page.evaluate(() => window.holdButton(0, true));
  await expect(page.locator("#teach")).toHaveAttribute("data-kind", "gamepad");
  await expect(page.locator(".teach-icon")).toHaveText("X");
  expect(await page.evaluate(() => window.__atl.events.some((e) => e.type === "jump"))).toBe(false);
  await page.evaluate(() => window.holdButton(0, false));
  await page.waitForFunction(() => window.__atl.run.time > 0.4);
  await page.evaluate(() => window.holdButton(2, true));
  await page.waitForFunction(() => window.__atl.teach.step === "steer");
});

test("compact phones keep controls clear when rotating during the lesson", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true });
  await load(page, "level=greybox&teach=park");
  for (const viewport of [{ width: 360, height: 640 }, { width: 667, height: 375 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    const frames = await page.evaluate(() => window.__atl.frames);
    await page.waitForFunction((start) => window.__atl.frames > start + 4, frames);
    expect.soft(await page.evaluate(collisions), String(viewport.width)).toEqual([]);
  }
  await page.close();
});

test("stick and touch buttons carry the lesson through all three links on a short phone", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true });
  await load(page, "level=greybox&teach=park&mute=1");
  const client = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) => client.send("Input.dispatchTouchEvent", { type, touchPoints });
  async function point(selector, id = 1) {
    const box = await page.locator(selector).boundingBox();
    return { id, x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }
  // Stop between inputs so browser automation latency can't consume the
  // rail or the combo window. All moves go through actual touch controls.
  async function reach(step, minX = -28) {
    await page.evaluate(() => { window.__atl.renderPaused = false; });
    await page.waitForFunction(({ step, minX }) => {
      const a = window.__atl;
      if (a.teach.step !== "retry" && (a.teach.step !== step || a.skater.position[0] < minX)) return false;
      a.renderPaused = true;
      return true;
    }, { step, minX });
    await expect(page.locator("#teach")).toHaveAttribute("data-step", step);
    await expect(page.locator("#teach")).toHaveAttribute("data-kind", "touch");
    expect(await page.evaluate(collisions), step).toEqual([]);
  }
  const stick = await point(".touch-stick-base");
  const up = { ...stick, y: stick.y - 58 };
  await touch("touchStart", stick);
  await touch("touchMove", up);
  await reach("grind", -22);
  await touch("touchStart", up, await point(".touch-grind", 2));
  await reach("jump", -17);
  await touch("touchEnd");
  await touch("touchStart", await point(".touch-jump"));
  await reach("land");
  await touch("touchEnd");
  await reach("dance");
  await touch("touchStart", await point(".touch-style1"));
  await touch("touchEnd");
  await reach("linked");
  await reach("done");
  await expect(page.locator(".teach-title")).toHaveText("3-link combo!");
  await page.close();
});
