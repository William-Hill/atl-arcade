// Pedestrians: people out walking on the BeltLine trail, the sidewalks, and
// the street edges, more of them near the storefronts and the landmarks.
// Pure and seeded: no Three.js here. The render is src/render/peds-view.js.
//
// The gen-city approach: a pool of walkers lives around the camera. Each
// walker follows a route (a center line from the level) at an arc length
// `s` and a side offset (positive is on the right of +s), and keeps right.
// A walker that falls out of the pool radius comes back at a spawn point in
// the ring at the pool edge, picked by the density: a base per route kind
// plus a Gaussian bump at each hub (a shop front, a storefront, a
// landmark). Walkers step aside for Nia, the crowd, the street props, and
// each other, stop now and then near a hub (window shopping), and turn
// around at the end of a route. A move that would overlap another walker
// or Nia does not happen, so walkers never overlap. They never change
// Nia's motion.

import { SKATER_BODIES, skateFor } from "./skate/body.js";
import { chainStrips, projectOnLine } from "../playtest/trail-script.js";
import { createPath, pathOffsetPoint, pathPoint, pathTangent, samplePathPose } from "./npc/path.js";
import { CROWD, seededRandom } from "./npc/crowd.js";
import { closestApproach, giveWay, niaMotion } from "./npc/give-way.js";
import { sidewalkLayout, piecePoints } from "../level/geo/curbs.js";
import { createGeoGroundSampler, GEO_CELL, geoShapes } from "../level/geo/geo-ground.js";
import { EDGE } from "../level/geo/lanes.js";
import { orientRing } from "../level/geo/extrude.js";
import { frontEdges } from "../level/geo/facade-kit.js";
import { shopSignName } from "../level/geo/shop-signs.js";
import { LANDMARKS } from "../level/geo/landmarks.js";
import { propObstacles } from "../level/geo/props.js";
import { createGrid, gridNear, gridOf, gridSet } from "./grid.js";
import { farStride, stepsOnTick, viewerDistance } from "./far-step.js";
import { ACT, POSE, busStops, cheerIds, groupSize, groupSlot, nearestFreePlace, pedPlaces, pickRole, placePassed, stayTime, stepToward, takesGoal, walkableAt } from "./ped-activity.js";

export const PEDS = {
  radius: 0.3, // m, the circle a walker keeps clear
  speed: [1.0, 1.5], // m/s, the cruise range
  accel: 1.5, // m/s^2
  stride: 1.45, // m per walk cycle (two steps)
  look: 3.5, // m, how far ahead a walker looks for something in its way
  margin: 0.15, // m of extra room when stepping around something
  asideSpeed: 0.7, // m/s, the side step
  giveWay: 7, // m, a walker steps aside when Nia is this close
  trailLook: 18, // m, time to clear the middle even on an overtake
  trailClear: 1.15, // m each side of the centre for a rider and a walker with passing room
  niaRadius: 0.45,
  niaMargin: 0.5,
  pauseRate: 0.012, // pauses per s per unit of hub density
  pause: [2, 7], // s, a window-shopping stop
  endPause: [0.5, 2], // s, at the end of a route
  idle: 0.12, // the share of walkers that spawn standing near a hub
  stuck: 3, // s held still before a walker turns around
  jump: 60, // m: a focus move this big (a fast travel) scatters the pool again
  scatterMin: 8, // m from the focus, the nearest scatter spawn
  heightStep: 0.5, // m walked between two ground samples
  sample: 4, // m between two spawn candidates on a route
  cell: 32, // m, the spawn candidate grid
  near: 4, // m, the cell of the walker grid for the neighbor search (#189)
  // Far-step (#189): a walker this far (m) from the camera and from Nia
  // steps every `stride` ticks (src/sim/far-step.js). Inside the first band
  // (give way, the crowd, the props) it steps on every tick.
  far: [
    [40, 2],
    [80, 4],
    [130, 6],
  ],
};

// The pool size and the pool radius (m) by quality tier. The fog hides the
// pool edge (fogNear in src/render/quality.js). With the grid and the
// far-step (#189), 120 walkers take about 0.3 ms per step in Node (npm run
// perf:sim) and 0.5 to 0.6 ms in the browser; 320 take about 0.65 ms in Node.
// `?peds=<n>` sets another count. The counts were 70, 50 and 120 until
// 2026-11-07: the owner saw too many people, and the trail read as a queue
// (docs/decisions.md).
export const PED_COUNT = { low: 60, phone: 45, high: 90 };

// Pure: the walker count for a tier and the `peds` URL value. "0" turns the
// walkers off (0). A positive whole number sets the count, up to 400.
export function pedCount(quality, param) {
  const tier = PED_COUNT[quality] ?? PED_COUNT.low;
  if (param == null || param === "") return tier;
  const n = Number(param);
  if (!Number.isFinite(n)) return tier;
  return Math.max(0, Math.min(400, Math.round(n)));
}
export const PED_RADIUS = { low: 150, phone: 140, high: 200 };

// The density of each route kind (walkers per m of route, relative), and
// the peak of a hub bump. A hub bump has the Gaussian width `sigma` (m).
export const DENSITY = { trail: 1, sidewalk: 0.3, edge: 0.1 };
export const HUBS = { landmark: 4, shop: 3, storefront: 1.2, park: 2, bus: 1.5, sigma: 30, landmarkStep: 25 };
// The parks with more people (#133): a hub each HUBS.landmarkStep m of the
// park outline.
export const HUB_PARKS = ["Historic Fourth Ward Park"];

// The route lanes: the keep-right offset (m from the route center line)
// and the room (the largest offset a walker may step out to).
const LANES = {
  trail: (w) => ({ lane: w / 2 - 0.45, room: w / 2 + 0.5 }), // the trail edge, and the shoulder
  sidewalk: (w) => ({ lane: Math.min(0.5, w / 2 - PEDS.radius), room: w / 2 - PEDS.radius + 0.05 }),
  edge: () => ({ lane: 0.4, room: 0.8 }),
};
// The street edge walk: this far past the street side (m). A run of edge
// shorter than `minRun` is left out.
export const EDGE_WALK = { out: 1.1, step: 2, minRun: 24 };

const ROUTES = new WeakMap();
const COMPACT_ROUTES = new WeakMap();

function centroid(ring) {
  let x = 0;
  let z = 0;
  for (const p of ring) {
    x += p[0];
    z += p[1];
  }
  return [x / ring.length, z / ring.length];
}

// The density hubs: { kind, x, z, w }. A storefront or a shop gets one hub
// at the middle of its front wall (frontEdges() in facade-kit.js), and a
// landmark building gets hubs every HUBS.landmarkStep m along its outline.
export function pedHubs(level, fronts = frontEdges(level)) {
  const hubs = [];
  const parks = new Set(HUB_PARKS);
  for (const a of level.areas ?? []) {
    if (a.kind !== "park" || !parks.has(a.name) || !(a.outer?.length >= 3)) continue;
    let acc = 0;
    for (let i = 0; i < a.outer.length; i += 1) {
      const p = a.outer[i];
      const q = a.outer[(i + 1) % a.outer.length];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      for (let t = HUBS.landmarkStep - acc; t < len; t += HUBS.landmarkStep) hubs.push({ kind: "park", x: p[0] + ((q[0] - p[0]) * t) / len, z: p[1] + ((q[1] - p[1]) * t) / len, w: HUBS.park });
      acc = (acc + len) % HUBS.landmarkStep;
    }
  }
  const landmarkNames = new Set(LANDMARKS.map((l) => l.buildingName));
  for (const b of level.buildings ?? []) {
    if (!(b.outer?.length >= 3)) continue;
    if (landmarkNames.has(b.name)) {
      const ring = b.outer;
      for (let i = 0; i < ring.length; i += 1) {
        const a = ring[i];
        const c = ring[(i + 1) % ring.length];
        const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
        const n = Math.max(1, Math.round(len / HUBS.landmarkStep));
        for (let k = 0; k < n; k += 1) {
          const t = (k + 0.5) / n;
          hubs.push({ kind: "landmark", x: a[0] + (c[0] - a[0]) * t, z: a[1] + (c[1] - a[1]) * t, w: HUBS.landmark });
        }
      }
      continue;
    }
    const shop = Boolean(shopSignName(b.use));
    const front = fronts.get(b.id);
    if (!shop && !front) continue;
    let at = centroid(b.outer);
    if (front && Number.isInteger(front.edge)) {
      const ring = orientRing(b.outer, false);
      const a = ring[front.edge];
      const c = ring[(front.edge + 1) % ring.length];
      if (a && c) at = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    }
    hubs.push({ kind: shop ? "shop" : "storefront", x: at[0], z: at[1], w: shop ? HUBS.shop : HUBS.storefront });
  }
  return hubs;
}

