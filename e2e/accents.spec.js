import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// Issue #503: beat accents. Recorded SFX Kit sounds (assets/sfx/) load after
// the first key press, decode in the browser, and play with their peak on
// the nearest beat of the click grid. A real 3 m drop gives the landing dust
// accent from the controller flags.

const BEL = "/?level=beltline-eastside&time=14&weather=clear&governor=0&run=free&peds=0&skaters=0&traffic=0&minimap=0&quality=phone&look=toon&music=0";
const WINDOW = { grind: 0.08, trick: 0.12, beatTrick: 0.12, dust: 0.06 };

test("the accent files load after a key press, play near the beat, and a drop gives the dust accent", async ({ page }) => {
  test.setTimeout(400000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  await page.goto(BEL);
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 200000 });
  const before = await page.evaluate(() => window.__atl.feel.info.accents);
  expect(before.loaded).toBe(0);
  await page.keyboard.press("Shift");
  await page.waitForFunction(() => window.__atl.feel.info.sfx.running, null, { timeout: 30000 });
  const result = await page.evaluate(async () => {
    const feel = window.__atl.feel;
    const loaded = await feel.accentsLoaded;
    const plans = ["grind", "trick", "beatTrick", "dust"].map((kind) => ({ kind, ...feel.accent(kind) }));
    const { fence } = window.__atl.level;
    const x = fence.maxX - 45;
    const z = 176;
    const y = window.__atl.level.sample(x, z)?.height ?? 0;
    await window.__atl.runScript([{ frames: 60 }], { position: [x, y + 3, z], yaw: 0 });
    return { loaded, plans, after: feel.info.accents };
  });
  expect(result.loaded.loaded).toBe(4);
  expect(result.loaded.failed).toBe(0);
  for (const p of result.plans) expect(Math.abs(p.shift), p.kind).toBeLessThanOrEqual(WINDOW[p.kind] + 1e-6);
  expect(result.after.counts.dust).toBeGreaterThanOrEqual(2);
  expect(result.after.played).toBeGreaterThanOrEqual(5);
  expect(result.after.missed).toBe(0);
  mkdirSync("reports/accents", { recursive: true });
  writeFileSync("reports/accents/accents.json", `${JSON.stringify({ date: new Date().toISOString(), ...result }, null, 2)}\n`);
  expect(errors, `page errors: ${errors.join(" | ")}`).toEqual([]);
});
