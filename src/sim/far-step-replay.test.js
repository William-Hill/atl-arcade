// The far-step (#189) against no far-step on the seeded replay cases (#496):
// near the player the decisions are the same, and an agent that comes into
// range moves with no jump.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createLevelEnv } from "../level/ground.js";
import { REPLAY_CASES, REPLAY_LEVEL, replayCase } from "../playtest/replay-cases.js";
import { farStride } from "./far-step.js";
import { CROWD, NPC_TYPES, stepCrowd } from "./npc/crowd.js";
import { GIVE_WAY } from "./npc/give-way.js";
import { ACT } from "./ped-activity.js";
import { PEDS, stepPeds } from "./peds.js";
import { createReplayWorld, runReplay } from "./replay.js";

const level = JSON.parse(readFileSync(resolve(import.meta.dirname, `../../levels/${REPLAY_LEVEL}/level.json`), "utf8"));
const DT = 1 / 60;
const NO_FAR = [];

// "Near the player": the reach of the give-way and of the contact, with a
// margin. All that an agent in this circle reads (its neighbors in the
// look-ahead, the overlap test) is inside the first far-step band.
const NEAR = { crowd: 40, peds: 25 };

// The fields of an agent that a decision sets, and its placement.
const CROWD_FIELDS = ["s", "offset", "dir", "speed", "x", "y", "z", "fx", "fz", "vx", "vz", "yieldSide", "bump", "stuck", "lean"];
const PED_FIELDS = ["live", "spawns", "route", "s", "offset", "dir", "speed", "x", "y", "z", "fx", "fz", "yieldSide", "pause", "talk", "with", "cheer", "pose", "role", "lead", "members", "leg", "stay", "stuck", "met"];
const pick = (agent, fields) => Object.fromEntries(fields.map((f) => [f, agent[f]]).concat([["goal", agent.goal?.id ?? null]]));

let cases;
beforeAll(() => {
  const env = createLevelEnv(level);
  cases = Object.keys(REPLAY_CASES).map((id) => {
    const c = replayCase(level, env, id);
    const world = createReplayWorld(level, { seed: 1, parts: { traffic: false } });
    // One replay with the far-step: the skater and the crowd after each tick.
    // The walkers change in place, so each tick keeps a copy of their rows.
    const ticks = [];
    const afterStep = (tick, { crowd, peds, run }) =>
      ticks.push({ at: [...run.skater.position], banked: run.banked, crowd, peds: peds.peds.map((p) => ({ live: p.live, spawns: p.spawns, x: p.x, z: p.z, cruise: p.cruise })) });
    runReplay(world, { script: c.script, start: c.start, afterStep });
    return { id, world, ticks };
  });
});

