import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { BURST_SHAPES, createBurstPool, resetBurstPool, spawnBurst, stepBurstPool, writeBurstInstances } from "./burst-pool.js";
import { FX, burstAlpha, burstScale, effectsPolicy } from "./fx.js";
import { dustSpecs, sparkSpecs } from "./feel.js";
import { landingSpecs } from "./landing-read.js";
import { createEffects } from "./effects-view.js";

const DT = 1 / 60;

function arrays(n = FX.burst.max) {
  return { center: new Float32Array(n * 3), color: new Float32Array(n * 3), params: new Float32Array(n * 4), orient: new Float32Array(n * 2) };
}

// Every value of slot `i`, as plain numbers.
function slot(pool, i) {
  const i3 = i * 3;
  return {
    pos: [...pool.pos.subarray(i3, i3 + 3)],
    vel: [...pool.vel.subarray(i3, i3 + 3)],
    color: [...pool.color.subarray(i3, i3 + 3)],
    t: pool.t[i],
    life: pool.life[i],
    gravity: pool.gravity[i],
    size: pool.size[i],
    spin: pool.spin[i],
    rotation: pool.rotation[i],
    opacity: pool.opacity[i],
    shape: pool.shape[i],
    core: pool.core[i],
    flat: pool.flat[i],
  };
}

// A particle that sets every field to a value that is not the default.
const FULL = { position: [1, 2, 3], velocity: [4, 5, 6], gravity: 9, color: [0.25, 0.5, 0.75], shape: "petal", size: 2, life: 0.5, core: true, spin: 3, rotation: 1.5, flat: true, opacity: 0.5 };

