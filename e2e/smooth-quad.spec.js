import { expect, test } from "@playwright/test";
import { replayQuad } from "../scripts/stride/smooth-quad-replay.js";

for (const skater of ["nia", "marcus"])
  for (const small of [false, true]) {
    test(`${skater} Smooth Quad rolls through five awards on ${small ? "compact" : "desktop"}`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.route("**/blank.html", (route) =>
        route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
      );
      await page.goto("/blank.html");
      const { duration, cases, keys } = await page.evaluate(replayQuad, { skater, small });
      expect(duration).toBeCloseTo(2);
      for (const [name, gap, , , velocityChange] of keys) {
        expect(gap, name).toBeLessThan(0.001);
        expect(velocityChange, name).toBeLessThan(0.01);
      }
      for (const { bpm, push, step, frames } of cases) {
        expect(frames[35].clip).toBe(push ? "push" : "coast");
        expect(frames.at(-1).clip).toBe("coast");
        const awards = frames.filter((f) => f.points).map((f) => [f.tick, f.points]);
        expect(awards).toEqual([1, 2, 3, 4, 5].map((i) => [i * step, 150]));
        const held = frames.filter((f) => f.tick >= step && f.tick < step * 5);
        expect(held.every((f) => f.clip === "dance_smoothquad" && f.weight === 1 && !f.turn)).toBe(true);
        // Both legs roll during the hold. Only one skate needs to carry
        // the skater as the last push releases or the next stride starts.
        const support = frames.map((f) => Math.abs(Math.min(...f.feet.map((foot) => foot[0]))));
        expect(Math.max(...support)).toBeLessThan(0.005);
        for (const side of [0, 1]) {
          const feet = held.map((f) => f.feet[side]);
          expect(Math.max(...feet.map(([gap]) => Math.abs(gap)))).toBeLessThan(0.005);
          expect(Math.max(...feet.map(([, yaw]) => Math.abs(yaw)))).toBeLessThan(6);
          expect(Math.max(...feet.map(([, , pitch]) => Math.abs(pitch)))).toBeLessThan(1);
          const stride = held
            .slice(1)
            .map((f, i) =>
              Math.hypot(...feet[i + 1].slice(3).map((v, k) => v - f.pos[k] - (feet[i][k + 3] - held[i].pos[k]))),
            );
          expect(Math.max(...stride)).toBeLessThan(0.02);
          const sign = side ? 1 : -1;
          const loaded = held.filter((f) => sign * f.hip > 0.16);
          expect(loaded.length).toBeGreaterThan(0);
          // Sample one full-weight transfer per side. The mixer runs
          // continuously, even when awards fall between simulated frames.
          const phase = (f) => ((f.tick + 1) * bpm) / 3600;
          const edge = held.filter((f) => Math.abs(phase(f) - (side ? 4 : 5)) < 0.4);
          const peak = (key) => phase(edge.reduce((a, b) => (sign * a[key] > sign * b[key] ? a : b)));
          const follow = peak("tilt") - peak("hip");
          expect(follow).toBeGreaterThan(0.03);
          expect(follow).toBeLessThan(0.18);
          expect(loaded.every((f) => f.feet[side][3] > f.feet[1 - side][3])).toBe(true);
        }
        expect(Math.min(...held.map((f) => f.feet[1][5] - f.feet[0][5]))).toBeGreaterThan(0.2);
      }
    });
  }
