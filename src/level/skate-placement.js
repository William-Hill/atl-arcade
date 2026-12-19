// Skate object placement on real mapped features (#14, M1-04). Pure.
//
// placeSkateObjects() reads mapped features (OpenStreetMap nodes and ways in
// level meters) and puts one skate feature of assets/skate-features at each
// feature that a rule accepts. A rule gives the model and an ordered list of
// candidate positions at the mapped feature. The solver takes the first
// candidate that has clear ground under it, a clear run-up and roll-out, and
// no contact with a trail, a path, a sidewalk, or a street. An object and
// its lanes also stay out of the keep-out rings (the planting beds of the
// art, #518) and clear of the prop colliders. The solver never
// reads a position that a person wrote: the rules and the constants below
// are the only inputs. The rules are in docs/skate-object-placement.md.
//
// A mapped feature is { id, tags, points: [[x, z]], closed } with the id
// "n<OSM node id>" or "w<OSM way id>". A placed object is
// { id, rule, kind, model, feature, position: [x, y, z], yaw, station,
//   offset, side }.

import { pointAt, projectOnLine } from "../playtest/trail-script.js";
import { pointInRings } from "./geo/geo-ground.js";

export const PLACEMENT = {
  reach: 35, // m from the trail center line where a mapped feature counts
  margin: 0.3, // m of clear ground around the footprint of an object
  flat: 0.15, // m, the largest ground height difference under an object
  runUp: 8, // m of clear lane before an object
  rollOut: 8, // m of clear lane after an object
  lane: 0.3, // m of lane at each side of the object width (the body radius of the skater)
  step: 0.5, // m between two ground samples of a lane
  rise: 0.12, // m, the largest ground step between two lane samples
  grade: 0.12, // the largest mean grade of a lane
  trailMargin: 0.75, // m between an object and the edge of a trail
  walkMargin: 0.2, // m between an object and the edge of a path or sidewalk
  apart: 0.6, // m between a lane of one object and another object
  propGap: 1.2, // m between an object and a prop collider: the skater (0.9 m with the reach pad) goes through the gap
  bedMargin: 0.3, // m between an object or a lane and a keep-out ring (a planting bed)
  rackShift: 3, // m, the largest move of a rail from its bicycle parking node
  rackLong: 20, // bicycle capacity from which the rail is the 6 m bar
  stepsSide: 1.5, // m from the center line of steps to its handrail or edge
  walkReach: 10, // m from the trail where a sidewalk gets a curb ledge
  walkSide: 0.65, // m from the edge of a sidewalk to the center of its ledge
  dockReach: 12, // m from the trail where a building wall gets a dock ledge
  dockWall: 8, // m, the shortest wall for a dock ledge
  dockGap: 1.2, // m from the wall to the center of the dock ledge
  planterEvery: 60, // m of trail for each planter ledge of a park
  planterSide: [5.5, 6.5, 7.5, 8.5, 9.5, 4.5], // m from the trail center line to a planter, in the order of choice
  planterShift: 12, // m, the largest move of a planter along the trail
  rampSide: 1.9, // m from the center line of a mapped ramp to the kicker
  rampShift: 6, // m, the largest move of the kicker toward the trail
};

const unit = (dx, dz) => {
  const n = Math.hypot(dx, dz) || 1;
  return [dx / n, dz / n];
};

// The yaw that puts the model long side (+x) along (ax, az).
export const yawAlong = (ax, az) => Math.atan2(-az, ax);
// The yaw of a ramp that the skater rides in the direction (tx, tz): the
// model front (+z, the low side) faces the skater.
export const yawRide = (tx, tz) => Math.atan2(-tx, -tz);

// The block: `meters` m of the trail strip `way` from the point nearest to
// `from`, as a line [[x, z]].
export function blockLine(level, block) {
  const strip = level.strips.find((s) => s.id === block.way);
  if (!strip) throw new Error(`skate placement: no strip ${block.way}`);
  const start = projectOnLine(strip.points, block.from[0], block.from[1]).s;
  const line = [pointAt(strip.points, start)];
  let acc = 0;
  for (let i = 0; i < strip.points.length - 1; i += 1) {
    const [ax, az] = strip.points[i];
    const [bx, bz] = strip.points[i + 1];
    acc += Math.hypot(bx - ax, bz - az);
    if (acc > start + 1e-6 && acc < start + block.meters - 1e-6) line.push([bx, bz]);
  }
  line.push(pointAt(strip.points, start + block.meters));
  let length = 0;
  for (let i = 0; i < line.length - 1; i += 1) length += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
  return { line, length };
}

