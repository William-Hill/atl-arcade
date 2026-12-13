import * as THREE from "three";
import { litMaterial } from "./look.js";
import { landmarkPlacements } from "../level/geo/landmarks.js";
import { createSignTexture } from "./landmark-signs.js";
import { landmarkEnvironment, landmarkMaterials, landmarkTexturesReady } from "./landmark-materials.js";

// Past this distance (m) a landmark shows its flat, vertex-colored bake;
// nearer, its physical-material groups.
export const LANDMARK_FAR_DISTANCE = 250;

// Landmark models on the real roofs: the baked img2threejs tower templates
// (assets/landmarks/*.json) and the rooftop signs. One mesh per tower, one
// per sign. The simulation never sees any of this; the skater cannot reach
// a 50 m roof.

const TEMPLATES = {
  "ponce-city-market": () => import("../../assets/landmarks/ponce-city-market-tower.json"),
  "krog-street-market": () => import("../../assets/landmarks/krog-street-market-front.json"),
};

// A letter card from a baked template (text, colors, size, position).
function cardMesh(card) {
  const transparent = card.background === "transparent";
  const map = createSignTexture(card.text, {
    color: card.color,
    background: card.background,
    condensed: transparent,
    outline: card.outline ?? null,
    height: Math.round((2048 * card.height) / card.width),
  });
  // A light glow from the texture itself keeps sign letters readable in shade.
  const mat = new THREE.MeshStandardMaterial({ map, transparent, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.45 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(card.width, card.height), mat);
  mesh.position.set(...card.position);
  return mesh;
}

function templateGeometry(t) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(t.positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(t.normals, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(t.colors, 3));
  g.setIndex(t.indices);
  g.computeBoundingSphere();
  return g;
}

function signMesh(sign, look = "toon") {
  const group = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(sign.width, sign.height, 0.4), litMaterial(look, { color: 0x2b2e33 }, { roughness: 0.5, envLight: 0.6 }));
  frame.position.y = sign.height / 2 + 0.8;
  group.add(frame);
  const map = createSignTexture(sign.text);
  const face = litMaterial(look, { map }, { roughness: 0.7, envLight: 0.6 });
  for (const side of [1, -1]) {
    const card = new THREE.Mesh(new THREE.PlaneGeometry(sign.width * 0.95, sign.height * 0.62), face);
    card.position.set(0, frame.position.y, side * 0.21);
    if (side < 0) card.rotation.y = Math.PI;
    group.add(card);
  }
  for (const x of [-sign.width * 0.35, 0, sign.width * 0.35]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.8, 0.3), frame.material);
    leg.position.set(x, 0.4, 0);
    group.add(leg);
  }
  group.position.set(sign.x, sign.y, sign.z);
  group.rotation.y = sign.yaw;
  return group;
}

function groupMeshes(t, mats) {
  const out = [];
  for (const [id, grp] of Object.entries(t.groups ?? {})) {
    if (!mats[id]) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(grp.positions, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(grp.normals, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(grp.uvs, 2));
    if (grp.indices) g.setIndex(grp.indices);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats[id]);
    m.name = `landmark-group-${id}`;
    // Used only when the renderer has a shadow map (the high tier).
    m.castShadow = true;
    m.receiveShadow = true;
    out.push(m);
  }
  return out;
}

// The ground distance (m) past the camera far plane at which a landmark
// template starts to load (#431). At the top skate speed (16 m/s,
// src/sim/skate/body.js) the margin is about 9 s, and a template (about
// 100 kB on the wire) loads in well under that, so the model is in before
// it can come into view.
export const LANDMARK_LOAD_MARGIN = 150;

// True when the camera at (x, z) is near enough to the model to load it.
export function inLoadRange(model, x, z, loadDistance) {
  return Math.hypot(model.x - x, model.z - z) <= loadDistance;
}

