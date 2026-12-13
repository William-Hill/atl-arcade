// Feed Blender the existing terrain triangles for the Ponce trail surface.
import { readFileSync } from "node:fs";
import { createLevelEnv } from "../src/level/ground.js";
import { flatPolygon, orientRing, stripMesh } from "../src/level/geo/extrude.js";
import { bridgeDeck, buildingSpan, drapeMesh, terrainOf } from "../src/level/geo/terrain.js";
import { piecePoints } from "../src/level/geo/curbs.js";
import { pointInRings } from "../src/level/geo/geo-ground.js";
import { walkStrip } from "../src/level/geo/aprons.js";
import { frontEdges } from "../src/level/geo/facade-kit.js";
import { STYLES, STYLE_INDEX, chooseStyle } from "../src/level/geo/styles.js";
import { bridgeLayout, densify, ribbonEdges, slicePolyline } from "../src/level/geo/bridges.js";
import { ponceTrialAngierPropFilter, ponceTrialCommonGroundPropFilter, ponceTrialJunctionPropFilter, ponceTrialRoute,
  ponceTrialRalphMcGillPropFilter, ponceTrialTelephoneFactoryPropFilter, ponceTrialTreeFilter,
  RALPH_MCGILL_BRIDGE_ID } from "../src/level/geo/ponce-trial-route.js";
import { pointAt, projectOnLine } from "../src/playtest/trail-script.js";

const level = JSON.parse(readFileSync(new URL("../levels/beltline-eastside/level.json", import.meta.url), "utf8"));
level.canopy = JSON.parse(readFileSync(new URL("../levels/beltline-eastside/canopy.json", import.meta.url), "utf8"));
const { strip, start, end } = ponceTrialRoute(level);
const terrain = terrainOf(level);
const top = level.surfaces.trail;
const leadIn = start - 6;
const leadOut = end + 5;
function onGround(mesh, surface = terrain) {
  const draped = drapeMesh(mesh, surface);
  return { positions: Array.from(draped.positions), indices: Array.from(draped.indices) };
}

function piece(from, to, width, lift) {
  return onGround(stripMesh(piecePoints(strip.points, [from, to]), width, top + lift));
}

const joints = piece(leadIn, leadOut, strip.width + 0.012, 0.012);
const slabs = [];
const count = 29;
const stride = (leadOut - leadIn) / count;
for (let i = 0; i < count; i += 1) {
  slabs.push(piece(leadIn + i * stride + 0.009, leadIn + (i + 1) * stride - 0.009, strip.width + 0.025, 0.019));
}

const approach = level.strips.find(({ id }) => id === "w431795702");
const connector = level.strips.find(({ id }) => id === "w310394974");
const entries = [approach, connector].map((way) => onGround(stripMesh(way.points, way.width, level.surfaces.path + 0.021)));

function vergeAt(s, offset, points = strip.points) {
  const [x, z] = pointAt(points, s);
  const [ax, az] = pointAt(points, s - 0.5);
  const [bx, bz] = pointAt(points, s + 0.5);
  const len = Math.hypot(bx - ax, bz - az);
  return [x - (bz - az) / len * offset, z + (bx - ax) / len * offset];
}

function ribbon(from, to, side, inner, outer, height, { points = strip.points, origin = start } = {}) {
  const count = Math.ceil((to - from) / 0.75);
  const near = [];
  const far = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    const s = origin + from + (to - from) * t;
    near.push(vergeAt(s, side * inner, points));
    far.unshift(vergeAt(s, side * outer(t, s), points));
  }
  return onGround(flatPolygon([...near, ...far], [], height));
}

const half = strip.width / 2;
const lawns = [1, -1].map((side) => {
  const width = (t, s) => half + 0.14 + Math.sin(Math.PI * t) ** 0.42 * (side === 1 ? 15 : 11) + 0.12 * Math.cos(s);
  const lawn = ribbon(-6, 105, side, half + 0.02, width, 0.03);
  lawn.opacity = [];
  for (let i = 0; i < lawn.positions.length; i += 3) {
    const { s, d } = projectOnLine(strip.points, lawn.positions[i], lawn.positions[i + 2]);
    const t = Math.max(0, Math.min(1, (s - leadIn) / 111));
    const fade = Math.min(t * 19, (1 - t) * 19, (width(t, s) - d) / 3.1);
    lawn.opacity.push(Math.max(0, Math.min(1, fade)));
  }
  return lawn;
});
const shoulders = [1, -1].map((side) => ribbon(-6, 105, side, half - 0.02,
  (t, s) => half + 0.11 + Math.sin(Math.PI * t) * (0.17 + 0.075 * Math.sin(s * 0.8)), 0.046));

const ropeRuns = [[1, 14], [26, 41]].map(([from, to]) => {
  const posts = [];
  for (let n = from; n <= to; n += 3.7) {
    const [x, z] = vergeAt(start + n, 5.8 + Math.sin(n * 0.16) * 0.40);
    posts.push([x, terrain.height(x, z) + 0.025, z]);
  }
  return posts;
});

const beds = [];
const shortGrass = [];
const tallGrass = [];
const shrubs = [];
function plantAt(x, z, scale) {
  return [x, terrain.height(x, z) + 0.059, z, scale];
}

