import { expect, test } from "@playwright/test";

// The desktop layout: no HUD item overlaps another, at 2 window sizes.
// The visual scorecard baseline (docs/art-loop/reports/2026-12-12-scorecard-baseline)
// found the map credit over the score, the timer, and the skater select, and
// the help text under the photo button.

const SIZES = [
  { name: "1280x720", viewport: { width: 1280, height: 720 } },
  { name: "1024x640", viewport: { width: 1024, height: 640 } },
];

async function ready(page) {
  await page.goto("/?level=beltline-eastside&mute=1");
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 60000 });
}

// The boxes of every visible item that a player reads or clicks.
function boxes(page) {
  return page.evaluate(() => {
    const items = [
      ["score", "#hud-score"],
      ["timer", ".hud-timer"],
      ["hint", "#hud-hint"],
      ["style", ".hud-style"],
      ["pulse", "#hud-pulse"],
      ["credit", "#attribution"],
      ["nia", '#skater-select button[data-skater="nia"]'],
      ["marcus", '#skater-select button[data-skater="marcus"]'],
      ["minimap", "#minimap"],
      ["photo", "#photo-toggle"],
      ["info", "#shell-info"],
    ];
    const out = [];
    for (const [name, sel] of items) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      out.push({ name, x: r.left, y: r.top, w: r.width, h: r.height });
    }
    return { items: out, w: innerWidth, h: innerHeight };
  });
}

function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function hits(items) {
  const out = [];
  for (let i = 0; i < items.length; i += 1) for (let j = i + 1; j < items.length; j += 1) if (overlaps(items[i], items[j])) out.push(`${items[i].name} x ${items[j].name}`);
  return out;
}

for (const size of SIZES) {
  test.describe(`desktop layout, ${size.name}`, () => {
    test.use({ viewport: size.viewport });

    test("before the beat starts, no item overlaps another", async ({ page }) => {
      await ready(page);
      const { items, w, h } = await boxes(page);
      expect(items.map((i) => i.name)).toEqual(expect.arrayContaining(["score", "timer", "credit", "nia", "marcus", "minimap", "photo", "info"]));
      for (const a of items) {
        expect(a.x, `${a.name} left`).toBeGreaterThanOrEqual(0);
        expect(a.y, `${a.name} top`).toBeGreaterThanOrEqual(0);
        expect(a.x + a.w, `${a.name} right`).toBeLessThanOrEqual(w + 0.5);
        expect(a.y + a.h, `${a.name} bottom`).toBeLessThanOrEqual(h + 0.5);
      }
      expect(hits(items)).toEqual([]);
    });

    test("with the beat on, the beat pulse overlaps no item", async ({ page }) => {
      await ready(page);
      await page.keyboard.press("KeyW");
      await page.waitForFunction(() => getComputedStyle(document.getElementById("hud-pulse")).display !== "none", null, { timeout: 10000 });
      const { items } = await boxes(page);
      expect(items.map((i) => i.name)).toContain("pulse");
      expect(hits(items)).toEqual([]);
    });
  });
}
