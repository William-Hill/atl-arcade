// #695: the seat wall of path `w310394974` (the first Ponce block) is not a
// grind target. The placement rule puts it 75.9 degrees across the trail,
// over the 60 degree snap limit (GRIND.minAlongDot), so a rider on the trail
// cannot snap to it. Its path has no clear position along the trail (see
// docs/decisions.md, December 19, 2026).

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { createLevelEnv } from "../level/ground.js";
import { loadLevel } from "../level/levels.js";
import { blockLine, stationOf } from "../level/skate-placement.js";
import { bodyFor, skateFor } from "../sim/skate/body.js";
import { GRIND } from "../sim/skate/constants.js";
import { yawFromHeading } from "../sim/skate/controller.js";
import { createSkater, createSkaterEnv, stepSkater } from "../sim/skate/skater.js";
import { pointAt } from "./trail-script.js";
import { BEDS_OUT, BLOCKS, build } from "../../scripts/place-skate-objects.mjs";

const LEDGE = "path-ledge:w310394974";

let level;
let env;
let block;
beforeAll(async () => {
  level = await loadLevel("beltline-eastside");
  env = createLevelEnv(level);
  block = { ...BLOCKS[0], ...blockLine(level, BLOCKS[0]) };
}, 60000);

describe("the seat wall of path w310394974", () => {
  it("is 75.9 degrees across the trail where the rule puts it, over the snap limit", () => {
    // The rule with no decision: the position of the ledge on `main` before #695.
    const beds = JSON.parse(readFileSync(BEDS_OUT, "utf8"));
    const open = build(beds, [{ ...BLOCKS[0], without: {} }]).blocks[0];
    const ledge = open.objects.find((o) => o.id === LEDGE);
    expect(ledge).toMatchObject({ station: 88, offset: 6.1, side: "left" });
    // The long side of the model (+x) at this yaw, against the trail direction at the ledge.
    const { tangent } = stationOf(block, ledge.position[0], ledge.position[2]);
    const cos = Math.abs(Math.cos(ledge.yaw) * tangent[0] - Math.sin(ledge.yaw) * tangent[1]);
    const degrees = (Math.acos(cos) * 180) / Math.PI;
    expect(degrees).toBeGreaterThan(75.5);
    expect(degrees).toBeLessThan(76.5);
    expect(cos).toBeLessThan(GRIND.minAlongDot);
    // No other object changes when the ledge is out.
    const others = open.objects.filter((o) => o.id !== LEDGE);
    expect(others).toEqual(level.skateObjects.placements.map((p) => others.find((o) => o.id === p.id)));
  }, 60000);

  it("is not an object and not a grind target of the level", () => {
    expect(level.skateObjects.placements.some((p) => p.feature === "w310394974")).toBe(false);
    expect(env.grindables.some((g) => g.id.includes("w310394974"))).toBe(false);
    // The block keeps its minimum counts.
    const placed = level.skateObjects.placements;
    expect(placed.filter((p) => p.kind !== "ramp").length).toBeGreaterThanOrEqual(BLOCKS[0].least.grindable);
    expect(placed.filter((p) => p.kind === "ramp").length).toBeGreaterThanOrEqual(BLOCKS[0].least.ramp);
  });

  it("gives no snap and no stop to a rider who holds GRIND on the lawn where it was", () => {
    // From the trail center at station 76, straight through the old position of the ledge.
    const from = pointAt(block.line, 76);
    const old = [-85.6, -809.91];
    const skaterEnv = { ...createSkaterEnv(level, env.grindables), skater: "nia", skate: skateFor(bodyFor("nia")) };
    let s = createSkater(level, { position: [from[0], env.sampleGround(...from).height, from[1]], yaw: yawFromHeading(old[0] - from[0], old[1] - from[1]) });
    let near = Infinity;
    for (let t = 0; t < 240; t += 1) {
      s = stepSkater(s, { push: true, grind: true }, 1 / 60, env, skaterEnv);
      near = Math.min(near, Math.hypot(s.position[0] - old[0], s.position[2] - old[1]));
      expect(s.state, `tick ${t}`).not.toBe("grind");
    }
    expect(near).toBeLessThan(0.5);
    expect(s.stats.bonks ?? 0).toBe(0);
    expect(s.stats.falls).toBe(0);
  });
});
