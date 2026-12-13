import { describe, expect, it } from "vitest";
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
