import { expect, test } from "@playwright/test";

// #107: the contact responses of the skater. The animation lab
// (anim-lab.html) drives the skater with the pure sim on the greybox level
// and draws one contact sheet per skater into e2e/__screenshots__/:
// the wall slide, the glance, the bonk, the landings, the bail and the
// missed GRIND press, each with its response clip
// (scripts/assets/response-clips.mjs). The clip choice itself is in Vitest
// (src/render/skater-response.test.js).

function collectErrors(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

const sum = (w) => Object.entries(w).filter(([k]) => !k.startsWith("lean:")).reduce((a, [, v]) => a + v, 0);

for (const name of ["nia", "marcus"]) {
  test(`${name}: the response contact sheet`, async ({ page }) => {
    test.setTimeout(180000);
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 1500, height: 1200 });
    // ?animfx=0: the sheet shows the clips and the blends only, as the
    // other sheets of #107 (e2e/skater-blend.spec.js).
    await page.goto(`/anim-lab.html?skater=${name}&animfx=0`);
    await page.waitForFunction(() => window.__lab && (window.__lab.ready || window.__lab.error), null, { timeout: 60000 });
    expect(await page.evaluate(() => window.__lab.error)).toBeNull();

    const [slide, bonk, land, bail] = await page.evaluate(() => window.__lab.sheet("response"));
    await page.screenshot({ path: `e2e/__screenshots__/anim-107-${name}-responses.png` });
    for (const row of [slide, bonk, land, bail]) for (const tile of row) expect(sum(tile.weights), tile.label).toBeCloseTo(1, 2);

    // The wall slide: the clip with the hand to the wall of that side. The
    // glance: the step round the prop, to the side of the turn. A weight
    // shows that the model has the clip and plays it.
    expect(slide[0].clip).toBe("coast");
    expect(slide[1].clip).toBe("wall_slide_left");
    expect(slide[2].clip).toBe("wall_slide_right");
    expect(slide[1].weights.wall_slide_left).toBeGreaterThan(0.9);
    expect(slide[2].weights.wall_slide_right).toBeGreaterThan(0.9);
    for (const tile of [slide[3], slide[4]]) {
      expect(Math.abs(tile.turn), tile.label).toBeGreaterThan(0.1);
      expect(tile.clip, tile.label).toBe(tile.turn > 0 ? "glance_left" : "glance_right");
      expect(tile.weights[tile.clip], tile.label).toBeGreaterThan(0.9);
      expect(tile.speed, tile.label).toBeGreaterThan(2);
    }
    expect(Math.sign(slide[3].turn)).toBe(-Math.sign(slide[4].turn));

    // The bonk: the bonk clip for a fast hit and for a slow hit, no
    // response at a walk.
    expect(bonk[0].clip).toBe("bonk");
    expect(bonk[1].clip).toBe("bonk");
    expect(bonk[2].clip).toBe("bonk");
    expect(bonk[1].weights.bonk).toBeGreaterThan(0.9);
    expect(bonk[3].clip).toBe("bonk");
    expect(bonk[3].before).toBeLessThan(3);
    expect(bonk[4].clip).toBe("idle");
    for (const tile of bonk) expect(tile.speed, tile.label).toBe(0);

    // The landings: a hard landing has its own clip and holds longer.
    expect(land[0].clip).toBe("land");
    expect(land[1].clip).toBe("land_hard");
    expect(land[1].weights.land_hard).toBeGreaterThan(0.9);
    expect(land[0].fall).toBeLessThan(7);
    expect(land[1].fall).toBeGreaterThanOrEqual(7);
    expect(land[2].clip).toBe("coast");
    expect(land[3].clip).toBe("land_hard");
    expect(land[4].clip).toBe("land_stumble");
    const hold = await page.evaluate(() => window.__lab.landHold());
    expect(hold.hard).toBeGreaterThan(hold.clean * 1.2);

    // The bail. A missed GRIND press: the focus face, and the look and the
    // reach to the rail of that side.
    expect(bail[0].clip).toBe("bail");
    expect(bail[1].clip).toBe("coast");
    expect(bail[1].intent).toBe(0);
    expect(bail[2].clip).toBe("rail_miss_left");
    expect(bail[2].intent).toBeGreaterThan(0.3);
    expect(bail[3].clip).toBe("rail_miss_left");
    expect(bail[4].clip).toBe("rail_miss_right");
    expect(bail[3].weights.rail_miss_left).toBeGreaterThan(0.9);
    expect(bail[4].weights.rail_miss_right).toBeGreaterThan(0.9);

    const result = { name, slide: slide.map((t) => t.clip), bonk: bonk.map((t) => [t.clip, Number(t.before.toFixed(2))]), land: land.map((t) => [t.clip, Number(t.fall.toFixed(2))]), hold, bail: bail.map((t) => t.clip), intent: [bail[1].intent, bail[2].intent] };
    test.info().annotations.push({ type: "result", description: JSON.stringify(result) });
    console.log(`#107 responses ${name}`, JSON.stringify(result));
    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });
}
