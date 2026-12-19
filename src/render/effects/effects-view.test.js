import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createEffects, watchReducedMotion } from "./effects-view.js";
import { screenAnchor } from "./fx.js";

// A fake window with a prefers-reduced-motion media query that a test can flip.
function fakeWindow(matches) {
  const listeners = new Set();
  const mq = {
    matches,
    addEventListener: (type, fn) => type === "change" && listeners.add(fn),
    removeEventListener: (type, fn) => type === "change" && listeners.delete(fn),
  };
  const queries = [];
  return {
    queries,
    listeners,
    matchMedia: (q) => {
      queries.push(q);
      return mq;
    },
    flip(value) {
      mq.matches = value;
      for (const fn of [...listeners]) fn({ matches: value });
    },
  };
}

describe("watchReducedMotion", () => {
  it("reads the query at the start", () => {
    const win = fakeWindow(true);
    expect(watchReducedMotion(win).reduced).toBe(true);
    expect(win.queries).toEqual(["(prefers-reduced-motion: reduce)"]);
    expect(watchReducedMotion(fakeWindow(false)).reduced).toBe(false);
  });

  it("calls onChange when the setting changes, and stop() removes the listener", () => {
    const win = fakeWindow(false);
    const seen = [];
    const w = watchReducedMotion(win, (r) => seen.push(r));
    win.flip(true);
    win.flip(false);
    expect(seen).toEqual([true, false]);
    w.stop();
    expect(win.listeners.size).toBe(0);
    win.flip(true);
    expect(seen).toEqual([true, false]);
  });

  it("is false with no window or no matchMedia", () => {
    expect(watchReducedMotion(undefined).reduced).toBe(false);
    expect(watchReducedMotion({}).reduced).toBe(false);
    expect(() => watchReducedMotion({}).stop()).not.toThrow();
  });

  it("the effects layer turns off live when the setting changes", () => {
    const win = fakeWindow(false);
    const fx = createEffects({ tier: "high", win });
    expect(fx.policy.enabled).toBe(true);
    win.flip(true);
    expect(fx.reducedMotion).toBe(true);
    expect(fx.policy.enabled).toBe(false);
    fx.dispose();
    expect(win.listeners.size).toBe(0);
  });

  it("the player's choice wins over the media query, and null follows it again (#97)", () => {
    const win = fakeWindow(true);
    const fx = createEffects({ tier: "high", win });
    expect(fx.policy.enabled).toBe(false);
    fx.setReducedMotion(false);
    expect(fx.reducedMotion).toBe(false);
    expect(fx.deviceReducedMotion).toBe(true);
    expect(fx.policy.enabled).toBe(true);
    win.flip(false);
    win.flip(true);
    expect(fx.reducedMotion).toBe(false);
    fx.setReducedMotion(true);
    expect(fx.policy.enabled).toBe(false);
    fx.setReducedMotion(null);
    win.flip(false);
    expect(fx.reducedMotion).toBe(false);
    expect(fx.policy.enabled).toBe(true);
    fx.dispose();
  });
});

describe("screen anchor", () => {
  it("keeps a point in front as it is", () => {
    expect(screenAnchor(0.3, -0.2, false)).toEqual({ x: 0.3, y: -0.2 });
  });

  it("turns a point behind the camera back and puts it at the frame edge", () => {
    // Behind and to the right projects to the left: the anchor goes right.
    const a = screenAnchor(-0.4, 0.1, true);
    expect(a.x).toBeCloseTo(1, 9);
    expect(a.y).toBeCloseTo(-0.25, 9);
    expect(screenAnchor(-3, 0, true)).toEqual({ x: 3, y: -0 });
    expect(screenAnchor(0, 0, true)).toEqual({ x: 0, y: -1 });
  });

  it("the layer uses the unmirrored side for a skater behind the camera", () => {
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
    camera.position.set(0, 1, 0);
    camera.lookAt(0, 1, -10);
    camera.updateMatrixWorld();
    const fx = createEffects({ camera, tier: "high", win: fakeWindow(false) });
    fx.trigger("speed");
    // Behind the camera (+z) and to its right (+x).
    fx.update(1 / 60, { skater: { position: [3, 0.1, 4], speed: 20 } });
    expect(fx.info.lines).toBeGreaterThan(0);
    fx.dispose();
  });
});

