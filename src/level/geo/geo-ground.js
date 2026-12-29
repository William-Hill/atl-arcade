// Ground sampler for a geodata level. Pure. Same contract as
// src/level/ground.js: sampleGround(x, z) returns the highest surface under
// the column, { height, normal, id }, or null outside the level.
//
// With terrain (src/level/geo/terrain.js) each surface sits its offset over
// the terrain, with the terrain normal, and a building top is its span top.
// A bridge deck has its own height line. sampleGround(x, z, y) with the
// skater height `y` leaves out a bridge more than BRIDGE_HEADROOM over `y`,
// so the skater rolls under a bridge and not into it.
//
// Buildings and areas are polygons. Streets, sidewalks, paths, and the trail
// are strips: a point is on a strip when it is within width / 2 of the
// center line. A uniform grid keeps each query to a few candidates.

import { BRIDGE, bridgeDeck, buildingSpan, limitGrade, parapetBlocked, terrainOf } from "./terrain.js";
import { bridgeLayout, parapetRuns } from "./bridges.js";
import { streetJunctions } from "./junctions.js";
import { medianStrips } from "./medians.js";
import { piecePoints, rampAt, sidewalkLayout } from "./curbs.js";

export const GEO_CELL = 16; // m, grid cell size.
export const BRIDGE_HEADROOM = 2.5; // m
const UP = [0, 1, 0];

// Even-odd test over the outer ring and the holes.
export function pointInRings(x, z, rings) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const a = ring[i];
      const b = ring[j];
      const zi = a[1];
      const zj = b[1];
      if (zi > z !== zj > z && x < ((b[0] - a[0]) * (z - zi)) / (zj - zi) + a[0]) inside = !inside;
    }
  }
  return inside;
}

export function distanceToSegment(x, z, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  let t = len2 > 0 ? ((x - ax) * dx + (z - az) * dz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - (ax + t * dx), z - (az + t * dz));
}

// The deck normal at (x, z): the deck slope along its segment, from two
// samples 0.5 m apart. The deck is level across its width.
function deckNormal(s, x, z) {
  const dx = s.b[0] - s.a[0];
  const dz = s.b[1] - s.a[1];
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  const slope = (s.deck(x + ux * 0.25, z + uz * 0.25) - s.deck(x - ux * 0.25, z - uz * 0.25)) / 0.5;
  if (Math.abs(slope) < 1e-4) return UP;
  const l = Math.hypot(slope, 1);
  return [(-ux * slope) / l, 1 / l, (-uz * slope) / l];
}

function cellKey(ix, iz) {
  return ix * 65536 + iz;
}

// The surface heights (tops) of each strip and area kind, in meters.
export function surfaceTop(level, kind) {
  const top = level.surfaces?.[kind];
  if (typeof top !== "number") throw new Error(`geo level: no surface height for "${kind}"`);
  return top;
}

