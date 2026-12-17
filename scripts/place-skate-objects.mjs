// Places the skate objects of a level block on real mapped features (#14).
//
//   node scripts/place-skate-objects.mjs            writes levels/beltline-eastside/skate-objects.json
//                                                   levels/beltline-eastside/skate-objects.sample.json
//                                                   and levels/beltline-eastside/planting-beds.json
//   node scripts/place-skate-objects.mjs --check    fails when a file is not the output of the rules,
//                                                   when an object is in a planting bed, or when a
//                                                   block has fewer objects than its `least` counts
//
// The rules and the solver are in src/level/skate-placement.js. The mapped
// features come from the OpenStreetMap files in levels/beltline-eastside/raw/.
// The planting beds (#518) come from the source of the trail art,
// scripts/ponce-trial-geometry.mjs: the solver keeps each object and its
// lanes out of them.
// Do not edit a position in the output file: change a rule or a constant and
// run this script again.

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import polygonClipping from "polygon-clipping";
import { REACH_PROPS, createLevelEnv } from "../src/level/ground.js";
import { BODY_REACH_PAD } from "../src/sim/skate/constants.js";
import { createProjection } from "../src/level/geo/projection.js";
import { levelProps, propObstacles } from "../src/level/geo/props.js";
import { withCanopy } from "../src/level/levels.js";
import { withSkatepark } from "../src/level/skatepark.js";
import { withHistoricDistricts } from "../src/level/geo/historic-districts.js";
import { withStyleDistricts } from "../src/level/geo/styles.js";
import { withFacadeRules } from "../src/level/geo/facade-rules.js";
import { withInmanJunction } from "../src/level/geo/inman-junction.js";
import { withInmanSouthPaving } from "../src/level/geo/inman-south-paving.js";
import { withDobbsAccess } from "../src/level/geo/dobbs-access.js";
import { withMcGruderAccess } from "../src/level/geo/mcgruder-access.js";
import { withEastsideZone1 } from "../src/level/geo/eastside-zone-1.js";
import { withZone7 } from "../src/level/geo/zone7.js";
import { withEastsideZone2 } from "../src/level/geo/eastside-zone-2.js";
import { withEastsideZone3 } from "../src/level/geo/zone3/park.js";
import { withEastsideZone4 } from "../src/level/geo/zone4/streets.js";
import { withEastsideZone5 } from "../src/level/geo/eastside-zone-5.js";
import { withEastsideZone6 } from "../src/level/geo/eastside-zone-6.js";
import { claimedProps } from "../src/level/skate-objects.js";
import { PLACEMENT, RULES, footprintRect, placeSkateObjects, ringTouchesRect } from "../src/level/skate-placement.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const DIR = "../levels/beltline-eastside/";
export const OUT = new URL(`${DIR}skate-objects.json`, import.meta.url);
export const SAMPLE_OUT = new URL(`${DIR}skate-objects.sample.json`, import.meta.url);
export const BEDS_OUT = new URL(`${DIR}planting-beds.json`, import.meta.url);

// The first block of the Eastside Trail: 175 m of the trail way from the
// Ponce City Market start of the baseline ride (reports/eastside-baseline).
// `least` is the smallest count of grindable objects (rails and ledges) and
// of ramps that the block must have (#14, #518). `--check` fails under it.
export const BLOCKS = [{ id: "ponce", name: "Ponce City Market to North Avenue", way: "w83291378", from: [-111, -894], meters: 175, least: { grindable: 6, ramp: 1 } }];

// The level as src/level/levels.js loads it, with no skate object.
export function baseLevel({ sample = false } = {}) {
  const level = withSkatepark(withStyleDistricts(withHistoricDistricts(withCanopy(read(`${DIR}level.json`), read(`${DIR}canopy.json`)), read(`${DIR}historic-districts.json`))), read(`${DIR}skatepark.json`), read("../assets/skate-features/features.json"));
  const access = withZone7(withEastsideZone1(withMcGruderAccess(withDobbsAccess(withInmanSouthPaving(withInmanJunction(level))))));
  // The facade rules (#318): a rule can change the bay of a storefront, and
  // thus the planters on its sidewalk. The placement reads the same props as the game.
  const rules = read(`${DIR}${sample ? "facade-rules.sample.json" : "facade-rules.json"}`);
  return withFacadeRules(withEastsideZone6(withEastsideZone5(withEastsideZone4(withEastsideZone3(withEastsideZone2(access))))), rules);
}

