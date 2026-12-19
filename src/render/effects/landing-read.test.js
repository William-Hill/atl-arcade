import { describe, expect, it } from "vitest";
import { FLAT_GROUND, createSkateState } from "../../sim/skate/controller.js";
import { createRun, stepRun } from "../../sim/skate/run.js";
import { EFFECT_TIERS, FX, effectsPolicy } from "./fx.js";
import { createBurstPool, spawnBurst } from "./burst-pool.js";
import { LANDING, landingRead, landingSpecs } from "./landing-read.js";
import { landingCue } from "../../audio/sfx-math.js";

const skater = (over = {}) => ({ ...createSkateState(), ...over });
const air = (over = {}) => skater({ state: "air", airFrom: "jump", airTime: 0.5, velocity: [6, -5, 0], ...over });
const landed = (over = {}) => skater({ justLanded: true, ...over });

describe("landingRead (#481)", () => {
  it("reads a hop as clean", () => {
    const r = landingRead(air(), landed());
    expect(r).toMatchObject({ kind: "clean", phase: "touchdown", stumble: false });
    expect(r.speed).toBe(5);
    expect(r.height).toBeCloseTo(25 / 40, 9);
  });

  it("reads a long air, a fast fall or a stumble as hard", () => {
    expect(landingRead(air({ airTime: LANDING.hardAirTime }), landed()).kind).toBe("hard");
    expect(landingRead(air({ velocity: [0, -LANDING.hardFallSpeed, 0] }), landed()).kind).toBe("hard");
    expect(landingRead(air({ velocity: [0, -(LANDING.hardFallSpeed - 0.1), 0], airTime: LANDING.hardAirTime - 0.05 }), landed()).kind).toBe("clean");
    const stumble = landingRead(air(), landed({ landing: { result: "stumble" } }));
    expect(stumble).toMatchObject({ kind: "hard", stumble: true });
  });

  it("has the limits of the impact frame", () => {
    expect(LANDING.hardAirTime).toBe(FX.impact.hardAirTime);
    expect(LANDING.hardFallSpeed).toBe(FX.impact.hardFallSpeed);
  });

  it("reads a fall off a grind and a respawn as a bail, and the touchdown after the fall too", () => {
    expect(landingRead(skater({ state: "grind" }), skater({ state: "air", airFrom: "fall", justFell: true }))).toMatchObject({ kind: "bail", phase: "fall" });
    expect(landingRead(skater(), skater({ respawned: true }))).toMatchObject({ kind: "bail", phase: "fall" });
    // A fall from 9 m/s is a bail, not a hard landing.
    expect(landingRead(air({ airFrom: "fall", velocity: [0, -9, 0], airTime: 1 }), landed())).toMatchObject({ kind: "bail", phase: "touchdown" });
  });

  it("gives no event on a tick with no landing and no fall", () => {
    expect(landingRead(skater(), skater())).toBe(null);
    expect(landingRead(air(), air())).toBe(null);
    expect(landingRead(null, landed())).toBe(null);
  });

  it("does not change the skater", () => {
    const prev = Object.freeze(air({ velocity: Object.freeze([6, -8, 0]) }));
    const next = Object.freeze(landed({ landing: Object.freeze({ result: "clean" }) }));
    expect(() => landingRead(prev, next)).not.toThrow();
  });
});

describe("landingSpecs (#481)", () => {
  const high = effectsPolicy("high");
  const phone = effectsPolicy("phone");
  const at = [10, 2, -4];
  const hard = { kind: "hard", phase: "touchdown" };
  const fall = { kind: "bail", phase: "fall" };

  it("gives each kind its own shape: nothing, a flat ring, a skid of puffs", () => {
    expect(landingSpecs({ kind: "clean", phase: "touchdown" }, at, [1, 0], high)).toEqual([]);
    const ring = landingSpecs(hard, at, [1, 0], high);
    expect(ring).toHaveLength(1);
    expect(ring[0]).toMatchObject({ shape: "ring", flat: true, core: false });
    const skid = landingSpecs(fall, at, [1, 0], high);
    expect(skid).toHaveLength(EFFECT_TIERS.skid.high);
    for (const p of skid) {
      expect(p.shape).toBe("puff");
      // Behind the skater on the travel line, and low.
      expect(p.position[0]).toBeLessThan(at[0]);
      expect(p.position[2]).toBe(at[2]);
      expect(p.velocity[1]).toBeLessThan(0.5);
      // No bloom: the color stays under the night threshold.
      expect(Math.max(...p.color)).toBeLessThan(0.92);
    }
    // The touchdown of a bail adds nothing.
    expect(landingSpecs({ kind: "bail", phase: "touchdown" }, at, [1, 0], high)).toEqual([]);
  });

  it("is the same for the same seed", () => {
    expect(landingSpecs(fall, at, [0, 1], high, 7)).toEqual(landingSpecs(fall, at, [0, 1], high, 7));
    expect(landingSpecs(fall, at, [0, 1], high, 7)).not.toEqual(landingSpecs(fall, at, [0, 1], high, 8));
  });

  it("is off on low, reduced on phone, and off with reduced motion and ?fx=0", () => {
    expect(landingSpecs(fall, at, [1, 0], phone)).toHaveLength(EFFECT_TIERS.skid.phone);
    expect(EFFECT_TIERS.skid.phone).toBeLessThan(EFFECT_TIERS.skid.high);
    for (const policy of [effectsPolicy("low"), effectsPolicy("high", { reducedMotion: true }), effectsPolicy("phone", { reducedMotion: true }), effectsPolicy("high", { off: true })]) {
      expect(landingSpecs(fall, at, [1, 0], policy)).toEqual([]);
      expect(landingSpecs(hard, at, [1, 0], policy)).toEqual([]);
    }
  });

  it("stays in the particle pool", () => {
    const pool = createBurstPool();
    for (let i = 0; i < 40; i += 1) for (const spec of [...landingSpecs(fall, at, [1, 0], high, i), ...landingSpecs(hard, at, [1, 0], high, i)]) spawnBurst(pool, spec);
    expect(pool.live).toBe(FX.burst.max);
  });
});

