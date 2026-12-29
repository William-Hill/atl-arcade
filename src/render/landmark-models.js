import { assemblyPlugin, streamTurn } from "./stream-budget.js";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { getDracoLoader } from "./skater-model.js";
import {
  LANDMARK_GLB_BRIDGES,
  LANDMARK_GLB_BUILDINGS,
} from "../level/geo/landmarks.js";
import { CONCRETE, PLASTER_SCAN, glbConcreteTint } from "./pbr-palette.js";

// #791. Both spans share one steel primitive per LOD. Fit the steel inside
// the concrete slab at the crossing. Local y = -1.65..-0.10 becomes
// -0.15..0.47, or 13.48..14.10 m between soffit and deck.
// Work in site coordinates, before the coarse shadow mesh is baked.
export function fitNorthGirders(key, scene, search = globalThis.location?.search) {
  if (key !== "bridge-north-ave" || new URLSearchParams(search).get("girderclear") !== "1") return;
  scene.traverse((mesh) => {
    if (!mesh.isMesh || mesh.material.name !== "lm_steel_green") return;
    mesh.scale.y = 0.4;
    mesh.position.y = 0.51;
    mesh.updateMatrix();
  });
}

// The Blender landmark GLBs (assets/landmarks/<key>/<key>.glb, docs/landmarks.md)
// for the PBR look: one THREE.LOD per landmark, at its site origin, from the
// `<name>_lod<n>` children and their `lodDistance`. The files embed the same
// brick, concrete, and window textures; `sharedTextures` hands every file the
// first copy of an image, so each texture is uploaded to the GPU only once.
export const LANDMARK_MODEL_KEYS = [
  ...Object.keys(LANDMARK_GLB_BUILDINGS),
  ...LANDMARK_GLB_BRIDGES,
];

// The ride variants (scripts/assets/pack-landmark-maps.mjs, #477): the same
// meshes and maps as assets/landmarks/<key>/<key>.glb, but a map that two or
// more files use is one file in shared/, so it downloads one time.
const URLS = Object.fromEntries(
  LANDMARK_MODEL_KEYS.map((k) => [
    k,
    new URL(`../../assets/landmark-ride/${k}.glb`, import.meta.url).href,
  ]),
);
const SHARED_MAPS = import.meta.glob("../../assets/landmark-ride/shared/*.webp", {
  eager: true, import: "default", query: "?url&no-inline",
});

// Pure: the URL of a shared map from the `uri` of a GLB image ("shared/<name>"),
// or null when `maps` (file path to URL) does not have it.
export function sharedMapUrl(uri, maps = SHARED_MAPS) {
  const name = String(uri).split("/").pop();
  const hit = Object.keys(maps).find((path) => path.split("/").pop() === name);
  return hit ? maps[hit] : null;
}

// FNV-1a over the bytes, with the length: the key of an embedded image.
export function bytesKey(buffer) {
  const bytes = new Uint8Array(buffer);
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1)
    h = Math.imul(h ^ bytes[i], 0x01000193);
  return `${bytes.length}:${(h >>> 0).toString(16)}`;
}

// A GLTFLoader plugin: textures whose embedded image bytes and sampler match
// one already loaded (in any file) reuse that texture. A texture whose image
// is a shared map file (`uri`) reuses the texture of that file and sampler.
// Pure: the image index of a texture that the plugin below may share: its
// source, or its WebP source (EXT_texture_webp, #190). A texture with any
// other extension (KTX2, a transform) gets null and loads as usual.
export function sharedImageIndex(def) {
  const ext = Object.keys(def.extensions ?? {});
  if (ext.length === 0) return def.source ?? null;
  if (ext.length === 1 && ext[0] === "EXT_texture_webp")
    return def.extensions.EXT_texture_webp.source ?? null;
  return null;
}

export function sharedTextures(cache = new Map(), maps = SHARED_MAPS) {
  return (parser) => ({
    name: "ATL_shared_textures",
    loadTexture(index) {
      const def = parser.json.textures[index];
      const source = sharedImageIndex(def);
      const image = source === null ? null : parser.json.images?.[source];
      if (!image) return null;
      const sampler = JSON.stringify(parser.json.samplers?.[def.sampler] ?? {});
      if (image.bufferView === undefined) {
        // A shared map file: the first file that asks for it starts the one
        // download, and each later file gets that texture.
        const url = image.uri ? sharedMapUrl(image.uri, maps) : null;
        if (!url) return null;
        const key = `${url}|${sampler}`;
        if (!cache.has(key)) {
          image.uri = url;
          cache.set(key, parser.loadTextureImage(index, source, parser.textureLoader));
        }
        return cache.get(key);
      }
      return parser
        .getDependency("bufferView", image.bufferView)
        .then((buffer) => {
          const key = `${bytesKey(buffer)}|${sampler}`;
          if (!cache.has(key))
            cache.set(
              key,
              parser.loadTextureImage(index, source, parser.textureLoader),
            );
          return cache.get(key);
        });
    },
  });
}

