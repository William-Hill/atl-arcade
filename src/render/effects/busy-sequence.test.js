import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { BUSY, busySequence, replaySequence } from "./busy-sequence.js";
import { createEffects } from "./effects-view.js";
import { carveAngle, SKATE_FX } from "./skate-fx.js";
import { landingRead } from "./landing-read.js";
import { effectTriggers } from "./fx.js";
import { feelTriggers } from "./feel.js";

function layer(tier, opts = {}) {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
  camera.position.set(-7, 2.6, 0);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld(true);
  const fx = createEffects({ camera, tier, win: null, ...opts });
  fx.hold(true);
  return { fx, camera };
}

describe("busySequence (#495)", () => {
  it("is the same on each call, and one cycle has each event one time", () => {
    const a = busySequence();
    expect(busySequence()).toEqual(a);
    expect(a.states).toHaveLength(BUSY.ticks + 1);
    const cycle = a.states.slice(1, BUSY.cycle + 1);
    expect(cycle.filter((s) => s.justLanded)).toHaveLength(1);
    expect(cycle.filter((s) => s.justFell)).toHaveLength(1);
    // Ticks 1 to 39, and tick 120: the start of the next cycle.
    expect(cycle.filter((s) => s.state === "grind")).toHaveLength(40);
    expect(cycle.filter((s) => s.wallSlide)).toHaveLength(60);
    expect(a.moves.slice(1, BUSY.cycle + 1).filter((m) => m.length)).toHaveLength(4);
    expect(a.claims.slice(1, BUSY.cycle + 1).filter(Boolean)).toHaveLength(1);
  });

  it("asks for each effect: a grind start, a hard landing with dust, a bail, a wall slide and a carve", () => {
    const { states, moves } = busySequence();
    const seen = new Set();
    for (let t = 1; t <= BUSY.ticks; t += 1) {
      const prev = states[t - 1];
      const next = states[t];
      for (const e of effectTriggers(prev, next, moves[t])) seen.add(e.reason);
      const read = landingRead(prev, next);
      if (read) seen.add(`${read.kind}:${read.phase}`);
      const feel = feelTriggers(prev, next);
      if (feel.land?.strength > 0) seen.add("dust");
      if (feel.slide?.strength > 0) seen.add("sparks");
      if (Math.abs(carveAngle(prev, next, BUSY.tick)) >= SKATE_FX.carve.minAngle) seen.add("carve");
    }
    expect([...seen].sort()).toEqual(["bail:fall", "beat", "carve", "dust", "grind", "hard:touchdown", "land", "sparks"]);
    // The speed is over the start of the speed lines and of the trails.
    expect(BUSY.speed).toBeGreaterThan(9.5);
  });

  it("moves at the speed along the yaw, with no jump", () => {
    const { states } = busySequence();
    for (let t = 1; t <= BUSY.ticks; t += 1) {
      const a = states[t - 1].position;
      const b = states[t].position;
      expect(Math.hypot(b[0] - a[0], b[2] - a[2])).toBeCloseTo(BUSY.speed * BUSY.tick, 6);
      expect((b[0] - a[0]) / (BUSY.speed * BUSY.tick)).toBeCloseTo(Math.cos(states[t].yaw), 6);
      expect((b[2] - a[2]) / (BUSY.speed * BUSY.tick)).toBeCloseTo(-Math.sin(states[t].yaw), 6);
    }
  });

  it("an anchor puts the skater of one tick at a position and a yaw", () => {
    const anchor = { tick: 108, position: [40, 3, -20], yaw: 1.1 };
    const { states } = busySequence({ ticks: 150, anchor });
    expect(states[108].position[0]).toBeCloseTo(40, 6);
    expect(states[108].position[1]).toBe(3);
    expect(states[108].position[2]).toBeCloseTo(-20, 6);
    expect(states[108].yaw).toBeCloseTo(1.1, 9);
    // The same path, moved and turned: the steps keep their length.
    const plain = busySequence({ ticks: 150 }).states;
    const d = (s, i, j) => Math.hypot(s[i].position[0] - s[j].position[0], s[i].position[2] - s[j].position[2]);
    expect(d(states, 0, 108)).toBeCloseTo(d(plain, 0, 108), 6);
    expect(d(states, 150, 30)).toBeCloseTo(d(plain, 150, 30), 6);
  });
});

describe("replaySequence (#495)", () => {
  it("starts each emitter of the phone tier and puts the camera back", () => {
    const { fx, camera } = layer("phone");
    const home = camera.position.clone();
    const seen = [];
    replaySequence(fx, busySequence(), { camera, cameraTick: 0, each: (t) => seen.push(t) });
    expect(seen).toHaveLength(BUSY.ticks);
    expect(camera.position.distanceTo(home)).toBe(0);
    const { triggers, landings, pool, burstPool, impacts } = fx.info;
    expect(triggers).toMatchObject({ land: 2, grind: 2, beat: 8, dust: 2, landRing: 2, skid: 2 });
    expect(triggers.sparks).toBe(120);
    expect(triggers.grindSparks).toBeGreaterThan(60);
    expect(triggers.carveSparks).toBeGreaterThan(20);
    expect(triggers.trails).toBeGreaterThanOrEqual(1);
    expect(landings).toMatchObject({ hard: 2, bail: 2 });
    expect(impacts).toBe(2);
    expect(pool.spawned.carve).toBeGreaterThan(0);
    expect(pool.clipped).toBe(0);
    expect(burstPool.spawned).toBeGreaterThan(240);
    fx.dispose();
  });

  it("gives the same fill on each run, and an impact frame lasts the frames of the tier", () => {
    const run = () => {
      const { fx, camera } = layer("phone");
      const fills = [];
      const spikes = [];
      replaySequence(fx, busySequence(), {
        camera,
        cameraTick: 0,
        each: () => {
          fills.push(fx.estimateFill().fill);
          spikes.push(fx.info.spikes > 0);
        },
      });
      fx.dispose();
      return { fills, spikes };
    };
    const a = run();
    expect(run().fills).toEqual(a.fills);
    expect(Math.max(...a.fills)).toBeGreaterThan(0.05);
    // The phone tier: 2 frames of spikes for each of the 2 hard landings.
    expect(a.spikes.filter(Boolean)).toHaveLength(4);
    expect(a.spikes[100]).toBe(true);
    expect(a.spikes[101]).toBe(true);
    expect(a.spikes[102]).toBe(false);
  });

  it("the low tier and reduced motion draw nothing", () => {
    for (const make of [() => layer("low"), () => layer("high")]) {
      const { fx, camera } = make();
      if (fx.policy.enabled) fx.setReducedMotion(true);
      let most = 0;
      replaySequence(fx, busySequence(), { camera, cameraTick: 0, each: () => (most = Math.max(most, fx.estimateFill().fill)) });
      expect(most).toBe(0);
      expect(fx.info.bursts).toBe(0);
      fx.dispose();
    }
  });

  it("can stop at a tick: the layer holds the effects of that tick", () => {
    const { fx, camera } = layer("phone");
    replaySequence(fx, busySequence({ ticks: 108 }), { camera });
    const at = fx.estimateFill().fill;
    const live = fx.info.bursts;
    expect(live).toBeGreaterThan(10);
    // A frame of the game while the layer is held: no change.
    fx.update(0.016, { skater: busySequence({ ticks: 108 }).states[108] });
    expect(fx.info.bursts).toBe(live);
    expect(fx.estimateFill().fill).toBeCloseTo(at, 9);
    fx.dispose();
  });
});
