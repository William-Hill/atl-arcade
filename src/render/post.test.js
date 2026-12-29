import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { Scene, PerspectiveCamera } from "three";
import { describe, expect, it, vi } from "vitest";
import { PBR_GRADE_GLSL, createPost, createLitePost, creaseInk, disposeComposer, halftoneRadius, keepShadowMap, syncComposerSize } from "./post.js";
import { setPostToggles } from "./post-toggles.js";
import { GRADE_PIVOT } from "./pbr-palette.js";

describe("syncComposerSize", () => {
  it("gives the composer the renderer pixel ratio before it sets the size", () => {
    const calls = [];
    const composer = {
      setPixelRatio: (pr) => calls.push(["pr", pr]),
      setSize: (w, h) => calls.push(["size", w, h]),
    };
    const renderer = { getPixelRatio: () => 1.25 };
    syncComposerSize(composer, renderer, { x: 1000, y: 500 });
    expect(calls).toEqual([
      ["pr", 1.25],
      ["size", 800, 400],
    ]);
  });
});

describe("disposeComposer", () => {
  it("disposes every pass that has a dispose method, then the composer", () => {
    const order = [];
    const pass = (name) => ({ dispose: vi.fn(() => order.push(name)) });
    const gtao = pass("gtao");
    const bloom = pass("bloom");
    const composer = { passes: [gtao, {}, bloom], dispose: vi.fn(() => order.push("composer")) };
    disposeComposer(composer);
    expect(gtao.dispose).toHaveBeenCalledOnce();
    expect(bloom.dispose).toHaveBeenCalledOnce();
    expect(order).toEqual(["gtao", "bloom", "composer"]);
  });
});

describe("halftoneRadius", () => {
  it("is 0.5 for black and 0 at the start luminance", () => {
    expect(halftoneRadius(0)).toBe(0.5);
    expect(halftoneRadius(0.16)).toBe(0);
  });
});

describe("creaseInk", () => {
  const up = [0, 1, 0];
  const front = [0, 0, 1];

  it("draws ink on both sides of a real crease", () => {
    // A wall corner: this side is up, the other side is front.
    expect(creaseInk(up, front, front, up)).toBeCloseTo(1);
    expect(creaseInk(front, up, up, front)).toBeCloseTo(1);
  });

  it("draws no ink next to a sliver one pixel wide", () => {
    // The neighbor is the top of a thin band; 2 pixels out is the wall again.
    expect(creaseInk(front, up, front, front)).toBe(0);
  });

  it("draws no ink on a sliver pixel between two neighbors that agree", () => {
    expect(creaseInk(up, front, front, front)).toBe(0);
  });

  it("draws no ink on a flat face", () => {
    expect(creaseInk(front, front, front, front)).toBe(0);
  });
});

describe("keepShadowMap", () => {
  it("turns off the shadow map update inside the GTAO normal pass, then puts it back", () => {
    const renderer = { shadowMap: { autoUpdate: true, needsUpdate: false } };
    const seen = [];
    const pass = {
      _renderOverride(r) {
        seen.push(r.shadowMap.autoUpdate, r.shadowMap.needsUpdate);
        throw new Error("draw failed");
      },
    };
    keepShadowMap(pass);
    expect(() => pass._renderOverride(renderer)).toThrow("draw failed");
    expect(seen).toEqual([false, false]);
    expect(renderer.shadowMap).toEqual({ autoUpdate: true, needsUpdate: false });
  });
});

describe("createLitePost with the pbr look (#195)", () => {
  const renderer = (calls) => ({
    render: (s, c) => calls.push(["render", s, c]),
    setRenderTarget: (t) => calls.push(["target", t]),
    getDrawingBufferSize: (v) => v.set(640, 360),
    getPixelRatio: () => 1.5,
  });

  it("draws no ink and no halftone, and gives the grade uniforms", () => {
    const post = createLitePost(renderer([]), {}, {}, { fadeNear: 1, fadeFar: 2, halftone: false, look: "pbr" });
    expect(post.kind).toBe("lite");
    expect(post.ink).toBeNull();
    const u = post.grade.uniforms;
    for (const k of ["uContrast", "uSat", "uWarm", "uLift", "uTint"]) expect(u[k]).toBeDefined();
    expect(u.tDepth).toBeUndefined();
    expect(u.halftone).toBeUndefined();
    // The settings menu switches do nothing and do not fail.
    setPostToggles(post, { ink: false, bloom: false });
    post.setSize();
    post.dispose();
  });

  it("draws the scene into a target with no depth texture, then one pass to the canvas", () => {
    const calls = [];
    const scene = {};
    const camera = {};
    const post = createLitePost(renderer(calls), scene, camera, { fadeNear: 1, fadeFar: 2, look: "pbr" });
    post.render();
    expect(calls.map((c) => c[0])).toEqual(["target", "render", "target", "render"]);
    const target = calls[0][1];
    expect(target.depthTexture).toBeNull();
    expect(target.samples).toBe(0);
    expect(calls[1].slice(1)).toEqual([scene, camera]);
    expect(calls[2][1]).toBeNull();
    post.dispose();
  });

  it("keeps the ink pass for the toon look", () => {
    const post = createLitePost(renderer([]), {}, {}, { fadeNear: 1, fadeFar: 2 });
    expect(post.grade).toBeNull();
    expect(post.ink.uniforms.strength.value).toBe(0.85);
    expect(post.ink.uniforms.halftone.value.x).toBeGreaterThan(0);
    post.dispose();
  });
});

