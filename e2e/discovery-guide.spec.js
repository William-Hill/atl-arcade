import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

test.setTimeout(120000);
test.use({ actionTimeout: 12000 });
const query = "/?level=beltline-eastside&governor=0&intro=0&teach=0&mute=1&callouts=0&cars=0&npcs=0&peds=0&travel=found";
const chip = "#hud-goals button[data-goal=cards]";
const goal = "#results-goals [data-goal=cards] button";
const guide = "#fullmap-tab-guide";
const draw = page => page.evaluate(() => __atl.capture.step(2));

async function start(page, options = "") {
  await page.goto(query + options);
  await page.waitForFunction(() => window.__atl?.ready && __atl.frames > 5);
  return page.evaluate(async () => {
    __atl.capture.hold(15);
    __atl.landmarks.reset();
    __atl.resetSkater([336, __atl.level.sample(336, 45).height, 45], 0);
    await __atl.capture.step(2);
    return __atl.facts.cards;
  });
}

async function finish(page) {
  await page.evaluate(async () => {
    __atl.goals.setTimeLeft(0);
    await __atl.capture.step(40);
  });
  await expect(page.locator("#results")).toBeVisible();
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".results-card")).opacity === "1");
}

async function shot(page, name) {
  if (process.env.DISCOVERY_SHOTS) await page.screenshot({ path: resolve(process.env.DISCOVERY_SHOTS, name + ".jpg"), quality: 80 });
}

async function fits(panel) {
  await expect(panel).toBeInViewport({ ratio: 1 });
  expect(await panel.evaluate(p => p.scrollWidth - p.clientWidth)).toBe(0);
}

async function checkSources(root, cards) {
  const links = root.locator("[data-trail] a");
  expect(await links.evaluateAll(nodes => nodes.map(a => [a.href, a.target, a.rel]))).toEqual(
    cards.map(c => [c.sourceUrl, "_blank", "noopener noreferrer"]));
}

