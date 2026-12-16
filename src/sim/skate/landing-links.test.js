import { describe, expect, it } from "vitest";
import { judge } from "../../audio/beat-math.js";
import { bodyFor, skateFor } from "./body.js";
import { createRun, runScriptOnRun } from "./run.js";
import { straightGrindable } from "./trick-rig.js";

// A flat version of the practice line. Set the tap relative to each body's
// actual touchdown, without letting the controller see future input.
describe.each(["nia", "marcus"])("%s rail exit and rollout", skater => {
  const skaterEnv = {
    skater, tricks: true, skate: skateFor(bodyFor(skater)),
    grindables: [straightGrindable("rail:practice", 8, 18)],
  };
  // Put the touchdown on a beat so a lost bonus is observable.
  const beat = { bpm: 100, judge: t => judge(t - 0.1) };
  function ride(press = 0, input = {}, hold = 1) {
    const script = Array.from({ length: 330 }, (_, i) => {
      const t = i + 1;
      return { frames: 1, input: {
        push: t <= 115, grind: t > 80 && t <= 115, jump: t === 116,
        ...(t >= press && t < press + hold ? input : {}),
      } };
    });
    const { states, run } = runScriptOnRun(createRun(null), script, { skaterEnv, beat, trace: true });
    const land = states.find(r => r.skater.justLanded);
    return { land, moves: states.flatMap(r => r.moves), combo: run.combo, stats: run.skater.stats };
  }

  it("scores the last valid grab once and keeps a released late grab void", () => {
    const { tick } = ride().land;
    const tap = { style1: true, flick: { style1: "l" } };
    const valid = ride(tick - 6, tap);
    const late = ride(tick - 5, tap);
    expect(valid.land.skater.landing.grab.id).toBe("japan");
    expect(late.land.skater.landing.voided.id).toBe("japan");
    expect(valid.moves.map(m => m.name)).toEqual(["Rail Grind", "Japan Grab"]);
    expect(late.moves.map(m => m.name)).toEqual(["Rail Grind", "Hop"]);
    expect(valid.moves[1].earned).toBeGreaterThan(late.moves[1].earned);
    expect(valid.moves[1].offsetMs).toBe(late.moves[1].offsetMs);
  });

  it("resolves a neutral press at contact as a dance and judges its end", () => {
    const { tick } = ride().land;
    const tap = { style1: true };
    const linked = ride(tick, tap);
    expect(linked.moves.map(m => m.move)).toEqual(["grind", "air", "style"]);
    expect(linked.moves[1].tick).toBe(tick);
    expect(linked.moves[2].tick).toBe(tick + 4 + 72);
    expect(linked.moves[2].offsetMs).toBeCloseTo(beat.judge((tick + 76) / 60).offsetMs, 6);
    expect(linked.stats).toMatchObject({ snaps: 1, falls: 0, styles: 1 });
    expect(linked).toEqual(ride(tick, tap));
  });

  it("keeps the combo on a stumble while reducing speed and withholding the bonus", () => {
    const { tick } = ride().land;
    const tap = { style1: true };
    const clean = ride(tick - 12, tap, 11);
    const held = ride(tick - 12, tap, 13);
    expect(clean.land.skater.landing.result).toBe("clean");
    expect(held.land.skater.landing.result).toBe("stumble");
    expect(held.land.skater.speed).toBeCloseTo(clean.land.skater.speed * 0.7, 8);
    expect(held.land.combo.links).toHaveLength(2);
    expect(clean.moves[1].onBeat).toBe(true);
    expect(held.moves[1]).toMatchObject({ onBeat: false, landing: "stumble" });
    expect(held.moves[1].earned).toBeLessThan(clean.moves[1].earned);
    expect(held.stats.falls).toBe(0);
  });
});
