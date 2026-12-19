// #14 (M1-04): the placement rules and the clearance checks, on a small flat
// level.

import { describe, expect, it } from "vitest";
import { PLACEMENT, RULES, blockLine, blockedReason, circleTouchesRect, footprintRect, groundKinds, lanesOf, placeSkateObjects, ringTouchesRect, stationOf, yawAlong, yawRide } from "./skate-placement.js";
import { toWorld } from "./skate-features.js";

const MANIFEST = {
  features: {
    rail_flatbar_3m: { kind: "rail", footprint: { min: [-1.5, -0.18], max: [1.5, 0.18] } },
    rail_flatbar_6m: { kind: "rail", footprint: { min: [-3, -0.18], max: [3, 0.18] } },
    rail_round_3m: { kind: "rail", footprint: { min: [-1.5, -0.07], max: [1.5, 0.07] } },
    ledge_concrete_3m: { kind: "ledge", footprint: { min: [-1.5, -0.25], max: [1.5, 0.255] } },
    ledge_concrete_6m: { kind: "ledge", footprint: { min: [-3, -0.25], max: [3, 0.255] } },
    ledge_planter: { kind: "ledge", footprint: { min: [-1.52, -0.62], max: [1.52, 0.62] } },
    ramp_kicker: { kind: "ramp", footprint: { min: [-0.6, -0.6], max: [0.6, 0.6] } },
  },
};

// A trail along +z at x = 0, 100 m long, on flat open ground. `solid` is a
// list of [x, z, r, id] circles that the ground sampler gives back.
const LEVEL = { strips: [{ id: "trail", kind: "trail", width: 4, points: [[0, 0], [0, 100]] }, { id: "walk", kind: "sidewalk", width: 2, points: [[-8, 0], [-8, 100]] }], buildings: [{ id: "hall" }], areas: [{ id: "lawn", kind: "park" }] };
const BLOCK = { id: "test", way: "trail", from: [0, 10], meters: 80 };
function envWith(solid = [], height = () => 0) {
  return {
    sampleGround(x, z) {
      for (const [cx, cz, r, id] of solid) if (Math.hypot(x - cx, z - cz) <= r) return { height: 2, id };
      if (Math.abs(x) <= 2) return { height: height(x, z), id: "trail" };
      if (Math.abs(x + 8) <= 1) return { height: height(x, z), id: "walk" };
      return { height: height(x, z), id: "ground" };
    },
  };
}
const place = (features, env = envWith(), k = PLACEMENT, more = {}) => placeSkateObjects({ level: LEVEL, env, features, manifest: MANIFEST, block: BLOCK, k, ...more });
const node = (id, x, z, tags) => ({ id, tags, points: [[x, z]], closed: false });

describe("the block and the stations", () => {
  it("cuts the block from the trail strip at the start point", () => {
    const b = blockLine(LEVEL, BLOCK);
    expect(b.line).toEqual([[0, 10], [0, 90]]);
    expect(b.length).toBeCloseTo(80, 6);
  });

  it("gives the station, the offset, and the side of a point", () => {
    const b = { ...BLOCK, ...blockLine(LEVEL, BLOCK) };
    // +z is south and +x is east: a rider who goes south has the west at the right.
    expect(stationOf(b, -5, 30)).toMatchObject({ s: 20, d: 5, side: "right", inside: true });
    expect(stationOf(b, 5, 30).side).toBe("left");
    expect(stationOf(b, 0, 5).inside).toBe(false);
    expect(stationOf(b, 3, 95).inside).toBe(false);
  });

  it("turns a model along a direction", () => {
    const along = toWorld([1, 0, 0], { position: [0, 0, 0], yaw: yawAlong(0, 1) });
    expect(along[0]).toBeCloseTo(0, 6);
    expect(along[2]).toBeCloseTo(1, 6);
    // The front (+z) of a ramp faces the rider, who goes +z here.
    const front = toWorld([0, 0, 1], { position: [0, 0, 0], yaw: yawRide(0, 1) });
    expect(front[2]).toBeCloseTo(-1, 6);
  });
});

