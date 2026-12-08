import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { INTRO, INTRO_SEEN_KEY, createFront, flightLine, flightPose, frontHeld, frontPress, frontStep, introPlan, introPose, introSeen, keyStarts, logoOpacity, markIntroSeen, nearestDistance, pointAt, titlePose } from "./intro.js";

function memoryStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

describe("introPlan", () => {
  it("plays the intro on a first visit", () => {
    expect(introPlan({})).toEqual({ start: "intro", reason: "first-visit" });
  });
  it("goes to the title screen on a return visit", () => {
    expect(introPlan({ seen: true }).start).toBe("title");
  });
  it("?intro=0 goes straight to the game, also on a first visit", () => {
    expect(introPlan({ param: "0" }).start).toBe("play");
    expect(introPlan({ param: "off", seen: true }).start).toBe("play");
  });
  it("the autopilot goes to the game", () => {
    expect(introPlan({ autopilot: true })).toEqual({ start: "play", reason: "autopilot" });
  });
  it("the autopilot goes to the game also on a first visit, a return visit, and under WebDriver", () => {
    expect(introPlan({ autopilot: true, seen: true })).toEqual({ start: "play", reason: "autopilot" });
    expect(introPlan({ autopilot: true, webdriver: true })).toEqual({ start: "play", reason: "autopilot" });
    expect(introPlan({ autopilot: true, reducedMotion: true })).toEqual({ start: "play", reason: "autopilot" });
    expect(introPlan({ autopilot: true, param: "" })).toEqual({ start: "play", reason: "autopilot" });
    expect(introPlan({ autopilot: true, param: "maybe" })).toEqual({ start: "play", reason: "autopilot" });
  });
  it("#364: ?autopilot=1&intro=1 plays the intro, so an Autopilot run can test it", () => {
    expect(introPlan({ autopilot: true, param: "1", webdriver: true })).toEqual({ start: "intro", reason: "flag" });
    expect(introPlan({ autopilot: true, param: "on" }).start).toBe("intro");
    expect(introPlan({ autopilot: true, param: " TRUE " }).start).toBe("intro");
  });
  it("#364: ?autopilot=1&intro=title goes to the title screen", () => {
    expect(introPlan({ autopilot: true, param: "title", webdriver: true })).toEqual({ start: "title", reason: "flag" });
  });
  it("#364: with the autopilot, ?intro=0, reduced motion, the level, and the view still apply", () => {
    expect(introPlan({ autopilot: true, param: "0" })).toEqual({ start: "play", reason: "flag" });
    expect(introPlan({ autopilot: true, param: "1", reducedMotion: true })).toEqual({ start: "title", reason: "reduced-motion" });
    expect(introPlan({ autopilot: true, param: "1", geo: false })).toEqual({ start: "play", reason: "level" });
    expect(introPlan({ autopilot: true, param: "title", view: "orbit" })).toEqual({ start: "play", reason: "view" });
  });
  it("goes to the game under WebDriver, so the e2e suite keeps its start", () => {
    expect(introPlan({ webdriver: true })).toEqual({ start: "play", reason: "webdriver" });
  });
  it("?intro=1 plays the intro under WebDriver and on a return visit", () => {
    expect(introPlan({ param: "1", webdriver: true, seen: true }).start).toBe("intro");
  });
  it("?intro=title goes to the title screen", () => {
    expect(introPlan({ param: "title", webdriver: true }).start).toBe("title");
  });
  it("reduced motion never plays the flight", () => {
    expect(introPlan({ reducedMotion: true }).start).toBe("title");
    expect(introPlan({ param: "1", reducedMotion: true })).toEqual({ start: "title", reason: "reduced-motion" });
  });
  it("a non-geodata level or a non-follow view goes to the game", () => {
    expect(introPlan({ param: "1", geo: false }).start).toBe("play");
    expect(introPlan({ param: "1", view: "orbit" }).start).toBe("play");
  });
});

describe("return visit storage", () => {
  it("is false on a first visit and true after markIntroSeen", () => {
    const s = memoryStorage();
    expect(introSeen(s)).toBe(false);
    markIntroSeen(s);
    expect(introSeen(s)).toBe(true);
    expect(s.getItem(INTRO_SEEN_KEY)).toBe("1");
  });
  it("ignores a missing or broken storage", () => {
    expect(introSeen(null)).toBe(false);
    const broken = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } };
    expect(introSeen(broken)).toBe(false);
    expect(() => markIntroSeen(broken)).not.toThrow();
  });
});