describe("game-feel particles (#105)", () => {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
  const base = (over = {}) => ({ position: [0, 0, -5], velocity: [0, 0, 0], speed: 0, yaw: 0, ...over });

  it("a hard landing spawns dust; a step down does not", () => {
    const fx = createEffects({ camera, tier: "high", win: fakeWindow(false) });
    fx.observe(base({ velocity: [0, -1, 0] }), base({ justLanded: true }));
    expect(fx.info.triggers.dust).toBe(0);
    fx.observe(base({ velocity: [0, -9, 0] }), base({ justLanded: true }));
    expect(fx.info.triggers.dust).toBe(1);
    fx.update(1 / 60, { skater: base() });
    expect(fx.info.bursts).toBeGreaterThanOrEqual(7);
    fx.dispose();
  });

  it("a wall slide spawns sparks each tick, fewer on phone, none on low", () => {
    const counts = {};
    for (const tier of ["low", "phone", "high"]) {
      const fx = createEffects({ camera, tier, win: fakeWindow(false) });
      for (let i = 0; i < 4; i += 1) fx.observe(base({ speed: 8 }), base({ wallSlide: true, speed: 8, velocity: [8, 0, 0], tick: i }));
      fx.update(1 / 120, { skater: base() });
      counts[tier] = fx.info.bursts;
      fx.dispose();
    }
    expect(counts.low).toBe(0);
    expect(counts.phone).toBe(8);
    expect(counts.high).toBe(12);
  });

  it("reduced motion turns the dust and sparks off", () => {
    const fx = createEffects({ camera, tier: "high", win: fakeWindow(true) });
    fx.observe(base({ velocity: [0, -9, 0] }), base({ justLanded: true, wallSlide: true, speed: 8 }));
    fx.update(1 / 60, { skater: base() });
    expect(fx.info.bursts).toBe(0);
    fx.dispose();
  });
});

