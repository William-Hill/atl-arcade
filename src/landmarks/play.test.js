import { describe, expect, it } from "vitest";
import { CLAIM_PREFIX, FREE_RUN_HINT, LINE_RESTART, goalLine, grindProgress, landmarkStepArgs, withClaimScore, withGapGoal } from "./play.js";
import { createLandmarks, landmarkView, markSpot, prepareLandmarks, spotState, stepLandmarks } from "../sim/landmarks.js";
import { GREYBOX } from "../level/greybox.js";
import { comboMove } from "../sim/skate/combo.js";
import { createRun, stepRun } from "../sim/skate/run.js";
import { goalsFor } from "../level/goals.js";
import { computeResults, createGoals, goalsJson, stepGoals } from "../sim/skate/goals.js";

const DT = 1 / 60;
const DATA = {
  v: 1,
  level: "test-level",
  spots: [
    { id: "bridge", kind: "bridge", name: "Trail Bridge", at: [300, 0], find: { r: 20 }, short: "A bridge of 1910.", challenge: { type: "gap", tier: "typical", hint: "Hop the bridge", zone: { x: 300, z: 0, r: 8 }, goal: "gap-bridge" } },
    { id: "art", kind: "art", name: "Trail Art", at: [600, 0], find: { r: 14 }, short: "A piece of trail art.", challenge: { type: "line", tier: "typical", hint: "Ride the 3 rings in order in 14 s", checkpoints: [[600, 0], [630, 0], [660, 0]], seconds: 14 } },
    { id: "district", kind: "edge", name: "Old District", at: [900, 0], find: { r: 20 }, short: "A district east of here." },
  ],
};
const fresh = () => createLandmarks(prepareLandmarks(DATA), { level: DATA.level });
const DEF = { time: 150, goals: [{ id: "score", type: "score", target: 100, label: "Score" }, { id: "gap-bridge", type: "gap", label: "Bridge Hop", zone: { x: 300, z: 0, r: 8 } }], medals: { bronze: 2500, silver: 6000, gold: 12000 } };
// A run of src/sim/skate/run.js, as far as landmarkObs reads it.
const runAt = (x, z, skater = {}) => ({ skater: { position: [x, 0, z], state: "rolling", grind: null, ...skater }, moves: [], banked: 0 });

describe("when a landmark step runs", () => {
  it("is active from the first tick of a timed run until the run ends", () => {
    const g = createGoals(DEF);
    expect(landmarkStepArgs(runAt(0, 0), { timed: true, goals: g }).active).toBe(true);
    expect(landmarkStepArgs(runAt(0, 0), { timed: true, goals: { ...g, ended: true } }).active).toBe(false);
    expect(landmarkStepArgs(runAt(0, 0), { timed: true, goals: g }).obs.teleported).toBe(false);
  });

  it("marks the first tick after Travel here", () => {
    expect(landmarkStepArgs(runAt(0, 0), { timed: true, goals: createGoals(DEF), teleported: true }).obs.teleported).toBe(true);
  });

  it("finds a spot in a free run and claims none", () => {
    let s = fresh();
    // 30 ticks in the air in the gap zone, then a landing: a claim in a timed run.
    for (let i = 0; i < 30; i += 1) {
      const a = landmarkStepArgs(runAt(300, 0, { state: "air" }), { timed: false });
      s = stepLandmarks(s, a.obs, DT, { active: a.active });
    }
    const a = landmarkStepArgs(runAt(300, 0, { justLanded: true }), { timed: false });
    s = stepLandmarks(s, a.obs, DT, { active: a.active });
    expect(spotState(s, "bridge")).toBe("found");
    expect(s.run.claimed).toEqual([]);
  });

  it("claims the same hop in a timed run", () => {
    let s = fresh();
    const g = createGoals(DEF);
    for (let i = 0; i < 30; i += 1) {
      const a = landmarkStepArgs(runAt(300, 0, { state: "air" }), { timed: true, goals: g });
      s = stepLandmarks(s, a.obs, DT, { active: a.active });
    }
    const a = landmarkStepArgs(runAt(300, 0, { justLanded: true }), { timed: true, goals: g });
    s = stepLandmarks(s, a.obs, DT, { active: a.active });
    expect(spotState(s, "bridge")).toBe("claimed");
    expect(s.events.claimed[0].goal).toBe("gap-bridge");
  });
});

describe("a gap claim at the zone of a gap goal", () => {
  it("marks the goal in this run, once", () => {
    const g = createGoals(DEF);
    const marked = withGapGoal(g, "gap-bridge", DEF);
    expect(marked.gaps).toEqual(["gap-bridge"]);
    expect(marked.justCleared).toEqual(["gap-bridge"]);
    expect(withGapGoal(marked, "gap-bridge", DEF)).toBe(marked);
  });

  it("changes nothing for no goal, an unknown goal, a goal of another type, or a run that ended", () => {
    const g = createGoals(DEF);
    expect(withGapGoal(g, null, DEF)).toBe(g);
    expect(withGapGoal(g, "gap-other", DEF)).toBe(g);
    expect(withGapGoal(g, "score", DEF)).toBe(g);
    expect(withGapGoal({ ...g, ended: true }, "gap-bridge", DEF)).toEqual({ ...g, ended: true });
    expect(withGapGoal(null, "gap-bridge", DEF)).toBeNull();
  });
});

