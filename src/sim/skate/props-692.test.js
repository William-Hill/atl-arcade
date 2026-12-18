import { describe, expect, it } from "vitest";
import { PROP_SOLID } from "../../level/geo/props.js";
import { terrainOf } from "../../level/geo/terrain.js";
import { createLevelEnv } from "../../level/ground.js";
import { LEVELS } from "../../level/levels.js";
import { createCardState } from "../fact-cards.js";
import { bodyFor, skateFor } from "./body.js";
import { createCombo } from "./combo.js";
import { SKATE } from "./constants.js";
import { createSkateState, stepSkate, yawFromHeading } from "./controller.js";
import { stepRun } from "./run.js";
import { createSkater, createSkaterEnv, stepSkater } from "./skater.js";

// A head-on hit of a street prop (#692). The props are solid circles
// (src/level/geo/props.js propObstacles()). Before #692 a head-on hit set
// the speed to 0, and the skater stood at the prop until the player turned
// her in place: 1.2 s to 3.4 s with the steer held, and with no end with
// the push alone. Now she glances off round the prop and keeps a part of
// her speed. A building wall still stops her.

const DT = 1 / 60;
const UP = [0, 1, 0];

// Flat ground with one solid circle at (5, 0).
function postEnv({ r = 0.45, glance = true } = {}) {
  return {
    sampleGround(x, z) {
      if (Math.hypot(x - 5, z) <= r) return { height: 2.2, normal: UP, id: "prop:tree_round", ...(glance ? { glance: true } : {}) };
      return { height: 0, normal: UP, id: "ground" };
    },
  };
}

function ride(env, { z = 0, speed = 8, frames = 90, input = {} } = {}) {
  let s = createSkateState({ position: [0, 0, z], yaw: 0 });
  s.speed = speed;
  s.velocity = [speed, 0, 0];
  const out = { bonks: 0, glances: 0, slow: 0, keep: null };
  for (let i = 0; i < frames; i += 1) {
    const before = Math.abs(s.speed);
    s = stepSkate(s, input, DT, env);
    if (s.bonked) out.bonks += 1;
    if (s.glanced) {
      out.glances += 1;
      out.keep ??= Math.abs(s.speed) / before;
    }
    if (Math.abs(s.speed) < 0.5) out.slow += 1;
  }
  return { ...out, s };
}

describe("a head-on hit of a prop (#692)", () => {
  it("glances off a post dead ahead along its side, with no bonk, and rolls on", () => {
    const r = ride(postEnv(), { input: { push: true } });
    expect(r.bonks).toBe(0);
    expect(r.glances).toBe(1);
    expect(r.slow).toBe(0);
    // She left along the side of the post, and she is well clear of it.
    expect(Math.abs(r.s.position[2])).toBeGreaterThan(3);
    expect(r.s.speed).toBeGreaterThan(6);
  });

  it("keeps propGlanceKeep of the speed on the tick of a dead-ahead hit", () => {
    const r = ride(postEnv(), { frames: 45 });
    expect(r.bonks).toBe(0);
    expect(r.keep).toBeGreaterThan(SKATE.propGlanceKeep * 0.95);
    expect(r.keep).toBeLessThan(SKATE.propGlanceKeep * 1.05);
  });

  it("glances to the near side of a post a little off the line of travel, and keeps more speed", () => {
    const r = ride(postEnv(), { z: 0.2, input: { push: true } });
    expect(r.bonks).toBe(0);
    expect(r.glances).toBe(1);
    expect(r.keep).toBeGreaterThan(SKATE.propGlanceKeep);
    expect(r.s.position[2]).toBeGreaterThan(3);
  });

  it("slides past a post on a shallow hit, as on a wall, with no glance", () => {
    const r = ride(postEnv(), { z: 0.6, input: { push: true } });
    expect(r.bonks).toBe(0);
    expect(r.glances).toBe(0);
    expect(r.s.position[0]).toBeGreaterThan(8);
  });

  it("still stops dead on a solid circle that is not a prop", () => {
    const r = ride(postEnv({ glance: false }), { input: { push: true } });
    expect(r.bonks).toBeGreaterThan(0);
    expect(r.glances).toBe(0);
    expect(r.s.position[0]).toBeLessThan(5);
  });
});

// The places where the Autopilot runs of 2026-12-17 stopped (#692), as
// [x, z] in level meters, on the level as the page loads it.
const PLACES = {
  "stations 146 to 150": [-75, -750],
  "stations 28 to 30, planter 1": [-111, -864],
  "stations 28 to 30, east": [-101, -865],
  "(-103.4, -844.8)": [-103.4, -844.8],
  "the lawn next to planter 2": [-94.4, -804.4],
  "past the south end": [-76.08, -718.38],
};
const NEAR = 9; // m: the props this far from a place are in the test.