describe("phase steps", () => {
  it("the intro goes to the title screen after INTRO.seconds", () => {
    let s = createFront({ start: "intro" });
    let changes = 0;
    for (let i = 0; i < Math.ceil(INTRO.seconds / 0.1) + 1; i += 1) {
      s = frontStep(s, 0.1);
      if (s.changed) changes += 1;
    }
    expect(s.phase).toBe("title");
    expect(changes).toBe(1);
  });
  it("a press skips the intro, then a press starts the game", () => {
    let s = createFront({ start: "intro" });
    s = frontStep(s, 1);
    s = frontPress(s);
    expect(s).toMatchObject({ phase: "title", t: 0, changed: true, from: "intro" });
    s = frontPress(s);
    expect(s).toMatchObject({ phase: "play", changed: true, from: "title" });
    s = frontPress(s);
    expect(s).toMatchObject({ phase: "play", changed: false });
  });
  it("the title screen stays until a press", () => {
    let s = createFront({ start: "title" });
    for (let i = 0; i < 1000; i += 1) s = frontStep(s, 0.1);
    expect(s.phase).toBe("title");
  });
  it("the flight moves in the intro, the title camera turns on the title screen, and neither with moving false", () => {
    const s0 = createFront({ start: "intro" });
    const s1 = frontStep(s0, 0.1);
    expect(s1.flight).toBeCloseTo(s0.flight + INTRO.speed * 0.1);
    expect(s1.orbit).toBe(0);
    const t0 = createFront({ start: "title" });
    const t1 = frontStep(t0, 0.1);
    expect(t1.orbit).toBeCloseTo(INTRO.titleTurn * 0.1);
    expect(t1.flight).toBe(t0.flight);
    expect(frontStep(s0, 0.1, { moving: false }).flight).toBe(s0.flight);
    expect(frontStep(t0, 0.1, { moving: false }).orbit).toBe(0);
  });
  it("a slow frame does not jump the flight or the clock", () => {
    const s = frontStep(createFront({ start: "intro" }), 5);
    expect(s.t).toBe(INTRO.maxStep);
    expect(s.phase).toBe("intro");
  });
  it("a negative frame time does nothing", () => {
    const s0 = createFront({ start: "intro" });
    const s1 = frontStep(s0, -1);
    expect(s1.t).toBe(0);
    expect(s1.flight).toBe(s0.flight);
  });
  it("the game phase does not change", () => {
    const s = createFront({ start: "play" });
    expect(frontStep(s, 1)).toBe(s);
  });
});

describe("keyStarts", () => {
  it("a letter, Space, Enter, or an arrow starts the game", () => {
    for (const code of ["KeyW", "Space", "Enter", "ArrowUp"]) expect(keyStarts({ code })).toBe(true);
  });
  it("a modifier, Tab, the settings key, or a repeat does not", () => {
    for (const code of ["ShiftLeft", "Tab", "KeyO", "Escape"]) expect(keyStarts({ code })).toBe(false);
    expect(keyStarts({ code: "KeyW", repeat: true })).toBe(false);
    expect(keyStarts({ code: "KeyR", ctrlKey: true })).toBe(false);
  });
});

describe("logoOpacity", () => {
  it("fades in during the intro and is full on the title screen", () => {
    expect(logoOpacity({ phase: "intro", t: 0 })).toBe(0);
    expect(logoOpacity({ phase: "intro", t: INTRO.logoDelay + INTRO.logoFade / 2 })).toBeCloseTo(0.5);
    expect(logoOpacity({ phase: "intro", t: 100 })).toBe(1);
    expect(logoOpacity({ phase: "title", t: 0 })).toBe(1);
    expect(logoOpacity({ phase: "play", t: 0 })).toBe(0);
  });
  it("shows at once with reduced motion", () => {
    expect(logoOpacity({ phase: "intro", t: 0 }, { reducedMotion: true })).toBe(1);
  });
});

describe("flight line", () => {
  const square = { points: [[0, 0], [10, 0], [10, 10]], length: 20 };
  it("walks the line and wraps at the end", () => {
    expect(pointAt(square, 5)).toMatchObject({ x: 5, z: 0, dir: [1, 0] });
    expect(pointAt(square, 15)).toMatchObject({ x: 10, z: 5, dir: [0, 1] });
    expect(pointAt(square, 25)).toMatchObject({ x: 5, z: 0 });
  });
  it("picks the longest trail strip", () => {
    const line = flightLine([
      { kind: "street", points: [[0, 0], [1000, 0]] },
      { kind: "trail", id: "a", points: [[0, 0], [10, 0]] },
      { kind: "trail", id: "b", points: [[0, 0], [0, 30]] },
    ]);
    expect(line).toMatchObject({ id: "b", length: 30 });
    expect(flightLine([{ kind: "street", points: [[0, 0], [1, 0]] }])).toBeNull();
  });
  it("the camera is over the ground, to the right, and looks ahead", () => {
    const line = { points: [[0, 0], [100, 0]], length: 100 };
    const pose = flightPose(line, 10, () => 5);
    expect(pose.position[1]).toBe(5 + INTRO.height);
    // Travel to +x (east): the right side is +z (south).
    expect(pose.position[2]).toBe(INTRO.side);
    expect(pose.target[0]).toBeCloseTo(10 + INTRO.lookAhead);
    expect(pose.target[1]).toBe(5 + INTRO.lookHeight);
  });
  it("on the BeltLine Eastside level, the flight follows the Eastside Trail", () => {
    const level = JSON.parse(readFileSync(new URL("../../levels/beltline-eastside/level.json", import.meta.url), "utf8"));
    const line = flightLine(level.strips);
    expect(line.length).toBeGreaterThan(INTRO.seconds * INTRO.speed + INTRO.startAt);
    const pose = flightPose(line, INTRO.startAt);
    const { minX, maxX, minZ, maxZ } = level.bounds;
    expect(pose.position[0]).toBeGreaterThan(minX);
    expect(pose.position[0]).toBeLessThan(maxX);
    expect(pose.position[2]).toBeGreaterThan(minZ);
    expect(pose.position[2]).toBeLessThan(maxZ);
  });
});

