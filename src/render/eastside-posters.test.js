import { expect, it } from "vitest";
import { createLevelEnv } from "../level/ground.js";
import { loadLevel } from "../level/levels.js";
import { trailPoles } from "../level/geo/trail-gardens.js";
import { localFlower, posterTile } from "./eastside-posters.js";

it("selects local banners on existing poles by position, independent of batching order", async () => {
  const level = await loadLevel("beltline");
  const poles = trailPoles(level, createLevelEnv(level).props);
  const local = poles.filter(p => posterTile(p, 0) >= 4);
  expect(local.length).toBeGreaterThan(0);
  // Bracket each approach, including both sides of Irwin. Keep the
  // Freedom spawn and the longer gaps between landmarks on the old set.
  for (const [z, tile] of [[-915.76, 4], [-844.18, 4], [-527.24, 5], [-450.36, 5], [787.24, 6], [828.45, 6]]) {
    const pole = poles.find(p => Math.abs(p.z - z) < 0.1);
    expect(pole).toBeDefined();
    expect(posterTile(pole, 0)).toBe(tile);
    expect(posterTile(pole, 17)).toBe(tile);
  }
  for (const [i, p] of poles.entries()) {
    if (Math.abs(p.z) < 350) expect(posterTile(p, i)).toBe(i % 4);
  }
});

it("uses existing flower variants close to each place and retains mixed clumps", () => {
  for (const [x, z, expected] of [[-111, -894, "bloom1"], [63, -493, "bloom2"], [-152, 799, "bloom0"]]) {
    expect(localFlower({ x, z, kind: "bloom0" })).toBe(expected);
    expect(localFlower({ x, z, kind: "bloom2b" })).toBe("bloom2b");
    expect(localFlower({ x, z, kind: "sedge" })).toBe("sedge");
    expect(localFlower({ x: x + 100, z, kind: "bloom2" })).toBe("bloom2");
  }
});
