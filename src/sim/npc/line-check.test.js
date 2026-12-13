// The crowd line check on the Eastside level (#483): Nia rides the
// Willoughby line and the west Freedom connector in both directions with a
// fixed seed. Set LINE_CHECK_REPORT=<file> to write the passes as JSON
// (reports/crowd-line-483/).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { LEVELS } from "../../level/levels.js";
import { zone3Ways } from "../../level/geo/zone3/park.js";
import { createLevelEnv } from "../../level/ground.js";
import { projectOnLine } from "../../playtest/trail-script.js";
import { createSkaterEnv } from "../skate/skater.js";
import { crowdLines } from "./crowd.js";
import { LINE_CHECK, joinLines, ridePass, slicePath } from "./line-check.js";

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

  for (const seed of SEEDS) {
    it(`keeps the crowd and the NPC skaters clear of Nia's line in both directions (seed ${seed})`, () => {
      const rides = [];
      for (const [name, points] of Object.entries(lines)) {
        for (const [dir, line] of [["out", points], ["back", points.slice().reverse()]]) {
          rides.push({ seed, line: name, dir, ...ridePass(level, line, { seed, skaters: true, env, skaterEnv }) });
        }
      }
      passes.push(...rides);
      for (const r of rides) {
        const where = `${r.line} ${r.dir} seed ${seed}`;
        expect(r.overlaps, where).toEqual([]);
        expect(r.stops, where).toEqual([]);
        expect(r.turns, where).toEqual([]);
        expect(r.bumps, where).toBe(0);
      }
    });
  }
});
