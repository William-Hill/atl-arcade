import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { localFlower, paintPlacePosters, posterTile } from "./eastside-posters.js";
import { meadowTemplate } from "./wildflowers.js";
import { CORE_CODE } from "./leaf-cut.js";
import { gardenClumps, trailPoles } from "../level/geo/trail-gardens.js";
import { seededRandom } from "../level/geo/styles.js";

// Keep all of the planting in the existing street prop batch.
export function gardenTemplates(season) {
  const templates = {};
  for (const far of [false, true]) {
    const suffix = far ? "_lod1" : "";
    templates["sedge" + suffix] = meadowTemplate(-1, season, far);
    for (let i = 0; i < 3; i++) {
      templates["bloom" + i + suffix] = meadowTemplate(i, season, far);
      templates["bloom" + i + "b" + suffix] = meadowTemplate(i, season, far, true);
    }
    for (const [kind, height, width] of SHRUBS) {
      templates[kind + suffix] = shrubTemplate(far, seededRandom(Math.round(height * 1000)), height, width);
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
  // One irregular shoulder shared by both levels. The high side leans
  // into the sun, with a shorter skirt and cooler tips on the other side.
  const phase = rand() * Math.PI * 2;
  const dx = Math.cos(phase), dz = Math.sin(phase);
  const top = vertex(0.17 * width * dx, height, 0.17 * width * dz, 0x548e49, 1.14, dx * 0.3, dz * 0.3);
  const base = far && vertex(0, -0.56, 0, 0x335738, 0.45, 0, 0);
  const rim = [];
  for (let j = 0; j < 7; j++) {
    const a = j * Math.PI * 2 / 7 + rand() * 0.22;
    const u = Math.cos(a), v = Math.sin(a);
    const sun = (1 + u * dx + v * dz) / 2;
    const r = width * (0.59 + rand() * 0.12 + (far ? 0.06 : 0));
    const y = height * (0.19 + 0.26 * sun + rand() * 0.15);
    const i = vertex(u * r, y, v * r, 0x367247, 0.74 + sun * 0.4, u, v);
    rim.push({i, u, v, r, sun, y});
  }
  if (!far) {
    for (const p of rim) {
      const {u, v, r, sun} = p;
      const h = height * (0.52 + sun * 0.22 + rand() * 0.19);
      p.foot = vertex(u * r * 0.79, -0.18, v * r * 0.79, 0x335738, 0.55, u, v);
      p.shoulder = vertex(u * r * 0.7, h, v * r * 0.7, sun > 0.6 ? 0x679c46 : 0x418053, 1.12, u * 0.7, v * 0.7);
    }
  }
  for (let j = 0; j < rim.length; j++) {
    const p = rim[j], q = rim[(j + 1) % rim.length];
    if (far) m.indices.push(base, p.i, q.i, top, q.i, p.i);
    else {
      m.indices.push(p.foot, p.i, q.foot, q.foot, p.i, q.i);
      m.indices.push(top, q.shoulder, p.shoulder, p.i, p.shoulder, q.i, q.i, p.shoulder, q.shoulder);
    }
  }
  if (far) return m;

  // Four unequal side lobes. Sink their bases and the skirt above
  // into sloping turf. Leave breaks between the taller sprays.
  for (const j of [0, 1, 3, 5]) {
    const { u, v, sun } = rim[j];
    const spread = width * (0.39 + 0.13 * rand());
    const radius = 0.76 * width - spread;
    const h = height * (0.41 + sun * 0.21 + rand() * 0.32);
    const x = u * spread, z = v * spread;
    const color = j % 3 ? 0x4b8247 : 0x367351;
    const peak = vertex(x, h, z, color, 1.25, u * 0.3, v * 0.3);
    const foot = vertex(x, -0.26, z, color, 0.48, u, v);
    for (let k = 0; k < 5; k++) {
      const a = (k + rand() * 0.28) * Math.PI * 2 / 5;
      const dx = Math.cos(a), dz = Math.sin(a);
      vertex(x + dx * radius, h * (0.21 + 0.27 * rand()), z + dz * radius, color, 0.86, dx, dz);
      const r = radius * (0.54 + rand() * 0.3);
      vertex(x + dx * r, h * (0.62 + rand() * 0.28), z + dz * r, color, 1.16, dx * 0.62, dz * 0.62);
    }
    for (let k = 0; k < 5; k++) {
      const a = foot + 1 + 2 * k, b = foot + 1 + 2 * ((k + 1) % 5);
      m.indices.push(foot, a, b, a, a + 1, b, b, a + 1, b + 1, peak, b + 1, a + 1);
    }
  }
  // Short, leaf-cut shoots break the contour without a second batch.
  for (const { u, v, y, r, sun } of rim) {
    for (const side of [-1, 1]) {
      const h = height * (0.37 + sun * 0.25 + rand() * 0.26);
      const w = side * 0.12 * width;
      const color = sun > 0.5 ? 0x629849 : 0x42805a;
      const i = vertex(u * r * 0.7, y * 0.54, v * r * 0.7, color, 0.69, u, v);
      vertex(u * r, h * 0.78, v * r, color, 1.17, u, v);
      vertex(u * r - v * w, h * 0.69, v * r + u * w, color, 1, u, v);
      vertex(u * r * 1.04 - v * w, h, v * r * 1.04 + u * w, color, 1.21, u, v);
      if (side > 0) m.indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
      else m.indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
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