// Returns { root, info, ready }. `ready` resolves when every model is placed.
// The sites are of one level (sites.json `level`); on another level, nothing.
// #820. Local X/Z of the two downhill corners per short column and the
// measured drop in metres. Match both seam copies in both LODs before
// changing anything. The bank rises through the untouched uphill corners.
const downhill = [
  [7.66626, 7.87099, 0.0342], [8.27928, 7.35600, 0.0060],
  [5.90633, 9.35099, 0.1133], [6.51817, 8.83718, 0.0850],
];

export function seatMcGillFeet(levels, [ox, oy, oz], bank) {
  if (levels.length !== 2) return;
  const edits = [];
  for (const { node } of levels) {
    const counts = downhill.map(() => 0);
    node.traverse((mesh) => {
      if (!mesh.isMesh || mesh.material.name !== "lm_concrete") return;
      const p = mesh.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (Math.abs(p.getY(i) + 2.75952) > 0.0001) continue;
        const x = p.getX(i), z = p.getZ(i);
        const j = downhill.findIndex(([a, b]) => Math.hypot(x - a, z - b) < 0.0001);
        if (j < 0) continue;
        const y = bank(ox + x, oz + z) - oy;
        if (!(Math.abs(p.getY(i) - y - downhill[j][2]) < 0.001)) continue;
        counts[j]++;
        edits.push([p, i, y]);
      }
    });
    if (counts.some(n => n !== 2)) return;
  }
  // Before upload and shadow assembly. Stay inside the tall pair's bounds.
  // A tenth of a millimetre covers Float32 terrain rounding.
  for (const [p, i, y] of edits) p.setY(i, y - 0.0001);
}

// The LOD groups of a GLB scene: "<name>_lod<n>" nodes by <name> (a whole
// building, or one section of a large one), each sorted by level.
export function lodGroups(nodes) {
  const groups = new Map();
  for (const o of nodes) {
    const m = /^(.*)_lod(\d+)$/.exec(o.name);
    if (!m) continue;
    if (!groups.has(m[1])) groups.set(m[1], []);
    groups.get(m[1]).push({ level: Number(m[2]), node: o });
  }
  for (const g of groups.values()) g.sort((a, b) => a.level - b.level);
  return groups;
}

