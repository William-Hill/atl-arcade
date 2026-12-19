// #485: the crowd, the props and the skate replays repeat by seed.

import { beforeAll, describe, expect, it } from "vitest";
import { levelProps } from "../level/geo/props.js";
import { createLevelEnv } from "../level/ground.js";
import { loadLevel } from "../level/levels.js";
import { REPLAY_CASES, replayCase } from "../playtest/replay-cases.js";
import { seededRandom as crowdRandom } from "./npc/crowd.js";
import { hash32 as styleHash, seededRandom as styleRandom } from "../level/geo/styles.js";
import { createReplayWorld, propRows, replayDiff, runReplay } from "./replay.js";
import { hash32, seedSalt, seedValue, seededRandom, worldSeeds } from "./seed.js";
import { bodyFor, skateFor } from "./skate/body.js";
import { createSkaterEnv } from "./skate/skater.js";

describe("the one seeded generator", () => {
  it("is the generator of the crowd and of the level styles", () => {
    expect(crowdRandom).toBe(seededRandom);
    expect(styleRandom).toBe(seededRandom);
    expect(styleHash).toBe(hash32);
  });

  it("gives the same numbers for the same seed and other numbers for another seed", () => {
    const draw = (seed) => {
      const rand = seededRandom(seed);
      return [rand(), rand(), rand(), rand()];
    };
    expect(draw(7)).toEqual(draw(7));
    expect(draw(7)).not.toEqual(draw(8));
    for (const v of draw(7)) expect(v >= 0 && v < 1).toBe(true);
  });

  it("gives each system the world seed, and keeps the props on seed 0", () => {
    expect(worldSeeds()).toEqual({ seed: 1, crowd: 1, peds: 1, traffic: 1, props: 0 });
    expect(worldSeeds(5)).toEqual({ seed: 5, crowd: 5, peds: 5, traffic: 5, props: 0 });
    expect(worldSeeds(5, { crowd: 9, props: 3 })).toEqual({ seed: 5, crowd: 9, peds: 5, traffic: 5, props: 3 });
    // A URL text, and a text that is not a number.
    expect(worldSeeds("12").seed).toBe(12);
    expect(worldSeeds("abc").seed).toBe(1);
    expect(worldSeeds(0).seed).toBe(1);
    expect(seedValue("3.9")).toBe(3);
    expect(seedSalt(0)).toBe("");
    expect(seedSalt(4)).toBe(":4");
  });
});

const NIA = skateFor(bodyFor("nia"));
let level;
let env;
let skaterEnv;
const cases = {};
const worlds = {};
const world = (seed, seeds = {}) => {
  const key = JSON.stringify([seed, seeds]);
  worlds[key] ??= createReplayWorld(level, { seed, seeds, env, skaterEnv });
  return worlds[key];
};
const play = (id, seed, seeds) => runReplay(world(seed, seeds), { script: cases[id].script, start: cases[id].start, build: "test", location: { level: cases[id].level, case: id, name: cases[id].name } });

beforeAll(async () => {
  level = await loadLevel("beltline-eastside");
  env = createLevelEnv(level);
  skaterEnv = { ...createSkaterEnv(level, env.grindables), skater: "nia", skate: NIA };
  for (const id of Object.keys(REPLAY_CASES)) cases[id] = replayCase(level, env, id, { k: NIA });
}, 120000);

