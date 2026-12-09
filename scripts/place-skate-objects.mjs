// Places the skate objects of a level block on real mapped features (#14).
//
//   node scripts/place-skate-objects.mjs            writes levels/beltline-eastside/skate-objects.json
//   node scripts/place-skate-objects.mjs --check    fails when the file is not the output of the rules
//
// The rules and the solver are in src/level/skate-placement.js. The mapped
// features come from the OpenStreetMap files in levels/beltline-eastside/raw/.
// Do not edit a position in the output file: change a rule or a constant and
// run this script again.

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createLevelEnv } from "../src/level/ground.js";
import { createProjection } from "../src/level/geo/projection.js";
import { levelProps } from "../src/level/geo/props.js";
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
import { PLACEMENT, RULES, placeSkateObjects } from "../src/level/skate-placement.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const DIR = "../levels/beltline-eastside/";
export const OUT = new URL(`${DIR}skate-objects.json`, import.meta.url);

// The first block of the Eastside Trail: 175 m of the trail way from the
// Ponce City Market start of the baseline ride (reports/eastside-baseline).
export const BLOCKS = [{ id: "ponce", name: "Ponce City Market to North Avenue", way: "w83291378", from: [-111, -894], meters: 175 }];

// The level as src/level/levels.js loads it, with no skate object.
export function baseLevel() {
  const level = withSkatepark(withStyleDistricts(withHistoricDistricts(withCanopy(read(`${DIR}level.json`), read(`${DIR}canopy.json`)), read(`${DIR}historic-districts.json`))), read(`${DIR}skatepark.json`), read("../assets/skate-features/features.json"));
  const access = withZone7(withEastsideZone1(withMcGruderAccess(withDobbsAccess(withInmanSouthPaving(withInmanJunction(level))))));
  // The facade rules (#318): a rule can change the bay of a storefront, and
  // thus the planters on its sidewalk. The placement reads the same props as the game.
  return withFacadeRules(withEastsideZone6(withEastsideZone5(withEastsideZone4(withEastsideZone3(withEastsideZone2(access))))), read(`${DIR}facade-rules.json`));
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

// The tags that a rule reads, for the output file.
const KEEP = /^(amenity|bicycle_parking|capacity|highway|footway|ramp|ramp:wheelchair|handrail.*|building|name|surface)$/;

export function build() {
  const level = baseLevel();
  const manifest = read("../assets/skate-features/features.json");
  const features = mappedFeatures(level);
  // A rail at a bicycle parking node stands in for the rack prop of that node.
  const claimed = new Set(features.filter((f) => RULES[0].match(f)).map((f) => f.id));
  // `reach: false`: a model must be clear of the prop, not of the reach pad of the skater (#286).
  const env = createLevelEnv(level, { placed: claimedProps(levelProps(level), claimed), reach: false });
  const blocks = BLOCKS.map((block) => {
    const { objects, skipped } = placeSkateObjects({ level, env, features, manifest, block });
    return { ...block, objects: objects.map((o) => ({ ...o, tags: Object.fromEntries(Object.entries(o.tags).filter(([key]) => KEEP.test(key))) })), skipped };
  });
  return {
    v: 1,
    note: "The output of scripts/place-skate-objects.mjs. Do not edit a position: change a rule in src/level/skate-placement.js and run the script again. `feature` is the OpenStreetMap id (n = node, w = way). `position` is [x, y, z] in level meters, `yaw` is the model turn about +y, `station` is the distance along the block, and `offset` is the distance from the trail center line.",
    source: "OpenStreetMap (ODbL 1.0), levels/beltline-eastside/raw/overpass.json and raw/street-furniture.json",
    constants: PLACEMENT,
    blocks,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const text = `${JSON.stringify(build(), null, 2)}\n`;
  if (process.argv.includes("--check")) {
    if (readFileSync(OUT, "utf8") !== text) {
      console.error("skate-objects.json is not the output of the placement rules. Run: node scripts/place-skate-objects.mjs");
      process.exit(1);
    }
    console.log("skate-objects.json is the output of the placement rules.");
  } else {
    writeFileSync(OUT, text);
    const data = JSON.parse(text);
    for (const b of data.blocks) {
      console.log(`${b.id}: ${b.objects.length} objects`);
      for (const o of b.objects) console.log(`  ${o.id}  ${o.model}  s=${o.station} d=${o.offset} ${o.side}`);
      for (const s of b.skipped) console.log(`  skipped ${s.rule}:${s.feature}  ${JSON.stringify(s.reasons)}`);
    }
  }
}
