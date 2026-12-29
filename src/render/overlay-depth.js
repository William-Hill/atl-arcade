import { Vector3 } from "three";

// Depth order for the ground decals of the streamed Eastside art (#484).
//
// A photo-referenced package draws its saw cuts and joints as a dark sheet
// under the pavement panels (the sheet shows in the gaps between the
// panels), and its crossing paint and tactile plates as thin meshes on the
// pavement. Where the sheet or the paint is less than one step of the depth
// buffer from the pavement (a steep or a far view, or a place where the two
// meshes cross), the two faces flicker.
//
// Each decal mesh gets a small constant polygon offset: a sheet under the
// pavement goes back, and paint on the pavement comes forward. The offset
// moves no vertex. It only settles which face wins when the depths are equal.
//
// Only the decals get it. A measured test with an offset on the pavement
// too, and a higher offset for one package over the next, gave more flicker:
// at a distance the offset was larger than the true gap between two
// pavements, and it put the lower one in front. The pavement of a package
// is 15 to 30 mm above the geodata ground, which the depth buffer holds.

// GLTFLoader changes a space in a node name to "_". Blender adds "001" or
// ".001" to a name that is used two times.
const words = (name) => String(name ?? "").replace(/[._]?\d{3}$/, "").replace(/_/g, " ").replace(/\s+/g, " ").trim();

// The ground meshes of a package have these prefixes in the Blender files.
const GROUND = /^(Trail|Park Deck|Park path)\b/i;
const DECAL = /\b(joints?|saw ?cuts?|sawcuts?|scoring|crossing bars|crossing paint|crosswalk paint|pedestrian paint|white crossing|tactile)\b/i;
const PLANT = /\b(grass|shrub|blooms?|seeds?|blade|sedge|lavender|groundcover|hedge|leaf|rope|rails?|cable|galvanized|wheel stops|water|droplets|rings|beds)\b/i;

// True for a mesh that is paint or a cut on the pavement, from its name in
// the Blender file. A joint mesh of a wall or a roof is not a ground decal.
export function isGroundDecal(name) {
  const text = words(name);
  return GROUND.test(text) && DECAL.test(text);
}

// True for a pavement mesh of a package (not a decal, not a plant).
export function isPavement(name) {
  const text = words(name);
  return GROUND.test(text) && !DECAL.test(text) && !PLANT.test(text);
}

// The offset of a decal, in steps of the depth buffer. There is no slope
// term: it changes with the tilt of each triangle, and the pavement follows
// the terrain, so at a grazing view a slope term put some pavement
// triangles in front of the decal on them. At a grazing view the gap is
// long along the view ray, and the depth buffer holds it with no help.
// 2 steps are about 1 mm at 30 m and 12 mm at 100 m (near plane 0.1 m,
// 24 bits): less than the height of a wheel on the decal.
export const DECAL_OFFSET_UNITS = 2;

const CELL = 2; // m, the cell of the pavement grid.

// A grid of triangles for a height query. `soups`: Float32Arrays with 9
// numbers (3 world points) for each triangle.
function visitCells(soups, add) {
  soups.forEach((soup, s) => {
    for (let t = 0; t < soup.length; t += 9) {
      const x0 = Math.floor(Math.min(soup[t], soup[t + 3], soup[t + 6]) / CELL);
      const x1 = Math.floor(Math.max(soup[t], soup[t + 3], soup[t + 6]) / CELL);
      const z0 = Math.floor(Math.min(soup[t + 2], soup[t + 5], soup[t + 8]) / CELL);
      const z1 = Math.floor(Math.max(soup[t + 2], soup[t + 5], soup[t + 8]) / CELL);
      for (let i = x0; i <= x1; i++) {
        for (let j = z0; j <= z1; j++) {
          add(i, j, s, t);
        }
      }
    }
  });
}

// #827. A returning skater rebuilds the same panel index. Store the
// ordered (soup, offset) pairs contiguously without an array per cell.
export function triangleGrid(soups, compact = false) {
  if (compact) {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const p of soups) {
      for (let k = 0; k < p.length; k += 3) {
        const i = Math.floor(p[k] / CELL), j = Math.floor(p[k + 2] / CELL);
        left = Math.min(left, i);
        right = Math.max(right, i);
        top = Math.min(top, j);
        bottom = Math.max(bottom, j);
      }
    }
    const width = right - left + 1, count = width * (bottom - top + 1);
    // Fall back to sparse storage for widely separated meshes.
    if (count > 0 && count <= 65536) {
      const starts = new Uint32Array(count + 1);
      const cell = (i, j) => (j - top) * width + i - left;
      visitCells(soups, (i, j) => { starts[cell(i, j) + 1] += 2; });
      for (let k = 1; k <= count; k++) starts[k] += starts[k - 1];
      const next = starts.slice(), pairs = new Uint32Array(starts[count]);
      visitCells(soups, (i, j, s, t) => {
        const k = cell(i, j);
        pairs[next[k]++] = s;
        pairs[next[k]++] = t;
      });
      return { soups, pairs, starts, cell, left, right, top, bottom };
    }
  }
  const cells = new Map();
  visitCells(soups, (i, j, s, t) => {
    const key = `${i},${j}`;
    let list = cells.get(key);
    if (!list) cells.set(key, (list = []));
    list.push(s, t);
  });
  return { soups, cells };
}

