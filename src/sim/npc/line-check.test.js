// The crowd line check on the Eastside level (#483): Nia rides the
// Willoughby line and the west Freedom connector in both directions with a
// fixed seed. Set LINE_CHECK_REPORT=<file> to write the passes as JSON
// (reports/crowd-line-483/).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { LEVELS } from "../../level/levels.js";
import { zone3Ways } from "../../level/geo/zone3/park.js";
import { createLevelEnv } from "../../level/ground.js";
import { followLineScript, projectOnLine } from "../../playtest/trail-script.js";
import { createSkateState, stepSkate, yawFromHeading } from "../skate/controller.js";
import { createSkaterEnv } from "../skate/skater.js";
import { createCrowd, crowdLines, stepCrowd } from "./crowd.js";
import { LINE_CHECK, joinLines, ridePass, slicePath } from "./line-check.js";
import { pathPoint } from "./path.js";

const round = (v) => Math.round(v);

const SEEDS = [1, 2, 3];

// The two skate lines of the check, as [x, z] lists:
// - willoughby: north on the Eastside Trail from 80 m south of the spawn to
//   the Willoughby turn, then the 3 m Willoughby access to the field walk.
// - connector: south on the trail from 40 m north of the west Freedom
//   connector, then the 3 m connector to its west end.
function eastsideLines(level) {
  const ways = zone3Ways(level);
  const trail = crowdLines(level)[0].path;
  const at = ([x, z]) => projectOnLine(trail.points, x, z).s;
  const spawnS = at([level.spawn.position[0], level.spawn.position[2]]);
  const willoughbyS = at(ways.willoughby.points[0]);
  const connectorS = at(ways.westConnector.points.at(-1));
  return {
    willoughby: joinLines(slicePath(trail, spawnS - 80, willoughbyS), ways.willoughby.points),
    connector: joinLines(slicePath(trail, connectorS + 40, connectorS), ways.westConnector.points.slice().reverse()),
  };
}

let level;
let lines;
let env;
let skaterEnv;
const passes = [];

beforeAll(async () => {
  level = await LEVELS["beltline-eastside"]();
  lines = eastsideLines(level);
  env = createLevelEnv(level);
  skaterEnv = createSkaterEnv(level, env.grindables);
});

afterAll(() => {
  const file = process.env.LINE_CHECK_REPORT;
  if (file) writeFileSync(file, `${JSON.stringify({ speed: LINE_CHECK.speed, warmup: LINE_CHECK.warmup, near: LINE_CHECK.near, passes }, null, 1)}\n`);
});