// Returns { root, info, ready, update, settled }.
// With `renderer`, the near level gets physical materials and reflections.
// `loadDistance` (m): each template loads when update(cameraPosition) finds
// the camera within this ground distance of the model (#431). The level
// shows the models only to the camera far plane, so a model out of range is
// not downloaded. With no `loadDistance` (or Infinity), every template loads
// at once. `ready` resolves when every model is placed. `settled()` is true
// when no load is running and, with a `loadDistance`, update() has run once.
// `after` (a promise) holds the template, scan texture, and reflection
// downloads back, for example until the first frame (#413). The landmark
// models stand about 1 km from the spawn, so the first frame does not show
// them.
export function createLandmarksView(level, { gradientMap = null, renderer = null, look = "toon", loadDistance = Infinity, after = null } = {}) {
  const root = new THREE.Group();
  root.name = "landmarks";
  // `towers` counts every landmark model (towers and fronts). `loading`
  // counts the loads in progress and `failed` the loads that failed.
  const info = { towers: 0, signs: 0, triangles: 0, pbr: 0, loading: 0, failed: 0 };
  const pending = [];
  const tasks = [];
  let updated = false;
  // Set when `ready` is made; the loads that start before it are linked to
  // it right after.
  let rejectReady = null;

  const loadModel = (p) =>
    Promise.resolve(after).then(() => Promise.all([TEMPLATES[p.id](), renderer ? landmarkEnvironment(renderer) : null])).then(async ([mod, envMap]) => {
      const t = mod.default ?? mod;
      const lod = new THREE.LOD();
      lod.name = `landmark-${p.id}`;
      const far = new THREE.Group();
      far.add(new THREE.Mesh(templateGeometry(t), litMaterial(look, { vertexColors: true }, { gradientMap, roughness: 0.88, envLight: 0.8 })));
      const near = new THREE.Group();
      // The occlusion heights are in model meters; the base is the model's
      // world height (a roof for a tower, the ground for a front).
      const parts = t.groups && renderer ? groupMeshes(t, landmarkMaterials({ envMap, overhangs: t.overhangs ?? null, baseY: p.model.y })) : [];
      for (const m of parts) near.add(m);
      for (const card of t.cards ?? []) {
        (parts.length ? near : far).add(cardMesh(card));
        if (parts.length) far.add(cardMesh(card));
      }
      if (parts.length) {
        lod.addLevel(near, 0);
        lod.addLevel(far, LANDMARK_FAR_DISTANCE);
        info.pbr += 1;
      } else {
        lod.addLevel(far, 0);
      }
      // Count the model only when its scan textures have loaded, so a
      // screenshot that waits on `info.towers` shows the final look.
      if (parts.length) await landmarkTexturesReady();
      lod.position.set(p.model.x, p.model.y, p.model.z);
      lod.rotation.y = p.model.yaw;
      root.add(lod);
      info.towers += 1;
      info.triangles += parts.length ? Object.values(t.groups).reduce((n, g) => n + g.positions.length / 9, 0) : t.indices.length / 3;
    });

  const start = (p) => {
    info.loading += 1;
    const task = loadModel(p).then(
      () => {
        info.loading -= 1;
      },
      (err) => {
        info.loading -= 1;
        info.failed += 1;
        throw err;
      },
    );
    tasks.push(task);
    if (rejectReady) task.catch(rejectReady);
    return task;
  };

  for (const p of landmarkPlacements(level)) {
    if (p.sign) {
      root.add(signMesh(p.sign, look));
      info.signs += 1;
    }
    if (!TEMPLATES[p.id]) continue;
    if (loadDistance === Infinity) start(p);
    else pending.push(p);
  }
  // `ready` resolves when every model is placed (it waits for the models
  // that are not in range yet), and rejects at once when a load fails, also
  // while a model is still out of range.
  let resolveAll;
  const all = pending.length ? new Promise((r) => (resolveAll = r)) : Promise.resolve();
  const ready = new Promise((resolve, reject) => {
    rejectReady = reject;
    all.then(() => Promise.all(tasks)).then(resolve, reject);
  });
  for (const task of tasks) task.catch(rejectReady);

  return {
    root,
    info,
    ready,
    // Starts the loads of the models in range of the camera. Cheap: it
    // returns at once when every model has started.
    update(cameraPosition) {
      updated = true;
      if (!pending.length) return;
      for (let i = pending.length - 1; i >= 0; i -= 1) {
        const p = pending[i];
        if (!inLoadRange(p.model, cameraPosition.x, cameraPosition.z, loadDistance)) continue;
        pending.splice(i, 1);
        start(p).catch((err) => console.error(err));
      }
      if (!pending.length) resolveAll();
    },
    settled: () => info.loading === 0 && (updated || loadDistance === Infinity),
  };
}
