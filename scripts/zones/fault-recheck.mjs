// Repeat the #647 pass-7 pedestrian probes without a browser.
// Usage: node scripts/zones/fault-recheck.mjs [output-directory]
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, existsSync, realpathSync } from "node:fs";
import { createLevelEnv } from "../../src/level/ground.js";
import { zone3Ways } from "../../src/level/geo/zone3/park.js";
import { projectOnLine } from "../../src/playtest/trail-script.js";
import { createCrowd, stepCrowd, CROWD } from "../../src/sim/npc/crowd.js";
import { createPath, pathPoint } from "../../src/sim/npc/path.js";
import { joinLines, slicePath } from "../../src/sim/npc/line-check.js";
import { createPedSpawner, stepPeds, PEDS, PED_COUNT, PED_RADIUS } from "../../src/sim/peds.js";

const out = process.argv[2] || "e2e/.output/fault-recheck";
const dt = 1 / 60;

const bankTick = Math.round(26 / 7 / dt);
function save(file, data) {
  const round = (_, v) => typeof v === "number" ? Number(v.toFixed(6)) : v;
  writeFileSync(out + "/" + file + ".json", JSON.stringify(data, round, 2) + "\n");
}

// The archival run (fd8d9e49, pass-7-pedestrians/passes.mjs) prescribed
// rider motion. Do not substitute the open-loop controller for these passes.
export function junctionPass(level, env, tier, seed, name, decision, bank) {
  const ways = zone3Ways(level);
  const junctions = { Willoughby: ways.willoughby.points, Freedom: ways.westConnector.points.toReversed() };
  const spawn = createPedSpawner(level, { seed, count: PED_COUNT[tier], radius: PED_RADIUS[tier], props: env.props });
  const walkers = spawn();
  let crowd = createCrowd(level, { seed, ground: env.sampleGround });
  const trail = crowd.lines[0].path;
  const branch = junctions[name];
  const sign = name === "Freedom" ? -1 : 1;
  const at = projectOnLine(trail.points, ...branch[0]).s;
  const approach = slicePath(trail, at - sign * 40, at);
  const exit = decision === "turn" ? slicePath(createPath(branch), 0, 40) : slicePath(trail, at, at + sign * 40);
  const path = createPath(joinLines(approach, exit));
  const last = new Map();
  const overlaps = [];
  let closest, largest;
  for (let tick = 0; tick <= Math.floor(path.length / 7 / dt); tick++) {
    const [x, z] = pathPoint(path, tick * 7 * dt);
    const nia = [x, env.sampleGround(x, z).height, z];
    const focus = [x, z];
    crowd = stepCrowd(crowd, dt, nia, [], { focus });
    stepPeds(walkers, dt, { focus, nia, others: crowd.npcs, banked: bank && tick === bankTick ? 5000 : 0 });
    function observe(id, p, radius) {
      const distance = Math.hypot(x - p.x, z - p.z);
      const gap = distance - radius - CROWD.niaRadius;
      if (distance > 25 && !p.cheer) return;
      const prev = last.get(id);
      const now = { tick, x: p.x, z: p.z, speed: p.speed, s: p.s, offset: p.offset, pose: p.pose,
        spawn: p.spawns, cheer: p.cheer > 0, role: p.role, lead: p.lead };
      if (!closest || gap < closest.gap) closest = { id, gap, rider: nia, actor: now };
      if (gap < 0) overlaps.push({ id, tick, gap });
      if (prev?.tick === tick - 1) {
        const step = Math.hypot(p.x - prev.x, p.z - prev.z);
        if (!largest || step > largest.step) largest = { id, step, prev, now, rider: nia };
      }
      last.set(id, now);
    }
    for (const p of walkers.peds) if (p.live) observe("p" + p.id, p, PEDS.radius);
    for (const n of crowd.npcs) observe("n" + n.id, n, n.radius);
  }
  assert.ok(closest && largest);
  return { tier, seed, name, decision, bank, population: walkers.peds.length, bankTick: bank ? bankTick : null,
    closest, largest, overlaps, bumps: crowd.bumps, cheers: walkers.cheers };
}

// Early Node 24 releases need a fallback when a linked CLI is invoked.
const mainModule = import.meta.main ?? (process.argv[1] && existsSync(process.argv[1])
  && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)));
if (mainModule) await main();

async function main() {
  const { level } = await import("./eastside-zone-6/geometry.mjs");
  const env = createLevelEnv(level);
  mkdirSync(out, { recursive: true });
  const passes = [];
  for (const bank of [false, true]) for (const tier of ["phone", "high"]) for (const seed of [1, 2, 3]) {
    for (const name of ["Willoughby", "Freedom"]) for (const decision of ["continue", "turn"]) {
      const r = junctionPass(level, env, tier, seed, name, decision, bank);
      passes.push(r);
      if (r.overlaps.length || r.largest.step >= PEDS.radius || r.bumps) {
        console.log(tier, seed, name, decision, bank, r.overlaps.length, r.closest.gap, r.largest.step);
      }
    }
  }
  assert.equal(passes.length, 48);
  save("pedestrians", passes);
  const failures = passes.filter(pass => pass.overlaps.length || pass.bumps || pass.largest.step >= PEDS.radius);
  console.log(passes.length, "passes,", failures.length, "failures");
  assert.equal(failures.length, 0);
}