function hubGrid(hubs, cell) {
  const grid = new Map();
  for (const h of hubs) {
    const k = `${Math.floor(h.x / cell)},${Math.floor(h.z / cell)}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(h);
  }
  return grid;
}

// The hub density at (x, z): the sum of the hub bumps.
export function hubDensity(routes, x, z) {
  const { grid, cell } = routes.hubIndex;
  const s2 = 2 * HUBS.sigma * HUBS.sigma;
  const reach = Math.ceil((3 * HUBS.sigma) / cell);
  const ix = Math.floor(x / cell);
  const iz = Math.floor(z / cell);
  let sum = 0;
  for (let a = ix - reach; a <= ix + reach; a += 1) {
    for (let b = iz - reach; b <= iz + reach; b += 1) {
      for (const h of grid.get(`${a},${b}`) ?? []) {
        const d2 = (h.x - x) ** 2 + (h.z - z) ** 2;
        if (d2 < 9 * HUBS.sigma * HUBS.sigma) sum += h.w * Math.exp(-d2 / s2);
      }
    }
  }
  return sum;
}

// The street edge walks: for each main or residential street with no
// sidewalk on a side, the line EDGE_WALK.out m past that side, cut where
// it is not on open ground (a building, a street, a sidewalk, a path).
export function edgeWalks(level, sample = createGeoGroundSampler(level)) {
  const open = new Set(["ground", ...(level.areas ?? []).filter((a) => a.kind === "park").map((a) => a.id)]);
  const out = [];
  for (const s of level.strips ?? []) {
    if (s.kind !== "street" || s.bridge || !EDGE.has(s.highway) || s.points.length < 2) continue;
    const path = createPath(s.points);
    const n = Math.floor(path.length / EDGE_WALK.step);
    if (n < 2) continue;
    for (const side of [-1, 1]) {
      const off = side * (s.width / 2 + EDGE_WALK.out);
      let run = [];
      const flush = () => {
        if (run.length >= 2 && (run.length - 1) * (path.length / n) >= EDGE_WALK.minRun) out.push({ id: `${s.id}:${side > 0 ? "r" : "l"}${out.length}`, points: run });
        run = [];
      };
      for (let k = 0; k <= n; k += 1) {
        const p = pathOffsetPoint(path, (k / n) * path.length, off);
        const id = sample(p[0], p[1])?.id;
        if (open.has(id)) run.push(p);
        else flush();
      }
      flush();
    }
  }
  return out;
}

function routeOf(kind, points, width, stripIds, height) {
  const path = createPath(points);
  return { kind, path, ...LANES[kind](width), stripIds, height, bridges: [] };
}

// The spans of a trail route ([s0, s1]) with no shoulder: each bridge (2 m
// past each end), so a walker who steps aside stays on the deck, and each
// place where the shoulder is not walkable (a street that the trail
// crosses), 2 m each way.
function bridgeSpans(route, strips, walkable) {
  for (const b of strips) {
    if (!b.bridge || b.points.length < 2) continue;
    const ends = [b.points[0], b.points[b.points.length - 1]].map(([x, z]) => projectOnLine(route.path.points, x, z));
    if (ends.some((e) => e.d > 3)) continue;
    route.bridges.push([Math.min(ends[0].s, ends[1].s) - 2, Math.max(ends[0].s, ends[1].s) + 2]);
  }
  const spans = [];
  for (let s = 0; s <= route.path.length; s += WALK_CHECK) {
    const off = [-route.room, route.room].some((o) => {
      const [x, z] = pathOffsetPoint(route.path, s, o);
      return !walkable(x, z);
    });
    if (!off) continue;
    const last = spans[spans.length - 1];
    if (last && last[1] >= s - 2) last[1] = s + 2;
    else spans.push([s - 2, s + 2]);
  }
  route.bridges.push(...spans);
  // The deck room: the trail edge less a walker radius.
  route.deckRoom = route.lane + 0.45 - PEDS.radius;
}

// Pure: the room (the largest offset) of `route` at arc length `s`.
export function roomAt(route, s) {
  for (const [a, b] of route.bridges) if (s >= a && s <= b) return route.deckRoom;
  return route.room;
}

// The routes of a level, its hubs, and the spawn candidates. One build per
// level object. `fronts` is the Map of frontEdges() (tests can pass one).
export function pedRoutes(level, { fronts, surfaceIndex = null, compact = false } = {}) {
  const cache = compact ? COMPACT_ROUTES : ROUTES;
  if (cache.has(level)) return cache.get(level);
  const strips = level.strips ?? [];
  const surf = level.surfaces ?? {};
  const routes = [];
  const built = {};
  const trailIds = new Set(strips.filter((s) => s.kind === "trail").map((s) => s.id));
  const trailW = strips.find((s) => s.kind === "trail")?.width ?? 4.3;
  const ground = createGeoGroundSampler(level, GEO_CELL, { surfaceIndex });
  // Skate triangles have no kind, so skipping them preserves the lookup result.
  const kindOf = new Map(geoShapes(level, { skipSurfaces: Boolean(surfaceIndex) }).map((g) => [g.id, g.kind]));
  const walkable = walkableAt(ground, kindOf);
  for (const line of chainStrips(strips, "trail")) {
    const r = routeOf("trail", line, trailW, trailIds, surf.trail ?? 0);
    if (r.path.length > 30) {
      bridgeSpans(r, strips.filter((s) => s.kind === "trail"), walkable);
      routes.push(r);
    }
  }
  // The sidewalks less the parts on a street (curbs.js cuts), chained over
  // the strip joints. A bridge sidewalk is whole.
  const layout = sidewalkLayout(level);
  const pieces = [];
  for (const s of strips) {
    if (s.kind !== "sidewalk") continue;
    const L = createPath(s.points).length;
    const cuts = (layout.get(s.id)?.cuts ?? []).slice().sort((a, b) => a[0] - b[0]);
    let at = 0;
    for (const [a, b] of [...cuts, [L, L]]) {
      if (a - at > 1) pieces.push({ kind: "sidewalk", id: s.id, points: piecePoints(s.points, [at, a]) });
      at = Math.max(at, b);
    }
  }
  const walkIds = new Set(strips.filter((s) => s.kind === "sidewalk").map((s) => s.id));
  const walkW = Math.min(2, ...strips.filter((s) => s.kind === "sidewalk").map((s) => s.width));
  // A sidewalk or an edge walk is checked piece by piece the first time a
  // walker comes there (routeOpen()): a walker turns around where the walk
  // room is not walkable (#133).
  for (const line of chainStrips(pieces, "sidewalk")) {
    const r = routeOf("sidewalk", line, walkW, walkIds, surf.sidewalk ?? 0);
    if (r.path.length > 12) routes.push(r);
  }
  for (const e of edgeWalks(level, ground)) routes.push(routeOf("edge", e.points, 0, new Set(), surf.ground ?? 0));
  for (const r of routes) if (r.kind !== "trail") r.open = new Uint8Array(Math.ceil(r.path.length / OPEN_CHUNK) + 1);
  built.walkable = walkable;
  // Only inspect nearby endpoints when a rider might turn off the trail.
  const entrances = [];
  for (const { kind, points } of strips) {
    if (kind !== "path" || points.length < 2) continue;
    for (const [x, z] of [points[0], points.at(-1)]) entrances.push({ x, z, points });
  }
  built.entrances = gridOf(entrances, PEDS.near);

  const hubs = pedHubs(level, fronts ?? frontEdges(level));
  Object.assign(built, { routes, hubs });
  // The bus stops on the sidewalks of the main streets, each a hub.
  const highway = new Map(strips.filter((s) => s.kind === "street").map((s) => [s.id, s.highway]));
  const streets = createGeoGroundSampler({ ...level, buildings: [], areas: [], strips: strips.filter((s) => s.kind === "street") }, GEO_CELL, { surfaceIndex });
  // busStops only reads routes. Skip the temporary grid on the compact path.
  if (!compact) built.candidates = { grid: candidateGrid(routes, () => 0) };
  built.stops = busStops(built, (x, z) => highway.get(streets(x, z)?.id) ?? null).filter((st) => routeOpen(built, routes[st.route], st.s));
  for (const st of built.stops) hubs.push({ kind: "bus", x: st.x, z: st.z, w: HUBS.bus });
  built.hubIndex = { grid: hubGrid(hubs, HUBS.sigma), cell: HUBS.sigma };
  // The spawn candidates: a point every PEDS.sample m of each route, with
  // its density weight.
  const points = [];
  const grid = candidateGrid(routes, (x, z) => hubDensity(built, x, z), points);
  built.candidates = compact ? compactCandidates(grid, points.length) : { points, grid };
  cache.set(level, built);
  return built;
}

// The walk room of a sidewalk or an edge walk, checked in pieces of
// OPEN_CHUNK m (each 1 m: the center and both room edges, WALK_MARGIN m
// wider for a corner between two checks). A piece on a street, a junction,
// a building corner, or off the level is closed. Each piece is checked
// once, on first use, and kept on the route (it depends only on the level).
const OPEN_CHUNK = 4;
const WALK_CHECK = 1;
const WALK_MARGIN = 0.15;
export function routeOpen(built, route, s) {
  if (!route.open) return true;
  const i = Math.max(0, Math.min(route.open.length - 1, Math.floor(s / OPEN_CHUNK)));
  if (route.open[i] === 0) {
    let ok = true;
    for (let at = i * OPEN_CHUNK; ok && at <= (i + 1) * OPEN_CHUNK; at += WALK_CHECK) {
      const t = Math.min(at, route.path.length);
      for (const o of [-route.room - WALK_MARGIN, 0, route.room + WALK_MARGIN]) {
        const [x, z] = pathOffsetPoint(route.path, t, o);
        if (!built.walkable(x, z)) {
          ok = false;
          break;
        }
      }
    }
    route.open[i] = ok ? 1 : 2;
  }
  return route.open[i] === 1;
}

function candidateGrid(routes, hubAt, points = []) {
  const grid = new Map();
  routes.forEach((r, ri) => {
    for (let s = 1; s < r.path.length - 1; s += PEDS.sample) {
      const [x, z] = pathOffsetPoint(r.path, s, 0);
      const hub = hubAt(x, z);
      const p = { route: ri, s, x, z, hub, w: DENSITY[r.kind] * (1 + hub) };
      const k = `${Math.floor(x / PEDS.cell)},${Math.floor(z / PEDS.cell)}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(p);
      points.push(p);
    }
  });
  return grid;
}