// The west lawn is open around The Shed. On the east, longer drifts stop at the access walks.
for (const [from, to, side, width] of [[2, 13, 1, 0.9], [26, 40, 1, 1.3], [51, 59, 1, 0.8], [72, 81, 1, 0.65],
  [4, 17, -1, 1.05], [23, 35, -1, 0.85], [46, 70, -1, 1.95], [79, 88, -1, 1.35], [93, 106, -1, 1.8]]) {
  const inner = half + 0.15;
  const profile = (t) => Math.sin(Math.PI * t) ** 0.6;
  beds.push(ribbon(from, to, side, inner, (t, s) => inner + 0.1 + profile(t) * width * (0.91 + 0.09 * Math.sin(s)), 0.054));
  const plants = side === 1 || to < 40 ? shortGrass : tallGrass;
  for (let s = from + 0.42; s < to - 0.4; s += side === 1 ? 0.68 : 0.43) {
    const reach = profile((s - from) / (to - from)) * width;
    const row = inner + reach * (0.44 + 0.23 * Math.sin(s * 3.3));
    const [x, z] = vergeAt(start + s, side * row);
    plants.push(plantAt(x, z, 0.64 + 0.36 * (0.5 + 0.5 * Math.sin(s * 1.52))));
    if (reach > 0.85) {
      const [bx, bz] = vergeAt(start + s + 0.21, side * (inner + reach * 0.78));
      plants.push(plantAt(bx, bz, 0.82 + 0.22 * Math.sin(s * 2.2)));
    }
  }
}

// Inset the planting island from the mapped loop between the trail and the porch.
const points = connector.points;
const center = points.reduce(([x, z], [px, pz]) => [x + px / points.length, z + pz / points.length], [0, 0]);
const island = points.map(([x, z]) => [center[0] + 0.68 * (x - center[0]), center[1] + 0.68 * (z - center[1])]);
for (let z = -825; z <= -805; z += 0.65) {
  for (let x = -95; x <= -72; x += 0.69) {
    const px = x + 0.27 * Math.sin(x + z * 2.2);
    const pz = z + 0.24 * Math.sin(x * 1.7 - z);
    if (!pointInRings(px, pz, [island])) continue;
    const drift = Math.sin(px * 0.74 - pz * 0.65) + Math.cos(pz * 0.49);
    const plants = drift > 0.22 ? tallGrass : shortGrass;
    plants.push(plantAt(px, pz, 0.65 + 0.33 * (0.5 + 0.5 * Math.sin(x - z))));
  }
}
beds.push(onGround(flatPolygon(island, [], 0.057)));
for (const [x, z, scale] of [[-89.3, -819.45, 0.87], [-86.4, -819.1, 1], [-87.0, -815.5, 0.82],
  [-83.2, -817.55, 1.13], [-81.0, -815.9, 0.9], [-85.4, -813.45, 0.96]]) {
  shrubs.push(plantAt(x, z, scale));
}

// Retain each mapped trunk anchor so the visual replacements line up with the original colliders.
const placements = createLevelEnv(level).props;
const oldTrees = ponceTrialTreeFilter(level, { northLine: false });
const allTrees = ponceTrialTreeFilter(level);
function treePlacement(p, along) {
  return { x: p.x, y: p.y, z: p.z, scale: p.scale ?? 1, species: p.species, along };
}
const trees = placements.filter(oldTrees).map((p) => treePlacement(p, projectOnLine(strip.points, p.x, p.z).s - start));

const ponce = level.buildings.find(({ id }) => id === "w741961703");
const ford = level.buildings.find(({ id }) => id === "w182531217");
const signal = level.buildings.find(({ id }) => id === "w269992060");

// The approach strip ends at the bridge's shared joint instead of following the terrain under the deck.
const bridge = level.strips.find(({ id }) => id === "w83294497");
const layout = bridgeLayout(level, bridge);
const joint = projectOnLine(strip.points, ...layout.ends[0].J).s;
const deck = bridgeDeck(level, bridge);
const deckSurface = { ...terrain, height: deck };
const signalSlabs = [];
for (let s = leadOut; s < joint - 0.02; s += 3.68) {
  signalSlabs.push(piece(s + 0.009, Math.min(s + 3.671, joint), strip.width + 0.023, 0.019));
}
const deckSlabs = [];
for (let s = 0; s < layout.total; s += 3.68) {
  const points = densify(slicePolyline(layout.points, s + 0.009, Math.min(s + 3.671, layout.total)), 0.95);
  deckSlabs.push(onGround(stripMesh(points, bridge.width - 0.14, top + 0.027), deckSurface));
}

const signalBeds = [];
const signalPlants = [];
for (const [from, to, side, width] of [[106, 118, -1, 1.12], [121, 133, 1, 1.45], [133, 148, -1, 1.62],
                                     [149, 164, 1, 1.62], [158, 169, -1, 1.47]]) {
  const inside = half + 0.16;
  const reach = (t) => Math.sin(Math.PI * t) ** 0.75 * width;
  signalBeds.push(ribbon(from, to, side, inside,
    (t, s) => inside + 0.11 + reach(t) * (0.87 + 0.13 * Math.cos(s * 0.7)), 0.054));
  for (let s = from + 0.55; s < to - 0.5; s += 0.57) {
    const spread = reach((s - from) / (to - from));
    const [x, z] = vergeAt(start + s, side * (inside + spread * (0.6 + 0.19 * Math.cos(s * 4.8))));
    signalPlants.push(plantAt(x, z, 0.72 + 0.32 * (0.5 + 0.5 * Math.sin(s * 1.9))));
  }
}
const signalLawns = [1, -1].map((side) => {
  const width = (t) => half + 0.1 + (side === 1 ? 20 : 9.2) * Math.sin(Math.PI * t) ** 0.47;
  const lawn = ribbon(105, 167, side, half + 0.015, width, 0.034);
  lawn.opacity = [];
  for (let i = 0; i < lawn.positions.length; i += 3) {
    const { s, d } = projectOnLine(strip.points, lawn.positions[i], lawn.positions[i + 2]);
    const t = Math.max(0, Math.min(1, (s - start - 105) / 62));
    lawn.opacity.push(Math.max(0, Math.min(1, t * 18, (1 - t) * 18, (width(t) - d) / 4)));
  }
  return lawn;
});

