// #14 (M1-04): the scripted lap of the first Ponce block grinds 3 or more
// of the placed objects, with the positions that the placement script wrote.

import { beforeAll, describe, expect, it } from "vitest";
import { createLevelEnv } from "../level/ground.js";
import { loadLevel } from "../level/levels.js";
import { blockLine, groundKinds, stationOf } from "../level/skate-placement.js";
import { bodyFor, skateFor } from "../sim/skate/body.js";
import { createSkaterEnv } from "../sim/skate/skater.js";
import { clearSegment, lapEdges, lapGuide, planSkateLap, simulateLap } from "./skate-lap.js";
import { BLOCKS } from "../../scripts/place-skate-objects.mjs";

let level;
let env;
let skaterEnv;
let lap;
let sim;
beforeAll(async () => {
  level = await loadLevel("beltline-eastside");
  env = createLevelEnv(level);
  skaterEnv = { ...createSkaterEnv(level, env.grindables), skater: "nia", skate: skateFor(bodyFor("nia")) };
  lap = planSkateLap({ level, env, skaterEnv, block: BLOCKS[0] });
  sim = simulateLap({ level, env, skaterEnv, script: lap.script, start: lap.start });
}, 60000);

describe("the scripted lap of the first Ponce block", () => {
  it("starts at the Ponce start of the baseline ride, on the trail", () => {
    expect(Math.hypot(lap.start.position[0] + 111.13, lap.start.position[2] + 893.97)).toBeLessThan(0.5);
    expect(env.sampleGround(lap.start.position[0], lap.start.position[2]).id).toBe("w83291378");
  });

  it("grinds 3 or more different objects to their ends", () => {
    const objects = new Set(sim.grinds.map((g) => g.object));
    expect(objects.size).toBeGreaterThanOrEqual(3);
    for (const g of sim.grinds) {
      expect(level.skateObjects.placements.some((p) => p.id === g.object), g.id).toBe(true);
      expect(g.source).toMatch(/^[nw]\d+$/);
      expect(g.reason, g.id).toBe("end");
      expect(g.meters, g.id).toBeGreaterThanOrEqual(2.9);
    }
    // A rail and a ledge are in the lap.
    expect(sim.grinds.some((g) => g.id.startsWith("rail:"))).toBe(true);
    expect(sim.grinds.some((g) => g.id.startsWith("ledge:"))).toBe(true);
  });

  it("has no fall, no bonk, no wall slide, and no respawn, and ends on the trail in the block", () => {
    expect(sim.falls).toBe(0);
    expect(sim.bonks).toBe(0);
    expect(sim.respawns).toBe(0);
    expect(sim.end.stats.slides ?? 0).toBe(0);
    const block = { ...BLOCKS[0], ...blockLine(level, BLOCKS[0]) };
    const end = stationOf(block, sim.end.position[0], sim.end.position[2]);
    expect(end.inside).toBe(true);
    expect(end.s).toBeGreaterThan(150);
    expect(end.d).toBeLessThan(2.15);
    expect(sim.end.state).toBe("rolling");
    expect(Math.abs(sim.end.speed)).toBeLessThan(1);
  });

  it("uses normal input only: steer, push, grind, and brake", () => {
    const keys = new Set(lap.script.flatMap((e) => Object.keys(e.input)));
    for (const key of keys) expect(["steer", "push", "grind", "brake"]).toContain(key);
    expect(sim.topSpeed).toBeLessThan(8);
    expect(sim.ticks).toBe(lap.frames);
  });

  it("takes the grind edges from the level, not from the planner", () => {
    const block = { ...BLOCKS[0], ...blockLine(level, BLOCKS[0]) };
    const edges = lapEdges(block, skaterEnv.grindables);
    // Each grind object along the trail has an edge. A seat wall at a path (#518) can be across the trail.
    const grindable = level.skateObjects.placements.filter((p) => p.kind !== "ramp");
    expect(edges.length).toBeGreaterThanOrEqual(grindable.filter((p) => p.rule !== "path-ledge").length);
    expect(edges.length).toBeLessThanOrEqual(grindable.length);
    for (const e of edges) expect(grindable.some((p) => p.id === e.object), e.object).toBe(true);
    for (const e of edges) expect(e.sb).toBeGreaterThan(e.sa);
    const { guide, edges: onLap } = lapGuide(block, edges, { env, kindOf: groundKinds(level) });
    expect(onLap.length).toBe(sim.grinds.length);
    expect(guide[0]).toEqual(block.line[0]);
    // With no object the lap is the trail.
    expect(lapGuide(block, [], { env, kindOf: groundKinds(level) }).guide).toHaveLength(2);
  });

  it("does not take a guide segment through a prop", () => {
    const kindOf = groundKinds(level);
    const tree = env.props.find((p) => p.kind.startsWith("tree") && Math.hypot(p.x + 100, p.z + 840) < 60);
    expect(clearSegment(env, kindOf, [tree.x - 3, tree.z], [tree.x + 3, tree.z])).toBe(false);
    expect(clearSegment(env, kindOf, lap.guide[0], [lap.guide[0][0] + 1, lap.guide[0][1] + 6])).toBe(true);
  });
});
