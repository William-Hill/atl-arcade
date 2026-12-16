import { streamTurn } from "./stream-budget.js";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { POSE } from "../sim/ped-activity.js";

// The far walkers of the pbr look as the same Meshy people as the near ones
// (ped-models.js), so a walker no longer turns from a blocky figure into a
// person as the camera comes near. Each person's LOD0 (15,600 triangles)
// and LOD1 (1,200) are baked into CROWD_FRAMES poses of its walk clip and
// one idle pose: static geometry, no skinning, no mixer. One BatchedMesh
// per kind (one draw call with WEBGL_multi_draw) holds the poses; each
// walker picks the pose of its stride phase (src/sim/peds.js), so the legs
// keep pace with the ground, and the LOD of its distance, as the rigs do
// (LOD1 is torn up close).

export const CROWD_FRAMES = 8;
// The most walk poses a bake accepts: the batch memory and the bake time
// grow with the count.
export const CROWD_FRAMES_MAX = 64;

// Pure: the count of baked walk poses for a ?crowdframes value. A whole
// number from 1 to CROWD_FRAMES_MAX is valid. Zero, a negative number, a
// fraction, or a value that is not a number gives the fallback: zero walk
// poses would leave a moving walker with no pose to show.
export function crowdFramesFor(value, fallback = CROWD_FRAMES) {
  return Number.isInteger(value) && value >= 1 && value <= CROWD_FRAMES_MAX ? value : fallback;
}
// Under this speed (m/s) a walker shows the idle pose.
export const CROWD_IDLE_SPEED = 0.15;

// The baked poses after the walk frames: the idle pose, a seat and a cheer
// (#133), as offsets from `frames`.
export const CROWD_POSE = { idle: 0, sit: 1, cheer: 2 };
const POSE_OFFSET = { [POSE.sit]: CROWD_POSE.sit, [POSE.cheer]: CROWD_POSE.cheer, [POSE.talk]: CROWD_POSE.idle };

// Pure: the pose index of a walker: 0..frames-1 for the walk (from its
// stride phase, radians, one turn per stride), `frames` for the idle pose,
// and frames + 1 and + 2 for a seat and a cheer (`pose`, POSE of
// src/sim/ped-activity.js). A jog shows the walk frames.
export function crowdFrame(phase, speed, frames = CROWD_FRAMES, pose = POSE.walk) {
  if (POSE_OFFSET[pose] !== undefined) return frames + POSE_OFFSET[pose];
  if (!(speed >= CROWD_IDLE_SPEED)) return frames;
  const turn = phase / (Math.PI * 2);
  const f = Math.floor((turn - Math.floor(turn)) * frames);
  return Math.min(frames - 1, Math.max(0, f));
}

// Pure: the scale of a walker in the outer band of the pool (it grows in,
// as in peds-view.js), 0 outside the pool.
export function crowdGrow(x, z, focus, radius, band = 0.15) {
  const d = Math.hypot(x - focus[0], z - focus[1]);
  return Math.max(0, Math.min(1, (radius - d) / (band * radius)));
}

const _bone = new THREE.Matrix4();

