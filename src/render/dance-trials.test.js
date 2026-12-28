import { describe, expect, it } from "vitest";
import { danceTrials, jamPhrase } from "./dance-trials.js";

describe("optional dance trials", () => {
  it("keeps the shared source array and unrelated moves intact", () => {
    const animations = Object.freeze(["coast", "dance_spin", "dance_swagsurf", "dance_jamstep"]
      .map(name => Object.freeze({ name })));
    const model = { name:"marcus", animations };
    for (const flag of [null, "0", "unknown", "jamgroove"]) {
      const clips = danceTrials(model, flag);
      expect(clips).toHaveLength(animations.length);
      for (const [i, original] of animations.entries()) expect(clips[i]).toBe(original);
    }
  });

  it.each([false,true])("closes the two-beat transfer with trailing hands (step %s)", step => {
    const at = beat => jamPhrase(beat,step);
    expect(at(0).shift).toBe(-1);
    expect(at(1).shift).toBe(1);
    expect(at(2).shift).toBe(-1);
    expect(at(0.5).dip).toBeCloseTo(0);
    expect(at(0).reach).toBeCloseTo(at(2).reach);
    expect(at(0.05).reach).toBeLessThan(at(0).reach);
    expect(at(1.05).reach).toBeGreaterThan(at(1).reach);
  });
});