// The mapped features of the raw OpenStreetMap files, in level meters.
export function mappedFeatures(level) {
  const project = createProjection(level.origin);
  const local = (lat, lon) => project.toLocal(lat, lon).map((v) => Math.round(v * 100) / 100);
  const widths = new Map((level.strips ?? []).map((s) => [s.id, s.width]));
  const out = [];
  for (const e of read(`${DIR}raw/street-furniture.json`).elements) if (e.type === "node" && e.tags) out.push({ id: `n${e.id}`, tags: e.tags, points: [local(e.lat, e.lon)], closed: false });
  for (const e of read(`${DIR}raw/overpass.json`).elements) {
    if (e.type !== "way" || !e.tags || !e.geometry) continue;
    const points = e.geometry.map((g) => local(g.lat, g.lon));
    const closed = points.length > 3 && points[0][0] === points[points.length - 1][0] && points[0][1] === points[points.length - 1][1];
    const id = `w${e.id}`;
    out.push({ id, tags: e.tags, points: closed ? points.slice(0, -1) : points, closed, ...(widths.has(id) ? { width: widths.get(id) } : {}) });
  }
  return out;
}

// The outline of a flat mesh { positions, indices } as a ring [[x, z]]: the
// union of its triangles. The draped meshes have T joints, so the edges
// alone do not give a ring.
export function meshOutline(mesh) {
  const at = (i) => [Math.round(mesh.positions[i * 3] * 1000) / 1000, Math.round(mesh.positions[i * 3 + 2] * 1000) / 1000];
  const triangles = [];
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const [p, q, r] = [at(mesh.indices[t]), at(mesh.indices[t + 1]), at(mesh.indices[t + 2])];
    if (Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) > 1e-6) triangles.push([[p, q, r, p]]);
  }
  const parts = polygonClipping.union(...triangles);
  // A sliver hole or a loose sliver can stay from the rounding: the outline is the largest outer ring.
  const area = (ring) => Math.abs(ring.reduce((sum, [x, z], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * z, 0)) / 2;
  const outer = parts.map((poly) => poly[0].slice(0, -1)).sort((u, v) => area(v) - area(u))[0];
  if (parts.length > 1 && area(parts.map((poly) => poly[0]).sort((u, v) => area(v) - area(u))[1]) > 0.01) throw new Error("planting beds: a bed mesh has more than one part");
  const points = outer.map((p) => p.map((v) => Math.round(v * 100) / 100));
  // No point on the straight line between the points before and after it.
  return points.filter((p, i) => {
    const a = points[(i + points.length - 1) % points.length];
    const b = points[(i + 1) % points.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return len < 1e-6 || Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / len > 0.005;
  });
}

// The planting beds of the trail art, from the script that feeds the art
// bake (scripts/blender/ponce-trail.py draws its `beds` lists as mulch with
// sedge, meadow grass and shrubs on them). The art GLB has no collider, so
// the ground of the level does not show a bed: this file is the keep-out
// input of the solver.
export function plantingBeds() {
  const art = JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL("./ponce-trial-geometry.mjs", import.meta.url))], { maxBuffer: 256 * 1024 * 1024 }));
  const groups = { trail: art.beds, signal: art.signal.beds, south: art.south.beds, court: art.court.beds };
  return {
    v: 1,
    note: "The output of scripts/place-skate-objects.mjs. Do not edit a ring. Each ring is the outline [[x, z]] in level meters of one planting bed (mulch with sedge, meadow grass or shrubs) of the trail art. The skate object placement keeps each object and its lanes out of these rings (#518).",
    source: "scripts/ponce-trial-geometry.mjs (`beds`, `signal.beds`, `south.beds`, `court.beds`), the input of scripts/blender/ponce-trail.py for assets/landmarks/ponce-trial/ponce-trail.glb",
    beds: Object.entries(groups).flatMap(([group, meshes]) => meshes.map((mesh, i) => ({ id: `ponce-trail:${group}:${i + 1}`, kind: "planting bed", ring: meshOutline(mesh) }))),
  };
}

// The tags that a rule reads, for the output file.
const KEEP = /^(amenity|bicycle_parking|capacity|highway|footway|ramp|ramp:wheelchair|handrail.*|building|name|surface)$/;