// The place of a point at the block: its station `s` along the line, its
// distance `d`, the trail direction there, and the unit vector to the trail.
// `inside` is false for a point before the start or after the end.
export function stationOf(block, x, z) {
  const { s, d } = projectOnLine(block.line, x, z);
  const a = pointAt(block.line, Math.max(0, s - 0.5));
  const b = pointAt(block.line, Math.min(block.length, s + 0.5));
  const tangent = unit(b[0] - a[0], b[1] - a[1]);
  const on = pointAt(block.line, s);
  const toward = d > 1e-6 ? unit(on[0] - x, on[1] - z) : [0, 0];
  // The side of the trail, for a rider who goes along the line: "right" or "left".
  const cross = tangent[0] * (z - on[1]) - tangent[1] * (x - on[0]);
  return { s, d, tangent, toward, side: cross >= 0 ? "right" : "left", inside: s > 1e-3 && s < block.length - 1e-3 };
}

function lengthOf(points) {
  let s = 0;
  for (let i = 0; i < points.length - 1; i += 1) s += Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
  return s;
}

// The points of a line each `every` m, with the line direction at each, in
// the order of the distance from the point at `first` m along the line.
function alongLine(points, every, first) {
  const total = lengthOf(points);
  const out = [];
  const n = Math.max(1, Math.floor(total / every));
  for (let i = 0; i <= n; i += 1) {
    const s = Math.min(total, i * every);
    const p = pointAt(points, s);
    const a = pointAt(points, Math.max(0, s - 0.25));
    const b = pointAt(points, Math.min(total, s + 0.25));
    out.push({ s, p, dir: unit(b[0] - a[0], b[1] - a[1]) });
  }
  return out.sort((u, v) => Math.abs(u.s - first) - Math.abs(v.s - first) || u.s - v.s);
}

const yes = (v) => v === "yes";
const hasHandrail = (tags) => Object.entries(tags).some(([k, v]) => k.startsWith("handrail") && v !== "no");
// The distance from a mapped line to the trail, at the part of the line by the block.
const nearest = (block, points) => alongLine(points, 2, 0).reduce((best, { p }) => (stationOf(block, ...p).inside ? Math.min(best, stationOf(block, ...p).d) : best), Infinity);