// Replace each private bucket with an offset into [count, ...records].
// Doubles preserve the original weights, coordinates and distance tests.
// Cold callers (inspection) can still read a cell with get.
class PackedGrid {
  constructor(cells, count, fields) {
    this.cells = cells;
    this.fields = fields;
    const data = this.data = new Float64Array(cells.size + count * fields.length);
    let i = 0;
    for (const [key, bucket] of cells) {
      cells.set(key, i);
      data[i++] = bucket.length;
      for (const item of bucket) for (const field of fields) data[i++] = item[field];
    }
  }

  read(i) {
    const item = {};
    for (const field of this.fields) item[field] = this.data[i++];
    return item;
  }

  get(key) {
    const start = this.cells.get(key);
    if (start === undefined) return;
    return Array.from({ length: this.data[start] }, (_, i) => this.read(start + 1 + i * this.fields.length));
  }
}

function compactCandidates(cells, count) {
  const grid = new PackedGrid(cells, count, ["route", "s", "x", "z", "hub", "w"]);
  return {
    grid,
    visitCell(key, visit) {
      const start = grid.cells.get(key);
      if (start === undefined) return;
      const data = grid.data;
      for (let i = start + 1, end = i + 6 * data[start]; i < end; i += 6) {
        visit(data[i], data[i + 2], data[i + 3]);
      }
    },
    // Debug enumeration follows candidateGrid's route and distance order.
    get points() {
      const points = [];
      for (const key of grid.cells.keys()) for (const p of grid.get(key)) points.push(p);
      return points.sort((a, b) => a.route - b.route || a.s - b.s);
    },
  };
}

// The spawn candidates between rMin and rMax m of (fx, fz), with the
// running sum of their weights, for a weighted pick.
function candidatesIn(routes, fx, fz, rMin, rMax) {
  const { grid } = routes.candidates;
  const list = [];
  const cum = [];
  let total = 0;
  const c = PEDS.cell;
  for (let a = Math.floor((fx - rMax) / c); a <= Math.floor((fx + rMax) / c); a += 1) {
    for (let b = Math.floor((fz - rMax) / c); b <= Math.floor((fz + rMax) / c); b += 1) {
      const key = `${a},${b}`;
      if (grid instanceof PackedGrid) {
        const start = grid.cells.get(key);
        if (start === undefined) continue;
        const data = grid.data;
        for (let i = start + 1, end = i + 6 * data[start]; i < end; i += 6) {
          const d = Math.hypot(data[i + 2] - fx, data[i + 3] - fz);
          if (d < rMin || d > rMax) continue;
          total += data[i + 5];
          list.push(i);
          cum.push(total);
        }
        continue;
      }
      for (const p of grid.get(key) ?? []) {
        const d = Math.hypot(p.x - fx, p.z - fz);
        if (d < rMin || d > rMax) continue;
        total += p.w;
        list.push(p);
        cum.push(total);
      }
    }
  }
  return grid instanceof PackedGrid ? { list, cum, total, grid } : { list, cum, total };
}

