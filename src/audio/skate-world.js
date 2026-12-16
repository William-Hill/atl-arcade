// Read the same ids as the ground sampler. The controller has already
// chosen a surface (including decks above roads), so never sample twice.
import { pointAt, projectOnLine } from "../playtest/trail-script.js";

export function skateWorld(level = {}, spectators = true) {
  const surfaces = new Map();
  const joints = new Map();
  const places = [];
  for (const { id, kind } of [...(level.strips ?? []), ...(level.areas ?? [])]) {
    if (kind === "street") surfaces.set(id, "asphalt");
    if (kind === "sidewalk") surfaces.set(id, "slabs");
    if (kind === "trail" || kind === "path") surfaces.set(id, "concrete");
    if (kind === "park") surfaces.set(id, "turf");
  }
  for (const { id } of level.skateSurfaces ?? []) surfaces.set(id, "concrete");
  for (const { id, kind, position, size } of level.objects ?? []) {
    if (kind === "ramp" || kind === "ledge" || id === "deck") surfaces.set(id, "concrete");
    if (id === "street") surfaces.set(id, "asphalt");
    if (id.startsWith("sidewalk-") || id === "plaza") {
      surfaces.set(id, "slabs");
      // dressPark draws a joint every two metres from the box's west edge.
      const left = position[0] - size[0] / 2;
      joints.set(id, (x) => Math.floor((x - left) / 2));
    }
  }
  if (spectators && level.name === "greybox-block") {
    // Balcony centres in render/park.js. Keep the voices independent.
    places.push({ x: -11, z: -9.25, radius: 22 }, { x: 8, z: 13.25, radius: 22 });
  }
  const trail = level.strips?.find(s => s.kind === "trail" && s.id === "w83291377");
  if (trail && level.spawn) {
    // scripts/freedom-spawn-geometry.mjs lays 4.5 m panels from -28 to
    // +87 m relative to spawn. Only count transverse cuts on this stretch.
    const [x, , z] = level.spawn.position;
    const origin = projectOnLine(trail.points, x, z).s;
    joints.set(trail.id, (px, pz) => {
      const s = projectOnLine(trail.points, px, pz).s - origin;
      return s >= -28 && s < 87 ? Math.floor((s + 28) / 4.5) : null;
    });
    // Birds in the verge on the east side, just north of the starting line.
    const [tx, tz] = pointAt(trail.points, origin - 5);
    places.push({ x: tx + trail.width / 2 + 2, z: tz, radius: 21 });
  }
  return {
    places,
    crowd: level.name === "greybox-block",
    surface(id) {
      if (typeof id !== "string") return "pavement";
      if (id.startsWith("skatepark:")) return "concrete";
      if (id.startsWith("junction:")) return "asphalt";
      return surfaces.get(id) ?? "pavement";
    },
    panel(id, position) {
      return position ? joints.get(id)?.(position[0], position[2]) ?? null : null;
    },
  };
}

// The skater faces (cos yaw, -sin yaw). A soft centre avoids a pan flip
// directly beneath a balcony. Return silence outside the audible radius.
export function placement(place, position, yaw = 0) {
  const dx = place.x - position[0];
  const dz = place.z - position[2];
  const d = Math.hypot(dx, dz);
  const gain = Math.max(0, 1 - d / place.radius);
  return { gain: gain * gain, pan: (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / Math.max(3, d) };
}