// The rules, in the order of placement. `match` accepts a mapped feature,
// `models` gives the skate features to try (the longest first), and
// `candidates` gives the positions to try, in order: { x, z, yaw }. A rule
// with `slots` places one object for each slot of a feature.
export const RULES = [
  {
    // A footpath that goes from the trail to a street or a building (not a
    // sidewalk, a mapped ramp, or a bridge) is a low seat wall at its edge.
    // This rule is first: a path has few clear positions, and a rail at a
    // bicycle parking node can move (#518).
    id: "path-ledge",
    kind: "ledge",
    match: (f, block, k) => !f.closed && f.points.length > 1 && f.tags.highway === "footway" && f.tags.footway !== "sidewalk" && !yes(f.tags.ramp) && !yes(f.tags["ramp:wheelchair"]) && !f.tags.bridge && !f.tags.level && nearest(block, f.points) <= k.walkReach,
    models: () => ["ledge_concrete_3m"],
    candidates: (f, block, k) => walkCandidates(f, block, k, (c) => stationOf(block, ...c.p).d),
  },
  {
    // A bicycle parking node is a flat bar rail along the trail direction.
    id: "rack-rail",
    kind: "rail",
    match: (f) => !f.closed && f.points.length === 1 && f.tags.amenity === "bicycle_parking",
    models: (f, k) => (Number(f.tags.capacity) >= k.rackLong ? ["rail_flatbar_6m", "rail_flatbar_3m"] : ["rail_flatbar_3m"]),
    *candidates(f, block, k) {
      const [x, z] = f.points[0];
      const st = stationOf(block, x, z);
      const lats = [0];
      for (let lat = 0.5; lat <= k.rackShift + 1e-9; lat += 0.5) lats.push(lat, -lat);
      for (const lat of lats)
        for (const along of [0, 1.5, -1.5, 3, -3]) yield { x: x + st.toward[0] * lat + st.tangent[0] * along, z: z + st.toward[1] * lat + st.tangent[1] * along, yaw: yawAlong(...st.tangent) };
    },
  },
  {
    // Steps with a mapped handrail are a round rail along the steps.
    id: "handrail-rail",
    kind: "rail",
    match: (f) => !f.closed && f.tags.highway === "steps" && hasHandrail(f.tags),
    models: () => ["rail_round_3m"],
    candidates: stepsCandidates,
  },
  {
    // Steps with no mapped handrail are a concrete ledge at the stair edge.
    id: "stair-ledge",
    kind: "ledge",
    match: (f) => !f.closed && f.tags.highway === "steps" && !hasHandrail(f.tags),
    models: () => ["ledge_concrete_3m"],
    candidates: stepsCandidates,
  },
  {
    // A sidewalk next to the trail is a concrete curb ledge at its trail edge.
    id: "walk-curb",
    kind: "ledge",
    match: (f, block, k) => !f.closed && f.points.length > 1 && f.tags.highway === "footway" && f.tags.footway === "sidewalk" && nearest(block, f.points) <= k.walkReach,
    models: (f) => (lengthOf(f.points) >= 10 ? ["ledge_concrete_6m", "ledge_concrete_3m"] : ["ledge_concrete_3m"]),
    candidates: (f, block, k) => walkCandidates(f, block, k, (c) => stationOf(block, ...c.p).s),
  },
  {
    // A building wall that faces the trail is a dock ledge along the wall.
    id: "dock-ledge",
    kind: "ledge",
    match: (f) => f.closed && Boolean(f.tags.building),
    models: () => ["ledge_concrete_6m", "ledge_concrete_3m"],
    *candidates(f, block, k) {
      const walls = [];
      for (let i = 0; i < f.points.length; i += 1) {
        const a = f.points[i];
        const b = f.points[(i + 1) % f.points.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < k.dockWall) continue;
        const pts = alongLine([a, b], 2, len / 2).filter((c) => stationOf(block, ...c.p).inside);
        const d = pts.reduce((m, c) => Math.min(m, stationOf(block, ...c.p).d), Infinity);
        if (d <= k.dockReach) walls.push({ d, pts });
      }
      walls.sort((u, v) => u.d - v.d);
      for (const wall of walls)
        for (const { p, dir } of wall.pts.sort((u, v) => stationOf(block, ...u.p).d - stationOf(block, ...v.p).d)) {
          const st = stationOf(block, ...p);
          const n = [-dir[1], dir[0]];
          const sign = n[0] * st.toward[0] + n[1] * st.toward[1] >= 0 ? 1 : -1;
          yield { x: p[0] + n[0] * sign * k.dockGap, z: p[1] + n[1] * sign * k.dockGap, yaw: yawAlong(...dir) };
        }
    },
  },
  {
    // A park along the trail gets a planter ledge on its lawn for each
    // `planterEvery` m of trail, on the two sides of the trail in turn.
    id: "park-planter",
    kind: "ledge",
    match: (f) => f.closed && f.tags.leisure === "park",
    models: () => ["ledge_planter"],
    slots(f, block, k) {
      const out = [];
      for (let s = k.planterEvery / 2; s < block.length; s += k.planterEvery) out.push(s);
      return out;
    },
    *candidates(f, block, k, s0, index) {
      const alongs = [0];
      for (let a = 2; a <= k.planterShift + 1e-9; a += 2) alongs.push(a, -a);
      for (const side of index % 2 === 0 ? [1, -1] : [-1, 1])
        for (const off of k.planterSide)
          for (const along of alongs) {
            const s = s0 + along;
            if (s <= 0 || s >= block.length) continue;
            const on = pointAt(block.line, s);
            const t = stationOf(block, ...on).tangent;
            const x = on[0] - t[1] * side * off;
            const z = on[1] + t[0] * side * off;
            if (insideFeature(f, x, z)) yield { x, z, yaw: yawAlong(...t) };
          }
    },
  },
  {
    // A footway mapped as a ramp is a kicker at its side, along the trail.
    id: "access-ramp",
    kind: "ramp",
    match: (f) => !f.closed && f.points.length > 1 && f.tags.highway === "footway" && (yes(f.tags.ramp) || yes(f.tags["ramp:wheelchair"])),
    models: () => ["ramp_kicker"],
    *candidates(f, block, k) {
      const samples = alongLine(f.points, 2, 0).filter((c) => stationOf(block, ...c.p).inside);
      samples.sort((u, v) => stationOf(block, ...u.p).d - stationOf(block, ...v.p).d);
      for (let lat = k.rampSide; lat <= k.rampSide + k.rampShift + 1e-9; lat += 0.5)
        for (const { p } of samples) {
          const st = stationOf(block, ...p);
          for (const ride of [1, -1]) yield { x: p[0] + st.toward[0] * lat, z: p[1] + st.toward[1] * lat, yaw: yawRide(st.tangent[0] * ride, st.tangent[1] * ride) };
        }
    },
  },
];

