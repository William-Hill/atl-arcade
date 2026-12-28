// #19. The floor art and the light pools are baked once in a local canvas.
// Low-poly spectators, lights and railings share a handful of instanced draws.
import * as THREE from "three";

const cyan = 0x43f6ed;
const pink = 0xff508f;
const honey = 0xffd676;
const TAU = Math.PI * 2;

function texture(w, h, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext("2d"), w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function maple(g, w, h) {
  g.fillStyle = "#763f47";
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 12) {
    for (let x = -((y * 41) % 147); x < w; x += 148) {
      const light = 54 + Math.sin(x * 17 + y * 3) * 5;
      g.fillStyle = `hsl(24 60% ${light}%)`;
      g.fillRect(x, y, 147, 11);
      g.fillStyle = "#ffdd9228";
      g.fillRect(x, y + 1, 147, 2);
    }
  }
  g.translate(w / 2, h / 2);
  for (const [scale, width, ink] of [[0.9, 40, "#172043"], [0.9, 8, "#ffde84"], [0.7, 9, "#a03657"], [0.68, 4, "#fff1ba"], [0.36, 30, "#172043"], [0.33, 8, "#ffe686"]]) {
    g.beginPath();
    g.ellipse(0, 0, w * 0.48 * scale, h * 0.465 * scale, 0, 0, TAU);
    g.strokeStyle = ink;
    g.lineWidth = width;
    g.stroke();
  }
  g.save();
  g.rotate(Math.PI / 2);
  g.fillStyle = "#192148";
  g.textAlign = "center";
  g.font = "italic 1000 126px system-ui";
  g.fillText("ATL", 0, 42);
  g.restore();
  for (let i = 0; i < 14; i++) {
    const a = i * TAU / 14;
    const x = w * 0.416 * Math.cos(a), y = h * 0.397 * Math.sin(a);
    const pool = g.createRadialGradient(x, y, 0, x, y, 264);
    pool.addColorStop(0, i % 2 ? "#ff217abf" : "#32e7ffaf");
    pool.addColorStop(1, "#883ca200");
    g.fillStyle = pool;
    g.fillRect(x - 264, y - 264, 528, 528);
  }
}

// The camera can see over the low boards, but cannot sit among the fans.
// Intersect its segment from the skater with the vertical oval at the
// boards. Return distance along the 3D ray for the usual swing and clip.
export function galleryDistance({ rx, rz }, from, to) {
  const x = from[0] / rx, z = from[2] / rz;
  const u = to[0] / rx, v = to[2] / rz;
  if (u * u + v * v < 1) return Infinity;
  const dx = u - x, dz = v - z;
  const a = dx * dx + dz * dz;
  if (!a) return 0;
  const b = x * dx + z * dz;
  const c = Math.min(0, x * x + z * z - 1);
  const t = (Math.sqrt(b * b - a * c) - b) / a;
  return t * Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
}