const spanRails = [1, -1].map((side) => {
  const points = densify(slicePolyline(layout.points, ...layout.span), 1.7);
  const { left } = ribbonEdges(points, 0, side * (bridge.width / 2 - 0.04));
  return left.map(([x, z]) => [x, deck(x, z) + top, z]);
});
const eastRail = [];
for (let s = start + 164.5; s < start + 176.75; s += 1.52) {
  const [x, z] = vergeAt(s, -(half + 0.44));
  eastRail.push([x, (s < joint ? terrain.height(x, z) : deck(x, z)) + top, z]);
}

// This spur ends at the west side of the bridge. Keep the rail off its mouth.
const bridgeWalk = level.strips.find(({ id }) => id === "w1118174883");
entries.push(onGround(stripMesh(bridgeWalk.points, bridgeWalk.width, level.surfaces.path + 0.018)));

const landing = level.strips.find(({ id }) => id === "w83294499");
const landingJoint = projectOnLine(landing.points, ...layout.ends[1].J).s;
const landingEnd = 48.9;
const landingRoute = { points: landing.points, origin: 0 };
const landingSlabs = [];
for (let s = landingJoint; s < landingEnd - 0.02; s += 3.68) {
  const path = slicePolyline(landing.points, s + 0.009, Math.min(s + 3.671, landingEnd));
  landingSlabs.push(onGround(stripMesh(path, landing.width + 0.020, top + 0.019)));
}

// Distinguish the two expansion seams from the closer-spaced control joints on the deck.
const deckSeams = [layout.span[0] + 0.19, 12.84, 20.26, 27.66, layout.span[1] - 0.19].map((s, i) => {
  const gap = i === 0 || i === 4 ? 0.075 : 0.034;
  return onGround(stripMesh(slicePolyline(layout.points, s - gap / 2, s + gap / 2),
    bridge.width - 0.16, top + 0.033), deckSurface);
});

const southLawns = [1, -1].map((side) => {
  const from = landingJoint + 0.4;
  const width = (t) => half + 0.15 + (side === 1 ? 12 : 8) * Math.sin(Math.PI * t) ** 0.7;
  const lawn = ribbon(from, landingEnd, side, half + 0.022, width, 0.035, landingRoute);
  lawn.opacity = [];
  for (let i = 0; i < lawn.positions.length; i += 3) {
    const { s, d } = projectOnLine(landing.points, lawn.positions[i], lawn.positions[i + 2]);
    const t = Math.max(0, Math.min(1, (s - from) / (landingEnd - from)));
    lawn.opacity.push(Math.max(0, Math.min(1, t * 18, (1 - t) * 18, (width(t) - d) / 3.5)));
  }
  return lawn;
});

const southBeds = [];
const southPlants = [];
const southShrubs = [];
for (const [from, to, side, width] of [[6, 15.8, 1, 1.66], [8.1, 16.7, -1, 1.50], [23.8, 36.6, 1, 2.35], [30.6, 46.5, -1, 1.92]]) {
  const inside = half + 0.24;
  const spread = (t) => width * Math.sin(Math.PI * t) ** 0.70;
  southBeds.push(ribbon(from, to, side, inside,
    (t, s) => inside + 0.14 + spread(t) * (0.91 + 0.09 * Math.sin(s * 0.77)), 0.054, landingRoute));
  for (let s = from + 0.62; s < to - 0.62; s += 0.48) {
    const reach = spread((s - from) / (to - from));
    const row = inside + reach * (0.48 + 0.29 * Math.cos(s * 3.45));
    southPlants.push(plantAt(...vergeAt(s, side * row, landing.points), 0.83 + 0.28 * Math.sin(s * 1.77)));
    if (reach > 1.4 && Math.cos(s * 2.05) > 0.8) {
      southShrubs.push(plantAt(...vergeAt(s, side * (inside + reach * 0.78), landing.points), 0.62));
    }
  }
}

// Keep both mapped mill-side connections open. Low wall runs follow their outer edges.
const millWalks = ["w1396654845", "w1396654847"].map((id) => level.strips.find((s) => s.id === id));
const southWalks = millWalks.map((s) => onGround(stripMesh(s.points, s.width, level.surfaces.path + 0.023)));
const wallRuns = millWalks.map((s) => {
  const { left } = ribbonEdges(densify(s.points, 1.50), 0, s.width / 2 + 0.20);
  // Leave the ends open at the trail mouth and the lower walk.
  return left.slice(1, -1).map(([x, z]) => [x, terrain.height(x, z), z]);
});

const mill = ["w887718749", "w887718750"].map((id) => level.buildings.find((b) => b.id === id));
const north = level.buildings.find(({ id }) => id === "w335271424");
const northLine = level.buildings.find(({ id }) => id === "w887718742");
const gardenEdge = [];
for (let s = 32; s <= 41; s += 1.3) {
  const [x, z] = vergeAt(s, 6.55 + 0.45 * Math.sin(s * 0.20), landing.points);
  gardenEdge.push([x, terrain.height(x, z), z]);
}

