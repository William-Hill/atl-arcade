import { describe, expect, it } from "vitest";
import { createScriptPlayer, startFault } from "./scripted.js";

describe("script player", () => {
  it("plays each entry for its frame count, then ends", () => {
    const p = createScriptPlayer([
      { frames: 2, input: { push: true } },
      { frames: 1, input: { jump: true } },
    ]);
    expect(p.total).toBe(3);
    expect(p.next()).toEqual({ push: true });
    expect(p.next()).toEqual({ push: true });
    expect(p.done).toBe(false);
    expect(p.next()).toEqual({ jump: true });
    expect(p.done).toBe(true);
    expect(p.next()).toBeNull();
    expect(p.played).toBe(3);
  });

  it("skips zero-frame entries and handles an empty script", () => {
    const p = createScriptPlayer([{ frames: 0, input: { push: true } }, { frames: 1 }]);
    expect(p.next()).toEqual({});
    expect(p.done).toBe(true);
    expect(createScriptPlayer([]).done).toBe(true);
  });
});

describe("script start", () => {
  const ground = { height: 23.404, id: "zone3:skatepark:street-course" };

  it("gives a message for a start below the ground (the start of #711)", () => {
    const fault = startFault([1, 22.822, 2], ground, 0.25);
    expect(fault).toContain("0.582 m below the ground");
    expect(fault).toContain("zone3:skatepark:street-course");
  });

  it("accepts a start on the ground, in the air, one step down, with no ground, and the spawn", () => {
    expect(startFault([1, 23.404, 2], ground, 0.25)).toBeNull();
    expect(startFault([1, 26, 2], ground, 0.25)).toBeNull();
    expect(startFault([1, 23.2, 2], ground, 0.25)).toBeNull();
    expect(startFault([1, 0, 2], null, 0.25)).toBeNull();
    expect(startFault(undefined, ground, 0.25)).toBeNull();
  });
});
