// Measures the render meshes against their colliders (#286). Prints JSON:
// - the trunk radius of each tree species and variant, procedural (low
//   tier) and GLB (high tier), in the trunk band (TREE_TRUNK_BAND): over
//   the root flare, below the first branches. `bodyBand` is the widest bark
//   in the full body band, with the flare, the lean and the low branches;
// - the kit lamp pole radius;
// - the car model half width and half length (the GLB is scaled to the
//   CAR_SIZE length, src/render/car-models.js).
// Each shape also gets its colliders: `baseline*` is the collider before
// #286 (PROP_SOLID, CAR_SIZE), `current*` is the one in the skater ground
// now (with the reach pad, src/level/ground.js and carGroundSampler).
// The band starts over the root flare: the skates roll over the roots.
//   node scripts/collider-fit.mjs
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import { Matrix4, Vector3 } from "three";
import { TREE_SPECIES, TREE_TRUNK_BAND, TREE_TRUNK_RADIUS, TREE_VARIANTS, treeTemplate } from "../src/level/geo/trees.js";
import { TREE_KIND } from "../src/level/geo/tree-placement.js";
import { CAR_MODEL_HALF_WIDTH, CAR_SIZE } from "../src/sim/traffic/traffic.js";
import { BODY_REACH_PAD } from "../src/sim/skate/constants.js";
import { PROP_SOLID } from "../src/level/geo/props.js";

const BAND = [0.1, 1.9]; // m over the base: over the roots, to the head.
const r2 = (v) => Math.round(v * 1000) / 1000;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "draco3d.decoder": await draco3d.createDecoderModule() });

// Each mesh node in world space: { name: { positions, indices, attrs } }.
async function readGlb(path, attrName = null) {
  const doc = await io.read(path);
  const out = {};
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = new Matrix4().fromArray(node.getWorldMatrix());
    const positions = [];
    const indices = [];
    const attrs = [];
    for (const prim of mesh.listPrimitives()) {
      const base = positions.length / 3;
      const pos = prim.getAttribute("POSITION");
      const extra = attrName ? prim.getAttribute(attrName) : null;
      for (let i = 0; i < pos.getCount(); i += 1) {
        const p = new Vector3().fromArray(pos.getElement(i, [])).applyMatrix4(m);
        positions.push(p.x, p.y, p.z);
        attrs.push(extra ? extra.getElement(i, []) : null);
      }
      const idx = prim.getIndices();
      if (idx) for (let i = 0; i < idx.getCount(); i += 1) indices.push(base + idx.getScalar(i));
    }
    out[node.getName()] = { positions, indices, attrs };
  }
  return out;
}

// Points along the edges of the triangles whose 3 vertices pass keep(i), so a
// tube with only end rings is measured along its length.
function edgePoints({ positions, indices }, keep = () => true, steps = 24) {
  const out = [];
  const at = (i) => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
  for (let t = 0; t < indices.length; t += 3) {
    const tri = [indices[t], indices[t + 1], indices[t + 2]];
    if (!tri.every(keep)) continue;
    for (let e = 0; e < 3; e += 1) {
      const a = at(tri[e]);
      const b = at(tri[(e + 1) % 3]);
      for (let k = 0; k <= steps; k += 1) {
        const u = k / steps;
        out.push({ x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, z: a[2] + (b[2] - a[2]) * u });
      }
    }
  }
  return out;
}

// The largest horizontal distance from the y axis in the band.
function maxRadius(points, [y0, y1] = BAND) {
  let r = 0;
  for (const p of points) if (p.y >= y0 && p.y <= y1) r = Math.max(r, Math.hypot(p.x, p.z));
  return r;
}

// Procedural trees: the trunk is the bark color (src/level/geo/trees.js)
// times a shade in [0.8, 1]. The colors are linear, so each channel is the
// sRGB bark ^ 2.2 times the same factor.
const BARK_OF = { oak: [0.36, 0.28, 0.22], pine: [0.42, 0.3, 0.22], magnolia: [0.38, 0.34, 0.3], myrtle: [0.66, 0.56, 0.48], dogwood: [0.4, 0.33, 0.28], street: [0.44, 0.4, 0.36] };
function isBark(c, srgb) {
  const bark = srgb.map((v) => Math.pow(v, 2.2));
  const k = c[0] / bark[0];
  return k > 0.6 && k < 1.01 && Math.abs(c[1] / bark[1] - k) < 2e-3 && Math.abs(c[2] / bark[2] - k) < 2e-3;
}

