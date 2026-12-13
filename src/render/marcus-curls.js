import * as THREE from "three";

const radius = 1.85;
let geometry;

// The chase camera stays outside this range. Only close-ups need to
// download the curl roots and expand them into line segments.
export function prepareCurls(mesh) {
  const { skeleton } = mesh;
  const index = skeleton.bones.findIndex((b) => b.name.endsWith("Head"));
  if (index < 0) return;
  const head = skeleton.bones[index];
  const point = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const previous = mesh.onBeforeRender;
  mesh.onBeforeRender = function (renderer, scene, camera, ...rest) {
    previous.call(this, renderer, scene, camera, ...rest);
    point.setFromMatrixPosition(head.matrixWorld);
    eye.setFromMatrixPosition(camera.matrixWorld);
    if (point.distanceTo(eye) > radius * camera.zoom) return;
    mesh.onBeforeRender = previous;
    const bind = skeleton.boneInverses[index].clone().multiply(mesh.bindMatrix);
    geometry ??= buildCurls(bind);
    geometry
      .then((geo) => {
        const stroke = new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.48,
          depthWrite: false,
        });
        const curls = new THREE.LineSegments(geo, stroke);
        curls.name = "Tempo short coils";
        const group = new THREE.LOD();
        group.addLevel(curls, 0);
        group.addLevel(new THREE.Group(), radius);
        head.add(group);
      })
      .catch((err) => {
        geometry = null;
        console.warn("Marcus uses the sculpted curls", err);
      });
  };
}

async function buildCurls(bind) {
  const url = new URL("../../assets/skaters/marcus/coils.bin", import.meta.url);
  const response = await fetch(url);
  if (!response.ok) throw new Error("Crown samples HTTP " + response.status);
  const data = new Int16Array(await response.arrayBuffer());
  if (data.length !== 16000 * 9) throw new Error("Unexpected crown sample count");
  // Each Blender sample stores a root relative to the crown, the
  // surface normal and a tangent as three signed 16-bit triples.
  const count = data.length / 9;
  const segments = 8;
  const vertices = new Float32Array(count * (segments + 1) * 3);
  const colors = new Float32Array(vertices.length);
  const edges = new Uint32Array(count * segments * 2);
  const root = new THREE.Vector3();
  const u = new THREE.Vector3();
  const n = new THREE.Vector3();
  const v = new THREE.Vector3();
  const point = new THREE.Vector3();
  function read(i, target) {
    return target.set(data[i], data[i + 2], -data[i + 1]).divideScalar(32767);
  }
  let state = 721;
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < count; i++) {
    read(i * 9, root).divideScalar(6);
    root.y += 1.74;
    read(i * 9 + 3, n);
    read(i * 9 + 6, u);
    v.crossVectors(n, u);
    const sweep = 4.5 + random() * 5;
    const size = 0.00064 + 0.00068 * random();
    const sheen = (0.003 + 0.027 * random() ** 4) * (0.75 + 0.45 * n.y);
    for (let j = 0; j <= segments; j++) {
      const t = j / segments;
      const a = t * sweep;
      const k = i * (segments + 1) + j;
      point
        .copy(root)
        .addScaledVector(n, size * t * (8 - 4.2 * t))
        .addScaledVector(u, size * 1.16 * (Math.cos(a) - 1))
        .addScaledVector(v, size * 1.16 * Math.sin(a))
        .applyMatrix4(bind)
        .toArray(vertices, 3 * k);
      const c = sheen * (0.7 + 0.7 * t);
      colors[3 * k] = c;
      colors[3 * k + 1] = 0.79 * c;
      colors[3 * k + 2] = 0.72 * c;
      if (j < segments) {
        edges[2 * (i * segments + j)] = k;
        edges[2 * (i * segments + j) + 1] = k + 1;
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(edges, 1));
  return geo;
}