describe("the effect clock in the layer (#502)", () => {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
  const base = (over = {}) => ({ position: [0, 0, -5], velocity: [0, 0, 0], speed: 0, yaw: 0, ...over });
  const hardLanding = [base({ state: "air", airFrom: "jump", airTime: 1, velocity: [0, -9, 0] }), base({ justLanded: true })];
  const frames = (fx, n) => {
    for (let i = 0; i < n; i += 1) fx.update(1 / 60, { skater: base() });
  };

  it("the default is smooth, and the setting selects stepped", () => {
    const smooth = createEffects({ camera, tier: "high", win: fakeWindow(false) });
    expect(smooth.info.clock.mode).toBe("smooth");
    frames(smooth, 7);
    expect(smooth.info.clock.shown).toBeCloseTo(7 / 60, 9);
    smooth.setTime("stepped");
    expect(smooth.info.clock.mode).toBe("stepped");
    smooth.dispose();

    const stepped = createEffects({ camera, tier: "high", time: "stepped", win: fakeWindow(false) });
    frames(stepped, 7);
    // floor(7 / 60 * 12) / 12 = 1 / 12.
    expect(stepped.info.clock.shown).toBeCloseTo(1 / 12, 9);
    expect(stepped.info.clock.time).toBeCloseTo(7 / 60, 9);
    stepped.dispose();
  });

  it("stepped: a particle holds its place between two steps", () => {
    const fx = createEffects({ camera, tier: "high", time: "stepped", win: fakeWindow(false) });
    fx.burst({ position: [0, 1, -5], velocity: [6, 0, 0], shape: "puff", color: [0.5, 0.5, 0.5], life: 5 });
    const xs = [];
    const center = fx.meshes[1].geometry.getAttribute("center");
    for (let i = 0; i < 12; i += 1) {
      fx.update(1 / 60, { skater: base() });
      xs.push(center.array[0]);
    }
    // 12 frames at 60 a second: 2 steps of 1/12 s, so 2 places after the start.
    expect(new Set(xs.map((x) => x.toFixed(6))).size).toBe(3);
    expect(xs.at(-1)).toBeCloseTo(6 * (2 / 12), 6);
    fx.dispose();
  });

  // A ride east at 11 m/s, one simulation tick and one frame of 1/60 s for
  // each step. Returns the trail instances of each frame as text.
  const trailRide = (fx, ticks, onTick = () => {}) => {
    const at = (t) => base({ state: "rolling", speed: 11, position: [(11 * t) / 60, 0, -5], velocity: [11, 0, 0] });
    const center = fx.meshes[1].geometry.getAttribute("center");
    const axis = fx.meshes[1].geometry.getAttribute("axis");
    const pictures = [];
    for (let t = 1; t <= ticks; t += 1) {
      fx.observe(at(t - 1), at(t));
      onTick(t);
      fx.update(1 / 60, { skater: at(t) });
      // The skate instances are the last of the burst mesh.
      const info = fx.info;
      const from = info.bursts - info.skate;
      pictures.push(JSON.stringify([info.skate, [...center.array.subarray(from * 3, info.bursts * 3)], [...axis.array.subarray(from * 3, info.bursts * 3)]]));
    }
    return pictures;
  };

  it("stepped: the skate trails hold each picture for 1/12 s", () => {
    const smooth = createEffects({ camera, tier: "high", win: fakeWindow(false) });
    const moving = trailRide(smooth, 124).slice(64);
    // Smooth: the tip moves on each frame.
    expect(new Set(moving).size).toBe(60);
    smooth.dispose();

    const fx = createEffects({ camera, tier: "high", time: "stepped", win: fakeWindow(false) });
    // The time steps on each 5th frame, so frame 65 starts a picture.
    const held = trailRide(fx, 124).slice(64);
    expect(fx.info.triggers.trails).toBe(1);
    expect(fx.info.skate).toBeGreaterThan(0);
    // 60 frames at 60 a second: 12 pictures, each for 5 frames.
    expect(new Set(held).size).toBe(12);
    for (let i = 0; i < 60; i += 5) expect(new Set(held.slice(i, i + 5)).size).toBe(1);
    fx.dispose();
  });

  it("a cosmetic hit stop holds the skate trails, also with smooth time", () => {
    const fx = createEffects({ camera, tier: "high", win: fakeWindow(false) });
    // The hard landing comes on tick 90: 80 ms of hit stop. The stop ends in
    // the frame of tick 94 (5 frames of 16.7 ms), so 4 frames have no time.
    const pictures = trailRide(fx, 100, (t) => t === 90 && fx.observe(...hardLanding));
    expect(fx.info.clock.stops).toBe(1);
    expect(fx.info.clock.stopLeft).toBe(0);
    const stop = pictures.slice(88, 93);
    expect(new Set(stop).size).toBe(1);
    expect(pictures[87]).not.toBe(pictures[88]);
    expect(new Set(pictures.slice(93)).size).toBe(7);
    fx.dispose();
  });

  it("a grind start and a hard landing start a hit stop that holds the particles", () => {
    for (const time of ["smooth", "stepped"]) {
      const fx = createEffects({ camera, tier: "high", time, win: fakeWindow(false) });
      fx.observe(base({ state: "air" }), base({ state: "grind", justSnapped: true }));
      expect(fx.hitStopLeft).toBe(50);
      fx.observe(...hardLanding);
      expect(fx.hitStopLeft).toBe(80);
      expect(fx.info.clock.stops).toBe(2);
      const before = fx.info.clock.time;
      // 4 frames of 16.67 ms: 66.7 ms of the 80 ms.
      frames(fx, 4);
      expect(fx.info.clock.time).toBe(before);
      expect(fx.hitStopLeft).toBeGreaterThan(0);
      frames(fx, 2);
      expect(fx.hitStopLeft).toBe(0);
      expect(fx.info.clock.time).toBeGreaterThan(before);
      fx.dispose();
    }
  });

  it("the low tier keeps the hit stop; a hop starts none", () => {
    const fx = createEffects({ camera, tier: "low", win: fakeWindow(false) });
    fx.observe(base({ state: "air", airFrom: "jump", airTime: 0.5, velocity: [0, -5, 0] }), base({ justLanded: true }));
    expect(fx.hitStopLeft).toBe(0);
    fx.observe(...hardLanding);
    expect(fx.hitStopLeft).toBe(80);
    frames(fx, 6);
    expect(fx.hitStopLeft).toBe(0);
    fx.dispose();
  });

  it("prefers-reduced-motion and ?fx=0: smooth time and no hit stop", () => {
    const win = fakeWindow(true);
    const reduced = createEffects({ camera, tier: "high", time: "stepped", win });
    expect(reduced.info.clock.mode).toBe("smooth");
    reduced.observe(...hardLanding);
    expect(reduced.hitStopLeft).toBe(0);
    // The setting comes back with motion, and a hit stop that runs ends
    // when reduced motion turns on.
    win.flip(false);
    expect(reduced.info.clock.mode).toBe("stepped");
    reduced.observe(...hardLanding);
    expect(reduced.hitStopLeft).toBe(80);
    win.flip(true);
    expect(reduced.hitStopLeft).toBe(0);
    reduced.dispose();

    const off = createEffects({ camera, tier: "high", off: true, win: fakeWindow(false) });
    off.observe(...hardLanding);
    expect(off.hitStopLeft).toBe(0);
    off.dispose();
  });
});