describe("far-step on the replay cases (#496)", () => {
  it("has its first band past the near circle and the reach of an agent", () => {
    expect(CROWD.far[0][0]).toBeGreaterThanOrEqual(NEAR.crowd + CROWD.lookAhead + GIVE_WAY.reach);
    expect(PEDS.far[0][0]).toBeGreaterThanOrEqual(NEAR.peds + PEDS.look + PEDS.giveWay);
  });

  // The same world state gets one step with the far-step and one step with
  // no far-step. Two full runs are not compared: a far agent takes longer
  // steps on other ticks, so its place differs a little when it comes near
  // (a property of #189, not of a decision near the player).
  it("gives the crowd near the player the same step with and without the far-step", () => {
    for (const { id, world, ticks } of cases) {
      let before = world.crowd;
      let compared = 0;
      let far = 0;
      let yields = 0;
      for (const { at, crowd } of ticks) {
        const focus = [at[0], at[2]];
        // The replay made `crowd` from `before` with the far-step.
        const without = stepCrowd(before, DT, at, [], { focus, far: NO_FAR });
        for (const n of crowd.npcs) {
          const was = before.npcs[n.id];
          const d = Math.hypot(was.x - at[0], was.z - at[2]);
          if (d >= CROWD.far[0][0]) far += 1;
          if (d > NEAR.crowd) continue;
          compared += 1;
          if (n.yieldSide !== 0) yields += 1;
          expect(pick(n, CROWD_FIELDS), `${id}, crowd ${n.id}`).toEqual(pick(without.npcs[n.id], CROWD_FIELDS));
        }
        before = crowd;
      }
      // The case has agents near the player and agents that the far-step slows.
      expect(compared, id).toBeGreaterThan(100);
      expect(far, id).toBeGreaterThan(1000);
      if (id === "ralph-mcgill") expect(yields).toBeGreaterThan(50);
    }
  });

  // The walkers change in place and draw from one generator, so the state
  // has no copy. Two pools play the same ticks with the far-step, then one
  // tick differs. The check is at each 20th tick.
  it("gives the walkers near the player the same step with and without the far-step", () => {
    let yields = 0;
    for (const { id, world, ticks } of cases) {
      const step = (state, i, far) => {
        const { at, banked } = ticks[i];
        // The crowd of the tick, as the replay passes it.
        stepPeds(state, DT, { focus: [at[0], at[2]], nia: at, others: ticks[i].crowd.npcs, banked, ...(far ? { far } : {}) });
      };
      const a = world.makePeds();
      let done = 0;
      let compared = 0;
      let far = 0;
      for (let k = 20; k < ticks.length; k += 20) {
        const b = world.makePeds();
        for (let i = 0; i < k; i += 1) step(b, i, null);
        for (; done < k; done += 1) step(a, done, null);
        const { at } = ticks[k];
        const distance = (p) => Math.hypot(p.x - at[0], p.z - at[2]);
        const near = a.peds.filter((p) => p.live && distance(p) <= NEAR.peds).map((p) => p.id);
        far += a.peds.filter((p) => p.live && distance(p) >= PEDS.far[0][0]).length;
        step(a, k, null);
        done += 1;
        step(b, k, NO_FAR);
        for (const pid of near) {
          compared += 1;
          if (a.peds[pid].yieldSide) yields += 1;
          expect(pick(a.peds[pid], PED_FIELDS), `${id}, walker ${pid}, tick ${k}`).toEqual(pick(b.peds[pid], PED_FIELDS));
        }
      }
      expect(compared, id).toBeGreaterThan(100);
      expect(far, id).toBeGreaterThan(1000);
    }
    expect(yields).toBeGreaterThan(5);
  }, 30000);

  // "In range": inside the first band, where an agent steps on each tick.
  // No jump: the move of one tick is at most the move of one tick at the
  // top speed of the agent, also on the tick that it comes into range.
  it("moves a crowd agent that comes into range with no jump in position", () => {
    const top = Math.max(...Object.values(NPC_TYPES).map((t) => t.speed)) * 1.15;
    // The forward step and the side step of one tick (m).
    const oneTick = Math.hypot(top, 1.5) * DT + 1e-9;
    let entries = 0;
    for (const { id, world, ticks } of cases) {
      let before = world.crowd;
      let worst = 0;
      const stride = world.crowd.npcs.map(() => 1);
      ticks.forEach(({ at, crowd }, i) => {
        // The viewer of tick i is the skater after her step of tick i.
        for (const n of crowd.npcs) {
          const was = before.npcs[n.id];
          const now = farStride(Math.hypot(was.x - at[0], was.z - at[2]), CROWD.far);
          const moved = Math.hypot(n.x - was.x, n.z - was.z);
          // A bump from the skater is a push to the side, not a step.
          const bumped = n.bump === CROWD.bumpTime;
          if (!bumped) expect(moved, `${id}, crowd ${n.id}, tick ${i}`).toBeLessThanOrEqual(oneTick * now);
          if (now === 1) {
            if (stride[n.id] > 1) entries += 1;
            if (!bumped) worst = Math.max(worst, moved);
          }
          stride[n.id] = now;
        }
        before = crowd;
      });
      expect(worst, id).toBeLessThanOrEqual(oneTick);
    }
    // No crowd agent comes into range on the short Ponce ride.
    expect(entries).toBeGreaterThan(0);
  });

  it("moves a walker that comes into range with no jump in position", () => {
    for (const { id, world, ticks } of cases) {
      const first = world.makePeds().peds.map((p) => ({ live: p.live, spawns: p.spawns, x: p.x, z: p.z, cruise: p.cruise }));
      let before = first;
      let entries = 0;
      const stride = first.map(() => 1);
      ticks.forEach(({ at, peds }, i) => {
        peds.forEach((p, pid) => {
          const was = before[pid];
          // A walker that spawned again on this tick has a new place.
          if (!was.live || !p.live || p.spawns !== was.spawns) {
            stride[pid] = 0;
            return;
          }
          const now = farStride(Math.hypot(was.x - at[0], was.z - at[2]), PEDS.far);
          const moved = Math.hypot(p.x - was.x, p.z - was.z);
          // A group member goes at up to 1.4 times its cruise speed; the
          // fast side step is 1.8 m/s. A walker that is ACT.arrive m from
          // a place takes that place (at each distance from the player).
          const oneTick = Math.hypot(p.cruise * 1.4, 1.8) * DT + 1e-9;
          expect(moved, `${id}, walker ${pid}, tick ${i}`).toBeLessThanOrEqual(Math.max(oneTick * now, ACT.arrive));
          if (now === 1 && stride[pid] > 1) entries += 1;
          stride[pid] = now;
        });
        before = peds;
      });
      expect(entries, id).toBeGreaterThan(0);
    }
  });
});
