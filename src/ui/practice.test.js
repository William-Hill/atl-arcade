import { describe, expect, it } from "vitest";
import { createBindings } from "../input/bindings.js";
import { GREYBOX } from "../level/greybox.js";
import { createGroundSampler } from "../level/ground.js";
import { bodyFor, skateFor } from "../sim/skate/body.js";
import { createSkaterEnv } from "../sim/skate/skater.js";
import { createRun, stepRun } from "../sim/skate/run.js";
import { PRACTICE_RAIL, PRACTICE_START, practicePrompt, startPractice, stepPractice } from "./practice.js";

const env = { sampleGround: createGroundSampler(GREYBOX), bounds: GREYBOX.bounds, spawn: GREYBOX.spawn };
const park = createSkaterEnv(GREYBOX);
const rail = park.grindables.find((item) => item.id === PRACTICE_RAIL);

function skateLine({ skater = "nia", grind = true, jump = true, dance = true } = {}) {
  const skate = { ...park, skater, skate: skateFor(bodyFor(skater)), tricks: { oneButton: false, relaxed: false } };
  let run = createRun(GREYBOX, PRACTICE_START);
  let lesson = startPractice();
  const steps = { push: 0 };
  let firstPush = null;
  let moving = null;
  for (let tick = 1; tick <= 320; tick++) {
    const input = {
      push: tick <= 115,
      grind: grind && tick > 80 && tick <= 115,
      jump: jump && tick === 116,
      style1: dance && tick === 166,
    };
    run = stepRun(run, input, 1 / 60, env, skate);
    if (run.skater.pushing) firstPush ??= run.tick;
    if (run.skater.speed > 0) moving ??= run.tick;
    lesson = stepPractice(lesson, run.skater, run.combo, rail);
    steps[lesson.step] ??= tick;
  }
  return { steps, lesson, run, firstPush, moving };
}

describe("guided practice rail", () => {
  it.each([["nia", 88], ["marcus", 89]])("tracks %s from the first push through the bank", (skater, snap) => {
    const { steps, lesson, run, firstPush, moving } = skateLine({ skater });
    expect(firstPush).toBe(1);
    expect(moving).toBe(4);
    expect(steps.jump).toBe(snap);
    expect(Object.keys(steps)).toEqual(["push", "grind", "jump", "land", "dance", "linked", "done"]);
    expect(steps.land).toBe(116);
    expect(steps.dance).toBeGreaterThan(steps.land);
    expect(steps.linked).toBeGreaterThan(166);
    expect(run.combo.score).toBeGreaterThan(0);
    expect(lesson).toEqual({ step: "done", links: 3, points: run.combo.score });
  });

  it.each(["grind", "jump", "dance"])("offers a retry for a missed %s", (move) => {
    expect(skateLine({ [move]: false }).lesson.step).toBe("retry");
  });

  it("requires a jump exit and the dance in the same combo", () => {
    expect(stepPractice({ step: "jump" }, { justExited: true, exitReason: "end" }, {}, rail).step).toBe("retry");
    const links = ["grind", "air", "manual"].map((move) => ({ move }));
    expect(stepPractice({ step: "dance", first: 0 }, {}, { active: true, links }, rail).step).toBe("retry");
    expect(stepPractice({ step: "linked" }, { justFell: true }, { active: false, lastBanked: 10 }, rail).step).toBe("retry");
  });

  it("uses remapped jump and grind labels and the one-button action", () => {
    const bindings = createBindings({ keyboard: { grind: ["KeyG"], jump: ["KeyJ"] } });
    const cue = (step, kind, oneButton = false) => practicePrompt({ step }, kind, bindings, { oneButton });
    expect(cue("grind", "keyboard").icons[0].label).toBe("G");
    expect(cue("grind", "keyboard").hint).toContain("J");
    expect(cue("jump", "gamepad").icons[0].label).toBe("A");
    expect(cue("grind", "gamepad").icons[0].label).toBe("RT");
    expect(cue("grind", "touch", true).icons[0].label).toBe("TRICK");
    expect(cue("jump", "touch", true).hint).toContain("TRICK");
  });
});
