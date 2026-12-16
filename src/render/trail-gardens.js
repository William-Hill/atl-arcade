import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { localFlower, paintPlacePosters, posterTile } from "./eastside-posters.js";
import { meadowTemplate } from "./wildflowers.js";
import { CORE_CODE } from "./leaf-cut.js";
import { gardenClumps, trailPoles } from "../level/geo/trail-gardens.js";
import { seededRandom } from "../level/geo/styles.js";

// Keep all of the planting in the existing street prop batch.
export function gardenTemplates(season) {
  const rand = seededRandom(822);
  const templates = {};
  for (const far of [false, true]) {
    const suffix = far ? "_lod1" : "";
    templates["sedge" + suffix] = meadowTemplate(-1, season, far);
    for (let i = 0; i < 3; i++) {
      templates["bloom" + i + suffix] = meadowTemplate(i, season, far);
      templates["bloom" + i + "b" + suffix] = meadowTemplate(i, season, far, true);
    }
    for (const [kind, height, width] of SHRUBS) {
      templates[kind + suffix] = shrubTemplate(far, rand, height, width);
    }
  }
  return templates;
}

// Low spreading, upright, and broad. Keep the same envelope at both LODs.
// The seed comes from the existing random yaw, independent of placement.
const SHRUBS = [["shrub", 0.61, 1], ["shrubUpright", 0.92, 0.72], ["shrubBroad", 0.78, 0.94]];

export function gardenKind(bed) {
  if (bed.kind !== "shrub") return localFlower(bed);
  return SHRUBS[Math.floor(bed.yaw * SHRUBS.length / (2 * Math.PI)) % SHRUBS.length][0];
}

function shrubTemplate(far, rand, height, width) {
  const m = { positions: [], colors: [], normals: [], indices: [], sway: [], leaf: [] };
  function vertex(x, y, z, color, light, nx, nz) {
    // The underside sits in shade even on tiers without a shadow map.
    const contact = THREE.MathUtils.smoothstep(y / height, 0, 0.52);
    const c = new THREE.Color(color).multiplyScalar(light * (0.48 + 0.52 * contact));
    m.positions.push(x, y, z);
    m.leaf.push((x + 0.53 * y) * 2.5, (z - 0.74 * y) * 2.5, CORE_CODE);
    m.colors.push(c.r, c.g, c.b);
    m.normals.push(nx, 1, nz);
    m.sway.push(Math.max(0, y) * 0.36);
    return m.sway.length - 1;
  }
  function mound(x, y, z, r, h, color, n) {
    const round = !far;
    const top = vertex(x + 0.16 * r, y + h, z - 0.12 * r, color, 1.2, 0, 0);
    const base = vertex(x, y - h, z, color, 0.34, 0, 0);
    for (let j = 0; j < n; j++) {
      const a = j * Math.PI * 2 / n;
      const u = Math.cos(a), v = Math.sin(a);
      const reach = r * (0.78 + 0.22 * rand());
      vertex(x + u * reach, y + (rand() - 0.5) * h * 0.32, z + v * reach, color, 0.7 + rand() * 0.35, u, v);
    }
    if (round) {
      for (let j = 0; j < n; j++) {
        const a = (j + 0.3) * Math.PI * 2 / n;
        const u = Math.cos(a), v = Math.sin(a);
        vertex(x + u * r * 0.69, y + h * (0.61 + rand() * 0.24), z + v * r * 0.69, color, 1 + rand() * 0.3, u * 0.5, v * 0.5);
      }
    }
    for (let j = 0; j < n; j++) {
      const i = base + 1 + j;
      const next = j === n - 1 ? base + 1 : i + 1;
      m.indices.push(base, i, next);
      if (round) m.indices.push(top, next + n, i + n, i, i + n, next, next, i + n, next + n);
      else m.indices.push(top, next, i);
    }
  }
  mound(0, 0.16, 0, width * (far ? 0.74 : 0.58), height - 0.16, 0x356e53, 7);
  if (!far) {
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4 + rand() * 0.56;
      const spread = width * (0.28 + 0.15 * rand());
      const r = width * 0.75 - spread;
      const h = height * (0.62 + 0.36 * rand());
      mound(Math.cos(a) * spread, h * 0.32, Math.sin(a) * spread, r, h * 0.68, i % 2 ? 0x538b46 : 0x387350, 6);
    }
  }
  return m;
}

