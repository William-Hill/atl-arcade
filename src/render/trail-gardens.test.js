import { expect, it } from "vitest";
import { gardenKind, gardenTemplates } from "./trail-gardens.js";

it("packs both garden detail levels with matching attributes and cheaper far shapes", () => {
  const templates = gardenTemplates("summer");
  for (const [kind, m] of Object.entries(templates)) {
    expect(m.normals.length).toBe(m.positions.length);
    expect(m.colors.length).toBe(m.positions.length);
    expect(m.sway.length * 3).toBe(m.positions.length);
    expect(Math.max(...m.indices)).toBeLessThan(m.sway.length);
    expect(m.positions.every(Number.isFinite)).toBe(true);
    if (!kind.endsWith("_lod1")) expect(templates[kind + "_lod1"].indices.length).toBeLessThan(m.indices.length);
  }
});

it("changes bloom colors without changing the flower positions", () => {
  const summer = gardenTemplates("summer").bloom0;
  const spring = gardenTemplates("spring").bloom0;
  expect(summer.positions).toEqual(spring.positions);
  expect(summer.colors).not.toEqual(spring.colors);
});

it("keeps the wildflower heads in place through the distance change and within the planted footprint", () => {
  const templates = gardenTemplates("summer");
  for (const [name, near] of Object.entries(templates)) {
    if (!name.startsWith("bloom") || name.endsWith("_lod1")) continue;
    const far = templates[name + "_lod1"];
    expect(far.indices.length).toBeLessThan(near.indices.length / 6);
    // The tips of the raised centers are shared by both levels. Every
    // wind weight at a tip must be identical so the head stays attached.
    const points = m => m.sway.map((s, i) => [...m.positions.slice(3 * i, 3 * i + 3), s]);
    const nearPoints = points(near);
    const detail = new Set(nearPoints.map(p => p.join(",")));
    const shared = points(far).filter(p => p[1] > 0.45 && detail.has(p.join(",")));
    expect(shared.length).toBeGreaterThanOrEqual(8);
    expect(nearPoints.every(([x, y, z, weight]) =>
      Math.hypot(x, z) < 0.78 && (y > 0 || weight === 0))).toBe(true);
  }
});

it("keeps the domes and petals facing the sky for lighting", () => {
  const templates = gardenTemplates("summer");
  for (const kind of ["bloom0", "bloom1", "bloom2"]) {
    const { positions: p, indices, sway } = templates[kind];
    let up = 0;
    let heads = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = indices.slice(i, i + 3);
      // Only the center and petals have a constant, nonzero sway weight.
      if (!sway[a] || sway[a] !== sway[b] || sway[b] !== sway[c]) continue;
      const x = j => p[j * 3] - p[a * 3];
      const z = j => p[j * 3 + 2] - p[a * 3 + 2];
      if (z(b) * x(c) - x(b) * z(c) > 0) up++;
      heads++;
    }
    expect(heads).toBeGreaterThan(400);
    expect(up / heads).toBeGreaterThan(0.8);
  }
});

it("varies shrubs within the mapped 0.78 m clearance and keeps their height at the LOD change", () => {
  const templates = gardenTemplates("summer");
  const kinds = [0, 2.5, 5].map(yaw => gardenKind({ kind: "shrub", yaw }));
  expect(new Set(kinds).size).toBe(3);
  expect(gardenKind({ kind: "sedge", yaw: 5 })).toBe("sedge");
  const heights = kinds.map(kind => {
    const [near, far] = [templates[kind], templates[kind + "_lod1"]];
    for (const m of [near, far]) {
      for (let i = 0; i < m.positions.length; i += 3) {
        const [x, y, z] = m.positions.slice(i, i + 3);
        expect(Math.hypot(x, z)).toBeLessThan(0.78);
        if (y <= 0) expect(m.sway[i / 3]).toBe(0);
      }
    }
    const top = m => Math.max(...m.positions.filter((_, i) => i % 3 === 1));
    expect(top(near)).toBeCloseTo(top(far));
    expect(near.indices.length / 3).toBeLessThanOrEqual(148);
    expect(far.indices.length / 3).toBeLessThanOrEqual(14);
    return top(near);
  });
  expect(new Set(heights).size).toBe(3);
});
