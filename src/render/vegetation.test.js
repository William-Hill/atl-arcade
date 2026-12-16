import { expect, it } from "vitest";
import { PUFF_CORE_CODE, TREE_SPECIES, shapeCrown, treeTemplates } from "../level/geo/trees.js";
import { cardColors } from "./far-trees.js";
import { gardenTemplates } from "./trail-gardens.js";
import { PBR_LITE } from "./pbr-lite.js";

const width = (mesh, angle) => {
  const projected = Array.from(mesh.sway, (_, i) =>
    mesh.positions[3 * i] * Math.cos(angle) + mesh.positions[3 * i + 2] * Math.sin(angle));
  return Math.max(...projected) - Math.min(...projected);
};

it("keeps the trunk, branch clearance, seed, UVs and leaf codes when shaping a loaded tree", () => {
  const positions = Float32Array.of(0, 0, 0, 0.4, 1, 0, 3, TREE_SPECIES.oak.clear, 0, 3, 6, 2, 4, 8, 1);
  const t = { positions, leaf: new Float32Array(positions.length).fill(1.2) };
  const original = positions.slice();
  const shaped = shapeCrown(t, "oak", 0);
  expect(positions).toEqual(original);
  expect(shaped.leaf).toBe(t.leaf);
  expect(shaped.positions.slice(0, 9)).toEqual(original.slice(0, 9));
  expect(shaped.positions).toEqual(shapeCrown(t, "oak", 0).positions);
  expect(shaped.positions).not.toEqual(shapeCrown(t, "oak", 1).positions);
  for (let i = 9; i < positions.length; i += 3) {
    expect(Math.hypot(shaped.positions[i], shaped.positions[i + 2])).toBeLessThanOrEqual(Math.hypot(positions[i], positions[i + 2]));
    expect(shaped.positions[i + 1]).toBeGreaterThan(TREE_SPECIES.oak.clear);
  }
});

it("fits 60-triangle phone trees to the near cores in all seasons", () => {
  const cards = PBR_LITE.leafCards;
  const trees = treeTemplates({ cards });
  const spring = treeTemplates({ cards, season: "spring" });
  const fall = treeTemplates({ cards, season: "fall" });
  const limits = t => {
    const ys = t.positions.filter((_, i) => i % 3 === 1 && t.leaf[i + 1] === PUFF_CORE_CODE);
    return [Math.min(...ys), Math.max(...ys)];
  };
  for (const [name, near] of Object.entries(trees)) {
    if (name.endsWith("_lod1")) continue;
    const key = name + "_lod1";
    const far = trees[key];
    expect(far.indices.length).toBe(180);
    expect(limits(far)).toEqual(limits(near));
    const species = name.split(":")[1];
    const leaves = near.positions.filter((_, i) => i % 3 === 1 && near.leaf[i + 1] !== 0);
    expect(Math.min(...leaves)).toBeGreaterThanOrEqual(TREE_SPECIES[species].clear - 1e-5);
    expect(far.positions).toEqual(spring[key].positions);
    expect(far.positions).toEqual(fall[key].positions);
    expect(far.positions.every(Number.isFinite)).toBe(true);
    expect(far.leaf.every((x, i) => i % 3 !== 2 || x === 0 || x === PUFF_CORE_CODE)).toBe(true);
    expect(Math.max(...far.indices)).toBeLessThan(far.sway.length);
    for (let j = 0; j < 12; j++) {
      const angle = Math.PI * j / 12;
      const ratio = width(far, angle) / width(near, angle);
      expect(Math.abs(ratio - 1), name).toBeLessThan(0.19);
    }
  }
  const street = "tree:street:0_lod1";
  expect(cardColors(trees[street]).bark).toEqual(cardColors(fall[street]).bark);
  expect(cardColors(trees[street]).leaf).not.toEqual(cardColors(fall[street]).leaf);
});

it("holds the shrub outline across the switch from twelve angles", () => {
  const templates = gardenTemplates("summer");
  for (const kind of ["shrub", "shrubBroad", "shrubUpright"]) {
    const near = templates[kind], far = templates[kind + "_lod1"];
    expect(near.positions.slice(0, 3)).toEqual(far.positions.slice(0, 3));
    expect(near.positions).toEqual(gardenTemplates("fall")[kind].positions);
    for (let j = 0; j < 12; j++) {
      const angle = Math.PI * j / 12;
      expect(Math.abs(width(far, angle) / width(near, angle) - 1), kind).toBeLessThan(0.12);
    }
  }
});
