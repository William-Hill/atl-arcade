import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createEffects } from "./effects-view.js";
import { DUST_COLOR, SPARK_COLOR } from "./feel.js";
import { EFFECT_TIERS, FX, effectsPolicy } from "./fx.js";
import {
  CARVE_COLOR,
  KIND,
  SKATE_FX,
  SKATE_SHAPES,
  SPARK_CENTER,
  carveAngle,
  createSkatePool,
  emitCarveSparks,
  emitGrindSparks,
  observeSkate,
  resetSkatePool,
  latchTrails,
  sampleTrails,
  skateBudget,
  skateInstanceCount,
  skatePoints,
  skateTriggers,
  stepSkatePool,
  writeSkateInstances,
} from "./skate-fx.js";

// Issue #501: grind sparks, carve sparks and skate trails. The pure part.

const DT = 1 / 60;
const HIGH = effectsPolicy("high");
const PHONE = effectsPolicy("phone");

const rolling = (over = {}) => ({ state: "rolling", position: [0, 0, 0], velocity: [0, 0, 0], yaw: 0, speed: 0, grind: null, ...over });
// A grind east (+x) at `speed`.
const grinding = (speed = 8, over = {}) => ({ state: "grind", position: [0, 1, 0], velocity: [speed, 0, 0], yaw: 0, speed, grind: { id: "rail", s: 0, direction: 1 }, ...over });
// Two rolling ticks of a turn at `yawRate` rad/s.
const turn = (speed, yawRate) => [rolling({ speed, yaw: 0 }), rolling({ speed, yaw: yawRate * DT })];

function arrays(n = FX.burst.max) {
  return { center: new Float32Array(n * 3), color: new Float32Array(n * 3), params: new Float32Array(n * 4), orient: new Float32Array(n * 2), axis: new Float32Array(n * 3), edges: new Float32Array(n * 4) };
}

// A ride east at `speed` for `ticks` ticks, one rendered frame per tick.
function ride(pool, policy, speed, ticks, from = 0) {
  let prev = rolling({ speed, position: [from, 0, 0], velocity: [speed, 0, 0] });
  for (let t = 1; t <= ticks; t += 1) {
    const next = rolling({ speed, position: [from + speed * DT * t, 0, 0], velocity: [speed, 0, 0] });
    observeSkate(pool, prev, next, policy, DT);
    stepSkatePool(pool, DT);
    prev = next;
  }
  return prev;
}

describe("tiers and gates", () => {
  it("is off on the low tier, reduced on the phone tier, full on the high tier", () => {
    for (const row of ["grindSparks", "carveSparks", "trails"]) {
      expect(EFFECT_TIERS[row].low).toBe(0);
      expect(EFFECT_TIERS[row].phone).toBeGreaterThan(0);
      expect(EFFECT_TIERS[row].phone).toBeLessThanOrEqual(EFFECT_TIERS[row].high / 2);
      expect(effectsPolicy("low")[row]).toBeFalsy();
    }
  });

  it("is off with prefers-reduced-motion and with ?fx=0 on every tier", () => {
    for (const tier of ["low", "phone", "high"]) {
      for (const gate of [{ reducedMotion: true }, { off: true }]) {
        const p = effectsPolicy(tier, gate);
        expect([p.grindSparks, p.carveSparks, p.trails].some(Boolean)).toBe(false);
        expect(skateBudget(p).total).toBe(0);
      }
    }
  });

  it("keeps its part of the pool inside FX.burst.max on every tier", () => {
    expect(SKATE_FX.budget.sparks + SKATE_FX.budget.trail).toBeLessThan(FX.burst.max);
    expect(skateBudget(HIGH)).toEqual({ sparks: 32, trail: 20, total: 52, max: FX.burst.max });
    expect(skateBudget(PHONE).total).toBe(42);
  });
});

describe("emissive", () => {
  it("keeps every color under the night bloom threshold of 0.92", () => {
    for (const c of [SPARK_COLOR, CARVE_COLOR, SPARK_CENTER, DUST_COLOR]) expect(Math.max(...c)).toBeLessThan(0.92);
    // The trails use the district accent at the body emissive.
    expect(FX.emissive.body).toBeLessThan(0.92);
  });
});