const courtStart = landingEnd;
const courtEnd = 123.2;
const courtSlabs = [];
for (let s = courtStart; s < courtEnd - 0.02; s += 3.74) {
  const path = slicePolyline(landing.points, s + 0.009, Math.min(s + 3.731, courtEnd));
  courtSlabs.push(onGround(stripMesh(path, landing.width + 0.02, top + 0.019)));
}
const courtLawns = [1, -1].map((side) => {
  const width = (t) => half + 0.13 + (side === 1 ? 13.5 : 11.4) * Math.sin(Math.PI * t) ** 0.4;
  const lawn = ribbon(courtStart - 1.7, courtEnd, side, half + 0.024, width, 0.034, landingRoute);
  lawn.opacity = [];
  for (let i = 0; i < lawn.positions.length; i += 3) {
    const { s, d } = projectOnLine(landing.points, lawn.positions[i], lawn.positions[i + 2]);
    const t = Math.max(0, Math.min(1, (s - courtStart + 1.7) / (courtEnd - courtStart + 1.7)));
    lawn.opacity.push(Math.max(0, Math.min(1, t * 20, (1 - t) * 18, (width(t) - d) / 4.4)));
  }
  return lawn;
});
const courtBeds = [];
const grasses = [];
const seedMounds = [];
for (const [from, to, side, width] of [[50, 65, 1, 2.2], [69, 89, 1, 2.9], [91, 101, 1, 2.4], [111, 121, 1, 2.3],
                                     [53, 69, -1, 1.05], [73, 90, -1, 1.48], [96, 116, -1, 1.08]]) {
  const edge = half + 0.17;
  const spread = (t) => width * Math.sin(Math.PI * t) ** 0.64;
  courtBeds.push(ribbon(from, to, side, edge, (t, s) => edge + 0.1 + spread(t) * (0.92 + 0.08 * Math.sin(s * 0.73)), 0.055, landingRoute));
  for (let s = from + 0.53; s < to - 0.49; s += 0.56) {
    const reach = spread((s - from) / (to - from));
    const inner = edge + reach * (0.40 + 0.19 * Math.sin(s * 3.75));
    grasses.push(plantAt(...vergeAt(s, side * inner, landing.points), 0.66 + 0.33 * (0.5 + 0.5 * Math.cos(s * 1.92))));
    if (reach > 1.52) {
      const outer = vergeAt(s + 0.26, side * (edge + reach * 0.77), landing.points);
      grasses.push(plantAt(...outer, 0.88 + 0.12 * Math.sin(s * 3.1)));
      if (Math.cos(s * 2.62) > 0.88) seedMounds.push(plantAt(...outer, 0.90));
    }
  }
}

// Keep the side-path opening clear. The landscaping and the two low walls sit away from the skate lane.
const sidePath = level.strips.find(({ id }) => id === "w1396654848");
const courtWalk = onGround(stripMesh(sidePath.points, sidePath.width, level.surfaces.path + 0.022));
const courtWall = (from, to, offset) => {
  const line = densify(slicePolyline(landing.points, from, to), 1.4);
  return ribbonEdges(line, 0, offset).left.map(([x, z]) => [x, terrain.height(x, z), z]);
};
const bedWalls = [courtWall(70, 89, 4.91), courtWall(79, 96, 8.70), courtWall(63, 83, -4.35)];
const pathSide = ribbonEdges(densify(sidePath.points, 1.28), 0, -(sidePath.width / 2 + 0.26)).left;
const walkRail = pathSide.slice(2, -1).map(([x, z]) => [x, terrain.height(x, z), z]);
const courtTrees = placements.filter((p) => allTrees(p) && !oldTrees(p)).map((p) => treePlacement(p,
  projectOnLine(landing.points, p.x, p.z).s));

const angierEnd = 201;
const angierSlabs = [];
const angierShoulders = [];
const angierBanks = [];
const angierGrass = [];
const angierShrubs = [];
const slabWidth = half + 0.01;
const shoulderWidth = half + 0.61;
for (let s = courtEnd; s < angierEnd - 0.02; s += 3.63) {
  for (const side of [-1, 1]) {
    // The two pours share a narrow longitudinal seam.
    angierSlabs.push(ribbon(s + 0.008, Math.min(s + 3.622, angierEnd), side, 0.006,
      () => slabWidth, top + 0.019, landingRoute));
  }
}
for (const side of [-1, 1]) {
  angierShoulders.push(ribbon(courtEnd, angierEnd, side, slabWidth - 0.02,
    (t) => slabWidth + (shoulderWidth - slabWidth) * Math.min(1, t * 23, (1 - t) * 18),
    top + 0.013, landingRoute));
  const bankStart = courtEnd - 4;
  const bankSpan = angierEnd - bankStart;
  const bankWidth = (t, s) => shoulderWidth + 0.34 + Math.sin(Math.PI * t) ** 0.48 *
    (side === 1 ? 12.2 : 15.4) + 0.24 * Math.sin(s * 0.63);
  const bank = ribbon(bankStart, angierEnd, side, shoulderWidth - 0.015, bankWidth, 0.024, landingRoute);
  bank.opacity = [];
  for (let i = 0; i < bank.positions.length; i += 3) {
    const { s, d } = projectOnLine(landing.points, bank.positions[i], bank.positions[i + 2]);
    const t = Math.max(0, Math.min(1, (s - bankStart) / bankSpan));
    bank.opacity.push(Math.max(0, Math.min(1, t * 18, (1 - t) * 15, (bankWidth(t, s) - d) / 4.8)));
  }
  angierBanks.push(bank);
  for (let s = courtEnd + 1.2; s < angierEnd - 1; s += 0.69) {
    const bench = side === 1 ? 141 : 200;
    const drift = 0.5 + 0.5 * Math.sin(s * 0.29 + side * 1.1);
    if (Math.abs(s - bench) > 3.4 && drift > 0.14) {
      angierGrass.push(plantAt(...vergeAt(s, side * (3.02 + 0.64 * drift), landing.points), 0.50 + drift * 0.39));
    }
    const t = (s - bankStart) / bankSpan;
    const reach = (bankWidth(t, s) - shoulderWidth) * (0.35 + 0.18 * Math.sin(s * 1.98));
    angierGrass.push(plantAt(...vergeAt(s + 0.12, side * (3.08 + reach), landing.points), 0.70 + drift * 0.54));
    if (drift > 0.48 && Math.cos(s * 1.84) > -0.32) {
      angierGrass.push(plantAt(...vergeAt(s - 0.18, side * (4.2 + 0.82 * reach), landing.points), 0.82 + drift * 0.40));
    }
    if (Math.sin(s * 1.27 + side) > 0.81) {
      angierShrubs.push(plantAt(...vergeAt(s, side * (4.2 + 0.75 * reach), landing.points), 0.70 + drift * 0.55));
    }
  }
}
const angierProps = placements.filter(ponceTrialAngierPropFilter(level));
function sectionProps(props) {
  const trees = props.filter(({ kind }) => kind !== "lamp").map((p) =>
    treePlacement(p, projectOnLine(landing.points, p.x, p.z).s));
  const lamps = props.filter(({ kind }) => kind === "lamp").map(({ x, y, z }) => {
    const { s } = projectOnLine(landing.points, x, z);
    return { base: [x, y, z], center: pointAt(landing.points, s) };
  });
  return { trees, lamps };
}

