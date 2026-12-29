// #828. A separate input comparison, never part of the #477 plans.
// node scripts/zones/turn-contacts.mjs nia > /tmp/nia-turns.json
import { existsSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { pointAt, projectOnLine, followLineScript } from "../../src/playtest/trail-script.js";
import { bodyFor, skateFor } from "../../src/sim/skate/body.js";
import { createSkateState, stepSkate, yawFromHeading } from "../../src/sim/skate/controller.js";
import { planEnv, plans } from "./ponce-krog-plans.mjs";

const carve = "turn--275-carve";
const steel = "4-steel-at-grade-access-return";
const names = [carve, "1-comparison", steel, "6-trailToEast", "7-crossingMarketSouth"];
const station = (line, [x, , z]) => projectOnLine(line, x, z).s;

// Keep the entire inbound carve approach. Turn the other way while
// finishing the brake, then carve west of the lamp on the push back.
function returnCarve(p, env, k) {
  const script = [];
  let s = createSkateState(p.start);
  function add(input, frames) {
    script.push({ input, frames });
    for (let i = 0; i < frames; i++) s = stepSkate(s, input, 1 / 60, env, k);
  }
  for (const { input, frames } of p.script) {
    if (input.brake) {
      add(input, frames - 30);
      add({ brake: true, steer: -1 }, 30);
      break;
    }
    add(input, frames);
  }
  for (let i = 0; i < 1800; i++) {
    const here = station(p.line, s.position);
    if (here <= 1) return { script, state: s };
    const [x, z] = pointAt(p.line, Math.max(0, here - 3));
    const d = yawFromHeading(x - s.position[0], z - s.position[2]) - s.yaw;
    const steer = Math.max(-1, Math.min(1, 2.5 * Math.atan2(Math.sin(d), Math.cos(d))));
    add({ steer: Math.round(100 * steer) / 100, push: s.speed < 4 }, 1);
  }
  throw Error("Did not finish the return carve");
}

function steelReturn(p, env, k, skater) {
  // Seed 1 resets a moving bus next to the start. Marcus's shoulder
  // ring already touches it at rest. Stage him 18 cm across the lane.
  const [x, y, z] = p.start.position;
  const start = skater === "marcus"
    ? { ...p.start, position: [x - 0.1, env.sampleGround(x - 0.1, z - 0.15, y).height, z - 0.15] }
    : p.start;
  const script = [{ frames: 60, input: { brake: true } }, ...p.script];
  let state = createSkateState(start);
  for (const { input, frames } of script) {
    for (let i = 0; i < frames; i++) state = stepSkate(state, input, 1 / 60, env, k);
  }
  return { start, script, state };
}

export function turnContacts(reference, env, skater) {
  const k = skateFor(bodyFor(skater));
  return names.map(name => {
    const p = reference.find(r => r.name === name);
    // Take the parapet and market bends at a lower cruise. Pass the
    // Inman sign on its northeast side, measuring on the mapped line.
    const steeringLine = name === "6-trailToEast"
      ? p.line.map(([x, z]) => x === 20.35 && z === 502.43 ? [21, 501.9] : [x, z])
      : p.line;
    const ride = name === carve ? returnCarve(p, env, k)
      : name === steel ? steelReturn(p, env, k, skater)
      : followLineScript(p.line, p.start, env, {
        k, steeringLine, startSpeed: p.speed, cruise: 4, lookAhead: 3, gain: 3.3,
        meters: station(p.line, p.expected) - station(p.line, p.start.position),
        finishPushStrokes: true, frames: 6000,
      });
    return {
      ...p, start: ride.start ?? p.start, script: ride.script,
      ticks: ride.script.reduce((n, e) => n + e.frames, 0),
      referenceStart: p.start, referenceEnd: p.expected, expected: ride.state.position,
    };
  });
}

const mainModule = import.meta.main ?? (process.argv[1] && existsSync(process.argv[1])
  && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)));
if (mainModule) {
  const skater = process.argv[2];
  if (!["nia", "marcus"].includes(skater)) throw Error("Choose nia or marcus");
  console.log(JSON.stringify({ skater, plans: turnContacts(plans(skater), planEnv(), skater) }));
}