describe("carveAngle", () => {
  it("is the physical bank angle of the turn, positive to the left", () => {
    const [a, b] = turn(8, 2.4);
    expect(carveAngle(a, b, DT)).toBeCloseTo(Math.atan((8 * 2.4) / 9.81), 6);
    const [c, d] = turn(8, -2.4);
    expect(carveAngle(c, d, DT)).toBeCloseTo(-Math.atan((8 * 2.4) / 9.81), 6);
  });

  it("is 0 in the air, on a rail, and when the yaw jumps", () => {
    const [a, b] = turn(8, 2.4);
    expect(carveAngle({ ...a, state: "air" }, b, DT)).toBe(0);
    expect(carveAngle(a, { ...b, state: "grind" }, DT)).toBe(0);
    expect(carveAngle(a, { ...b, yaw: 1.2 }, DT)).toBe(0);
    expect(carveAngle(null, b, DT)).toBe(0);
  });

  it("reads a turn across the yaw wrap", () => {
    const a = rolling({ speed: 8, yaw: Math.PI - 0.01 });
    const b = rolling({ speed: 8, yaw: -Math.PI + 0.03 });
    expect(carveAngle(a, b, DT)).toBeCloseTo(Math.atan((8 * (0.04 / DT)) / 9.81), 6);
  });
});

describe("skateTriggers", () => {
  it("asks for grind sparks on a rail above the least speed", () => {
    expect(skateTriggers(grinding(8), grinding(8), DT).grind).toBeGreaterThan(0.4);
    expect(skateTriggers(grinding(1), grinding(1), DT).grind).toBe(0);
    expect(skateTriggers(rolling({ speed: 8 }), rolling({ speed: 8 }), DT).grind).toBe(0);
    expect(skateTriggers(grinding(20), grinding(20), DT).grind).toBe(1);
  });

  it("asks for carve sparks only when the angle and the speed are above the limits", () => {
    // A full keyboard carve (2.4 rad/s) at 8 m/s: 1.1 rad.
    const hard = skateTriggers(...turn(8, 2.4), DT);
    expect(hard.carve).toBeGreaterThan(0.4);
    // A left turn: the right skate is the outer skate.
    expect(hard.side).toBe(1);
    expect(skateTriggers(...turn(8, -2.4), DT).side).toBe(-1);
    // A soft carve at the same speed.
    expect(skateTriggers(...turn(8, 0.8), DT).carve).toBe(0);
    // A hard steer at a low speed: the angle is under the limit.
    expect(skateTriggers(...turn(4, 2.4), DT).carve).toBe(0);
    // The angle is over the limit, the speed is not.
    const k = { ...SKATE_FX, carve: { ...SKATE_FX.carve, minAngle: 0.2 } };
    expect(skateTriggers(...turn(5, 2.4), DT, false, undefined, k).carve).toBe(0);
    expect(skateTriggers(...turn(7, 2.4), DT, false, undefined, k).carve).toBeGreaterThan(0);
  });

  it("gives no carve sparks in a manual", () => {
    const [a, b] = turn(8, 2.4);
    expect(skateTriggers(a, { ...b, manual: { balance: 0 } }, DT).carve).toBe(0);
  });

  it("draws no trail in the air (review of #516)", () => {
    const air = { ...rolling({ speed: 11 }), state: "air" };
    expect(skateTriggers(rolling({ speed: 11 }), air, DT, true).trail).toBe(false);
    expect(skateTriggers(air, rolling({ speed: 11 }), DT, false).trail).toBe(true);
  });

  it("starts the trails at the high limit and stops them under the low limit", () => {
    const at = (v, on) => skateTriggers(rolling({ speed: v }), rolling({ speed: v }), DT, on).trail;
    expect(at(8, false)).toBe(false);
    expect(at(8.6, false)).toBe(true);
    expect(at(8, true)).toBe(true);
    expect(at(7.4, true)).toBe(false);
    expect(skateTriggers(rolling({ speed: 11 }), rolling({ speed: 11, respawned: true }), DT, true).trail).toBe(false);
  });

  it("writes into the record of the caller", () => {
    const out = { grind: 9, carve: 9, side: 9, trail: true };
    expect(skateTriggers(rolling(), rolling(), DT, false, out)).toBe(out);
    expect(out).toEqual({ grind: 0, carve: 0, side: 0, trail: false });
  });
});

