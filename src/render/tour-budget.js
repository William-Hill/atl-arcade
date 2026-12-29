// #827. Streamed GLB packages contain hundreds of opaque solids that differ
// only in constant PBR inputs. Keep those inputs per vertex, flat across
// each face. No atlas, quantization or change to the lighting calculations.
import { Box3, Vector3, BufferAttribute, BufferGeometry, DoubleSide, Matrix4, Mesh, MeshStandardMaterial } from "three";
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
  const Index = vertices < 65536 ? Uint16Array : Uint32Array;
  const indices = new Index(parts.reduce((n, o) => n + o.geometry.index.count, 0));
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

// Pixel centers have integer coordinates after the half-pixel shift.
// Keep a square of radius 0.1 px around every sample for rounding.
function edge(ax, ay, bx, by) {
  const cross = ax * by - ay * bx;
  const margin = 0.1 * (Math.abs(bx - ax) + Math.abs(by - ay));
  return cross > margin ? 1 : cross < -margin ? 2 : 0;
}

function misses(ax, ay, bx, by, cx, cy) {
  const x0 = Math.ceil(Math.min(ax, bx, cx) - 0.1), x1 = Math.floor(Math.max(ax, bx, cx) + 0.1);
  if (x0 > x1) return true;
  const y0 = Math.ceil(Math.min(ay, by, cy) - 0.1), y1 = Math.floor(Math.max(ay, by, cy) + 0.1);
  if (y0 > y1) return true;
  // Bound the CPU work. Opposite edge signs outside both margins
  // exclude a sample for either winding, even on double-sided foliage.
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > 4) return false;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const signs = edge(ax-x, ay-y, bx-x, by-y) | edge(bx-x, by-y, cx-x, cy-y) | edge(cx-x, cy-y, ax-x, ay-y);
      if (signs !== 3) return false;
    }
  }
  return true;
}

// Bounds in index order preserve the order of coplanar faces. Bound
// each clip coordinate independently, using the same evaluation order
// as the vertex loop. Even the largest possible w must fail the plane.
const STEP = 64 * 3;
const PAGE = 64;
function outside(e, box, j) {
  const x = box[j], y = box[j+1], z = box[j+2];
  const X = box[j+3], Y = box[j+4], Z = box[j+5];
  const w = e[3]*(e[3]<0?x:X) + e[7]*(e[7]<0?y:Y) + e[11]*(e[11]<0?z:Z) + e[15] + 0.01;
  for (let k = 0; k < 3; k++) {
    const a = e[k], b = e[k+4], c = e[k+8], d = e[k+12];
    if (a*(a<0?x:X) + b*(b<0?y:Y) + c*(c<0?z:Z) + d < -w ||
        a*(a<0?X:x) + b*(b<0?Y:y) + c*(c<0?Z:z) + d > w) return true;
  }
  return false;
}

// Most blocks reference a handful of pages. Cache up to six 16-bit
// page numbers per block and fall back to scanning unusual blocks.
const SLOTS = 6;
function pageList(src, count) {
  if (count > 65535) return null;
  const list = new Uint16Array(SLOTS * Math.ceil(src.length / STEP));
  for (let start = 0, j = 0; start < src.length; start += STEP, j += SLOTS) {
    const end = Math.min(start + STEP, src.length);
    let used = 0;
    for (let i = start; i < end; i++) {
      const page = (src[i] >>> 6) + 1; // zero terminates the list
      let k = 0;
      while (k < used && list[j+k] !== page) k++;
      if (k < used) continue;
      if (used === SLOTS) {
        list[j] = 0;
        break;
      }
      list[j + used++] = page;
    }
  }
  return list;
}

// The packed path only sees non-normalized Float32 triples. Keep
// arithmetic and rounding identical to the general attribute path.
function project(raw, pages, e, width, height, codes, cols, rows) {
  const halfW = width * 0.5, halfH = height * 0.5;
  for (let page = 0; page < pages.length; page++) {
    if (!pages[page]) continue;
    const end = Math.min((page + 1) * PAGE, raw.length / 3);
    for (let i = page * PAGE; i < end; i++) {
      const x = raw[3*i], y = raw[3*i+1], z = raw[3*i+2];
      const X = e[0]*x + e[4]*y + e[8]*z + e[12];
      const Y = e[1]*x + e[5]*y + e[9]*z + e[13];
      const Z = e[2]*x + e[6]*y + e[10]*z + e[14];
      const depth = e[3]*x + e[7]*y + e[11]*z + e[15];
      const w = depth + 0.01;
      if (halfW >= 0 && depth > 4 && Math.abs(X) <= depth && Math.abs(Y) <= depth) {
        cols[i] = halfW * (1 + X / depth) - 0.5;
        rows[i] = halfH * (1 + Y / depth) - 0.5;
      } else cols[i] = -1;
      codes[i] = (X < -w) | (X > w) << 1 | (Y < -w) << 2 | (Y > w) << 3 | (Z < -w) << 4 | (Z > w) << 5;
    }
  }
}

