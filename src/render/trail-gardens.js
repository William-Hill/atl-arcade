import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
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
    templates["shrub" + suffix] = shrubTemplate(far, rand);
  }
  return templates;
}

function shrubTemplate(far, rand) {
  const m = { positions: [], colors: [], normals: [], indices: [], sway: [], leaf: [] };
  function vertex(x, y, z, color, light, nx, nz) {
    const c = new THREE.Color(color).multiplyScalar(light);
    m.positions.push(x, y, z);
    m.leaf.push((x + 0.53 * y) * 2.5, (z - 0.74 * y) * 2.5, CORE_CODE);
    m.colors.push(c.r, c.g, c.b);
    m.normals.push(nx, 1, nz);
    m.sway.push(Math.max(0, y) * 0.36);
    return m.sway.length - 1;
  }
  function mound(x, y, z, r, h, color, n) {
    const round = !far;
    const top = vertex(x, y + h, z, color, 1.28, 0, 0);
    const base = vertex(x, y - h, z, color, 0.34, 0, 0);
    for (let j = 0; j < n; j++) {
      const a = j * Math.PI * 2 / n;
      const u = Math.cos(a), v = Math.sin(a);
      vertex(x + u * r, y, z + v * r, color, 0.65 + rand() * 0.37, u, v);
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
  mound(0, 0.12, 0, 0.6, 0.57, 0x356e53, 7);
  if (!far) {
    for (let i = 0; i < 5; i++) {
      mound(Math.cos(i * 2.4) * 0.37, 0.25, Math.sin(i * 2.4) * 0.37, 0.36, 0.29 + rand() * 0.28, i % 2 ? 0x4f9348 : 0x317757, 6);
    }
  }
  return m;
}

// Original festival posters. Four columns share one atlas and one draw.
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
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}

export function trailBanners(poles) {
  const parts = [];
  poles.forEach(({ x, y, z, yaw }, index) => {
    const panel = new THREE.BoxGeometry(0.82, 1.64, 0.024).translate(0.48, 2.94, 0);
    const uv = panel.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, ((index % 4) + 0.01 + uv.getX(i) * 0.98) / 4);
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
    beds.push(bed);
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