describe("skatePoints", () => {
  it("puts the skates side by side on the ground: left, then right", () => {
    // Yaw 0 heads +x; the skater's left is -z.
    const p = skatePoints(rolling({ position: [5, 1, 2] }), new Float32Array(6));
    expect([...p].map((v) => Number(v.toFixed(3)))).toEqual([5, 1, 1.85, 5, 1, 2.15]);
  });

  it("puts the skates in line on a rail", () => {
    const p = skatePoints(grinding(8, { position: [5, 1, 2] }), new Float32Array(6));
    expect([...p].map((v) => Number(v.toFixed(3)))).toEqual([5.2, 1, 2, 4.8, 1, 2]);
  });
});

describe("grind sparks", () => {
  it("leave the contact point backward along the rail, and up", () => {
    const pool = createSkatePool();
    for (let t = 0; t < 12; t += 1) emitGrindSparks(pool, grinding(8), 1, HIGH.grindSparks, DT);
    expect(pool.live).toBe(12);
    for (let i = 0; i < 12; i += 1) {
      expect(pool.kind[i]).toBe(KIND.grind);
      // Backward along the rail (-x).
      expect(pool.vel[i * 3]).toBeLessThan(-0.9);
      expect(Math.abs(pool.vel[i * 3 + 2])).toBeLessThanOrEqual(2.6);
      expect(pool.vel[i * 3 + 1]).toBeGreaterThan(0);
      // At the rail, at the front or the rear skate.
      expect(Math.abs(pool.pos[i * 3])).toBeCloseTo(SKATE_FX.stance.rail, 5);
      expect(pool.pos[i * 3 + 2]).toBe(0);
    }
  });

  it("draws as quads stretched along their travel", () => {
    const pool = createSkatePool();
    for (let t = 0; t < 6; t += 1) emitGrindSparks(pool, grinding(8), 1, HIGH.grindSparks, DT);
    const a = arrays();
    expect(writeSkateInstances(pool, a, 0, FX.burst.max, [0.8, 0.2, 0.2])).toBe(6);
    for (let i = 0; i < 6; i += 1) {
      expect(a.params[i * 4 + 2]).toBe(SKATE_SHAPES.streak);
      const half = Math.hypot(a.axis[i * 3], a.axis[i * 3 + 1], a.axis[i * 3 + 2]);
      // Longer than wide: at least 2 times.
      expect(half).toBeGreaterThan(2 * a.params[i * 4]);
      // The axis is the direction of travel.
      const v = [pool.vel[i * 3], pool.vel[i * 3 + 1], pool.vel[i * 3 + 2]];
      const dot = (a.axis[i * 3] * v[0] + a.axis[i * 3 + 1] * v[1] + a.axis[i * 3 + 2] * v[2]) / (half * Math.hypot(...v));
      expect(dot).toBeCloseTo(1, 5);
      expect([a.color[i * 3], a.color[i * 3 + 1], a.color[i * 3 + 2]].map((c) => Number(c.toFixed(2)))).toEqual(SPARK_COLOR);
    }
  });

  it("makes the tier's sparks per second, and fewer on the phone tier", () => {
    const high = createSkatePool();
    const phone = createSkatePool();
    for (let t = 0; t < 60; t += 1) {
      emitGrindSparks(high, grinding(8), 1, HIGH.grindSparks, DT);
      emitGrindSparks(phone, grinding(8), 1, PHONE.grindSparks, DT);
    }
    expect(high.spawned.grind).toBe(60);
    expect(phone.spawned.grind).toBe(24);
    expect(emitGrindSparks(createSkatePool(), grinding(8), 1, 0, DT)).toBe(0);
  });

  it("is the same for the same pool sequence", () => {
    const a = createSkatePool();
    const b = createSkatePool();
    for (const pool of [a, b]) for (let t = 0; t < 20; t += 1) emitGrindSparks(pool, grinding(8), 1, HIGH.grindSparks, DT);
    expect([...a.vel]).toEqual([...b.vel]);
  });
});

