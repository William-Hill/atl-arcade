import { describe, expect, it } from "vitest";
import { galleryDistance } from "../render/rink.js";
import { RINK } from "./rink.js";
import { loadLevel, resolveLevelName } from "./levels.js";
import { createLevelEnv } from "./ground.js";
import { createSkaterEnv } from "../sim/skate/skater.js";
import { createRun, runScriptOnRun } from "../sim/skate/run.js";
import { simTricks } from "../input/trick-constants.js";
import { goalsFor } from "./goals.js";
import { createGoals, stepGoals } from "../sim/skate/goals.js";
import { goalStatus } from "../ui/goal-progress.js";

describe("the rink finale (#19)", () => {
  it("keeps clear camera rays and measures the gallery along the sloping 3D ray", () => {
    const from = [20, 1, 0];
    expect(galleryDistance(RINK.rink, from, [21, 2, 0])).toBe(Infinity);
    expect(galleryDistance(RINK.rink, from, [20, 6, 0])).toBe(Infinity);
    expect(galleryDistance(RINK.rink, from, [28, 7, 0])).toBeCloseTo(5);
    expect(galleryDistance(RINK.rink, [0, 1, -13], [0, 1, -16])).toBeCloseTo(1);
  });

  it("loads only by selection and keeps both seams and board centres solid", async () => {
    expect(resolveLevelName()).toBe("beltline-eastside");
    const level = await loadLevel("rink");
    const { sampleGround } = createLevelEnv(level);
    expect(sampleGround(0, 0).height).toBe(0);
    const { rx, rz, panels } = level.rink;
    for (let i = 0; i < panels * 8; i++) {
      const a = i * Math.PI / (panels * 4);
      const x = rx * Math.cos(a), z = rz * Math.sin(a);
      expect(sampleGround(x, z).height).toBe(1.3);
      expect(sampleGround(x * 0.95, z * 0.95).height).toBe(0);
    }
  });

  it("stops a rolling skater at the boards and leaves them on the floor", () => {
    const { states } = runScriptOnRun(createRun(RINK), [{ frames: 520, input: { push: true } }], {
      env: createLevelEnv(RINK), skaterEnv: createSkaterEnv(RINK), trace: true,
    });
    const xs = states.map((state) => state.skater.position[0]);
    expect(Math.max(...xs)).toBeGreaterThan(22);
    expect(Math.max(...xs)).toBeLessThan(24);
    expect(states.some((state) => state.skater.respawned)).toBe(false);
  });

  it("doubles only scored dances and counts different names once", () => {
    const score = (level) => {
      const env = createLevelEnv(level);
      const skaterEnv = { ...createSkaterEnv(level), skater: "nia", tricks: simTricks({}) };
      const script = [
        { frames: 30, input: { push: true } },
        { frames: 1, input: { style1: true } },
        { frames: 110, input: {} },
        { frames: 1, input: { jump: true } },
        { frames: 90, input: {} },
      ];
      return runScriptOnRun(createRun(level), script, { env, skaterEnv, trace: true }).states.flatMap((r) => r.moves);
    };
    const normal = score({ ...RINK, styleMultiplier: 1 });
    const boosted = score(RINK);
    expect(boosted.map((m) => m.move)).toEqual(["style", "air"]);
    expect(boosted.map((m) => m.earned)).toEqual([normal[0].earned * 2, normal[1].earned]);
    const def = goalsFor("rink");
    const initial = createGoals(def);
    const run = { skater: {}, combo: { score: 30000, best: 12000 }, moves: [...boosted, { ...boosted[0], earned: 0 }] };
    const first = stepGoals(initial, run, def, 1 / 60);
    const second = stepGoals(first, run, def, 1 / 60);
    expect(first.dance.count).toBe(1);
    expect(goalStatus(def, second).map(({ type, value }) => [type, value])).toEqual([
      ["dances", 2], ["variety", 1], ["dancePoints", 600],
    ]);
    expect(initial.dance.names).toEqual([]);
  });
});
