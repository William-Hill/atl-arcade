// Ground sampler for a level. Pure. Given (x, z) it returns the highest
// walkable surface under that column: { height, normal, id }, or null when
// nothing is there. Boxes of every kind count (a building top is a surface
// too; the controller treats a rise above its step limit as a wall). Rails
// never count, because the skater rides them through the grind system.

import { rampSurface } from "./ramp.js";
import { createGeoGroundSampler, GEO_CELL, wallSkin } from "./geo/geo-ground.js";
import { BODY_REACH_PAD } from "../sim/skate/constants.js";
import { KIT } from "./geo/facade-kit.js";
import { levelProps, propObstacles } from "./geo/props.js";
import { benchLedges, curbLedges } from "./geo/grindables.js";
import { clipGrindables, edgeFence, withEdgeFence } from "./edge-fence.js";
import { offPad, skateparkGrindables, withSkateparkGround } from "./skatepark.js";
import { offSkateObjects, skateObjectGrindables } from "./skate-objects.js";

export function createGroundSampler(level) {
  const boxes = level.objects.filter((o) => o.size && o.kind !== "rail");
  // Rotation about the vertical axis, shared with the Rapier boxes (#19).
  const axes = new Map(boxes.filter((o) => o.angleY).map((o) => [o, [Math.cos(o.angleY), Math.sin(o.angleY)]]));
  const ramps = level.objects.filter((o) => o.kind === "ramp");

  return function sampleGround(x, z) {
    let best = null;
    for (const o of boxes) {
      const [cx, cy, cz] = o.position;
      const [sx, sy, sz] = o.size;
      let dx = x - cx, dz = z - cz;
      if (o.angleY) {
        const [c, s] = axes.get(o);
        [dx, dz] = [c * dx - s * dz, s * dx + c * dz];
      }
      if (Math.abs(dx) > sx / 2 || Math.abs(dz) > sz / 2) continue;
      const height = cy + sy / 2;
      if (!best || height > best.height) best = { height, normal: [0, 1, 0], id: o.id };
    }
    for (const r of ramps) {
      const s = rampSurface(r, x, z);
      if (s && (!best || s.height >= best.height)) best = { height: s.height, normal: s.normal, id: r.id };
    }
    return best;
  };
}

// The props that the skater meets head on: their colliders take the reach pad.
export const REACH_PROPS = new Set(["prop:tree_round", "prop:tree_tall", "prop:lamp"]);

// Everything the skate controller needs from a level: the ground sampler,
// the bounds, the spawn point for an out-of-bounds respawn, and on a
// geodata level the grindables of the sidewalks (benches and curbs, for
// createSkaterEnv()).
// A geodata level (format "geo-level/1") uses the polygon and strip sampler,
// with the street props as solid obstacles. `props` lists the placements
// for the render. `{ props: false }` leaves the props out (the M1-03 level).
// `placed`: the props, made before by levelProps(level) (in a worker, #98).
// `propSeed`: the prop seed when the props are made here (src/sim/seed.js,
// #485). 0 is the shipped placement.
// A geodata level also gets the edge fence (edge-fence.js, #229): a wall a
// short distance inside the bounds, so the skater cannot ride off the level.
// `fence` is the fence rectangle for the render and the HUD, or null, and
// `sampleGroundNoFence` is the ground with no fence (for the fence render).
// The greybox has its own barriers at each edge.
// A level with a skatepark (`level.skatepark`, skatepark.js withSkatepark(),
// #222) has the ramps and ledge tops in its ground, the rails, ledges and
// copings in its grindables, and no prop on the pad.
// A level with skate objects (`level.skateObjects`, skate-objects.js, #14)
// has their tops and ramp faces in its ground and their edges in its
// grindables. A rail at a mapped bicycle parking node is the rack: the rack
// prop of that node is not in the props.
export function createLevelEnv(level, { props = true, placed: made = null, reach = true, propSeed = 0, surfaceIndex = null } = {}) {
  const geo = typeof level.format === "string" && level.format.startsWith("geo-level/");
  if (!geo) return { sampleGround: createGroundSampler(level), bounds: level.bounds, spawn: level.spawn, props: [], grindables: [], fence: null };
  const placed = offSkateObjects(offPad(props ? (made ?? levelProps(level, { seed: propSeed })) : [], level.skatepark), level.skateObjects);
  // The skater mesh reaches past the body radius (#286): the trees and the
  // lamps are wider by the reach pad, and each building wall has a skin of
  // the pad and the facade relief (the piers and the sills). `reach: false`
  // gives the colliders with no pad: the placement of the skate objects
  // (#14) tests the footprint of a model, not the skater, against the props.
  const pad = reach ? BODY_REACH_PAD : 0;
  const obstacles = propObstacles(placed.filter((p) => !p.roof)).map((o) => (pad && REACH_PROPS.has(o.id) ? { ...o, r: o.r + pad } : o));
  const skin = reach ? wallSkin(level, pad + Math.max(KIT.pier.out, KIT.sill.out)) : [];
  const ground = withSkateparkGround(withSkateparkGround(createGeoGroundSampler(level, GEO_CELL, { obstacles: [...obstacles, ...skin], surfaceIndex }), level.skatepark), level.skateObjects);
  const fence = edgeFence(level.bounds);
  const sampleGround = withEdgeFence(ground, fence);
  // The skate features (#136): the OSM benches and the curbs are ledges.
  const streetIds = new Set((level.strips ?? []).filter((s) => s.kind === "street").map((s) => s.id));
  const isStreet = (x, z) => {
    const id = ground(x, z)?.id;
    return streetIds.has(id) || Boolean(id?.startsWith("junction:"));
  };
  // A grind does not sample the ground, so the ledges stop before the fence.
  const grindables = clipGrindables([...benchLedges(level, placed), ...curbLedges(level, isStreet), ...skateparkGrindables(level.skatepark), ...skateObjectGrindables(level.skateObjects)], fence);
  return { sampleGround, sampleGroundNoFence: ground, bounds: level.bounds, spawn: level.spawn, props: placed, grindables, fence };
}