// Lists the shapes that the sampler tests. Each shape is
// { id, top, kind, rings } or { id, top, kind, a, b, r }.
export function geoShapes(level, { skipSurfaces = false } = {}) {
  const shapes = [];
  const terrain = terrainOf(level);
  for (const { id, mesh } of skipSurfaces ? [] : level.skateSurfaces ?? []) {
    const { positions, indices } = mesh;
    const vertex = (index) => Array.from(positions.subarray(index * 3, index * 3 + 3));
    for (let i = 0; i < indices.length; i += 3) {
      const corners = [vertex(indices[i]), vertex(indices[i + 1]), vertex(indices[i + 2])];
      const triangle = groundTriangle(...corners);
      if (triangle) shapes.push({ id, triangle, rings: [corners.map(([x, , z]) => [x, z])] });
    }
  }
  for (const { id, kind, position, size } of level.objects ?? []) {
    if (kind !== "ledge" || !id.startsWith("zone3:") || !size) continue;
    const [x, y, z] = position;
    const [dx, dy, dz] = size.map((length) => length / 2);
    shapes.push({ id, kind, top: y + dy, abs: true, rings: [[
      [x - dx, z - dz], [x - dx, z + dz], [x + dx, z + dz], [x + dx, z - dz],
    ]] });
  }
  for (const b of level.buildings ?? []) {
    // A building top is absolute (it does not follow the terrain).
    shapes.push({ id: b.id, kind: "building", top: buildingSpan(level, b).top, abs: true, rings: [b.outer, ...(b.holes ?? [])] });
  }
  for (const a of level.areas ?? []) {
    shapes.push({ id: a.id, kind: a.kind, top: surfaceTop(level, a.kind), rings: [a.outer, ...(a.holes ?? [])] });
  }
  // The junction patches (junctions.js): a street surface that fills the
  // corner between two arms.
  if ((level.strips ?? []).some((s) => s.kind === "street")) {
    const top = surfaceTop(level, "street");
    for (const j of streetJunctions(level, { flat: terrain.flat }).junctions) shapes.push({ id: j.id, kind: "street", top, rings: [j.ring] });
  }
  // The raised medians (medians.js): a curb at the sidewalk height.
  if (level.surfaces?.sidewalk !== undefined) {
    const top = surfaceTop(level, "sidewalk");
    for (const m of medianStrips(level)) for (let i = 0; i < m.points.length - 1; i += 1) shapes.push({ id: m.id, kind: "median", top, a: m.points[i], b: m.points[i + 1], r: m.width / 2 });
  }
  const walks = sidewalkLayout(level);
  for (const s of level.strips ?? []) {
    const top = surfaceTop(level, s.kind);
    const deck = s.bridge && !terrain.flat ? bridgeDeck(level, s) : null;
    // A deck runs from joint to joint (bridges.js), past the OSM ends. A
    // sidewalk is its pieces and its curb ramps (curbs.js, #136).
    const lay = !deck && s.kind === "sidewalk" ? walks.get(s.id) : null;
    const lines = deck ? [bridgeLayout(level, s).points] : lay ? lay.pieces.map((r) => piecePoints(s.points, r)) : [s.points];
    for (const points of lines) for (let i = 0; i < points.length - 1; i += 1) shapes.push({ id: s.id, kind: s.kind, top, a: points[i], b: points[i + 1], r: s.width / 2, deck });
    for (const ramp of lay?.ramps ?? []) shapes.push({ id: s.id, kind: "ramp", top: ramp.h0, ramp });
    if (!deck) continue;
    // The parapets: a wall on each open side of the OSM span (geo-mesh.js).
    const o = s.width / 2 - BRIDGE.parapetWidth / 2;
    for (const k of [1, -1]) {
      for (const run of parapetRuns(level, s, k, BRIDGE.parapetWidth, parapetBlocked(level, s))) {
        for (let i = 0; i < run.points.length - 1; i += 1) {
          const a = run.points[i];
          const b = run.points[i + 1];
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          const nx = (-(b[1] - a[1]) / len) * o * k;
          const nz = ((b[0] - a[0]) / len) * o * k;
          shapes.push({ id: `${s.id}:parapet`, kind: "parapet", top: top + BRIDGE.parapet, a: [a[0] + nx, a[1] + nz], b: [b[0] + nx, b[1] + nz], r: BRIDGE.parapetWidth / 2, deck });
        }
      }
    }
  }
  return shapes;
}

// A skin `r` m wide over the outer walls of each building (#286): a segment
// shape at the building top on each wall. The skater ground (ground.js)
// adds it, so the skater stops short of the facade relief.
export function wallSkin(level, r) {
  const out = [];
  if (!(r > 0)) return out;
  for (const b of level.buildings ?? []) {
    const top = buildingSpan(level, b).top;
    const ring = b.outer;
    for (let i = 0; i < ring.length; i += 1) {
      const a = ring[i];
      const c = ring[(i + 1) % ring.length];
      if (a[0] === c[0] && a[1] === c[1]) continue;
      out.push({ id: b.id, kind: "building", top, abs: true, a, b: c, r });
    }
  }
  return out;
}

