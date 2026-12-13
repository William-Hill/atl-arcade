import { describe, expect, it } from "vitest";
import { SIGHT_CUT, SIGHT_CUT_GLSL, createSightCut, patchSightCut, sightCutFade } from "./sight-cut.js";

const camera = [0, 20, 0];
const target = [0, 0, 20];

describe("sight cut fade", () => {
  it("does nothing at strength 0", () => {
    expect(sightCutFade([0, 10, 10], camera, target, 0)).toBe(0);
  });

  it("dissolves the props on the line and keeps the props away from it", () => {
    expect(sightCutFade([0, 10, 10], camera, target, 1)).toBe(1);
    // At the middle of the line the radius is the mean of near and far.
    const r = (SIGHT_CUT.near + SIGHT_CUT.far) / 2;
    expect(sightCutFade([r + 0.1, 10, 10], camera, target, 1)).toBe(0);
    const mid = sightCutFade([r * (1 - SIGHT_CUT.edge / 2), 10, 10], camera, target, 1);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
  });

  it("dissolves a wide circle around the camera", () => {
    expect(sightCutFade([1, 21, -1], camera, target, 1)).toBe(1);
    expect(sightCutFade([SIGHT_CUT.near * 0.5, 20, 0], camera, target, 1)).toBe(1);
  });

  it("keeps the props next to the skater", () => {
    expect(sightCutFade([0, 0.5, 19.8], camera, target, 1)).toBe(0);
  });

  it("scales with the strength", () => {
    expect(sightCutFade([0, 10, 10], camera, target, 0.3)).toBeCloseTo(0.3, 10);
  });
});

describe("sight cut shader patch", () => {
  it("keeps the material's own patch and program key", () => {
    const material = {
      onBeforeCompile(shader) {
        shader.fragmentShader = shader.fragmentShader.replace("void main() {", "// leaf\nvoid main() {");
      },
      customProgramCacheKey: () => "geo-props",
    };
    const uniforms = createSightCut();
    patchSightCut(material, uniforms);
    const shader = {
      uniforms: {},
      vertexShader: "#include <common>\nvoid main() {\n#include <project_vertex>\n}",
      fragmentShader: "void main() {\n#include <clipping_planes_fragment>\n}",
    };
    material.onBeforeCompile(shader);
    expect(shader.uniforms.uCutStrength).toBe(uniforms.uCutStrength);
    expect(shader.vertexShader).toContain("vCutWorld = (modelMatrix * cutWorld).xyz;");
    expect(shader.fragmentShader).toContain("// leaf");
    expect(shader.fragmentShader).toContain(SIGHT_CUT_GLSL);
    expect(material.customProgramCacheKey()).toBe("geo-props-sightcut");
  });

  it("gates the cut to the marked vertices in a shared material", () => {
    const material = { onBeforeCompile: null, customProgramCacheKey: null };
    patchSightCut(material, createSightCut(), undefined, { gate: true });
    const shader = {
      uniforms: {},
      vertexShader: "#include <common>\nvoid main() {\n#include <project_vertex>\n}",
      fragmentShader: "void main() {\n#include <clipping_planes_fragment>\n}",
    };
    material.onBeforeCompile(shader);
    expect(shader.vertexShader).toContain("attribute float sightCutOn;");
    expect(shader.vertexShader).toContain("vCutOn = sightCutOn;");
    expect(shader.fragmentShader).toContain("#define SC_ON vCutOn");
    expect(material.customProgramCacheKey()).toBe("-sightcut-gated");
  });
});
