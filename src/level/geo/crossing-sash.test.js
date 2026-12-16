import { describe, expect, it } from "vitest";
import { loadLevel } from "../levels.js";
import { orientRing } from "./extrude.js";
import { facadeKit, frontEdges } from "./facade-kit.js";
import { facadeKitPlacements } from "./facade-kit-glb.js";
import { withFacadeRules } from "./facade-rules.js";
import { muralWalls } from "./geo-mesh.js";
import { buildingSpan } from "./terrain.js";

const level = await loadLevel("beltline");
const fronts = frontEdges(level);
const lake = "w211061295";
const irwin = "w211061296";
const buildings = level.buildings.filter(b => b.id === lake || b.id === irwin);
const crossing = { ...level, buildings };
const { covers } = facadeKitPlacements(crossing, fronts);
const overrides = Object.fromEntries(buildings.map(b => [b.id, { style: "storefront" }]));

function build(scene, glb) {
  const boards = [];
  const parts = facadeKit(scene, fronts, boards, new Map(), glb);
  return { ...parts, boards };
}

// Locate the new sill faces on the actual oriented walls. A coincident
// extra frame on the GLB front or across a door must fail the slot check.
function sillSlots(b, positions, y) {
  const ring = orientRing(b.outer, false);
  const slots = new Set();
  for (let i = 0; i < positions.length; i += 3) {
    if (Math.abs(positions[i + 1] - y) > 0.001) continue;
    ring.forEach(([x, z], edge) => {
      const [u, v] = ring[(edge + 1) % ring.length];
      const len = Math.hypot(u - x, v - z);
      const dx = positions[i] - x;
      const dz = positions[i + 2] - z;
      const out = (dz * (u - x) - dx * (v - z)) / len;
      const along = (dx * (u - x) + dz * (v - z)) / len;
      if (Math.abs(out - 0.2) < 0.001 && along > 0 && along < len) {
        slots.add(`${edge}:${Math.floor(along / len * Math.round(len / 3.2))}`);
      }
    });
  }
  return slots;
}

describe("Irwin and Lake storefront depth", () => {
  it("keeps the mapped sides on the street and trail and the existing door bays", () => {
    expect(fronts.get(irwin)).toMatchObject({ edge: 3, door: 0 });
    expect(fronts.get(lake)).toMatchObject({ edge: 1, door: 0 });
    expect([...covers.get(irwin).sign]).toEqual(["3:0", "3:1", "3:2", "3:3"]);
    expect(covers.get(lake).sign.size).toBe(0);
    expect(muralWalls(level).find(m => m.id === lake)).toMatchObject({ edge: 0, floor0: 1 });
    for (const b of buildings) {
      const ring = orientRing(b.outer, false);
      for (const i of b.id === lake ? [0, 1] : [1, 3, 5, 7, 8, 9]) {
        const [x, z] = ring[i];
        const [dx, dz] = [ring[i + 1][0] - x, ring[i + 1][1] - z];
        const facing = i === 9 ? -dz : i === 0 ? dz : dx;
        expect(facing / Math.hypot(dx, dz)).toBeGreaterThan(0.99);
      }
    }
  });

  for (const glb of [null, covers]) {
    it(`fits only uncovered windows into the two existing tiles (${glb ? "GLB" : "procedural"})`, () => {
      const styled = build(crossing, glb);
      // The same style selected explicitly belongs to the rule file.
      const reserved = build(withFacadeRules(crossing, { rules: [], overrides }), glb);
      const elsewhere = build({ ...crossing, name: "other" }, glb);
      expect(reserved).toEqual(elsewhere);
      expect(styled.tiles).toEqual(reserved.tiles);
      expect(styled.boards).toEqual(reserved.boards);
      expect(styled.depthTiles.map(t => t.tile)).toEqual(reserved.depthTiles.map(t => t.tile));
      expect(styled.depthTiles).toHaveLength(2);
      for (const { tile, mesh } of styled.depthTiles) {
        const prior = reserved.depthTiles.find(t => t.tile === tile).mesh;
        const id = mesh.owners[0][0];
        expect(mesh.owners).toEqual([[id, 0, mesh.positions.length / 3]]);
        const extra = (mesh.indices.length - prior.indices.length) / 3;
        expect(extra).toBeLessThanOrEqual(1600);
        const b = buildings.find(b => b.id === id);
        const { base } = buildingSpan(level, b);
        const height = b.height / (id === lake ? 2 : 1);
        const slots = sillSlots(b, mesh.positions, base + 0.13 * height);
        const expected = new Set();
        const sides = id === lake ? { 0: 7, 1: 12 } : { 1: 2, 3: 4, 5: 4, 7: 1, 8: 2, 9: 6 };
        for (const [edge, count] of Object.entries(sides)) {
          for (let k = 0; k < count; k++) expected.add(`${edge}:${k}`);
        }
        expected.delete(`${fronts.get(id).edge}:0`);
        for (const key of glb?.get(id).sign ?? []) expected.delete(key);
        expect(slots).toEqual(expected);
      }
    });
  }
});