describe("the switches of #495 in the layer", () => {
  const camera = () => {
    const c = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
    c.position.set(-7, 2.6, 0);
    c.lookAt(0, 1, 0);
    c.updateMatrixWorld(true);
    return c;
  };
  const burstMesh = (fx) => fx.meshes.find((m) => m.name === "fx-bursts");
  const at = { state: "rolling", position: [0, 0, 0], velocity: [0, 0, 0], speed: 0, yaw: 0 };

  it("the quad trim is on by default, and the shader has the extents of fx-fill.js", () => {
    const fx = createEffects({ camera: camera(), tier: "phone", win: null });
    const mat = burstMesh(fx).material;
    expect(mat.uniforms.uTrim.value).toBe(1);
    expect(mat.vertexShader).toContain("if (shape < 3.5) ext = vec2(1.0, 0.2);");
    expect(fx.info.trim).toBe(true);
    fx.setTrim(false);
    expect(mat.uniforms.uTrim.value).toBe(0);
    expect(createEffects({ camera: camera(), tier: "phone", trim: false, win: null }).info.trim).toBe(false);
  });

  it("the trim changes the fill of the wall sparks and not their number", () => {
    const fx = createEffects({ camera: camera(), tier: "phone", win: null });
    fx.hold(true);
    fx.trigger("sparks", [0, 0, 0], { skater: at });
    fx.update(0, { skater: at });
    const n = fx.info.bursts;
    const cut = fx.estimateFill().fill;
    fx.setTrim(false);
    fx.update(0, { skater: at });
    expect(fx.info.bursts).toBe(n);
    expect(fx.estimateFill().fill).toBeCloseTo(cut * 5, 6);
  });

  it("setOnly draws one effect row, and null gives all rows back", () => {
    const fx = createEffects({ camera: camera(), tier: "phone", win: null });
    fx.hold(true);
    fx.setOnly(["dust"]);
    expect(fx.info.only).toEqual(["dust"]);
    fx.trigger("sparks", [0, 0, 0], { skater: at });
    fx.trigger("dust", [0, 0, 0], { strength: 1 });
    fx.update(0, { skater: at });
    expect(fx.info.bursts).toBe(fx.policy.dust);
    expect(fx.estimateFill().byShape.spark).toBe(0);
    expect(fx.estimateFill().byShape.puff).toBeGreaterThan(0);
    // A change of the toggles empties the pools.
    fx.setOnly(null);
    fx.update(0, { skater: at });
    expect(fx.info.bursts).toBe(0);
    expect(fx.policy.sparks).toBe(2);
    expect(createEffects({ camera: camera(), tier: "phone", only: ["trails"], win: null }).policy.dust).toBe(null);
  });

  it("the dust cap is off by default; with it the puffs have 0.64 of the area", () => {
    const fill = (cap) => {
      const fx = createEffects({ camera: camera(), tier: "phone", cap, win: null });
      fx.hold(true);
      fx.trigger("dust", [0, 0, 0], { strength: 1 });
      fx.update(0, { skater: at });
      return { fill: fx.estimateFill().fill, cap: fx.info.cap, n: fx.info.bursts };
    };
    const plain = fill(null);
    const capped = fill(["dust"]);
    expect(plain.cap).toBe(null);
    expect(capped.cap).toEqual(["dust"]);
    expect(capped.n).toBe(plain.n);
    expect(capped.fill / plain.fill).toBeCloseTo(0.64, 2);
    // The cap is for the phone tier only.
    const high = createEffects({ camera: camera(), tier: "high", cap: ["dust"], win: null });
    const full = createEffects({ camera: camera(), tier: "high", win: null });
    for (const fx of [high, full]) {
      fx.hold(true);
      fx.trigger("dust", [0, 0, 0], { strength: 1 });
      fx.update(0, { skater: at });
    }
    expect(high.estimateFill().fill).toBeCloseTo(full.estimateFill().fill, 9);
  });

  it("replayStep moves a held layer by one tick", () => {
    const fx = createEffects({ camera: camera(), tier: "phone", win: null });
    fx.hold(true);
    fx.trigger("dust", [0, 0, 0], { strength: 1 });
    fx.update(0, { skater: at });
    const before = fx.estimateFill().fill;
    // A frame of the game does not move a held layer.
    fx.update(0.1, { skater: at });
    expect(fx.estimateFill().fill).toBe(before);
    // 60 ticks: the dust is at the end of its life.
    for (let t = 0; t < 60; t += 1) fx.replayStep(at, at, [], 1 / 60);
    fx.update(0, { skater: at });
    expect(fx.info.bursts).toBe(0);
    expect(fx.estimateFill().fill).toBe(0);
  });
});

