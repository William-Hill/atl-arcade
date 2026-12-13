// The street depth map of the wet ground (#450): one R8 texture over the
// level that the pbr ground shader (pbr-ground.js) reads in rain. Each texel
// holds the distance (m) from the texel center into the street, to the
// nearest street edge. Outside a street the value is negative. The shader
// gets three things from it:
//   - the gutter: standing water near the street edge (a small depth);
//   - the wheel tracks: thin bands of water at a fixed step from the edge
//     (WHEEL_TRACKS);
//   - no water on a street where the map says "not a street".
// The low spots come from world noise in the shader, not from this map.
//
// A street strip is a chain of capsules (a ribbon with a disk at each joint,
// extrude.js stripMesh()), so the depth of a texel is the largest depth into
// the capsules of the street segments. At a crossing the cross street has
// the larger depth, so the gutter stops at the corners, as on a real street.
//
// The distance changes linearly across a straight street, so the bilinear
// filter gives a correct depth between the texels: 1 m texels give a sharp
// gutter edge. Pure: the same strips give the same map, in node and in the
// browser. The map is visual only. The physics does not read it.

// The map size: `texel` m per texel, and no side larger than `maxSide`
// texels (the texel grows on a very large level). `margin` m around the
// streets.
export const WET_MAP_GRID = { texel: 1, maxSide: 2048, margin: 4 };

// The byte encoding: depth = byte * step - offset (m). So the range is
// -offset .. 255 * step - offset (-1 m to 11.75 m). A depth over the range
// stays at the top (no wheel tracks there).
export const WET_MAP_CODE = { step: 0.05, offset: 1 };

// The wheel tracks: lanes of `lane` m from each street edge, with a track
// `track` m to each side of the lane center. So a track is at 0.85, 2.55,
// 4.25 m ... from the edge (lane / 2 apart).
export const WHEEL_TRACKS = { lane: 3.4, track: 0.85 };

// Pure: the byte of a depth (m).
export function encodeDepth(depth) {
  const v = Math.round((depth + WET_MAP_CODE.offset) / WET_MAP_CODE.step);
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

// Pure: the depth (m) of a byte.
export function decodeDepth(byte) {
  return byte * WET_MAP_CODE.step - WET_MAP_CODE.offset;
}

// Pure: the distance (m) from (px, pz) to the segment a-b.
function segmentDistance(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + dx * t - px;
  const z = az + dz * t - pz;
  return Math.sqrt(x * x + z * z);
}

// Pure: the street strips of a level (kind "street", with 2 or more points
// and a width).
export function wetStreets(strips) {
  return (strips ?? []).filter((s) => s.kind === "street" && s.points?.length >= 2 && s.width > 0);
}

// Pure: bakes the map of `strips` ({ points: [[x, z]], width }). Returns
// { data: Uint8Array, grid: { x0, z0, texel, width, height } }, or null with
// no street. Row j, column i is the texel with the center
// (x0 + (i + 0.5) * texel, z0 + (j + 0.5) * texel).
export function bakeWetMap(strips, { texel = WET_MAP_GRID.texel, maxSide = WET_MAP_GRID.maxSide, margin = WET_MAP_GRID.margin } = {}) {
  const streets = wetStreets(strips);
  if (!streets.length) return null;
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const s of streets) {
    const r = s.width / 2;
    for (const [x, z] of s.points) {
      minX = Math.min(minX, x - r);
      maxX = Math.max(maxX, x + r);
      minZ = Math.min(minZ, z - r);
      maxZ = Math.max(maxZ, z + r);
    }
  }
  minX -= margin;
  minZ -= margin;
  maxX += margin;
  maxZ += margin;
  const step = Math.max(texel, (maxX - minX) / maxSide, (maxZ - minZ) / maxSide);
  const width = Math.max(1, Math.ceil((maxX - minX) / step));
  const height = Math.max(1, Math.ceil((maxZ - minZ) / step));
  const data = new Uint8Array(width * height);
  // The depth that the outside band reaches (the bottom of the range).
  const out = WET_MAP_CODE.offset;
  for (const s of streets) {
    const r = s.width / 2;
    const reach = r + out + step;
    for (let k = 0; k < s.points.length - 1; k += 1) {
      const [ax, az] = s.points[k];
      const [bx, bz] = s.points[k + 1];
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach - minX) / step));
      const i1 = Math.min(width - 1, Math.ceil((Math.max(ax, bx) + reach - minX) / step));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - reach - minZ) / step));
      const j1 = Math.min(height - 1, Math.ceil((Math.max(az, bz) + reach - minZ) / step));
      for (let j = j0; j <= j1; j += 1) {
        const pz = minZ + (j + 0.5) * step;
        const row = j * width;
        for (let i = i0; i <= i1; i += 1) {
          const v = encodeDepth(r - segmentDistance(minX + (i + 0.5) * step, pz, ax, az, bx, bz));
          if (v > data[row + i]) data[row + i] = v;
        }
      }
    }
  }
  return { data, grid: { x0: minX, z0: minZ, texel: step, width, height } };
}

// Pure: the depth (m) at (x, z) of a baked map, with the bilinear filter of
// the GPU (for tests).
export function sampleWetMap(map, x, z) {
  const { x0, z0, texel, width, height } = map.grid;
  const u = (x - x0) / texel - 0.5;
  const v = (z - z0) / texel - 0.5;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const fu = u - i;
  const fv = v - j;
  const at = (a, b) => map.data[Math.min(height - 1, Math.max(0, b)) * width + Math.min(width - 1, Math.max(0, a))];
  const top = at(i, j) * (1 - fu) + at(i + 1, j) * fu;
  const bottom = at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu;
  return decodeDepth(top * (1 - fv) + bottom * fv);
}
