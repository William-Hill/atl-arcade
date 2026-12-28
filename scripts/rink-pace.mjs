// #19. Drive a rolling circle with alternate neutral dances for the whole
// clock. No teleports, manual bank, beat bonus or direct goal edits.
import { RINK } from "../src/level/rink.js";
import { createLevelEnv } from "../src/level/ground.js";
import { createSkaterEnv } from "../src/sim/skate/skater.js";
import { bodyFor, skateFor } from "../src/sim/skate/body.js";
import { createRun, stepRun } from "../src/sim/skate/run.js";
import { simTricks } from "../src/input/trick-constants.js";
import { goalsFor } from "../src/level/goals.js";
import { createGoals, stepGoals, goalsJson, computeResults } from "../src/sim/skate/goals.js";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
const rows = [];
const def = goalsFor("rink"), env = createLevelEnv(RINK);
for (const skater of ["nia","marcus"]) for (const bpm of [90,100,115,130]) {
  const se = {...createSkaterEnv(RINK), skater, bpm, skate: skateFor(bodyFor(skater)), tricks: simTricks({})};
  let run = createRun(RINK), goals = createGoals(def);
  const at = {};
  for (let t = 0; t < 9700 && !goals.ended; t++) {
    const s = run.skater;
    const [x,,z] = s.position;
    // Heading tangent to a 7 m circle, with radial error correction.
    const angle = Math.atan2(-z, x+6) - Math.PI/2 - Math.atan((Math.hypot(x+6,z)-7)/4);
    const turn = angle - s.yaw;
    const input = { push: s.speed < 4, steer: Math.atan2(Math.sin(turn), Math.cos(turn))*2 };
    if (t%180===30 && t < 8700) {
      const b = t%360===30?"style1":"style2";
      input[b]=true;
      input.flick = {[b]:"n"};
    }
    run=stepRun(run,input,1/60,env,se);
    goals=stepGoals(goals,run,def,1/60);
    for (const [medal,limit] of Object.entries(def.medals)) if(goals.score >= limit) at[medal] ??= +(goals.time.toFixed(2));
    if (goals.dance.count>=4 && goals.dance.names.length>=2 && goals.dance.points>=1000) at.all ??= +goals.time.toFixed(2);
  }
  const snapshot = goalsJson(goals,def);
  const results = computeResults(snapshot,def);
  rows.push({skater,bpm,snapshot,at,stats:run.skater.stats});
  console.log(skater,bpm,snapshot.score,at,run.skater.stats.bonks);
  assert.ok(snapshot.ended);
  assert.equal(results.completed,3);
  assert.equal(results.medal,"gold");
  assert.equal(run.skater.stats.bonks,0);
}
mkdirSync("reports/v1-validation/followup", { recursive: true });
writeFileSync("reports/v1-validation/followup/rink.json",JSON.stringify(rows,null,2)+"\n");
