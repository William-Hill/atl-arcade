import * as THREE from "three";
import { seededRandom } from "../level/geo/styles.js";
import { LEAF_SHAPE_OF } from "./leaf-cut.js";

// Two sprig silhouettes per species. The red channel shades the leaf,
// green marks petals, blue marks their centers. Alpha cuts
// the entire twig in the beauty, shadow and normal passes.
const cell = 128;
const circle = Math.PI * 2;

function surface(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext("2d");
}

function leaf(c, length, width, light, maple = false) {
  c.beginPath();
  if (maple) {
    for (const [u, v] of [[0, 0], [0.13, -1], [0.27, -0.66], [0.62, -1.26], [0.58, -0.48], [1, 0],
      [0.58, 0.48], [0.62, 1.26], [0.27, 0.66], [0.13, 1]]) c.lineTo(u * length, v * width);
  } else {
    c.moveTo(0, 0);
    c.bezierCurveTo(length * 0.28, -width * 1.46, length * 0.66, -width, length, 0);
    c.bezierCurveTo(length * 0.67, width * 0.77, length * 0.38, width * 1.6, 0, 0);
  }
  c.closePath();
  c.fillStyle = `rgb(${light},0,0)`;
  c.fill();
  c.save();
  c.clip();
  c.fillStyle = "rgba(255,0,0,0.23)";
  c.fillRect(0, -2 * width, length, 2 * width);
  c.fillStyle = "rgba(255,0,0,0.42)";
  c.fillRect(0, -0.5, length * 0.87, 1);
  c.restore();
}

function flowers(c, species, rand) {
  const cluster = species === "myrtle";
  const petals = cluster ? 5 : species === "dogwood" ? 4 : 8;
  for (let i = 0; i < (cluster ? 12 : 1); i++) {
    c.save();
    if (cluster) c.translate((rand() - 0.5) * 36, (rand() - 0.5) * 26);
    const r = (cluster ? 6 : 16) * (0.76 + rand() * 0.38);
    c.rotate(rand() * circle);
    for (let k = 0; k < petals; k++) {
      c.rotate(circle / petals);
      c.fillStyle = `rgb(${90 + rand() * 155},255,0)`;
      c.beginPath();
      c.ellipse(r * 0.56, 0, r * 0.57, r * (petals === 4 ? 0.42 : 0.31), 0, 0, circle);
      c.fill();
    }
    c.fillStyle = "rgb(255,255,128)";
    c.beginPath();
    c.arc(0, 0, r * 0.19, 0, circle);
    c.fill();
    c.restore();
  }
}

function sprig(c, species, rand) {
  const needle = species === "pine";
  const narrow = species === "oak";
  const broad = species === "magnolia";
  const count = needle ? 16 : narrow ? 12 : 9;
  const buds = [];
  for (let i = 0; i < count; i++) {
    const angle = circle * (i + rand() * 0.63) / count;
    const reach = 32 + rand() * 29;
    c.save();
    c.translate(96, 96);
    c.rotate(angle);
    c.strokeStyle = "rgb(65,0,0)";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(reach, 0);
    c.stroke();
    const pairs = needle ? 11 : 6;
    for (let j = 0; j <= pairs; j++) {
      c.save();
      c.translate(reach * j / pairs, 0);
      if (j !== pairs) c.rotate((j % 2 ? 1 : -1) * (0.58 + rand() * 0.76));
      const length = (broad ? 36 : 31) * (0.64 + rand() * 0.46);
      const width = length * (needle ? 0.068 : narrow ? 0.19 : broad ? 0.37 : 0.30);
      leaf(c, length, width, 57 + rand() * 74 + j / pairs * 95, species === "street");
      c.restore();
    }
    if (i % 2 === 0) buds.push([Math.cos(angle) * reach, Math.sin(angle) * reach]);
    c.restore();
  }
  if (!["magnolia", "myrtle", "dogwood"].includes(species)) return;
  for (const [x, y] of buds) {
    c.save();
    c.translate(96 + x, 96 + y);
    flowers(c, species, rand);
    c.restore();
  }
}

// Build once alongside the GLB upload. Each row follows the integer
// species id in the Blender mesh. The fractional seed selects a column.
export async function leafAtlas(next) {
  const c = surface(cell * 2, cell * Object.keys(LEAF_SHAPE_OF).length);
  for (const [species, id] of Object.entries(LEAF_SHAPE_OF)) {
    if (next) await next();
    for (let col = 0; col < 2; col++) {
      c.save();
      c.translate(cell * col, cell * (id - 1));
      c.beginPath();
      c.rect(2, 2, cell - 4, cell - 4);
      c.clip();
      c.scale(cell / 192, cell / 192);
      sprig(c, species, seededRandom(8841 + id * 4 + col));
      c.restore();
    }
  }
  const atlas = new THREE.CanvasTexture(c.canvas);
  atlas.flipY = false;
  return atlas;
}

// A seamless layer of small overlapping leaves inside the silhouettes.
// Its coordinates are anchored to the crown, so it follows the wind.
export function crownTexture() {
  const size = 256;
  const c = surface(size, size);
  const rand = seededRandom(226);
  // Leave the gaps transparent. Mips average neighboring leaves back
  // together once the holes are smaller than a pixel.
  for (let i = 0; i < 515; i++) {
    const x = rand() * size, y = rand() * size;
    const a = rand() * circle, length = 12 + rand() * 25;
    // Group leaves into lit and shaded sprays on a periodic field, so
    // wrapping the texture never cuts a cluster in half.
    const spray = Math.cos(circle * (2 * x + y) / size) * Math.cos(circle * (x - 2 * y) / size);
    const light = 71 + rand() * 112 + spray * 51;
    const offsets = t => t < length ? [0, size] : t + length > size ? [0, -size] : [0];
    for (const dx of offsets(x)) for (const dy of offsets(y)) {
      c.save();
      c.translate(x + dx, y + dy);
      c.rotate(a);
      leaf(c, length, length * 0.31, light);
      c.restore();
    }
  }
  const undercoat = new THREE.CanvasTexture(c.canvas);
  undercoat.wrapS = undercoat.wrapT = THREE.RepeatWrapping;
  return undercoat;
}