// The height of the grid surface at (x, z) that is nearest to `y`, or null.
export function heightNear(grid, x, y, z) {
  const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
  let list = grid.pairs, start = 0, end;
  if (list) {
    if (i < grid.left || i > grid.right || j < grid.top || j > grid.bottom) return null;
    const cell = grid.cell(i, j);
    start = grid.starts[cell];
    end = grid.starts[cell + 1];
  } else {
    list = grid.cells.get(`${i},${j}`);
    if (!list) return null;
    end = list.length;
  }
  let best = null;
  for (let k = start; k < end; k += 2) {
    const p = grid.soups[list[k]];
    const t = list[k + 1];
    const ax = p[t], ay = p[t + 1], az = p[t + 2];
    const bx = p[t + 3], by = p[t + 4], bz = p[t + 5];
    const cx = p[t + 6], cy = p[t + 7], cz = p[t + 8];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-9) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
    const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    const w = 1 - u - v;
    if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
    const h = u * ay + v * by + w * cy;
    if (best === null || Math.abs(h - y) < Math.abs(best - y)) best = h;
  }
  return best;
}

// The height of each decal triangle above (+) or below (-) the pavement
// under its center, in meters, sorted. A triangle with no pavement within
// 0.3 m gives no value. `limit`: the most triangles to test.
export function decalGaps(soup, grid, { limit = Infinity } = {}) {
  const count = soup.length / 9;
  const step = Math.max(1, Math.ceil(count / limit));
  const gaps = [];
  for (let i = 0; i < count; i += step) {
    const t = i * 9;
    const x = (soup[t] + soup[t + 3] + soup[t + 6]) / 3;
    const y = (soup[t + 1] + soup[t + 4] + soup[t + 7]) / 3;
    const z = (soup[t + 2] + soup[t + 5] + soup[t + 8]) / 3;
    const h = heightNear(grid, x, y, z);
    if (h !== null && Math.abs(y - h) < 0.3) gaps.push(y - h);
  }
  return gaps.sort((a, b) => a - b);
}

// "under": most of the decal lies under the pavement (a groove sheet).
// "over": it lies on the pavement, or on ground that the package does not
// hold (paint on a geodata street).
export function decalSide(gaps) {
  return gaps.length && gaps[Math.floor((gaps.length - 1) / 2)] < 0 ? "under" : "over";
}

// The triangles of a mesh in world coordinates (9 numbers for each).
export function worldTriangles(mesh) {
  const position = mesh.geometry.attributes.position;
  const index = mesh.geometry.index;
  const count = index ? index.count : position.count;
  const soup = new Float32Array(count * 3);
  const v = new Vector3();
  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
    soup[i * 3] = v.x;
    soup[i * 3 + 1] = v.y;
    soup[i * 3 + 2] = v.z;
  }
  return soup;
}

// The most triangles of a decal mesh that the loader tests to find its
// side. scripts/zones/decal-gaps.mjs uses the same sample for its `side`
// field, so the report and the loader agree.
export const DECAL_SAMPLES = 600;

// Sets the offset on each ground decal of a loaded package. A material that
// another mesh shares is cloned once, so that mesh keeps its depth.
// Returns the count of decal meshes on each side.
export function applyDecalDepth(model, { nameOf = (object) => object.userData?.name ?? object.name, samples = DECAL_SAMPLES } = {}) {
  const decals = [];
  const pavement = [];
  model.updateWorldMatrix(true, true);
  model.traverse((object) => {
    if (!object.isMesh || Array.isArray(object.material) || !object.geometry?.attributes?.position) return;
    const name = nameOf(object);
    if (isGroundDecal(name)) decals.push(object);
    else if (isPavement(name)) pavement.push(object);
  });
  const counts = { under: 0, over: 0 };
  if (!decals.length) return counts;
  const grid = triangleGrid(pavement.map(worldTriangles));
  const clones = new Map();
  for (const object of decals) {
    const side = decalSide(decalGaps(worldTriangles(object), grid, { limit: samples }));
    const key = `${object.material.uuid}:${side}`;
    let material = clones.get(key);
    if (!material) {
      material = object.material.clone();
      material.polygonOffset = true;
      material.polygonOffsetFactor = 0;
      // A positive offset is away from the camera.
      material.polygonOffsetUnits = side === "under" ? DECAL_OFFSET_UNITS : -DECAL_OFFSET_UNITS;
      clones.set(key, material);
    }
    object.material = material;
    object.userData.groundDecal = side;
    counts[side] += 1;
  }
  return counts;
}