describe("PBR_GRADE_GLSL", () => {
  it("uses the pivot of the palette grade", () => {
    expect(PBR_GRADE_GLSL).toContain(GRADE_PIVOT.toFixed(4));
    expect(PBR_GRADE_GLSL).toContain("vec3 pbrGrade(vec3 col, float contrast, float sat, float warm, float lift, vec3 tint)");
    // An include guard: the phone pass and the material grade chunk can
    // both be in one shader with no second definition.
    const lines = PBR_GRADE_GLSL.trim().split("\n").map((l) => l.trim());
    expect(lines[0]).toBe("#ifndef PBR_GRADE_FN");
    expect(lines[1]).toBe("#define PBR_GRADE_FN");
    expect(lines.at(-1)).toBe("#endif");
  });
});

describe("full-resolution post targets (#831)", () => {
  it.each([["pbr", true], ["pbr", false], ["toon", true]])("keeps the scene samples and depth for %s, resolveScene=%s", (look, resolveScene) => {
    let size = 800;
    const renderer = { getDrawingBufferSize: v => v.set(size, 600), getPixelRatio: () => 1 };
    const post = createPost(renderer, new Scene(), new PerspectiveCamera(), { look, resolveScene });
    const target = post.sceneTarget;
    const disposed = vi.fn();
    target.addEventListener("dispose", disposed);
    expect(target.samples).toBe(4);
    if (look === "pbr") expect(target.depthTexture).toBeTruthy();
    const split = look === "pbr" && resolveScene;
    for (const buffer of [post.composer.readBuffer, post.composer.writeBuffer]) {
      expect(buffer.samples).toBe(split ? 0 : 4);
      expect(buffer.depthBuffer).toBe(!split);
    }
    post.composer.swapBuffers();
    if (split) expect(post.sceneTarget).toBe(target);
    size = 1024;
    post.setSize();
    expect(target.width).toBe(1024);
    expect(post.composer.readBuffer.width).toBe(1024);
    disposed.mockClear();
    post.dispose();
    expect(disposed).toHaveBeenCalledOnce();
  });
});

it("feeds GTAO the scene color and depth across swaps and resizing", () => {
  const city = vi.spyOn(RenderPass.prototype, "render").mockImplementation(() => {});
  const ao = vi.spyOn(GTAOPass.prototype, "render").mockImplementation(() => {});
  let post;
  try {
    let width = 1080;
    const renderer = { getDrawingBufferSize: v => v.set(width, 720), getPixelRatio: () => 1 };
    post = createPost(renderer, new Scene(), new PerspectiveCamera(), { look: "pbr", resolveScene: true });
    const { composer, sceneTarget } = post;
    for (width of [1080, 1280]) {
      post.setSize();
      const { writeBuffer, readBuffer } = composer;
      composer.passes[0].render(renderer, writeBuffer, readBuffer);
      post.gtao.render(renderer, writeBuffer, readBuffer);
      expect(city.mock.lastCall[2]).toBe(sceneTarget);
      expect(ao.mock.lastCall[2]).toBe(sceneTarget);
      expect(ao.mock.lastCall[1]).toBe(writeBuffer);
      expect(post.gtao.gtaoMaterial.uniforms.tDepth.value).toBe(sceneTarget.depthTexture);
      expect(sceneTarget.width).toBe(width);
      composer.swapBuffers();
    }
  } finally {
    city.mockRestore();
    ao.mockRestore();
    post?.dispose();
  }
});