describe("the burst pool", () => {
  it("makes its arrays once, for FX.burst.max particles", () => {
    const pool = createBurstPool();
    expect(pool.max).toBe(FX.burst.max);
    expect(pool.pos).toHaveLength(FX.burst.max * 3);
    expect(pool.live).toBe(0);
    const kept = [pool.pos, pool.vel, pool.color, pool.t, pool.life, pool.shape, pool.born];
    for (let i = 0; i < 500; i += 1) {
      spawnBurst(pool, FULL);
      stepBurstPool(pool, DT);
    }
    resetBurstPool(pool);
    for (const [i, a] of [pool.pos, pool.vel, pool.color, pool.t, pool.life, pool.shape, pool.born].entries()) expect(a).toBe(kept[i]);
  });

  it("a particle lives for its life, and then its slot is free", () => {
    const pool = createBurstPool();
    const i = spawnBurst(pool, { position: [1, 2, 3], color: [1, 1, 1] });
    expect(pool.life[i]).toBeCloseTo(FX.burst.life, 6);
    stepBurstPool(pool, FX.burst.life * 0.9);
    expect(pool.live).toBe(1);
    stepBurstPool(pool, FX.burst.life * 0.2);
    expect(pool.live).toBe(0);
    expect(pool.life[i]).toBe(0);
  });

  it("a particle with a velocity and a gravity moves (petals, #221)", () => {
    const pool = createBurstPool();
    const i = spawnBurst(pool, { position: [0, 3, 0], velocity: [1, 0, 0], gravity: 2, life: 2, shape: "petal" });
    stepBurstPool(pool, 0.5);
    expect(pool.pos[i * 3]).toBeCloseTo(0.5, 5);
    // The same step as the list before #492: the velocity changes first.
    expect(pool.pos[i * 3 + 1]).toBeCloseTo(3 - 2 * 0.5 * 0.5, 5);
    expect(pool.shape[i]).toBe(BURST_SHAPES.petal);
  });

  it("a particle with no velocity does not move, also with a gravity", () => {
    const pool = createBurstPool();
    const i = spawnBurst(pool, { position: [1, 2, 3], gravity: 5, life: 2 });
    stepBurstPool(pool, 0.5);
    expect(slot(pool, i).pos).toEqual([1, 2, 3]);
  });

  it("a spec with no life makes no particle", () => {
    const pool = createBurstPool();
    expect(spawnBurst(pool, { position: [0, 0, 0], life: 0 })).toBe(-1);
    expect(pool.live).toBe(0);
    expect(pool.spawned).toBe(0);
  });

  it("the cap: never more live particles than `max`, and the oldest goes first", () => {
    const pool = createBurstPool();
    for (let i = 0; i < FX.burst.max + 5; i += 1) {
      spawnBurst(pool, { position: [i, 0, 0], life: 10 });
      expect(pool.live).toBeLessThanOrEqual(FX.burst.max);
    }
    expect(pool.live).toBe(FX.burst.max);
    expect(pool.peak).toBe(FX.burst.max);
    expect(pool.spawned).toBe(FX.burst.max + 5);
    expect(pool.recycled).toBe(5);
    // The particles 0 to 4 went; the particles 5 to 100 stay.
    const xs = [];
    for (let i = 0; i < pool.max; i += 1) xs.push(pool.pos[i * 3]);
    expect(xs.sort((a, b) => a - b)).toEqual(Array.from({ length: FX.burst.max }, (_, i) => i + 5));
  });

  it("a full pool keeps a long particle that is newer than a short one", () => {
    const pool = createBurstPool(4);
    spawnBurst(pool, { position: [0, 0, 0], life: 0.2 });
    spawnBurst(pool, { position: [1, 0, 0], life: 5 });
    spawnBurst(pool, { position: [2, 0, 0], life: 0.2 });
    spawnBurst(pool, { position: [3, 0, 0], life: 5 });
    // The short particles end; their slots are free, and the long ones stay.
    stepBurstPool(pool, 0.3);
    expect(pool.live).toBe(2);
    spawnBurst(pool, { position: [4, 0, 0], life: 5 });
    spawnBurst(pool, { position: [5, 0, 0], life: 5 });
    expect(pool.recycled).toBe(0);
    expect(pool.live).toBe(4);
    // Full: the next spawn takes the slot of the oldest particle (x = 1).
    const i = spawnBurst(pool, { position: [6, 0, 0], life: 5 });
    expect(i).toBe(1);
    expect(pool.recycled).toBe(1);
    expect([0, 1, 2, 3].map((k) => pool.pos[k * 3]).sort()).toEqual([3, 4, 5, 6]);
  });

  it("a slot that is used again keeps nothing of the particle before", () => {
    const pool = createBurstPool(1);
    const i = spawnBurst(pool, FULL);
    stepBurstPool(pool, 0.1);
    expect(slot(pool, i)).toMatchObject({ gravity: 9, size: 2, spin: 3, shape: BURST_SHAPES.petal, core: 1, flat: 1 });
    expect(pool.t[i]).toBeGreaterThan(0);
    // The slot is free after the life.
    stepBurstPool(pool, 1);
    expect(pool.live).toBe(0);
    // A particle with only a position: every field is the default.
    expect(spawnBurst(pool, { position: [7, 8, 9] }, [0.1, 0.2, 0.3])).toBe(i);
    const fresh = slot(pool, i);
    expect(fresh.pos).toEqual([7, 8, 9]);
    expect(fresh.vel).toEqual([0, 0, 0]);
    expect(fresh.color.map((v) => Number(v.toFixed(4)))).toEqual([0.1, 0.2, 0.3]);
    expect(fresh).toMatchObject({ t: 0, gravity: 0, spin: 0, rotation: 0, opacity: 1, shape: BURST_SHAPES.star, core: 0, flat: 0 });
    expect(fresh.life).toBeCloseTo(FX.burst.life, 6);
    expect(fresh.size).toBeCloseTo(FX.burst.size, 6);
    // It does not move: the velocity and the gravity of FULL are gone.
    stepBurstPool(pool, 0.1);
    expect(slot(pool, i).pos).toEqual([7, 8, 9]);
  });

  it("a slot that a spawn takes from a live particle resets also", () => {
    const pool = createBurstPool(1);
    spawnBurst(pool, FULL);
    stepBurstPool(pool, 0.1);
    const i = spawnBurst(pool, { position: [0, 0, 0] });
    expect(pool.recycled).toBe(1);
    expect(pool.live).toBe(1);
    expect(slot(pool, i)).toMatchObject({ t: 0, vel: [0, 0, 0], gravity: 0, spin: 0, rotation: 0, opacity: 1, shape: BURST_SHAPES.star, core: 0, flat: 0 });
  });

  it("the same slot gives the same picture each time it is used (200 times)", () => {
    const pool = createBurstPool(3);
    const a = arrays(3);
    const pictures = new Set();
    for (let round = 0; round < 200; round += 1) {
      for (const spec of sparkSpecs([0, 0, 0], [1, 0], 1, 3, 4)) spawnBurst(pool, spec);
      for (let t = 0; t < 6; t += 1) stepBurstPool(pool, DT);
      expect(writeBurstInstances(pool, a)).toBe(3);
      pictures.add(JSON.stringify([[...a.center], [...a.params], [...a.orient]]));
      // To the end of the life: all 3 slots are free again.
      stepBurstPool(pool, 1);
      expect(pool.live).toBe(0);
    }
    expect(pictures.size).toBe(1);
    expect(pool.spawned).toBe(600);
    expect(pool.recycled).toBe(0);
  });

  it("resetBurstPool() empties the pool, and the pool works again", () => {
    const pool = createBurstPool();
    for (const spec of dustSpecs([0, 0, 0], 1, 7, 1)) spawnBurst(pool, spec);
    expect(pool.live).toBe(7);
    resetBurstPool(pool);
    expect(pool.live).toBe(0);
    expect(writeBurstInstances(pool, arrays())).toBe(0);
    expect(spawnBurst(pool, { position: [0, 0, 0] })).toBe(0);
    expect(pool.live).toBe(1);
  });

  it("writes the instances with the envelope, the opacity, the shape and the core", () => {
    const pool = createBurstPool();
    spawnBurst(pool, FULL);
    spawnBurst(pool, { position: [9, 9, 9], shape: "ring" }, [0.5, 0.5, 0.5]);
    stepBurstPool(pool, 0.25);
    const a = arrays();
    a.center.fill(7);
    expect(writeBurstInstances(pool, a)).toBe(2);
    const u = 0.25 / FULL.life;
    expect(a.params[0]).toBeCloseTo(FULL.size * burstScale(u), 5);
    expect(a.params[1]).toBeCloseTo(burstAlpha(u) * FULL.opacity, 5);
    expect(a.params[2]).toBe(BURST_SHAPES.petal);
    expect(a.params[3]).toBeCloseTo(FX.emissive.core, 5);
    expect(a.orient[0]).toBeCloseTo(FULL.rotation + FULL.spin * 0.25, 5);
    expect(a.orient[1]).toBe(1);
    expect([...a.color.subarray(0, 3)]).toEqual([0.25, 0.5, 0.75]);
    expect(a.params[6]).toBe(BURST_SHAPES.ring);
    expect(a.params[7]).toBe(0);
    expect(a.orient[3]).toBe(0);
    expect([...a.color.subarray(3, 6)]).toEqual([0.5, 0.5, 0.5]);
    // No write after the last instance, and no more than the room.
    expect(a.center[6]).toBe(7);
    expect(writeBurstInstances(pool, a, 0, 1)).toBe(1);
    expect(writeBurstInstances(pool, a, 0, 0)).toBe(0);
  });
});

