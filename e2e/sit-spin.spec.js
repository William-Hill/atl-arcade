import { expect, test } from "@playwright/test";
import { replaySitSpin } from "../scripts/stride/sit-spin-replay.js";

for (const skater of ["nia", "marcus"]) for (const small of [false, true]) {
  test(`${skater} Sit Spin on ${small ? "compact" : "desktop"}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.route("**/blank.html", route =>
      route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await page.goto("/blank.html");
    const { cases } = await page.evaluate(replaySitSpin, { skater, small });
    expect(cases).toHaveLength(18);
    for (const { bpm, push, mode, interrupt, step, cut, frames } of cases) {
      const at = tick => frames[tick + 36];
      const context = `${bpm} BPM, ${push ? "Push" : "Coast"}, ${mode}`;
      expect(at(-1).clip, context).toBe(push ? "push" : "coast");
      expect(at(0).clip).toBe("dance_sitspin");
      expect(at(cut).clip).toBe(interrupt ? "jump" : "coast");
      expect(frames.at(-1).clip).toBe("coast");
      expect(frames.at(-1).turn).toBeCloseTo(0);
      const awards = frames.filter(f => f.points).map(f => [f.tick, f.points]);
      const counts = mode === "tap" ? [1] : [1, 2, 3];
      expect(awards, context).toEqual(interrupt ? [] : counts.map(i => [i * step, 160]));

      const turns = frames.slice(1).map((f, i) => {
        const angle = f.turn - frames[i].turn;
        return Math.atan2(Math.sin(angle), Math.cos(angle)) / (2 * Math.PI);
      });
      expect(Math.max(...turns.map(Math.abs)), context).toBeLessThanOrEqual(bpm / 3600 + 1e-6);
      const lowest = f => Math.min(f.front, f.rear, f.free);
      expect(Math.min(...frames.map(lowest)), context).toBeGreaterThan(-0.005);
      expect(Math.max(...frames.filter(f => f.ground).map(lowest)), context).toBeLessThan(0.005);
      if (!small) {
        const stops = frames.filter(f => f.tick >= 0 && f.ground).map(f => Math.min(f.stop, f.freeStop));
        expect(Math.min(...stops), context).toBeGreaterThan(-0.005);
      }
      if (interrupt) {
        expect(at(cut + step).turn).toBeCloseTo(0);
        expect(at(cut).weight).toBeGreaterThan(0.5);
        continue;
      }
      for (let start = 0; start < cut; start += step) {
        const turn = turns.slice(36 + start, 36 + start + step);
        expect(turn.reduce((a, b) => a + b), context).toBeCloseTo(1, 5);
        const low = at(start + Math.round(step / 2));
        expect(low.joints[0][1], context).toBeLessThan(0.73);
        expect(at(start + step).joints[0][1] - low.joints[0][1], context).toBeGreaterThan(0.12);
        expect(low.free, context).toBeGreaterThan(0.08);
        const [hip, , boot] = low.joints;
        const reach = (boot[0] - hip[0]) * Math.cos(low.turn) - (boot[2] - hip[2]) * Math.sin(low.turn);
        expect(reach, context).toBeGreaterThan(0.6);
      }
      if (mode !== "repeat") continue;
      const held = frames.filter(f => f.tick >= step && f.tick < cut);
      expect(held.every(f => f.weight === 1 && f.clip === "dance_sitspin")).toBe(true);
      expect(Math.max(...held.map(f => Math.hypot(...f.pivot))), context).toBeLessThan(0.005);
      const offset = held.map(({ joints: [hip], pivot, turn }) =>
        Math.abs((hip[0] - pivot[0]) * Math.sin(turn) + (hip[2] - pivot[1]) * Math.cos(turn)));
      expect(Math.max(...offset), context).toBeLessThan(0.05);
      expect(Math.max(...held.map(f => Math.abs(f.front)))).toBeLessThan(0.005);
      expect(Math.min(...held.map(f => f.free)), context).toBeGreaterThan(0.025);
      expect(Math.min(...held.map(f => f.clearance)), context).toBeGreaterThan(0.01);
      if (!small) expect(held.every(f => f.stop > 0 && f.freeStop > 0)).toBe(true);
    }
  });
}