describe("carve sparks", () => {
  it("leave the wheels of the outer skate, outward", () => {
    const pool = createSkatePool();
    // A left turn at yaw 0: the outer skate is the right one, at +z.
    for (let t = 0; t < 30; t += 1) emitCarveSparks(pool, rolling({ speed: 9 }), 1, 1, HIGH.carveSparks, DT);
    // 40 sparks per second for 0.5 s.
    expect(pool.live).toBeGreaterThanOrEqual(19);
    expect(pool.live).toBeLessThanOrEqual(20);
    const xs = new Set();
    for (let i = 0; i < pool.live; i += 1) {
      expect(pool.kind[i]).toBe(KIND.carve);
      expect(pool.pos[i * 3 + 2]).toBeCloseTo(SKATE_FX.stance.half, 5);
      expect(pool.vel[i * 3 + 2]).toBeGreaterThan(1);
      expect(pool.vel[i * 3 + 1]).toBeGreaterThan(0);
      xs.add(Number(pool.pos[i * 3].toFixed(3)));
    }
    // The front wheel and the rear wheel.
    expect([...xs].sort()).toEqual([-0.11, 0.11]);
    const left = createSkatePool();
    emitCarveSparks(left, rolling({ speed: 9 }), 1, -1, 60, DT);
    expect(left.pos[2]).toBeCloseTo(-SKATE_FX.stance.half, 5);
    expect(left.vel[2]).toBeLessThan(-1);
  });
});

describe("the spark pool", () => {
  it("takes the oldest slot when it is full, and never grows", () => {
    const pool = createSkatePool();
    const before = { pos: pool.pos, vel: pool.vel, age: pool.age, life: pool.life };
    for (let t = 0; t < 500; t += 1) emitGrindSparks(pool, grinding(8), 1, 600, DT);
    expect(pool.live).toBe(SKATE_FX.budget.sparks);
    expect(pool.spawned.grind).toBe(5000);
    expect(pool.recycled).toBe(5000 - SKATE_FX.budget.sparks);
    expect(pool.pos).toBe(before.pos);
    expect(pool.pos.length).toBe(SKATE_FX.budget.sparks * 3);
    expect(pool.vel).toBe(before.vel);
    expect(pool.age).toBe(before.age);
    expect(pool.life).toBe(before.life);
  });

  it("ages the sparks in place: they move, fall, and free their slots", () => {
    const pool = createSkatePool();
    emitGrindSparks(pool, grinding(8), 1, 60, DT);
    const y0 = pool.pos[1];
    const vy0 = pool.vel[1];
    expect(stepSkatePool(pool, DT)).toBe(pool);
    expect(pool.vel[1]).toBeCloseTo(vy0 - SKATE_FX.grind.gravity * DT, 5);
    expect(pool.pos[1]).toBeCloseTo(y0 + pool.vel[1] * DT, 5);
    for (let t = 0; t < 40; t += 1) stepSkatePool(pool, DT);
    expect(pool.live).toBe(0);
    expect(skateInstanceCount(pool)).toBe(0);
  });

  it("stays still with a dt of 0 (a held picture)", () => {
    const pool = createSkatePool();
    emitGrindSparks(pool, grinding(8), 1, 60, DT);
    const pos = [...pool.pos];
    stepSkatePool(pool, 0);
    expect([...pool.pos]).toEqual(pos);
    expect(pool.time).toBe(0);
  });

  it("is used again after a reset", () => {
    const pool = createSkatePool();
    ride(pool, HIGH, 11, 120);
    for (let t = 0; t < 30; t += 1) emitGrindSparks(pool, grinding(8), 1, 60, DT);
    expect(skateInstanceCount(pool)).toBeGreaterThan(30);
    const arraysBefore = [pool.pos, pool.strips[0].pts];
    expect(resetSkatePool(pool)).toBe(pool);
    expect(skateInstanceCount(pool)).toBe(0);
    expect(pool.live).toBe(0);
    expect([pool.pos, pool.strips[0].pts]).toEqual(arraysBefore);
    for (let t = 0; t < 30; t += 1) emitGrindSparks(pool, grinding(8), 1, 60, DT);
    expect(pool.live).toBe(30);
  });
});