function pick(set, u) {
  const target = u * set.total;
  let lo = 0;
  let hi = set.cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (set.cum[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return set.grid ? set.grid.read(set.list[lo]) : set.list[lo];
}

const lerp = (r, [a, b]) => a + r * (b - a);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function placePed(state, p) {
  const r = state.routes[p.route];
  const [x, z] = pathOffsetPoint(r.path, p.s, p.offset);
  const [tx, tz] = pathTangent(r.path, p.s);
  acceptPose(state, p, x, z, tx, tz);
}

function acceptPose(state, p, x, z, tx, tz) {
  p.x = x;
  p.z = z;
  p.fx = tx * p.dir;
  p.fz = tz * p.dir;
  gridSet(state.grid, p, x, z);
}

function sampleHeight(state, p) {
  const r = state.routes[p.route];
  p.y = state.heightAt(p.x, p.z, p.ySampled ? p.y : undefined, r);
  p.ySampled = p.s;
  p.hub = hubDensity(state.built, p.x, p.z);
}

function overlapsPed(state, self, x, z) {
  const rr = 2 * PEDS.radius;
  return gridNear(state.grid, x, z, rr, (o) => {
    if (o === self || !o.live) return false;
    const dx = o.x - x;
    const dz = o.z - z;
    return dx * dx + dz * dz < rr * rr;
  });
}

// The others (the crowd, the NPC skaters) and Nia as circles: { x, z, r },
// in a grid (8 m cells). `maxR` is the largest circle.
export function moverGrid(others, nia) {
  const list = others.map((o) => ({ x: o.x, z: o.z, r: o.radius ?? o.r ?? 0.4, nia: false }));
  if (nia) list.push({ x: nia[0], z: nia[2], r: PEDS.niaRadius, nia: true });
  const grid = gridOf(list, 8);
  grid.maxR = list.reduce((m, o) => Math.max(m, o.r), 0);
  return grid;
}

// True when a walker at (x, z) would touch one of the movers. With `from`
// ([x, z], the walker now), only a move that also gets closer counts, so
// a mover that walks into a walker never traps it.
function touchesMover(grid, x, z, from = null) {
  return gridNear(grid, x, z, PEDS.radius + grid.maxR, (o) => {
    const d = Math.hypot(o.x - x, o.z - z);
    if (d >= PEDS.radius + o.r) return false;
    return !from || d < Math.hypot(o.x - from[0], o.z - from[1]);
  });
}

// The walker that `p` is bound to (a group leader, a talk partner), or
// null when that walker has gone (it respawned since).
function boundTo(state, id, spawns) {
  const o = id >= 0 ? state.peds[id] : null;
  return o && o.live && o.spawns === spawns ? o : null;
}

// Frees what walker `p` holds (a place) and drops its group and talk, before
// it spawns again.
function release(state, p) {
  if (p.goal) p.goal.user = -1;
  p.goal = null;
  p.leg = null;
  const lead = boundTo(state, p.lead, p.leadSpawns);
  if (lead) lead.members = Math.max(0, lead.members - 1);
  p.lead = -1;
  p.members = 0;
  p.want = 0;
  p.talk = 0;
  p.with = -1;
  p.cheer = 0;
  p.yieldSide = 0;
  if (state.pathYield) {
    p.stepSpeed = null;
    p.stopPass = null;
  }
}

// A group can walk abreast on the shoulder. When it narrows, follow
// single file instead of putting a member in the skating line.
function memberSlot(route, lead, k, room) {
  if (route.kind !== "trail") return groupSlot(lead, k, lead.side, room);
  const side = Math.sign(lead.offset) || lead.dir;
  if (Math.abs(lead.offset) + ACT.groupGap <= room) return groupSlot(lead, k, side, room);
  return { s: lead.s - lead.dir * k * ACT.groupBack, offset: lead.offset };
}

function leaveGroup(state, p) {
  const lead = boundTo(state, p.lead, p.leadSpawns);
  if (lead) lead.members = Math.max(0, lead.members - 1);
  p.lead = -1;
  p.role = "walk";
}

// A new walker joins a leader that spawned in the last ACT.recruit s and
// still wants members (a group or a talk). Returns true when it did.
function joinRecruiter(state, p) {
  while (state.recruit.length) {
    const e = state.recruit[0];
    const r = boundTo(state, e.id, e.spawns);
    if (!r || r.want <= 0 || state.time > e.until) {
      state.recruit.shift();
      continue;
    }
    const route = state.routes[r.route];
    const slot =
      r.role === "chat"
        ? { s: r.s + r.dir * ACT.chatGap, offset: r.offset }
        : memberSlot(route, r, r.members + 1, roomAt(route, r.s));
    p.route = r.route;
    p.s = clamp(slot.s, 1, route.path.length - 1);
    p.offset = slot.offset;
    p.dir = r.dir;
    placePed(state, p);
    // One try for each new walker: a slot with no room ends the recruit.
    state.recruit.shift();
    if (!routeOpen(state.built, route, p.s) || overlapsPed(state, p, p.x, p.z) || touchesMover(state.movers, p.x, p.z)) return false;
    r.want -= 1;
    if (r.want > 0) state.recruit.unshift(e);
    p.cruise = r.cruise;
    p.role = r.role === "chat" ? "chat" : "member";
    if (r.role === "chat") {
      // The two face each other and talk for the same time.
      p.talk = r.talk;
      p.with = r.id;
      p.withSpawns = r.spawns;
      r.with = p.id;
      r.withSpawns = p.spawns + 1;
    } else {
      p.lead = r.id;
      p.leadSpawns = r.spawns;
      p.k = r.members + 1;
      r.members += 1;
    }
    return true;
  }
  return false;
}

// Puts walker `p` at a free place near the spawn candidate `c`, in its
// stay. It walks back to the anchor of the place on its route after.
function startAtPlace(state, p, c) {
  const pl = nearestFreePlace(state.places, c.x, c.z, ACT.placeNear, (q) => routeOpen(state.built, state.routes[q.route], q.s));
  if (!pl || overlapsPed(state, p, pl.x, pl.z) || touchesMover(state.movers, pl.x, pl.z)) return;
  const r = state.routes[pl.route];
  p.route = pl.route;
  p.s = pl.s;
  p.offset = p.dir * r.lane;
  p.x = pl.x;
  p.z = pl.z;
  p.fx = pl.fx;
  p.fz = pl.fz;
  gridSet(state.grid, p, p.x, p.z);
  p.y = state.heightAt(p.x, p.z, undefined, r);
  pl.user = p.id;
  p.goal = pl;
  p.leg = "stay";
  p.home = { s: pl.s, offset: p.offset };
  p.stay = stayTime(state.rand(), pl.kind) * (0.3 + 0.7 * state.rand());
  p.pose = pl.kind === "bench" ? POSE.sit : POSE.walk;
  p.pause = 0;
}

// Puts walker `p` at a weighted spawn point between rMin and rMax m of the
// focus, clear of the other walkers, the crowd, the NPC skaters and Nia.
// Returns false when there is no room.
function spawn(state, p, rMin, rMax) {
  const rand = state.rand;
  release(state, p);
  p.role = "walk";
  p.pose = POSE.walk;
  p.strideLen = PEDS.stride;
  const fresh = () => {
    p.live = true;
    p.speed = 0;
    p.phase = rand() * Math.PI * 2;
    p.look = Math.floor(rand() * 2 ** 31);
    p.stuck = 0;
    p.ySampled = 0;
    p.met = -1;
    sampleHeight(state, p);
  };
  if (joinRecruiter(state, p)) {
    fresh();
    p.pause = 0;
    p.speed = p.talk > 0 ? 0 : p.cruise;
    p.spawns += 1;
    return true;
  }
  const [fx, fz] = state.focus;
  const key = `${Math.round(fx / 8)},${Math.round(fz / 8)},${rMin},${rMax}`;
  if (state.spawnCache.key !== key) state.spawnCache = { key, set: candidatesIn(state.built, fx, fz, rMin, rMax) };
  const set = state.spawnCache.set;
  if (!set.list.length) return false;
  for (let tries = 0; tries < 8; tries += 1) {
    const c = pick(set, rand());
    const r = state.routes[c.route];
    p.route = c.route;
    p.s = clamp(c.s + (rand() - 0.5) * PEDS.sample, 1, r.path.length - 1);
    p.dir = rand() < 0.5 ? 1 : -1;
    p.offset = p.dir * r.lane + (rand() - 0.5) * 0.2;
    placePed(state, p);
    if (routeOpen(state.built, r, p.s) && !overlapsPed(state, p, p.x, p.z) && !touchesMover(state.movers, p.x, p.z)) {
      p.cruise = lerp(rand(), PEDS.speed);
      fresh();
      p.pause = rand() < PEDS.idle * Math.min(1, c.hub) ? lerp(rand(), PEDS.pause) * 1.5 : 0;
      // The role (ped-activity.js): a jog, a group leader, a talk, or a walk.
      p.role = pickRole(rand(), r.kind, c.hub);
      if (p.role === "jog") {
        p.cruise = lerp(rand(), ACT.jogSpeed);
        p.strideLen = ACT.jogStride;
        p.pause = 0;
      } else if (p.role === "group") {
        p.want = groupSize(rand()) - 1;
        // Beside the leader, on the side with the most room.
        p.side = p.offset >= 0 ? -1 : 1;
        p.pause = 0;
      } else if (p.role === "chat") {
        p.want = 1;
        p.talk = lerp(rand(), ACT.chat);
        p.pause = 0;
      }
      if (p.want > 0) state.recruit.push({ id: p.id, spawns: p.spawns + 1, until: state.time + ACT.recruit });
      // Some walkers start at a place near the spawn point: on a bench, at a
      // bus stop, at a shop door, part way into the stay.
      if (p.role === "walk" && rand() < ACT.placeSpawn) startAtPlace(state, p, c);
      p.speed = p.pause > 0 || p.talk > 0 || p.goal ? 0 : p.cruise;
      p.spawns += 1;
      return true;
    }
  }
  return false;
}

// Eastside fits well inside 65,536 cells on either axis. Numeric keys
// avoid building nine short strings for every proximity query.
function propKey(ix, iz, numeric) {
  return numeric ? ix * 65536 + iz : `${ix},${iz}`;
}

function propIndex(obstacles, numeric, compact) {
  const grid = new Map();
  for (const o of obstacles) {
    const k = propKey(Math.floor(o.c[0] / 8), Math.floor(o.c[1] / 8), numeric);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push({ x: o.c[0], z: o.c[1], r: o.r });
  }
  if (!compact) return grid;
  const packed = new PackedGrid(grid, obstacles.length, ["x", "z", "r"]);
  packed.scratch = [];
  return packed;
}

// A seeded pool of walkers around `focus` ([x, z]). `heightAt(x, z, y,
// route)` gives the ground height (y is the last height, or undefined for a
// new walker; route.stripIds are the strips of the route); the default is
// the flat surface height of the route kind. `props` are the street props
// (the level env props), as obstacles; their benches are places to sit.
export function createPeds(level, options) {
  return createPedSpawner(level, options)();
}

// A restart reuses the city layout and gives each new run its own walkers
// and place occupancy. Rebuilding these indexes looks up thousands of
// ground points even when the level and props are the same.
export function createPedSpawner(level, { seed = 1, count = PED_COUNT.low, radius = PED_RADIUS.low, focus = null, heightAt = null, props = [], fronts, lakeYield = false, pathYield = false, reusePath = false, compact = false, surfaceIndex = null } = {}) {
  const built = pedRoutes(level, { fronts, surfaceIndex, compact });
  // Require two shared points to exclude branches that meet Lake Avenue at a corner.
  const lake = lakeYield && level.strips?.find(s => s.id === "w742982443");
  const route = lake && built.routes.find(r => r.kind === "sidewalk"
    && r.path.points.filter(([x, z]) => lake.points.some(([u, v]) => x === u && z === v)).length >= 2);
  const places = pedPlaces(built, { walkable: built.walkable, props, stops: built.stops, hubs: built.hubs });
  const obstacles = propIndex(propObstacles(props.filter((p) => !p.roof)), reusePath, compact);
  return () => {
    const state = spawnPeds(level, { built, places, obstacles, seed, count, radius, focus, heightAt });
    if (pathYield) state.pathYield = true;
    if (reusePath) state.reusePath = true;
    if (route) state.lake = { route, room: lake.width / 2 - PEDS.radius };
    return state;
  };
}

function spawnPeds(level, { built, places, obstacles, seed, count, radius, focus, heightAt }) {
  const at = focus ?? [level.spawn.position[0], level.spawn.position[2]];
  const list = places.list.map((place) => ({ ...place }));
  const copyIndex = (index) => new Map([...index].map(([key, entries]) => [key, entries.map(({ id }) => list[id])]));
  const state = {
    built,
    routes: built.routes,
    // The places (ped-activity.js): the bench seats, the bus stops, and the
    // shop doors. Each state has its own copy (a place holds its user).
    places: { list, byRoute: copyIndex(places.byRoute), grid: copyIndex(places.grid) },
    rand: seededRandom(seed),
    radius,
    focus: [at[0], at[1]],
    heightAt: heightAt ?? ((x, z, y, r) => r.height),
    props: obstacles,
    spawnCache: { key: null, set: null },
    movers: moverGrid([], null),
    grid: createGrid(PEDS.near),
    recruit: [],
    peds: [],
    time: 0,
    tick: 0,
    cheers: 0,
  };
  for (let i = 0; i < count; i += 1) state.peds.push({ id: i, live: false, x: Infinity, z: Infinity, y: 0, spawns: 0, offset: 0, dir: 1, s: 0, speed: 0, phase: 0, pause: 0, fx: 1, fz: 0, role: "walk", pose: POSE.walk, strideLen: PEDS.stride, lead: -1, leadSpawns: 0, members: 0, want: 0, side: 1, k: 0, talk: 0, with: -1, withSpawns: 0, goal: null, leg: null, stay: 0, home: null, cheer: 0, met: -1 });
  scatter(state);
  return state;
}

function scatter(state) {
  for (const p of state.peds) {
    release(state, p);
    p.live = false;
  }
  state.recruit = [];
  // Not right at the camera, so no walker pops up in its face.
  for (const p of state.peds) spawn(state, p, PEDS.scatterMin, state.radius);
}

// The things a walker steps around near (x, z): the other walkers, the
// street props, Nia, and the others (the crowd, the NPC skaters, in
// state.movers).
// These three loops consume one cell synchronously and never retain a
// prop. Reuse a scratch bucket by size, separate from public get() reads.
function propCell(props, key) {
  if (!(props instanceof PackedGrid)) return props.get(key) ?? noProps;
  const start = props.cells.get(key);
  if (start === undefined) return noProps;
  const data = props.data;
  const count = data[start];
  const bucket = props.scratch[count] ??= Array.from({ length: count }, () => ({ x: 0, z: 0, r: 0 }));
  for (let i = 0, j = start + 1; i < count; i++, j += 3) {
    bucket[i].x = data[j];
    bucket[i].z = data[j + 1];
    bucket[i].r = data[j + 2];
  }
  return bucket;
}

const noProps = [];
function forEachNear(state, p, nia, fn) {
  const reach = PEDS.look + 1;
  gridNear(state.grid, p.x, p.z, reach, (o) => {
    if (o === p || !o.live) return;
    if (Math.abs(o.x - p.x) > reach || Math.abs(o.z - p.z) > reach) return;
    fn(o.x, o.z, PEDS.radius, o);
  });
  const ix = Math.floor(p.x / 8);
  const iz = Math.floor(p.z / 8);
  for (let a = ix - 1; a <= ix + 1; a += 1) for (let b = iz - 1; b <= iz + 1; b += 1) for (const o of propCell(state.props, propKey(a, b, state.reusePath))) fn(o.x, o.z, o.r, null);
  gridNear(state.movers, p.x, p.z, reach + 3, (o) => {
    if (!o.nia && Math.abs(o.x - p.x) <= reach + 3 && Math.abs(o.z - p.z) <= reach + 3) fn(o.x, o.z, o.r, null);
  });
  if (nia) fn(nia[0], nia[2], PEDS.niaRadius + PEDS.niaMargin, "nia");
}

function startTalk(a, b, t) {
  a.talk = t;
  a.with = b.id;
  a.withSpawns = b.spawns;
  a.speed = 0;
  a.pose = POSE.talk;
  face(a, b.x, b.z);
}

function face(p, x, z) {
  const dx = x - p.x;
  const dz = z - p.z;
  const d = Math.hypot(dx, dz);
  if (d > 1e-3) {
    p.fx = dx / d;
    p.fz = dz / d;
  }
}

// A move off the route (to a place and back): to (x, z) if the walker
// overlaps no one there. Returns true when it moved.
function moveFree(state, p, x, z) {
  state.probe?.mark("decide");
  const held = overlapsPed(state, p, x, z) || touchesMover(state.movers, x, z, [p.x, p.z]);
  state.probe?.mark("proximity");
  if (held) return false;
  const d = Math.hypot(x - p.x, z - p.z);
  face(p, x, z);
  p.x = x;
  p.z = z;
  p.phase = (p.phase + (d / PEDS.stride) * Math.PI * 2) % (Math.PI * 200);
  gridSet(state.grid, p, x, z);
  p.walked = (p.walked ?? 0) + d;
  if (p.walked >= PEDS.heightStep) {
    p.walked = 0;
    p.y = state.heightAt(p.x, p.z, p.y, state.routes[p.route]);
  }
  state.probe?.mark("move");
  return true;
}

// Keep the bus slot reserved. Use the passenger’s actual position, since
// its saved route offset is where it will resume walking after the wait.
function yieldAtStop(state, p, route, dt, nia, playerSpeed) {
  const rider = state.player;
  const g = p.goal;
  const gap = nia && Math.abs(p.y - nia[1]) < 1 ? Math.hypot(rider.x - p.x, rider.z - p.z) : Infinity;
  // Preserve the target through braking, even if the previous step
  // was blocked. A passenger must finish moving out of the lane.
  const prior = p.stopPass;
  if (prior) prior.stopped = playerSpeed === 0 ? prior.stopped + dt : 0;
  const committed = prior && playerSpeed <= 1 && gap < PEDS.giveWay
    && (p.x - rider.x) * prior.dx + (p.z - rider.z) * prior.dz >= -PEDS.trailClear
    // Protect a nearby stationary rider and allow a short braking pause.
    // Farther out, a retreat or long stop must not reserve a slot forever.
    && (gap < PEDS.trailClear || (playerSpeed === 0 ? prior.stopped <= 1 + 1e-9
      : rider.vx * prior.dx + rider.vz * prior.dz >= 0.7 * playerSpeed));
  const near = playerSpeed > 0 && gap < PEDS.trailLook;
  if (!committed && !near && p.x === g.x && p.z === g.z) {
    p.yieldSide = 0;
    p.stopPass = null;
    return;
  }
  const [tx, tz] = pathTangent(route.path, g.s);
  const [cx, cz] = pathPoint(route.path, g.s);
  const offset = (p.z - cz) * tx - (p.x - cx) * tz;
  const pass = committed ? p.stopPass : near
    ? pathPass(state, { ...p, s: g.s, offset }, route, playerSpeed) : null;
  if (pass && !committed) {
    pass.stopped = 0;
    pass.dx = rider.vx / playerSpeed;
    pass.dz = rider.vz / playerSpeed;
  }
  p.stopPass = pass;
  p.yieldSide = pass?.side ?? 0;

  // A wait on a narrow curb can end without crossing the
  // rider. Rejoin the same walk in the direction of a slow approach
  // from this exact location, instead of walking back across the lane.
  if (pass && playerSpeed > 0 && playerSpeed <= 1
    && (p.stay <= 0 || gap < PEDS.trailClear + PEDS.niaRadius)
    && Math.abs(tx * rider.vx + tz * rider.vz) >= 0.7 * playerSpeed
    && Math.abs(pass.target) < PEDS.radius + PEDS.niaRadius
    && (p.x - rider.x) * rider.vx + (p.z - rider.z) * rider.vz > 0) {
    const dir = Math.sign(tx * rider.vx + tz * rider.vz);
    if (dir && routeOpen(state.built, route, g.s + dir * PEDS.look)) {
      p.dir = dir;
      p.offset = offset;
      p.s = g.s;
      p.stopPass = null;
      p.yieldSide = 0;
      g.user = -1;
      p.goal = null;
      p.leg = null;
      return;
    }
  }

  const [x, z] = pass ? pathOffsetPoint(route.path, g.s, pass.target) : [g.x, g.z];
  const distance = Math.hypot(x - p.x, z - p.z);
  if (!distance || dt <= 0) return;
  const fraction = Math.min(1, passSpeed * dt / distance);
  const nx = p.x + (x - p.x) * fraction;
  const nz = p.z + (z - p.z) * fraction;
  if (state.built.walkable(nx, nz, p.y) && !hitsProp(state, nx, nz, p.x, p.z)
    && moveFree(state, p, nx, nz)) {
    p.speed = Math.min(passSpeed, distance / dt);
  }
}

// A walker with a goal: to the place, a stay, and back to its route spot.
function stepGoal(state, p, dt, nia, playerSpeed) {
  const g = p.goal;
  const route = state.routes[p.route];
  const yieldBus = state.pathYield && g.kind === "bus" && route.kind === "sidewalk";
  if (p.leg === "stay") {
    p.speed = 0;
    p.fx = g.fx;
    p.fz = g.fz;
    p.pose = g.kind === "bench" ? POSE.sit : POSE.walk;
    p.stay -= dt;
    if (yieldBus) {
      yieldAtStop(state, p, route, dt, nia, playerSpeed);
      // Keep the slot until the rider clears the passenger. The trip
      // back to the saved lane can cross the rider's path.
      if (!p.goal || p.yieldSide) return;
    }
    if (p.stay <= 0) p.leg = "back";
    return;
  }
  p.pose = POSE.walk;
  const back = p.leg === "back";
  const [tx, tz] = back ? pathOffsetPoint(route.path, p.home.s, p.home.offset) : [g.x, g.z];
  // Bench trips leave the route. Wait before crossing the skating line,
  // but let a walker already moving away from the middle finish crossing.
  const player = state.player;
  const approaching = player && (p.x - player.x) * player.vx + (p.z - player.z) * player.vz > 0;
  if (route.kind === "trail" && approaching && Math.hypot(player.x - p.x, player.z - p.z) < PEDS.trailLook) {
    const [x, z] = pathPoint(route.path, p.home.s);
    const [fx, fz] = pathTangent(route.path, p.home.s);
    const offset = (p.z - z) * fx - (p.x - x) * fz;
    const across = (tz - p.z) * fx - (tx - p.x) * fz;
    if (Math.abs(offset) > PEDS.radius + PEDS.niaRadius && offset * across < 0) {
      p.speed = 0;
      return;
    }
  }
  const speed = p.cruise * ACT.goalSpeed;
  // Finish the return at walking speed instead of snapping the last 12 cm.
  const [nx, nz, arrived] = stepToward(p.x, p.z, tx, tz, speed, dt, yieldBus && back ? 0 : ACT.arrive);
  if (!moveFree(state, p, nx, nz)) {
    p.speed = 0;
    p.stuck += dt;
    // Blocked on the way: give the place up and go back.
    if (!back && p.stuck > PEDS.stuck) {
      p.leg = "back";
      p.stuck = 0;
    }
    return;
  }
  p.speed = speed;
  p.stuck = 0;
  if (!arrived) return;
  if (!back) {
    p.leg = "stay";
    p.stay = stayTime(state.rand(), g.kind);
    p.speed = 0;
    p.fx = g.fx;
    p.fz = g.fz;
    p.pose = g.kind === "bench" ? POSE.sit : POSE.walk;
    return;
  }
  // Back on the route: walk on.
  g.user = -1;
  p.goal = null;
  p.leg = null;
  p.s = p.home.s;
  p.offset = p.home.offset;
  placePed(state, p);
  p.speed = 0;
}

// The nearest street prop ahead of a walker that its circle would touch on
// its line, as the side step (in the route offset frame) that clears it and
// the distance ahead; null when no prop is in the way.
const propWay = { fwd: 0, need: 0, target: 0 };
function propAhead(state, p) {
  const rx = -p.fz;
  const rz = p.fx;
  const ix = Math.floor(p.x / 8);
  const iz = Math.floor(p.z / 8);
  let nearest = Infinity;
  for (let a = ix - 1; a <= ix + 1; a += 1) {
    for (let b = iz - 1; b <= iz + 1; b += 1) {
      for (const o of propCell(state.props, propKey(a, b, state.reusePath))) {
        const dx = o.x - p.x;
        const dz = o.z - p.z;
        const fwd = dx * p.fx + dz * p.fz;
        const lat = dx * rx + dz * rz;
        const need = PEDS.radius + o.r + PEDS.margin;
        if (fwd < -need * 0.5 || fwd > PEDS.look || Math.abs(lat) >= need || fwd >= nearest) continue;
        nearest = fwd;
        const side = lat > 0 ? -1 : lat < 0 ? 1 : -p.dir;
        propWay.fwd = fwd;
        propWay.need = need;
        propWay.target = p.offset + p.dir * side * (need - Math.abs(lat) + 0.05);
      }
    }
  }
  return nearest < Infinity ? propWay : null;
}

// True when a walker at (x, z) would overlap a street prop that it does not
// overlap at (fx, fz) already, or overlap it more (so a walker that is in a
// prop can still walk out).
function hitsProp(state, x, z, fx, fz) {
  const ix = Math.floor(x / 8);
  const iz = Math.floor(z / 8);
  for (let a = ix - 1; a <= ix + 1; a += 1) {
    for (let b = iz - 1; b <= iz + 1; b += 1) {
      for (const o of propCell(state.props, propKey(a, b, state.reusePath))) {
        const need = PEDS.radius + o.r;
        const d2 = (o.x - x) ** 2 + (o.z - z) ** 2;
        if (d2 < need * need && d2 < (o.x - fx) ** 2 + (o.z - fz) ** 2) return true;
      }
    }
  }
  return false;
}

// A group member: it keeps its slot beside or behind the leader. A street
// prop in the way moves it out of its slot (it steps around the prop as a
// walker does); a member held still too long leaves the group.
function stepMember(state, p, lead, dt) {
  const route = state.routes[p.route];
  p.dir = lead.dir;
  if (lead.pause > 0 || lead.talk > 0 || lead.speed < 0.05) {
    p.speed = Math.max(0, p.speed - PEDS.accel * dt);
    if (p.speed === 0) {
      p.fx = lead.fx;
      p.fz = lead.fz;
    }
    p.pose = POSE.walk;
    state.probe?.mark("decide");
    return;
  }
  const room = roomAt(route, p.s);
  const slot = memberSlot(route, lead, p.k, room);
  const ds = (slot.s - p.s) * lead.dir;
  if (Math.abs(ds) + Math.abs(slot.offset - p.offset) > ACT.groupLeave) {
    leaveGroup(state, p);
    state.probe?.mark("decide");
    return;
  }
  let want = clamp(lead.speed + ds * 1.2, 0, p.cruise * 1.4);
  let target = slot.offset;
  state.probe?.mark("decide");
  const prop = propAhead(state, p);
  state.probe?.mark("proximity");
  if (prop) {
    target = prop.target;
    const k = clamp((prop.fwd - prop.need * 0.6) / PEDS.look, 0, 1);
    want = Math.min(want, p.cruise * (prop.fwd < prop.need * 0.6 ? 0 : 0.35 + 0.65 * k));
  }
  p.speed = want > p.speed ? Math.min(want, p.speed + PEDS.accel * 2 * dt) : Math.max(want, p.speed - PEDS.accel * 2 * dt);
  const step = PEDS.asideSpeed * 1.5 * dt;
  // At a narrowing, step into single file before entering the new span.
  // Clamping the position directly to the new room teleports the member.
  const next = clamp(p.s + p.dir * p.speed * dt, 0.5, route.path.length - 0.5);
  const ahead = Math.min(room, roomAt(route, next));
  const offset = p.offset + clamp(clamp(target, -ahead, ahead) - p.offset, -step, step);
  const s = Math.abs(offset) > ahead ? p.s : next;
  const [nx, nz] = pathOffsetPoint(route.path, s, offset);
  state.probe?.mark("move");
  const held = !routeOpen(state.built, route, s + p.dir * PEDS.radius) || overlapsPed(state, p, nx, nz) || touchesMover(state.movers, nx, nz, [p.x, p.z]) || hitsProp(state, nx, nz, p.x, p.z);
  state.probe?.mark("proximity");
  if (held) {
    p.speed = 0;
    p.stuck += dt;
    if (p.stuck > PEDS.stuck) leaveGroup(state, p);
    return;
  }
  const moved = Math.abs(s - p.s);
  p.s = s;
  p.offset = offset;
  p.stuck = 0;
  p.phase = (p.phase + (moved / PEDS.stride) * Math.PI * 2) % (Math.PI * 200);
  placePed(state, p);
  if (Math.abs(p.s - p.ySampled) >= PEDS.heightStep) sampleHeight(state, p);
  p.pose = POSE.walk;
}

// The rider can be following a bend while their projected heading
// points at the shoulder. Use their current lane to decide whether
// a walker needs to cross to the inside.
function ridingCentre(p, path, player) {
  const along = (player.x - p.x) * p.fx + (player.z - p.z) * p.fz;
  const s = p.s + p.dir * along;
  const [x, z] = pathPoint(path, s);
  const [tx, tz] = pathTangent(path, s);
  const offset = (player.z - z) * tx - (player.x - x) * tz;
  return Math.abs(offset) < PEDS.trailClear - PEDS.radius - PEDS.niaRadius;
}

// A rider can push during the pass. Budget for the fastest playable
// skater, or the measured speed when entering faster on a descent.
const riders = Object.values(SKATER_BODIES).map(body => skateFor(body));
const topPushSpeed = Math.max(...riders.map(k => k.maxSpeed));
const peakThrust = Math.max(...riders.map(k => k.pushAccel)) * Math.PI / 2;
const passSpeed = 1.8;
export function canSwitchSide(p, speed, ahead, riderOffset = 0, overtaking = false) {
  const clearance = PEDS.radius + PEDS.niaRadius + PEDS.margin;
  if (ahead < PEDS.giveWay) return false;
  // Only count travel until we clear the actual rider lane. Both bodies
  // keep moving. Bound a push by peak stroke thrust and by the speed cap.
  const fromLane = Math.abs(p.offset - riderOffset);
  const seconds = (fromLane + clearance) / passSpeed;
  const pushed = speed * seconds + 0.5 * peakThrust * seconds ** 2;
  const riderTravel = Math.min(pushed, Math.max(speed, topPushSpeed) * seconds);
  return ahead >= clearance + riderTravel + seconds * (overtaking ? 0 : Math.max(p.speed, p.cruise));
}

// Use the walkable shoulder only while sharing the same path.
function pathPass(state, p, route, speed) {
  const rider = state.player;
  // A talking walker faces their partner. Use the actual path, including
  // its endpoints, so a nearby side street cannot trigger a pass.
  const [tx, tz] = pathTangent(route.path, p.s);
  if (Math.abs(rider.vx * tx + rider.vz * tz) < 0.7 * speed) return null;
  const projected = projectOnLine(route.path.points, rider.x, rider.z);
  if (projected.d >= PEDS.trailClear - PEDS.radius - PEDS.niaRadius) return null;
  const ahead = ((p.x - rider.x) * rider.vx + (p.z - rider.z) * rider.vz) / speed;
  if (ahead < -PEDS.trailClear || (ahead < 0 && !p.yieldSide)) return null;
  const clear = (side, distance = PEDS.trailClear) => {
    const [x, z] = pathOffsetPoint(route.path, p.s, side * (distance + PEDS.radius));
    return state.built.walkable(x, z, p.y)
      && !hitsProp(state, ...pathOffsetPoint(route.path, p.s, side * distance), p.x, p.z);
  };
  let side = p.yieldSide || Math.sign(p.offset) || p.dir;
  if (!clear(side)) {
    const [cx, cz] = pathPoint(route.path, projected.s);
    const [rx, rz] = pathTangent(route.path, projected.s);
    const riderOffset = (rider.z - cz) * rx - (rider.x - cx) * rz;
    // In an overtake even a walker braking to a standstill does not
    // close the gap. Reserve braking room before a possible reversal.
    const overtaking = (rider.vx * tx + rider.vz * tz) * p.dir > 0
      && routeOpen(state.built, route, p.s + p.dir * PEDS.look);
    if (!canSwitchSide(p, speed, ahead, riderOffset, overtaking) || !clear(-side)) {
      // A narrow sidewalk can have a little space left inside the curb.
      // Stay on this side and leave chats and groups in place.
      const tight = route.room + PEDS.margin;
      const wide = PEDS.radius + PEDS.niaRadius + PEDS.margin;
      const edge = tight < wide && clear(side, wide) ? wide : tight;
      if (p.talk || p.lead >= 0 || p.members || edge >= PEDS.trailClear
        || Math.abs(p.offset) > edge || !clear(side, edge)) return null;
      return { side, target: side * edge, want: p.cruise };
    }
    side = -side;
  }
  // Keep the end of the walk open for a rider turning at the corner.
  const look = PEDS.trailClear + PEDS.radius + p.cruise ** 2 / (4 * PEDS.accel);
  // A walker already in the corner needs to finish turning.
  const open = (rider.vx * tx + rider.vz * tz) * p.dir < 0
    || !routeOpen(state.built, route, p.s + p.dir * PEDS.trailClear)
    || routeOpen(state.built, route, p.s + p.dir * look);
  return { side, target: side * PEDS.trailClear, want: open ? p.cruise : 0 };
}

// Sidewalks intersect the trail at North Avenue. Stop before entering
// the rider's path, but let walkers on the far side finish crossing.
function crossingRider(p, player, speed) {
  const across = player.vx * p.fz - player.vz * p.fx;
  if (Math.abs(across) < speed * 0.7) return false;
  const side = player.vx * (p.z - player.z) - player.vz * (p.x - player.x);
  if (side * across >= 0) return false;
  const { t, gap } = closestApproach({ ...p, speed: p.cruise }, player);
  return t > 0 && gap < PEDS.radius + PEDS.niaRadius + PEDS.margin;
}

// A fast walker needs braking distance before a branch. The rider may
// carve across the trail shoulder on the way into that branch.
export function turnRoom(state, p, speed) {
  let room = Infinity;
  const clearance = PEDS.radius + PEDS.niaRadius + PEDS.margin;
  const rider = state.player;
  const braking = Math.max(p.speed, p.cruise) ** 2 / (4 * PEDS.accel);
  gridNear(state.built.entrances, p.x, p.z, PEDS.near, ({ x, z, points }) => {
    if (Math.hypot(p.x - x, p.z - z) > PEDS.near) return false;
    const d = projectOnLine(points, p.x, p.z).d;
    if (d < PEDS.radius + PEDS.niaRadius || d > PEDS.trailClear + braking + PEDS.radius + PEDS.niaRadius) return false;
    if (projectOnLine(points, p.x + p.fx * PEDS.radius, p.z + p.fz * PEDS.radius).d >= d) return false;
    const dx = x - rider.x, dz = z - rider.z;
    const t = (dx * rider.vx + dz * rider.vz) / (speed * speed);
    const arriving = t > 0 && t < 2.5 && Math.hypot(dx - rider.vx * t, dz - rider.vz * t) < PEDS.trailClear;
    // Keep the opening clear through the carve, until the rider passes.
    const turning = Math.hypot(dx, dz) < PEDS.near && (p.x - rider.x) * rider.vx + (p.z - rider.z) * rider.vz > 0;
    if (arriving || turning) room = Math.min(room, Math.max(0, d - clearance));
    return room === 0;
  });
  return room;
}

// A rider can turn onto a branch before giveWay sees the new heading.
// Avoid starting a cheer in the opening. A walker approaching the opening
// waits outside while a moving rider is in range. Let anyone inside finish.
// Return the distance available for the next step. An ex-member can still
// be travelling at catch-up speed, even inside its normal stopping distance.
export function entranceRoom(state, p, crossing) {
  let room = Infinity;
  const clearance = PEDS.radius + PEDS.niaRadius + PEDS.margin;
  gridNear(state.built.entrances, p.x, p.z, PEDS.near, ({ x, z, points }) => {
    if (Math.hypot(p.x - x, p.z - z) > PEDS.near) return false;
    const d = projectOnLine(points, p.x, p.z).d;
    if (!crossing) {
      if (d < clearance) room = 0;
      return room === 0;
    }
    const braking = Math.max(p.speed, p.cruise) ** 2 / (4 * PEDS.accel);
    if (d < clearance || d > clearance + braking + PEDS.margin) return false;
    const rider = state.player;
    const dx = x - rider.x, dz = z - rider.z;
    const speed2 = rider.vx ** 2 + rider.vz ** 2;
    const arrival = (dx * rider.vx + dz * rider.vz) / speed2;
    if (arrival <= 0 || arrival * p.cruise > d + clearance) return false;
    if (Math.hypot(dx - arrival * rider.vx, dz - arrival * rider.vz) > PEDS.trailClear) return false;
    if (projectOnLine(points, p.x + p.fx * PEDS.radius, p.z + p.fz * PEDS.radius).d < d) {
      room = Math.min(room, d - clearance);
    }
    return room === 0;
  });
  return room;
}

// Steps the pool by dt. `focus` is the pool center [x, z] (the camera),
// `nia` the skater position [x, y, z] or null, `others` the crowd and the
// NPC skaters ({ x, z, radius }). `banked`: the points of a combo that
// banked on this step (0 if none); a big one makes the walkers near Nia
// cheer (ped-activity.js). Mutates and returns the state.
// `probe` is an optional createPhaseCost() of src/sim/phase-cost.js (#496):
// it gets the time of each phase of the step. It does not change the step.
// `far` is the list of far-step bands; an empty list turns the far-step off
// (the tests and the bench compare the two).
export function stepPeds(state, dt, { focus = null, nia = null, others = [], banked = 0, probe = null, far = PEDS.far } = {}) {
  const pose = state.reusePath ? [0, 0, 0, 0] : null;
  probe?.begin();
  state.probe = probe;
  state.time += dt;
  state.tick += 1;
  state.movers = moverGrid(others, nia);
  probe?.mark("proximity");
  state.player = niaMotion(state.player, nia, dt);
  const playerSpeed = state.player ? Math.hypot(state.player.vx, state.player.vz) : 0;
  // A fast shoulder pass can require crossing to the inside of the
  // rider. Allow 2.5 seconds of warning and a brisk sidestep at speed.
  const trailLook = Math.max(PEDS.trailLook, playerSpeed * 2.5);
  const lateralSpeed = playerSpeed > 8 ? 1.8 : CROWD.lateralSpeed;
  if (focus) {
    const jumped = Math.hypot(focus[0] - state.focus[0], focus[1] - state.focus[1]) > PEDS.jump;
    state.focus = [focus[0], focus[1]];
    if (jumped) scatter(state);
  }
  const [fx, fz] = state.focus;
  const r2 = state.radius * state.radius;
  const rand = state.rand;
  if (banked > 0 && nia) {
    for (const id of cheerIds(state.peds, nia, banked)) {
      const p = state.peds[id];
      // Keep the seeded sequence and any current cheer when skipping a
      // new stop in the path of a moving skater.
      const duration = lerp(rand(), ACT.cheer.time);
      if (playerSpeed > 1 && state.routes[p.route].kind === "trail" && entranceRoom(state, p, false) === 0) continue;
      p.cheer = duration;
      state.cheers += 1;
    }
  }
  const viewers = nia ? [state.focus, [nia[0], nia[2]]] : [state.focus];
  const full = dt;
  for (const p of state.peds) {
    if (!p.live || (p.x - fx) ** 2 + (p.z - fz) ** 2 > r2) {
      p.live = false;
      spawn(state, p, state.radius * 0.75, state.radius);
      probe?.mark("other");
      continue;
    }
    // Far from the camera and Nia: a longer step on fewer ticks.
    const stride = farStride(viewerDistance(p.x, p.z, viewers), far);
    if (!stepsOnTick(state.tick, p.id, stride)) continue;
    probe?.mark("other");
    dt = full * stride;
    const route = state.routes[p.route];
    if (state.pathYield) p.stepSpeed = null;
    // A cheer: stop, turn to Nia, and cheer (a place stays held).
    if (p.cheer > 0) {
      p.cheer -= dt;
      p.speed = 0;
      if (nia) face(p, nia[0], nia[2]);
      p.phase = (p.phase + dt * 7) % (Math.PI * 200);
      p.pose = p.cheer > 0 ? POSE.cheer : p.leg === "stay" && p.goal?.kind === "bench" ? POSE.sit : POSE.walk;
      probe?.mark("decide");
      continue;
    }
    if (p.goal) {
      stepGoal(state, p, dt, nia, playerSpeed);
      probe?.mark("decide");
      continue;
    }
    const near = nia && Math.hypot(nia[0] - p.x, nia[2] - p.z) < trailLook;
    const trailNear = route.kind === "trail" && near;
    const lake = near && route === state.lake?.route && playerSpeed > 1
      && Math.abs(p.y - nia[1]) < 1 && ridingCentre(p, route.path, state.player);
    if (near && route.kind === "sidewalk" && playerSpeed > 1 && !p.talk && Math.abs(p.y - nia[1]) < 1 && crossingRider(p, state.player, playerSpeed)) {
      p.speed = 0;
      probe?.mark("decide");
      continue;
    }
    const pass = state.pathYield && near && route.kind === "sidewalk" && playerSpeed > 1
      && Math.abs(p.y - nia[1]) < 1 && pathPass(state, p, route, playerSpeed);
    // Resume walking in time to yield, facing along the path again.
    if (p.talk > 0) {
      p.talk = pass || lake || (trailNear && playerSpeed > 1) ? 0 : p.talk - dt;
      p.speed = 0;
      const o = boundTo(state, p.with, p.withSpawns);
      if (o) face(p, o.x, o.z);
      else p.talk = 0;
      p.phase = (p.phase + dt * 3) % (Math.PI * 200);
      p.pose = p.talk > 0 ? POSE.talk : POSE.walk;
      if (p.talk <= 0) {
        p.with = -1;
        p.role = "walk";
        // Walk on the way the route goes (face it again).
        placePed(state, p);
      }
      if (p.talk > 0) {
        probe?.mark("decide");
        continue;
      }
    }
    // The camera pool also walks the trail. Read overtakes from behind
    // and give the player priority over a group slot or a passing lane.
    const room = pass || lake ? PEDS.trailClear : roomAt(route, p.s);
    let yielding = pass || null;
    const turn = state.pathYield && trailNear && playerSpeed > 1 && Math.abs(p.y - nia[1]) < 1
      ? turnRoom(state, p, playerSpeed) : Infinity;
    if (turn < Infinity) {
      yielding = { target: p.offset, want: 0, side: Math.sign(p.offset) || p.dir };
    } else if (trailNear) {
      yielding = giveWay({ ...p, radius: PEDS.radius }, state.player, {
        maxOff: room,
        niaRadius: PEDS.niaRadius,
        lateralSpeed,
        // A blocked outer step leaves the inside as a passing option.
        passedLeft: p.stuck > 0 && p.offset < 0,
        passedRight: p.stuck > 0 && p.offset > 0,
      });
    }
    if (lake) {
      // Pick a side once, while there is still time to clear a blocked lane.
      let side = p.yieldSide || Math.sign(p.offset) || p.dir;
      if (!p.yieldSide && Math.hypot(nia[0] - p.x, nia[2] - p.z) > PEDS.giveWay
        && hitsProp(state, ...pathOffsetPoint(route.path, p.s, side * state.lake.room), p.x, p.z)) side = -side;
      // Use the grass only where the whole walker fits. Stay inside the curb otherwise.
      const shoulder = state.built.walkable(...pathOffsetPoint(route.path, p.s, side * (room + PEDS.radius)));
      yielding = { side, target: side * (shoulder ? room : state.lake.room), want: p.cruise };
    }
    p.yieldSide = yielding?.side ?? 0;
    if (p.lead >= 0 && !yielding) {
      const lead = boundTo(state, p.lead, p.leadSpawns);
      if (lead && !lead.goal && lead.route === p.route) {
        stepMember(state, p, lead, dt);
        probe?.mark("move");
        continue;
      }
      leaveGroup(state, p);
    }
    p.pose = p.role === "jog" ? POSE.jog : POSE.walk;
    // Nia close by: give way, even while paused.
    const niaNear = yielding !== null || (nia && Math.hypot(nia[0] - p.x, nia[2] - p.z) < PEDS.giveWay);
    if (p.pause > 0 && !niaNear) {
      p.pause -= dt;
      p.speed = Math.max(0, p.speed - PEDS.accel * dt);
      probe?.mark("decide");
      continue;
    }
    if (p.pause > 0) p.pause = 0;
    // What is in the way: the nearest thing ahead that the walker's circle
    // would touch on its line.
    const rx = -p.fz;
    const rz = p.fx;
    let want = p.cruise;
    let target = p.dir * route.lane;
    let nearest = Infinity;
    let meet = null;
    const free = p.role === "walk" && p.members === 0;
    probe?.mark("decide");
    forEachNear(state, p, niaNear ? nia : null, (ox, oz, or, o) => {
      // The members of its own group walk beside it.
      if (o && o.lead === p.id) return;
      const dx = ox - p.x;
      const dz = oz - p.z;
      // Two walkers who pass each other close by may stop to talk.
      if (free && !meet && o && o !== "nia" && o.id !== p.met && o.dir !== p.dir && o.route === p.route && dx * dx + dz * dz < ACT.chatMeet ** 2) meet = o;
      const fwd = dx * p.fx + dz * p.fz;
      const lat = dx * rx + dz * rz;
      // Opposing walkers can share a single shoulder in tandem. Leave
      // enough room along the walk to finish stepping sideways.
      if (pass && o && o !== "nia" && o.route === p.route && o.dir !== p.dir
        && o.yieldSide === pass.side && fwd > 0 && fwd < PEDS.trailClear) want = 0;
      const need = PEDS.radius + or + PEDS.margin;
      const look = o === "nia" ? PEDS.giveWay : PEDS.look;
      if (fwd < -need * 0.5 || fwd > look || Math.abs(lat) >= need) return;
      // A walker ahead going the same way: follow it.
      if (o && o !== "nia" && o.fx * p.fx + o.fz * p.fz > 0.5 && o.speed > 0.2) {
        if (fwd > 0) want = Math.min(want, fwd > need + 0.6 ? p.cruise : o.speed * 0.9);
        return;
      }
      if (fwd < nearest) {
        nearest = fwd;
        // Step to the side away from it (in the route offset frame).
        const side = lat > 0 ? -1 : lat < 0 ? 1 : -p.dir;
        target = p.offset + p.dir * side * (need - Math.abs(lat) + 0.05);
      }
      const k = clamp((fwd - need * 0.6) / PEDS.look, 0, 1);
      want = Math.min(want, p.cruise * (fwd < need * 0.6 ? 0 : 0.35 + 0.65 * k));
    });
    probe?.mark("proximity");
    if (meet && meet.role === "walk" && meet.members === 0 && meet.lead < 0 && !meet.goal && meet.talk <= 0 && meet.cheer <= 0 && !niaNear) {
      p.met = meet.id;
      meet.met = p.id;
      const hub = Math.min(1, p.hub);
      if (hub > 0 && rand() < ACT.chatMeetChance * (1 + hub)) {
        const t = lerp(rand(), ACT.chat);
        startTalk(p, meet, t);
        startTalk(meet, p, t);
        probe?.mark("decide");
        continue;
      }
    }
    const opening = trailNear && playerSpeed > 1 && !yielding ? entranceRoom(state, p, true) : turn;
    if (opening < Infinity) want = 0;
    if (yielding) want = Math.min(want, yielding.want);
    target = yielding?.target ?? target;
    // A blocked jogger can stop mid-pass. Keep even the passing lane
    // clear of the centre, except when yielding to a rider on that shoulder.
    if (route.kind === "trail" && (!yielding || ridingCentre(p, route.path, state.player))) {
      const side = Math.sign(p.offset) || p.dir;
      target = side * Math.max(PEDS.trailClear, side * target);
    }
    target = clamp(target, -room, room);
    probe?.mark("decide");
    // Keep the committed sidewalk pace even if the rider slows below 8 m/s.
    const step = (pass ? passSpeed : yielding ? lateralSpeed : PEDS.asideSpeed) * dt;
    let offset = p.offset + clamp(target - p.offset, -step, step);
    p.speed = want > p.speed ? Math.min(want, p.speed + PEDS.accel * dt) : Math.max(want, p.speed - PEDS.accel * 2 * dt);
    let s = p.s + p.dir * p.speed * dt;
    // A closed piece of the walk ahead (routeOpen()) is a route end.
    const closed = !routeOpen(state.built, route, s + p.dir * PEDS.radius);
    const end = closed || s < 0.5 || s > route.path.length - 0.5;
    if (closed) s = p.s;
    else if (end) s = clamp(s, 0.5, route.path.length - 0.5);
    const point = pose ? samplePathPose(route.path, s, offset, pose) : pathOffsetPoint(route.path, s, offset);
    let nx = point[0], nz = point[1];
    // Make a little room along the shoulder if another walker occupies
    // the intended step. The same terrain and collision checks still apply.
    if (pass && p.stuck > 0 && Math.abs(p.offset) < PEDS.trailClear
      && overlapsPed(state, p, nx, nz)) {
      const back = p.s - p.dir * PEDS.asideSpeed * dt;
      if (back >= 0.5 && back <= route.path.length - 0.5 && routeOpen(state.built, route, back)) {
        s = back;
        offset = p.offset;
        [nx, nz] = pose ? samplePathPose(route.path, s, offset, pose) : pathOffsetPoint(route.path, s, offset);
      }
    }
    const s0 = p.s;
    probe?.mark("move");
    // Allow normal deceleration unless this step would consume the remaining gap.
    const shoulderStep = pass || (state.pathYield && Math.abs(p.offset) > room) || lake || (route === state.lake?.route && Math.abs(p.offset) > room);
    const held = (opening < Infinity && Math.hypot(nx - p.x, nz - p.z) > opening)
      || (shoulderStep && (!state.built.walkable(nx, nz) || hitsProp(state, nx, nz, p.x, p.z)))
      || overlapsPed(state, p, nx, nz) || touchesMover(state.movers, nx, nz, [p.x, p.z]);
    probe?.mark("proximity");
    if (held) {
      p.speed = 0;
      p.stuck = (p.stuck ?? 0) + dt;
    } else {
      // Animation uses the accepted step, including a lateral or backward
      // move. Do not feed that speed into forward acceleration next tick.
      const ds = pass ? Math.hypot(nx - p.x, nz - p.z) : Math.abs(s - p.s);
      if (pass && dt > 0) p.stepSpeed = ds / dt;
      p.s = s;
      p.offset = offset;
      p.phase = (p.phase + (ds / p.strideLen) * Math.PI * 2) % (Math.PI * 200);
      p.stuck = 0;
      if (pose) acceptPose(state, p, nx, nz, pose[2], pose[3]);
      else placePed(state, p);
      if (shoulderStep || Math.abs(p.s - p.ySampled) >= PEDS.heightStep) sampleHeight(state, p);
    }
    probe?.mark("move");
    if (end || p.stuck > PEDS.stuck) {
      // Turn around; the side step takes the walker to the right side again
      // (a jump across would land on another walker).
      p.dir = -p.dir;
      p.stuck = 0;
      p.speed = 0;
      p.pause = p.members > 0 ? 0 : lerp(rand(), PEDS.endPause);
      placePed(state, p);
      probe?.mark("move");
      continue;
    }
    // A place on the way (a shop door, a bench, a bus stop): go there and
    // stay a while.
    if (free && !niaNear) {
      const pl = placePassed(state.places.byRoute, p.route, s0, p.s);
      if (pl && takesGoal(rand(), pl.kind)) {
        pl.user = p.id;
        p.goal = pl;
        p.leg = "to";
        p.home = { s: p.s, offset: p.offset };
        p.stuck = 0;
        probe?.mark("decide");
        continue;
      }
    }
    if (p.hub > 0 && rand() < PEDS.pauseRate * Math.min(3, p.hub) * dt) p.pause = lerp(rand(), PEDS.pause);
    probe?.mark("decide");
  }
  probe?.mark("other");
  state.probe = null;
  return state;
}

// The count of live walkers in each activity: { walk, jog, group, talk,
// sit, shop, bus, cheer } (for the tests and window.__atl).
export function pedActivities(state) {
  const out = { walk: 0, jog: 0, group: 0, talk: 0, sit: 0, shop: 0, bus: 0, cheer: 0, toPlace: 0 };
  for (const p of state.peds) {
    if (!p.live) continue;
    if (p.cheer > 0) out.cheer += 1;
    else if (p.goal && p.leg === "stay") out[p.goal.kind === "bench" ? "sit" : p.goal.kind] += 1;
    else if (p.goal) out.toPlace += 1;
    else if (p.talk > 0) out.talk += 1;
    else if (p.lead >= 0 || p.members > 0) out.group += 1;
    else if (p.role === "jog") out.jog += 1;
    else out.walk += 1;
  }
  return out;
}

// The smallest gap between two live walkers (m); negative means overlap.
export function pedMinGap(state) {
  let best = Infinity;
  const live = state.peds.filter((p) => p.live);
  for (let i = 0; i < live.length; i += 1) {
    for (let j = i + 1; j < live.length; j += 1) best = Math.min(best, Math.hypot(live[i].x - live[j].x, live[i].z - live[j].z) - 2 * PEDS.radius);
  }
  return best;
}
