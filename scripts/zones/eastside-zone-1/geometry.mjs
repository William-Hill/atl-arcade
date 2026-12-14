import levelData from "../../../levels/beltline-eastside/level.json" with { type: "json" };
import { cumulative, densify, project, ribbonEdges, approachTrims, bridgeLayout, parapetRuns } from "../../../src/level/geo/bridges.js";
import { piecePoints, sidewalkLayout } from "../../../src/level/geo/curbs.js";
import { FORD_PLACE_CROSSING, GRADED_WALK, NORTH_EAST_BRIDGE, ZONE_1_SOUTH, withEastsideZone1 } from "../../../src/level/geo/eastside-zone-1.js";
import { bridgeMeshes } from "../../../src/level/geo/geo-mesh.js";
import { BRIDGE, buildingSpan, bridgeDeck, drapeMesh, parapetBlocked, terrainOf } from "../../../src/level/geo/terrain.js";
import { pointAt } from "../../../src/playtest/trail-script.js";
import { heightNear, triangleGrid } from "../../../src/render/overlay-depth.js";

const level = withEastsideZone1(levelData);
const terrain = terrainOf(level);
const walks = sidewalkLayout(level);
const trims = approachTrims(level.strips);
const mesh = () => ({ positions: [], indices: [] });
const stripOf = (id) => level.strips.find((candidate) => candidate.id === id);
const plain = ({ positions, indices }) => ({ positions: Array.from(positions), indices: Array.from(indices) });

function flatQuad(output, corners, y) {
  const polygon = [];
  for (const [i, point] of corners.entries()) {
    const next = corners[(i + 1) % corners.length];
    const inside = point[1] <= ZONE_1_SOUTH;
    if (inside) polygon.push(point);
    if (inside !== (next[1] <= ZONE_1_SOUTH)) {
      const t = (ZONE_1_SOUTH - point[1]) / (next[1] - point[1]);
      polygon.push([point[0] + (next[0] - point[0]) * t, ZONE_1_SOUTH]);
    }
  }
  if (polygon.length < 3) return;
  const index = output.positions.length / 3;
  for (const [x, z] of polygon) output.positions.push(x, y, z);
  const winding = polygon.reduce((area, [x, z], i) => {
    const [nx, nz] = polygon[(i + 1) % polygon.length];
    return area + x * nz - nx * z;
  }, 0);
  for (let i = 1; i < polygon.length - 1; i++) {
    if (winding > 0) output.indices.push(index, index + i + 1, index + i);
    else output.indices.push(index, index + i, index + i + 1);
  }
}

function rectangle(output, x, z, dx, dz, length, width, y) {
  const a = length / 2;
  const w = width / 2;
  flatQuad(output, [
    [x - dx * a + dz * w, z - dz * a - dx * w],
    [x + dx * a + dz * w, z + dz * a - dx * w],
    [x + dx * a - dz * w, z + dz * a + dx * w],
    [x - dx * a - dz * w, z - dz * a + dx * w],
  ], y);
}

function paving(output, joints, points, width, top) {
  const stations = cumulative(points);
  const { left, right } = ribbonEdges(points, width / 2);
  for (let i = 0; i < points.length - 1; i++) {
    flatQuad(output, [left[i], left[i + 1], right[i + 1], right[i]], top);
  }
  for (let s = 1.8; s < stations.at(-1) - 0.24; s += 2.45) {
    const [x, z] = pointAt(points, s);
    const { s: at } = project(points, stations, x, z);
    const [nx, nz] = pointAt(points, at + 0.1);
    const h = Math.hypot(nx - x, nz - z);
    if (h > 0.01) rectangle(joints, x, z, (nx - x) / h, (nz - z) / h, 0.028, width - 0.05, top + 0.007);
  }
}

function walksArt(select) {
  const top = level.surfaces.sidewalk + 0.009;
  const slabs = mesh();
  const joints = mesh();
  const warning = mesh();
  for (const strip of level.strips.filter((item) => item.kind === "sidewalk" && select(item))) {
    const lay = walks.get(strip.id);
    if (!lay) continue;
    const trim = trims.get(strip.id);
    const total = cumulative(strip.points).at(-1);
    for (const [a, b] of lay.pieces) {
      const range = [Math.max(a, trim?.start ?? 0), Math.min(b, total - (trim?.end ?? 0))];
      if (range[1] - range[0] < 0.1) continue;
      paving(slabs, joints, piecePoints(strip.points, range), strip.width - 0.10, top);
    }
    for (const ramp of lay.ramps) {
      if (!ramp.source || Math.max(ramp.a[1], ramp.b[1]) > ZONE_1_SOUTH - 2) continue;
      const [ax, az] = ramp.a;
      const [bx, bz] = ramp.b;
      const length = Math.hypot(bx - ax, bz - az);
      const dx = (bx - ax) / length;
      const dz = (bz - az) / length;
      const offset = 0.025;
      const slope = (ramp.h1 - ramp.h0) / length;
      const pad = mesh();
      rectangle(pad, bx - dx * 0.36, bz - dz * 0.36, dx, dz, 0.55, Math.min(1.42, ramp.r * 2 - 0.15), ramp.h1 + offset);
      for (let i = 0; i < pad.positions.length; i += 3) {
        const x = pad.positions[i];
        const z = pad.positions[i + 2];
        const back = (bx - x) * dx + (bz - z) * dz;
        pad.positions[i + 1] -= back * slope;
      }
      const start = warning.positions.length / 3;
      warning.positions.push(...pad.positions);
      warning.indices.push(...pad.indices.map((index) => index + start));
    }
  }
  return { slabs: plain(drapeMesh(slabs, terrain)), joints: plain(drapeMesh(joints, terrain)), warning: plain(drapeMesh(warning, terrain)) };
}