describe("skate trails", () => {
  it("draws no ribbon under the speed limit", () => {
    const pool = createSkatePool();
    ride(pool, HIGH, 7, 120);
    expect(skateInstanceCount(pool)).toBe(0);
    expect(pool.spawned.trail).toBe(0);
  });

  it("draws a ribbon behind each skate at high speed, inside the tier's sample count", () => {
    for (const [policy, segs] of [
      [HIGH, 10],
      [PHONE, 5],
    ]) {
      const pool = createSkatePool();
      const end = ride(pool, policy, 11, 240);
      const n = skateInstanceCount(pool);
      expect(n).toBeGreaterThanOrEqual(2 * (segs - 2));
      expect(n).toBeLessThanOrEqual(2 * segs);
      const a = arrays();
      expect(writeSkateInstances(pool, a, 0, FX.burst.max, [0.8, 0.3, 0.1])).toBe(n);
      const zs = new Set();
      for (let i = 0; i < n; i += 1) {
        expect(a.params[i * 4 + 2]).toBe(SKATE_SHAPES.ribbon);
        // Ribbon instances carry exact tail and head positions.
        expect(a.axis[i * 3 + 1]).toBeCloseTo(SKATE_FX.trail.lift, 5);
        expect(a.axis[i * 3]).toBeGreaterThan(a.center[i * 3]);
        expect(a.center[i * 3]).toBeLessThan(end.position[0]);
        expect(a.center[i * 3 + 1]).toBeCloseTo(SKATE_FX.trail.lift, 5);
        // The fade goes down toward the tail.
        expect(a.orient[i * 2]).toBeLessThanOrEqual(a.orient[i * 2 + 1]);
        expect([a.color[i * 3], a.color[i * 3 + 1], a.color[i * 3 + 2]].map((c) => Number(c.toFixed(2)))).toEqual([0.8, 0.3, 0.1]);
        zs.add(Number(a.center[i * 3 + 2].toFixed(3)));
      }
      // One ribbon at each skate.
      expect([...zs].sort()).toEqual([-0.15, 0.15]);
    }
  });

  it.each([5, 10])("shares both tapered edges on a tight sloped carve (%i slots)", (segs) => {
    const pool = createSkatePool();
    // Fill and wrap the ring, including a partial tip after the final turn.
    for (let i = 0; i <= 14; i++) {
      const t = 0.6 * i;
      sampleTrails(pool, rolling({ position: [500 + Math.sin(t), i / 10, 920 + Math.cos(t)], yaw: t }), true, segs);
    }
    const tip = rolling({ position: [500 + Math.sin(8.6), 1.45, 920 + Math.cos(8.6)], yaw: 8.6 });
    sampleTrails(pool, tip, true, segs);
    const a = arrays();
    const n = writeSkateInstances(pool, a, 0, FX.burst.max, [1, 1, 1]);
    expect(n).toBe(2 * segs);
    for (const start of [0, segs]) {
      expect(a.orient[start * 2 + 1]).toBe(1);
      expect(Math.hypot(a.edges[start * 4 + 2], a.edges[start * 4 + 3])).toBeCloseTo(SKATE_FX.trail.width, 6);
      for (let i = start; i < start + segs - 1; i++) {
        expect(a.center.slice(i * 3, i * 3 + 3)).toEqual(a.axis.slice(i * 3 + 3, i * 3 + 6));
        expect(a.edges.slice(i * 4, i * 4 + 2)).toEqual(a.edges.slice(i * 4 + 6, i * 4 + 8));
        expect(a.orient[i * 2]).toBe(a.orient[i * 2 + 3]);
        // A shared but collapsed edge would also pass equality.
        const w = Math.hypot(a.edges[i * 4], a.edges[i * 4 + 1]);
        expect(w).toBeGreaterThanOrEqual(0.99 * SKATE_FX.trail.width * a.orient[i * 2]);
        expect(w).toBeLessThan(1.42 * SKATE_FX.trail.width);
      }
    }
  });

  it("bounds a near reversal and skips a coincident tip", () => {
    const pool = createSkatePool();
    for (const x of [0, 1, 0.01]) sampleTrails(pool, rolling({ position: [x, 0, x === 0.01 ? 0.001 : 0] }), true, 10);
    const a = arrays();
    expect(writeSkateInstances(pool, a, 0, 96, [1, 1, 1])).toBe(4);
    expect(skateInstanceCount(pool)).toBe(4);
    expect(a.edges.every(v => Math.abs(v) <= 1.42 * SKATE_FX.trail.width)).toBe(true);
  });

  it.each([5, 10])("keeps the last contact, fades across a restart and never links through air (%i slots)", (segs) => {
    const pool = createSkatePool();
    const draw = () => {
      const a = arrays();
      const n = writeSkateInstances(pool, a, 0, 96, [1, 1, 1]);
      expect(n).toBe(skateInstanceCount(pool));
      expect(n).toBeLessThanOrEqual(2 * segs);
      return Array.from({ length: n }, (_, i) => [a.center[3 * i], a.axis[3 * i], a.params[4 * i + 1]]);
    };
    const at = x => rolling({ position: [x, 0, 0], speed: 10 });
    for (const x of [0, 0.5, 0.75]) sampleTrails(pool, at(x), true, segs);
    const air = { ...at(1), state: "air" };
    const policy = { trails: segs };
    observeSkate(pool, at(0.75), air, policy);
    expect(draw()[0][1]).toBe(0.75);
    stepSkatePool(pool, 0.1);
    observeSkate(pool, air, at(1.25), policy);
    observeSkate(pool, at(1.25), at(1.5), policy);
    const rows = draw();
    expect(rows.some(([x]) => x === 1.25)).toBe(true);
    expect(rows.every(([x, end]) => end <= 0.75 || x >= 1.25)).toBe(true);
    const alpha = () => draw().find(([, end]) => end === 0.75)[2];
    const first = alpha();
    expect(first).toBeLessThan(SKATE_FX.trail.opacity);
    stepSkatePool(pool, 0.1);
    expect(alpha()).toBeGreaterThan(0);
    expect(alpha()).toBeLessThan(first);
    stepSkatePool(pool, SKATE_FX.trail.life - 0.2);
    expect(draw().every(([x]) => x >= 1.25)).toBe(true);
  });

  it("fades and goes when the skater slows down", () => {
    const pool = createSkatePool();
    ride(pool, HIGH, 11, 120);
    expect(skateInstanceCount(pool)).toBeGreaterThan(10);
    ride(pool, HIGH, 5, 40, 22);
    expect(skateInstanceCount(pool)).toBe(0);
  });

  it("keeps rapid teleports separate as the phone ring wraps", () => {
    const pool = createSkatePool();
    const a = arrays();
    for (let jump = 0; jump < 12; jump++) {
      for (const dx of [0, 0.5, 0.75]) {
        sampleTrails(pool, rolling({ position: [10 * jump + dx, 0, 0] }), true, 5);
        stepSkatePool(pool, DT);
        const n = writeSkateInstances(pool, a, 0, 96, [1, 1, 1]);
        expect(n).toBe(skateInstanceCount(pool));
        expect(n).toBeLessThanOrEqual(10);
        if (jump && dx === 0) expect(n).toBeGreaterThan(0);
        for (let i = 0; i < n; i++) {
          expect(a.axis[3 * i] - a.center[3 * i]).toBeLessThanOrEqual(0.5);
        }
      }
    }
  });

  it("breaks the ribbon at a jump of the position (a respawn)", () => {
    const pool = createSkatePool();
    ride(pool, HIGH, 11, 60);
    sampleTrails(pool, rolling({ speed: 11, position: [500, 0, 0] }), true, 10);
    const a = arrays();
    const n = writeSkateInstances(pool, a, 0, FX.burst.max, [1, 1, 1]);
    for (let i = 0; i < n; i += 1) expect(Math.abs(a.axis[i * 3] - a.center[i * 3])).toBeLessThan(1);
  });
});

