// #14 (M1-04): the skate objects in the loaded level: the ground, the grind
// edges, the props, and the baseline route.

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { createLevelEnv } from "./ground.js";
import { loadLevel } from "./levels.js";
import { claimedProps, skateObjectGrindables, withSkateObjects } from "./skate-objects.js";
import { featureFootprint } from "./skate-features.js";
import { followLineScript, projectOnLine } from "../playtest/trail-script.js";
import { bodyFor, skateFor } from "../sim/skate/body.js";
import { yawFromHeading } from "../sim/skate/controller.js";
import { createSkater, createSkaterEnv, stepSkater } from "../sim/skate/skater.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const REPLAY = read("../../reports/eastside-baseline/replay.json");

let level;
let env;
let bare; // the same level with no skate object
let bareEnv;
beforeAll(async () => {
  level = await loadLevel("beltline-eastside");
  env = createLevelEnv(level);
  bare = { ...level, skateObjects: undefined };
  bareEnv = createLevelEnv(bare);
}, 60000);
const nia = (e) => ({ ...createSkaterEnv(level, e.grindables), skater: "nia", skate: skateFor(bodyFor("nia")) });

describe("the skate objects of the Eastside level", () => {
  it("are in the level, with the model and the mapped feature of each", () => {
    const so = level.skateObjects;
    expect(so.placements.length).toBeGreaterThanOrEqual(7);
    for (const p of so.placements) {
      expect(p.feature.file).toBe(`${p.name}.glb`);
      expect(p.source).toMatch(/^[nw]\d+$/);
      expect(p.block).toBe("ponce");
    }
  });

  it("gives a grind edge for each rail and ledge, with the object and the OpenStreetMap id", () => {
    const edges = env.grindables.filter((g) => g.id.includes(":object:"));
    const grindable = level.skateObjects.placements.filter((p) => p.kind !== "ramp");
    expect(grindable.length).toBeGreaterThanOrEqual(6);
    for (const p of grindable) {
      const mine = edges.filter((g) => g.feature === p.id);
      expect(mine.length, p.id).toBeGreaterThan(0);
      for (const g of mine) {
        expect(g.id.startsWith(`${p.kind}:object:${p.id}:`)).toBe(true);
        expect(g.source).toBe(p.source);
        expect(g.total).toBeGreaterThanOrEqual(1.2);
      }
    }
    expect(skateObjectGrindables(undefined)).toEqual([]);
  });

  it("puts the top of a ledge and the face of the ramp in the ground", () => {
    const ledge = level.skateObjects.placements.find((p) => p.name === "ledge_concrete_6m");
    const [x, y, z] = ledge.position;
    expect(env.sampleGround(x, z).height).toBeCloseTo(y + 0.4, 2);
    expect(bareEnv.sampleGround(x, z).height).toBeLessThan(y + 0.2);
    const ramp = level.skateObjects.placements.find((p) => p.kind === "ramp");
    const face = env.sampleGround(ramp.position[0], ramp.position[2]);
    expect(face.id).toContain(ramp.id);
    expect(face.normal[1]).toBeLessThan(0.999);
  });

  it("takes the rack prop away at the node of a rack rail, and no other prop", () => {
    const rails = level.skateObjects.placements.filter((p) => p.rule === "rack-rail");
    expect(rails.length).toBeGreaterThan(0);
    for (const r of rails) {
      expect(bareEnv.props.some((p) => p.osm === r.source)).toBe(true);
      expect(env.props.some((p) => p.osm === r.source)).toBe(false);
    }
    expect(bareEnv.props.length - env.props.length).toBe(rails.length);
    expect(claimedProps([{ kind: "bike_rack", osm: "n1" }, { kind: "bench", osm: "n2" }, { kind: "lamp" }], new Set(["n1"]))).toEqual([{ kind: "bench", osm: "n2" }, { kind: "lamp" }]);
  });

  it("leaves a level with no object file as it is", () => {
    expect(withSkateObjects(bare, null, {})).toBe(bare);
    expect(() => withSkateObjects(bare, { blocks: [{ id: "b", objects: [{ id: "x", model: "none" }] }] }, { features: {} })).toThrow(/no skate feature/);
  });
});