const junctionEnd = 276.2;
const junctionSlabs = [];
const junctionShoulders = [];
const junctionBanks = [];
const junctionGrass = [];
const junctionShrubs = [];
const trailWay = (id) => level.strips.find((way) => way.id === id);
const streetLink = trailWay("w184819885");
const parkLink = trailWay("w1353860784");
const officeLink = trailWay("w1229184080");
const connection = projectOnLine(landing.points, ...parkLink.points[0]).s;
const officeAccess = projectOnLine(landing.points, ...officeLink.points[0]).s;
const nearbyPaths = [streetLink, parkLink, officeLink, trailWay("w1229184081"), trailWay("w1229184079"),
  trailWay("w1353860785"), trailWay("w1376878303")];

for (let s = angierEnd; s < junctionEnd - 0.02; s += 3.59) {
  for (const side of [-1, 1]) {
    junctionSlabs.push(ribbon(s + 0.008, Math.min(s + 3.582, junctionEnd), side, 0.006,
      () => slabWidth, top + 0.019, landingRoute));
  }
}
for (const side of [-1, 1]) {
  const openings = side === 1 ? [connection, officeAccess] : [connection];
  const shoulderEnds = [angierEnd, ...openings.flatMap((s) => [s - 2.1, s + 2.1]), junctionEnd];
  for (let i = 0; i < shoulderEnds.length; i += 2) {
    const from = shoulderEnds[i];
    const to = shoulderEnds[i + 1];
    junctionShoulders.push(ribbon(from, to, side, slabWidth - 0.018,
      (t) => slabWidth + (shoulderWidth - slabWidth) * (to === junctionEnd ? Math.min(1, (1 - t) * 13) : 1),
      top + 0.013, landingRoute));
  }
  const from = angierEnd - 2.4;
  const span = junctionEnd - from;
  const bankWidth = (t, s) => shoulderWidth + 0.34 + Math.sin(Math.PI * t) ** 0.48 *
    (side === 1 ? 17.2 : 13.8) + 0.21 * Math.cos(s * 0.55);
  const bank = ribbon(from, junctionEnd, side, shoulderWidth - 0.015, bankWidth, 0.024, landingRoute);
  bank.opacity = [];
  for (let i = 0; i < bank.positions.length; i += 3) {
    const { s, d } = projectOnLine(landing.points, bank.positions[i], bank.positions[i + 2]);
    const t = Math.max(0, Math.min(1, (s - from) / span));
    bank.opacity.push(Math.max(0, Math.min(1, t * 19, (1 - t) * 15, (bankWidth(t, s) - d) / 4.8)));
  }
  junctionBanks.push(bank);
  for (let s = angierEnd + 0.4; s < junctionEnd - 1.4; s += 0.64) {
    const drift = 0.5 + 0.5 * Math.sin(s * 0.36 + side);
    for (const [d, scale] of [[3.12 + 0.60 * drift, 0.53 + drift * 0.32],
      [5.4 + 1.8 * Math.cos(s * 1.92), 0.78 + drift * 0.48], [8.3 + 2.7 * drift, 0.75 + drift * 0.30]]) {
      const [x, z] = vergeAt(s + (d - 3) * 0.11, side * d, landing.points);
      if (nearbyPaths.some(({ points, width }) => projectOnLine(points, x, z).d < width / 2 + 1.2)) continue;
      if (side === 1 && s > 257 && s < 263 && d < 4) continue;
      junctionGrass.push(plantAt(x, z, scale));
      if (d > 5 && Math.sin(s * 1.27 + side + d) > 0.89) junctionShrubs.push(plantAt(x, z, scale));
    }
  }
}
const junctionWalks = [streetLink, parkLink, officeLink].map(({ points, width }) =>
  onGround(stripMesh(slicePolyline(points, 2.06, Infinity), width + 0.18, level.surfaces.path + 0.025)));