export function createRinkView(level) {
  const { rx, rz } = level.rink;
  const root = new THREE.Group();
  root.name = level.name;
  const boxes = [], lights = [], heads = [], bodies = [];
  const piece = (list, p, s, c, yaw = 0, lean = 0) => list.push({ p, s, c, yaw, lean });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(50, 30), new THREE.MeshStandardMaterial({ map: texture(2048, 1024, maple), roughness: 0.65 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  for (const panel of level.objects.slice(1)) {
    const [x, , z] = panel.position, w = panel.size[0];
    piece(boxes, panel.position, panel.size, 0x202140, panel.angleY);
    piece(lights, [x, 1.28, z], [w, 0.053, 0.35], cyan, panel.angleY);
    piece(lights, [x, 0.18, z], [w, 0.07, 0.35], pink, panel.angleY);
    piece(boxes, [x, 0.75, z], [w * 0.9, 0.69, 0.34], 0x623478, panel.angleY);
    piece(boxes, [x * 1.14, 0.55, z * 1.14], [w * 1.18, 1.08, 3.5], 0x131933, panel.angleY);
  }
  // Spectators stand behind the boards on a raised gallery. Vary the
  // silhouettes, jersey colours and raised hands without skinning a crowd.
  const shirts = [0xb24292, 0xf1a04c, 0x4995ee, 0x2eb2b8, 0x7544bd, 0xf06666];
  const skins = [0x80442e, 0xc17e58, 0x57362d, 0xf5bd92, 0xa8613f];
  const people = 112;
  for (let i = 0; i < people; i++) {
    const a = TAU * i / people + Math.sin(i * 37) * 0.007;
    const x = (rx + 1.2) * Math.cos(a), z = (rz + 1.2) * Math.sin(a);
    const yaw = Math.atan2(-x, -z);
    const h = 2.56 + 0.12 * Math.sin(i * 11);
    const skin = skins[i % skins.length], shirt = shirts[(i * 7 + Math.floor(i / 7)) % shirts.length];
    piece(bodies, [x, h - 0.52, z], [0.52, 0.86, 0.34], shirt, yaw);
    piece(heads, [x, h, z], [0.37, 0.44, 0.37], skin, yaw);
    piece(heads, [x, h + 0.16, z], [0.4, i % 4 ? 0.21 : 0.38, 0.4], 0x221628, yaw);
    for (const side of [-1, 1]) {
      piece(bodies, [x + Math.cos(yaw) * side * 0.125, h - 1.1, z - Math.sin(yaw) * side * 0.125], [0.2, 0.7, 0.24], 0x302945, yaw);
      const high = (i + side) % 4 === 0;
      const offset = side * (high ? 0.39 : 0.3);
      piece(bodies, [x + Math.cos(yaw) * offset, h - (high ? 0.03 : 0.54), z - Math.sin(yaw) * offset], [0.15, 0.62, 0.15], skin, yaw, -side * (high ? 0.45 : 0.14));
    }
  }

  // Dark acoustic ceiling, perimeter ribbons and a central mirror ball.
  piece(boxes, [0, 9.1, 0], [60, 0.2, 40], 0x171331);
  for (const sign of [-1, 1]) {
    for (const vertical of [false, true]) {
      const x = vertical ? sign * 29 : 0, z = vertical ? 0 : sign * 19;
      const yaw = vertical ? Math.PI / 2 : 0, length = vertical ? 40 : 60;
      piece(boxes, [x, 4.5, z], [length, 9, 0.35], 0x282152, yaw);
      for (let i = 0; i < 4; i++) piece(lights, [x, 3.4 + i * 0.25, z], [length, 0.08, 0.42], [pink, honey, cyan, 0x9966ff][i], yaw);
      for (let i = -3; i <= 3; i++) {
        const d = length * i / 7;
        piece(boxes, [x + (vertical ? 0 : d), 5.5, z + (vertical ? d : 0)], [0.36, 7, 0.51], 0x161735, yaw);
      }
    }
  }
  for (let i = -6; i <= 6; i++) {
    piece(boxes, [i * 4.5, 8.5, 0], [0.25, 0.35, 38], 0x392c59);
    for (const d of [-1, 1]) piece(lights, [i * 4.5, 8.3, d * 8.5], [0.19, 0.07, 12], i % 2 ? pink : cyan);
  }
  piece(boxes, [0, 8, 0], [0.1, 2, 0.1], 0x555877);
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 2), new THREE.MeshPhongMaterial({ color: 0xbfcaff, flatShading: true, shininess: 18, specular: 0xffffff }));
  ball.position.y = 6.45;
  root.add(ball);
  const marquee = texture(1024, 256, (g, w, h) => {
    g.fillStyle = "#130f31";
    g.fillRect(0, 0, w, h);
    g.textAlign = "center";
    g.fillStyle = "#ff629b";
    g.font = "italic 950 144px system-ui";
    g.fillText("SKATE ATL", w / 2, 154);
    g.fillStyle = "#59fff6";
    g.font = "800 48px system-ui";
    g.fillText("R I N K   F I N A L E", w / 2, 226);
  });
  for (const side of [-1, 1]) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), new THREE.MeshBasicMaterial({ map: marquee }));
    sign.position.set(side * 28.6, 6.2, 0);
    sign.rotation.y = -side * Math.PI / 2;
    root.add(sign);
    const fill = new THREE.PointLight(side === 1 ? pink : cyan, 23, 16);
    fill.position.set(0, 4.4, side * 4);
    root.add(fill);
  }

  function batch(name, geometry, material, items) {
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    const node = new THREE.Object3D();
    mesh.name = name;
    items.forEach(({ p, s, c, yaw, lean }, i) => {
      node.position.set(...p);
      node.scale.set(...s);
      node.rotation.set(0, yaw, lean);
      node.updateMatrix();
      mesh.setMatrixAt(i, node.matrix);
      mesh.setColorAt(i, new THREE.Color(c));
    });
    root.add(mesh);
    return mesh;
  }
  const cube = new THREE.BoxGeometry(), matte = new THREE.MeshLambertMaterial();
  batch("rink-shell", cube, matte, boxes);
  batch("rink-lights", cube, new THREE.MeshBasicMaterial(), lights);
  const lit = new THREE.MeshBasicMaterial();
  const fans = batch("rink-fans", new THREE.CylinderGeometry(0.48, 0.43, 1, 7), lit, bodies);
  const hair = batch("rink-heads", new THREE.IcosahedronGeometry(0.5, 0), lit, heads);
  function updateRink(time) {
    const bounce = 0.035 * Math.sin(time * 10);
    fans.position.y = hair.position.y = bounce;
    ball.rotation.y = time * 0.44;
  }
  const cameraBoundary = (from, to) => galleryDistance(level.rink, from, to);
  return { root, rink: { people, lights: lights.length }, updateRink, cameraBoundary };
}
