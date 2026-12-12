import { Vector3 } from "three";
import { distance } from "./foot-ik.js";

// In bind space the two axles and the inside/outside wheels sit in the
// four quadrants around each boot. Group vertices once, before skating.
export function wheelSampler(mesh) {
  const { position, skinIndex } = mesh.geometry.attributes;
  const point = new Vector3();
  const centers = [new Vector3(), new Vector3()];
  const counts = [0, 0];
  const ids = new Uint8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const bone = mesh.skeleton.bones[skinIndex.getX(i)];
    const side = bone.name.includes("Left") ? 0 : 1;
    centers[side].add(point.fromBufferAttribute(position, i));
    counts[side]++;
    ids[i] = side;
  }
  centers.forEach((center, i) => center.divideScalar(counts[i]));
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).sub(centers[ids[i]]);
    ids[i] = 4 * ids[i] + (point.x > 0 ? 2 : 0) + (point.z > 0 ? 1 : 0);
  }

  // Project along the slope normal first. Only the lowest point of each
  // wheel needs a terrain query, even on a staggered step.
  const supports = Array.from({ length: 8 }, () => new Vector3());
  const low = new Float64Array(8);
  return (ground, [x, y, z]) => {
    const floor = ground(x, z, y + 0.3);
    if (!floor) return null;
    const [nx, ny, nz] = floor.normal ?? [0, 1, 0];
    low.fill(Infinity);
    for (let i = 0; i < position.count; i++) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
      const height = point.x * nx + point.y * ny + point.z * nz;
      const id = ids[i];
      if (height < low[id]) {
        low[id] = height;
        supports[id].copy(point);
      }
    }
    const gaps = [Infinity, Infinity];
    for (const [i, p] of supports.entries()) {
      if (!Number.isFinite(low[i])) continue;
      const hit = ground(p.x, p.z, p.y + 0.3);
      const side = i < 4 ? 0 : 1;
      if (hit) gaps[side] = Math.min(gaps[side], p.y - hit.height);
    }
    return gaps;
  };
}

// How much farther down this ankle can reach before the knee locks.
export function extension({ hip, knee, ankle }) {
  const reach = (distance(hip, knee) + distance(knee, ankle)) * 0.999;
  const depth = Math.sqrt(Math.max(0, reach ** 2 - (hip[0] - ankle[0]) ** 2 - (hip[2] - ankle[2]) ** 2));
  return Math.max(0, depth - (hip[1] - ankle[1]));
}
