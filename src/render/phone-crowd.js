// #786. Only for the single-sample phone pass with no shadow pass.
// Pedestrian batches contain already posed, static geometry. An instance
// selects a pose with a rigid transform, and multiple people can share it.
// Preserve a triangle if it can hit a pixel for ANY instance of that pose.
import { BufferAttribute, BufferGeometry, Frustum, Matrix4, Sphere } from "three";

function sourcePose(batch, id, range) {
  // The immutable attributes live in the BatchedMesh. Use views so only
  // the original local index needs a backup. Never shrink its full bounds.
  const geometry = new BufferGeometry();
  const { vertexStart, vertexCount, indexStart, indexCount } = range;
  for (const [key, a] of Object.entries(batch.geometry.attributes)) {
    const start = vertexStart * a.itemSize;
    geometry.setAttribute(key, new BufferAttribute(a.array.subarray(start, start + vertexCount * a.itemSize), a.itemSize, a.normalized));
  }
  geometry.boundingSphere = batch.getBoundingSphereAt(id, new Sphere()).clone();
  const src = batch.geometry.index.array;
  const indices = new Uint32Array(indexCount);
  for (let i = 0; i < indexCount; i++) indices[i] = src[indexStart + i] - vertexStart;
  geometry.setIndex(new BufferAttribute(indices, 1));
  return { geometry, batch, id, trimmed: false, instances: [] };
}

// Batches in ped-crowd.js only add slots. Inactive people are hidden,
// never deleted. The slot number is therefore stable for a rider's life.
export function createCrowdCoverage(band) {
  const vp = new Matrix4(), m = new Matrix4(), local = new Matrix4();
  const bounds = new Sphere(), frustum = new Frustum(), range = {};
  const cache = new WeakMap(), pending = new Set(), visible = new Set();
  let columns = new Int32Array(), rows = new Int32Array(), keep = new Uint8Array();
  let reduced = new Uint32Array();
  const result = { source: 0, saved: 0, walkers: 0 };

  function reset(pose) {
    if (pose.trimmed) pose.batch.setGeometryAt(pose.id, pose.geometry);
    pose.trimmed = false;
    pending.delete(pose);
  }

  function compact(pose, width, height) {
    const { batch, id, geometry, instances } = pose;
    const pos = geometry.attributes.position;
    const p = pos.array, index = geometry.index, src = index.array;
    if (columns.length < pos.count) {
      columns = new Int32Array(pos.count);
      rows = new Int32Array(pos.count);
    }
    if (src.length > reduced.length) {
      reduced = new Uint32Array(src.length);
      keep = new Uint8Array(src.length / 3);
    }
    keep.fill(0, 0, src.length / 3);
    for (const slot of instances) {
      batch.getMatrixAt(slot, local);
      const e = m.multiplyMatrices(vp, batch.matrixWorld).multiply(local).elements;
      for (let i = 0, j = 0; i < pos.count; i++, j += 3) {
        const x = p[j], y = p[j + 1], z = p[j + 2];
        const w = e[3] * x + e[7] * y + e[11] * z + e[15];
        if (w < 0.1) {
          columns[i] = rows[i] = -1;
          continue;
        }
        columns[i] = band(width * 0.5 * (1 + (e[0] * x + e[4] * y + e[8] * z + e[12]) / w), width);
        rows[i] = band(height * 0.5 * (1 + (e[1] * x + e[5] * y + e[9] * z + e[13]) / w), height);
      }
      for (let i = 0, t = 0; i < src.length; i += 3, t++) {
        if (keep[t]) continue;
        const a = src[i], b = src[i + 1], c = src[i + 2];
        if (columns[a] >= 0 && columns[a] === columns[b] && columns[a] === columns[c]) continue;
        if (rows[a] >= 0 && rows[a] === rows[b] && rows[a] === rows[c]) continue;
        keep[t] = 1;
      }
    }
    let length = 0;
    for (let i = 0, t = 0; i < src.length; i += 3, t++) {
      if (!keep[t]) continue;
      reduced[length++] = src[i];
      reduced[length++] = src[i + 1];
      reduced[length++] = src[i + 2];
    }
    result.saved += instances.length * (src.length - length) / 3;
    if (length === src.length) return reset(pose);
    // setGeometryAt copies into the reserved slot. Bounds stay those of
    // the original pose, even when none of its triangles can hit a sample.
    geometry.setIndex(new BufferAttribute(reduced.subarray(0, length), 1));
    try {
      batch.setGeometryAt(id, geometry);
      pending.add(pose);
      pose.trimmed = true;
    } finally {
      geometry.setIndex(index);
    }
  }

  return function update(group, camera, target) {
    result.source = result.saved = result.walkers = 0;
    visible.clear();
    // Coverage uses full-target pixel centers. A subviewport can put a
    // sample between those centers, so restore every pose for that pass.
    const viewport = target?.viewport;
    const full = !viewport || (viewport.x === 0 && viewport.y === 0 &&
      viewport.z === target.width && viewport.w === target.height);
    if (group && full && target?.samples === 0 && camera.isPerspectiveCamera) {
      vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(vp);
      group.updateWorldMatrix(true, true);
      for (const batch of group.children) {
        if (!batch.isBatchedMesh || !batch.visible || !batch.geometry.index || batch.material.wireframe ||
            batch.material.displacementMap || batch.material.transparent || !batch.layers.test(camera.layers)) continue;
        if (!cache.has(batch)) cache.set(batch, new Map());
        const poses = cache.get(batch);
        for (let i = 0; i < batch.instanceCount; i++) {
          if (!batch.getVisibleAt(i)) continue;
          const id = batch.getGeometryIdAt(i);
          batch.getGeometryRangeAt(id, range);
          if (range.reservedIndexCount < 9000) continue;
          batch.getMatrixAt(i, local);
          batch.getBoundingSphereAt(id, bounds).applyMatrix4(local).applyMatrix4(batch.matrixWorld);
          if (!frustum.intersectsSphere(bounds)) continue;
          if (!poses.has(id)) poses.set(id, sourcePose(batch, id, range));
          const pose = poses.get(id);
          if (!visible.has(pose)) pose.instances.length = 0;
          visible.add(pose);
          pose.instances.push(i);
          result.source += pose.geometry.index.count / 3;
          result.walkers++;
        }
      }
    }
    // Always restore the public batch when its pose or render pass changes.
    for (const pose of pending) if (!visible.has(pose)) reset(pose);
    for (const pose of visible) compact(pose, target.width, target.height);
    return result;
  };
}