// One position-only geometry from meshes (with their matrices relative to
// `base`), for a shadow caster. Alpha-tested materials (fences) are left out.
export function mergedPositions(meshes) {
  let count = 0;
  let icount = 0;
  const parts = [];
  for (const { geometry, matrix } of meshes) {
    const pos = geometry.attributes.position;
    const idx = geometry.index;
    parts.push({ pos, idx, matrix, offset: count });
    count += pos.count;
    icount += idx ? idx.count : pos.count;
  }
  const out = new Float32Array(count * 3);
  const index = new Uint32Array(icount);
  const v = new THREE.Vector3();
  let k = 0;
  for (const { pos, idx, matrix, offset } of parts) {
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i);
      if (matrix) v.applyMatrix4(matrix);
      v.toArray(out, (offset + i) * 3);
    }
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i += 1) index[k++] = offset + (idx ? idx.getX(i) : i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(out, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

// Window light at night, the facade rule of geo-view.js: the window's key
// (TEXCOORD_1 u, painted per window by landmarks.py) is lit when it is under
// windowLit * 0.6 (shops 0.95 are keyed lower), and the emissive map glows by
// windowLit. In the day windowLit is 0, so the windows do not glow.
// perCell: the emissive map tiles one window per UV cell (PCM LOD2), so each
// cell gets its own key from a hash of the cell.
export function windowLightPatch(material, lit, perCell = /far/.test(material.name)) {
  const key = perCell
    ? "fract(vLitKey + fract(sin(dot(floor(vEmissiveMapUv), vec2(12.9898, 78.233))) * 43758.5453))"
    : "vLitKey";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLit = lit;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\n#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\nvarying float vLitKey;",
      )
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLitKey = uv1.x;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uLit;\nvarying float vLitKey;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>\ntotalEmissiveRadiance *= step(${key}, uLit * 0.6) * uLit * 1.1;`,
      );
  };
  material.customProgramCacheKey = () => (perCell ? "landmark-window-light-cell" : "landmark-window-light");
  material.needsUpdate = true;
}

// The game's window light: the uLit uniform of a facade material in the
// scene (weather-view.js sets it every frame), found once.
function facadeLit(scene) {
  let found = null;
  scene.traverse((o) => {
    if (found || !o.material) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    found = ms.find((m) => m.userData?.uLit)?.userData.uLit ?? null;
  });
  return found;
}

// The concrete class on the concrete of a bridge GLB (#199): the map is
// tinted to CONCRETE.albedo, and the roughness map (the plaster scan,
// 0.6 to 1.0) is mapped into the class band, as on the geo bridges
// (geo-view.js). The albedo stays in CONCRETE.range (pbr-palette.test.js).
export function concreteClassPatch(material) {
  material.color.setRGB(...glbConcreteTint(), THREE.LinearSRGBColorSpace);
  material.roughness = 1;
  material.metalness = 0;
  const [r0, r1] = CONCRETE.roughness;
  const [a0, a1] = CONCRETE.range;
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <map_fragment>",
        // The darkest texels of the map (down to 0.12 linear, under its 1st
        // percentile) times the tint are under the class band. The clamp
        // holds every texel in the band.
        `#include <map_fragment>
diffuseColor.rgb = clamp(diffuseColor.rgb, vec3(${a0.toFixed(3)}), vec3(${a1.toFixed(3)}));`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
#ifdef USE_ROUGHNESSMAP
{
  float g = clamp((texture2D(roughnessMap, vRoughnessMapUv).g - ${PLASTER_SCAN.mean.toFixed(4)}) / ${PLASTER_SCAN.spread.toFixed(4)}, -1.0, 1.0);
  roughnessFactor = ${r0.toFixed(3)} + ${(r1 - r0).toFixed(3)} * (0.5 + 0.5 * g);
}
#else
roughnessFactor = ${((r0 + r1) / 2).toFixed(3)};
#endif`,
      );
  };
  material.customProgramCacheKey = () => "landmark-concrete-class";
  material.needsUpdate = true;
  return material;
}

const SHADOW_MATERIAL = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
// The shadow proxies move to this layer, which only the shadow cameras see,
// once the shadow lights are found: then they cost no main-pass draw call.
export const SHADOW_LAYER = 7;

function shadowLights(scene) {
  const out = [];
  scene.traverse((o) => {
    if (o.isLight && o.castShadow && o.shadow?.camera) out.push(o);
  });
  return out;
}

