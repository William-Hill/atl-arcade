import * as THREE from "three";
import { createCarView } from "../src/render/car-view.js";
import { CAR_KINDS } from "../src/sim/traffic/traffic.js";

// Fraction of the union silhouette lost/gained, or changed by > 16 in any channel.
function difference(a, b) {
  let pixels = 0, outline = 0, changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (!a[i + 3] && !b[i + 3]) continue;
    pixels++;
    if (a[i + 3] !== b[i + 3]) outline++;
    if ([0, 1, 2, 3].some(k => Math.abs(a[i + k] - b[i + k]) > 16)) changed++;
  }
  return { pixels, outline: outline / pixels, changed: changed / pixels };
}

export function compareCars() {
  const renderer = new THREE.WebGLRenderer({ alpha: true });
  renderer.setSize(1920, 1080);
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xfff2d6, 2);
  sun.position.set(5, 10, 4);
  scene.add(sun, new THREE.HemisphereLight(0xffffff, 0xcdd8ff, 1.3));

  const sheet = document.createElement("canvas");
  sheet.width = 1920;
  sheet.height = 1080;
  document.body.append(sheet);
  const ctx = sheet.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#162132";
  ctx.fillRect(0, 0, 1920, 1080);
  ctx.fillStyle = "#faf6eb";
  ctx.font = "bold 30px sans-serif";
  ctx.fillText("TOON    /    70 m     •     1920 × 1080", 36, 48);
  ctx.font = "22px sans-serif";
  ctx.fillText("Each pair shows LOD0 on the left and LOD1 on the right", 1150, 48);
  for (const [title, x] of [["Side · native", 304], ["Side · 2×", 810], ["Front · 2×", 1340], ["Rear · native", 1720]]) {
    ctx.fillText(title, x, 99);
  }

  const rows = [];
  for (const [index, kind] of CAR_KINDS.entries()) {
    const y = 122 + index * 136;
    ctx.fillStyle = "#faf6eb";
    ctx.fillText(kind.replace("_", " "), 36, y + 70);
    for (const [yaw, x, width] of [[0, 540, 180], [-65, 1270, 110], [75, 1722, 96]]) {
      const car = { kind, color: [3, 4, 7, 6, 0, 5, 0][index], x: 0, y: 0, z: 0, yaw: yaw * Math.PI / 180 };
      const view = createCarView([car]);
      scene.add(view.mesh);
      const copies = [], lods = [];
      function render(distance, time, column, sample = true) {
        camera.position.set(0, 3.5, distance);
        camera.lookAt(0, 1.85, 0);
        view.update(camera.position, [], {}, time);
        renderer.render(scene, camera);
        if (sample) {
          copies.push(view.fade.copiesUsed);
          lods.push(view.info.lod0);
        }
        const gl = renderer.getContext();
        const pixels = new Uint8Array(180 * 64 * 4);
        gl.readPixels(870, 508, 180, 64, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        if (column !== undefined) {
          function crop(left, top, scale) {
            ctx.fillStyle = "#c4cdd5";
            ctx.fillRect(left, top, width * scale, 64 * scale);
            ctx.drawImage(renderer.domElement, 960 - width / 2, 508, width, 64, left, top, width * scale, 64 * scale);
          }
          if (yaw === 75) crop(x + column * (width + 2), y + 32, 1);
          else crop(x + column * (width * 2 + 2), y, 2);
          if (yaw === 0) crop(158 + column * 182, y + 32, 1);
        }
        return pixels;
      }
      // A one-millimeter step crosses the real threshold with negligible parallax.
      const near = render(69.999, 0, 0);
      render(70, 0.1, undefined, false);
      const half = render(70, 0.25);
      const far = render(70, 0.41, 1);
      rows.push({ kind, yaw, copies, lods,
        ...difference(near, far), midChanged: difference(near, half).changed });
      scene.remove(view.mesh);
      view.mesh.dispose();
      view.mesh.material.dispose();
    }
  }
  renderer.dispose();
  return rows;
}