// Keep the original 1024 × 512 texture and draw. Split the four columns
// into two rows, using the lower row for the three local illustrations.
function posters() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const c = canvas.getContext("2d");
  const cream = "#fff3cc", gold = "#ffbf35", coral = "#ff535a", teal = "#00b8a3", navy = "#142749";
  function oval(x, y, w, h, fill, a = 0) {
    c.fillStyle = fill;
    c.beginPath();
    c.ellipse(x, y, w, h, a, 0, Math.PI * 2);
    c.fill();
  }
  for (let i = 0; i < 4; i++) {
    c.save();
    c.translate(256 * i, 0);
    c.scale(1, 0.5);
    c.beginPath();
    c.rect(0, 0, 256, 512);
    c.clip();
    c.fillStyle = [navy, teal, coral, gold][i];
    c.fillRect(0, 0, 256, 512);
    const word = i === 3 ? navy : cream;
    c.fillStyle = word;
    c.textAlign = "center";
    c.font = "1000 102px Arial Black, sans-serif";
    c.fillText(["EAST", "ROLL", "EAST", "ATL"][i], 128, 117, 222);
    c.fillText(["SIDE", "ON", "SIDE", "✦"][i], 128, 207, 222);
    for (const [j, color] of [navy, teal, cream, gold, coral].entries()) {
      c.strokeStyle = color;
      c.lineWidth = 26;
      c.beginPath();
      c.moveTo(-20, 302 + j * 26);
      c.bezierCurveTo(80, 494 + j * 26, 163, 285 + j * 26, 280, 409 + j * 26);
      c.stroke();
    }
    if (i % 2 === 0) {
      oval(128, 301, 84, 84, navy);
      oval(107, 310, 45, 56, gold, -0.5);
      oval(147, 312, 43, 55, "#ff7c49", 0.5);
      oval(149, 247, 36, 13, teal, -0.47);
    } else {
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + 0.6;
        oval(128 + 41 * Math.cos(a), 310 + 41 * Math.sin(a), 41, 32, cream, a);
      }
      oval(128, 310, 22, 22, coral);
    }
    c.restore();
  }
  paintPlacePosters(c);
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}

export function trailBanners(poles) {
  const parts = [];
  poles.forEach((pole, index) => {
    const { x, y, z, yaw } = pole;
    const tile = posterTile(pole, index);
    const panel = new THREE.BoxGeometry(0.82, 1.64, 0.024).translate(0.48, 2.94, 0);
    const uv = panel.attributes.uv;
    // CanvasTexture flips Y. Inset each edge to keep the next print out
    // of the filtered sample on the approach.
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (tile % 4 + 0.01 + uv.getX(i) * 0.98) / 4,
        (1 - Math.floor(tile / 4) + 0.01 + uv.getY(i) * 0.98) / 2);
    }
    parts.push(panel.rotateY(yaw).translate(x, y, z));
    for (const h of [2.12, 3.76]) {
      const rod = new THREE.BoxGeometry(0.95, 0.044, 0.054).translate(0.47, h, 0);
      for (let i = 0; i < rod.attributes.uv.count; i++) rod.attributes.uv.setXY(i, 0.02, 0.99);
      parts.push(rod.rotateY(yaw).translate(x, y, z));
    }
  });
  const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ map: posters(), toneMapped: false }));
  mesh.name = "eastside-banners";
  // The banner geometry spans the entire route. Keep it out of the shadow pass.
  mesh.castShadow = false;
  return mesh;
}


// Called after frame one. Give terrain sampling a small slice of each
// frame, including on the phone tier where the GLB stream budget is off.
export async function prepareGardens(level, sample, placements, season) {
  let start = performance.now();
  const beds = [];
  for (const bed of gardenClumps(level, sample)) {
    beds.push({ ...bed, kind: gardenKind(bed) });
    if (performance.now() - start >= 3) {
      await new Promise(requestAnimationFrame);
      start = performance.now();
    }
  }
  const poles = trailPoles(level, placements);
  const banners = poles.length ? trailBanners(poles) : null;
  await new Promise(requestAnimationFrame);
  return { beds, banners, templates: gardenTemplates(season) };
}
