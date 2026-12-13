import { describe, expect, it } from "vitest";
import { INTRO, introAt, introCutStrength, introStart, introWeight } from "./intro-camera.js";

describe("intro camera weight", () => {
  it("holds the start, then flies to the follow camera", () => {
    expect(introWeight(0)).toBe(0);
    expect(introWeight(INTRO.hold)).toBe(0);
    expect(introWeight(INTRO.hold + INTRO.fly / 2)).toBeCloseTo(0.5, 10);
    expect(introWeight(INTRO.hold + INTRO.fly)).toBe(1);
    expect(introWeight(100)).toBe(1);
  });

  it("never goes back or past the follow camera", () => {
    let prev = 0;
    for (let t = 0; t <= 6; t += 0.05) {
      const w = introWeight(t, 2);
      expect(w).toBeGreaterThanOrEqual(prev - 1e-12);
      expect(w).toBeLessThanOrEqual(1);
      prev = w;
    }
  });

  it("flies down fast after a key, from where it is", () => {
    const at = 2;
    expect(introWeight(at, at)).toBeCloseTo(introWeight(at), 10);
    expect(introWeight(at + INTRO.skipFly, at)).toBe(1);
    expect(introWeight(at + INTRO.skipFly / 2, at)).toBeGreaterThan(introWeight(at + INTRO.skipFly / 2));
  });
});

describe("intro camera path", () => {
  const skater = [10, 5, 0];
  const follow = [10, 7, 6];
  const start = introStart(skater, follow);

  it("starts far back along the follow camera and high up", () => {
    expect(start.position).toEqual([10, 5 + INTRO.up, INTRO.back]);
    expect(start.target).toEqual([10, 5, -INTRO.ahead]);
  });

  it("has a direction when the follow camera is over the skater", () => {
    expect(introStart([0, 0, 0], [0, 3, 0]).position[2]).toBe(INTRO.back);
  });

  it("starts at the start and ends exactly at the follow camera", () => {
    const a = introAt(start, follow, skater, 0);
    expect(a.position).toEqual(start.position);
    expect(a.target).toEqual(start.target);
    expect(a.settle).toBe(0);
    const b = introAt(start, follow, skater, 1);
    expect(b.position).toEqual(follow);
    expect(b.settle).toBe(1);
  });

  it("looks at the skater for the second part of the flight", () => {
    const m = introAt(start, follow, skater, INTRO.aimEnd);
    expect(m.target).toEqual([10, 5 + INTRO.head, 0]);
    expect(m.settle).toBe(0);
  });

  it("keeps the height until late", () => {
    const m = introAt(start, follow, skater, 0.5);
    expect(m.position[2]).toBeCloseTo((INTRO.back + 6) / 2, 10);
    expect(m.position[1]).toBeCloseTo(5 + INTRO.up + (2 - INTRO.up) * 0.25, 10);
  });
});

describe("intro sight cut", () => {
  it("is full in the flight and fades after it", () => {
    expect(introCutStrength(3, null)).toBe(1);
    expect(introCutStrength(5, 5)).toBe(1);
    expect(introCutStrength(5 + INTRO.cutFade / 2, 5)).toBeCloseTo(0.5, 10);
    expect(introCutStrength(5 + INTRO.cutFade, 5)).toBe(0);
  });
});