const [, parkLanding] = parkLink.points;
const parkEnd = trailWay("w1376878303").points.at(-1);
const deckHeight = terrain.height(...parkLanding) + level.surfaces.path + 0.07;
const gate = {
  start: parkLanding,
  end: parkEnd,
  height: deckHeight,
  ground: terrain.height(...parkEnd),
  approaches: [parkLink, streetLink].map(({ points }) => {
    const [x, z] = pointAt(points, 2.74);
    return { origin: [x, z], toward: pointAt(points, 3.4), height: terrain.height(x, z) + level.surfaces.path + 0.048 };
  }),
};
const office = level.buildings.find(({ id }) => id === "w1139043888");
const commonGround = level.buildings.find(({ id }) => id === "w211747264");
const newRealm = level.buildings.find(({ id }) => id === "w961282227");

const frontageEnd = 350.2;
const frontageSlabs = [];
const frontageShoulders = [];
const frontageBanks = [];
const frontageGrass = [];
const frontageShrubs = [];
const breweryWalk = trailWay("w1118179851");
const plazaWalk = trailWay("w1229184082");
const eastEntry = projectOnLine(landing.points, ...breweryWalk.points[0]).s;
const westEntry = projectOnLine(landing.points, ...plazaWalk.points.at(-1)).s;
for (let s = junctionEnd; s < frontageEnd - 0.02; s += 3.59) {
  for (const side of [-1, 1]) {
    frontageSlabs.push(ribbon(s + 0.008, Math.min(s + 3.582, frontageEnd), side, 0.006,
      () => slabWidth, top + 0.019, landingRoute));
  }
}
for (const [side, entry] of [[-1, eastEntry], [1, westEntry]]) {
  for (const [from, to] of [[junctionEnd, entry - 1.9], [entry + 1.9, frontageEnd]]) {
    frontageShoulders.push(ribbon(from, to, side, slabWidth - 0.018,
      (t) => slabWidth + (shoulderWidth - slabWidth) * (to === frontageEnd ? Math.min(1, (1 - t) * 14) : 1),
      top + 0.013, landingRoute));
  }
  const bankStart = junctionEnd - 3.2;
  const span = frontageEnd - bankStart;
  const bankWidth = (t) => shoulderWidth + 0.33 + Math.sin(Math.PI * t) ** 0.52 * (side === -1 ? 8.7 : 14.9);
  const bank = ribbon(bankStart, frontageEnd, side, shoulderWidth - 0.015, bankWidth, 0.024, landingRoute);
  bank.opacity = [];
  for (let i = 0; i < bank.positions.length; i += 3) {
    const { s, d } = projectOnLine(landing.points, bank.positions[i], bank.positions[i + 2]);
    const t = Math.max(0, Math.min(1, (s - bankStart) / span));
    bank.opacity.push(Math.max(0, Math.min(1, t * 18, (1 - t) * 16, (bankWidth(t) - d) / 3.3)));
  }
  frontageBanks.push(bank);
  for (let s = junctionEnd + 0.7; s < frontageEnd - 1.4; s += 0.76) {
    const drift = 0.5 + 0.5 * Math.sin(s * 0.37 + side);
    const verge = bankWidth((s - bankStart) / span);
    for (const fraction of [0.18, 0.49, 0.76]) {
      const d = 3.04 + (verge - 3.04) * fraction * (0.84 + 0.15 * Math.cos(s * 1.77 + fraction));
      if (Math.abs(s - entry) < 2.8 + d * 0.23 || (side === -1 && d < 4.2 && Math.abs(s - 320) < 1.8)) continue;
      const plant = plantAt(...vergeAt(s + fraction * 0.38, side * d, landing.points), 0.61 + drift * 0.56);
      frontageGrass.push(plant);
      if (fraction > 0.2 && Math.sin(s * 1.44 + fraction + side * 0.8) > 0.91) frontageShrubs.push(plant);
    }
  }
}
const frontageWalks = [
  onGround(stripMesh(slicePolyline(breweryWalk.points, 2.06, Infinity), 2.56, level.surfaces.path + 0.024)),
  onGround(stripMesh(plazaWalk.points, plazaWalk.width, level.surfaces.path + 0.025)),
  onGround(stripMesh(trailWay("w1409591701").points, 2.3, level.surfaces.path + 0.024)),
];