// The positions at the two edges of a walk or a path, each 2 m along it, in
// the order of `order`. The edge that faces the trail comes first.
function* walkCandidates(f, block, k, order) {
  const half = (f.width ?? 2) / 2 + k.walkSide;
  const samples = alongLine(f.points, 2, 0).filter((c) => stationOf(block, ...c.p).inside);
  samples.sort((u, v) => order(u) - order(v));
  for (const edge of [1, -1])
    for (const { p, dir } of samples) {
      const st = stationOf(block, ...p);
      // The normal of the walk that points to the trail.
      const n = [-dir[1], dir[0]];
      const sign = (n[0] * st.toward[0] + n[1] * st.toward[1] >= 0 ? 1 : -1) * edge;
      yield { x: p[0] + n[0] * sign * half, z: p[1] + n[1] * sign * half, yaw: yawAlong(...dir) };
    }
}

function* stepsCandidates(f, block, k) {
  const total = lengthOf(f.points);
  for (const { p, dir } of alongLine(f.points, 1, total / 2)) {
    const st = stationOf(block, ...p);
    if (!st.inside) continue;
    const n = [-dir[1], dir[0]];
    const sign = n[0] * st.toward[0] + n[1] * st.toward[1] >= 0 ? 1 : -1;
    for (const side of [sign, -sign, 0]) yield { x: p[0] + n[0] * side * k.stepsSide, z: p[1] + n[1] * side * k.stepsSide, yaw: yawAlong(...dir) };
  }
}

// The kind of each ground id of a level: "open" (grass and park ground),
// "trail", "path", "sidewalk", "street", "building", "prop", or "other".
export function groundKinds(level) {
  const kinds = new Map([["ground", "open"]]);
  for (const b of level.buildings ?? []) kinds.set(b.id, "building");
  for (const a of level.areas ?? []) kinds.set(a.id, a.kind === "park" || a.kind === "grass" ? "open" : "other");
  for (const s of level.strips ?? []) kinds.set(s.id, s.bridge ? "other" : s.kind);
  return (id) => {
    if (id == null) return "none";
    if (kinds.has(id)) return kinds.get(id);
    if (id.startsWith("prop:")) return "prop";
    if (id.startsWith("junction:")) return "street";
    return "other";
  };
}

// The oriented rectangle of a placement: center, axis u (model +x), axis v
// (model +z), and the half sizes, from the footprint of the model.
function rectOf(model, placement, grow = 0) {
  const { min, max } = model.footprint;
  const c = Math.cos(placement.yaw);
  const s = Math.sin(placement.yaw);
  const u = [c, -s];
  const v = [s, c];
  const mx = (min[0] + max[0]) / 2;
  const mz = (min[1] + max[1]) / 2;
  return { c: [placement.position[0] + u[0] * mx + v[0] * mz, placement.position[2] + u[1] * mx + v[1] * mz], u, v, hu: (max[0] - min[0]) / 2 + grow, hv: (max[1] - min[1]) / 2 + grow };
}

// The footprint of a placed object { model fields, position, yaw } as a rectangle.
export const footprintRect = (model, placement) => rectOf(model, placement);