const trees = {};
for (const species of Object.keys(TREE_SPECIES)) {
  const glbNodes = await readGlb(`assets/trees/${species}.glb`, "_LEAF");
  trees[species] = [];
  for (let v = 0; v < TREE_VARIANTS; v += 1) {
    const t = treeTemplate(species, v, 0);
    const procPoints = edgePoints(t, (i) => isBark([t.colors[i * 3], t.colors[i * 3 + 1], t.colors[i * 3 + 2]], BARK_OF[species]));
    const proc = maxRadius(procPoints, TREE_TRUNK_BAND);
    // The GLB bark has a _LEAF code < 0 (scripts/blender/tree_species.py).
    const node = glbNodes[`tree_${species}_${v}`];
    const glbPoints = node ? edgePoints(node, (i) => node.attrs[i] && node.attrs[i][2] < 0) : null;
    const glb = glbPoints ? maxRadius(glbPoints, TREE_TRUNK_BAND) : null;
    const bodyBand = Math.max(maxRadius(procPoints), glbPoints ? maxRadius(glbPoints) : 0);
    trees[species].push({ procedural: r2(proc), glb: glb === null ? null : r2(glb), bodyBand: r2(bodyBand), baselineCollider: PROP_SOLID[TREE_KIND[species]].r, currentCollider: r2(TREE_TRUNK_RADIUS[species][v] + BODY_REACH_PAD) });
  }
}

const kit = await readGlb("assets/kit/street-kit.glb");
const lamp = r2(maxRadius(edgePoints(kit.lamp)));

const cars = {};
for (const kind of Object.keys(CAR_SIZE)) {
  const nodes = Object.values(await readGlb(`assets/vehicles/${kind}.glb`));
  const pts = nodes.flatMap((n) => edgePoints(n, () => true, 1));
  let minY = Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    minY = Math.min(minY, p.y);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  // The GLB faces +z; the scale fits its length to CAR_SIZE.
  const s = CAR_SIZE[kind].length / (maxZ - minZ);
  const cz = (minZ + maxZ) / 2;
  let halfWidth = 0;
  let halfLength = 0;
  for (const p of pts) {
    const y = (p.y - minY) * s;
    if (y < BAND[0] || y > BAND[1]) continue;
    halfWidth = Math.max(halfWidth, Math.abs(p.x) * s);
    halfLength = Math.max(halfLength, Math.abs(p.z - cz) * s);
  }
  cars[kind] = {
    modelHalfWidth: r2(halfWidth),
    modelHalfLength: r2(halfLength),
    baselineHalfWidth: CAR_SIZE[kind].width / 2,
    baselineHalfLength: CAR_SIZE[kind].length / 2,
    currentParkedHalfWidth: r2(CAR_MODEL_HALF_WIDTH[kind] + BODY_REACH_PAD),
    currentParkedHalfLength: r2(CAR_SIZE[kind].length / 2 + BODY_REACH_PAD),
    currentMovingHalfWidth: CAR_MODEL_HALF_WIDTH[kind],
  };
}

const lampColliders = { baseline: PROP_SOLID.lamp.r, current: r2(PROP_SOLID.lamp.r + BODY_REACH_PAD) };
if (process.argv[2] === "--profile") {
  const B = [[0.1, 0.3], [0.3, 0.6], [0.6, 1.0], [1.0, 1.5], [1.5, 1.9]];
  for (const species of Object.keys(TREE_SPECIES)) {
    const nodes = await readGlb(`assets/trees/${species}.glb`, "_LEAF");
    for (let v = 0; v < TREE_VARIANTS; v += 1) {
      const node = nodes[`tree_${species}_${v}`];
      const pts = edgePoints(node, (i) => node.attrs[i] && node.attrs[i][2] < 0);
      const t = treeTemplate(species, v, 0);
      const pp = edgePoints(t, (i) => isBark([t.colors[i * 3], t.colors[i * 3 + 1], t.colors[i * 3 + 2]], BARK_OF[species]));
      console.log(species, v, "glb", B.map((b) => r2(maxRadius(pts, b))).join(" "), "proc", B.map((b) => r2(maxRadius(pp, b))).join(" "));
    }
  }
}
console.log(JSON.stringify({ band: BAND, trunkBand: TREE_TRUNK_BAND, reachPad: BODY_REACH_PAD, trees, lamp: { model: lamp, ...lampColliders }, cars }, null, 1));