function shapeBox(s) {
  if (s.ramp) {
    const { a, b, r } = s.ramp;
    return { minX: Math.min(a[0], b[0]) - r, maxX: Math.max(a[0], b[0]) + r, minZ: Math.min(a[1], b[1]) - r, maxZ: Math.max(a[1], b[1]) + r };
  }
  if (s.c) return { minX: s.c[0] - s.r, maxX: s.c[0] + s.r, minZ: s.c[1] - s.r, maxZ: s.c[1] + s.r };
  if (s.rings) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x, z] of s.rings[0]) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    return { minX, maxX, minZ, maxZ };
  }
  return {
    minX: Math.min(s.a[0], s.b[0]) - s.r,
    maxX: Math.max(s.a[0], s.b[0]) + s.r,
    minZ: Math.min(s.a[1], s.b[1]) - s.r,
    maxZ: Math.max(s.a[1], s.b[1]) + s.r,
  };
}

function contains(s, x, z) {
  if (s.c) return Math.hypot(x - s.c[0], z - s.c[1]) <= s.r;
  if (s.rings) return pointInRings(x, z, s.rings);
  return distanceToSegment(x, z, s.a[0], s.a[1], s.b[0], s.b[1]) <= s.r;
}

function groundTriangle(a, b, c) {
  const [ux, uy, uz] = b.map((v, i) => v - a[i]);
  const [vx, vy, vz] = c.map((v, i) => v - a[i]);
  const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const ny = normal[1];
  if (ny <= 1e-8) return null;
  const length = Math.hypot(...normal);
  return { a, ux, uy, uz, vx, vy, vz, inv: 1 / ny, normal: normal.map((n) => n / length) };
}

function planeHeight(x, z, ax, ay, az, ux, uy, uz, vx, vy, vz, inv) {
  const dx = x - ax;
  const dz = z - az;
  const u = (dz * vx - dx * vz) * inv;
  const v = (dx * uz - dz * ux) * inv;
  if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) return null;
  return ay + u * uy + v * vy;
}

function triangleSurface({ a, ux, uy, uz, vx, vy, vz, inv, normal }, x, z) {
  const height = planeHeight(x, z, a[0], a[1], a[2], ux, uy, uz, vx, vy, vz, inv);
  return height === null ? null : { height, normal };
}

// The phone samplers use different obstacles and street shapes, but
// identical skate surfaces. Keep one immutable grid of plane coefficients.
// Float64 preserves the arithmetic of groundTriangle and triangleSurface.
export function createSurfaceIndex(level, cell = GEO_CELL, { compact = false } = {}) {
  const cells = new Map(),
    ids = [];
  const surfaces = level.skateSurfaces ?? [];
  const capacity = surfaces.reduce((n, s) => n + s.mesh.indices.length / 3, 0);
  const stride = 13;
  const planes = new Float64Array(capacity * stride);
  for (const {
    id,
    mesh: { indices, positions },
  } of surfaces) {
    const vertex = (i) => positions.subarray(3 * i, 3 * i + 3);
    for (let i = 0; i < indices.length; i += 3) {
      const a = vertex(indices[i]),
        b = vertex(indices[i + 1]),
        c = vertex(indices[i + 2]);
      // groundTriangle uses Array.map, so convert before subtracting.
      const t = groundTriangle(Array.from(a), Array.from(b), Array.from(c));
      if (!t) continue;
      const offset = ids.length * stride;
      ids.push(id);
      planes.set([...a, t.ux, t.uy, t.uz, t.vx, t.vy, t.vz, t.inv, ...t.normal], offset);
      const x0 = Math.floor(Math.min(a[0], b[0], c[0]) / cell),
        x1 = Math.floor(Math.max(a[0], b[0], c[0]) / cell);
      const z0 = Math.floor(Math.min(a[2], b[2], c[2]) / cell),
        z1 = Math.floor(Math.max(a[2], b[2], c[2]) / cell);
      for (let ix = x0; ix <= x1; ix++)
        for (let iz = z0; iz <= z1; iz++) {
          const key = cellKey(ix, iz);
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(offset);
        }
    }
  }
  function sample(key, x, z, best) {
    const offsets = cells.get(key);
    if (!offsets) return best;
    const p = planes;
    let winning = -1,
      height = best.height;
    for (const i of offsets) {
      const h = planeHeight(
        x,
        z,
        p[i],
        p[i + 1],
        p[i + 2],
        p[i + 3],
        p[i + 4],
        p[i + 5],
        p[i + 6],
        p[i + 7],
        p[i + 8],
        p[i + 9],
      );
      if (h !== null && h > height) {
        winning = i;
        height = h;
      }
    }
    if (winning < 0) return best;
    const j = winning + 10;
    return { height, id: ids[winning / stride], normal: [p[j], p[j + 1], p[j + 2]] };
  }
  const index = { sample, keys: () => cells.keys(), count: ids.length, cell, surfaces };
  // Street and walker levels are shallow copies of the same terrain.
  if (compact) index.sharedTerrain = { grid: level.terrain, sampler: terrainOf(level) };
  return index;
}

