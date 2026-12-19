import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createLevelEnv } from "../level/ground.js";
import { REPLAY_LEVEL, replayCase } from "../playtest/replay-cases.js";
import { PHASES, createPhaseCost, phaseSummary } from "./phase-cost.js";
import { createReplayWorld, runReplay } from "./replay.js";

describe("phase cost (#496)", () => {
  it("adds the time since the last call to the phase of a mark", () => {
    let t = 0;
    const probe = createPhaseCost(() => t);
    probe.begin();
    t = 2;
    probe.mark("proximity");
    t = 5;
    probe.mark("decide");
    t = 6;
    probe.mark("proximity");
    t = 10;
    probe.begin();
    t = 11;
    probe.mark("move");
    expect(probe.rows()).toEqual([
      { decide: 3, proximity: 3, move: 0, other: 0 },
      { decide: 0, proximity: 0, move: 1, other: 0 },
    ]);
  });

  it("gives the mean and the 95th percentile of each phase and of the sum", () => {
    const rows = Array.from({ length: 101 }, (_, i) => ({ decide: i, proximity: 1, move: 2, other: 0 }));
    const s = phaseSummary(rows, 1);
    expect(s.decide.mean).toBeCloseTo(50.5);
    expect(s.decide.p95).toBe(95);
    expect(s.proximity).toEqual({ mean: 1, p95: 1 });
    expect(s.sum.mean).toBeCloseTo(53.5);
    expect(phaseSummary([]).sum).toEqual({ mean: 0, p95: 0 });
  });

  it("does not change a replay, and gets time in each phase of the two systems", () => {
    const level = JSON.parse(readFileSync(resolve(import.meta.dirname, `../../levels/${REPLAY_LEVEL}/level.json`), "utf8"));
    const c = replayCase(level, createLevelEnv(level), "ponce");
    const world = createReplayWorld(level, { seed: 1, parts: { traffic: false } });
    const script = [{ frames: 240, input: c.script[0].input }];
    const plain = runReplay(world, { script, start: c.start });
    // A clock that counts its reads: each mark adds 1 to its phase.
    let reads = 0;
    const probes = { crowd: createPhaseCost(() => (reads += 1)), peds: createPhaseCost(() => (reads += 1)) };
    const timed = runReplay(world, { script, start: c.start, probes });
    expect(timed.record.digest).toEqual(plain.record.digest);
    for (const probe of Object.values(probes)) {
      expect(probe.rows().length).toBe(240);
      const s = phaseSummary(probe.rows());
      for (const phase of PHASES) expect(s[phase].mean, phase).toBeGreaterThan(0);
    }
  });
});