// Outcodes use homogeneous clip space. Only a common rejecting plane
// suffices. In particular, keep triangles that straddle the camera.
export function createTourBudget({ batch = false } = {}) {

  // Tile positions are Float32. Store their exact extrema without a
  // persistent Box3, two Vector3s and a range object per 48 triangles.
  function bounds(g, block) {
    const p = g.attributes.position, src = g.index.array;
    const data = new Float32Array(6 * Math.ceil(src.length / block));
    const box = new Box3(), v = new Vector3();
    for (let start = 0, j = 0; start < src.length; start += block, j += 6) {
      box.makeEmpty();
      const end = Math.min(start + block, src.length);
      for (let i = start; i < end; i++) box.expandByPoint(v.fromBufferAttribute(p, src[i]));
      box.min.toArray(data, j);
      box.max.toArray(data, j + 3);
    }
    return data;
  }

  const matrix = new Matrix4();
  let codes = new Uint8Array(0);
  let cols = new Float32Array(0), rows = new Float32Array(0);
  function trim(object) {
    const g = object.geometry, p = g.attributes.position;
    const index = g.index, src = index.array;
    const positions = p.isInterleavedBufferAttribute ? p.data : p;
    let output, boxes, keep, pages, list;
    const spatial = batch && p.count >= 256 && !p.isInterleavedBufferAttribute &&
      p.itemSize === 3 && p.array instanceof Float32Array && !p.normalized;
    // Static package geometry. Reuse only an exact projection, including
    // the sample grid and both attribute versions. Keep Float64 precision.
    const last = batch ? new Matrix4() : null;
    let width, height, posVersion, srcVersion, saved, savedCount;
    function submit(array, n) {
      if (n === src.length) return;
      g.setDrawRange(0, n);
      if (n && array !== src) {
        index.array = array;
        index.clearUpdateRanges();
        index.addUpdateRange(0, n);
        index.needsUpdate = true;
      }
    }
    object.onBeforeRender = (renderer, scene, camera) => {
      if (!camera.isPerspectiveCamera) return;
      const e = matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        .multiply(object.matrixWorld).elements;
      const t = renderer?.getRenderTarget();
      const v = t?.viewport;
      const single = t?.samples === 0 && v && !v.x && !v.y && v.z === t.width && v.w === t.height;
      if (last) {
        const w = single ? t.width : -1, h = single ? t.height : -1;
        if (saved && width === w && height === h && posVersion === positions.version &&
            srcVersion === index.version && last.equals(matrix)) {
          submit(saved, savedCount);
          return;
        }
        if (spatial && (!boxes || posVersion !== positions.version || srcVersion !== index.version)) {
          boxes = bounds(g, STEP);
          keep = new Uint8Array(boxes.length / 6);
          pages = new Uint8Array(Math.ceil(p.count / PAGE));
          list = pageList(src, pages.length);
        }
        last.copy(matrix);
        width = w;
        height = h;
        posVersion = positions.version;
        srcVersion = index.version;
      }
      if (codes.length < p.count) {
        codes = new Uint8Array(p.count);
        cols = new Float32Array(p.count);
        rows = new Float32Array(p.count);
      }
      // A vertex may be shared across distant blocks. Mark every
      // page read by any surviving face before skipping projections.
      if (boxes) {
        pages.fill(0);
        for (let b = 0; b < keep.length; b++) {
          keep[b] = !outside(e, boxes, 6*b);
          if (!keep[b]) continue;
          const j = b * SLOTS;
          if (list && list[j]) {
            for (let k = j; k < j + SLOTS && list[k]; k++) pages[list[k]-1] = 1;
          } else {
            const end = Math.min(src.length, (b+1)*STEP);
            for (let i = b*STEP; i < end; i++) pages[src[i] >>> 6] = 1;
          }
        }
        project(p.array, pages, e, width, height, codes, cols, rows);
      } else for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const X = e[0]*x + e[4]*y + e[8]*z + e[12];
        const Y = e[1]*x + e[5]*y + e[9]*z + e[13];
        const Z = e[2]*x + e[6]*y + e[10]*z + e[14];
        const depth = e[3]*x + e[7]*y + e[11]*z + e[15];
        const w = depth + 0.01;
        if (single && depth > 4 && Math.abs(X) <= depth && Math.abs(Y) <= depth) {
          cols[i] = t.width * 0.5 * (1 + X / depth) - 0.5;
          rows[i] = t.height * 0.5 * (1 + Y / depth) - 0.5;
        } else cols[i] = -1;
        codes[i] = (X < -w) | (X > w) << 1 | (Y < -w) << 2 | (Y > w) << 3 | (Z < -w) << 4 | (Z > w) << 5;
      }
      // A retained prefix needs only a draw range. Materialize the
      // compact index at the first surviving face beyond a hole.
      let prefix = batch;
      if (!prefix) output ??= new src.constructor(src.length);
      let n = 0;
      let next = keep ? 0 : -1;
      for (let i = 0; i < src.length; i += 3) {
        if (i === next) {
          next += STEP;
          if (!keep[i / STEP]) {
            i += STEP - 3;
            continue;
          }
        }
        const a = src[i], b = src[i+1], c = src[i+2];
        if (codes[a] & codes[b] & codes[c]) continue;
        if (cols[a] !== -1 && cols[b] !== -1 && cols[c] !== -1 &&
            misses(cols[a], rows[a], cols[b], rows[b], cols[c], rows[c])) continue;
        if (prefix) {
          if (i === n) {
            n += 3;
            continue;
          }
          prefix = false;
          output ??= new src.constructor(src.length);
          output.set(src.subarray(0, n));
        }
        output[n++] = a;
        output[n++] = b;
        output[n++] = c;
      }
      saved = prefix ? src : output;
      savedCount = n;
      submit(saved, n);
    };
    object.onAfterRender = () => {
      g.setDrawRange(0, Infinity);
      if (index.array !== src) {
        index.array = src;
        index.clearUpdateRanges();
        index.needsUpdate = true;
        // Account only for our own temporary swap and restore.
        if (last) srcVersion += 2;
      }
    };
  }

  // Prewarmed packages reach both preparation and attachment. Packages
  // without a warmup pass are packed at attachment alone.
  function otherMaps(material) {
    for (const key in material) {
      if (key !== "map" && key !== "normalMap" && material[key]?.isTexture) return true;
    }
    return false;
  }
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
          !otherMaps(m) &&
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
  return { pack, bounds, batch };
}
