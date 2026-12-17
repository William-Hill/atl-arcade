// Apply the #484 pavement test to ribbon center lines, in millimetres.
import { readFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import { heightNear, isPavement, triangleGrid } from "../../../../src/render/overlay-depth.js";


const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "draco3d.decoder": await draco3d.createDecoderModule() });

// The triangles of a mesh node in world coordinates (9 numbers for each).
function triangles(node) {
  const m = node.getWorldMatrix();
  const out = [];
  for (const prim of node.getMesh().listPrimitives()) {
    const position = prim.getAttribute("POSITION");
    const index = prim.getIndices();
    const count = index ? index.getCount() : position.getCount();
    for (let i = 0; i < count; i++) {
      const [x, y, z] = position.getElement(index ? index.getScalar(i) : i, []);
      out.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
    }
  }
  return new Float32Array(out);
}


const doc = await io.read("assets/eastside/freedom-spawn/freedom-spawn.glb");
const panels = doc.getRoot().listNodes().filter(node => node.getMesh() && isPavement(node.getName()));
const grid = triangleGrid(panels.map(triangles));
for (const path of process.argv.slice(2)) {
  for (const frame of JSON.parse(readFileSync(path)).frames.filter(f => [190, 197, 200].includes(f.tick))) {
    const gaps = [];
    for (const { center, axis, edges } of frame.ribbons) {
      const [x, y, z] = center.map((v, i) => edges ? (v + axis[i]) / 2 : v);
      const h = heightNear(grid, x, y, z);
      if (h !== null) gaps.push(+(1000 * (y - h)).toFixed(2));
    }
    console.log(path, frame.tick, gaps);
  }
}