describe.each(Object.keys(REPLAY_CASES))("the %s replay case", (id) => {
  let a;
  let b;
  let other;
  let otherCrowd;
  beforeAll(() => {
    a = play(id, 1);
    b = play(id, 1);
    other = play(id, 2);
    otherCrowd = play(id, 1, { crowd: 77 });
  }, 120000);

  it("records the build, the location, the seed, the first snapshot and the action trace", () => {
    const r = a.record;
    expect(r.v).toBe(1);
    expect(r.build).toBe("test");
    expect(r.location).toEqual({ level: "beltline-eastside", case: id, name: REPLAY_CASES[id].name });
    expect(r.seed).toEqual({ seed: 1, crowd: 1, peds: 1, traffic: 1, props: 0 });
    expect(r.start).toEqual(cases[id].start);
    expect(r.trace).toBe(cases[id].script);
    expect(r.trace.reduce((n, e) => n + e.frames, 0)).toBe(REPLAY_CASES[id].frames);
    expect(r.initial.skater.position).toEqual(cases[id].start.position);
    expect(r.initial.crowd.length).toBeGreaterThan(10);
    expect(r.initial.traffic.length).toBeGreaterThan(10);
    expect(r.initial.peds.length).toBeGreaterThan(10);
    expect(r.initial.props.length).toBe(env.props.length);
    // The record is plain data: it goes through JSON with no loss.
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });

  it("gives each thing a stable id", () => {
    for (const part of ["crowd", "traffic", "peds", "props"]) {
      const first = a.record.initial[part].map((x) => x.id);
      expect(new Set(first).size, part).toBe(first.length);
      expect(a.record.final[part].map((x) => x.id), part).toEqual(first);
    }
  });

  it("gives the same crowd, props, cars, walkers, skater and events for the same seed", () => {
    expect(replayDiff(a.record, b.record)).toEqual([]);
    expect(b.record.digest).toEqual(a.record.digest);
    expect(b.record.initial).toEqual(a.record.initial);
    expect(b.record.final).toEqual(a.record.final);
    expect(b.record.events).toEqual(a.record.events);
    // The full skater state, not only the rounded snapshot.
    expect(b.run.skater).toEqual(a.run.skater);
    expect(b.run.combo).toEqual(a.run.combo);
  });

  it("moves the world and the skater, and has gameplay events", () => {
    const r = a.record;
    expect(r.final.crowd).not.toEqual(r.initial.crowd);
    expect(r.final.traffic).not.toEqual(r.initial.traffic);
    expect(Math.hypot(r.final.skater.position[0] - r.initial.skater.position[0], r.final.skater.position[2] - r.initial.skater.position[2])).toBeGreaterThan(40);
    expect(r.events.some((e) => e.type === "move")).toBe(true);
    for (const e of r.events) expect(e.tick).toBeGreaterThan(0);
  });

  it("gives another crowd, other cars and other walkers for another seed, with the same props", () => {
    const diff = replayDiff(a.record, other.record);
    expect(diff).toContain("crowd");
    expect(diff).toContain("traffic");
    expect(diff).toContain("peds");
    expect(diff).not.toContain("props");
    expect(other.record.seed.seed).toBe(2);
    expect(other.record.initial.crowd).not.toEqual(a.record.initial.crowd);
  });

  it("keeps a valid route with a changed crowd seed", () => {
    for (const r of [other, otherCrowd]) {
      const s = r.run.skater;
      expect(s.stats.falls).toBe(0);
      expect(s.stats.respawns).toBe(0);
      expect(s.stats.bonks ?? 0).toBe(0);
      expect(r.record.events.some((e) => e.type === "bail")).toBe(false);
      const ground = env.sampleGround(s.position[0], s.position[2]);
      expect(ground).toBeTruthy();
      expect(Math.abs(s.position[1] - ground.height)).toBeLessThan(0.5);
    }
    // Only the crowd seed changed: the crowd differs and the cars do not.
    const diff = replayDiff(a.record, otherCrowd.record);
    expect(diff).toContain("crowd");
    expect(diff).not.toContain("traffic");
    expect(diff).not.toContain("props");
    // The crowd gives way to the skater and does not push her, so her ride is the same.
    expect(diff).not.toContain("skater");
    expect(diff).not.toContain("events");
  });
});

describe("the prop seed", () => {
  let base;
  beforeAll(() => {
    base = propRows(levelProps(level));
  }, 120000);

  it("gives the shipped props for seed 0, two times", () => {
    expect(propRows(levelProps(level, { seed: 0 }))).toEqual(base);
    // The level env has the same props, less the ones that a skate object or the pad replaces.
    const ids = new Set(base.map((p) => p.id));
    for (const p of propRows(env.props)) expect(ids.has(p.id), p.id).toBe(true);
  });

  it("gives other props for another seed, the same each time", () => {
    const seven = propRows(levelProps(level, { seed: 7 }));
    expect(seven).toEqual(propRows(levelProps(level, { seed: 7 })));
    expect(seven).not.toEqual(base);
    expect(seven.length).toBeGreaterThan(base.length * 0.9);
  });

  it("reaches the replay world through the props seed", () => {
    const w = createReplayWorld(level, { seed: 1, seeds: { props: 7 }, parts: { crowd: false, peds: false, traffic: false } });
    expect(w.seeds.props).toBe(7);
    const c = cases.ponce;
    const one = runReplay(w, { script: c.script.slice(0, 4), start: c.start });
    const two = runReplay(w, { script: c.script.slice(0, 4), start: c.start });
    expect(replayDiff(one.record, two.record)).toEqual([]);
    expect(one.record.initial.props).not.toEqual(propRows(env.props));
  });
});
