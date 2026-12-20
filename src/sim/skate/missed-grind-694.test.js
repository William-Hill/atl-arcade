// #694: a GRIND press that misses a rail by a small distance does not start
// a manual. Before the fix the hold became a manual at manualDelay: push and
// brake went off, the skater lost speed, the balance ran out in a stumble,
// and the combo got a "Manual" link. The measured case (a roll at 9.3 m/s,
// 0.5 m outside the snap range, push and GRIND held for 1.5 s): 5.9 m/s after
// the stumble, and 11.9 m/s with no GRIND press.
import { describe, expect, it } from "vitest";
import { GRIND, TRICK } from "./constants.js";
import { DT, fr, rig, straightGrindable } from "./trick-rig.js";
import { nearRail } from "./trick-step.js";

const SPEED = 9.3;
const HOLD = { push: true, grind: true };
// A long ledge along +x at z = 0. The skater rolls along +x at the side distance `z`.
const ledge = () => [straightGrindable("ledge:dock", -50, 400)];
function rolling(z, grindables = ledge(), yaw = 0) {
  const r = rig({ speed: SPEED, position: [0, 0, z], yaw, grindables });
  r.steps(30, { push: true });
  r.set({ speed: SPEED });
  return r;
}

describe("a GRIND hold 0.5 m to 1.2 m outside the snap range of a rail (#694)", () => {
  for (const outside of [0.5, 0.85, 1.2]) {
    const z = GRIND.snapRadius + outside;
    it(`${z.toFixed(2)} m to the side: no manual, no link, and the same speed as with no GRIND press`, () => {
      const r = rolling(z);
      const free = rolling(z, []);
      const missed = [];
      for (let i = 0; i < 90; i += 1) {
        r.step(HOLD);
        free.step({ push: true });
        expect(r.s.state).toBe("rolling");
        expect(r.s.manual).toBe(null);
        expect(r.s.justManual).toBe(null);
        expect(r.s.pushing).toBe(true);
        if (r.s.grindMissed) missed.push({ frame: i + 1, ...r.s.grindMissed });
      }
      expect(r.moves).toEqual([]);
      expect(r.run.combo.links ?? []).toHaveLength(0);
      expect(r.s.speed).toBeCloseTo(free.s.speed, 6);
      expect(r.s.speed).toBeGreaterThan(SPEED);
      // One miss event, at manualDelay, with the rail and its distance.
      expect(missed).toHaveLength(1);
      expect(missed[0].frame).toBe(fr(TRICK.manualDelay * 1000) + 1);
      expect(missed[0].id).toBe("ledge:dock");
    });
  }

  // The side is for the look of the skater to the rail (#107,
  // src/render/skater-response.js). The left of a roll along +x is -z.
  for (const [name, z, yaw, side] of [
    ["the ledge on the left", GRIND.snapRadius + 0.5, 0, 1],
    ["the ledge on the right", -(GRIND.snapRadius + 0.5), 0, -1],
    ["the ledge on the right of a roll along -x", GRIND.snapRadius + 0.5, Math.PI, -1],
    ["the ledge on the left of a roll along -x", -(GRIND.snapRadius + 0.5), Math.PI, 1],
  ]) {
    it(`the miss has the side of the rail: ${name}`, () => {
      const r = rolling(z, ledge(), yaw);
      const missed = [];
      for (let i = 0; i < 90; i += 1) {
        r.step(HOLD);
        if (r.s.grindMissed) missed.push(r.s.grindMissed);
      }
      expect(missed).toEqual([{ id: "ledge:dock", side }]);
    });
  }

  it("the hold still snaps when the skater steers into the snap range, and the grind has no manual before it", () => {
    const r = rolling(GRIND.snapRadius + 0.5);
    r.steps(30, HOLD);
    expect(r.s.grindMissed ?? null).toBe(null);
    // Steer toward the ledge (-z) with GRIND still down.
    r.steps(120, { ...HOLD, steer: 0.5 }, (run) => run.skater.state === "grind");
    if (r.s.state !== "grind") r.steps(120, { ...HOLD, steer: -0.5 }, (run) => run.skater.state === "grind");
    expect(r.s.state).toBe("grind");
    expect(r.states.some((run) => run.skater.manual)).toBe(false);
  });

  it("the missed hold is spent: it starts no manual later, far from the rail; a new press does", () => {
    const short = [straightGrindable("ledge:dock", -50, 12)];
    const r = rolling(GRIND.snapRadius + 0.5, short);
    r.steps(150, HOLD);
    expect(r.s.position[0]).toBeGreaterThan(12 + GRIND.nearRadius);
    expect(r.states.some((run) => run.skater.manual)).toBe(false);
    r.step({ push: true });
    r.steps(fr(200), HOLD);
    expect(r.s.manual).not.toBe(null);
  });

  it("a press on the approach, 4 m before the start of a ledge that is 0.5 m outside the snap range: no manual", () => {
    const r = rolling(GRIND.snapRadius + 0.5, []);
    const x0 = r.s.position[0] + 4;
    const r2 = rolling(GRIND.snapRadius + 0.5, [straightGrindable("ledge:dock", x0, x0 + 20)]);
    r2.steps(90, HOLD);
    expect(r2.states.some((run) => run.skater.manual)).toBe(false);
    expect(r2.states.filter((run) => run.skater.grindMissed)).toHaveLength(1);
    expect(r2.moves).toEqual([]);
    expect(r2.s.pushing).toBe(true);
  });

  it("a rail inside the snap radius with a crossing angle (no snap) starts no manual", () => {
    // 0.56 m to the side (the report of #694), heading 65 degrees off the ledge line and away from it.
    const r = rolling(0, ledge(), (-65 * Math.PI) / 180);
    r.set({ position: [r.s.position[0], 0, 0.56] });
    r.steps(12, HOLD);
    expect(r.s.position[2]).toBeGreaterThan(0.56);
    expect(r.s.state).toBe("rolling");
    expect(r.s.manual).toBe(null);
    expect(r.states.some((run) => run.skater.grindMissed)).toBe(true);
  });
});

