// #785. Keep the tile objects in byId and groundCull. Each still controls
// its own visibility and layers. Only the GPU draw uses a combined index.
import * as THREE from "three";
import { mergeAttributes } from "three/addons/utils/BufferGeometryUtils.js";
import { attributeKey } from "./tile-batch.js";
import { tourBudget } from "./phone-streaming.js";
import { createCrowdCoverage } from "./phone-crowd.js";

const BLOCK = 48 * 3;
const EPS = 0.05; // metres. Allow for GPU matrix precision near clip planes.

// Reject only if the entire triangle is outside a common half-space.
// A triangle spanning the screen may have no vertex inside it.
function outside(plane, v, i) {
  const n = plane.normal;
  return n.x * v[i] + n.y * v[i + 1] + n.z * v[i + 2] + plane.constant < -EPS;
}

function blocksFor(g) {
  const p = g.attributes.position,
    src = g.index.array;
  const blocks = [];
  const point = new THREE.Vector3();
  for (let start = 0; start < src.length; start += BLOCK) {
    const end = Math.min(start + BLOCK, src.length);
    const box = new THREE.Box3();
    for (let i = start; i < end; i++) box.expandByPoint(point.fromBufferAttribute(p, src[i]));
    blocks.push({ start, end, box });
  }
  return blocks;
}

// Return a bit per plane cutting the box, or -1 for a complete rejection.
function clipPlanes({ min, max }, planes) {
  let mask = 0;
  for (let j = 0; j < 6; j++) {
    const { normal: n, constant: d } = planes[j];
    const x = n.x >= 0,
      y = n.y >= 0,
      z = n.z >= 0;
    if (n.x * (x ? max.x : min.x) + n.y * (y ? max.y : min.y) + n.z * (z ? max.z : min.z) + d < -EPS) return -1;
    if (n.x * (x ? min.x : max.x) + n.y * (y ? min.y : max.y) + n.z * (z ? min.z : max.z) + d < -EPS) mask |= 1 << j;
  }
  return mask;
}

// The lite target is single-sampled. A projected triangle wholly between
// two neighbouring sample columns or rows cannot cover a fragment. Keep
// ambiguous edges, triangles crossing the eye plane, and all MSAA draws.
// The 0.06 px margin covers rasterizer subpixel rounding (>= 4 bits).
function band(center, size) {
  // Both edges of the precision margin must occupy the same band.
  const p = Math.min(size, Math.max(0, center));
  const low = (p + 0.44) | 0,
    high = (p + 0.56) | 0;
  return low === high ? low : -1;
}

const identity = new THREE.Matrix4();

export function createPhoneDraw(root, { triangles = false } = {}) {
  const ground = packTiles(root, "surface", triangles);
  if (!ground || !tourBudget) return ground;

  // Only the shadowless phone tour can combine the facade casters. Keep
  // the original objects for the overlay replacement and build-in controls.
  const walls = packTiles(root, "building", triangles);
  if (!walls) return ground;
  ground.info.buildings = walls.info;
  return {
    info: ground.info,
    update(camera, target, crowd, trim = triangles) {
      ground.update(camera, target, crowd, trim);
      walls.update(camera, target, null, trim);
    },
  };
}