describe("one score for claims, goals and medals (#263)", () => {
  const def = goalsFor("beltline-eastside");
  const run = { ...runAt(0, 0), combo: { score: 5800, best: 900, pending: 120, multiplier: 3 } };

  it("credits the final tick exactly once without changing best, pending or multiplier", () => {
    const paid = withClaimScore(run, 200);
    expect(withClaimScore(paid, 200)).toBe(paid);
    expect(paid.combo).toEqual({ ...run.combo, score: 6000 });
    expect(paid.banked).toBe(0);
    const g = stepGoals(createGoals(def), paid, def, def.time);
    const json = goalsJson(g, def);
    expect(json).toMatchObject({ ended: true, score: 6000, bestCombo: 900 });
    const result = computeResults(json, def);
    expect(result).toMatchObject({ score: 6000, medal: "silver", next: { medal: "gold", score: 12000 }, completed: 1 });
    expect(result.goals.find(g => g.id === "score")).toMatchObject({ value: 6000, done: true });
  });

  it("keeps the fact card and overtime bank separate from a simultaneous claim", () => {
    const position = [0, 0, 0];
    const start = createRun(GREYBOX, { position, cards: [{ id: "card", position }] });
    const link = comboMove(start.combo, { move: "air", name: "Hop", points: 50 });
    const open = { ...start, combo: { ...link, score: 5500, window: DT / 2 } };
    const overtime = stepGoals(createGoals(def), open, def, def.time);
    expect(overtime.ended).toBe(false);
    const paid = withClaimScore(stepRun(open, {}, DT), 200);
    expect(paid).toMatchObject({ banked: 50, factsCollected: ["card"], combo: { score: 6000, best: 50 } });
    const end = stepGoals(overtime, paid, def, DT);
    expect(end).toMatchObject({ ended: true, score: 6000, best: 50 });
    expect(computeResults(goalsJson(end, def), def).medal).toBe("silver");
    expect(withClaimScore(paid, 0).combo.score).toBe(5800);
  });

  it("replaces the contribution after another bank or a progress reset", () => {
    const first = withClaimScore(run, 800);
    const bank = { ...first, combo: { ...first.combo, score: first.combo.score + 50 } };
    const capped = withClaimScore(bank, 1000);
    expect(capped.combo.score).toBe(6850);
    expect(withClaimScore(capped, 0).combo.score).toBe(5850);
    expect(run.combo.score).toBe(5800);
  });
});

describe("AC-3: the HUD goal line", () => {
  it("is empty when no claim spot is Found", () => {
    expect(goalLine(landmarkView(fresh()), [0, 0, 0])).toBeNull();
    // An edge marker has no challenge: no line.
    expect(goalLine(landmarkView(markSpot(fresh(), "district", "found")), [900, 0, 0])).toBeNull();
  });

  it("shows the challenge of the nearest Found spot", () => {
    let s = markSpot(fresh(), "bridge", "found");
    s = markSpot(s, "art", "found");
    expect(goalLine(landmarkView(s), [310, 0, 0])).toEqual({ id: "bridge", text: `${CLAIM_PREFIX}hop the bridge`, active: false });
    expect(goalLine(landmarkView(s), [590, 0, 0])).toEqual({ id: "art", text: "Claim it: ride the 3 rings in order in 14 s", active: false });
  });

  it("drops the line of a spot when it is Claimed", () => {
    const s = markSpot(markSpot(fresh(), "bridge", "found"), "bridge", "claimed");
    expect(goalLine(landmarkView(s), [300, 0, 0])).toBeNull();
  });

  it("shows the next ring and the time left of a line in progress, and never the word bail", () => {
    let s = markSpot(fresh(), "art", "found");
    const at = (x) => ({ position: [x, 0, 0], airborne: false, landed: false, bailed: false, teleported: false, grind: null, linked: false, banked: 0 });
    s = stepLandmarks(s, at(600), DT);
    for (let i = 0; i < 90; i += 1) s = stepLandmarks(s, at(610), DT);
    const line = goalLine(landmarkView(s), [610, 0, 0]);
    expect(line.text).toBe("Ring 2 of 3: 13 s left");
    // A bail resets the attempt: the line is the hint again.
    s = stepLandmarks(s, { ...at(612), bailed: true }, DT);
    const after = goalLine(landmarkView(s), [612, 0, 0]);
    expect(after.text).toBe("Claim it: ride the 3 rings in order in 14 s");
    for (const t of [line.text, after.text, FREE_RUN_HINT]) expect(t.toLowerCase()).not.toContain("bail");
  });

  it("says the line restarted when the skater rides back into ring 1 (#269), for 2 s", () => {
    let s = markSpot(fresh(), "art", "found");
    const at = (x) => ({ position: [x, 0, 0], airborne: false, landed: false, bailed: false, teleported: false, grind: null, linked: false, banked: 0 });
    s = stepLandmarks(s, at(600), DT);
    for (let i = 0; i < 90; i += 1) s = stepLandmarks(s, at(610), DT);
    expect(goalLine(landmarkView(s), [610, 0, 0]).text).toBe("Ring 2 of 3: 13 s left");
    s = stepLandmarks(s, at(600), DT);
    expect(goalLine(landmarkView(s), [600, 0, 0]).text).toBe(`${LINE_RESTART}\nRing 2 of 3: 14 s left`);
    for (let i = 0; i < 60; i += 1) s = stepLandmarks(s, at(610), DT);
    expect(goalLine(landmarkView(s), [610, 0, 0]).text).toBe(`${LINE_RESTART}\nRing 2 of 3: 13 s left`);
    for (let i = 0; i < 61; i += 1) s = stepLandmarks(s, at(610), DT);
    expect(goalLine(landmarkView(s), [610, 0, 0]).text).toBe("Ring 2 of 3: 12 s left");
    expect(LINE_RESTART.length).toBeLessThanOrEqual(20);
  });

  it("asks for a timed run in a free run", () => {
    const s = markSpot(fresh(), "bridge", "found");
    expect(goalLine(landmarkView(s), [300, 0, 0], { timed: false })).toEqual({ id: "bridge", text: FREE_RUN_HINT, active: false });
  });
});

