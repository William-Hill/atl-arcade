// Art for the practice block. Keep all playable surfaces on their original
// meshes. The skyline and trees stand outside the collision boundary.
import * as THREE from "three";
import { createNpcView } from "./npc-view.js";
import { seededRandom } from "../level/geo/styles.js";
import { courtPaint, loftPaint, rampPaint } from "./park-paint.js";

function paint(mesh, map, project) {
  const geom = mesh.geometry;
  const p = geom.attributes.position;
  const uv = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, ...project(p.getX(i), p.getY(i), p.getZ(i)));
  }
  geom.setAttribute("uv", uv);
  mesh.material.map = map;
  mesh.material.color.set(0xffffff);
}

// Batch the solid trim, light standards and distant buildings by shape.
// These details never have to redraw in the sun's shadow map.
function instances(root, geometry, items, name) {
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial(), items.length);
  mesh.name = name;
  const obj = new THREE.Object3D();
  for (const [i, [x, y, z, w, h, d, color]] of items.entries()) {
    obj.position.set(x, y, z);
    obj.scale.set(w, h, d);
    obj.updateMatrix();
    mesh.setMatrixAt(i, obj.matrix);
    mesh.setColorAt(i, new THREE.Color(color));
  }
  root.add(mesh);
}

export function dressPark({ root, byId }, level, { spectators = true } = {}) {
  const trim = [], towers = [], leaves = [];
  const rand = seededRandom(404);
  const ink = 0x24334a, cream = 0xffebc6, gold = 0xffb31d;
  // Beyond the barriers the verge grounds the trees in overhead views.
  trim.push([0, -0.6, 0, 280, 1, 250, 0x7b9959]);
  const street = byId.get("street");
  paint(street, courtPaint(level), (x, y, z) => [0.5 + (z + street.position.z) / 16, 0.5 + x / 64]);
  const ramp = byId.get("quarter-pipe");
  paint(ramp, rampPaint(), (x, y, z) => [0.5 + z / 12, Math.atan2(x - 26, 3 - y) * 2 / Math.PI]);
  trim.push([29, 3.01, 0, 0.12, 0.1, 12, gold]);

  for (const o of level.objects) {
    const mesh = byId.get(o.id);
    if (o.kind === "building") {
      const south = o.position[2] > 0;
      const sign = south ? -1 : 1;
      const z = o.position[2] + 4 * sign;
      paint(mesh, loftPaint(south), (x, y, zLocal) => [0.5 + Math.sign(zLocal) * x / 64, 0.5 + y / 8]);
      mesh.receiveShadow = false;
      // A flat roof and end caps, with mullions and a sill casting relief
      // along the clerestory. Leave the mural uninterrupted below it.
      trim.push([0, 8, o.position[2], 64.3, 0.25, 8.4, ink], [0, 5.04, z, 64, 0.17, 0.35, cream]);
      for (let x = -32; x <= 32; x += 4) {
        trim.push([x, 6.5, z, 0.27, 3, 0.45, 0x94473b]);
        if (x % 16 === 0) trim.push([x, 2.5, z, 0.33, 5, 0.38, ink]);
      }
      for (let x = -26; x <= 26; x += 13) {
        trim.push([x, 8.6, z - sign * 2, 3.2, 1.2, 2, 0x536477]);
        for (let i = 0; i < 4; i++) trim.push([x, 8.26 + i * 0.2, z - sign * 0.98, 2.7, 0.1, 0.05, ink]);
      }
    } else if (o.kind === "ledge" || o.kind === "barrier") {
      const [x, y, z] = o.position;
      const [w, h, d] = o.size;
      mesh.material.color.set(ink);
      trim.push([x, y + h / 2 - 0.045, z, w + 0.025, 0.095, d + 0.025, gold]);
      if (o.kind === "ledge") {
        trim.push([x + 0.09, y - h / 2, z - 0.08, w + 0.36, 0.012, d + 0.34, 0x786b63]);
      } else {
        for (let i = -d / 2; i < d / 2; i += 2) trim.push([x, y, z + i + 1, w + 0.02, h, 0.07, 0x526177]);
      }
    } else if (o.kind === "ground" && o.id !== "street") {
      const [x, y, z] = o.position;
      const [w, h, d] = o.size;
      mesh.material.color.set(o.id === "deck" ? ink : 0xdcc8b7);
      const top = y + h / 2;
      if (o.id.startsWith("stair")) trim.push([x + w / 2 - 0.035, top, z, 0.07, 0.012, d, ink]);
      else for (let i = 2; i < w; i += 2) trim.push([x - w / 2 + i, top, z, 0.023, 0.008, d, 0x928783]);
    }
  }
  for (const side of [-1, 1]) {
    for (const z of [-8, 8]) {
      const x = side * 33;
      trim.push([x, 4, z, 0.15, 8, 0.15, ink], [x, 8, z, 0.35, 0.92, 2.2, ink]);
      for (let i = -2; i <= 2; i++) {
        for (const dy of [-0.19, 0.19]) trim.push([x - side * 0.18, 8 + dy, z + i * 0.4, 0.08, 0.28, 0.3, 0xfff1cd]);
      }
    }
    for (let z = -30; z <= 30; z += 3) {
      const x = side * (38 + rand() * 6);
      const y = 4 + rand() * 3;
      trim.push([x, y * 0.5, z, 0.5, y, 0.5, 0x624641]);
      for (let i = 0; i < 7; i++) {
        leaves.push([x + rand() * 4 - 2, y + rand() * 2, z + rand() * 4 - 2, 2.6, 2.3, 2.6,
          [0x1d7365, 0x4e9b53, 0x99bb49, 0x318357][i % 4]]);
      }
    }
    for (let z = -22; z <= 22; z += 1.5) {
      leaves.push([side * (35 + rand() * 2), 1, z, 2.2, 1.2 + rand() * 1.2, 1.7, rand() > 0.5 ? 0x318357 : 0x46884d]);
    }
    // Set back the taller towers. Layered setbacks form the crown.
    for (let i = -10; i <= 10; i++) {
      const x = side * (84 + rand() * 42);
      const z = i * 10;
      const crown = i === -2;
      const h = crown ? 27 : 10 + rand() * 14;
      const color = [0x596383, 0x6b9ebc, 0x42607c, 0xa77068][Math.floor(rand() * 4)];
      towers.push([x, h / 2, z, 10, h, 10, color]);
      for (let y = 8; y < h; y += 2.5) towers.push([x, y, z, 10.1, 0.35, 10.1, 0x38506a]);
      if (crown) {
        for (let k = 0; k < 6; k++) towers.push([x, h + k * 1.2, z, 10 - k * 1.5, 1.3, 10 - k * 1.5, gold]);
        towers.push([x, h + 7, z, 0.3, 6, 0.3, cream]);
      }
    }
  }
  // Place spectators on two balcony decks, clear of the skating surface
  // and above the chase camera. They share a single static instanced mesh.
  if (spectators) {
    const npcs = [];
    for (const [x, z, dir] of [[-11, -9.25, 1], [8, 13.25, -1]]) {
      trim.push([x, 5, z, 10, 0.22, 1.6, ink], [x, 6.12, z + dir * 0.76, 10, 0.09, 0.09, gold]);
      for (let i = -5; i <= 5; i++) trim.push([x + i, 5.6, z + dir * 0.76, 0.055, 1.05, 0.055, ink]);
      for (const i of [-4, -3.1, -1, 1.5, 2.4, 3.4]) {
        npcs.push({ id: npcs.length, type: "skater", x: x + i, y: 5.11, z, fx: rand() - 0.5, fz: dir, speed: 0, phase: 0 });
      }
    }
    const stand = createNpcView({ npcs });
    stand.sync({ npcs });
    stand.group.name = "park-spectators";
    root.add(stand.group);
  }
  instances(root, new THREE.BoxGeometry(), trim, "park-trim");
  instances(root, new THREE.BoxGeometry(), towers, "park-skyline");
  instances(root, new THREE.IcosahedronGeometry(1), leaves, "park-canopy");
}
