// #827. Streamed GLB packages contain hundreds of opaque solids that differ
// only in constant PBR inputs. Keep those inputs per vertex, flat across
// each face. No atlas, quantization or change to the lighting calculations.
import { BufferAttribute, BufferGeometry, DoubleSide, Matrix4, Mesh, MeshStandardMaterial } from "three";
import { isPavement } from "./overlay-depth.js";

const identity = new Matrix4();

function solidMaterial(source) {
  const material = new MeshStandardMaterial({
    side: DoubleSide, map: source.map, normalMap: source.normalMap, normalScale: source.normalScale,
  });
  material.onBeforeCompile = (shader) => {
    const varyings = "flat varying vec4 paint; flat varying vec4 finish;\n";
    shader.vertexShader = varyings + "attribute vec4 pigment; attribute vec4 coating;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\npaint = pigment; finish = coating;");
    shader.fragmentShader = varyings + shader.fragmentShader
      .replace("#include <map_fragment>", "diffuseColor.rgb = paint.rgb;\n#include <map_fragment>")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = paint.a;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = finish.a; totalEmissiveRadiance = finish.rgb;");
  };
  return material;
}

function combine(root, parts, material) {
  const vertices = parts.reduce((n, o) => n + o.geometry.attributes.position.count, 0);
  const indices = new Uint32Array(parts.reduce((n, o) => n + o.geometry.index.count, 0));
  const g = new BufferGeometry();
  for (const name of ["position", "normal", "pigment", "coating"]) {
    const size = name === "position" || name === "normal" ? 3 : 4;
    g.setAttribute(name, new BufferAttribute(new Float32Array(vertices * size), size));
  }
  if (material.map || material.normalMap) g.setAttribute("uv", new BufferAttribute(new Float32Array(vertices * 2), 2));
  let vertex = 0, offset = 0;
  // Mirror the opaque material order, including coplanar details.
  parts.sort((a, b) => a.material.id - b.material.id);
  for (const o of parts) {
    const { color, emissive, roughness, metalness } = o.material;
    const { position, normal, uv } = o.geometry.attributes;
    for (const i of o.geometry.index.array) indices[offset++] = vertex + i;
    for (let i = 0; i < position.count; i++, vertex++) {
      g.attributes.position.setXYZ(vertex, position.getX(i), position.getY(i), position.getZ(i));
      g.attributes.normal.setXYZ(vertex, normal.getX(i), normal.getY(i), normal.getZ(i));
      if (g.attributes.uv) g.attributes.uv.setXY(vertex, uv.getX(i), uv.getY(i));
      g.attributes.pigment.setXYZW(vertex, color.r, color.g, color.b, roughness);
      g.attributes.coating.setXYZW(vertex, emissive.r, emissive.g, emissive.b, metalness);
    }
    root.remove(o);
  }
  g.setIndex(new BufferAttribute(indices, 1));
  const batch = new Mesh(g, material);
  batch.name = "tour-solids";
  batch.receiveShadow = true;
  root.add(batch);
  return batch;
}

// As in #786, the lite target samples at pixel centers. A whole
// triangle strictly between two sample columns or rows covers no pixel.
// Keep uncertain edges and nearby vertices where clip error is larger.
function band(x, size) {
  const q = size * 0.5 * (1 + x);
  const i = Math.floor(q + 0.5);
  return Math.abs(q - i) < 0.4 ? i : -1;
}