export function createLandmarkModels(
  levelName,
  { keys = LANDMARK_MODEL_KEYS, after = null, prepareTexture = null, mcGillBank = null } = {},
) {
  const root = new THREE.Group();
  root.name = "landmark-models";
  const info = { models: 0, triangles: 0, textures: 0, sections: 0, shadowTriangles: 0 };
  // GLTFLoader assigns color spaces while building the materials. Upload
  // after parse, sharing each upload promise across all eight sites.
  const uploads = new WeakMap();
  async function prepareSite(scene) {
    const pending = new Set();
    scene.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        for (const texture of Object.values(material)) {
          if (!texture?.isTexture) continue;
          if (!uploads.has(texture)) {
            uploads.set(texture, Promise.resolve(streamTurn()).then(() => prepareTexture(texture)));
          }
          pending.add(uploads.get(texture));
        }
      }
    });
    await Promise.all(pending);
    await streamTurn();
  }
  const cache = new Map();
  const loader = new GLTFLoader().register(assemblyPlugin);
  loader.setDRACOLoader(getDracoLoader());
  // First in the list: GLTFLoader asks its plugins in order, and its own
  // EXT_texture_webp plugin would take a WebP texture before this one (#190).
  loader.pluginCallbacks.unshift(sharedTextures(cache));
  const lit = { value: 0 };
  let manual = false;
  let source = null;
  let lastLook = -Infinity;
  const patched = new Set();
  const bridges = new Set(LANDMARK_GLB_BRIDGES);
  const proxies = [];
  let lightsDone = false;
  const follow = (renderer, scene) => {
    const now = performance.now();
    if ((!source || !lightsDone) && now - lastLook > 2000) {
      lastLook = now;
      if (!source) source = facadeLit(scene);
      const lights = lightsDone ? [] : shadowLights(scene);
      if (lights.length) {
        for (const l of lights) l.shadow.camera.layers.enable(SHADOW_LAYER);
        for (const p of proxies) p.layers.set(SHADOW_LAYER);
        lightsDone = true;
      }
    }
    if (!manual) lit.value = source ? source.value : 0;
  };
  // `after` (a promise) holds the downloads back, for example until the
  // first frame (#190).
  const ready = Promise.resolve(after).then(() => import("../../assets/landmarks/sites.json")).then((mod) => {
    const sites = mod.default ?? mod;
    if (sites.level !== levelName) return;
    return Promise.all(
      keys.map(async (k) => {
        const site = sites.buildings[k] ?? sites.bridges[k];
        const gltf = await loader.loadAsync(URLS[k]);
        fitNorthGirders(k, gltf.scene);
        if (prepareTexture) await prepareSite(gltf.scene);
        const shadowParts = [];
        for (const [name, levels] of lodGroups(gltf.scene.children)) {
          if (mcGillBank && k === "bridge-ralph-mcgill") seatMcGillFeet(levels, site.origin, mcGillBank);
          // Each group (a building, or a section of one) switches from its
          // own center: the node translation of its levels.
          const lod = new THREE.LOD();
          lod.name = `landmark-glb-${name}`;
          const at = levels[0].node.position.clone();
          for (const { node } of levels) {
            node.position.set(0, 0, 0);
            node.updateMatrix();
            // Only the shadow proxy casts: LOD0 in the shadow pass was ~28
            // calls and ~115k triangles at the PCM trail camera.
            node.traverse((m) => {
              if (!m.isMesh) return;
              m.castShadow = false;
              m.receiveShadow = true;
              const ms = Array.isArray(m.material) ? m.material : [m.material];
              for (const mat of ms) {
                if (bridges.has(k) && mat.name === "lm_concrete" && !patched.has(mat)) {
                  patched.add(mat);
                  concreteClassPatch(mat);
                }
                if (mat.emissiveMap && !patched.has(mat)) {
                  patched.add(mat);
                  windowLightPatch(mat, lit);
                  mat.onBeforeRender = follow;
                }
              }
            });
            lod.addLevel(node, node.userData.lodDistance ?? 0);
          }
          levels[0].node.traverse((m) => {
            if (m.isMesh)
              info.triangles +=
                (m.geometry.index
                  ? m.geometry.index.count
                  : m.geometry.attributes.position.count) / 3;
          });
          // The coarsest level casts the shadow for the whole group.
          const last = levels[levels.length - 1].node;
          last.updateMatrixWorld(true);
          const shift = new THREE.Matrix4().makeTranslation(at.x, at.y, at.z);
          last.traverse((m) => {
            if (!m.isMesh) return;
            const ms = Array.isArray(m.material) ? m.material : [m.material];
            if (ms.some((x) => x.alphaTest > 0 || x.transparent)) return;
            shadowParts.push({ geometry: m.geometry, matrix: shift.clone().multiply(m.matrixWorld) });
          });
          lod.position.set(site.origin[0] + at.x, site.origin[1] + at.y, site.origin[2] + at.z);
          root.add(lod);
          info.sections += 1;
        }
        if (shadowParts.length) {
          const g = mergedPositions(shadowParts);
          const shadow = new THREE.Mesh(g, SHADOW_MATERIAL);
          shadow.name = `landmark-shadow-${k}`;
          shadow.castShadow = true;
          shadow.receiveShadow = false;
          shadow.position.set(...site.origin);
          // The proxy is on the shadow layer from the start: on the main
          // layer it drew black over the bridge piers (#199), because only
          // a window material (follow()) moved it, and a bridge has none.
          shadow.layers.set(SHADOW_LAYER);
          proxies.push(shadow);
          root.add(shadow);
          info.shadowTriangles += g.index.count / 3;
        }
        info.models += 1;
      }),
    ).then(() => {
      info.textures = cache.size;
      // The shadow cameras see the proxies, also where no window material
      // draws (a bridge alone in view).
      let top = root;
      while (top.parent) top = top.parent;
      if (!lightsDone) {
        const lights = shadowLights(top);
        for (const l of lights) l.shadow.camera.layers.enable(SHADOW_LAYER);
        if (lights.length) lightsDone = true;
      }
    });
  });
  // setWindowLit(v) takes over from the scene's facade value (for a caller
  // that has the weather state).
  const setWindowLit = (v) => {
    manual = true;
    lit.value = v;
  };
  return { root, info, ready, setWindowLit };
}