// Only the compact sampler owns this array. Replace immutable strip, wall
// and prop records with their IDs after indexing. Keep the original slots
// for tie order and leave decks, rings and ramps on their specialized paths.
const SEGMENT = 1, CIRCLE = 2, ABSOLUTE = 4, GLANCE = 8;
function packShapes(shapes) {
  const flags = new Uint8Array(shapes.length);
  const data = new Float64Array(6 * shapes.length);
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (s.deck || s.ramp || s.rings || s.triangle) continue;
    const a = s.c || s.a;
    const j = i * 6;
    data[j] = a[0];
    data[j + 1] = a[1];
    if (!s.c) {
      data[j + 2] = s.b[0];
      data[j + 3] = s.b[1];
    }
    data[j + 4] = s.r;
    data[j + 5] = s.top;
    flags[i] = (s.c ? CIRCLE : SEGMENT) | (s.abs ? ABSOLUTE : 0) | (s.glance ? GLANCE : 0);
    shapes[i] = s.id;
  }
  return { flags, data };
}

// `obstacles` are solid circles { id, c: [x, z], r, top, glance }, for example the
// street props (src/level/geo/props.js).
export function createGeoGroundSampler(level, cell = GEO_CELL, { obstacles = [], surfaceIndex = null } = {}) {
  const shared = surfaceIndex?.surfaces === level.skateSurfaces && surfaceIndex?.cell === cell ? surfaceIndex : null;
  const compact = shared?.sharedTerrain;
  // Register shallow copies before geoShapes creates bridge deck closures.
  const terrain = terrainOf(level, compact);
  const shapes = [...geoShapes(level, { skipSurfaces: Boolean(shared) }), ...obstacles];
  const grid = new Map();
  const indexedShapes = compact ? shapes : null;
  const boxes = compact ? new Float64Array(shapes.length * 4) : null;
  let slots = 0;
  // Each grid entry keeps its shape box: a point outside the box skips the
  // shape test (the ring test, the deck height) at once (#189).
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    const box = shapeBox(s);
    const entry = compact ? i : { s, ...box };
    if (compact) boxes.set([box.minX, box.maxX, box.minZ, box.maxZ], i * 4);
    for (let ix = Math.floor(box.minX / cell); ix <= Math.floor(box.maxX / cell); ix += 1) {
      for (let iz = Math.floor(box.minZ / cell); iz <= Math.floor(box.maxZ / cell); iz += 1) {
        const k = cellKey(ix, iz);
        let list = grid.get(k);
        if (!list) grid.set(k, (list = []));
        list.push(entry);
        slots++;
      }
    }
  }
  // A sparse cell maps to [count, ...shape indices] in a single buffer.
  // Preserve insertion order for ties and use doubles for the box tests.
  const packed = compact ? new Uint32Array(slots + grid.size) : null;
  if (packed) {
    let cursor = 0;
    for (const [key, list] of grid) {
      grid.set(key, cursor);
      packed[cursor++] = list.length;
      packed.set(list, cursor);
      cursor += list.length;
    }
  }
  const simple = compact ? packShapes(indexedShapes) : null;
  const { minX, maxX, minZ, maxZ } = level.bounds;
  const groundTop = level.surfaces?.ground ?? 0;


  function sampleGround(x, z, y = Infinity) {
    if (x < minX || x > maxX || z < minZ || z > maxZ) return null;
    const flat = terrain.flat;
    const t = flat ? 0 : terrain.height(x, z);
    const n = flat ? UP : limitGrade(terrain.normal(x, z));
    let best = { height: groundTop + t, normal: n, id: "ground" };
    const key = cellKey(Math.floor(x / cell), Math.floor(z / cell));
    // Preserve the original precedence for overlaps and equal heights.
    if (shared) best = shared.sample(key, x, z, best);
    const list = grid.get(key);
    let ramp = null;
    if (list !== undefined) {
      const count = packed ? packed[list] : list.length;
      for (let i = 0; i < count; i++) {
        const e = packed ? packed[list + 1 + i] : list[i];
        if (packed && simple.flags[e]) {
          const b = 4 * e;
          if (x < boxes[b] || x > boxes[b + 1] || z < boxes[b + 2] || z > boxes[b + 3]) continue;
          const f = simple.flags[e], d = simple.data, j = 6 * e;
          const h = f & ABSOLUTE ? d[j + 5] : d[j + 5] + t;
          if (h <= best.height) continue;
          const distance = f & CIRCLE
            ? Math.hypot(x - d[j], z - d[j + 1])
            : distanceToSegment(x, z, d[j], d[j + 1], d[j + 2], d[j + 3]);
          if (distance <= d[j + 4]) {
            best = { height: h, normal: f & ABSOLUTE ? UP : n, id: indexedShapes[e] };
            if (f & GLANCE) best.glance = true;
          }
          continue;
        }
        const s = packed ? indexedShapes[e] : e.s;
        if (s.triangle) {
          const surface = triangleSurface(s.triangle, x, z);
          if (surface && surface.height > best.height) best = { ...surface, id: s.id };
          continue;
        }
        if (s.ramp) {
          // A curb ramp (curbs.js): it wins over the sidewalk it cuts.
          const r = ramp ? null : rampAt(s.ramp, x, z);
          if (r) ramp = { height: r.height + t, normal: r.normal, id: s.id, top: s.ramp.h0 + t };
          continue;
        }
        if (packed) {
          const j = 4 * e;
          if (x < boxes[j] || x > boxes[j + 1] || z < boxes[j + 2] || z > boxes[j + 3]) continue;
        } else if (x < e.minX || x > e.maxX || z < e.minZ || z > e.maxZ) continue;
        if (s.deck) {
          // The deck height walks the whole bridge line: test the segment
          // first, and the normal only for a deck that wins.
          if (!contains(s, x, z)) continue;
          const h = s.top + s.deck(x, z);
          if (h > y + BRIDGE_HEADROOM || h <= best.height) continue;
          best = { height: h, normal: limitGrade(deckNormal(s, x, z)), id: s.id };
          continue;
        }
        const h = s.abs ? s.top : s.top + t;
        if (h <= best.height) continue;
        if (contains(s, x, z)) best = s.glance ? { height: h, normal: s.abs ? UP : n, id: s.id, glance: true } : { height: h, normal: s.abs ? UP : n, id: s.id };
      }
    }
    // Over a ramp, nothing higher than the sidewalk (a prop, a building)
    // hides the ramp.
    if (ramp && best.height <= ramp.top + 0.01) return { height: ramp.height, normal: ramp.normal, id: ramp.id };
    return best;
  }
  sampleGround.cellCount = grid.size;
  if (shared) for (const key of shared.keys()) if (!grid.has(key)) sampleGround.cellCount++;
  sampleGround.shapeCount = shapes.length + (shared?.count ?? 0);
  return sampleGround;
}