// The run-up and roll-out lanes of a placement, as rectangles. A grind
// object has a lane at each end of its long side. A ramp has the run-up at
// its front (+z) and the roll-out at its back.
export function lanesOf(model, placement, k = PLACEMENT) {
  const r = rectOf(model, placement);
  const ramp = model.kind === "ramp";
  const axis = ramp ? r.v : r.u;
  const half = ramp ? r.hv : r.hu;
  // The lane is as wide as the object plus the skater body at each side, so
  // each edge of the object has a clear line.
  const wide = (ramp ? r.hu : r.hv) + k.lane;
  const lane = (sign, length) => ({ c: [r.c[0] + axis[0] * sign * (half + length / 2), r.c[1] + axis[1] * sign * (half + length / 2)], u: axis, v: [-axis[1], axis[0]], hu: length / 2, hv: wide, sign });
  return ramp ? [lane(1, k.runUp), lane(-1, k.rollOut)] : [lane(-1, k.runUp), lane(1, k.rollOut)];
}

function samplesOf(rect, step) {
  const out = [];
  const nu = Math.max(1, Math.ceil((rect.hu * 2) / step));
  const nv = Math.max(1, Math.ceil((rect.hv * 2) / step));
  for (let i = 0; i <= nu; i += 1)
    for (let j = 0; j <= nv; j += 1) {
      const a = -rect.hu + (rect.hu * 2 * i) / nu;
      const b = -rect.hv + (rect.hv * 2 * j) / nv;
      out.push([rect.c[0] + rect.u[0] * a + rect.v[0] * b, rect.c[1] + rect.u[1] * a + rect.v[1] * b, i, j]);
    }
  return out;
}

const inRect = (rect, x, z, grow = 0) => Math.abs((x - rect.c[0]) * rect.u[0] + (z - rect.c[1]) * rect.u[1]) <= rect.hu + grow && Math.abs((x - rect.c[0]) * rect.v[0] + (z - rect.c[1]) * rect.v[1]) <= rect.hv + grow;
const rectsTouch = (a, b, grow) => samplesOf(a, 0.25).some(([x, z]) => inRect(b, x, z, grow)) || samplesOf(b, 0.25).some(([x, z]) => inRect(a, x, z, grow));

function distanceToLine(points, x, z) {
  return projectOnLine(points, x, z).d;
}

// The distance from the point (x, z) to a rectangle; 0 in the rectangle.
function distanceToRect(rect, x, z) {
  const a = Math.abs((x - rect.c[0]) * rect.u[0] + (z - rect.c[1]) * rect.u[1]) - rect.hu;
  const b = Math.abs((x - rect.c[0]) * rect.v[0] + (z - rect.c[1]) * rect.v[1]) - rect.hv;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0));
}

// True when the circle { c: [x, z], r } is less than `gap` m from a rectangle.
// A thin trunk can stand between two ground samples of a lane, so the
// solver tests the circle, not the samples (#518).
export const circleTouchesRect = (rect, circle, gap = 0) => distanceToRect(rect, circle.c[0], circle.c[1]) < circle.r + gap;

const cornersOf = (rect, grow = 0) =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [rect.c[0] + rect.u[0] * a * (rect.hu + grow) + rect.v[0] * b * (rect.hv + grow), rect.c[1] + rect.u[1] * a * (rect.hu + grow) + rect.v[1] * b * (rect.hv + grow)]);
const side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const segmentsCross = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

// True when the closed ring [[x, z]] and the rectangle, wider by `grow` m,
// have a common point.
export function ringTouchesRect(ring, rect, grow = 0) {
  const corners = cornersOf(rect, grow);
  if (ring.some(([x, z]) => inRect(rect, x, z, grow))) return true;
  if (corners.some(([x, z]) => pointInRings(x, z, [ring]))) return true;
  for (let i = 0; i < ring.length; i += 1)
    for (let j = 0; j < 4; j += 1) if (segmentsCross(ring[i], ring[(i + 1) % ring.length], corners[j], corners[(j + 1) % 4])) return true;
  return false;
}

