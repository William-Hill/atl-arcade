import { describe, expect, it } from "vitest";
import { createLevelEnv } from "../../level/ground.js";
import { GREYBOX } from "../../level/greybox.js";
import { SKATE } from "./constants.js";
import { createSkateState, FLAT_GROUND, stepSkate } from "./controller.js";
import { createSkater, createSkaterEnv, stepSkater } from "./skater.js";

// #472: the two jump windows, measured tick for tick at 60 Hz.
//
// Coyote time (SKATE.coyoteTime, 0.12 s): a jump press after a roll off an
// edge. Tick 0 is the first air tick (the leave tick). A press on tick 1 to 8
// jumps. A press on tick 9 does not. The check on tick n reads the air time
// before the step adds to it: (n - 1) / 60 s. 7 / 60 s is less than 0.12 s
// and 8 / 60 s is not. Thus the last accepted press is 133 ms after the
// first air tick.
//
// Jump buffer (SKATE.jumpBuffer, 0.1 s): a jump press before a landing. The
// press tick sets the buffer. Each later tick removes 1 / 60 s. The jump is
// on the first ground tick after the landing tick. A press 0 to 5 ticks
// before the landing tick jumps: 17 ms to 100 ms before the jump tick. A
// press 6 ticks before does not.
// The limit of 100 ms is exact only because 0.1 - 6 / 60 is 2e-17 in binary
// floating point, not 0. A different value of the constant on a multiple of
// 1 / 60 s can put its last tick in or out. The tests of a changed window
// below do not use a value on that limit.

const DT = 1 / 60;
const TICKS = (seconds) => Math.round(seconds * 60);

// A high curb: the ground is 3 m high for x < 5 and 0 after. The fall is
// 33 ticks, thus a press in these tests is never in the landing buffer.
const curb = { sampleGround: (x) => ({ height: x < 5 ? 3 : 0, normal: [0, 1, 0], id: x < 5 ? "curb" : "street" }) };

// Rolls off the curb. `presses` lists the ticks, counted from the leave tick,
// with the jump button down. Returns the jump and landing ticks.
function offCurb(presses, k = SKATE) {
  let s = createSkateState({ position: [3, 3, 0] });
  s.speed = 5;
  let leave = -1;
  const out = { jumps: [], lands: [], airFrom: [] };
  for (let i = 0; i < 200; i += 1) {
    const n = leave < 0 ? -1 : i - leave;
    const prev = s;
    s = stepSkate(s, { jump: presses.includes(n) }, DT, curb, k);
    if (leave < 0 && prev.state === "rolling" && s.state === "air") {
      leave = i;
      out.airFrom.push(s.airFrom);
    }
    if (leave < 0) continue;
    if (s.justJumped) out.jumps.push(i - leave);
    if (s.justLanded) out.lands.push(i - leave);
  }
  return out;
}

// A hop on flat ground at tick 1. `presses` lists the ticks before the
// landing tick with the jump button down (0 is the landing tick).
function hopAndPress(presses, k = SKATE) {
  const run = (down) => {
    let s = createSkateState();
    s.speed = 5;
    const out = { jumps: [], lands: [] };
    for (let i = 1; i <= 140; i += 1) {
      s = stepSkate(s, { jump: i === 1 || down(i) }, DT, FLAT_GROUND, k);
      if (s.justJumped) out.jumps.push(i);
      if (s.justLanded) out.lands.push(i);
    }
    return out;
  };
  const land = run(() => false).lands[0];
  const out = run((i) => presses.includes(land - i));
  return { land, jumps: out.jumps.map((t) => t - land), lands: out.lands.map((t) => t - land) };
}

