// #828. Reproduce the contacts as positive controls, then replay ordinary
// inputs with the same level, controller, scoring and endpoint checks.
import { beforeAll, expect, it } from "vitest";
import { level } from "../../scripts/zones/eastside-zone-6/geometry.mjs";
import { plans, planEnv } from "../../scripts/zones/ponce-krog-plans.mjs";
import { turnContacts } from "../../scripts/zones/turn-contacts.mjs";
import { createGeoGroundSampler } from "../level/geo/geo-ground.js";
import { terrainOf } from "../level/geo/terrain.js";
import { bodyFor, skateFor } from "../sim/skate/body.js";
import { createRun, stepRun } from "../sim/skate/run.js";
import { createSkaterEnv } from "../sim/skate/skater.js";
import { carGroundSampler, createTraffic, stepTraffic, streetHeightSampler, streetsOnly } from "../sim/traffic/traffic.js";
import { rideBreaks } from "./continuity-check.js";

const steel = "4-steel-at-grade-access-return";
const incidents = {
  "turn--275-carve": [671, 707, "prop:lamp"],
  "1-comparison": [null, 356, "w741961708:parapet"],
  [steel]: [null, null, null],
  "6-trailToEast": [241, 224, "prop:street_sign"],
  "7-crossingMarketSouth": [null, 715, "prop:lamp"],
};
const distance = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
let parked, heightAt;
const refs = {};
beforeAll(() => {
  parked = planEnv();
  heightAt = streetHeightSampler(createGeoGroundSampler(streetsOnly(level)), terrainOf(level).height);
  for (const skater of ["nia", "marcus"]) {
    refs[skater] = plans(skater).filter(p => Object.hasOwn(incidents, p.name));
  }
}, 240000);

function replay(p, move, moving = false) {
  // For Steel reproduce the extra soft wall missing in the parked-only
  // plans. Traffic resets on runScript and steps after the skater.
  const traffic = moving && createTraffic(level, { seed: 1, heightAt });
  const ground = moving ? carGroundSampler(parked.sampleGround, [], () => traffic.cars) : parked.sampleGround;
  const high = new Set();
  const env = { ...parked, sampleGround(x, z, y) {
    const g = ground(x, z, y);
    if (g && g.height > y + move.skate.maxStep) high.add(g.id);
    return g;
  } };
  let run = createRun(level, p.start);
  run.skater.speed = p.speed;
  const contacts = [], samples = [];
  function sample() {
    const { position, yaw, stats } = run.skater;
    const [x, y, z] = position;
    samples.push({ tick: run.tick, position, yaw, ...stats, ground: ground(x, z, y)?.height });
  }
  sample();
  for (const { frames, input } of p.script) for (let i = 0; i < frames; i++) {
    high.clear();
    run = stepRun(run, input, 1 / 60, env, move);
    const s = run.skater;
    if (s.wallSlide) contacts.push({ tick: run.tick, glanced: s.glanced, surfaces: [...high] });
    if (moving) stepTraffic(traffic, 1 / 60, s.position, { focus: [s.position[0], s.position[2]] });
    if (run.tick % 5 === 0) sample();
  }
  sample();
  const { breaks } = rideBreaks(samples, { script: p.script, expected: p.target ?? p.expected });
  return { contacts, breaks, end: run.skater };
}

it.each(["nia", "marcus"])("clears the five turns with %s while preserving the reference rides", skater => {
  const move = { ...createSkaterEnv(level), skater, skate: skateFor(bodyFor(skater)) };
  const original = structuredClone(refs[skater]);
  const guided = turnContacts(refs[skater], parked, skater);
  expect(refs[skater]).toEqual(original);
  expect(guided.map(p => p.name)).toEqual(Object.keys(incidents));
  for (const p of guided) {
    const r = original.find(q => q.name === p.name);
    const label = skater + " " + p.name;
    const row = incidents[p.name], tick = row[skater === "nia" ? 0 : 1];
    const control = replay(r, move);
    const glanced = skater === "marcus" && ["turn--275-carve", "6-trailToEast"].includes(p.name);
    expect(control.contacts, label).toEqual(tick ? [{ tick, glanced, surfaces: [row[2]] }] : []);
    expect(p.target).toEqual(r.target);
    expect(p.line).toEqual(r.line);
    expect(p.speed).toBe(r.speed);
    expect(p.script.every(e => Number.isInteger(e.frames) && e.frames > 0)).toBe(true);
    expect(p.referenceStart).toEqual(r.start);
    expect(p.referenceEnd).toEqual(r.expected);
    if (p.name === steel && skater === "marcus") {
      expect(distance(p.start.position, r.start.position)).toBeLessThan(0.2);
    } else expect(p.start).toEqual(r.start);
    if (p.name === steel) {
      const bus = replay(r, move, true);
      expect(bus.contacts.map(c => c.tick)).toEqual(skater === "nia" ? [32] : [1, 2, 3, 4]);
      for (const c of bus.contacts) expect(c.surfaces).toContain("car:bus");
    }
    // #477 uses the original Nia side endpoint as an independent check.
    const reference = r.group === "side" ? refs.nia.find(q => q.name === p.name).expected : r.expected;
    for (const moving of [false, true]) {
      const { contacts, breaks, end } = replay(p, move, moving);
      expect(contacts, label).toEqual([]);
      expect(breaks, label).toEqual([]);
      expect(end.stats, label).toMatchObject({ slides: 0, bonks: 0, respawns: 0, falls: 0 });
      for (const goal of [p.expected, r.expected, reference]) {
        expect(distance(end.position, goal), label).toBeLessThanOrEqual(0.3);
      }
    }
  }
}, 120000);