describe("the three reads have three sounds (#481)", () => {
  const clean = landingCue({ kind: "clean", phase: "touchdown", height: 0.625 });
  const hard = landingCue({ kind: "hard", phase: "touchdown", height: 3 });
  const bail = landingCue({ kind: "bail", phase: "fall", height: 0 });
  const noise = (cue) => cue.parts.filter((p) => p.type === "noise");
  const end = (cue) => Math.max(...cue.parts.map((p) => p.at + p.length));

  it("clean: two bright clacks; hard: one low whump; bail: a falling band with no hit", () => {
    expect(noise(clean)).toHaveLength(2);
    expect(noise(clean)[1].at).toBeGreaterThan(0.04);
    expect(Math.min(...noise(clean).map((p) => p.band))).toBeGreaterThan(2000);
    expect(noise(hard)).toHaveLength(1);
    expect(noise(hard)[0].band).toBeLessThan(600);
    expect(hard.parts[0].freq).toBeLessThan(clean.parts[0].freq / 2);
    expect(hard.parts[0].gain).toBeGreaterThan(clean.parts[0].gain * 1.3);
    expect(noise(bail)[0].endBand).toBeLessThan(noise(bail)[0].band / 3);
    expect(bail.parts.every((p) => p.at === 0 && p.length > 0.3)).toBe(true);
    // The lengths: clean is the shortest, the bail the longest.
    expect(end(clean)).toBeLessThan(end(hard));
    expect(end(hard)).toBeLessThan(end(bail) + 0.05);
  });

  it("a stumble from a small hop is still heavy, and a step down is silent", () => {
    const stumble = landingCue({ kind: "hard", phase: "touchdown", height: 0.3, stumble: true });
    expect(stumble.parts[0].gain).toBeGreaterThan(0.35);
    expect(landingCue({ kind: "clean", phase: "touchdown", height: 0.01 })).toBe(null);
    expect(landingCue(null)).toBe(null);
  });

  it("the touchdown of a bail is soft and has no clack", () => {
    const down = landingCue({ kind: "bail", phase: "touchdown", height: 1 });
    expect(down.parts).toHaveLength(1);
    expect(down.parts[0].type).toBe("tone");
    expect(down.parts[0].gain).toBeLessThan(0.2);
  });
});

describe("feedback only (#481)", () => {
  // The same script with and without the readers gives the same run: the
  // readers get the states and return new objects.
  it("a run with the landing readers is the same as a run with none", () => {
    const script = [
      ...Array.from({ length: 60 }, () => ({ push: true })),
      { push: true, jump: true },
      ...Array.from({ length: 50 }, () => ({})),
      { jump: true },
      ...Array.from({ length: 50 }, () => ({})),
    ];
    const play = (observe) => {
      let run = createRun(null);
      const trace = [];
      for (const input of script) {
        const before = run.skater;
        run = stepRun(run, input, 1 / 60, FLAT_GROUND, { grindables: [] });
        observe?.(before, run.skater);
        trace.push([run.tick, ...run.skater.position, run.skater.speed, run.combo.score, run.combo.pending]);
      }
      return trace;
    };
    const kinds = [];
    const policy = effectsPolicy("high");
    const withReaders = play((a, b) => {
      const read = landingRead(a, b);
      if (!read) return;
      kinds.push(read.kind);
      landingSpecs(read, b.position, [1, 0], policy, b.tick);
      landingCue(read);
    });
    expect(withReaders).toEqual(play(null));
    expect(kinds).toEqual(["clean", "clean"]);
  });
});