// Outcodes use homogeneous clip space. Only a common rejecting plane
// suffices. In particular, keep triangles that straddle the camera.
export function createTourBudget() {

  const matrix = new Matrix4();
  let codes = new Uint8Array(0);
  let cols = new Int32Array(0), rows = new Int32Array(0);
  function trim(object) {
    const g = object.geometry, p = g.attributes.position;
    const index = g.index, src = index.array;
    let output;
    object.onBeforeRender = (renderer, scene, camera) => {
      if (!camera.isPerspectiveCamera) return;
      const e = matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        .multiply(object.matrixWorld).elements;
      const t = renderer?.getRenderTarget();
      const v = t?.viewport;
      const single = t?.samples === 0 && v && !v.x && !v.y && v.z === t.width && v.w === t.height;
      if (codes.length < p.count) {
        codes = new Uint8Array(p.count);
        cols = new Int32Array(p.count);
        rows = new Int32Array(p.count);
      }
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const X = e[0]*x + e[4]*y + e[8]*z + e[12];
        const Y = e[1]*x + e[5]*y + e[9]*z + e[13];
        const Z = e[2]*x + e[6]*y + e[10]*z + e[14];
        const depth = e[3]*x + e[7]*y + e[11]*z + e[15];
        const w = depth + 0.01;
        if (single && depth > 4) {
          cols[i] = band(X / depth, t.width);
          rows[i] = band(Y / depth, t.height);
        } else cols[i] = rows[i] = -1;
        codes[i] = (X < -w) | (X > w) << 1 | (Y < -w) << 2 | (Y > w) << 3 | (Z < -w) << 4 | (Z > w) << 5;
      }
      output ??= new src.constructor(src.length);
      let n = 0;
      for (let i = 0; i < src.length; i += 3) {
        const a = src[i], b = src[i+1], c = src[i+2];
        if (codes[a] & codes[b] & codes[c]) continue;
        if (cols[a] >= 0 && cols[a] === cols[b] && cols[a] === cols[c]) continue;
        if (rows[a] >= 0 && rows[a] === rows[b] && rows[a] === rows[c]) continue;
        output[n++] = a;
        output[n++] = b;
        output[n++] = c;
      }
      if (n === src.length) return;
      g.setDrawRange(0, n);
      if (n) {
        index.array = output;
        index.clearUpdateRanges();
        index.addUpdateRange(0, n);
        index.needsUpdate = true;
      }
    };
    object.onAfterRender = () => {
      g.setDrawRange(0, Infinity);
      if (index.array !== src) {
        index.array = src;
        index.clearUpdateRanges();
        index.needsUpdate = true;
      }
    };
  }

  // Prewarmed packages reach both preparation and attachment. Packages
  // without a warmup pass are packed at attachment alone.
  const packed = new WeakSet();
  function pack(root) {
    if (packed.has(root)) return;
    packed.add(root);
    const groups = new Map(), other = [];
    const seen = new Set(), shared = new Set();
    root.traverse((o) => {
      if (o.geometry && seen.has(o.geometry)) shared.add(o.geometry);
      seen.add(o.geometry);
    });
    for (const o of root.children) {
      const { geometry: g, material: m } = o;
      if (!o.isMesh || !o.visible || o.children.length || o.isInstancedMesh || o.isSkinnedMesh ||
          !m.isMeshStandardMaterial || m.displacementMap || m.wireframe ||
          !g.index || shared.has(g) || g.groups.length || g.drawRange.start || g.drawRange.count !== Infinity ||
          Object.keys(g.morphAttributes).length || o.userData.moving) continue;
      if (o.matrixAutoUpdate) o.updateMatrix();
      if (m.type === "MeshStandardMaterial" && m.side === DoubleSide && !m.transparent && !m.vertexColors && !m.polygonOffset &&
          !m.alphaTest && m.opacity === 1 && m.emissiveIntensity === 1 && !g.attributes.tangent &&
          !Object.entries(m).some(([k, t]) => t?.isTexture && k !== "map" && k !== "normalMap") &&
          (!(m.map || m.normalMap) || (g.attributes.uv && !m.map?.channel && !m.normalMap?.channel)) &&
          o.matrix.equals(identity) && g.attributes.normal && o.receiveShadow && !o.renderOrder &&
          !isPavement(o.userData.name ?? o.name)) {
        // Identity includes the sampler and transform, even for shared images.
        const key = [m.map?.id, m.normalMap?.id, m.normalScale.x, m.normalScale.y].join("/");
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(o);
      } else other.push(o);
    }
    for (const parts of groups.values()) {
      other.push(parts.length > 1 ? combine(root, parts, solidMaterial(parts[0].material)) : parts[0]);
    }
    for (const mesh of other) trim(mesh);
  }
  return { pack };
}
