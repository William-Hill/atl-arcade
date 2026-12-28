import { BufferGeometry, Float32BufferAttribute, Matrix4 } from "three";
import { decalGaps, triangleGrid, worldTriangles } from "./overlay-depth.js";

// The last strip crosses the straight outer edge of the cast sidewalk.
// Split there so its exposed ends retain their original road clearance.
// Both meshes in irwin-krog use world coordinates with identity transforms.
export function fitKrogPaint(art) {
  const bars = art.getObjectByName("Trail_Z7_crossing_bars");
  const walk = art.getObjectByName("Trail_Z7_cast_sidewalk");
  const identity = new Matrix4();
  if (!bars?.isMesh || !walk?.isMesh || !bars.matrixWorld.equals(identity) || !walk.matrixWorld.equals(identity)) return;
  // Identify the measured edge by its endpoints, independent of Draco ordering.
  const pavement = worldTriangles(walk);
  const edge = [];
  for (let i = 0; i < pavement.length; i += 3) {
    const x = pavement[i], z = pavement[i + 2];
    if (Math.hypot(x + 96.6763, z - 808.821) < 0.001) edge[0] = [x, z];
    if (Math.hypot(x + 98.8159, z - 808.5458) < 0.001) edge[1] = [x, z];
  }
  if (!edge[0] || !edge[1]) return;
  const [[ax, az], [bx, bz]] = edge;
  const side = ([x, , z]) => az + (x - ax) * (bz - az) / (bx - ax) - z;
  const grid = triangleGrid([pavement]);
  const soup = worldTriangles(bars);
  const buried = new Set();
  for (let i = 0; i < soup.length; i += 9) {
    if (soup[i] < -97.25 || soup[i] > -96.7 || soup[i + 2] < 806.5 || soup[i + 2] > 808.9) continue;
    const [gap] = decalGaps(soup.subarray(i, i + 9), grid);
    if (gap < -0.007 && gap > -0.0073) buried.add(i / 3);
  }
  if (buried.size !== 6) return;

  // Interpolate UVs, colours and normals at each cut along with position.
  const { attributes, index } = bars.geometry;
  const keys = ["position", ...Object.keys(attributes).filter(k => k !== "position")];
  const output = keys.map(() => []);
  function vertex(i) {
    const id = index ? index.getX(i) : i;
    return keys.flatMap(k => Array.from({ length: attributes[k].itemSize }, (_, c) => attributes[k].getComponent(id, c)));
  }
  function emit(points, lift) {
    for (const point of points) {
      const lifted = point.slice();
      lifted[1] += lift;
      let offset = 0;
      keys.forEach((key, k) => {
        const end = offset + attributes[key].itemSize;
        output[k].push(...lifted.slice(offset, end));
        offset = end;
      });
    }
  }
  for (let i = 0; i < soup.length / 3; i += 3) {
    const tri = [vertex(i), vertex(i + 1), vertex(i + 2)];
    if (!buried.has(i)) {
      emit(tri, 0);
      continue;
    }
    const inside = [], outside = [];
    for (let j = 0; j < 3; j++) {
      const a = tri[j], b = tri[(j + 1) % 3];
      const da = side(a), db = side(b);
      (da >= 0 ? inside : outside).push(a);
      if ((da >= 0) !== (db >= 0)) {
        const edge = a.map((v, k) => v + (b[k] - v) * da / (da - db));
        inside.push(edge);
        outside.push(edge);
      }
    }
    for (const poly of [inside, outside]) {
      for (let j = 2; j < poly.length; j++) {
        emit([poly[0], poly[j - 1], poly[j]], poly === inside ? 0.008 : 0);
      }
    }
  }
  const geometry = new BufferGeometry();
  keys.forEach((key, k) => geometry.setAttribute(key, new Float32BufferAttribute(output[k], attributes[key].itemSize)));
  bars.geometry = geometry;
}