describe("a ride into the props beside the Eastside trail (#692)", () => {
  it("has no stop longer than 1 s at each repeat place, with the push held and no steer", { timeout: 180000 }, async () => {
    const level = await LEVELS["beltline-eastside"]();
    const env = createLevelEnv(level);
    const skaterEnv = { ...createSkaterEnv(level, env.grindables), skater: "nia", skate: skateFor(bodyFor("nia")) };
    const terrain = terrainOf(level);
    const bad = [];
    const kinds = new Set();
    let contacts = 0;
    for (const [name, [cx, cz]] of Object.entries(PLACES)) {
      const props = env.props.filter((p) => !p.roof && PROP_SOLID[p.kind] && Math.hypot(p.x - cx, p.z - cz) < NEAR);
      expect(props.length, name).toBeGreaterThan(0);
      for (const p of props) {
        for (const off of [0, 0.15, 0.4]) {
          for (const ang of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
            const dx = Math.cos(ang);
            const dz = Math.sin(ang);
            const sx = p.x - dx * 8 - dz * off;
            const sz = p.z - dz * 8 + dx * off;
            const y = terrain.height(sx, sz);
            const g = env.sampleGround(sx, sz, y + 2);
            // A start on a roof, a wall or another prop is no ride.
            if (!g || g.height - y > 0.5) continue;
            let run = { skater: createSkater(level, { position: [sx, g.height, sz], yaw: yawFromHeading(dx, dz) }), combo: createCombo(), tick: 0, time: 0, moves: [], lastMove: null, moveSeq: 0, banked: 0, cards: createCardState() };
            let hit = null;
            let slow = 0;
            let longest = 0;
            // The approach, then 1.5 s after the first contact with the prop.
            for (let i = 0; i < 400 && (hit === null || i < hit + 90); i += 1) {
              run = stepRun(run, { push: true }, DT, env, skaterEnv);
              const s = run.skater;
              const d = Math.hypot(s.position[0] - p.x, s.position[2] - p.z);
              // A contact with another object before the prop ends the ride.
              if (hit === null && (s.bonked || s.wallSlide) && d >= 2.5) break;
              if (hit === null && (s.bonked || s.glanced || s.wallSlide)) hit = i;
              // A stop at another object (a planter ledge 1.7 m from a tree) is not a stop at the prop.
              if (hit !== null && d < PROP_SOLID[p.kind].r + 1 && Math.abs(s.speed) < 0.5) {
                slow += 1;
                longest = Math.max(longest, slow);
              } else slow = 0;
            }
            if (hit === null) continue;
            contacts += 1;
            kinds.add(p.kind);
            if (longest > 60) bad.push(`${name}: ${p.kind} at (${p.x}, ${p.z}), offset ${off} m, approach ${Math.round((ang * 180) / Math.PI)} degrees: ${(longest / 60).toFixed(2)} s`);
          }
        }
      }
    }
    expect(contacts).toBeGreaterThan(100);
    expect([...kinds].sort()).toEqual(expect.arrayContaining(["bench", "bin", "food_cart", "lamp", "picnic_table", "tree_round"]));
    expect(bad).toEqual([]);
  });
});

// Past the south end of the block (#692): the Autopilot run 2 stood for 17 s
// at about (-76.08, -718.38), with 356 bonks. The ground there has a grade of
// about 28 percent, and the sidewalk w741961718 has a 0.15 m curb. The body
// ring read the rise of the grade plus the curb as a wall.
describe("a low curb on a grade (#692)", () => {
  // A grade along z with a 0.15 m curb at z = 5: the high side is z > 5. One
  // body radius up the grade rises 0.12 m; with the curb that is over maxStep.
  const GRADE = 0.4;
  const len = Math.hypot(1, GRADE);
  const normal = [0, 1 / len, -GRADE / len];
  const curbEnv = {
    sampleGround(x, z) {
      return z > 5 ? { height: z * GRADE + 0.15, normal, id: "sidewalk" } : { height: z * GRADE, normal, id: "ground" };
    },
  };

  it("rolls up the curb with no bonk, on a head-on approach and on a diagonal one", () => {
    for (const yaw of [-Math.PI / 2, -Math.PI / 4, -2.4]) {
      let s = createSkateState({ position: [0, 3 * GRADE, 3], yaw });
      s.groundNormal = [...normal];
      s.speed = 5;
      let bonks = 0;
      for (let i = 0; i < 90; i += 1) {
        s = stepSkate(s, { push: true }, DT, curbEnv);
        if (s.bonked) bonks += 1;
      }
      expect(bonks, `yaw ${yaw}`).toBe(0);
      expect(s.position[2], `yaw ${yaw}`).toBeGreaterThan(6);
    }
  });

  it("rolls onto the sidewalk w741961718 at the place of the 17 s stop", async () => {
    const level = await LEVELS["beltline-eastside"]();
    const env = createLevelEnv(level);
    const skaterEnv = { ...createSkaterEnv(level, env.grindables), skater: "nia", skate: skateFor(bodyFor("nia")) };
    const y = env.sampleGround(-76.06, -717.11, terrainOf(level).height(-76.06, -717.11) + 2).height;
    let s = createSkater(level, { position: [-76.06, y, -717.11], yaw: 1.75 });
    s.speed = 5.26;
    let bonks = 0;
    for (let i = 0; i < 60; i += 1) {
      s = stepSkater(s, { push: true }, DT, env, skaterEnv);
      if (s.bonked) bonks += 1;
    }
    expect(bonks).toBe(0);
    expect(env.sampleGround(s.position[0], s.position[2], s.position[1]).id).not.toBe("ground");
    expect(s.position[2]).toBeLessThan(-718.7);
  });
});
