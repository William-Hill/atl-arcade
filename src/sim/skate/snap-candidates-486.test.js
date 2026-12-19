import { beforeAll, describe, expect, it } from "vitest";
import { createLevelEnv } from "../../level/ground.js";
import { LEVELS } from "../../level/levels.js";
import { nearestOnPolyline } from "../../level/splines.js";
import { GRIND } from "./constants.js";
import { heading } from "./controller.js";
import { findSnap, isSnapCandidate } from "./grind.js";
import { createSkaterEnv } from "./skater.js";

// The cost of the rail snap search on the full BeltLine Eastside (#486).
// findSnap() goes through every grindable, but only a candidate gets the
// search along its polyline: a grindable whose ground box, made larger by
// the snap radius, has the skater in it (isSnapCandidate()). This file
// puts a limit on the candidates of one query, and it compares findSnap()
// with the search as it was before #486 and with a search that has no box
// test.
//
// `SNAP_PROFILE=1 npx vitest run src/sim/skate/snap-candidates-486.test.js
// --disable-console-intercept` also prints the times of the queries.

// The limits. Measured 2026-12-19 on 163,056 approaches: 262 grindables,
// 5,799 points, a maximum of 4 candidates and 196 polyline segments for one
// query. The limits leave room for more rail data.
const MAX_CANDIDATES = 6;
const MAX_SEGMENTS = 330;

// findSnap() of `main` at 15a3891, before #486, without change.
function findSnapBefore(grindables, skater, k = GRIND) {
  const p = skater.position;
  const h = heading(skater.yaw);
  let best = null;
  for (const g of grindables) {
    if (g.box && (p[0] < g.box.minX - k.snapRadius || p[0] > g.box.maxX + k.snapRadius || p[2] < g.box.minZ - k.snapRadius || p[2] > g.box.maxZ + k.snapRadius)) continue;
    const near = nearestOnPolyline(g.points, [p[0], p[1], p[2]]);
    const dx = near.point[0] - p[0];
    const dz = near.point[2] - p[2];
    const horizontal = Math.hypot(dx, dz);
    if (horizontal > k.snapRadius) continue;
    const dy = near.point[1] - p[1];
    if (dy < -k.snapBelow || dy > k.snapAbove) continue;
    const along = h[0] * near.tangent[0] + h[1] * near.tangent[1] + h[2] * near.tangent[2];
    if (Math.abs(along) < k.minAlongDot) continue;
    const ahead = along >= 0 ? g.total - near.s : near.s;
    if (ahead < k.minAhead) continue;
    const distance = Math.hypot(horizontal, dy);
    if (!best || distance < best.distance) {
      best = { grindable: g, s: near.s, direction: along >= 0 ? 1 : -1, distance };
    }
  }
  return best;
}

// The same search with no box on any grindable: each one is a candidate.
const noBox = (grindables) => grindables.map(({ box, ...g }) => g);

// The result of a search as plain data. The numbers are compared exactly.
const plain = (snap) => (snap ? { id: snap.grindable.id, s: snap.s, direction: snap.direction, distance: snap.distance } : null);

const YAWS = [0, 1.3, 2.6, 3.9, 5.2];

// The fixed approaches. Each is { position, yaw }.
// `near`: beside each `step`-th point of each grindable, at 3 heights (a
// rolling approach, an airborne approach, and one too high), 5 headings.
function nearApproaches(grindables, step = 1) {
  const out = [];
  for (const g of grindables) {
    for (let i = 0; i < g.points.length; i += step) {
      const p = g.points[i];
      const dy = [-0.2, 0.3, 1.2][i % 3];
      for (const yaw of YAWS) out.push({ position: [p[0] + 0.5, p[1] + dy, p[2] - 0.4], yaw });
    }
  }
  return out;
}

// `edges`: on each side of each ground box, at the snap radius from the box
// and a small distance to each side of that line, in line with each end
// point of the grindable and with the box center. These are the places
// where the candidate test changes its answer.
function edgeApproaches(grindables, k = GRIND) {
  const out = [];
  const r = k.snapRadius;
  for (const g of grindables) {
    if (!g.box) continue;
    const b = g.box;
    const ends = [g.points[0], g.points[g.points.length - 1], [(b.minX + b.maxX) / 2, g.points[0][1], (b.minZ + b.maxZ) / 2]];
    for (const e of ends) {
      for (const d of [r - 1e-6, r - 1e-12, r, r + 1e-12, r + 1e-6]) {
        // The heading is along the last segment at that end, so the angle
        // rule does not hide a difference.
        const a = g.points[0];
        const c = g.points[g.points.length - 1];
        const yaw = Math.atan2(c[2] - a[2], c[0] - a[0]);
        out.push({ position: [b.minX - d, e[1] - 0.1, e[2]], yaw });
        out.push({ position: [b.maxX + d, e[1] - 0.1, e[2]], yaw });
        out.push({ position: [e[0], e[1] - 0.1, b.minZ - d], yaw });
        out.push({ position: [e[0], e[1] - 0.1, b.maxZ + d], yaw });
      }
    }
  }
  return out;
}

// `grid`: one point each `cell` m on the ground of the full level. Most of
// these are misses far from each rail.
function gridApproaches(level, env, cell) {
  const out = [];
  const b = level.bounds;
  for (let x = b.minX; x <= b.maxX; x += cell) {
    for (let z = b.minZ; z <= b.maxZ; z += cell) out.push({ position: [x, env.sampleGround(x, z)?.height ?? 0, z], yaw: 0.7 });
  }
  return out;
}