describe("the burst pool in the effects layer", () => {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
  camera.position.set(0, 3, 6);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld(true);
  const rolling = (tick, over = {}) => ({ state: "rolling", tick, position: [tick * 0.15, 0, 0], velocity: [9, 0, 0], speed: 9, yaw: 0, airTime: 0, ...over });

  it("a stress run of landings and wall slides stays under the cap, and the layer draws the live particles", () => {
    const fx = createEffects({ camera, tier: "high", win: null });
    const high = effectsPolicy("high");
    let most = 0;
    for (let t = 1; t <= 600; t += 1) {
      const air = t % 20 === 19;
      const prev = (t - 1) % 20 === 19 ? rolling(t - 1, { state: "air", airTime: 1.2, velocity: [9, -9, 0] }) : rolling(t - 1, { wallSlide: true });
      const next = air ? rolling(t, { state: "air", airTime: 1.2, velocity: [9, -9, 0] }) : rolling(t, { wallSlide: true, justLanded: t % 20 === 0 });
      fx.observe(prev, next, [{ onBeat: true }], DT);
      // More than a game asks for: a skid on each tick.
      for (const spec of landingSpecs({ kind: "bail", phase: "fall" }, next.position, [1, 0], high, t)) fx.burst(spec);
      fx.update(DT, { skater: next });
      const info = fx.info;
      expect(info.burstPool.live).toBeLessThanOrEqual(FX.burst.max);
      expect(info.live).toBe(info.burstPool.live);
      expect(info.bursts).toBeLessThanOrEqual(FX.burst.max);
      expect(fx.meshes[1].geometry.instanceCount).toBe(info.bursts);
      most = Math.max(most, info.burstPool.live);
    }
    const pool = fx.info.burstPool;
    expect(most).toBe(FX.burst.max);
    expect(pool.max).toBe(FX.burst.max);
    expect(pool.spawned).toBeGreaterThan(5000);
    expect(pool.recycled).toBeGreaterThan(1000);
    // clear() empties the pool; the next landing uses it again.
    fx.clear();
    fx.update(DT, { skater: rolling(601) });
    expect(fx.info.burstPool.live).toBe(0);
    expect(fx.info.bursts).toBe(0);
    fx.trigger("dust", [0, 0, 0], { strength: 1 });
    fx.update(DT, { skater: rolling(602) });
    expect(fx.info.burstPool.live).toBe(high.dust);
    fx.dispose();
  });

  it("reduced motion, the low tier and ?fx=0 spawn nothing, and reduced motion empties the pool", () => {
    for (const opts of [{ tier: "low" }, { tier: "high", off: true }]) {
      const fx = createEffects({ camera, win: null, ...opts });
      for (let t = 1; t <= 60; t += 1) {
        fx.observe(rolling(t - 1, { wallSlide: true }), rolling(t, { wallSlide: true, justLanded: t % 10 === 0 }), [{ onBeat: true }], DT);
        fx.update(DT, { skater: rolling(t) });
      }
      expect(fx.info.burstPool).toMatchObject({ live: 0, spawned: 0, recycled: 0 });
      fx.dispose();
    }
    const fx = createEffects({ camera, tier: "high", win: null });
    for (let t = 1; t <= 30; t += 1) fx.observe(rolling(t - 1, { wallSlide: true }), rolling(t, { wallSlide: true }), [], DT);
    const before = fx.info.burstPool;
    expect(before.live).toBeGreaterThan(20);
    fx.setReducedMotion(true);
    expect(fx.info.burstPool.live).toBe(0);
    for (let t = 31; t <= 90; t += 1) {
      fx.observe(rolling(t - 1, { wallSlide: true }), rolling(t, { wallSlide: true, justLanded: t % 10 === 0 }), [{ onBeat: true }], DT);
      fx.update(DT, { skater: rolling(t) });
    }
    expect(fx.info.burstPool).toMatchObject({ live: 0, spawned: before.spawned });
    expect(fx.info.bursts).toBe(0);
    // Motion on again: the pool works again.
    fx.setReducedMotion(false);
    fx.observe(rolling(90, { wallSlide: true }), rolling(91, { wallSlide: true }), [], DT);
    expect(fx.info.burstPool.live).toBe(effectsPolicy("high").sparks);
    fx.dispose();
  });
});