describe("a tour step (#260)", () => {
  it("is active with no goal list, and claims", () => {
    const a = landmarkStepArgs(runAt(0, 0), { tour: true });
    expect(a.active).toBe(true);
    expect(a.obs.teleported).toBe(false);
    expect(landmarkStepArgs(runAt(0, 0), { tour: true, teleported: true }).obs.teleported).toBe(true);
    let s = fresh();
    for (let i = 0; i < 30; i += 1) {
      const step = landmarkStepArgs(runAt(300, 0, { state: "air" }), { tour: true });
      s = stepLandmarks(s, step.obs, DT, { active: step.active });
    }
    const land = landmarkStepArgs(runAt(300, 0, { justLanded: true }), { tour: true });
    s = stepLandmarks(s, land.obs, DT, { active: land.active });
    expect(spotState(s, "bridge")).toBe("claimed");
  });
});

// #264: the goal line follows the challenge the skater does now, not the
// nearest Found spot.
describe("#264: the goal line follows the challenge in progress", () => {
  const CURB = "ledge:curb:test";
  const data = {
    ...DATA,
    spots: [
      ...DATA.spots,
      { id: "curb", kind: "bridge", name: "Curb Bridge", at: [330, 40], find: { r: 20 }, short: "A curb.", challenge: { type: "grind", tier: "typical", hint: "Grind the curb below the bridge for 15 m", feature: CURB, zone: { x: 330, z: 40, r: 15 }, meters: 15 } },
    ],
  };
  const start = () => {
    let s = createLandmarks(prepareLandmarks(data), { level: data.level });
    s = markSpot(s, "bridge", "found");
    return markSpot(s, "curb", "found");
  };
  const obs = (x, z, grind = null) => ({ position: [x, 0, z], airborne: false, landed: false, bailed: false, teleported: false, grind, linked: false, banked: 0 });

  it("shows the grind and its meters while the skater grinds the curb, even nearer to another spot", () => {
    let s = start();
    // At (305, 25) the bridge zone (300, 0) is nearer than the curb zone (330, 40).
    expect(goalLine(landmarkView(s), [305, 0, 25]).id).toBe("bridge");
    s = stepLandmarks(s, obs(318, 32, { id: CURB, s: 0 }), DT);
    s = stepLandmarks(s, obs(305, 25, { id: CURB, s: 6.4 }), DT);
    expect(goalLine(landmarkView(s), [305, 0, 25])).toEqual({ id: "curb", text: `${CLAIM_PREFIX}grind the curb below the bridge for 15 m\nGrind 6 of 15 m`, active: true });
    // Off the curb, the line goes back to the nearest spot.
    s = stepLandmarks(s, obs(305, 25), DT);
    expect(goalLine(landmarkView(s), [305, 0, 25])).toMatchObject({ id: "bridge", active: false });
  });

  it("writes the meters as a whole number, at most the goal", () => {
    expect(grindProgress(0, 15)).toBe("Grind 0 of 15 m");
    expect(grindProgress(14.99, 15)).toBe("Grind 14 of 15 m");
    expect(grindProgress(22, 15)).toBe("Grind 15 of 15 m");
  });

  it("does not show the meters in a free run", () => {
    let s = start();
    s = stepLandmarks(s, obs(330, 40, { id: CURB, s: 0 }), DT);
    s = stepLandmarks(s, obs(330, 40, { id: CURB, s: 3 }), DT);
    expect(goalLine(landmarkView(s), [330, 0, 40], { timed: false })).toEqual({ id: "curb", text: FREE_RUN_HINT, active: false });
  });
});