test("keyboard takes the goal to a real pickup, switches layers and returns focus without replay", async ({ page }) => {
  const cards = await start(page, "&quality=high");
  await page.keyboard.press("Tab");
  for (let i = 0; i < 12 && !await page.locator(chip).evaluate(el => el === document.activeElement); i++) await page.keyboard.press("Tab");
  await expect(page.locator(chip)).toBeFocused();
  await page.keyboard.press("Space");
  await draw(page);
  await expect(page.locator("#fullmap-tab-map")).toBeFocused();
  await expect(page.locator(".trail-marker")).toHaveAttribute("data-trail", cards[0].id);
  await expect(page.locator(".fullmap-info-text")).toContainText("Neighborhoods");
  await page.keyboard.press("v");
  await draw(page);
  const { layer, view, target } = await page.evaluate(() => __atl.fullmap.state);
  expect(layer).toBe("plan");
  expect(target).toBeNull();
  expect([view.x, view.z]).toEqual([cards[0].position[0], cards[0].position[2]]);
  await page.keyboard.press("g");
  await expect(page.locator(guide)).toBeFocused();
  const panel = page.locator("#fullmap-guide");
  await expect(panel.locator(".fullmap-guide-row")).toHaveCount(15);
  await expect(panel.locator(".guide-trail button")).toHaveCount(3);
  await checkSources(panel, cards);
  await expect(panel.locator(".guide-trail")).not.toContainText(cards[0].text);
  await panel.locator('[data-trail="freedom-park"] button').focus();
  await page.keyboard.press("Enter");
  await draw(page);
  await expect(page.locator(".trail-marker")).toHaveText("2");
  await expect(page.locator("#fullmap .fullmap-card")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator(chip)).toBeFocused();
  await finish(page);
  await expect(page.locator(".results-finds")).toBeHidden();
  await page.keyboard.press("Tab");
  await expect(page.locator("#results-tour")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator(goal)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#fullmap")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(goal)).toBeFocused();
  await expect(page.locator("#results")).toBeVisible();
  await page.locator("#results-replay").press("Enter");
  await draw(page);
  await expect(page.locator("#results")).toBeHidden();
});

test("a final pickup counts, a later one cannot change the result, and a source opens without replay", async ({ page }) => {
  const cards = await start(page, "&quality=phone");
  await page.evaluate(async () => {
    __atl.resetSkater(__atl.facts.cards[0].position, 0);
    __atl.goals.setTimeLeft(0);
    await __atl.capture.step(1);
    const [x, , z] = __atl.facts.cards[1].position;
    __atl.fastTravel(x, z);
    await __atl.capture.step(40);
  });
  const results = page.locator(".results-card");
  await expect(results.locator("#results-score")).toHaveText("250");
  expect(await page.evaluate(() => ({
    score: __atl.combo.score,
    collected: __atl.facts.collected,
    visible: __atl.facts.visibleCards,
    events: __atl.events.filter(e => e.type === "fact").length,
  }))).toEqual({ score: 250, collected: 1, visible: 2, events: 1 });
  await checkSources(results, cards.slice(0, 1));
  await page.context().route(cards[0].sourceUrl, route => route.fulfill({ body: "City layer" }));
  const opened = page.waitForEvent("popup");
  await results.locator("[data-trail] a").press("Enter");
  const source = await opened;
  await expect(source).toHaveURL(cards[0].sourceUrl);
  await source.close();
  await expect(results).toBeVisible();
  await page.locator(goal).press("Space");
  await draw(page);
  await expect(page.locator(".trail-marker")).toHaveText("2");
  await page.keyboard.press("g");
  await expect(page.locator(".trail-check")).toHaveCount(1);
});

test("disabling facts leaves the saved Guide and removes the map action", async ({ page }) => {
  await start(page, "&quality=phone&facts=0");
  await expect(page.locator(chip)).toHaveCount(0);
  await page.keyboard.press("m");
  await page.keyboard.press("g");
  await expect(page.locator(".guide-trail")).toBeHidden();
  await expect(page.locator(".fullmap-guide-row")).toHaveCount(15);
});

for (const [name, width, height] of [["portrait", 360, 640], ["landscape", 667, 375]]) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("touch collects cards once, separates finds from claims and retains the prints after reset", async ({ page }) => {
      const cards = await start(page, "&quality=phone&touch=1");
      const panel = page.locator("#fullmap-guide");
      const results = page.locator(".results-card");
      const close = page.locator(".fullmap-close");
      await page.locator(chip).tap();
      await draw(page);
      await expect(page.locator(".trail-marker")).toBeInViewport();
      await page.locator(guide).tap();
      await fits(panel);
      await expect(panel.locator(".fullmap-guide-found")).toHaveText("0 of 15 found");
      await shot(page, name + "-fresh");
      await panel.locator('[data-trail="freedom-park"] button').tap();
      await draw(page);
      await expect(page.locator(".fullmap-info-text")).toContainText("Card 2 · Parks");
      await page.locator(".fullmap-layer").tap();
      await draw(page);
      await shot(page, name + "-pin");
      await close.tap();
      await page.evaluate(async () => {
        __atl.resetSkater(__atl.facts.cards[0].position, 0);
        await __atl.capture.step(36);
      });
      await page.locator(chip).tap();
      await draw(page);
      await expect(page.locator(".trail-marker")).toHaveText("2");
      await page.locator(guide).tap();
      await expect(panel.locator(".trail-check")).toHaveCount(1);
      await expect(panel).toContainText(cards[0].text);
      await checkSources(panel, cards);
      await close.tap();
      for (const i of [1, 2, 1]) {
        await page.evaluate(async i => {
          const [x, , z] = __atl.facts.cards[i].position;
          __atl.fastTravel(x, z);
          await __atl.capture.step(2);
        }, i);
      }
      expect(await page.evaluate(() => [__atl.facts.collected, __atl.goals.json.score])).toEqual([3, 750]);
      await page.evaluate(async () => {
        __atl.landmarks.find("jimmy-carter-library");
        __atl.landmarks.find("freedom-park");
        __atl.landmarks.claim("freedom-parkway-bridge");
        __atl.landmarks.claim("freedom-parkway-bridge");
        await __atl.capture.step(44);
      });
      await finish(page);
      await fits(results);
      await expect(results.locator("#results-replay")).toBeFocused();
      await expect(results.locator("#results-score")).toHaveText("950");
      await expect(results.locator(".results-claim-credit")).toContainText("200 pts included");
      await expect(results.locator(".results-spot")).toHaveCount(1);
      await checkSources(results, cards);
      for (const c of cards) await expect(results).toContainText(c.text);
      await expect(results.locator('[data-landmark="jimmy-carter-library"]')).toBeAttached();
      await expect(results.locator('[data-landmark="freedom-park"]')).toBeAttached();
      await expect(results.locator('[data-landmark="freedom-parkway-bridge"]')).toHaveCount(0);
      await results.locator(".results-finds").evaluate(e => e.scrollIntoView({ block: "start" }));
      await shot(page, name + "-collected");
      await page.locator(goal).tap();
      await expect(panel.locator(".trail-check")).toHaveCount(3);
      await expect(panel.locator(".guide-trail button")).toHaveCount(0);
      const park = panel.locator('[data-spot="freedom-park"]');
      await park.tap();
      await expect(page.locator("#fullmap .fullmap-card .discovery-source a")).toHaveAttribute("href", "https://www.freedompark.org/about-us");
      await page.locator("#fullmap .fullmap-card-close").tap();
      await expect(park).toBeFocused();
      await panel.locator('[data-spot="jimmy-carter-library"]').tap();
      await expect(page.locator("#fullmap .fullmap-card-source a")).toHaveCount(5);
      await fits(page.locator("#fullmap .fullmap-card"));
      await page.locator("#fullmap .fullmap-card-close").tap();
      await close.tap();
      await results.locator(".results-spot").tap();
      await expect(page.locator("#story-view .fullmap-card-source a").first()).toBeVisible();
      await page.locator("#story-view .fullmap-card-close").tap();
      await results.locator("#results-replay").tap();
      await draw(page);
      await expect(page.locator(chip)).toHaveText("Cards 0/3");
      await page.locator(chip).tap();
      await page.locator(guide).tap();
      await expect(panel.locator(".guide-trail button")).toHaveCount(3);
      await expect(panel.locator(".fullmap-guide-claimed")).toHaveText("1 of 13 claimed");
      await close.tap();
      await finish(page);
      await expect(results.locator("[data-trail], .results-spot, [data-landmark='jimmy-carter-library']")).toHaveCount(0);
      await results.locator("#results-replay").tap();
      const tiers = await page.evaluate(async () => {
        const a = __atl;
        const ids = a.landmarks.view().spots.filter(s => s.challenge).map(s => s.id);
        const counts = [];
        for (const id of ids) {
          a.landmarks.claim(id);
          const v = a.landmarks.view();
          counts.push([v.counts.claimed, v.unlocks.unlocked]);
        }
        await a.capture.step(2);
        return counts;
      });
      expect(tiers).toHaveLength(13);
      for (const [n, total] of tiers) expect(total).toBe([5, 10, 13].filter(t => t <= n).length);
      await page.locator("#settings-toggle").tap();
      await page.locator("#settings-reset").tap();
      await page.locator("#settings-reset-yes").tap();
      await expect(page.locator("#settings-status")).toHaveText("Progress reset.");
      // At spawn the bridge find temporarily hides the goal chips in
      // landscape. Open the map with its always available touch control.
      await page.reload();
      await page.waitForFunction(() => window.__atl?.ready && __atl.frames > 5);
      await page.getByRole("button", { name: "Open the full map (M key)" }).tap();
      await page.locator(guide).tap();
      await expect(panel.locator(".fullmap-guide-claimed")).toHaveText("0 of 13 claimed");
      const prints = panel.locator(".guide-prints button");
      await expect(prints).toHaveCount(3);
      await prints.last().scrollIntoViewIfNeeded();
      await shot(page, name + "-prints");
      const files = [];
      for (const b of await prints.all()) {
        const pending = page.waitForEvent("download");
        await b.tap();
        const file = await pending;
        files.push(file.suggestedFilename());
        expect((await readFile(await file.path())).subarray(0, 3).toString("hex")).toBe("ffd8ff");
      }
      expect(files).toEqual(["skate-atl-mural.jpg", "rink-mural.jpg", "shine-mural.jpg"]);
    });
  });
}