describe("the rules", () => {
  it("puts a flat bar at a bicycle parking node, along the trail", () => {
    const { objects } = place([node("n1", -6, 40, { amenity: "bicycle_parking" })]);
    expect(objects).toHaveLength(1);
    expect(objects[0]).toMatchObject({ id: "rack-rail:n1", rule: "rack-rail", kind: "rail", model: "rail_flatbar_3m", feature: "n1", position: [-6, 0, 40], station: 30, offset: 6, side: "right" });
    expect(objects[0].yaw).toBeCloseTo(yawAlong(0, 1), 3);
  });

  it("takes the 6 m bar for a large rack", () => {
    expect(place([node("n1", -6, 40, { amenity: "bicycle_parking", capacity: "46" })]).objects[0].model).toBe("rail_flatbar_6m");
  });

  it("puts a round rail at steps with a handrail and a ledge at steps with none", () => {
    const steps = (id, tags) => ({ id, tags: { highway: "steps", ...tags }, points: [[12, 40], [15, 40]], closed: false });
    expect(place([steps("w1", { "handrail:left": "yes" })]).objects[0]).toMatchObject({ rule: "handrail-rail", model: "rail_round_3m" });
    expect(place([steps("w2", {})]).objects[0]).toMatchObject({ rule: "stair-ledge", model: "ledge_concrete_3m" });
    expect(place([steps("w3", { handrail: "no" })]).objects[0].rule).toBe("stair-ledge");
  });

  it("puts a curb ledge at the trail edge of a sidewalk, off the sidewalk", () => {
    const { objects } = place([{ id: "walk", tags: { highway: "footway", footway: "sidewalk" }, points: [[-8, 0], [-8, 100]], closed: false, width: 2 }]);
    expect(objects[0]).toMatchObject({ rule: "walk-curb", model: "ledge_concrete_6m" });
    expect(objects[0].position[0]).toBeCloseTo(-8 + 1 + PLACEMENT.walkSide, 2);
  });

  it("puts a dock ledge along a building wall that faces the trail", () => {
    const { objects } = place([{ id: "w9", tags: { building: "yes" }, points: [[9, 20], [9, 80], [30, 80], [30, 20]], closed: true }]);
    expect(objects[0]).toMatchObject({ rule: "dock-ledge", kind: "ledge", model: "ledge_concrete_6m" });
    expect(objects[0].position[0]).toBeCloseTo(9 - PLACEMENT.dockGap, 2);
  });

  it("puts a planter for each 60 m of a park, on the two sides of the trail in turn", () => {
    const park = { id: "w5", tags: { leisure: "park" }, points: [[-20, 0], [20, 0], [20, 100], [-20, 100]], closed: true };
    const rule = RULES.find((r) => r.id === "park-planter");
    expect(rule.slots(park, { length: 175 }, PLACEMENT)).toEqual([30, 90, 150]);
    const first = (index) => rule.candidates(park, { ...BLOCK, ...blockLine(LEVEL, BLOCK) }, PLACEMENT, 30, index).next().value;
    expect(first(0).x).toBeCloseTo(-PLACEMENT.planterSide[0], 6);
    expect(first(1).x).toBeCloseTo(PLACEMENT.planterSide[0], 6);
    const { objects } = place([park]);
    expect(objects).toHaveLength(1);
    expect(objects[0]).toMatchObject({ id: "park-planter:w5:1", model: "ledge_planter", station: 30, offset: PLACEMENT.planterSide[0], side: "right" });
  });

  it("puts a kicker at the side of a footway mapped as a ramp", () => {
    const { objects } = place([{ id: "w7", tags: { highway: "footway", "ramp:wheelchair": "yes" }, points: [[-20, 40], [-14, 40]], closed: false }]);
    expect(objects[0]).toMatchObject({ rule: "access-ramp", kind: "ramp", model: "ramp_kicker" });
  });

  it("puts a seat wall at the edge of a footpath that goes to the trail", () => {
    const path = (tags) => ({ id: "w1", tags: { highway: "footway", ...tags }, points: [[-30, 40], [-2, 40]], closed: false, width: 2 });
    const { objects } = place([path({})]);
    expect(objects[0]).toMatchObject({ id: "path-ledge:w1", rule: "path-ledge", kind: "ledge", model: "ledge_concrete_3m" });
    // Along the path, 0.65 m off its edge, and clear of the trail and the sidewalk.
    expect(Math.abs(objects[0].position[2] - 40)).toBeCloseTo(1 + PLACEMENT.walkSide, 2);
    expect(objects[0].yaw).toBeCloseTo(yawAlong(1, 0), 3);
    expect(objects[0].offset).toBeGreaterThan(2 + PLACEMENT.trailMargin);
    // A sidewalk, a mapped ramp, a bridge, and a deck on a level are not footpaths for this rule.
    for (const tags of [{ footway: "sidewalk" }, { ramp: "yes" }, { bridge: "yes" }, { level: "2" }]) expect(place([path(tags)]).objects.every((o) => o.rule !== "path-ledge")).toBe(true);
    // A path far from the trail has no seat wall.
    expect(place([{ ...path({}), points: [[-60, 40], [-30, 40]] }]).objects).toEqual([]);
  });

  it("keeps an object out of the block when a decision names it (#695)", () => {
    const path = { id: "w1", tags: { highway: "footway" }, points: [[-30, 40], [-2, 40]], closed: false, width: 2 };
    const rack = node("n1", -6, 60, { amenity: "bicycle_parking" });
    const without = { "path-ledge:w1": "not a grind target" };
    const { objects, skipped } = placeSkateObjects({ level: LEVEL, env: envWith(), features: [path, rack], manifest: MANIFEST, block: { ...BLOCK, without } });
    expect(objects.map((o) => o.id)).toEqual(["rack-rail:n1"]);
    expect(skipped).toEqual([{ rule: "path-ledge", feature: "w1", reasons: { "not a grind target": 1 } }]);
    // With no decision the path has its seat wall.
    expect(place([path, rack]).objects.map((o) => o.id)).toEqual(["path-ledge:w1", "rack-rail:n1"]);
  });

  it("places the seat walls first, so a rail at a rack moves from a path", () => {
    expect(RULES[0].id).toBe("path-ledge");
  });

  it("accepts no feature without the tags of a rule", () => {
    expect(place([node("n1", -6, 40, { amenity: "bench" }), { id: "w1", tags: { highway: "service" }, points: [[-8, 0], [-8, 100]], closed: false }]).objects).toEqual([]);
  });

  it("has a rule for each kind of the issue: rails, ledges, and ramps", () => {
    expect(new Set(RULES.map((r) => r.kind))).toEqual(new Set(["rail", "ledge", "ramp"]));
  });
});