function packTiles(root, family, triangles) {
  const sources = root.children.filter((o) => o.isMesh && o.name.startsWith(family + "-"));
  const first = sources[0];
  if (!first || !root.matrix.equals(identity) || first.material.transparent) return null;
  const attributes = attributeKey(first.geometry);
  if (sources.some((o) => {
    const g = o.geometry;
    return (family === "surface" && o.castShadow) || o.receiveShadow !== first.receiveShadow || !g.index || g.groups.length ||
      g.attributes.position.isInterleavedBufferAttribute || !(g.attributes.position.array instanceof Float32Array) ||
      g.drawRange.start !== 0 || g.drawRange.count !== Infinity || o.material !== first.material ||
      o.matrixAutoUpdate || !o.matrix.equals(identity) || o.renderOrder !== first.renderOrder ||
      o.children.length || o.isBatchedMesh || o.isInstancedMesh || o.isSkinnedMesh ||
      attributeKey(g) !== attributes;
  })) return null;

  const geometry = new THREE.BufferGeometry();
  for (const name of Object.keys(first.geometry.attributes)) {
    const merged = mergeAttributes(sources.map((o) => o.geometry.attributes[name]));
    if (!merged) return null;
    geometry.setAttribute(name, merged);
  }
  let offset = 0;
  const fast = triangles && !!tourBudget?.batch;
  const tiles = sources.map((object) => {
    const tile = { object, z: 0, base: offset, blocks: triangles ? (tourBudget ? tourBudget.bounds(object.geometry, BLOCK) : blocksFor(object.geometry)) : null };
    // A fully accepted static block already at its previous offset
    // still has exactly the same rebased indices, even as the eye moves.
    if (fast) {
      tile.at = new Int32Array(Math.ceil(object.geometry.index.count / BLOCK)).fill(-1);
      tile.version = object.geometry.index.version;
      tile.frame = -1;
    }
    offset += object.geometry.attributes.position.count;
    return tile;
  });
  const output = new Uint32Array(sources.reduce((n, o) => n + o.geometry.index.count, 0));
  const index = new THREE.BufferAttribute(output, 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setIndex(index);
  geometry.setDrawRange(0, 0);
  const batch = new THREE.Mesh(geometry, first.material);
  batch.name = family + "-drawpack";
  batch.receiveShadow = first.receiveShadow;
  batch.renderOrder = first.renderOrder;
  batch.frustumCulled = false;
  batch.layers.enableAll();
  for (const o of sources) o.removeFromParent();
  root.add(batch);

  const info = { tiles: tiles.length, triangles: 0, trimming: triangles };
  const walkers = triangles && family === "surface" ? createCrowdCoverage(band) : null;
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4();
  const center = new THREE.Vector4(), visible = [];
  const box = new THREE.Box3();
  const opaqueOrder = (a, b) => a.z - b.z || a.object.id - b.object.id;
  let frame = 0;
  function update(camera, target, crowd, trim = triangles) {
    frame++;
    if (walkers) info.crowd = walkers(trim ? crowd : null, camera, target);
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const planes = frustum.planes;
    // Match WebGLRenderer's opaque sort for these same-material tiles.
    // Changing the order can change which color wins on coplanar seams.
    visible.length = 0;
    for (const tile of tiles) {
      const { object } = tile;
      if (!object.visible || !object.layers.test(camera.layers)) continue;
      if (object.frustumCulled && !frustum.intersectsObject(object)) continue;
      if (object.geometry.boundingSphere === null) object.geometry.computeBoundingSphere();
      tile.z = center.copy(object.geometry.boundingSphere.center)
        .applyMatrix4(object.matrixWorld).applyMatrix4(vp).z;
      visible.push(tile);
    }
    visible.sort(opaqueOrder);
    let count = 0;
    let dirty = fast ? Infinity : 0, limit = 0;
    for (const tile of visible) {
      const { object, base, blocks, at } = tile;
      const src = object.geometry.index.array;
      if (!trim || !blocks || object.userData.moving) {
        dirty = Math.min(dirty, count);
        for (let i = 0; i < src.length; i++) output[count++] = base + src[i];
        limit = count;
        continue;
      }
      if (fast) {
        if (tile.frame !== frame - 1 || tile.version !== object.geometry.index.version) at.fill(-1);
        tile.frame = frame;
        tile.version = object.geometry.index.version;
      }
      const v = object.geometry.attributes.position.array;
      const compact = blocks instanceof Float32Array;
      for (let start = 0, i = 0; start < src.length; start += BLOCK, i++) {
        const end = Math.min(start + BLOCK, src.length);
        if (compact) {
          box.min.fromArray(blocks, i * 6);
          box.max.fromArray(blocks, i * 6 + 3);
        }
        const mask = clipPlanes(compact ? box : blocks[i].box, planes);
        if (fast) {
          const previous = at[i];
          at[i] = mask === 0 ? count : -1;
          if (mask === 0 && previous === count) {
            count += end - start;
            continue;
          }
        }
        if (mask < 0) continue;
        if (mask === 0) {
          dirty = Math.min(dirty, count);
          for (let i = start; i < end; i++) output[count++] = base + src[i];
          limit = count;
          continue;
        }
        triangles: for (let i = start; i < end; i += 3) {
          const a = src[i],
            b = src[i + 1],
            c = src[i + 2];
          for (let bits = mask; bits; bits &= bits - 1) {
            const plane = planes[31 - Math.clz32(bits & -bits)];
            if (outside(plane, v, 3 * a) && outside(plane, v, 3 * b) && outside(plane, v, 3 * c)) continue triangles;
          }
          if (fast) {
            if (output[count] === base + a && output[count + 1] === base + b && output[count + 2] === base + c) {
              count += 3;
              continue;
            }
            dirty = Math.min(dirty, count);
            limit = count + 3;
          }
          output[count++] = base + a;
          output[count++] = base + b;
          output[count++] = base + c;
        }
      }
    }
    geometry.setDrawRange(0, count);
    batch.visible = count > 0;
    info.triangles = count / 3;
    if (count && dirty < count) {
      // A previous update may not have reached WebGL yet.
      if (fast) for (const range of index.updateRanges) {
        dirty = Math.min(dirty, range.start);
        limit = Math.max(limit, range.start + range.count);
      }
      index.clearUpdateRanges();
      index.addUpdateRange(fast ? dirty : 0, fast ? limit - dirty : count);
      index.needsUpdate = true;
    }
  }
  return { update, info };
}
