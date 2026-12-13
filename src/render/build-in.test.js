import { describe, expect, it } from "vitest";
import { mergeMeshes } from "../level/geo/extrude.js";
import { BUILD_IN, BUILD_IN_GLSL, LANDED, buildInAttribute, buildInMode, buildInMotion, buildInSchedule, landedCount, ownerBases, patchBuildIn } from "./build-in.js";

const square = (x, z, s = 10) => [
  [x, z],
  [x + s, z],
  [x + s, z + s],
  [x, z + s],
];

describe("build-in mode", () => {
  it("is on for a player and off in an automated browser", () => {
    expect(buildInMode(null)).toBe("on");
    expect(buildInMode(null, { webdriver: true })).toBe("off");
  });

  it("follows the parameter first", () => {
    expect(buildInMode("1", { webdriver: true })).toBe("on");
    expect(buildInMode("0")).toBe("off");
    expect(buildInMode("off")).toBe("off");
  });
});

describe("build-in schedule", () => {
  const buildings = [
    { id: "far", outer: square(200, 0) },
    { id: "near", outer: square(0, 0) },
    { id: "mid", outer: square(50, 0) },
    { id: "bad", outer: [[0, 0]] },
  ];

  it("lands the nearest building first, at a steady rate", () => {
    const s = buildInSchedule(buildings, [5, 5]);
    expect(s.total).toBe(3);
    expect(s.landAt.get("near")).toBeCloseTo(BUILD_IN.start, 10);
    expect(s.landAt.get("mid")).toBeCloseTo(BUILD_IN.start + BUILD_IN.span / 2, 10);
    expect(s.landAt.get("far")).toBeCloseTo(BUILD_IN.start + BUILD_IN.span, 10);
    expect(s.landAt.has("bad")).toBe(false);
    expect(s.end).toBeCloseTo(BUILD_IN.start + BUILD_IN.span, 10);
  });

  it("counts the landed buildings", () => {
    const { lands } = buildInSchedule(buildings, [5, 5]);
    expect(landedCount(lands, 0)).toBe(0);
    expect(landedCount(lands, BUILD_IN.start)).toBe(1);
    expect(landedCount(lands, BUILD_IN.start + BUILD_IN.span / 2 + 0.01)).toBe(2);
    expect(landedCount(lands, 100)).toBe(3);
  });

  it("gives one building the first second", () => {
    const s = buildInSchedule([{ id: "a", outer: square(0, 0) }], [0, 0]);
    expect(s.lands).toEqual([BUILD_IN.start]);
  });
});

describe("build-in motion", () => {
  it("hides a building before its flight", () => {
    expect(buildInMotion(0, 2).scale).toBe(0);
  });

  it("starts high and small, and ends at rest at full size", () => {
    const land = 2;
    const first = buildInMotion(land - BUILD_IN.flight + 1e-6, land);
    expect(first.scale).toBeCloseTo(BUILD_IN.grow, 3);
    expect(first.lift).toBeCloseTo(BUILD_IN.drop, 3);
    const quarter = buildInMotion(land - BUILD_IN.flight * (1 - BUILD_IN.growPart), land);
    expect(quarter.scale).toBeCloseTo(1, 10);
    const end = buildInMotion(land, land);
    expect(end).toEqual({ progress: 1, scale: 1, lift: 0 });
  });

  it("falls faster near the ground", () => {
    const land = 2;
    const f = BUILD_IN.flight;
    const at = (p) => buildInMotion(land - f + p * f, land).lift;
    expect(at(0.1) - at(0.2)).toBeLessThan(at(0.8) - at(0.9));
  });
});

describe("build-in attribute", () => {
  // Two parts of building "a" (a body and a trim) and one part of "b".
  const body = { positions: new Float32Array([0, 1, 0, 10, 1, 0, 10, 9, 10]), indices: new Uint32Array([0, 1, 2]), ownerId: "a" };
  const trim = { positions: new Float32Array([0, 9, 0, 12, 9, 0, 12, 9.5, 0]), indices: new Uint32Array([0, 1, 2]), ownerId: "a" };
  const other = { positions: new Float32Array([50, 0, 50, 60, 0, 50, 60, 5, 60]), indices: new Uint32Array([0, 1, 2]), ownerId: "b" };
  const bridge = { positions: new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0]), indices: new Uint32Array([0, 1, 2]) };

  it("keeps the owner ranges through a merge", () => {
    const merged = mergeMeshes([body, bridge, other]);
    expect(merged.owners).toEqual([
      ["a", 0, 3],
      ["b", 6, 9],
    ]);
    const again = mergeMeshes([trim, merged]);
    expect(again.owners).toEqual([
      ["a", 0, 3],
      ["a", 3, 6],
      ["b", 9, 12],
    ]);
  });

  it("gives every part of a building the same base", () => {
    const tile = mergeMeshes([body, other]);
    const kit = mergeMeshes([trim]);
    const bases = ownerBases([tile, kit]);
    expect(bases.get("a")).toEqual([6, 1, 5]);
    expect(bases.get("b")).toEqual([55, 0, 55]);
  });

  it("writes the base and the landing second, and lands the rest", () => {
    const tile = mergeMeshes([body, bridge]);
    const bases = ownerBases([tile]);
    const attr = buildInAttribute(tile, bases, new Map([["a", 1.5]]));
    expect(attr.length).toBe(6 * 4);
    expect([...attr.slice(0, 4)]).toEqual([5, 1, 5, 1.5]);
    expect(attr[3 * 4 + 3]).toBe(LANDED);
    expect(attr[5 * 4 + 3]).toBe(LANDED);
  });
});

describe("build-in shader patch", () => {
  it("keeps the material's own patch and program key", () => {
    const calls = [];
    const material = {
      onBeforeCompile(shader) {
        calls.push("own");
        shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n// own");
      },
      customProgramCacheKey: () => "facade",
    };
    const time = { value: 0 };
    patchBuildIn(material, time);
    const shader = { uniforms: {}, vertexShader: "#include <common>\n#include <begin_vertex>\n#include <project_vertex>" };
    material.onBeforeCompile(shader);
    expect(calls).toEqual(["own"]);
    expect(shader.uniforms.uBuildTime).toBe(time);
    expect(shader.vertexShader).toContain("attribute vec4 buildIn;");
    expect(shader.vertexShader).toContain("// own");
    expect(shader.vertexShader).toContain(BUILD_IN_GLSL);
    expect(shader.vertexShader).toContain(`#define BI_DROP ${BUILD_IN.drop}.0`);
    expect(material.customProgramCacheKey()).toBe("facade-buildin");
  });
});