describe("the clearance checks", () => {
  const block = { ...BLOCK, ...blockLine(LEVEL, BLOCK) };
  const ctx = (env) => ({ level: LEVEL, env, kindOf: groundKinds(LEVEL), block, manifest: MANIFEST, placed: [] });
  const rail = MANIFEST.features.rail_flatbar_3m;
  const at = (x, z) => ({ position: [x, 0, z], yaw: yawAlong(0, 1) });

  it("accepts clear flat ground", () => {
    expect(blockedReason(rail, at(-6, 40), ctx(envWith()))).toBeNull();
  });

  it("keeps the trail, the sidewalk, and the buildings free", () => {
    expect(blockedReason(rail, at(1, 40), ctx(envWith()))).toBe("on trail");
    expect(blockedReason(rail, at(-2.6, 40), ctx(envWith()))).toBe("too near trail trail");
    expect(blockedReason(rail, at(-8, 40), ctx(envWith()))).toBe("on sidewalk");
    expect(blockedReason(rail, at(-6, 40), ctx(envWith([[-6, 40, 1, "hall"]])))).toBe("on building");
  });

  it("needs a clear run-up and roll-out", () => {
    // A tree 5 m before the rail, in its lane.
    expect(blockedReason(rail, at(-6, 40), ctx(envWith([[-6, 33.5, 0.35, "prop:tree_round"]])))).toBe("lane on prop");
    // The same tree 1.5 m to the side of the lane is no problem.
    expect(blockedReason(rail, at(-6, 40), ctx(envWith([[-4, 33.5, 0.35, "prop:tree_round"]])))).toBeNull();
    // A 0.3 m step in the roll-out.
    expect(blockedReason(rail, at(-6, 40), ctx(envWith([], (x, z) => (z > 45 ? 0.3 : 0))))).toBe("lane has a step");
    // A 20 percent grade.
    expect(blockedReason(rail, at(-6, 40), ctx(envWith([], (x, z) => z * 0.2)))).not.toBeNull();
  });

  it("needs flat ground under the object", () => {
    expect(blockedReason(rail, at(-6, 40), ctx(envWith([], (x) => x * 0.6)))).toBe("ground not flat");
  });

  it("keeps the lanes of two objects apart", () => {
    const c = ctx(envWith());
    c.placed = [{ id: "first", model: "rail_flatbar_3m", ...at(-6, 40) }];
    expect(blockedReason(rail, at(-6, 46), c)).toBe("too near first");
    expect(blockedReason(rail, at(-10, 40), c)).toBeNull();
  });

  it("moves a rail off a blocked node, and skips a feature with no clear position", () => {
    const tree = [[-6, 40, 0.35, "prop:tree_round"]];
    const moved = place([node("n1", -6, 40, { amenity: "bicycle_parking" })], envWith(tree));
    expect(moved.objects).toHaveLength(1);
    expect(Math.hypot(moved.objects[0].position[0] + 6, moved.objects[0].position[2] - 40)).toBeLessThanOrEqual(Math.hypot(PLACEMENT.rackShift, 3) + 1e-6);
    const wall = [[-6, 40, 12, "hall"]];
    const none = place([node("n1", -6, 40, { amenity: "bicycle_parking" })], envWith(wall));
    expect(none.objects).toEqual([]);
    expect(none.skipped[0]).toMatchObject({ rule: "rack-rail", feature: "n1" });
  });

  // #518: the planting beds of the art and the prop circles.
  const bed = { id: "bed:1", kind: "planting bed", ring: [[-7, 30], [-5, 30], [-5, 34], [-7, 34]] };
  const withMore = (more) => ({ ...ctx(envWith()), ...more });

  it("keeps an object and its margin out of a keep-out ring", () => {
    const keepOut = [{ ...bed, ring: [[-7, 39], [-5, 39], [-5, 41], [-7, 41]], box: [-7, 39, -5, 41] }];
    expect(blockedReason(rail, at(-6, 40), withMore({ keepOut }))).toBe("on planting bed");
    // The end of the rail is 0.2 m from the ring: less than the margin.
    expect(blockedReason(rail, at(-6, 42.7), withMore({ keepOut }))).toBe("on planting bed");
    // A ring that is thinner than the sample grid of the ground.
    const thin = [{ ...bed, ring: [[-9, 40.01], [-3, 40.01], [-3, 40.04], [-9, 40.04]], box: [-9, 40.01, -3, 40.04] }];
    expect(blockedReason(rail, at(-6, 40), withMore({ keepOut: thin }))).toBe("on planting bed");
    expect(blockedReason(rail, at(-6, 40), withMore({ keepOut: [] }))).toBeNull();
  });

  it("keeps the lanes out of a keep-out ring", () => {
    const keepOut = [{ ...bed, box: [-7, 30, -5, 34] }];
    expect(blockedReason(rail, at(-6, 40), withMore({ keepOut }))).toBe("lane on planting bed");
    // The same bed 3 m to the side of the lane is no problem.
    const side = [{ ...bed, ring: bed.ring.map(([x, z]) => [x + 3, z]), box: [-4, 30, -2, 34] }];
    expect(blockedReason(rail, at(-6, 40), withMore({ keepOut: side }))).toBeNull();
  });

  it("moves an object off a planting bed", () => {
    const rack = [node("n1", -6, 40, { amenity: "bicycle_parking" })];
    const keepOut = [{ ...bed, ring: [[-7, 39], [-5, 39], [-5, 41], [-7, 41]] }];
    const { objects } = place(rack, envWith(), PLACEMENT, { keepOut });
    expect(objects).toHaveLength(1);
    expect(objects[0].position).not.toEqual([-6, 0, 40]);
    const rect = footprintRect(rail, objects[0]);
    expect(ringTouchesRect(keepOut[0].ring, rect, PLACEMENT.bedMargin)).toBe(false);
    for (const lane of lanesOf(rail, objects[0])) expect(ringTouchesRect(keepOut[0].ring, lane)).toBe(false);
  });

  it("finds a thin trunk between two ground samples of a lane", () => {
    // The lane is 0.96 m wide with samples each 0.5 m along it and each
    // 0.48 m across it. A trunk of radius 0.16 m between the samples is not
    // in a sample, but its circle is in the lane.
    const trunk = { c: [-6.24, 35.25], r: 0.16 };
    const env = envWith([[...trunk.c, trunk.r, "prop:tree_round"]]);
    expect(blockedReason(rail, at(-6, 40), ctx(env))).toBeNull();
    expect(blockedReason(rail, at(-6, 40), { ...ctx(env), obstacles: [trunk] })).toBe("lane on prop");
    // The circle only touches the edge of the lane.
    expect(blockedReason(rail, at(-6, 40), { ...ctx(envWith()), obstacles: [{ c: [-6.6, 35.25], r: 0.16 }] })).toBe("lane on prop");
    expect(blockedReason(rail, at(-6, 40), { ...ctx(envWith()), obstacles: [{ c: [-6.7, 35.25], r: 0.16 }] })).toBeNull();
    // A tree or a lamp has the reach pad of the skater: 0.06 m from the lane is too near.
    expect(blockedReason(rail, at(-6, 40), { ...ctx(envWith()), obstacles: [{ c: [-6.7, 35.25], r: 0.16, pad: 0.15 }] })).toBe("lane on prop");
    expect(blockedReason(rail, at(-6, 40), { ...ctx(envWith()), obstacles: [{ c: [-6.85, 35.25], r: 0.16, pad: 0.15 }] })).toBeNull();
  });

  it("leaves a gap for the skater between an object and a prop", () => {
    // A trunk 0.33 m from the long side of the rail: the skater cannot go through.
    const near = { c: [-6 - 0.18 - 0.33 - 0.16, 40], r: 0.16 };
    expect(blockedReason(rail, at(-6, 40), { ...ctx(envWith()), obstacles: [near] })).toBe("too near a prop");
    const far = { c: [-6 - 0.18 - PLACEMENT.propGap - 0.16 - 0.01, 40], r: 0.16 };
    expect(blockedReason(rail, at(-6, 40), { ...ctx(envWith()), obstacles: [far] })).toBeNull();
  });

  it("tests a circle and a ring against a turned rectangle", () => {
    const rect = footprintRect(rail, { position: [0, 0, 0], yaw: yawAlong(0, 1) });
    expect(circleTouchesRect(rect, { c: [0.3, 0], r: 0.15 })).toBe(true);
    expect(circleTouchesRect(rect, { c: [0.4, 0], r: 0.15 })).toBe(false);
    expect(circleTouchesRect(rect, { c: [0.4, 0], r: 0.15 }, 0.1)).toBe(true);
    // A ring around the rectangle, a ring in it, and a ring that only crosses it.
    expect(ringTouchesRect([[-5, -5], [5, -5], [5, 5], [-5, 5]], rect)).toBe(true);
    expect(ringTouchesRect([[-0.05, -0.05], [0.05, -0.05], [0.05, 0.05]], rect)).toBe(true);
    expect(ringTouchesRect([[-3, -0.1], [3, -0.1], [3, 0.1], [-3, 0.1]], rect)).toBe(true);
    expect(ringTouchesRect([[1, -1], [2, -1], [2, 1], [1, 1]], rect)).toBe(false);
    expect(ringTouchesRect([[0.3, -1], [2, -1], [2, 1], [0.3, 1]], rect, 0.2)).toBe(true);
  });

  it("gives a grind object a lane at each end and a ramp a lane at its front and back", () => {
    const [before, after] = lanesOf(rail, at(-6, 40));
    expect(before.c[1]).toBeCloseTo(40 - 1.5 - PLACEMENT.runUp / 2, 6);
    expect(after.c[1]).toBeCloseTo(40 + 1.5 + PLACEMENT.rollOut / 2, 6);
    expect(before.hv).toBeCloseTo(0.18 + PLACEMENT.lane, 6);
    const [front, back] = lanesOf(MANIFEST.features.ramp_kicker, { position: [-6, 0, 40], yaw: yawRide(0, 1) });
    expect(front.c[1]).toBeLessThan(40);
    expect(back.c[1]).toBeGreaterThan(40);
  });
});
