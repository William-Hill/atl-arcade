import { describe, expect, it } from "vitest";
import { edgeFence, fenceDistance } from "../../src/level/edge-fence.js";
import { projectOnLine } from "../../src/playtest/trail-script.js";
import { level } from "../zone7/geometry.mjs";
import { plan, plans as zone7 } from "../zone7/routes.mjs";
import { routes as zone5 } from "./eastside-zone-5/routes.mjs";
import { routes as zone6 } from "./eastside-zone-6/routes.mjs";

// The zone route scripts ride the pure controller on the skater ground with
// the parked cars (carGroundSampler). A route throws when the skater does
// not cover its line. A wider parked car collider (#286: the model half
// width and the reach pad) stopped the Zone 6 route `trailToEast` beside a
// parked van on Montag Circle; this test keeps every route clear of the
// parked cars and the other solids.
describe.each([["eastside-zone-5", zone5], ["eastside-zone-6", zone6]])("the %s routes on the ground with the parked cars", (zone, routes) => {
  it.each(Object.keys(routes))("%s covers its line", (name) => {
    const ride = routes[name]();
    expect(ride.distance).toBeGreaterThan(20);
    expect(ride.frames).toBeGreaterThan(0);
  });
});

// Zone 7 replays Nia with cars off, as in scripts/zone7/capture-session.mjs.
describe("the Zone 7 Krog and Irwin routes", () => {
  const fence = edgeFence(level.bounds);

  it.each(Object.keys(zone7))("%s stays on its approach and finishes inside the fence", name => {
    const { station, frames, expected: [x, , z], line, offTrack } = zone7[name]();
    expect(station).toBeGreaterThan(20);
    expect(frames).toBeGreaterThan(0);
    expect(fenceDistance(fence, x, z)).toBeGreaterThan(0);
    // followLineScript measures before each step. Include the last browser sample too.
    expect(Math.max(offTrack, projectOnLine(line, x, z).d)).toBeLessThanOrEqual(1.65);
  });

  it("rejects the pre-#523 crossingMarketSouth endpoint past the south fence", () => {
    const line = zone7.crossingMarketSouth().line.with(-1, [-95.16, 972.96]);
    expect(() => plan(line, { cruise: 4.4, lookAhead: 1.9 })).toThrow(/edge fence/);
  });
});
