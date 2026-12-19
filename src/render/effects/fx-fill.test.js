import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { BURST_SHAPES } from "./burst-pool.js";
import { QUAD_EXTENT, SHAPE_NAMES, burstFill, clipArea, createFill, quadExtent, quadExtentGlsl, screenFill } from "./fx-fill.js";

// A camera at the origin that looks along -z: 90 degrees of vertical field
// of view and a square screen, so a point at depth d sees 2d × 2d meters.
function camera(position = [0, 0, 0]) {
  const cam = new THREE.PerspectiveCamera(90, 1, 0.1, 1000);
  cam.position.set(...position);
  cam.updateMatrixWorld(true);
  return { view: cam.matrixWorldInverse.elements, projection: cam.projectionMatrix.elements, position };
}

// The instance arrays of one particle.
function one({ center = [0, 0, -10], size = 1, shape = "puff", rotation = 0, flat = 0, axis = [0, 0, 0], fade = null }) {
  const code = BURST_SHAPES[shape] ?? SHAPE_NAMES.indexOf(shape);
  return { center: new Float32Array(center), params: new Float32Array([size, 1, code, 0]), orient: new Float32Array(fade ?? [rotation, flat]), axis: new Float32Array(axis) };
}

describe("clipArea (the part of the screen of a polygon)", () => {
  const poly = (pts) => new Float64Array(pts.flat());
  it("the full screen is 1, and a quarter of it is 0.25", () => {
    expect(clipArea(poly([[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]))).toBeCloseTo(1, 9);
    expect(clipArea(poly([[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]))).toBeCloseTo(0.25, 9);
  });

  it("the part outside the screen does not count", () => {
    // A quad 3 times the screen: the screen is all of it that counts.
    expect(clipArea(poly([[-3, -3, 1], [3, -3, 1], [3, 3, 1], [-3, 3, 1]]))).toBeCloseTo(1, 9);
    // Half on the screen.
    expect(clipArea(poly([[0, -1, 1], [2, -1, 1], [2, 1, 1], [0, 1, 1]]))).toBeCloseTo(0.5, 9);
    // All outside.
    expect(clipArea(poly([[2, 2, 1], [3, 2, 1], [3, 3, 1], [2, 3, 1]]))).toBe(0);
  });

  it("a polygon behind the camera is 0, and the winding makes no difference", () => {
    expect(clipArea(poly([[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]]))).toBe(0);
    expect(clipArea(poly([[-1, 1, 1], [1, 1, 1], [1, -1, 1], [-1, -1, 1]]))).toBeCloseTo(1, 9);
  });

  it("uses w: the same points at twice the w are a quarter of the area", () => {
    expect(clipArea(poly([[-1, -1, 2], [1, -1, 2], [1, 1, 2], [-1, 1, 2]]))).toBeCloseTo(0.25, 9);
  });
});

describe("quad trim (QUAD_EXTENT)", () => {
  // The alpha masks of the fragment shader of the burst mesh
  // (effects-view.js), without the antialias width.
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const MASK = {
    star: (x, y) => {
      const r = Math.hypot(x, y);
      const t = 0.5 + 0.5 * Math.cos(5 * (Math.atan2(y, x) + Math.PI / 2));
      const rs = 0.36 + 0.6 * t * t * t;
      return 1 - smooth(rs - 0.06, rs, r);
    },
    ring: (x, y) => 1 - smooth(0.07, 0.13, Math.abs(Math.hypot(x, y) - 0.82)),
    petal: (x, y) => 1 - smooth(0.84, 0.9, Math.hypot(x, y * 1.8)),
    spark: (x, y) => 1 - smooth(0.6, 1, Math.hypot(x, y * 5)),
    puff: (x, y) => 0.85 * (1 - smooth(0.25, 1, Math.hypot(x, y))),
  };

  it("has an extent for each billboard shape and none for the streak and the ribbon", () => {
    for (const [name, code] of Object.entries(BURST_SHAPES)) {
      expect(SHAPE_NAMES[code]).toBe(name);
      expect(QUAD_EXTENT[code]).toHaveLength(2);
    }
    expect(quadExtent(5)).toEqual([1, 1]);
    expect(quadExtent(6)).toEqual([1, 1]);
    expect(quadExtent(BURST_SHAPES.spark, false)).toEqual([1, 1]);
    expect(quadExtent(BURST_SHAPES.spark)).toEqual([1, 0.2]);
  });

  it("no shape has a visible pixel outside its extent, so the picture does not change", () => {
    const n = 200;
    for (const [name, mask] of Object.entries(MASK)) {
      const [ex, ey] = quadExtent(BURST_SHAPES[name]);
      let most = 0;
      for (let i = 0; i <= n; i += 1) {
        for (let j = 0; j <= n; j += 1) {
          const x = (i / n) * 2 - 1;
          const y = (j / n) * 2 - 1;
          if (Math.abs(x) <= ex && Math.abs(y) <= ey) continue;
          most = Math.max(most, mask(x, y));
        }
      }
      // The shader throws away an alpha under 0.003.
      expect(most, name).toBeLessThan(0.003);
    }
  });

  it("each extent is tight: the shape has a visible pixel near each side of it", () => {
    for (const [name, mask] of Object.entries(MASK)) {
      const [ex, ey] = quadExtent(BURST_SHAPES[name]);
      let x = 0;
      let y = 0;
      for (let i = 0; i <= 400; i += 1) {
        for (let j = 0; j <= 400; j += 1) {
          const px = (i / 400) * 2 - 1;
          const py = (j / 400) * 2 - 1;
          if (mask(px, py) < 0.003) continue;
          x = Math.max(x, Math.abs(px));
          y = Math.max(y, Math.abs(py));
        }
      }
      expect(x, `${name} x`).toBeGreaterThan(ex - 0.03);
      expect(y, `${name} y`).toBeGreaterThan(ey - 0.03);
    }
  });

  it("gives the shader the same numbers", () => {
    const glsl = quadExtentGlsl();
    expect(glsl).toContain("if (shape < 0.5) ext = vec2(0.92, 0.96);");
    expect(glsl).toContain("else if (shape < 3.5) ext = vec2(1.0, 0.2);");
    expect(glsl).toContain("else if (shape < 4.5) ext = vec2(0.975, 0.975);");
    expect(glsl.match(/ext = vec2/g)).toHaveLength(QUAD_EXTENT.length);
  });
});

describe("burstFill (the fill of the burst quads, with no GPU)", () => {
  it("a billboard: the area of the quad over the area that the camera sees at its depth", () => {
    // A puff of half size 1 m at 10 m: 2 m × 2 m of 20 m × 20 m.
    const r = burstFill(one({}), 1, camera(), { trim: false });
    expect(r.fill).toBeCloseTo(0.01, 6);
    expect(r.instances).toBe(1);
    expect(r.byShape[BURST_SHAPES.puff]).toBeCloseTo(0.01, 6);
    expect(r.countByShape[BURST_SHAPES.puff]).toBe(1);
    // At half the distance: 4 times the area.
    expect(burstFill(one({ center: [0, 0, -5] }), 1, camera(), { trim: false }).fill).toBeCloseTo(0.04, 6);
  });

  it("a rotation of a billboard does not change its area", () => {
    expect(burstFill(one({ shape: "spark", rotation: 0.7 }), 1, camera()).fill).toBeCloseTo(burstFill(one({ shape: "spark" }), 1, camera()).fill, 6);
  });

  it("the trim: a spark is a fifth of its quad and a petal is 0.45 of it", () => {
    const full = (shape) => burstFill(one({ shape }), 1, camera(), { trim: false }).fill;
    const cut = (shape) => burstFill(one({ shape }), 1, camera()).fill;
    expect(full("spark")).toBeCloseTo(0.01, 6);
    expect(cut("spark")).toBeCloseTo(0.002, 6);
    expect(cut("petal")).toBeCloseTo(0.01 * 0.9 * 0.5, 6);
    expect(cut("puff") / full("puff")).toBeCloseTo(0.975 * 0.975, 6);
    expect(cut("ring") / full("ring")).toBeCloseTo(0.95 * 0.95, 6);
  });

  it("a flat quad is thin from a low camera and has no area behind the camera", () => {
    // A ring on the ground, 10 m ahead of a camera 1 m up.
    const flat = burstFill(one({ shape: "ring", flat: 1, center: [0, -1, -10] }), 1, camera()).fill;
    const standing = burstFill(one({ shape: "ring", center: [0, -1, -10] }), 1, camera()).fill;
    expect(flat).toBeGreaterThan(0);
    expect(flat).toBeLessThan(standing * 0.2);
    expect(burstFill(one({ center: [0, 0, 10] }), 1, camera()).fill).toBe(0);
  });

  it("a streak faces the camera, and a ribbon lies flat and tapers with its fade", () => {
    // A streak along x at 10 m: 2 m long (half vector 1) and 0.2 m wide.
    const streak = burstFill(one({ shape: "streak", size: 0.1, axis: [1, 0, 0], fade: [1, 1] }), 1, camera());
    expect(streak.fill).toBeCloseTo((2 * 0.2) / 400, 6);
    expect(streak.byShape[5]).toBeCloseTo(streak.fill, 9);
    // A ribbon on the ground under a camera that looks down.
    const cam = new THREE.PerspectiveCamera(90, 1, 0.1, 1000);
    cam.position.set(0, 10, 0);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    const down = { view: cam.matrixWorldInverse.elements, projection: cam.projectionMatrix.elements, position: [0, 10, 0] };
    const full = burstFill(one({ shape: "ribbon", center: [0, 0, 0], size: 0.1, axis: [1, 0, 0], fade: [1, 1] }), 1, down).fill;
    expect(full).toBeCloseTo((2 * 0.2) / 400, 6);
    // A fade from 0 at the tail to 1 at the head: a triangle, half the area.
    const taper = burstFill(one({ shape: "ribbon", center: [0, 0, 0], size: 0.1, axis: [1, 0, 0], fade: [0, 1] }), 1, down).fill;
    expect(taper).toBeCloseTo(full / 2, 6);
  });

  it("adds the quads that overlap, and writes into the object it gets", () => {
    const a = one({});
    const two = { center: new Float32Array([...a.center, ...a.center]), params: new Float32Array([...a.params, ...a.params]), orient: new Float32Array(4), axis: new Float32Array(6) };
    const out = createFill();
    expect(burstFill(two, 2, camera(), { out, trim: false })).toBe(out);
    expect(out.fill).toBeCloseTo(0.02, 6);
    burstFill(two, 0, camera(), { out });
    expect(out.fill).toBe(0);
    expect(out.instances).toBe(0);
  });
});

describe("screenFill (the speed lines and the impact spikes)", () => {
  it("a segment: its length times its mean width, over the screen", () => {
    // Half the screen width (640 px of 1280), 2 px at one end and 4 at the other.
    const a = { seg: new Float32Array([-0.5, 0, 0.5, 0]), width: new Float32Array([2, 4, 0]) };
    expect(screenFill(a, 1, 1280, 720)).toBeCloseTo((640 * 3) / (1280 * 720), 6);
    expect(screenFill(a, 0, 1280, 720)).toBe(0);
  });

  it("the part of a segment outside the screen does not count", () => {
    const a = { seg: new Float32Array([0, 0, 2, 0]), width: new Float32Array([4, 4, 0]) };
    expect(screenFill(a, 1, 1000, 500)).toBeCloseTo((500 * 4) / (1000 * 500), 6);
  });
});
