import { describe, expect, it } from "vitest";
import { familyTable } from "./draw-families.js";

describe("draw families", () => {
  it("gives the mean and the maximum of each family over the frames", () => {
    const frames = [
      { total: { calls: 5, triangles: 500 }, rows: [{ pass: "main", kind: "mesh:surface-far", calls: 4, triangles: 400 }, { pass: "main", kind: "batched:props", calls: 1, triangles: 100 }] },
      { total: { calls: 3, triangles: 300 }, rows: [{ pass: "main", kind: "mesh:surface-far", calls: 2, triangles: 200 }, { pass: "shadow", kind: "batched:props", calls: 1, triangles: 100 }] },
    ];
    const t = familyTable(frames);
    expect(t.frames).toBe(2);
    expect(t.total).toEqual({ meanCalls: 4, maxCalls: 5, meanTriangles: 400, maxTriangles: 500 });
    expect(t.families[0]).toEqual({ pass: "main", kind: "mesh:surface-far", meanCalls: 3, maxCalls: 4, meanTriangles: 300, maxTriangles: 400 });
    // A family with no draw in a frame counts as 0 in that frame.
    expect(t.families.find((f) => f.pass === "shadow")).toEqual({ pass: "shadow", kind: "batched:props", meanCalls: 0.5, maxCalls: 1, meanTriangles: 50, maxTriangles: 100 });
  });

  it("gives zeros for no frames", () => {
    expect(familyTable([])).toEqual({ frames: 0, total: { meanCalls: 0, maxCalls: 0, meanTriangles: 0, maxTriangles: 0 }, families: [] });
  });
});
