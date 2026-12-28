import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { loadLevel } from "../../src/level/levels.js";
import { getDracoLoader } from "../../src/render/skater-model.js";
import { createLandmarksView } from "../../src/render/landmarks-view.js";
import { lodGroups, sharedTextures } from "../../src/render/landmark-models.js";

export async function sheets(models, angles) {
  const loader = new GLTFLoader().setDRACOLoader(getDracoLoader());
  loader.pluginCallbacks.unshift(sharedTextures());
  const rows = { bridges: [], buildings: [], templates: [] };
  for (const name of models) {
    const { scene } = await loader.loadAsync(new URL("/assets/landmark-ride/" + name, location.href).href);
    const model = new THREE.Group();
    for (const levels of lodGroups(scene.children).values()) model.add(levels[0].node);
    rows[name.startsWith("bridge-") ? "bridges" : "buildings"].push([name, model]);
  }
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  const view = createLandmarksView(await loadLevel("beltline"), { renderer, look: "pbr" });
  await view.ready;
  if (view.info.pbr !== 2) throw Error("Missing near-detail landmark materials");
  for (const lod of view.root.children.filter(o => o.isLOD)) {
    // Keep model-relative angles, but retain world height for overhang shading.
    const near = lod.levels[0].object;
    near.removeFromParent();
    near.position.y += lod.position.y;
    rows.templates.push([lod.name, near]);
  }
  if (rows.templates.length !== 2) throw Error("Missing landmark template");

  const width = 320, height = 192;
  renderer.setSize(width * 2, height * 2);
  renderer.setClearColor(0xe4ebf2);
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xfff1d9, 2.1);
  sun.position.set(5, 9, 4);
  scene.add(sun, new THREE.HemisphereLight(0xffffff, 0xc3c0be, 2));
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 5000);
  const outputs = {};
  for (const [family, list] of Object.entries(rows)) {
    const sheet = document.createElement("canvas");
    sheet.width = width * angles.length;
    sheet.height = (height + 24) * list.length;
    const ctx = sheet.getContext("2d");
    ctx.fillStyle = "#152538";
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.fillStyle = "white";
    ctx.font = "14px sans-serif";
    for (const [i, [name, model]] of list.entries()) {
      scene.add(model);
      model.updateMatrixWorld(true);
      const center = new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3());
      const y = i * (height + 24);
      ctx.fillText(name, 8, y + 17);
      for (const [j, [az, el]] of angles.entries()) {
        camera.position.setFromSphericalCoords(1000, (90 - el) * Math.PI / 180, az * Math.PI / 180).add(center);
        camera.lookAt(center);
        camera.updateMatrixWorld();
        const box = new THREE.Box3();
        const point = new THREE.Vector3();
        model.traverse(mesh => {
          if (!mesh.isMesh) return;
          const matrix = new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
          const attr = mesh.geometry.attributes.position;
          for (let k = 0; k < attr.count; k++) box.expandByPoint(point.fromBufferAttribute(attr, k).applyMatrix4(matrix));
        });
        if (box.isEmpty()) throw Error("No geometry for " + name);
        const mid = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const scale = Math.max(size.x / width, size.y / height) * 0.55;
        camera.left = mid.x - width * scale;
        camera.right = mid.x + width * scale;
        camera.top = mid.y + height * scale;
        camera.bottom = mid.y - height * scale;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
        ctx.drawImage(renderer.domElement, width * j, y + 24, width, height);
      }
      scene.remove(model);
    }
    outputs[family + ".png"] = sheet.toDataURL().split(",")[1];
  }
  renderer.dispose();
  return outputs;
}