describe("coyote time, tick for tick (#472)", () => {
  const last = TICKS(SKATE.coyoteTime) + 1;

  it("has a nominal window of 0.12 s", () => {
    expect(SKATE.coyoteTime).toBe(0.12);
    expect(last).toBe(8);
  });

  it("names the air after a roll off the curb an edge air", () => {
    expect(offCurb([]).airFrom).toEqual(["edge"]);
  });

  it("accepts a press on each tick from 1 to 8 after the leave tick", () => {
    for (let n = 1; n <= last; n += 1) expect(offCurb([n]).jumps, `tick ${n}`).toEqual([n]);
  });

  it("refuses a press on tick 9 and later", () => {
    for (const n of [last + 1, last + 2, last + 6, 20]) expect(offCurb([n]).jumps, `tick ${n}`).toEqual([]);
  });

  it("gives one jump for each roll off: a second and a third press do nothing", () => {
    expect(offCurb([2, 4, 6]).jumps).toEqual([2]);
    expect(offCurb([1, 3, 5, 7, 8]).jumps).toEqual([1]);
  });

  it("gives one jump for a held button", () => {
    const held = Array.from({ length: 60 }, (_, i) => i + 1);
    const out = offCurb(held);
    expect(out.jumps[0]).toBe(1);
    // The held button is not a new press at the landing.
    expect(out.jumps).toHaveLength(1);
  });

  it("jumps at the full jump speed, with no fall speed kept", () => {
    let s = createSkateState({ position: [3, 3, 0] });
    s.speed = 5;
    while (s.state !== "air") s = stepSkate(s, {}, DT, curb);
    for (let i = 0; i < 6; i += 1) s = stepSkate(s, {}, DT, curb);
    expect(s.velocity[1]).toBeLessThan(-1.5);
    s = stepSkate(s, { jump: true }, DT, curb);
    expect(s.justJumped).toBe(true);
    expect(s.airFrom).toBe("jump");
    expect(s.velocity[1]).toBeCloseTo(SKATE.jumpSpeed - SKATE.gravity * DT, 9);
  });

  it("does not open after a jump, only after a roll off an edge", () => {
    const out = hopAndPress([20, 22, 24]);
    expect(out.jumps).toEqual([1 - out.land]);
  });

  it("follows the constant: a window of 0.2 s accepts tick 12 and refuses tick 14", () => {
    const k = { ...SKATE, coyoteTime: 0.2 };
    expect(offCurb([12], k).jumps).toEqual([12]);
    expect(offCurb([14], k).jumps).toEqual([]);
  });
});

describe("landing jump buffer, tick for tick (#472)", () => {
  const last = TICKS(SKATE.jumpBuffer) - 1;

  it("has a nominal window of 0.1 s", () => {
    expect(SKATE.jumpBuffer).toBe(0.1);
    expect(last).toBe(5);
  });

  it("accepts a press 0 to 5 ticks before the landing tick, and jumps on the next tick", () => {
    for (let n = 0; n <= last; n += 1) expect(hopAndPress([n]).jumps.slice(1), `${n} ticks before`).toEqual([1]);
  });

  it("refuses a press 6 ticks or more before the landing tick", () => {
    for (const n of [last + 1, last + 2, 10, 15]) expect(hopAndPress([n]).jumps.slice(1), `${n} ticks before`).toEqual([]);
  });

  it("gives one jump for one press: the buffer is empty after the jump", () => {
    const out = hopAndPress([3]);
    expect(out.jumps.slice(1)).toEqual([1]);
    // The second hop lands, and no third jump comes from the one press.
    expect(out.lands).toHaveLength(2);
    expect(out.jumps).toHaveLength(2);
  });

  it("gives one jump for a button held through the landing", () => {
    const held = Array.from({ length: 40 }, (_, i) => 3 - i);
    const out = hopAndPress(held);
    expect(out.jumps.slice(1)).toEqual([1]);
    expect(out.lands).toHaveLength(2);
  });

  it("gives one jump for two presses in the window", () => {
    expect(hopAndPress([4, 2]).jumps.slice(1)).toEqual([1]);
  });

  it("does not keep an expired press for a later landing", () => {
    // The press 10 ticks before the first landing is gone. No jump comes on a later tick.
    const out = hopAndPress([10]);
    expect(out.jumps).toHaveLength(1);
    expect(out.lands).toHaveLength(1);
  });

  it("follows the constant: a window of 0.2 s accepts a press 11 ticks before and refuses 13", () => {
    const k = { ...SKATE, jumpBuffer: 0.2 };
    expect(hopAndPress([11], k).jumps.slice(1)).toEqual([1]);
    expect(hopAndPress([13], k).jumps.slice(1)).toEqual([]);
  });
});

describe("the two windows through the skater step (#472)", () => {
  // The deck of the greybox, 3 m high. The skater rolls west off its edge.
  const level = GREYBOX;
  const env = createLevelEnv(level);
  const skaterEnv = createSkaterEnv(level, env.grindables);
  const START = [31, 3, 5.5];

  function ride(pressAt) {
    let s = createSkater(level, { position: START, yaw: Math.PI });
    s.speed = 6;
    let leave = -1;
    const jumps = [];
    for (let i = 0; i < 200; i += 1) {
      const n = leave < 0 ? -1 : i - leave;
      const prev = s;
      s = stepSkater(s, { jump: pressAt(n, s) }, DT, env, skaterEnv);
      if (leave < 0 && prev.state === "rolling" && s.state === "air") leave = i;
      else if (leave >= 0 && s.justJumped) jumps.push(i - leave);
    }
    return { leave, jumps };
  }

  it("rolls off the deck edge", () => {
    expect(env.sampleGround(START[0], START[2]).height).toBeGreaterThan(2);
    expect(ride(() => false).leave).toBeGreaterThan(0);
  });

  it("keeps the coyote limits", () => {
    expect(ride((n) => n === 8).jumps).toEqual([8]);
    expect(ride((n) => n === 9).jumps).toEqual([]);
    expect(ride((n) => n === 2 || n === 5).jumps).toEqual([2]);
  });
});