const factoryEnd = 426.3;
const factorySlabs = [];
const factoryShoulders = [];
const factoryBanks = [];
const factoryGrass = [];
const factoryShrubs = [];
const southWarehouse = level.buildings.find(({ id }) => id === "w211747265");
const telephoneFactory = level.buildings.find(({ id }) => id === "w185605331");
const fronts = frontEdges(level);
const factoryWalks = [southWarehouse, telephoneFactory].flatMap((building) => {
  const style = STYLES[STYLE_INDEX[chooseStyle(building)]];
  const walk = walkStrip(orientRing(building.outer, false), fronts.get(building.id), style.bay);
  if (!walk) return [];
  const mid = (walk.a0 + walk.a1) / 2;
  const pointAtDepth = (depth) => walk.o.map((origin, i) => origin + walk.t[i] * mid + walk.n[i] * depth);
  const points = [pointAtDepth(walk.d0), pointAtDepth(walk.d1)];
  return [{ id: building.id, points, halfWidth: (walk.a1 - walk.a0) / 2, s: projectOnLine(landing.points, ...points[1]).s }];
});
for (let s = frontageEnd; s < factoryEnd - 0.02; s += 3.67) {
  for (const side of [-1, 1]) {
    factorySlabs.push(ribbon(s + 0.008, Math.min(s + 3.662, factoryEnd), side, 0.006,
      () => slabWidth, top + 0.019, landingRoute));
  }
}
for (const side of [-1, 1]) {
  const gaps = side === -1 ? factoryWalks.flatMap(({ s }) => [s - 1.64, s + 1.64]) : [];
  const ends = [frontageEnd, ...gaps, factoryEnd];
  for (let i = 0; i < ends.length; i += 2) {
    const to = ends[i + 1];
    factoryShoulders.push(ribbon(ends[i], to, side, slabWidth - 0.018,
      (t) => slabWidth + (shoulderWidth - slabWidth) * (to === factoryEnd ? Math.min(1, (1 - t) * 16) : 1),
      top + 0.013, landingRoute));
  }
  const bankStart = frontageEnd - 3.5;
  const span = factoryEnd - bankStart;
  const bankWidth = (t, s) => shoulderWidth + 0.43 + Math.sin(Math.PI * t) ** 0.48 *
    (side === 1 ? 18.7 : 13.8) + 0.28 * Math.sin(s * 0.58);
  const bank = ribbon(bankStart, factoryEnd, side, shoulderWidth - 0.015, bankWidth, 0.024, landingRoute);
  bank.opacity = [];
  for (let i = 0; i < bank.positions.length; i += 3) {
    const { s, d } = projectOnLine(landing.points, bank.positions[i], bank.positions[i + 2]);
    const t = Math.max(0, Math.min(1, (s - bankStart) / span));
    bank.opacity.push(Math.max(0, Math.min(1, t * 17, (1 - t) * 17, (bankWidth(t, s) - d) / 4.8)));
  }
  factoryBanks.push(bank);
  for (let s = frontageEnd + 0.9; s < factoryEnd - 1.8; s += 0.74) {
    const drift = 0.5 + 0.5 * Math.cos(s * 0.39 + side);
    const width = bankWidth((s - bankStart) / span, s);
    for (const fraction of [0.13, 0.45, 0.74]) {
      const d = 3.04 + (width - 3.0) * fraction * (0.88 + 0.16 * Math.sin(s * 1.55 + fraction));
      if ((side === 1 && Math.abs(s - 380) < 2.5 && d < 4) ||
          (side === -1 && s > 366 && s < 389 && d > 6.9 && d < 11.6)) continue;
      const [x, z] = vergeAt(s + fraction * 0.31, side * d, landing.points);
      if (factoryWalks.some(({ points, halfWidth }) => projectOnLine(points, x, z).d < halfWidth + 0.40)) continue;
      const plant = plantAt(x, z, 0.60 + drift * 0.64);
      factoryGrass.push(plant);
      if (fraction > 0.35 && Math.sin(s * 1.34 + side * 0.61 + fraction) > 0.87) factoryShrubs.push(plant);
    }
  }
}

const ralphBridge = trailWay(RALPH_MCGILL_BRIDGE_ID);
const ralphLayout = bridgeLayout(level, ralphBridge);
const ralphDeck = bridgeDeck(level, ralphBridge);
const ralphSurface = { ...terrain, height: ralphDeck };
const ralphJoint = projectOnLine(landing.points, ...ralphLayout.ends[0].J).s;
const ralphSlabs = [];
for (let s = factoryEnd; s < ralphJoint - 0.02; s += 3.67) {
  for (const side of [-1, 1]) {
    ralphSlabs.push(ribbon(s + 0.008, Math.min(s + 3.662, ralphJoint), side, 0.006,
      () => slabWidth, top + 0.019, landingRoute));
  }
}
const ralphSlabSpans = [];
for (let s = 0; s < ralphLayout.total - 0.02; s += 3.67) {
  const points = densify(slicePolyline(ralphLayout.points, s + 0.008, Math.min(s + 3.662, ralphLayout.total)), 0.86);
  ralphSlabSpans.push(onGround(stripMesh(points, ralphBridge.width + 0.019, top + 0.023), ralphSurface));
}
const railPositions = [1, -1].map((side) => {
  const columns = densify(slicePolyline(ralphLayout.points, ralphLayout.span[0] - 2.20, ralphLayout.span[1] + 2.25), 1.89);
  return ribbonEdges(columns, 0, side * (ralphBridge.width / 2 - 0.045)).left.map(([x, z]) =>
    [x, ralphDeck(x, z) + top, z]);
});
const ralphBanks = [];
const ralphShoulders = [];
const ralphGrass = [];
const ralphShrubs = [];
for (const side of [-1, 1]) {
  ralphShoulders.push(ribbon(factoryEnd, ralphJoint - 0.12, side, slabWidth - 0.019,
    (t) => slabWidth + (shoulderWidth - slabWidth) * Math.min(1, (1 - t) * 8),
    top + 0.013, landingRoute));
  const start = factoryEnd - 4.2;
  const end = ralphJoint + 2;
  const length = end - start;
  const width = (t, s) => shoulderWidth + 0.36 + Math.sin(Math.PI * t) ** 0.54 *
    (side === 1 ? 14.8 : 11.4) + 0.20 * Math.cos(s * 0.41);
  const bank = ribbon(start, end, side, shoulderWidth - 0.017, width, 0.024, landingRoute);
  bank.opacity = [];
  for (let i = 0; i < bank.positions.length; i += 3) {
    const { s, d } = projectOnLine(landing.points, bank.positions[i], bank.positions[i + 2]);
    const t = Math.max(0, Math.min(1, (s - start) / length));
    bank.opacity.push(Math.max(0, Math.min(1, t * 12, (1 - t) * 9, (width(t, s) - d) / 4.5)));
  }
  ralphBanks.push(bank);
  for (let s = factoryEnd + 0.8; s < ralphJoint + 3.8; s += 0.63) {
    const drift = 0.5 + 0.5 * Math.cos(s * 0.31 + side);
    for (const offset of [3.02 + 0.67 * drift, 5.2 + 1.22 * drift, 8.2 + 1.33 * Math.sin(s)]) {
      if (side === -1 && offset < 4 && Math.abs(s - 440) < 2.6) continue;
      const p = plantAt(...vergeAt(s + offset * 0.03, side * offset, landing.points), 0.72 + drift * 0.51);
      ralphGrass.push(p);
      if (offset > 5 && Math.sin(s * 1.36 + offset + side) > 0.57) ralphShrubs.push(p);
    }
  }
}
const bridgeEnds = ralphBridge.points.map(([x, z]) => ({ point: [x, z], deck: ralphDeck(x, z) + top,
  girder: ralphDeck.raw(x, z) + top, ground: terrain.height(x, z) }));