describe("a held layer and the ticks of the game (#495)", () => {
  it("a held layer does not take a tick of the game, so the held trails stay", () => {
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
    camera.position.set(-7, 2.6, 0);
    camera.lookAt(0, 1, 0);
    camera.updateMatrixWorld(true);
    const fx = createEffects({ camera, tier: "phone", win: null });
    const rest = { state: "rolling", position: [0, 0, 0], velocity: [0, 0, 0], speed: 0, yaw: 0 };
    fx.hold(true);
    fx.trigger("trails", [0, 0, 0], { skater: rest });
    fx.update(0, { skater: rest });
    const held = fx.info.skate;
    expect(held).toBeGreaterThan(2);
    // A tick of the skater at rest, and a landing: no change while held.
    fx.observe(rest, rest, [], 1 / 60);
    fx.observe({ ...rest, state: "air", airTime: 1.2, velocity: [0, -9, 0] }, { ...rest, justLanded: true }, [], 1 / 60);
    fx.update(0, { skater: rest });
    expect(fx.info.skate).toBe(held);
    expect(fx.info.triggers.land).toBe(0);
    // With the hold off, the layer takes the ticks again.
    fx.hold(false);
    fx.observe({ ...rest, state: "air", airTime: 1.2, velocity: [0, -9, 0] }, { ...rest, justLanded: true }, [], 1 / 60);
    expect(fx.info.triggers.land).toBe(1);
  });
});