describe("crowd line check on the Eastside level (#483)", () => {
  it("starts both lines on the trail and ends them at the far end of the 3 m way", () => {
    for (const points of Object.values(lines)) expect(points.length).toBeGreaterThan(40);
    const ways = zone3Ways(level);
    expect(lines.willoughby.at(-1)).toEqual(ways.willoughby.points.at(-1));
    expect(lines.connector.at(-1)).toEqual(ways.westConnector.points[0]);
    expect(ways.willoughby.width).toBe(3);
    expect(ways.westConnector.width).toBe(3);
    // The connector is a crowd line, with the room of its own 3 m width.
    const connector = crowdLines(level).find((l) => l.path.points.some((p) => p[0] === ways.westConnector.points[2][0] && p[1] === ways.westConnector.points[2][1]));
    expect(connector.halfWidth).toBe(1.5);
  });

  it("stands the crowd on the ground that Nia rides, at the spawn", () => {
    const crowd = createCrowd(level, { seed: 1, ground: env.sampleGround });
    const [sx, sy, sz] = level.spawn.position;
    const near = crowd.npcs.filter((n) => Math.hypot(n.x - sx, n.z - sz) < 60);
    expect(near.length).toBeGreaterThan(2);
    for (const n of near) {
      // The spawn is about 24 m over the level origin. Before, the NPCs
      // stood at the flat surface height (0.05 m to 0.15 m), under the ground.
      expect(n.y, `${n.type} ${n.id}`).toBeGreaterThan(sy - 10);
      expect(Math.abs(n.y - env.sampleGround(n.x, n.z, n.y + 1).height), `${n.type} ${n.id}`).toBeLessThan(0.25);
    }
  });

  it("keeps each crowd line off the street bridges over it, with the level sampler", () => {
    // The level sampler gives a deck up to BRIDGE_HEADROOM over the probe.
    // Before the fix, 16 samples of one Eastside park path were on two
    // street bridges over it (w41545424, w41545414).
    const crowd = createCrowd(level, { seed: 1, ground: env.sampleGround });
    const strips = new Map(level.strips.map((s) => [s.id, s]));
    let samples = 0;
    for (const line of crowd.lines) {
      const { step, heights } = line.heights;
      heights.forEach((h, i) => {
        const [x, z] = pathPoint(line.path, Math.min(line.path.length, i * step));
        // The surface that the profile stands on: the one at its height.
        const g = env.sampleGround(x, z, h + 0.01);
        const on = g && Math.abs(g.height - h) < 0.01 ? strips.get(g.id) : null;
        expect(on?.kind === "street" && on.bridge, `${line.kind} line at ${round(i * step)} m: ${on?.id}`).toBeFalsy();
        samples += 1;
      });
    }
    expect(samples).toBeGreaterThan(1500);
  });

  it("clears the jogger when steering off the west connector onto the trail", () => {
    // Steering rounds this corner. A constant-speed pass along the
    // polyline misses the collision at 22 s.
    const line = lines.connector.slice().reverse();
    const [x, z] = line[0];
    const start = { position: [x, env.sampleGround(x, z).height, z], yaw: yawFromHeading(line[3][0] - x, line[3][1] - z) };
    const { script } = followLineScript(line, start, env, { frames: 24 * 60, cruise: 7, lookAhead: 5 });
    let player = createSkateState(start);
    let crowd = createCrowd(level, { seed: 1 });
    let closest = Infinity;
    for (const { input, frames } of script) {
      for (let i = 0; i < frames; i += 1) {
        player = stepSkate(player, input, 1 / 60, env);
        const [px, , pz] = player.position;
        crowd = stepCrowd(crowd, 1 / 60, player.position, [], { focus: [px, pz] });
        const jogger = crowd.npcs[7];
        closest = Math.min(closest, Math.hypot(jogger.x - px, jogger.z - pz));
      }
    }
    expect(closest).toBeLessThan(3);
    expect(crowd.bumps).toBe(0);
  });

  for (const seed of SEEDS) {
    it(`keeps the crowd and the NPC skaters clear of Nia's line in both directions (seed ${seed})`, () => {
      // The report passes have a warm-up of 3 s. The game starts the crowd
      // with Nia (a reset), so the passes with no warm-up count too.
      const rides = [];
      const fresh = [];
      for (const [name, points] of Object.entries(lines)) {
        for (const [dir, line] of [["out", points], ["back", points.slice().reverse()]]) {
          rides.push({ seed, line: name, dir, ...ridePass(level, line, { seed, skaters: true, env, skaterEnv }) });
          fresh.push({ seed, line: name, dir: `${dir}, no warm-up`, ...ridePass(level, line, { seed, warmup: 0, skaters: true, env, skaterEnv }) });
        }
      }
      passes.push(...rides);
      for (const r of [...rides, ...fresh]) {
        const where = `${r.line} ${r.dir} seed ${seed}`;
        expect(r.overlaps, where).toEqual([]);
        // On the seed-3 Willoughby return two pilots crossed during
        // their turnaround even though both missed the player.
        expect(r.skaterPairGap, where).toBeGreaterThan(0);
        expect(r.stops, where).toEqual([]);
        expect(r.turns, where).toEqual([]);
        expect(r.bumps, where).toBe(0);
      }
    });
  }
});