// The skinned mesh posed now, as a static geometry in the space of `root`.
// Each bone's full matrix (root space <- bind) is made once; a vertex then
// takes the weighted sum of its bones' matrices (the outer matrices are
// linear, so this equals the skinning shader). Normals take the same 3x3
// part, normalized (the rigs have no shear).
export function bakePose(mesh, root) {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const si = g.attributes.skinIndex;
  const sw = g.attributes.skinWeight;
  const bones = mesh.skeleton.bones;
  const inverses = mesh.skeleton.boneInverses;
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld).multiply(mesh.bindMatrixInverse);
  const full = new Float32Array(bones.length * 16);
  for (let b = 0; b < bones.length; b += 1) {
    _bone.multiplyMatrices(bones[b].matrixWorld, inverses[b]).premultiply(toRoot).multiply(mesh.bindMatrix);
    full.set(_bone.elements, b * 16);
  }
  const n = pos.count;
  const outP = new Float32Array(n * 3);
  const outN = nor ? new Float32Array(n * 3) : null;
  const m = new Float32Array(16);
  for (let i = 0; i < n; i += 1) {
    m.fill(0);
    for (let k = 0; k < 4; k += 1) {
      const w = sw.getComponent(i, k);
      if (w === 0) continue;
      const o = si.getComponent(i, k) * 16;
      for (let j = 0; j < 16; j += 1) m[j] += full[o + j] * w;
    }
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    outP[i * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
    outP[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    outP[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    if (outN) {
      const a = nor.getX(i);
      const b = nor.getY(i);
      const c = nor.getZ(i);
      const nx = m[0] * a + m[4] * b + m[8] * c;
      const ny = m[1] * a + m[5] * b + m[9] * c;
      const nz = m[2] * a + m[6] * b + m[10] * c;
      const l = Math.hypot(nx, ny, nz) || 1;
      outN[i * 3] = nx / l;
      outN[i * 3 + 1] = ny / l;
      outN[i * 3 + 2] = nz / l;
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(outP, 3));
  if (outN) out.setAttribute("normal", new THREE.BufferAttribute(outN, 3));
  // Only positions and normals change with the pose. BatchedMesh
  // copies the shared UVs and indices into its own buffers.
  if (g.attributes.uv) out.setAttribute("uv", g.attributes.uv);
  if (g.index) out.setIndex(g.index);
  return out;
}

// The dog walker's nine-second clip spends the first four seconds
// with both hands low. Share the same lift across the rig and batch.
export function cheerTime(kind, elapsed) {
  return (kind === "dog_walker" ? 4.1 : 0) + elapsed;
}

// Keep the single baked pose within the raised part of each clip.
export function bakedPose(kind, w) {
  if (w.pose !== POSE.cheer || !w.reaction) return w.pose;
  const { elapsed, weight } = w.reaction;
  const down = kind === "jogger" ? 2.4 : kind === "dog_walker" ? 1.9 : 1.18;
  return elapsed >= 0.42 && elapsed < down && weight >= 0.5 ? POSE.cheer : POSE.walk;
}

// The poses of one GLB by LOD: levels[l] = [walk frames..., idle, sit,
// cheer] (a GLB with no sit or cheer clip, the dog, takes the idle pose), and
// the distance (m) from which each LOD shows (the node's lodDistance).
// A mesh with no skin (the stroller) gives one pose for all frames.
async function bakeKind(gltf, kind, walkName, frames, pause) {
  const scene = gltf.scene;
  const meshes = [];
  scene.traverse((o) => {
    const m = o.isMesh && /_lod(\d)$/.exec(o.name);
    if (m) meshes[Number(m[1])] = o;
  });
  const lods = meshes.filter(Boolean);
  if (!lods.length) return null;
  const clip = (n) => gltf.animations.find((c) => c.name === n);
  const walk = clip(walkName) ?? clip("walk") ?? gltf.animations[0];
  const idle = clip("idle");
  const sit = clip("sit");
  const cheer = clip("cheer");
  const mixer = new THREE.AnimationMixer(scene);
  const at = (mesh, c, t) => {
    mixer.stopAllAction();
    if (c) mixer.clipAction(c).play();
    mixer.setTime(t);
    scene.updateMatrixWorld(true);
    return bakePose(mesh, scene);
  };
  const levels = [];
  for (const mesh of lods) {
    if (!mesh.isSkinnedMesh) {
      const g = staticMeshes(mesh, scene);
      levels.push(Array.from({ length: frames + 3 }, () => g));
      continue;
    }
    const poses = [];
    for (let f = 0; f < frames; f += 1) {
      poses.push(at(mesh, walk, walk ? (f / frames) * walk.duration : 0));
      await pause();
    }
    const still = at(mesh, idle ?? walk, 0);
    poses.push(still);
    await pause();
    // The seat at the start of its idle loop; the cheer with the arms up.
    poses.push(sit ? at(mesh, sit, 0) : still);
    poses.push(cheer ? at(mesh, cheer, cheerTime(kind, 0.7)) : still);
    levels.push(poses);
    await pause();
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
  return { material: lods[0].material, levels, distances: lods.map((m) => m.userData.lodDistance ?? 0) };
}

// A static LOD node with its child meshes (the stroller's wheels hang under
// stroller_lod0) as one geometry in the space of `root`.
export function staticMeshes(node, root) {
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const parts = [];
  node.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, o.matrixWorld));
    for (const name of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(name)) g.deleteAttribute(name);
    parts.push(g);
  });
  if (parts.length === 1) return parts[0];
  const indexed = parts.every((g) => g.index);
  return mergeGeometries(indexed ? parts : parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

// Pure: the LOD for a walker `d` m away, from the LOD start distances.
export function crowdLod(d, distances) {
  let k = 0;
  distances.forEach((start, i) => {
    if (d >= start) k = i;
  });
  return k;
}

// gltfs: { kind: gltf } (ped-models.js). people: the walker kinds; kindOf(id)
// picks the kind of walker `id`; companions: { kind: { kind, x, z } }.
// walkClip: { kind: clip name }. size: the walker pool size. The bake
// yields to the frame loop after each kind, so no one task is long.
// colorOf(id) (optional): the batch color of walker `id`; materials (optional):
// { kind: (material) => material } for the batch of a kind (the look atlas
// of ped-variants.js reads its tile from the batch color).
export async function createPedCrowd(gltfs, { people, kindOf, colorOf = null, materials = {}, companions = {}, walkClip = {}, size, onProgress, prepare, frames = CROWD_FRAMES }) {
  const group = new THREE.Group();
  group.name = "ped-crowd";
  const kinds = new Set(people);
  for (const p of people) if (companions[p]) kinds.add(companions[p].kind);
  const batches = new Map();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  // bakeMs: the main-thread time of the bake, at load; verts: the baked
  // vertices of all poses (the batch memory grows with them).
  const stats = { drawn: 0, kinds: 0, frames, bakeMs: 0, verts: 0 };

  // The instance of walker `id` in a batch, made on first use.
  function instance(b, id) {
    let k = b.slot.get(id);
    if (k === undefined) {
      k = b.mesh.addInstance(b.geometry[0][0]);
      b.slot.set(id, k);
    }
    return k;
  }
  function place(b, id, frame, d, x, y, z, yaw, scale) {
    const k = instance(b, id);
    b.mesh.setGeometryIdAt(k, b.geometry[crowdLod(d, b.distances)][frame]);
    q.setFromAxisAngle(up, yaw);
    m.compose(p.set(x, y, z), q, s.setScalar(scale));
    b.mesh.setMatrixAt(k, m);
    b.mesh.setVisibleAt(k, true);
    b.seen.add(id);
    return k;
  }
  const view = {
    group,
    stats,
    // state: the walker pool (src/sim/peds.js); skip: walker ids drawn as
    // rigged people (ped-models.js); eye: the camera position.
    update(state, skip, eye) {
      stats.drawn = 0;
      for (const b of batches.values()) b.seen.clear();
      for (const w of state.peds) {
        if (!w.live || skip.has(w.id)) continue;
        const scale = crowdGrow(w.x, w.z, state.focus, state.radius);
        if (scale <= 0) continue;
        const kind = kindOf(w.id);
        const b = batches.get(kind);
        if (!b) continue;
        const frame = crowdFrame(w.phase, w.speed, frames, bakedPose(kind, w));
        const yaw = Math.atan2(w.fx, w.fz);
        const d = Math.hypot(w.x - eye.x, w.y - eye.y, w.z - eye.z);
        const k = place(b, w.id, frame, d, w.x, w.y, w.z, yaw, scale);
        if (b.tinted) b.mesh.setColorAt(k, colorOf(w.id));
        stats.drawn += 1;
        const c = companions[kind];
        const cb = c && batches.get(c.kind);
        if (cb) {
          // Keep the dog or stroller planted while its person turns.
          const heading = w.reaction?.home ?? yaw;
          const ox = Math.cos(heading) * c.x + Math.sin(heading) * c.z;
          const oz = -Math.sin(heading) * c.x + Math.cos(heading) * c.z;
          place(cb, w.id, frame, d, w.x + ox * scale, w.y, w.z + oz * scale, heading, scale);
        }
      }
      for (const b of batches.values()) for (const [id, k] of b.slot) if (!b.seen.has(id)) b.mesh.setVisibleAt(k, false);
    },
    // Pure-ish: the walker kinds this crowd draws.
    has(kind) {
      return batches.has(kind);
    },
  };
  let bakeMs = 0;
  let bakedVerts = 0;
  for (const kind of kinds) {
    if (!gltfs[kind]) continue;
    if (onProgress) await streamTurn();
    else if (bakeMs > 0) await new Promise((done) => setTimeout(done, 0));
    let start = performance.now();
    const pause = async () => {
      const elapsed = performance.now() - start;
      if (elapsed < 9 || !onProgress) return;
      bakeMs += elapsed;
      await streamTurn();
      start = performance.now();
    };
    const baked = await bakeKind(gltfs[kind], kind, walkClip[kind] ?? "walk", frames, pause);
    bakeMs += performance.now() - start;
    if (!baked) continue;
    const unique = [...new Set(baked.levels.flat())];
    const verts = unique.reduce((n, g) => n + g.attributes.position.count, 0);
    bakedVerts += verts;
    const idx = unique.reduce((n, g) => n + (g.index ? g.index.count : g.attributes.position.count), 0);
    if (onProgress) await streamTurn();
    const mesh = new THREE.BatchedMesh(size, verts, idx, materials[kind] ? materials[kind](baked.material) : baked.material);
    mesh.name = `ped-crowd-${kind}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // A character: out of the pbr AO depth, as the rigs (post.js).
    mesh.userData.character = true;
    // The instances move over the whole walker pool and the batch keeps its
    // first bounds, so only the per-instance culling (perObjectFrustumCulled)
    // runs, as for the moving car batches.
    mesh.frustumCulled = false;
    const ids = new Map();
    let uploadedAt = performance.now();
    for (const g of unique) {
      // Otherwise the first visible walker on each frame of its stride
      // has to scan all the pose's indices for BatchedMesh culling.
      if (onProgress) g.computeBoundingSphere();
      ids.set(g, mesh.addGeometry(g));
      if (onProgress && performance.now() - uploadedAt >= 9) {
        await streamTurn();
        uploadedAt = performance.now();
      }
    }
    const geometry = baked.levels.map((poses) => poses.map((g) => ids.get(g)));
    if (prepare) {
      await streamTurn();
      for (const texture of new Set([mesh.material.map, mesh.material.normalMap, mesh.material.roughnessMap, mesh.material.metalnessMap])) {
        if (texture) prepare(texture);
      }
      await streamTurn();
    }
    group.add(mesh);
    batches.set(kind, { mesh, geometry, distances: baked.distances, slot: new Map(), seen: new Set(), tinted: Boolean(materials[kind] && colorOf) });
    stats.kinds = batches.size;
    stats.verts = bakedVerts;
    stats.bakeMs = Math.round(bakeMs);
    await onProgress?.(view, kind);
  }
  return view;
}
