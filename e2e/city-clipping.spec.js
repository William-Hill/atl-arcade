import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import level from "../levels/beltline-eastside/level.json" with { type: "json" };
import { distanceToSegment, pointInRings } from "../src/level/geo/geo-ground.js";
import { KIT } from "../src/level/geo/facade-kit.js";
import { PROP_SOLID } from "../src/level/geo/props.js";
import { TREE_TRUNK_RADIUS, treeKindFor, treeTrunkRadius } from "../src/level/geo/trees.js";
import { BODY_REACH_PAD, SKATE } from "../src/sim/skate/constants.js";
import { CAR_MODEL_HALF_WIDTH, carBodyDistance } from "../src/sim/traffic/traffic.js";

// Issue #286: the skater mesh went into the tree trunks, the lamps, the
// parked cars and the building walls on the city level. Here each skater
// skates head on into a tree, a lamp, a parked car (its side) and a
// building wall near the spawn. At rest against it, no vertex of the
// skinned mesh is inside the rendered shape:
// - a tree: its trunk radius (TREE_TRUNK_RADIUS, the larger of the two tiers,
//   in the trunk band; the root flare and the branches are not in the check);
// - a lamp: the kit pole, 0.158 m (scripts/collider-fit.mjs);
// - a parked car: the model box with the mirrors (CAR_MODEL_HALF_WIDTH);
// - a wall: the footprint and the facade relief (the piers, 0.16 m).
// She also stops on the selected target, not short of it on another solid:
// her end is the body radius off its collider (GAP_TOLERANCE).
// Since #692 a tree and a lamp are glance obstacles: she does not stop at
// them, she goes off along the side. For these two the checks are at the
// frame where she is nearest to the prop: there she is the body radius off
// its collider, and no vertex is inside the shape (#519).
// The screenshots are in reports/city-clipping-286 (the high tier).
const SHOTS = process.env.CLIP_SHOTS ?? "reports/city-clipping-286";
const LAMP_POLE = 0.158;
const RELIEF = Math.max(KIT.pier.out, KIT.sill.out);
const BAND = [0.1, 1.9]; // m over the base of the shape: the body, over the roots.
const RUN = 7; // m from the start to the target face.
const GAP_TOLERANCE = 0.08; // m, the stop of the ring probes around the body radius.
const GLANCE = new Set(["tree", "lamp"]);
const SCRIPT = [
  { frames: 50, input: { push: true } },
  { frames: 130, input: {} },
];

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

// The building walls near the spawn: each one an edge of 6 m or more, with
// its outward normal.
function wallsNear(x, z, r) {
  const out = [];
  for (const b of level.buildings) {
    const ring = b.outer;
    for (let i = 0; i < ring.length; i += 1) {
      const a = ring[i];
      const c = ring[(i + 1) % ring.length];
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len < 6) continue;
      const m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
      if (Math.hypot(m[0] - x, m[1] - z) > r) continue;
      let n = [-(c[1] - a[1]) / len, (c[0] - a[0]) / len];
      if (pointInRings(m[0] + n[0] * 0.5, m[1] + n[1] * 0.5, [b.outer, ...(b.holes ?? [])])) n = [-n[0], -n[1]];
      out.push({ id: b.id, rings: [b.outer, ...(b.holes ?? [])], m, n });
    }
  }
  return out;
}

// The distance (m) from the skater position to the collider of the target
// in her ground (src/level/ground.js, carGroundSampler).
function gapToCollider(target, [x, , z]) {
  if (target.kind === "tree") return Math.hypot(x - target.x, z - target.z) - treeTrunkRadius(target.prop) - BODY_REACH_PAD;
  if (target.kind === "lamp") return Math.hypot(x - target.x, z - target.z) - PROP_SOLID.lamp.r - BODY_REACH_PAD;
  if (target.kind === "car") return carBodyDistance(target.car, x, z, CAR_MODEL_HALF_WIDTH[target.car.kind]) - BODY_REACH_PAD;
  let edge = Infinity;
  for (const ring of target.rings) for (let i = 0; i < ring.length; i += 1) edge = Math.min(edge, distanceToSegment(x, z, ring[i][0], ring[i][1], ring[(i + 1) % ring.length][0], ring[(i + 1) % ring.length][1]));
  return edge - BODY_REACH_PAD - RELIEF;
}

