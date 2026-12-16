// Painted surfaces for the practice block. All dimensions on the court are
// in metres. The camera at spawn looks up the page (+X), with +Z to its right.
import * as THREE from "three";
import { seededRandom } from "../level/geo/styles.js";
import { sampleSpline } from "../level/splines.js";

const ink = "#192844", cream = "#fff2d6", mango = "#ffb72d", berry = "#ee3874", pool = "#029eaa";

function painted(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  draw(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 2;
  return map;
}

function disc(c, x, y, r, color) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

function type(c, text, x, y, size, color, width) {
  c.save();
  c.translate(x, y);
  c.transform(1, 0, -0.2, 1, 0, 0);
  c.font = '1000 ' + size + 'px "Arial Black", sans-serif';
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.scale(width / c.measureText(text).width, 1);
  c.fillStyle = color;
  c.fillText(text, 0, 0);
  c.restore();
}

// A subtle aggregate pattern shared by the riding surface and the paint.
function grain(c) {
  const rand = seededRandom(404);
  const pixels = c.getImageData(0, 0, c.canvas.width, c.canvas.height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const v = (rand() - 0.5) * 23;
    data[i] += v;
    data[i + 1] += v;
    data[i + 2] += v;
  }
  c.putImageData(pixels, 0, 0);
}

function approaches(c, spline) {
  const path = sampleSpline(spline);
  c.lineJoin = "round";
  c.lineCap = "round";
  c.beginPath();
  for (const [x, , z] of path) c.lineTo(z, -x);
  for (const [width, color] of [[1.05, cream], [0.93, "#176278"], [0.73, "#238396"]]) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  // Narrow cast shadow, offset opposite the afternoon sun. Baked into
  // the court so a rail thinner than a shadow texel still reads.
  c.beginPath();
  for (const [x, y, z] of path) c.lineTo(z - y * 23 / 42, -x - y * 26 / 42);
  c.lineWidth = 0.1;
  c.strokeStyle = "#10244099";
  c.stroke();
  for (const [x, y, z] of sampleSpline(spline, 4)) {
    c.beginPath();
    c.moveTo(z, -x);
    c.lineTo(z - y * 23 / 42, -x - y * 26 / 42);
    c.lineWidth = 0.07;
    c.stroke();
  }
  // Each end can be ridden. Point the marks along the entry tangent.
  for (const end of [0, path.length - 1]) {
    const [x, , z] = path[end];
    const [nx, , nz] = path[end ? end - 1 : 1];
    c.save();
    c.translate(z, -x);
    c.rotate(Math.atan2(nz - z, nx - x));
    disc(c, 0, 0, 0.38, mango);
    disc(c, 0, 0, 0.23, ink);
    for (let i = 0; i < 3; i++) {
      c.translate(0, 0.62);
      c.beginPath();
      c.moveTo(-0.46, 0.3);
      c.lineTo(0, 0.02);
      c.lineTo(0.46, 0.3);
      c.lineCap = "butt";
      c.lineWidth = 0.16;
      c.strokeStyle = i === 0 ? mango : cream;
      c.stroke();
    }
    c.restore();
  }
}

export function courtPaint(level) {
  return painted(512, 2048, (c) => {
    c.translate(256, 1024);
    c.scale(32, 32);
    c.fillStyle = "#8a949f";
    c.fillRect(-8, -32, 16, 64);
    // Lanes at the edges and a faded centre-court seal.
    for (const sign of [-1, 1]) {
      c.save();
      c.scale(sign, 1);
      for (const [x, width, color] of [[5, 1, pool], [4.85, 0.085, cream], [5.75, 0.25, ink]]) {
        c.fillStyle = color;
        c.fillRect(x, -32, width, 64);
      }
      c.fillStyle = cream;
      for (let i = -30; i < 31; i += 2) c.fillRect(5.41, i, 0.08, 0.72);
      c.restore();
    }
    c.globalAlpha = 0.55;
    disc(c, 0, -1, 4.3, cream);
    disc(c, 0, -1, 4.2, "#778391");
    disc(c, 0, -1, 3.75, "#68798f");
    type(c, "ATL", -0.15, -0.75, 3.6, cream, 5.8);
    c.globalAlpha = 1;
    for (const obj of level.objects) if (obj.kind === "rail") approaches(c, obj.spline);
    // Preserve the curb shadow where the concrete meets the running lanes.
    c.fillStyle = "#15283e44";
    c.fillRect(5.84, -32, 0.16, 64);
    c.fillStyle = "#26345144";
    for (let i = -32; i < 32; i += 4) c.fillRect(-8, i, 16, 0.035);
    for (let i = -6; i <= 6; i += 4) c.fillRect(i, -32, 0.035, 64);
    grain(c);
  });
}

// A community mural in the lower bays of each brick loft. Work in the
// same 64 pixels per metre grid as the masonry and clerestory windows.
export function loftPaint(south) {
  return painted(4096, 512, (c) => {
    const rand = seededRandom(south ? 2026 : 1996);
    c.fillStyle = "#904b43";
    c.fillRect(0, 0, 4096, 512);
    for (let y = 0; y < 512; y += 8) {
      for (let x = y % 16 ? -10 : 0; x < 4096; x += 20) {
        c.fillStyle = ["#bc6449", "#cf7455", "#b45c45", "#c7694c"][Math.floor(rand() * 4)];
        c.fillRect(x, y, 19, 7);
      }
    }
    for (let x = 0; x < 4096; x += 256) {
      c.fillStyle = ink;
      c.fillRect(x + 26, 39, 204, 124);
      c.fillStyle = "#ffddb4";
      c.fillRect(x + 18, 32, 220, 9);
      c.fillRect(x + 18, 163, 220, 7);
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < 6; i++) {
          c.fillStyle = rand() < 0.08 ? "#ffcc84" : ["#638ca2", "#42677f", "#254559"][row];
          c.fillRect(x + 31 + 33 * i, 46 + row * 38, 30, 35);
        }
      }
    }
    c.save();
    c.beginPath();
    c.rect(0, 202, 4096, 274);
    c.clip();
    c.globalAlpha = 0.96;
    c.fillStyle = south ? "#123b57" : "#20305b";
    c.fillRect(0, 202, 4096, 274);
    for (let x = 0; x < 4096; x += 1024) {
      // Four continuous ribbons travel the full length of the building.
      for (const [i, color] of [pool, cream, mango, berry].entries()) {
        const y = 302 + i * 34;
        c.beginPath();
        c.moveTo(x, y);
        c.bezierCurveTo(x + 350, y - 345, x + 674, y + 345, x + 1024, y);
        c.strokeStyle = color;
        c.lineWidth = 35;
        c.stroke();
      }
      if (south) {
        // The opposite wall is a dogwood canopy, with the ribbons visible
        // between clusters of blossoms.
        for (let i = 0; i < 6; i++) {
          c.save();
          c.translate(x + 100 + i * 175, 245 + rand() * 190);
          c.rotate(rand() * Math.PI);
          const size = 26 + rand() * 45;
          for (let j = 0; j < 4; j++) {
            c.rotate(Math.PI / 2);
            c.fillStyle = j % 2 ? "#ffcccb" : cream;
            c.beginPath();
            c.ellipse(0, -size * 0.87, size * 0.7, size, 0, 0, Math.PI * 2);
            c.fill();
          }
          disc(c, 0, 0, size * 0.48, ink);
          disc(c, 0, 0, size * 0.32, mango);
          c.restore();
        }
        continue;
      }
      if (x === 0 || x === 2048) {
        disc(c, x + 510, 378, 160, mango);
        for (let i = 0; i < 44; i++) {
          const h = rand() * 155 + 42;
          c.fillStyle = ink;
          c.fillRect(x + i * 24, 480 - h, 25, h);
          c.fillStyle = pool;
          for (let j = 0; j < h - 22; j += 14) c.fillRect(x + i * 24 + 4, 488 - h + j, 12, 4);
        }
        continue;
      }
      c.save();
      c.translate(x + 775, 351);
      c.rotate(-0.2);
      disc(c, 0, 0, 126, ink);
      disc(c, 0, 0, 116, cream);
      disc(c, 0, 12, 89, "#ff6747");
      disc(c, -21, -5, 65, "#ff9960");
      c.fillStyle = "#007a76";
      c.beginPath();
      c.ellipse(42, -66, 55, 21, -0.5, 0, Math.PI * 2);
      c.fill();
      c.restore();
      const text = x === 1024 ? "ROLL ON" : "ATL";
      type(c, text, x + 323, 371, 210, ink, 558);
      type(c, text, x + 317, 356, 210, cream, 558);
    }
    c.restore();
    c.fillStyle = ink;
    c.fillRect(0, 476, 4096, 36);
    // Recessed bay doors at intervals between mural sections.
    for (const x of south ? [512, 1536, 3072] : [256, 2048, 2816]) {
      c.fillStyle = ink;
      c.fillRect(x - 129, 230, 258, 282);
      c.fillStyle = "#405672";
      for (let i = 0; i < 17; i++) c.fillRect(x - 110, 251 + i * 15, 220, 13);
      c.fillStyle = cream;
      c.fillRect(x - 110, 232, 220, 5);
      for (let i = 0; i < 4; i++) c.fillRect(x - 99 + i * 51, 325, 41, 24);
    }
  });
}

export function rampPaint() {
  return painted(1024, 384, (c) => {
    c.fillStyle = "#155475";
    c.fillRect(0, 0, 1024, 384);
    for (let i = 0; i < 3; i++) {
      c.strokeStyle = [pool, berry, mango][i];
      c.lineWidth = 36;
      c.beginPath();
      c.moveTo(0, 25 + i * 36);
      c.bezierCurveTo(420, 25 + i * 36, 604, 275 + i * 36, 1024, 275 + i * 36);
      c.stroke();
    }
    type(c, "SKATE ATL", 514, 191, 159, ink, 805);
    type(c, "SKATE ATL", 509, 179, 159, cream, 805);
    c.fillStyle = mango;
    c.fillRect(0, 0, 1024, 14);
    grain(c);
  });
}