describe("the trails hold a picture (#502)", () => {
  const picture = (pool) => {
    const a = arrays();
    const n = writeSkateInstances(pool, a, 0, FX.burst.max, [1, 1, 1]);
    return JSON.stringify([n, skateInstanceCount(pool), [...a.center.subarray(0, n * 3)], [...a.axis.subarray(0, n * 3)], [...a.orient.subarray(0, n * 2)], [...a.edges.subarray(0, n * 4)], [...a.params.subarray(0, n * 4)]]);
  };
  // `ticks` simulation ticks with no effect time: the tip moves, and the
  // ride is long enough for a new sample (0.4 m).
  const ticksOnly = (pool, prev, ticks) => {
    let last = prev;
    for (let t = 1; t <= ticks; t += 1) {
      const next = rolling({ speed: 11, position: [prev.position[0] + 11 * DT * t, 0, 0], velocity: [11, 0, 0] });
      observeSkate(pool, last, next, HIGH, DT);
      last = next;
    }
    return last;
  };

  it("with no latch the ribbons draw from the simulation", () => {
    const pool = createSkatePool();
    const end = ride(pool, HIGH, 11, 120);
    const before = picture(pool);
    ticksOnly(pool, end, 1);
    expect(picture(pool)).not.toBe(before);
  });

  it("after a latch the simulation ticks do not move the ribbons; the next latch does", () => {
    const pool = createSkatePool();
    const end = ride(pool, HIGH, 11, 120);
    latchTrails(pool);
    const held = picture(pool);
    const samples = pool.spawned.trail;
    // 5 ticks at 11 m/s: 0.92 m, 2 new samples for each skate.
    ticksOnly(pool, end, 5);
    expect(pool.spawned.trail).toBeGreaterThan(samples);
    expect(picture(pool)).toBe(held);
    stepSkatePool(pool, 5 * DT);
    latchTrails(pool);
    const next = picture(pool);
    expect(next).not.toBe(held);
    // The new picture has the tip at the skates of the last tick.
    const fresh = createSkatePool();
    ticksOnly(fresh, ride(fresh, HIGH, 11, 120), 5);
    stepSkatePool(fresh, 5 * DT);
    expect(next).toBe(picture(fresh));
  });

  it("a held ribbon stays through a stop of the trail, and a reset removes it", () => {
    const pool = createSkatePool();
    const end = ride(pool, HIGH, 11, 120);
    latchTrails(pool);
    const held = picture(pool);
    sampleTrails(pool, end, false, 10);
    expect(picture(pool)).toBe(held);
    resetSkatePool(pool);
    expect(skateInstanceCount(pool)).toBe(0);
  });
});

