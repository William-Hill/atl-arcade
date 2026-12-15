import * as THREE from "three";

const radius = 1.85;
let geometry;

// The chase camera stays outside this range. Only close-ups need to
// download the baked curls and expand them into line segments.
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
        const stroke = new THREE.MeshPhongMaterial({
          vertexColors: true,
          specular: 0x101010,
          shininess: 21,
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
  const data = new DataView(await response.arrayBuffer());
  const count = 16000;
  const segments = 8;
  // A glTF-space root (3 little-endian int16s) and 8 signed XYZ offsets.
  // All points are relative to the root so quantization never accumulates.
  const stride = 6 + segments * 3;
  if (data.byteLength !== count * stride) throw new Error("Unexpected curl data length");
  const vertices = new Float32Array(count * (segments + 1) * 3);
  const colors = new Float32Array(vertices.length);
  const normals = new Int8Array(vertices.length);
  const edges = new Uint32Array(count * segments * 2);
  const root = new THREE.Vector3();
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const center = new THREE.Vector3(0, 1.69, -0.015);
  for (let i = 0; i < count; i++) {
    const offset = i * stride;
    root.set(
      data.getInt16(offset, true) / 200000,
      1.74 + data.getInt16(offset + 2, true) / 200000,
      data.getInt16(offset + 4, true) / 200000,
    );
    // Approximate the crown as a dome. Bend its normals along each curl
    // so nearby strands catch the same light as the head turns.
    for (let j = 0; j <= segments; j++) {
      const k = i * (segments + 1) + j;
      point.copy(root);
      if (j > 0) {
        const p = offset + 6 + (j - 1) * 3;
        point.x += data.getInt8(p) / 10000;
        point.y += data.getInt8(p + 1) / 10000;
        point.z += data.getInt8(p + 2) / 10000;
      }
      normal.subVectors(point, root).multiplyScalar(9).add(root).sub(center);
      normal.transformDirection(bind).multiplyScalar(127).round().toArray(normals, 3 * k);
      point.applyMatrix4(bind).toArray(vertices, 3 * k);
      const c = 0.008 * (0.42 + j / segments);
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
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3, true));
  geo.setIndex(new THREE.BufferAttribute(edges, 1));
  return geo;
}
