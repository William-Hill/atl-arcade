import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { rampMesh } from "../level/ramp.js";
import { sampleSpline } from "../level/splines.js";

// Builds Three.js meshes from level data. Paint is applied separately.
// The simulation never sees any of this.

function material(color) {
  return new THREE.MeshLambertMaterial({ color });
}

function boxMesh(o) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(o.size[0], o.size[1], o.size[2]), material(o.color ?? 0x888888));
  mesh.position.set(o.position[0], o.position[1], o.position[2]);
  mesh.castShadow = o.kind !== "ground";
  mesh.receiveShadow = true;
  return mesh;
}

function railCurve(spline) {
  if (spline.points) {
    const path = new THREE.CurvePath();
    for (let i = 0; i < spline.points.length - 1; i += 1) {
      path.add(new THREE.LineCurve3(new THREE.Vector3(...spline.points[i]), new THREE.Vector3(...spline.points[i + 1])));
    }
    return path;
  }
  return new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(...spline.start),
    new THREE.Vector3(...spline.control),
    new THREE.Vector3(...spline.end),
  );
}

function railMesh(o) {
  const mat = new THREE.MeshStandardMaterial({ color: o.color ?? 0xffc857, roughness: 0.4, metalness: 0.3 });
  const radius = o.radius ?? 0.05;
  // One draw per rail, including its supports. Their narrow shadow is
  // painted on the court so the posts do not shimmer at a distance.
  const parts = [new THREE.TubeGeometry(railCurve(o.spline), 48, radius, 8, false)];
  for (const [x, h, z] of sampleSpline(o.spline, 4)) {
    parts.push(new THREE.CylinderGeometry(radius * 0.7, radius * 0.7, h, 6).translate(x, h / 2, z));
  }
  return new THREE.Mesh(mergeGeometries(parts), mat);
}

function rampView(o) {
  const data = rampMesh(o, 16);
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(data.positions, 3));
  geom.setIndex(new THREE.BufferAttribute(data.indices, 1));
  geom.computeVertexNormals();
  const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ color: o.color ?? 0x4f9dde, roughness: 0.9, side: THREE.DoubleSide }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createLevelView(level) {
  const root = new THREE.Group();
  root.name = level.name;
  const byId = new Map();
  for (const o of level.objects) {
    let obj;
    if (o.size) obj = boxMesh(o);
    else if (o.kind === "rail") obj = railMesh(o);
    else if (o.kind === "ramp") obj = rampView(o);
    else continue;
    obj.name = o.id;
    root.add(obj);
    byId.set(o.id, obj);
  }
  return { root, byId };
}

export function createLevelLights() {
  const group = new THREE.Group();
  const sky = new THREE.HemisphereLight(0xe3f5ff, 0xffd9bf, 1.85);
  group.add(sky);
  const sun = new THREE.DirectionalLight(0xffecd4, 2.35);
  sun.name = "park-sun";
  sun.position.set(-26, 42, 23);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.normalBias = 0.025;
  sun.shadow.camera.left = -40;
  sun.shadow.camera.right = 40;
  sun.shadow.camera.top = 40;
  sun.shadow.camera.bottom = -40;
  sun.shadow.camera.far = 120;
  group.add(sun);
  return group;
}
