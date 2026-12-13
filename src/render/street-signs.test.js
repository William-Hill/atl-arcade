import { describe, expect, it } from "vitest";
import { BLADE_H, BLADE_Y, bladeCenterX, postRadiusAt, bladeGeometry, createStreetSigns } from "./street-signs.js";

describe("createStreetSigns", () => {
  it("gives an update() even with no signs, so the frame loop never throws", () => {
    const signs = createStreetSigns([]);
    expect(signs.count).toBe(0);
    expect(signs.names).toEqual([]);
    expect(() => signs.update({ x: 0, y: 0, z: 0 })).not.toThrow();
  });
});

describe("bladeGeometry (#405)", () => {
  // BoxGeometry faces: +x, -x, +y, -y, +z, -z, 4 vertices each.
  // A viewer in front of face 4 (+z) has +x on the right. A viewer in front
  // of face 5 (-z) has -x on the right.
  const RIGHT = { 4: 1, 5: -1 };

  for (const face of [4, 5]) {
    it(`face ${face}: u increases from the viewer's left to the viewer's right`, () => {
      const g = bladeGeometry(2, 0, 4, 512);
      const pos = g.attributes.position;
      const uv = g.attributes.uv;
      const verts = [0, 1, 2, 3].map((k) => {
        const i = face * 4 + k;
        return { right: pos.getX(i) * RIGHT[face], u: uv.getX(i) };
      });
      const left = verts.filter((v) => v.right < 0);
      const right = verts.filter((v) => v.right > 0);
      expect(left).toHaveLength(2);
      expect(right).toHaveLength(2);
      for (const l of left) for (const r of right) expect(r.u).toBeGreaterThan(l.u);
    });
  }
});

describe("the blade on the post", () => {
  it("starts just out from the post, so the post covers no letter", () => {
    for (const i of [0, 1]) {
      for (const length of [0.6, 1.2, 2.4]) {
        const g = bladeGeometry(length, 0, 4, 512);
        g.translate(bladeCenterX(length, i), 0, 0);
        g.computeBoundingBox();
        // The post is widest at the blade bottom (it tapers up).
        const r = postRadiusAt(BLADE_Y[i] - BLADE_H / 2);
        expect(g.boundingBox.min.x).toBeGreaterThan(r);
        expect(g.boundingBox.min.x).toBeLessThan(r + 0.005);
        expect(g.boundingBox.max.x).toBeCloseTo(g.boundingBox.min.x + length);
      }
    }
  });
});