// The depth (m) of the deepest mesh vertex inside the rendered shape, 0 when
// none is inside.
function depthInside(target, points) {
  let worst = 0;
  for (const [x, y, z] of points) {
    const h = y - target.base;
    if (h < BAND[0] || h > BAND[1]) continue;
    let d = 0;
    if (target.kind === "tree" || target.kind === "lamp") d = target.r - Math.hypot(x - target.x, z - target.z);
    else if (target.kind === "car") {
      // Outside the box: minus the gap. Inside: a fixed 0.02 m.
      const gap = carBodyDistance(target.car, x, z, CAR_MODEL_HALF_WIDTH[target.car.kind]);
      d = gap > 0 ? -gap : 0.02;
    }
    else {
      const inside = pointInRings(x, z, target.rings);
      let edge = Infinity;
      for (const ring of target.rings) for (let i = 0; i < ring.length; i += 1) edge = Math.min(edge, distanceToSegment(x, z, ring[i][0], ring[i][1], ring[(i + 1) % ring.length][0], ring[(i + 1) % ring.length][1]));
      d = inside ? edge + RELIEF : RELIEF - edge;
    }
    worst = Math.max(worst, d);
  }
  return worst;
}

for (const skater of ["nia", "marcus"]) {
  test(`${skater} glances off a tree and a lamp, and stops against a parked car and a wall, with no mesh inside them (#286)`, async ({ page }) => {
    test.setTimeout(1500000);
    mkdirSync(SHOTS, { recursive: true });
    const errors = collectErrors(page);
    await page.goto(`/?level=beltline-eastside&mute=1&view=fixed&quality=high&time=13&weather=clear&traffic=0&npcs=0&skater=${skater}`, { waitUntil: "commit", timeout: 300000 });
    await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5 && window.__atl.skaterModel.bodyPoints(), null, { timeout: 600000, polling: 1000 });

    const [sx, , sz] = level.spawn.position;
    // Candidates near the spawn; the page picks the first one with a clear,
    // flat run-up.
    const found = await page.evaluate(
      ({ sx, sz, walls, run }) => {
        const a = window.__atl;
        const props = a.level.propsNear(sx, sz, 260);
        const g = (x, z) => a.level.sample(x, z);
        // A clear run-up: flat ground from the start to `stop` m short of the target point.
        const clear = (tx, tz, dx, dz, reach) => {
          const x0 = tx + dx * (reach + run);
          const z0 = tz + dz * (reach + run);
          const s0 = g(x0, z0);
          if (!s0) return null;
          for (let d = reach + 0.05; d <= reach + run + 1; d += 0.25) {
            const s = g(tx + dx * d, tz + dz * d);
            if (!s || Math.abs(s.height - s0.height) > 0.12 || /^(prop:|car:|edge)/.test(s.id)) return null;
          }
          return { position: [x0, s0.height, z0], yaw: Math.atan2(dz, -dx) };
        };
        const dirs = Array.from({ length: 16 }, (_, i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)]);
        const pick = {};
        for (const kind of ["tree", "lamp"]) {
          for (const p of props.filter((q) => (kind === "lamp" ? q.kind === "lamp" : q.kind === "tree_round" || q.kind === "tree_tall"))) {
            for (const [dx, dz] of dirs) {
              const c = clear(p.x, p.z, dx, dz, kind === "tree" ? 2.2 : 0.8);
              if (c) {
                pick[kind] = { prop: p, ...c, dir: [dx, dz] };
                break;
              }
            }
            if (pick[kind]) break;
          }
        }
        for (const car of a.cars.parkedList) {
          if (Math.hypot(car.x - sx, car.z - sz) > 260) continue;
          const fx = Math.cos(car.yaw);
          const fz = -Math.sin(car.yaw);
          for (const k of [1, -1]) {
            const c = clear(car.x, car.z, -fz * k, fx * k, 1.9);
            if (c) {
              pick.car = { car, ...c, dir: [-fz * k, fx * k] };
              break;
            }
          }
          if (pick.car) break;
        }
        for (const w of walls) {
          const c = clear(w.m[0], w.m[1], w.n[0], w.n[1], 0.9);
          if (c) {
            pick.wall = { wall: w, ...c, dir: w.n };
            break;
          }
        }
        return pick;
      },
      { sx, sz, walls: wallsNear(sx, sz, 260), run: RUN },
    );
    expect(Object.keys(found).sort()).toEqual(["car", "lamp", "tree", "wall"]);

    const results = {};
    for (const kind of ["tree", "lamp", "car", "wall"]) {
      const f = found[kind];
      const target =
        kind === "tree"
          ? { kind, prop: f.prop, x: f.prop.x, z: f.prop.z, base: f.prop.y, r: TREE_TRUNK_RADIUS[treeKindFor(f.prop).split(":")[1]][Number(treeKindFor(f.prop).split(":")[2])] * f.prop.scale }
          : kind === "lamp"
            ? { kind, x: f.prop.x, z: f.prop.z, base: f.prop.y, r: LAMP_POLE }
            : kind === "car"
              ? { kind, car: f.car, base: f.car.y }
              : { kind, rings: f.wall.rings, base: f.position[1] };
      const out = await page.evaluate(
        async ({ f, script, center }) => {
          const a = window.__atl;
          // The nearest frame to a glance prop: the position and the mesh.
          let near = null;
          let running = Boolean(center);
          const watch = () => {
            if (!running) return;
            const [px, , pz] = a.skater.position;
            const d = Math.hypot(px - center[0], pz - center[1]);
            if (!near || d < near.d) near = { d, position: [...a.skater.position], points: a.skaterModel.bodyPoints(1) };
            requestAnimationFrame(watch);
          };
          if (running) requestAnimationFrame(watch);
          const end = await a.runScript(script, { position: f.position, yaw: f.yaw });
          running = false;
          const [x, y, z] = end.position;
          // A camera to the side of the contact, at chest height.
          const [dx, dz] = f.dir;
          a.setFixedCamera(x - dx * 1.2 + dz * 3.6, y + 1.3, z - dz * 1.2 - dx * 3.6, x - dx * 0.6, y + 0.9, z - dz * 0.6);
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          return { end: { position: end.position, speed: end.speed, bonked: end.bonked, state: end.state }, points: a.skaterModel.bodyPoints(1), near };
        },
        { f, script: SCRIPT, center: GLANCE.has(kind) ? [f.prop.x, f.prop.z] : null },
      );
      await page.screenshot({ path: `${SHOTS}/${skater}-${kind}.png`, timeout: 300000 });
      const glance = GLANCE.has(kind);
      expect(!glance || out.near, `${kind}: no frame of the ride was read`).toBeTruthy();
      const depth = depthInside(target, glance ? out.near.points : out.points);
      const gap = gapToCollider(target, glance ? out.near.position : out.end.position);
      results[kind] = { glance, depth: Math.round(depth * 1000) / 1000, gap: Math.round(gap * 1000) / 1000, end: out.end, start: f.position, yaw: f.yaw, target: kind === "car" ? f.car : kind === "wall" ? f.wall.id : f.prop };
    }
    writeFileSync(`${SHOTS}/${skater}.json`, JSON.stringify(results, null, 2));
    for (const kind of Object.keys(results)) {
      // She came to rest on the selected target: the body radius off its
      // collider, not short of it on another solid.
      // A glance prop does not stop her and gives no bonk (#692).
      if (results[kind].glance) expect(results[kind].end.bonked, kind).toBe(false);
      else expect(results[kind].end.speed, kind).toBeLessThan(1);
      expect(Math.abs(results[kind].gap - SKATE.bodyRadius), `${kind} gap: ${JSON.stringify(results[kind])}`).toBeLessThanOrEqual(GAP_TOLERANCE);
      // No mesh vertex inside the rendered shape.
      expect(results[kind].depth, `${kind}: ${JSON.stringify(results[kind])}`).toBeLessThanOrEqual(0.01);
    }
    expect(errors, `page errors: ${errors.join(" | ")}`).toEqual([]);
  });
}
