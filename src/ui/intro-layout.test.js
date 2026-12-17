import { describe, expect, it } from "vitest";
import { introLayout } from "./intro-layout.js";

describe("intro video framing", () => {
  it.each([[1080, 1920], [540, 960], [390, 844], [360, 640], [768, 1024], [479, 480]])(
    "keeps the entire mark centered above the opening skater at %i × %i", (width, height) => {
      const { safe, logo } = introLayout(width, height);
      expect(safe.top).toBeCloseTo(0.14 * height);
      expect(safe.bottom).toBeCloseTo(0.65 * height);
      expect(safe.right).toBeCloseTo(0.84 * width);
      expect(logo.left).toBeGreaterThan(0);
      expect(logo.left + logo.width / 2).toBeCloseTo(width / 2);
      expect(logo.left + logo.width).toBeLessThan(safe.right);
      expect(logo.top).toBeGreaterThan(safe.top);
      expect(logo.top + logo.height).toBeLessThan(safe.bottom);
      expect(logo.top + logo.height).toBeLessThan(height / 3);
      expect(logo.width).toBeGreaterThan(width * 0.4);
    },
  );

  it("frames the same 1080 × 1920 output at both capture scales", () => {
    const native = introLayout(1080, 1920);
    const double = introLayout(540, 960);
    for (const box of ["safe", "logo"]) {
      for (const [key, value] of Object.entries(native[box])) expect(double[box][key] * 2).toBeCloseTo(value);
    }
  });

  it.each([[844, 390], [667, 375], [1280, 720], [1080, 1080]])(
    "leaves %i × %i to the original flex layout", (width, height) => {
      expect(introLayout(width, height)).toBeNull();
    },
  );
});
