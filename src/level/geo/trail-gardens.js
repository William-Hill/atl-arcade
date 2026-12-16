import { nearestWay, yawToward } from "./props.js";
import { hash32, seededRandom } from "./styles.js";
import { distanceToSegment, pointInRings } from "./geo-ground.js";
import { circleTouchesRect, footprintRect, lanesOf } from "../skate-placement.js";
import mappedBeds from "../../../levels/beltline-eastside/planting-beds.json" with { type: "json" };

// Keep the full clump clear of existing landscape artwork and skate routes.
// The imported rings are all at Ponce. Reject distant boxes before testing edges.
function gardenClearance(level) {
  const rings = mappedBeds.beds.map(({ ring }) => {
    const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]);
    return { ring, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  });
  const lanes = (level.skateObjects?.placements ?? []).flatMap(p => [footprintRect(p.feature, p), ...lanesOf(p.feature, p)]);
  return (x, z, r) => {
    const circle = { c: [x, z], r };
    if (lanes.some(rect => Math.abs(x - rect.c[0]) <= rect.hu + rect.hv + r && circleTouchesRect(rect, circle))) return false;
    for (const { ring, x0, x1, z0, z1 } of rings) {
      if (x < x0 - r || x > x1 + r || z < z0 - r || z > z1 + r) continue;
      if (pointInRings(x, z, [ring])) return false;
      let prev = ring.at(-1);
      for (const p of ring) {
        if (distanceToSegment(x, z, ...prev, ...p) <= r) return false;
        prev = p;
      }
    }
    return true;
  };
}

// Plant in drifts with breaks at paths, bridges and paved corners. All
// positions are sampled against the same terrain and obstacles as the skater.
// Only the render batch sees these low, non-solid plants.
export function* gardenClumps(level, sample) {
  const clear = gardenClearance(level);
  const open = new Set(["ground", ...level.areas.filter(a => a.kind === "park").map(a => a.id)]);
  for (const strip of level.strips) {
    if (strip.kind !== "trail" || strip.bridge) continue;
    const rand = seededRandom(hash32(strip.id + "-garden"));
    // Separate from placement so changing a flower never shifts its neighbors.
    const variation = seededRandom(hash32(strip.id + "-flowers"));
    let distance = 0;
    let next = 0.5;
    for (let i = 1; i < strip.points.length; i++) {
      const [ax, az] = strip.points[i - 1];
      const [bx, bz] = strip.points[i];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      const dx = (bx - ax) / len;
      const dz = (bz - az) / len;
      while (next < distance + len) {
        const along = next - distance;
        for (const side of [-1, 1]) {
          const drift = Math.sin(next * 0.26 + side * 1.7) + 0.6 * Math.cos(next * 0.57);
          if (drift < -0.68) continue;
          const variety = Math.floor((next + side * 5) / 12 + 5) % 3;
          for (let row = 0; row < (drift > 0.15 ? 3 : 1); row++) {
            const d = side * (strip.width / 2 + 1 + row * 1.12 + (rand() - 0.5) * 0.4);
            const t = along + rand() - 0.5;
            const x = ax + dx * t - dz * d;
            const z = az + dz * t + dx * d;
            const g = sample(x, z);
            if (!g || !open.has(g.id)) continue;
            const scale = (0.72 + rand() * 0.35) * (1 + row * 0.22);
            const r = scale * 0.78;
            if ([[r, 0], [-r, 0], [0, r], [0, -r]].some(([u, v]) => {
              const hit = sample(x + u, z + v);
              return !open.has(hit?.id) || Math.abs(hit.height - g.height) > 0.27;
            })) continue;
            const kind = row === 2 || rand() < 0.3 ? "shrub" : rand() < 0.42 ? "sedge" : "bloom" + variety + (variation() < 0.48 ? "b" : "");
            // Use the simpler flower heads beyond 14 m. Keep the taller
            // shrub silhouettes detailed for longer.
            if (!clear(x, z, r)) continue;
            yield { x, y: g.height, z, yaw: rand() * Math.PI * 2, scale, kind, lod0Distance: kind === "shrub" ? 24 : 14, drawDistance: 58 };
          }
        }
        next += 1.08 + rand() * 0.48;
      }
      distance += len;
    }
  }
}

export function trailGardens(level, sample) {
  return [...gardenClumps(level, sample)];
}

// Use existing poles within reach of the trail. The banner hangs away
// from the trail, with a face toward each direction of travel.
export function trailPoles(level, props) {
  const trail = level.strips.filter(s => s.kind === "trail");
  const kinds = new Set(["trail"]);
  const poles = [];
  for (const { x, y, z, kind } of props) {
    if (kind !== "lamp") continue;
    const way = nearestWay(trail, x, z, kinds);
    if (!way || way.d < 2 || way.d > 4.5) continue;
    if (poles.some(p => Math.hypot(x - p.x, z - p.z) < 16)) continue;
    poles.push({ x, y, z, yaw: yawToward(x - way.x, z - way.z) });
  }
  return poles;
}