// The keep-out areas with the box of each ring, for a fast first test.
function boxed(keepOut) {
  return (keepOut ?? []).map((area) => {
    const xs = area.ring.map((p) => p[0]);
    const zs = area.ring.map((p) => p[1]);
    return { ...area, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
  });
}

// The keep-out area that a rectangle (wider by `grow` m) touches, or null.
function keepOutAt(keepOut, rect, grow) {
  const reach = Math.hypot(rect.hu, rect.hv) + grow;
  for (const area of keepOut ?? []) {
    const [x0, z0, x1, z1] = area.box;
    if (rect.c[0] < x0 - reach || rect.c[0] > x1 + reach || rect.c[1] < z0 - reach || rect.c[1] > z1 + reach) continue;
    if (ringTouchesRect(area.ring, rect, grow)) return area;
  }
  return null;
}

// Why a placement is not clear, or null when it is clear. `ctx` is
// { level, env, kindOf, block, manifest, placed, keepOut, obstacles } with
// `env` the level env (createLevelEnv) with no skate object in it.
// `keepOut` is the list of keep-out areas { id, kind, ring, box } and
// `obstacles` is the list of prop colliders { c: [x, z], r, pad }.
export function blockedReason(model, placement, ctx, k = PLACEMENT) {
  const { level, env, kindOf, block } = ctx;
  const [x, , z] = placement.position;
  const st = stationOf(block, x, z);
  if (!st.inside || st.d > k.reach) return "outside the block";
  // 1. The ground under the object: open ground, and flat.
  const body = rectOf(model, placement, k.margin);
  let lo = Infinity;
  let hi = -Infinity;
  for (const [sx, sz] of samplesOf(body, 0.25)) {
    const g = env.sampleGround(sx, sz);
    const kind = kindOf(g?.id);
    if (kind !== "open") return `on ${kind}`;
    lo = Math.min(lo, g.height);
    hi = Math.max(hi, g.height);
  }
  if (hi - lo > k.flat) return "ground not flat";
  // 1b. The art and the props (#518): the object is in no keep-out ring (a
  // planting bed), and the skater can go between the object and each prop.
  const bare = rectOf(model, placement);
  const bed = keepOutAt(ctx.keepOut, bare, k.bedMargin);
  if (bed) return `on ${bed.kind}`;
  if ((ctx.obstacles ?? []).some((o) => circleTouchesRect(bare, o, k.propGap))) return "too near a prop";
  // 2. The trail, the paths and the sidewalks stay free.
  for (const s of level.strips ?? []) {
    if (!["trail", "path", "sidewalk"].includes(s.kind)) continue;
    const need = s.width / 2 + (s.kind === "trail" ? k.trailMargin : k.walkMargin);
    for (const [sx, sz] of samplesOf(rectOf(model, placement), 0.5)) if (distanceToLine(s.points, sx, sz) < need) return `too near ${s.kind} ${s.id}`;
  }
  // 3. The lanes: ground that the skater can roll on, with no wall, no
  // prop, no street, and no steep grade.
  for (const lane of lanesOf(model, placement, k)) {
    if ((ctx.obstacles ?? []).some((o) => circleTouchesRect(lane, o, o.pad ?? 0))) return "lane on prop";
    const inBed = keepOutAt(ctx.keepOut, lane, 0);
    if (inBed) return `lane on ${inBed.kind}`;
    const rows = new Map();
    for (const [sx, sz, i, j] of samplesOf(lane, k.step)) {
      const g = env.sampleGround(sx, sz);
      const kind = kindOf(g?.id);
      if (!["open", "trail", "path", "sidewalk"].includes(kind)) return `lane on ${kind}`;
      if (!rows.has(j)) rows.set(j, []);
      rows.get(j)[i] = g.height;
    }
    for (const heights of rows.values()) {
      for (let i = 0; i < heights.length - 1; i += 1) if (Math.abs(heights[i + 1] - heights[i]) > k.rise) return "lane has a step";
      if (Math.abs(heights[heights.length - 1] - heights[0]) > k.grade * lane.hu * 2) return "lane too steep";
    }
  }
  // 4. The other objects: no object in a lane of this one, and this one in
  // no lane of another.
  const mine = [rectOf(model, placement), ...lanesOf(model, placement, k)];
  for (const other of ctx.placed ?? []) {
    const om = ctx.manifest.features[other.model];
    const theirs = [rectOf(om, other), ...lanesOf(om, other, k)];
    if (mine.some((r) => rectsTouch(r, theirs[0], k.apart)) || theirs.some((r) => rectsTouch(r, mine[0], k.apart))) return `too near ${other.id}`;
  }
  return null;
}

const round = (v, n) => Math.round(v * 10 ** n) / 10 ** n;

// Places one object for each mapped feature that a rule accepts. `features`
// is the list of mapped features, `manifest` is
// assets/skate-features/features.json, and `env` is the level env with no
// skate object. Returns { objects, skipped }: `skipped` lists each accepted
// feature with no clear position and the reasons. `keepOut` is the list of
// areas where no object and no lane can be: { id, kind, ring: [[x, z]] }
// (the planting beds of the art, levels/<level>/planting-beds.json).
// `block.without` names the objects that a decision keeps out of the block,
// each with its reason; such a feature is in `skipped` with that reason.
// `obstacles` is the list of prop colliders: { c: [x, z], r, pad }. `pad` is
// the reach pad of the skater at that prop (a tree or a lamp): a lane is
// clear of the collider by the pad.
export function placeSkateObjects({ level, env, features, manifest, block: blockDef, rules = RULES, k = PLACEMENT, keepOut = [], obstacles = [] }) {
  const block = { ...blockDef, ...blockLine(level, blockDef) };
  const ctx = { level, env, kindOf: groundKinds(level), block, manifest, placed: [], keepOut: boxed(keepOut), obstacles };
  const skipped = [];
  // A feature counts when a point of its outline is by the block and in
  // reach, or when its ring holds a point of the block line.
  const inReach = (f) => {
    const outline = f.closed ? [...f.points, f.points[0]] : f.points;
    const near = (f.points.length > 1 ? alongLine(outline, 2, 0).map((c) => c.p) : f.points).some(([x, z]) => {
      const st = stationOf(block, x, z);
      return st.inside && st.d <= k.reach;
    });
    return near || (f.closed && alongLine(block.line, 5, 0).some((c) => insideFeature(f, ...c.p)));
  };
  for (const rule of rules) {
    const matches = features.filter((f) => inReach(f) && rule.match(f, block, k)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const f of matches) {
      // An object that a decision keeps out of the block (`without`): { "<rule>:<feature>": reason }.
      const out = block.without?.[`${rule.id}:${f.id}`];
      if (out) {
        skipped.push({ rule: rule.id, feature: f.id, reasons: { [out]: 1 } });
        continue;
      }
      const slots = rule.slots ? rule.slots(f, block, k) : [null];
      slots.forEach((slot, index) => {
        const reasons = {};
        let done = null;
        let tried = 0;
        for (const name of rule.models(f, k)) {
          const model = manifest.features[name];
          if (!model) throw new Error(`skate placement: no skate feature "${name}"`);
          for (const c of rule.candidates(f, block, k, slot, index)) {
            tried += 1;
            const placement = { position: [round(c.x, 2), 0, round(c.z, 2)], yaw: round(c.yaw, 4) };
            // The object stands on the lowest ground under it, so no part of it is in the air.
            let low = Infinity;
            for (const [sx, sz] of samplesOf(rectOf(model, placement), 0.25)) low = Math.min(low, env.sampleGround(sx, sz)?.height ?? Infinity);
            const why = Number.isFinite(low) ? blockedReason(model, { ...placement, position: [placement.position[0], round(low, 2), placement.position[2]] }, ctx, k) : "no ground";
            if (why) {
              reasons[why] = (reasons[why] ?? 0) + 1;
              continue;
            }
            placement.position[1] = round(low, 2);
            const st = stationOf(block, placement.position[0], placement.position[2]);
            done = { id: `${rule.id}:${f.id}${rule.slots ? `:${index + 1}` : ""}`, rule: rule.id, kind: rule.kind, model: name, feature: f.id, tags: f.tags, ...placement, station: round(st.s, 1), offset: round(st.d, 1), side: st.side };
            break;
          }
          if (done) break;
        }
        if (done) ctx.placed.push(done);
        else if (tried) skipped.push({ rule: rule.id, feature: f.id, reasons });
      });
    }
  }
  const objects = ctx.placed.sort((a, b) => a.station - b.station || (a.id < b.id ? -1 : 1));
  return { objects, skipped };
}

// True when (x, z) is in the closed ring of a mapped feature.
function insideFeature(f, x, z) {
  return f.closed && pointInRings(x, z, [f.points]);
}
