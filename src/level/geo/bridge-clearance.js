// The ground paths that the supports of a bridge model must keep clear (#724).
//
// A road bridge model (scripts/blender/landmarks.py) puts a bent of columns
// at each 16 m of a deck. The builder did not know the paths under the deck,
// so a column of the Freedom Parkway model was on the Eastside trail. This
// module gives the builder the paths, and gives the test the same rule.
// Pure: no rendering.

// The clear distance between a support and the edge of a path, in meters.
export const SUPPORT_MARGIN = 0.6;

const r2 = (v) => Math.round(v * 100) / 100;

function segmentDistance(x, z, a, b) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const l = dx * dx + dz * dz;
  const t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)) : 0;
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}

// The distance from (x, z) to an open line of [x, z] points.
export function lineDistance(points, x, z) {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i += 1) best = Math.min(best, segmentDistance(x, z, points[i], points[i + 1]));
  return best;
}

// The strips of the level that go under (or near) the decks of one bridge
// group. `deckIds` are the strips of the group; they are not ground paths.
// `reach` is the distance from a deck line, in meters, in which a path
// counts. Each path keeps only its points near the decks (and one point more
// at each end), so the data stays small.
export function pathsUnder(level, deckIds, reach = 30) {
  const decks = deckIds.map((id) => level.strips.find((s) => s.id === id));
  const near = (p) => decks.some((d) => lineDistance(d.points, p[0], p[1]) < reach);
  const out = [];
  for (const s of level.strips) {
    if (deckIds.includes(s.id)) continue;
    const flags = s.points.map(near);
    const first = flags.indexOf(true);
    if (first < 0) continue;
    const last = flags.lastIndexOf(true);
    const points = s.points.slice(Math.max(0, first - 1), last + 2).map(([x, z]) => [r2(x), r2(z)]);
    out.push({ id: s.id, name: s.name ?? null, kind: s.kind, highway: s.highway ?? null, halfWidth: r2(s.width / 2), points });
  }
  return out;
}

// The supports that are on a path or nearer than `margin` to its edge.
// A support is { x, z, radius } in level meters (the radius of a box support
// is the half of its diagonal).
export function supportsOnPaths(supports, paths, margin = SUPPORT_MARGIN) {
  const out = [];
  for (const s of supports) {
    for (const p of paths) {
      const distance = lineDistance(p.points, s.x, s.z);
      const clear = distance - p.halfWidth - s.radius;
      if (clear < margin) out.push({ support: s, path: p.id, distance: r2(distance), clear: r2(clear) });
    }
  }
  return out;
}
