// The skate objects of a level (#14, M1-04): the skate features of
// assets/skate-features that scripts/place-skate-objects.mjs put on real
// mapped features (levels/<level>/skate-objects.json). Pure.
//
// withSkateObjects(level, data, manifest) returns the level with
// `level.skateObjects`: { id, placements }. A placement has the form of a
// skatepark placement (skatepark.js), so the ground sampler and the render
// of the skatepark features take it as is. It also has `rule`, `kind`, and
// `source` (the OpenStreetMap id of its mapped feature).
// createLevelEnv() (ground.js) reads `level.skateObjects` for the ground of
// the objects and their grind edges.

import { featureLevelObjects } from "./skate-features.js";

export function withSkateObjects(level, data, manifest) {
  if (!data) return level;
  const placements = (data.blocks ?? []).flatMap((block) =>
    block.objects.map((o) => {
      const feature = manifest.features[o.model];
      if (!feature) throw new Error(`skate objects: no skate feature "${o.model}" (${o.id})`);
      return { id: o.id, name: o.model, file: feature.file, position: [...o.position], yaw: o.yaw, feature, rule: o.rule, kind: o.kind, source: o.feature, block: block.id };
    }),
  );
  return { ...level, skateObjects: { id: "skate-objects", placements } };
}

function box(points) {
  const b = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const [x, , z] of points) {
    b.minX = Math.min(b.minX, x);
    b.maxX = Math.max(b.maxX, x);
    b.minZ = Math.min(b.minZ, z);
    b.maxZ = Math.max(b.maxZ, z);
  }
  return b;
}

// The grind edges of the objects, as grindables for the grind system
// (src/sim/skate/grind.js). The id is `rail:object:<object id>:<edge>` for
// a bar and `ledge:object:<object id>:<edge>` for a ledge, so the combo
// names them "Rail Grind" and "Ledge Grind". `feature` is the object id and
// `source` is the OpenStreetMap id.
export function skateObjectGrindables(skateObjects) {
  const out = [];
  for (const p of skateObjects?.placements ?? []) {
    for (const o of featureLevelObjects(p.feature, p)) {
      const kind = o.edge === "rail" || o.edge === "coping" ? "rail" : "ledge";
      const points = o.spline.points;
      let total = 0;
      for (let i = 0; i < points.length - 1; i += 1) total += Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1], points[i + 1][2] - points[i][2]);
      out.push({ id: `${kind}:object:${o.id}`, kind, edge: o.edge, feature: p.id, source: p.source, radius: o.radius, points, total, box: box(points) });
    }
  }
  return out;
}

// The props with no prop at a mapped node that a skate object stands in
// for (a rail at a bicycle parking node is the rack). `claimed` is a set of
// OpenStreetMap ids ("n123").
export function claimedProps(props, claimed) {
  if (!claimed?.size) return props;
  return props.filter((p) => !(p.osm != null && claimed.has(String(p.osm).startsWith("n") ? String(p.osm) : `n${p.osm}`)));
}

// The props of a level with its skate objects in it.
export function offSkateObjects(props, skateObjects) {
  return claimedProps(props, new Set((skateObjects?.placements ?? []).filter((p) => p.source?.startsWith("n")).map((p) => p.source)));
}