export function build(beds = plantingBeds(), options) {
  const level = baseLevel(options);
  const manifest = read("../assets/skate-features/features.json");
  const features = mappedFeatures(level);
  // A rail at a bicycle parking node stands in for the rack prop of that node.
  const claimed = new Set(features.filter((f) => RULES.find((r) => r.id === "rack-rail").match(f)).map((f) => f.id));
  // `reach: false`: a model must be clear of the prop, not of the reach pad of the skater (#286).
  const env = createLevelEnv(level, { placed: claimedProps(levelProps(level), claimed), reach: false });
  // The colliders of the props, as circles: a thin trunk can stand between
  // two ground samples. In the game the trees and the lamps are wider by the
  // reach pad of the skater (#286), so a lane is clear of them by the pad.
  const obstacles = propObstacles(env.props.filter((p) => !p.roof)).map(({ id, c, r }) => ({ c, r, pad: REACH_PROPS.has(id) ? BODY_REACH_PAD : 0 }));
  const blocks = BLOCKS.map((block) => {
    const { objects, skipped } = placeSkateObjects({ level, env, features, manifest, block, keepOut: beds.beds, obstacles });
    return { ...block, objects: objects.map((o) => ({ ...o, tags: Object.fromEntries(Object.entries(o.tags).filter(([key]) => KEEP.test(key))) })), skipped };
  });
  return {
    v: 1,
    note: "The output of scripts/place-skate-objects.mjs. Do not edit a position: change a rule in src/level/skate-placement.js and run the script again. `feature` is the OpenStreetMap id (n = node, w = way). `position` is [x, y, z] in level meters, `yaw` is the model turn about +y, `station` is the distance along the block, and `offset` is the distance from the trail center line.",
    source: "OpenStreetMap (ODbL 1.0), levels/beltline-eastside/raw/overpass.json and raw/street-furniture.json. Keep-out: levels/beltline-eastside/planting-beds.json",
    constants: PLACEMENT,
    blocks,
  };
}

// The faults of the output that `--check` and the tests look for: a block
// under its `least` counts, and an object that stands in a planting bed.
export function faults(data, beds, manifest = read("../assets/skate-features/features.json")) {
  const out = [];
  for (const block of data.blocks) {
    const grindable = block.objects.filter((o) => o.kind === "rail" || o.kind === "ledge").length;
    const ramp = block.objects.filter((o) => o.kind === "ramp").length;
    const least = block.least ?? {};
    if (grindable < (least.grindable ?? 0)) out.push(`block ${block.id} has ${grindable} grindable objects; the minimum is ${least.grindable}`);
    if (ramp < (least.ramp ?? 0)) out.push(`block ${block.id} has ${ramp} ramps; the minimum is ${least.ramp}`);
    for (const o of block.objects) {
      const rect = footprintRect(manifest.features[o.model], o);
      const bed = beds.beds.find((b) => ringTouchesRect(b.ring, rect));
      if (bed) out.push(`${o.id} stands in the planting bed ${bed.id}`);
    }
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const beds = plantingBeds();
  const bedsText = `${JSON.stringify(beds)}\n`;
  const data = build(beds);
  const sample = build(beds, { sample: true });
  const text = `${JSON.stringify(data, null, 2)}\n`;
  const sampleText = `${JSON.stringify(sample, null, 2)}\n`;
  const found = [...faults(data, beds), ...faults(sample, beds).map(f => `sample: ${f}`)];

  if (process.argv.includes("--check")) {
    if (readFileSync(BEDS_OUT, "utf8") !== bedsText) found.push("planting-beds.json is not the output of scripts/ponce-trial-geometry.mjs. Run: node scripts/place-skate-objects.mjs");
    if (readFileSync(OUT, "utf8") !== text) found.push("skate-objects.json is not the output of the placement rules. Run: node scripts/place-skate-objects.mjs");
    if (readFileSync(SAMPLE_OUT, "utf8") !== sampleText) found.push("skate-objects.sample.json is stale. Run: node scripts/place-skate-objects.mjs");
    for (const f of found) console.error(f);
    if (found.length) process.exit(1);
    console.log("Live and sample skate objects and planting-beds.json are the output of the placement rules. Each block has its minimum counts, and no object stands in a planting bed.");
  } else {
    writeFileSync(BEDS_OUT, bedsText);
    writeFileSync(OUT, text);
    writeFileSync(SAMPLE_OUT, sampleText);
    console.log(`${beds.beds.length} planting beds`);
    for (const b of data.blocks) {
      console.log(`${b.id}: ${b.objects.length} objects`);
      for (const o of b.objects) console.log(`  ${o.id}  ${o.model}  s=${o.station} d=${o.offset} ${o.side}`);
      for (const s of b.skipped) console.log(`  skipped ${s.rule}:${s.feature}  ${JSON.stringify(s.reasons)}`);
    }
    for (const f of found) console.error(f);
    if (found.length) process.exit(1);
  }
}