describe("the shared budget", () => {
  it("writes at most the room that the older bursts left, and counts the rest", () => {
    const pool = createSkatePool();
    ride(pool, HIGH, 11, 120);
    for (let t = 0; t < 60; t += 1) emitGrindSparks(pool, grinding(8), 1, 600, DT);
    const want = skateInstanceCount(pool);
    expect(want).toBeGreaterThan(SKATE_FX.budget.sparks + 10);
    expect(want).toBeLessThanOrEqual(SKATE_FX.budget.sparks + SKATE_FX.budget.trail);
    const a = arrays();
    a.center.fill(7);
    // 90 older bursts: room for 6.
    expect(writeSkateInstances(pool, a, 90, FX.burst.max - 90, [1, 1, 1])).toBe(6);
    expect(pool.clipped).toBe(want - 6);
    // No write before `from`.
    expect(a.center[89 * 3]).toBe(7);
    expect(writeSkateInstances(pool, a, 96, 0, [1, 1, 1])).toBe(0);
  });

  it("the worst case of the skate effects fits in the pool with room for a burst", () => {
    expect(skateBudget(HIGH).total).toBeLessThanOrEqual(FX.burst.max - 40);
  });
});

describe("the effects layer", () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
  camera.position.set(0, 3, 6);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const make = (tier, opts = {}) => createEffects({ scene, camera, tier, win: { matchMedia: () => ({ matches: Boolean(opts.reduced) }) }, off: opts.off });

  // 2 s of a grind, then 2 s of a fast hard carve.
  function session(fx) {
    let prev = grinding(9);
    for (let t = 1; t <= 120; t += 1) {
      const next = grinding(9, { position: [9 * DT * t, 1, 0] });
      fx.observe(prev, next, [], DT);
      fx.update(DT, { skater: next });
      prev = next;
    }
    prev = rolling({ speed: 10 });
    for (let t = 1; t <= 120; t += 1) {
      const next = rolling({ speed: 10, yaw: 2.4 * DT * t, position: [t * 0.1, 0, 0] });
      fx.observe(prev, next, [], DT);
      fx.update(DT, { skater: next });
      prev = next;
    }
  }

  it("draws the sparks and the trails in the burst mesh, in 1 draw call's mesh", () => {
    const fx = make("high");
    session(fx);
    const info = fx.info;
    expect(info.triggers.grindSparks).toBe(120);
    expect(info.triggers.carveSparks).toBeGreaterThan(100);
    expect(info.triggers.trails).toBeGreaterThanOrEqual(1);
    expect(info.skate).toBeGreaterThan(10);
    expect(info.bursts).toBe(info.skate);
    expect(info.visible).toEqual({ screen: true, bursts: true });
    expect(fx.meshes).toHaveLength(2);
    expect(fx.meshes[1].geometry.instanceCount).toBe(info.bursts);
    fx.dispose();
  });

  it("never draws more than FX.burst.max instances, with the older bursts in the pool", () => {
    const fx = make("high");
    for (let i = 0; i < 200; i += 1) fx.burst({ position: [0, 1, 0], color: [0.8, 0.2, 0.2], shape: "petal", life: 60 });
    session(fx);
    const info = fx.info;
    expect(info.bursts).toBe(FX.burst.max);
    expect(info.skate).toBe(0);
    expect(info.pool.clipped).toBeGreaterThan(0);
    expect(fx.meshes[1].geometry.instanceCount).toBeLessThanOrEqual(FX.burst.max);
    // The instance buffers keep their size.
    expect(fx.meshes[1].geometry.getAttribute("axis").count).toBe(FX.burst.max);
    fx.dispose();
  });

  it("makes fewer sparks and shorter trails on the phone tier", () => {
    const high = make("high");
    const phone = make("phone");
    session(high);
    session(phone);
    expect(phone.info.pool.spawned.grind).toBeLessThanOrEqual(high.info.pool.spawned.grind / 2);
    expect(phone.info.pool.spawned.carve).toBeLessThanOrEqual(high.info.pool.spawned.carve / 2);
    expect(phone.info.pool.budget.trail).toBe(high.info.pool.budget.trail / 2);
    expect(phone.info.pool.spawned.grind).toBeGreaterThan(0);
    high.dispose();
    phone.dispose();
  });

  it("makes nothing on the low tier, with reduced motion, and with ?fx=0", () => {
    for (const fx of [make("low"), make("high", { reduced: true }), make("phone", { reduced: true }), make("high", { off: true })]) {
      session(fx);
      const info = fx.info;
      expect(info.pool.spawned).toEqual({ grind: 0, carve: 0, trail: 0 });
      expect(info.triggers.grindSparks + info.triggers.carveSparks + info.triggers.trails).toBe(0);
      expect(info.bursts).toBe(0);
      expect(info.visible.bursts).toBe(false);
      fx.dispose();
    }
  });

  it("empties the pool when the player turns reduced motion on, and uses it again after", () => {
    const fx = make("high");
    session(fx);
    expect(fx.info.pool.instances).toBeGreaterThan(0);
    fx.setReducedMotion(true);
    expect(fx.info.pool.instances).toBe(0);
    session(fx);
    expect(fx.info.bursts).toBe(0);
    fx.setReducedMotion(false);
    session(fx);
    expect(fx.info.skate).toBeGreaterThan(10);
    fx.dispose();
  });

  it("the screenshot hooks play each effect, and hold keeps it still", () => {
    for (const kind of ["grindSparks", "carveSparks", "trails"]) {
      const fx = make("high");
      fx.hold(true);
      fx.trigger(kind, [0, 0, 0], { skater: rolling({ speed: 10 }) });
      fx.update(DT, { skater: rolling({ speed: 10 }) });
      const n = fx.info.skate;
      expect(n).toBeGreaterThan(kind === "carveSparks" ? 5 : 8);
      fx.update(1, { skater: rolling({ speed: 10 }) });
      expect(fx.info.skate).toBe(n);
      fx.clear();
      fx.update(DT, { skater: rolling({ speed: 10 }) });
      expect(fx.info.skate).toBe(0);
      fx.dispose();
    }
  });
});