describe("the matched Ponce to Krog replay route", () => {
  it("has no object within the trail width plus 0.75 m of the route line", () => {
    for (const p of level.skateObjects.placements)
      for (const [x, z] of featureFootprint(p.feature, p)) expect(projectOnLine(REPLAY.trail, x, z).d, p.id).toBeGreaterThanOrEqual(4.3 / 2 + 0.75);
  });

  it("rides the same with the objects and with none: the route planner of the baseline, to 60 m after the block", () => {
    // The baseline ride is the trail line with followLineScript(). The
    // recorded input list of 2026-12-04 does not replay on the ground of
    // this level (the Ponce start is 0.5 m higher now, with or without the
    // objects), so the test plans the ride again on each ground.
    const [x, , z] = REPLAY.rides.south.start.position;
    const start = { position: [x, bareEnv.sampleGround(x, z).height, z], yaw: REPLAY.rides.south.start.yaw };
    const opts = { frames: 6000, cruise: 8, finishPushStrokes: true, meters: 235, k: skateFor(bodyFor("nia")) };
    const withObjects = followLineScript(REPLAY.trail, start, env, opts);
    const withNone = followLineScript(REPLAY.trail, start, bareEnv, opts);
    expect(projectOnLine(REPLAY.trail, withObjects.state.position[0], withObjects.state.position[2]).s).toBeGreaterThan(235);
    expect(withObjects.offTrack, "the ride stays on the trail").toBeLessThan(4.3 / 2);
    expect(withObjects.script).toEqual(withNone.script);
    expect(withObjects.state.position).toEqual(withNone.state.position);
    expect(withObjects.state.tick).toBe(withNone.state.tick);
    // The same inputs through the full skater (with the grind system).
    const skaterEnvs = [nia(env), nia(bareEnv)];
    const states = [createSkater(level, start), createSkater(bare, start)];
    for (const entry of withObjects.script)
      for (let i = 0; i < entry.frames; i += 1) {
        states[0] = stepSkater(states[0], entry.input, 1 / 60, env, skaterEnvs[0]);
        states[1] = stepSkater(states[1], entry.input, 1 / 60, bareEnv, skaterEnvs[1]);
      }
    expect(states[0].position).toEqual(states[1].position);
    expect(states[0].stats).toEqual(states[1].stats);
    expect(states[0].stats).toMatchObject({ snaps: 0, falls: 0, respawns: 0, bonks: 0, slides: 0 });
  });
});

describe("the ramp of the first block", () => {
  it("launches the skater, who lands with no bonk", () => {
    const ramp = level.skateObjects.placements.find((p) => p.kind === "ramp");
    // The front of the model (+z) faces the rider: start 7 m before it.
    const front = [Math.sin(ramp.yaw), Math.cos(ramp.yaw)];
    const x = ramp.position[0] + front[0] * 7;
    const z = ramp.position[2] + front[1] * 7;
    const skaterEnv = nia(env);
    let s = createSkater(level, { position: [x, env.sampleGround(x, z).height, z], yaw: yawFromHeading(-front[0], -front[1]) });
    let onRamp = false;
    let air = 0;
    let landed = false;
    for (let t = 0; t < 240; t += 1) {
      s = stepSkater(s, t < 80 ? { push: true } : {}, 1 / 60, env, skaterEnv);
      if (s.state === "rolling" && s.groundId?.includes(ramp.id)) onRamp = true;
      if (onRamp && s.state === "air") air += 1;
      if (air && s.justLanded) landed = true;
    }
    expect(onRamp, "the skater rolls on the ramp face").toBe(true);
    expect(air, "the skater is in the air after the ramp").toBeGreaterThan(5);
    expect(landed).toBe(true);
    expect(s.stats).toMatchObject({ falls: 0, respawns: 0, bonks: 0 });
  });
});