const historicOffset = 5.25;
const historicWidth = 4.54;
const historicGround = ribbonEdges(ralphBridge.points, 0, historicOffset).left.map(([x, z]) => terrain.height(x, z));
const [railStart, railEnd] = ralphBridge.points;
const railLength = Math.hypot(railEnd[0] - railStart[0], railEnd[1] - railStart[1]);
const eastward = (railEnd[0] - railStart[0]) / railLength;
const southward = (railEnd[1] - railStart[1]) / railLength;
const ralphProps = placements.filter(ponceTrialRalphMcGillPropFilter(level)).map((prop) => {
  const dx = prop.x - railStart[0], dz = prop.z - railStart[1];
  const along = dx * eastward + dz * southward;
  const across = dz * eastward - dx * southward;
  if (along < 0 || along > railLength || Math.abs(across - historicOffset) >= historicWidth / 2) return prop;
  // The older span is scenery. Tuck any overlapping visual props outside its railing.
  const shift = historicOffset + historicWidth / 2 + 0.56 - across;
  const x = prop.x - southward * shift;
  const z = prop.z + eastward * shift;
  return { ...prop, x, y: terrain.height(x, z), z };
});
const nugrape = level.buildings.find(({ id }) => id === "w182544256");

process.stdout.write(JSON.stringify({ joints, slabs, entries, lawns, shoulders, beds, shortGrass, tallGrass,
  shrubs, trees, ropeRuns, ponce: { ring: ponce.outer, ...buildingSpan(level, ponce) },
  ford: { ring: ford.outer, ...buildingSpan(level, ford) },
  signal: { ring: signal.outer, ...buildingSpan(level, signal), slabs: signalSlabs, deckSlabs, beds: signalBeds,
    lawns: signalLawns, plants: signalPlants, eastRail, spanRails },
  south: { slabs: landingSlabs, lawns: southLawns, beds: southBeds, walks: southWalks, wallRuns, deckSeams,
    plants: southPlants, shrubs: southShrubs, gardenEdge, mill: mill.map((b) => ({ ring: b.outer, ...buildingSpan(level, b) })),
    north: { ring: north.outer, ...buildingSpan(level, north) }, northLine: { ring: northLine.outer, ...buildingSpan(level, northLine) } },
  court: { slabs: courtSlabs, lawns: courtLawns, beds: courtBeds, grasses, seedMounds,
    walk: courtWalk, bedWalls, walkRail, trees: courtTrees },
  angier: { slabs: angierSlabs, shoulders: angierShoulders, banks: angierBanks, grasses: angierGrass,
    shrubs: angierShrubs, ...sectionProps(angierProps) },
  junction: { slabs: junctionSlabs, shoulders: junctionShoulders, banks: junctionBanks, grasses: junctionGrass,
    shrubs: junctionShrubs, ...sectionProps(placements.filter(ponceTrialJunctionPropFilter(level))),
    walks: junctionWalks, gate,
    office: { ring: office.outer, ...buildingSpan(level, office) },
    commonGround: { ring: commonGround.outer, ...buildingSpan(level, commonGround) } },
  commonGround: { slabs: frontageSlabs, shoulders: frontageShoulders, banks: frontageBanks, grasses: frontageGrass,
    shrubs: frontageShrubs, ...sectionProps(placements.filter(ponceTrialCommonGroundPropFilter(level))),
    walks: frontageWalks, warehouse: { ring: commonGround.outer, ...buildingSpan(level, commonGround) },
    brewery: { ring: newRealm.outer, ...buildingSpan(level, newRealm) } },
  telephoneFactory: { slabs: factorySlabs, shoulders: factoryShoulders, banks: factoryBanks, grasses: factoryGrass,
    shrubs: factoryShrubs, ...sectionProps(placements.filter(ponceTrialTelephoneFactoryPropFilter(level))),
    warehouse: { ring: southWarehouse.outer, ...buildingSpan(level, southWarehouse),
      entrance: factoryWalks.find(({ id }) => id === southWarehouse.id)?.points[0] },
    factory: { ring: telephoneFactory.outer, ...buildingSpan(level, telephoneFactory) } },
  ralphMcGill: { slabs: ralphSlabs, shoulders: ralphShoulders, banks: ralphBanks, grasses: ralphGrass,
    shrubs: ralphShrubs, ...sectionProps(ralphProps),
    spanSlabs: ralphSlabSpans, rails: railPositions, bridgeEnds, historicOffset, historicWidth, historicGround, width: ralphBridge.width,
    factory: { ring: telephoneFactory.outer, ...buildingSpan(level, telephoneFactory) },
    nugrape: { ring: nugrape.outer, ...buildingSpan(level, nugrape) } } }));
