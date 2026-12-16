import { Color, Vector3 } from "three";
import { seededRandom } from "../level/geo/styles.js";

// Oversized rays and contrasting disks keep the species readable at speed.
// Lengths in meters, except rise and disk dimensions relative to head radius.
const FLOWERS = [
  { name: "coneflower", rays: 11, radius: 0.148, rise: -0.36, disk: 0.34, dome: 0.36, rim: 0xa43819, eye: 0xff9632 },
  { name: "black-eyed Susan", rays: 9, radius: 0.133, rise: 0.09, disk: 0.32, dome: 0.24, rim: 0x3b1721, eye: 0x6b3021 },
  { name: "aster", rays: 14, radius: 0.108, rise: 0.14, disk: 0.26, dome: 0.14, rim: 0xe97713, eye: 0xffec57 },
];

const RAYS = {
  summer: [0xff67ac, 0xffc62b, 0xa188ff],
  fall: [0xef6458, 0xff9f11, 0xb881ff],
  spring: [0xff9cc5, 0xffe177, 0xb2a1ff],
};
const turn = Math.PI * 2;
const up = new Vector3(0, 1, 0);
const direction = angle => new Vector3(Math.cos(angle), 0, Math.sin(angle));

// All three parts of a flower share the same wind weight at a joint.
// Roots stay fixed. The bloom moves as one, including its center.
export function meadowTemplate(species, season, far, alternate = false) {
  const m = { positions: [], colors: [], normals: [], indices: [], sway: [] };
  const rand = seededRandom(496 + species * 143 + (alternate ? 599 : 0));
  const detail = seededRandom(515 + species);
  const meshColor = new Color();
  function vertex(p, normal, color, value, sway = Math.max(0, p.y) * 0.34) {
    m.positions.push(p.x, p.y, p.z);
    m.normals.push(normal.x, normal.y, normal.z);
    meshColor.set(color).multiplyScalar(value).toArray(m.colors, m.colors.length);
    m.sway.push(sway);
    return m.sway.length - 1;
  }

  // Curved, tapering leaves. Dark roots, a light fold and a turned tip.
  function blade(root, angle, spread, rise, width, leaf) {
    const out = direction(angle);
    const across = direction(angle + Math.PI / 2);
    const n = up.clone().addScaledVector(out, 0.38).normalize();
    const middle = root.clone().addScaledVector(out, spread * 0.42).addScaledVector(up, rise * 0.72);
    const tip = root.clone().addScaledVector(out, spread).addScaledVector(up, rise).addScaledVector(across, 0.035);
    const a = vertex(root, n, leaf, 0.44);
    const b = vertex(middle.clone().addScaledVector(across, width), n, leaf, 0.78);
    const c = vertex(middle.addScaledVector(across, -width), n, leaf, 1.05);
    const d = vertex(tip, n, leaf, 1.38);
    if (far) {
      m.indices.push(a, b, c, c, b, d);
    } else {
      const ridge = middle.addScaledVector(across, width).addScaledVector(up, width * 0.48);
      const e = vertex(ridge, up, leaf, 1.27);
      m.indices.push(a, b, e, a, e, c, c, e, d, e, b, d);
    }
  }

  const grass = species < 0;
  const blades = far ? 10 : grass ? 38 : 37;
  for (let i = 0; i < blades; i++) {
    const angle = i * 2.4;
    const spread = 0.1 + 0.37 * detail();
    const root = direction(angle).multiplyScalar(detail() * 0.26);
    root.y = -0.13;
    const leaf = grass ? [0x659339, 0x90af46, 0x598543] : [0x548853, 0x89b747, 0x43846a];
    blade(root, angle, spread, 0.43 + 0.35 * detail() - spread * 0.43, far ? 0.15 : grass ? 0.036 : 0.048, leaf[i % 3]);
  }
  if (grass) return m;

  function stalk(root, head, angle) {
    const side = direction(angle).multiplyScalar(0.014);
    const n = up.clone().addScaledVector(side, 27).normalize();
    const a = vertex(root.clone().sub(side), n, 0x296040, 0.6);
    const b = vertex(root.clone().add(side), n, 0x296040, 0.8);
    const c = vertex(head.clone().sub(side), n, 0x82aa48, 0.95);
    const d = vertex(head.clone().add(side), n, 0x82aa48, 1.15);
    m.indices.push(a, b, c, c, b, d);
  }

  function bloom(head, angle, tilt, size, kind, tint) {
    const f = FLOWERS[kind];
    const r = size * f.radius;
    const color = new Color((RAYS[season] ?? RAYS.summer)[kind]);
    // A few lighter rays in the patch suggest flowers at different ages.
    color.lerp(new Color(0xfff8e3), (1.2 - tint) * (alternate ? 0.61 : 0.22));
    const axis = direction(angle).multiplyScalar(Math.sin(tilt)).addScaledVector(up, Math.cos(tilt));
    const tangent = direction(angle + Math.PI / 2);
    const across = new Vector3().crossVectors(axis, tangent);
    const sway = head.y * 0.34;
    function point(a, radius, lift, paint, value) {
      const out = tangent.clone().multiplyScalar(Math.cos(a)).addScaledVector(across, Math.sin(a));
      const p = head.clone().addScaledVector(out, radius * r).addScaledVector(axis, lift * r);
      const n = up.clone().lerp(axis, 0.32).addScaledVector(out, 0.18).normalize();
      return vertex(p, n, paint, value * tint, sway);
    }

    // The distant head keeps its tilt, center and color in a single fan.
    const sides = far ? 6 : 10;
    const center = point(0, 0, f.dome, f.eye, 1.45);
    for (let i = 0; i < sides; i++) {
      const a = i * turn / sides;
      if (far) point(a, 1.07, f.rise * 0.5, color, 1.55);
      else {
        point(a, f.disk * 0.72, f.dome * 0.74, f.eye, i % 2 ? 0.96 : 1.22);
        point(a, f.disk, -0.015, f.rim, 0.95);
      }
    }
    for (let i = 0; i < sides; i++) {
      const a = center + 1 + i * (far ? 1 : 2);
      const b = i === sides - 1 ? center + 1 : a + (far ? 1 : 2);
      m.indices.push(center, a, b);
      if (!far) m.indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
    if (far) return;

    // Each ray flares from underneath the disk, folds and rounds at its tip.
    const step = turn / f.rays;
    for (let i = 0; i < f.rays; i++) {
      const a = i * step + (detail() - 0.5) * 0.035;
      const w = step * (0.41 + detail() * 0.08);
      const length = 0.9 + detail() * 0.16;
      const end = f.rise + (detail() - 0.5) * 0.17;
      const root = point(a, 0.16, 0, color, 0.54);
      const left = point(a - w, 0.64, end * 0.28 + 0.04, color, 0.98);
      const right = point(a + w, 0.64, end * 0.28, color, 1.13);
      const shoulderL = point(a - w * 0.62, length * 0.93, end, color, 1.24);
      const tip = point(a, length, end + 0.02, color, 1.5);
      const shoulderR = point(a + w * 0.62, length * 0.93, end + 0.02, color, 1.31);
      m.indices.push(root, left, right, left, shoulderL, right, shoulderL, tip, right, right, tip, shoulderR);
    }
  }

  // A separate seed for fine detail keeps the same stems at both LODs.
  const count = (species === 2 ? 12 : 9) - (alternate ? 1 : 0);
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4 + rand() * 0.25;
    const radius = 0.50 * Math.sqrt((i + 0.25) / count);
    const head = direction(angle).multiplyScalar(radius);
    head.y = 0.74 + rand() * 0.27 - radius * 0.44 - (species === 2 ? 0.09 : 0);
    const root = direction(angle + 0.2).multiplyScalar(radius * 0.62);
    root.y = -0.09;
    stalk(root, head, angle);
    if (!far) {
      stalk(root, head, angle + Math.PI / 2);
      for (let j = 0; j < 3; j++) {
        const base = root.clone().lerp(head, 0.37 + j * 0.15);
        blade(base, angle + j * 2.7, 0.21 - j * 0.035, 0.10 + detail() * 0.10, 0.034, j === 1 ? 0x438950 : 0x639940);
      }
    }
    const kind = alternate ? (i % 4 === 1 ? (species + 2) % 3 : species)
      : i === 7 ? (species + 1) % 3 : species;
    bloom(head, angle + rand() * 0.8 - 0.4, 0.26 + rand() * 0.68, 0.76 + rand() * 0.33, kind, 0.85 + rand() * 0.35);
  }
  return m;
}