describe("a manual far from every rail works as before (#694)", () => {
  for (const [name, grindables, z] of [
    ["no rail in the level", [], 0],
    [`a rail just outside nearRadius (${(GRIND.nearRadius + 0.1).toFixed(1)} m)`, ledge(), GRIND.nearRadius + 0.1],
    ["a rail 30 m to the side", ledge(), 30],
    ["a rail that starts 30 m ahead", [straightGrindable("ledge:dock", 40, 60)], 0],
    ["a rail that the skater left behind", [straightGrindable("ledge:dock", -50, -0.5)], 0.5],
  ]) {
    it(`${name}: the manual starts at manualDelay, push is off, and the link pays`, () => {
      const r = rolling(z, grindables);
      const press = r.frame + 1;
      r.steps(fr(TRICK.manualDelay * 1000) + 1, HOLD);
      expect(r.s.manual).not.toBe(null);
      expect(r.s.justManual).toEqual({ link: false });
      expect(r.frame).toBe(press + fr(TRICK.manualDelay * 1000));
      expect(r.states.some((run) => run.skater.grindMissed)).toBe(false);
      r.steps(20, { ...HOLD, balance: 0 });
      expect(r.s.pushing).toBe(false);
      expect(r.s.speed).toBeLessThan(SPEED + 1);
      const meters = r.s.manual.meters;
      r.step({ push: true });
      expect(r.s.manualEnd).toMatchObject({ reason: "release", result: "clean" });
      expect(r.s.manualEnd.meters).toBeGreaterThanOrEqual(meters);
      expect(r.moves.map((m) => m.name)).toEqual(["Manual"]);
    });
  }

  it("nearRail() finds a short ledge 2.4 m to the side of the path, between the points of the travel ahead", () => {
    const points = [[1, 0.4, 2.4], [1.6, 0.4, 2.4]];
    const short = [{ id: "ledge:short", kind: "ledge", points, total: 0.6 }];
    expect(nearRail(short, { position: [0, 0, 0], yaw: 0, velocity: [10, 0, 0] })?.grindable.id).toBe("ledge:short");
  });

  it("nearRail() is null with no grindable and with nearRadius at snapRadius", () => {
    const s = { position: [0, 0, 2], yaw: 0, velocity: [5, 0, 0] };
    expect(nearRail([], s)).toBe(null);
    expect(nearRail(ledge(), s)).not.toBe(null);
    expect(nearRail(ledge(), s, { ...GRIND, nearRadius: GRIND.snapRadius })).toBe(null);
  });
});