function percentile(sorted, f) {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * f))];
}

describe("the rail snap candidates on the full BeltLine Eastside (#486)", () => {
  let level;
  let env;
  let grindables;
  let approaches;

  beforeAll(async () => {
    level = await LEVELS["beltline-eastside"]();
    env = createLevelEnv(level);
    grindables = createSkaterEnv(level, env.grindables).grindables;
    approaches = [...nearApproaches(grindables), ...edgeApproaches(grindables), ...gridApproaches(level, env, 4)];
  }, 120000);

  it("gives each grindable a ground box, so no grindable is a candidate for each query", () => {
    expect(grindables.length).toBeGreaterThan(200);
    expect(grindables.filter((g) => !g.box).map((g) => g.id)).toEqual([]);
    for (const g of grindables) {
      for (const p of g.points) {
        expect(p[0] >= g.box.minX && p[0] <= g.box.maxX && p[2] >= g.box.minZ && p[2] <= g.box.maxZ).toBe(true);
      }
    }
  });

  it("keeps the candidates and the polyline segments of one query under the limit", () => {
    expect(approaches.length).toBeGreaterThan(100000);
    let maxCandidates = 0;
    let maxSegments = 0;
    for (const q of approaches) {
      let candidates = 0;
      let segments = 0;
      for (const g of grindables) {
        if (!isSnapCandidate(g, q.position)) continue;
        candidates += 1;
        segments += g.points.length - 1;
      }
      if (candidates > maxCandidates) maxCandidates = candidates;
      if (segments > maxSegments) maxSegments = segments;
    }
    expect(maxCandidates).toBeGreaterThan(0);
    expect(maxCandidates).toBeLessThanOrEqual(MAX_CANDIDATES);
    expect(maxSegments).toBeLessThanOrEqual(MAX_SEGMENTS);
  });

  it("gives the same snap as the search before #486 for each fixed approach", () => {
    let snaps = 0;
    for (const q of approaches) {
      const now = plain(findSnap(grindables, q));
      expect(now).toEqual(plain(findSnapBefore(grindables, q)));
      if (now) snaps += 1;
    }
    // The set has snaps and misses.
    expect(snaps).toBeGreaterThan(5000);
    expect(approaches.length - snaps).toBeGreaterThan(5000);
  });

  it("gives the same snap with the wider catch angle (#262)", () => {
    const k = { ...GRIND, minAlongDot: GRIND.catchAlongDot };
    for (const q of [...nearApproaches(grindables, 2), ...edgeApproaches(grindables)]) {
      expect(plain(findSnap(grindables, q, k))).toEqual(plain(findSnapBefore(grindables, q, k)));
    }
  });

  it("gives the same snap as a search with no box test: eligibility, nearest edge, direction and tie-break", () => {
    const all = noBox(grindables);
    const set = [...nearApproaches(grindables, 4), ...edgeApproaches(grindables), ...gridApproaches(level, env, 40)];
    let snaps = 0;
    for (const q of set) {
      const now = plain(findSnap(grindables, q));
      expect(now).toEqual(plain(findSnapBefore(all, q)));
      if (now) snaps += 1;
    }
    expect(snaps).toBeGreaterThan(1000);
  }, 120000);

  it.skipIf(!process.env.SNAP_PROFILE)("prints the candidate counts and the time of one query (SNAP_PROFILE=1)", () => {
    const time = (fn, list) => {
      for (let w = 0; w < 3; w += 1) for (const q of approaches) fn(list, q);
      const us = [];
      for (const q of approaches) {
        const t = performance.now();
        for (let i = 0; i < 20; i += 1) fn(list, q);
        us.push(((performance.now() - t) / 20) * 1000);
      }
      us.sort((a, b) => a - b);
      return { p50: percentile(us, 0.5), p95: percentile(us, 0.95), p99: percentile(us, 0.99), max: us[us.length - 1], mean: us.reduce((a, b) => a + b, 0) / us.length };
    };
    // The list as on `main` before #486: a level object had no box.
    const objects = new Set(level.objects.filter((o) => o.spline).map((o) => o.id));
    const before = grindables.map((g) => (objects.has(g.id) ? (({ box, ...rest }) => rest)(g) : g));
    const count = (list) => {
      const c = approaches.map((q) => list.reduce((n, g) => n + (isSnapCandidate(g, q.position) ? 1 : 0), 0)).sort((a, b) => a - b);
      return { p50: percentile(c, 0.5), p95: percentile(c, 0.95), max: c[c.length - 1], mean: c.reduce((a, b) => a + b, 0) / c.length };
    };
    const segments = (list) => approaches.reduce((max, q) => Math.max(max, list.reduce((n, g) => n + (isSnapCandidate(g, q.position) ? g.points.length - 1 : 0), 0)), 0);
    console.log({
      grindables: grindables.length,
      points: grindables.reduce((n, g) => n + g.points.length, 0),
      approaches: approaches.length,
      objectsWithNoBoxBefore: objects.size,
      candidatesBefore: count(before),
      candidatesAfter: count(grindables),
      maxSegmentsBefore: segments(before),
      maxSegmentsAfter: segments(grindables),
      microsecondsBefore: time(findSnapBefore, before),
      microsecondsAfter: time(findSnap, grindables),
    });
  }, 600000);
});