describe("frontHeld (the wait for the skater model)", () => {
  it("waits while the model is not ready", () => {
    expect(frontHeld({ waited: 0 })).toBe(true);
    expect(frontHeld({ waited: INTRO.modelWait - 0.01 })).toBe(true);
  });

  it("ends for a ready model, a load error, the capsule skater, and the time limit", () => {
    expect(frontHeld({ loaded: true, waited: 0 })).toBe(false);
    expect(frontHeld({ error: "404", waited: 0 })).toBe(false);
    expect(frontHeld({ capsule: true, waited: 0 })).toBe(false);
    expect(frontHeld({ waited: INTRO.modelWait })).toBe(false);
    expect(frontHeld()).toBe(true);
  });
});

describe("intro crane", () => {
  const line = { points: [[0, 0], [0, 400]], length: 400 };
  const feet = [1, 3, 180];
  const at = (t) => ({ phase: "intro", t, flight: INTRO.startAt + INTRO.speed * t });
  it("finds the skater's distance along the line", () => {
    expect(nearestDistance(line, feet)).toBeCloseTo(180);
    expect(nearestDistance({ points: [[0, 0], [10, 0], [10, 10]], length: 20 }, [12, 0, 4])).toBeCloseTo(14);
  });
  it("opens close on the skater, behind her point on the line, and looks at her", () => {
    const p = introPose(at(0), line, 180, feet);
    [0, INTRO.titleHeight, 180 - INTRO.titleRadius].forEach((v, i) => expect(p.position[i]).toBeCloseTo(v));
    expect(p.target).toEqual([feet[0], feet[1] + INTRO.titleLook, feet[2]]);
  });
  it("rises to the flight height by INTRO.reveal, then pulls back and keeps her ahead", () => {
    const mid = introPose(at(INTRO.reveal / 2), line, 180, feet);
    expect(mid.position[1]).toBeGreaterThan(INTRO.titleHeight);
    expect(mid.position[1]).toBeLessThan(INTRO.height);
    for (const t of [INTRO.reveal, INTRO.seconds]) {
      const p = introPose(at(t), line, 180, feet);
      expect(p.position[1]).toBeCloseTo(INTRO.height);
      expect(p.position[2]).toBeCloseTo(180 - INTRO.titleRadius - INTRO.speed * t);
      expect(p.target[2]).toBeCloseTo(180 + INTRO.lookAhead);
      // The skater is between the camera and the look point.
      expect(p.position[2]).toBeLessThan(feet[2]);
    }
  });
  it("holds still when motion stops (reduced motion turned on mid-intro)", () => {
    let state = createFront({ start: "intro" });
    state = frontStep(state, 1);
    const before = introPose(state, line, 180, feet);
    for (let i = 0; i < 20; i += 1) state = frontStep(state, 0.2, { moving: false });
    expect(state.t).toBeGreaterThan(4);
    expect(introPose(state, line, 180, feet)).toEqual(before);
  });
  it("without the skater, the intro is the plain flight", () => {
    expect(introPose(at(1), line, NaN, null)).toEqual(flightPose(line, at(1).flight));
  });
  it("on the BeltLine Eastside level, the pull-back stays on the trail", () => {
    const level = JSON.parse(readFileSync(new URL("../../levels/beltline-eastside/level.json", import.meta.url), "utf8"));
    const trail = flightLine(level.strips);
    const anchor = nearestDistance(trail, level.spawn.position);
    expect(anchor - INTRO.titleRadius - INTRO.speed * INTRO.seconds).toBeGreaterThan(0);
  });
});

describe("titlePose", () => {
  it("keeps the camera at the title distance and looks at the skater", () => {
    for (const orbit of [0, 1, 3]) {
      const p = titlePose([10, 2, -5], 0.4, orbit);
      expect(Math.hypot(p.position[0] - 10, p.position[2] + 5)).toBeCloseTo(INTRO.titleRadius);
      expect(p.position[1]).toBe(2 + INTRO.titleHeight);
      expect(p.target).toEqual([10, 2 + INTRO.titleLook, -5]);
    }
  });
  it("starts in front of the skater", () => {
    const yaw = 1.2;
    const p = titlePose([0, 0, 0], yaw, 0);
    const forward = [Math.cos(yaw), -Math.sin(yaw)];
    expect(p.position[0] * forward[0] + p.position[2] * forward[1]).toBeGreaterThan(0);
  });
});
