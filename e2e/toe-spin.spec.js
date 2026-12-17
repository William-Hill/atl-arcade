import { expect, test } from "@playwright/test";
import { replayToeSpin } from "../scripts/stride/toe-spin-replay.js";

for (const skater of ["nia", "marcus"]) for (const small of [false, true]) {
  test(`${skater} Toe Spin on ${small ? "compact" : "desktop"}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.route("**/blank.html", route =>
      route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await page.goto("/blank.html");
    const { cases } = await page.evaluate(replayToeSpin, { skater, small });
    for (const { bpm, push, interrupt, step, cut, frames } of cases) {
      const at = tick => frames[tick + 36];
      expect(at(-1).clip).toBe(push ? "push" : "coast");
      expect(at(0).clip).toBe("dance_spin");
      expect(at(cut).clip).toBe(interrupt ? "jump" : "coast");
      expect(frames.at(-1).clip).toBe("coast");
      expect(frames.at(-1).turn).toBeCloseTo(0);
      const awards = frames.filter(f => f.points).map(f => [f.tick, f.points]);
      expect(awards).toEqual(interrupt ? [] : [1, 2, 3].map(i => [i * step, 160]));

      const turns = frames.slice(1).map((f, i) => {
        const angle = f.turn - frames[i].turn;
        return Math.atan2(Math.sin(angle), Math.cos(angle)) / (2 * Math.PI);
      });
      expect(Math.max(...turns.map(Math.abs))).toBeLessThanOrEqual(bpm / 3600 + 1e-6);
      const ground = frames.filter(f => f.ground);
      const gaps = ground.map(f => Math.min(f.front, f.rear, f.free));
      expect(Math.max(...gaps.map(Math.abs))).toBeLessThan(0.005);
      if (interrupt) {
        expect(Math.min(...frames.map(f => Math.min(f.front, f.rear, f.free)))).toBeGreaterThan(-0.005);
        expect(at(cut + step).turn).toBeCloseTo(0);
        expect(at(cut).points).toBeUndefined();
        continue;
      }
      for (let start = 0; start < cut; start += step) {
        const revolution = turns.slice(36 + start, 36 + start + step);
        expect(revolution.reduce((a, b) => a + b)).toBeCloseTo(1, 5);
        expect(at(start + step).turn).toBeCloseTo(0);
        const peak = at(start + Math.round(step / 2));
        if (start > 0) {
          const span = f => Math.hypot(...f.joints[3].map((x, i) => x - f.joints[4][i]));
          expect(span(at(start)) - span(peak)).toBeGreaterThan(0.45);
        }
        expect(peak.free).toBeGreaterThan(0.18);
        expect(peak.joints[0][1] - at(start).joints[0][1]).toBeGreaterThan(0.025);
      }
      const held = frames.filter(f => f.tick >= step && f.tick < cut);
      expect(held.every(f => f.weight === 1 && f.clip === "dance_spin")).toBe(true);
      expect(Math.max(...held.map(f => Math.hypot(...f.pivot)))).toBeLessThan(0.005);
      const balance = held.map(f => Math.hypot(f.joints[0][0] - f.pivot[0], f.joints[0][2] - f.pivot[1]));
      expect(Math.max(...balance)).toBeLessThan(0.05);
      expect(Math.max(...held.map(f => Math.abs(f.front)))).toBeLessThan(0.005);
      expect(Math.min(...held.map(f => f.rear))).toBeGreaterThan(0.02);
      expect(Math.min(...held.map(f => f.free))).toBeGreaterThan(0.015);
      if (!small) expect(held.every(f => f.stop > -0.001 && f.stop < 0.005)).toBe(true);
    }
  });
}