function bridgeArt(id) {
  const strip = stripOf(id);
  const layout = bridgeLayout(level, strip);
  const height = bridgeDeck(level, strip);
  const top = level.surfaces[strip.kind];
  const surface = bridgeMeshes(level, strip);
  const slabs = surface.deck.positions.map((n, i) => i % 3 === 1 ? n + 0.012 : n);
  const joints = mesh();
  paving(mesh(), joints, layout.points, strip.width, top + 0.015);
  const draped = drapeMesh(joints, { ...terrain, height });
  // Follow the exported deck triangles at the approach where the deck
  // and terrain use different subdivisions.
  const deckTriangles = Array.from(surface.deck.indices).flatMap((index) =>
    Array.from(slabs.slice(index * 3, index * 3 + 3)));
  const deck = triangleGrid([Float32Array.from(deckTriangles)]);
  for (let i = 0; i < draped.positions.length; i += 3) {
    const [x, y, z] = draped.positions.slice(i, i + 3);
    const deckY = heightNear(deck, x, y, z);
    if (deckY !== null) draped.positions[i + 1] = deckY + 0.007;
  }
  const guard = [];
  for (const side of [-1, 1]) {
    const runs = parapetRuns(level, strip, side, BRIDGE.parapetWidth, parapetBlocked(level, strip));
    for (const run of runs) {
      const points = densify(run.points, 1.8);
      const edge = ribbonEdges(points, 0, side * (strip.width - BRIDGE.parapetWidth) / 2).left;
      guard.push(edge.map(([x, z]) => [x, height(x, z) + top, z]));
    }
  }
  return { slabs: { positions: Array.from(slabs), indices: Array.from(surface.deck.indices) }, joints: plain(draped), guard };
}

function bridgeStreetAbutments(id, streetIds) {
  const strip = stripOf(id);
  const layout = bridgeLayout(level, strip);
  const h = bridgeDeck(level, strip);
  const street = streetIds.map(stripOf);
  return [layout.span[0] + 3.2, layout.span[1] - 3.2].flatMap((s) => {
    const [x, z] = pointAt(layout.points, s);
    const [nx, nz] = pointAt(layout.points, s + 0.6);
    const dx = nx - x;
    const dz = nz - z;
    const length = Math.hypot(dx, dz);
    const at = street.some(({ points, width }) => {
      const hit = project(points, cumulative(points), x, z);
      return hit.d < width / 2 + 1.4 && hit.s > 0 && hit.s < cumulative(points).at(-1);
    });
    if (at) return [];
    return [{
      center: [x, z],
      across: [-dz / length, dx / length],
      top: h(x, z) - 0.50,
      bottom: terrain.height(x, z) - 0.35,
      width: strip.width + 0.25,
    }];
  });
}

function fordCrossingArt() {
  const [a, b] = FORD_PLACE_CROSSING.points;
  const paint = mesh();
  for (let x = a[0] + 0.36; x < b[0] - 0.25; x += 0.78) {
    rectangle(paint, x, a[1], 1, 0, 0.34, 1.58, level.surfaces.street + 0.026);
  }
  return plain(drapeMesh(paint, terrain));
}

function footprint(id) {
  const building = level.buildings.find((candidate) => candidate.id === id);
  return { outer: building.outer, ...buildingSpan(level, building) };
}

const isNorth = (s) => s.points.some(([x, z]) => Math.abs(z + 710) < 26
  || (z < -670 && x > 70 && x < 105 && z > -836) || (z < -670 && x > 190 && x < 220 && z > -826));
const isPonce = (s) => s.points.some(([x, z]) => z < -923 || (x > -430 && x < -385 && z < -750));
const data = {
  north: {
    surfaces: walksArt(isNorth),
    bridges: [NORTH_EAST_BRIDGE, GRADED_WALK].map(bridgeArt),
    paint: fordCrossingArt(),
    abutments: [NORTH_EAST_BRIDGE, "w83294497"].flatMap((id) => bridgeStreetAbutments(id, ["w1216499871", "w782645243"])),
    grocery: footprint("w741961704"),
    mill: ["w887718749", "w887718750"].map(footprint),
  },
  ponce: {
    surfaces: walksArt((strip) => isPonce(strip) && !isNorth(strip)),
    timber: footprint("w1139043884"),
  },
};
process.stdout.write(JSON.stringify(data));
