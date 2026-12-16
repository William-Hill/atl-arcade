// The facade kit: real geometry on the building boxes. Pure.
//
// - A cornice: a ledge that sticks out under the parapet.
// - A coping: a thin cap that sticks out on top of the parapet.
// - A belt course: a ledge over the ground floor of a storefront style.
// - A pitched (gable) roof on a house with a near-rectangular footprint.
// - A sill under each upper-floor window, at the window that the facade
//   shader paints, so the wall has real depth.
// - Piers between the storefront bays on the ground floor.
// - A crown on a brick loft or warehouse: a raised center parapet with a
//   blank stone name panel, and a stair bulkhead box on the roof.
// - A shop front on the front wall of a storefront style: a painted sign
//   band in each bay, blank cream boards, and awnings when no street wall
//   has them.
// - A porch on the front wall of a house (housePorch()): a deck, knee
//   walls, posts, a shed roof, steps, and a door.
// - Rows of solar panels on a flat roof (roofSolar(), from roof-plan.js).
//
// The output is a list of meshes { tile, mesh: { positions, indices,
// colors, facade } }, one per GEO_TILE square, with the building tile keys
// of buildGeoMeshes(). The view merges each tile into the render mesh of
// its building tile, so the kit costs no draw call. The physics does not see
// the kit: the colliders stay the plain boxes.
//
// The sills and the piers are many small boxes (about 740k triangles on the
// BeltLine level). They go in a second list, `depthTiles`, one mesh per
// DEPTH_TILE square, so the view draws only the squares near the camera.
//
// The faces do not share vertices, so each face gets its own flat normal.

import { FACE, orientRing } from "./extrude.js";
import { createGeoGroundSampler, pointInRings } from "./geo-ground.js";
import { AWNING_COLORS, GEO_TILE, buildingTest, muralWalls, streetTest, streetWalls } from "./geo-mesh.js";
import { BELT, HOUSE_STYLES, SIGN_COLORS, STYLES, STYLE_INDEX, awningHeight, chooseStyle, floorCount, hash32, roofForm, roofPitch, seededRandom, wallColor } from "./styles.js";
import { buildingSpan, terrainOf } from "./terrain.js";
import { BULKHEAD, bulkheadBox, minRect, roofPlan } from "./roof-plan.js";
import { claimedIds } from "./landmarks.js";

export const KIT = {
  cornice: { out: 0.35, height: 0.5, minParapet: 0.5 },
  coping: { out: 0.1, height: 0.14 },
  belt: BELT,
  roof: { pitch: (32 * Math.PI) / 180, overhang: 0.45, maxSpan: 16, minFill: 0.72, maxHeight: 12 },
  // A sill is a small box under a window. A wall shorter than minWall
  // gets no sills (OSM rings have many short corner edges).
  sill: { out: 0.12, height: 0.1, overhang: 0.06, minWall: 1.5 },
  // A pier is a box between two storefront bays, under the belt course.
  pier: { out: 0.16, width: 0.36 },
  // A miter longer than this many offsets is cut off (a sharp corner).
  miterLimit: 3,
  // The crown: the raised center panel goes `depth` into the roof from the
  // wall line, its coping sticks out `copingOut`, and the blank name panel
  // sticks out `nameOut`. The bulkhead stands `margin` from every wall,
  // `end` from the end wall, with a coping `bulkheadCoping` [out, height].
  // A wall of `wideBays` bays or more with an even count gets a 4-bay panel.
  // A wall with 4 more bays than the panel also gets a lower step of one
  // bay on each side, `sideStep` meters over the parapet. The bulkhead is
  // painted steel: `metal` on the walls and `metalCap` on the coping.
  crown: { ...BULKHEAD, minBays: 4, wideBays: 6, sideStep: 0.5, depth: 0.3, copingOut: 0.1, nameOut: 0.04, nameWidth: 0.6, nameHeight: 0.5, bulkheadCoping: [0.06, 0.12], metal: [0.3, 0.33, 0.34], metalCap: [0.2, 0.22, 0.23] },
  // The stacked cornice (in the depth tiles): a bed molding under the
  // cornice and a cap step on top of it, against the parapet. The bed
  // molding stays over the mural top (geo-mesh.js muralWalls(), 0.6 m under
  // the wall top).
  bed: { out: 0.2, height: 0.09 },
  cap: { out: 0.22, height: 0.12 },
  // A stone lintel over each upper window of a brick style. It covers the
  // lintel that the facade shader paints: from the frame top up `rise` of
  // the floor, and `extra` cells wider than the frame on each side.
  lintel: { out: 0.08, rise: 0.065, extra: 0.02, pad: 0.02 },
  // A thin head trim over each window of the other styles with sills.
  head: { out: 0.05, height: 0.1, overhang: 0.05 },
  // The shop entrance on the front wall (shopEntrance()): a painted door
  // with a glass light, a trim surround, and a stone step.
  door: { width: 1.15, height: 2.35, out: 0.06, light: [0.46, 1.25], lightY: 0.95, trim: 0.12, trimOut: 0.1, head: 0.16 },
  step: { height: 0.15, depth: 0.55, width: 1.8 },
  // A wall lamp on each inner pier of the front wall: a bronze plate and a
  // warm glass lantern. `y` is the fraction of the floor, and `maxY` the cap
  // in meters over the base.
  sconce: { y: 0.62, maxY: 2.7, plate: [0.18, 0.34, 0.03], lamp: [0.13, 0.22, 0.13], plateColor: [0.24, 0.2, 0.16], lampColor: [1.0, 0.86, 0.58] },
  // The porch of a house (housePorch()). The deck is `depth` m deep, as
  // wide as `width` m or the wall, and `deck` m over the base. The shed
  // roof falls `rise` m from the wall to the front, and has a clear height
  // of `clear` m or more over the deck. The knee walls are `knee` m high
  // and `kneeT` m thick. A front step is `run` m deep. The porch stands
  // `margin` m or more from a way and from another building.
  // A stair has one step for each `riser` m of drop (at least `steps`
  // and at most `maxSteps`), down to the ground in front of the porch.
  porch: { depth: 2.2, minDepth: 1.5, width: 5.4, minWidth: 2.6, deck: 0.45, rise: 0.35, clear: 2.0, slab: 0.12, overhang: 0.2, post: 0.18, knee: 0.85, kneeT: 0.14, beam: 0.18, stepWidth: 1.5, run: 0.3, steps: 2, maxSteps: 8, riser: 0.19, margin: 0.5, wood: [0.62, 0.58, 0.52], skirt: [0.36, 0.34, 0.33] },
  // The house door on the porch: as the shop door, with no glass light.
  houseDoor: { width: 0.95, height: 2.1, out: 0.05, trim: 0.1, trimOut: 0.08, head: 0.14 },
  // A row of solar panels (roof-plan.js): the panels tilt `tilt` toward the
  // south, the low edge is `foot` m over the roof, and a row has `modules`
  // panels with a `gap` m joint between them.
  solar: { tilt: (14 * Math.PI) / 180, foot: 0.25, module: 2.0, gap: 0.08, panel: [0.11, 0.17, 0.32], frame: [0.62, 0.64, 0.66] },
  // A vent stack on a flat roof (roof-plan.js): a pipe and a wider cap.
  vent: { pipe: 0.11, cap: 0.17, capHeight: 0.07, color: [0.74, 0.76, 0.78] },
  // The shop front: the sign band starts `pierGap` from each pier center
  // and sticks out `out`; it goes from `y0` of the floor to under the belt
  // course. A board is `boardOut` in front of the band.
  sign: { pierGap: 0.24, out: 0.07, y0: 0.84, beltGap: 0.04, boardOut: 0.02, boardWidth: 0.7, boardHeight: 0.6 },
  // A kit awning: the same shape as awningsFor() in geo-mesh.js.
  awning: { out: 1.3, drop: 0.5, valance: 0.3, t0: 0.12, t1: 0.88, minChance: 0.5 },
};
// A curtain wall and an open parking deck have no sills.
const NO_SILLS = new Set(["glass-office", "parking-deck"]);
// The depth of the GLB trim_pilaster (docs/facade-kit.md), for the lamps.
const GLB_PILASTER_OUT = 0.08;

// True when a building of this style and wall height gets a cornice.
function hasCornice(style, height) {
  return (style.parapet ?? 0) >= KIT.cornice.minParapet && height > 5;
}
// The window frame of the facade shader is 0.07 cells wider and taller than
// the glass, and an upper-floor window is centered at 0.55 of the floor.
const FRAME = 0.07;
const WINDOW_CENTER = 0.55;
// The lowest lintel or head (m), when the cornice makes it lower.
const MIN_LINTEL = 0.1;
// The clear margin (m) around a mural: no sill or pier goes there.
const MURAL_CLEAR = 0.3;
// The square size of the depth tiles, in meters.
export const DEPTH_TILE = 50;
const HOUSES = HOUSE_STYLES;
// Shingle colors: slate, warm brown, and dark green, as on Inman Park houses.
const SHINGLES = [
  [0.3, 0.32, 0.36],
  [0.42, 0.3, 0.24],
  [0.26, 0.36, 0.3],
  [0.48, 0.24, 0.2],
];

function emptyMesh(normals = false) {
  const m = { positions: [], indices: [], colors: [], facade: [] };
  if (normals) m.normals = [];
  return m;
}

// The shading normals of a soft box: the top tilts SOFT_TOP up from the
// wall normal, the bottom tilts down, and the ends tilt SOFT_END toward the
// wall line. The ink pass draws a crease only past about 49 degrees, so a
// soft box gets no ink on its own edges or at the wall. A sill is under
// 2 px tall at 30 m, and ink on both of its edges made it a dashed black
// line.
const SOFT_TOP = (40 * Math.PI) / 180;
const SOFT_END = (32 * Math.PI) / 180;

// A flat quad a-b-c-d with its front face toward `normal` ([x, y, z]).
// A mesh with a `normals` array also gets a shading normal: `shade`, or the
// unit `normal`.
function quad(m, a, b, c, d, color, normal, style, shade = null) {
  const base = m.positions.length / 3;
  let sn = shade;
  if (m.normals && !sn) {
    const l = Math.hypot(normal[0], normal[1], normal[2]) || 1;
    sn = [normal[0] / l, normal[1] / l, normal[2] / l];
  }
  for (const p of [a, b, c, d]) {
    m.positions.push(p[0], p[1], p[2]);
    m.colors.push(color[0], color[1], color[2]);
    m.facade.push(style, 0, 0, FACE.cornice);
    if (m.normals) m.normals.push(sn[0], sn[1], sn[2]);
  }
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  if (nx * normal[0] + ny * normal[1] + nz * normal[2] >= 0) m.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  else m.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
}

function tri(m, a, b, c, color, normal, style) {
  quad(m, a, b, c, c, color, normal, style);
  // The second triangle of a quad with c = d has no area; drop it.
  m.indices.length -= 3;
}

// The ring moved out by `d` meters. Each vertex moves along its corner
// bisector (a miter), and the miter is limited at a sharp corner. The ring
// must have the outer winding of orientRing().
export function offsetRing(ring, d) {
  const n = ring.length;
  const out = [];
  // The outward normal of edge i (from ring[i] to ring[i + 1]).
  const normals = [];
  for (let i = 0; i < n; i += 1) {
    const [px, pz] = ring[i];
    const [qx, qz] = ring[(i + 1) % n];
    const len = Math.hypot(qx - px, qz - pz) || 1;
    // orientRing() gives the outer ring a negative signed area, so the
    // outward normal of an edge is (-dz, dx).
    normals.push([-(qz - pz) / len, (qx - px) / len]);
  }
  for (let i = 0; i < n; i += 1) {
    const a = normals[(i - 1 + n) % n];
    const b = normals[i];
    let mx = a[0] + b[0];
    let mz = a[1] + b[1];
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-6) {
      mx = b[0];
      mz = b[1];
    } else {
      mx /= ml;
      mz /= ml;
    }
    const cos = mx * b[0] + mz * b[1];
    const k = Math.min(KIT.miterLimit, 1 / Math.max(cos, 1e-3));
    out.push([ring[i][0] + mx * d * k, ring[i][1] + mz * d * k]);
  }
  return out;
}

// A ledge around a ring: the outer face, the top, and the bottom, from y0
// to y1, sticking out by `out`.
export function ledge(m, ring, y0, y1, out, color, style) {
  const o = offsetRing(ring, out);
  const n = ring.length;
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    const [px, pz] = o[i];
    const [qx, qz] = o[j];
    const len = Math.hypot(qx - px, qz - pz) || 1;
    const nrm = [-(qz - pz) / len, 0, (qx - px) / len];
    quad(m, [px, y0, pz], [qx, y0, qz], [qx, y1, qz], [px, y1, pz], color, nrm, style);
    const [ax, az] = ring[i];
    const [bx, bz] = ring[j];
    quad(m, [ax, y1, az], [bx, y1, bz], [qx, y1, qz], [px, y1, pz], color, [0, 1, 0], style);
    quad(m, [ax, y0, az], [bx, y0, bz], [qx, y0, qz], [px, y0, pz], color, [0, -1, 0], style);
  }
}

// A box on a wall: `o` is the wall start [x, z], `t` the unit vector along
// the wall, and `n` the unit outward normal. The box runs from a0 to a1
// along the wall and from y0 to y1, and sticks out by `out`. The back face
// is on the wall and is not built. `bottom` adds the bottom face.
//
// With `soft`, a mesh with normals gets the soft shading normals above.
export function wallBox(m, o, t, n, a0, a1, y0, y1, out, color, style, bottom = true, soft = false) {
  const at = (a, y, d) => [o[0] + t[0] * a + n[0] * d, y, o[1] + t[1] * a + n[1] * d];
  const front = [n[0], 0, n[1]];
  const ct = Math.cos(SOFT_TOP);
  const st = Math.sin(SOFT_TOP);
  const ce = Math.cos(SOFT_END);
  const se = Math.sin(SOFT_END);
  const s = soft
    ? {
        top: [n[0] * ct, st, n[1] * ct],
        bottom: [n[0] * ct, -st, n[1] * ct],
        start: [n[0] * ce - t[0] * se, 0, n[1] * ce - t[1] * se],
        end: [n[0] * ce + t[0] * se, 0, n[1] * ce + t[1] * se],
      }
    : {};
  quad(m, at(a0, y0, out), at(a1, y0, out), at(a1, y1, out), at(a0, y1, out), color, front, style);
  quad(m, at(a0, y1, 0), at(a1, y1, 0), at(a1, y1, out), at(a0, y1, out), color, [0, 1, 0], style, s.top);
  if (bottom) quad(m, at(a0, y0, 0), at(a1, y0, 0), at(a1, y0, out), at(a0, y0, out), color, [0, -1, 0], style, s.bottom);
  quad(m, at(a0, y0, 0), at(a0, y0, out), at(a0, y1, out), at(a0, y1, 0), color, [-t[0], 0, -t[1]], style, s.start);
  quad(m, at(a1, y0, 0), at(a1, y0, out), at(a1, y1, out), at(a1, y1, 0), color, [t[0], 0, t[1]], style, s.end);
}

// The sills and the storefront piers on the outer walls of one building.
// The bays and the floors are the same as in extrudeFootprint(), so each
// sill is under a window of the facade shader. The walls go from `base` to
// `top` (buildingSpan() in terrain.js). Returns { sill, pier }.
//
// `mural` ({ edge, t0, t1, y0, y1 }, muralWalls() in geo-mesh.js) is a
// mural on wall `edge`: no box goes on the mural or within MURAL_CLEAR of it,
// and no sill goes on the blank floors (from `floor0` up) of that wall.
// `floors` is the floor count (styles.js floorCount()).
//
// On the top floor of a low building the lintel can go into the cornice.
// Then the lintel gets lower: its top stays under the bed molding, and it
// is at least `minLintel` m high, so it covers the top of the window frame.
//
// `covers` (facade-kit-glb.js kitCovers()) lists the windows and bay lines
// that the GLB facade kit dresses (pbr look): they get no sill, lintel,
// head, or pier here.
export function wallDepth(m, ring, top, style, si, base = 0, mural = null, floors = Math.max(1, Math.round((top - base) / style.floorHeight)), covers = null, pitch = KIT.roof.pitch) {
  const counts = { sill: 0, pier: 0, lintel: 0, head: 0 };
  const floorH = (top - base) / floors;
  const sills = !NO_SILLS.has(style.id);
  const piers = style.storefront && floors >= 2;
  const [ww, wh] = style.window;
  // A lintel or a head stays under the cornice and its bed molding, and
  // under the eave of a house roof.
  const ceiling = hasCornice(style, top - base) ? top - KIT.cornice.height - KIT.bed.height : HOUSES.has(style.id) ? top - KIT.roof.overhang * Math.tan(pitch) : top;
  for (let i = 0; i < ring.length; i += 1) {
    const [px, pz] = ring[i];
    const [qx, qz] = ring[(i + 1) % ring.length];
    const len = Math.hypot(qx - px, qz - pz);
    if (len < KIT.sill.minWall) continue;
    const t = [(qx - px) / len, (qz - pz) / len];
    // The outward normal of an outer ring edge is (-dz, dx); see offsetRing().
    const n = [-t[1], t[0]];
    const bays = Math.max(1, Math.round(len / style.bay));
    const bl = len / bays;
    const onMural = mural && mural.edge === i ? (a0, a1, y0, y1) => a1 > mural.t0 - MURAL_CLEAR && a0 < mural.t1 + MURAL_CLEAR && y1 > mural.y0 - MURAL_CLEAR && y0 < mural.y1 + MURAL_CLEAR : () => false;
    if (sills) {
      const half = Math.min(((ww + FRAME) / 2) * bl + KIT.sill.overhang, bl / 2 - 0.02);
      // The ground floor of a storefront style is the shop window: no sill.
      for (let level = style.storefront ? 1 : 0; level < floors; level += 1) {
        const y = base + (level + WINDOW_CENTER - (wh + FRAME) / 2) * floorH;
        for (let k = 0; k < bays; k += 1) {
          const c = (k + 0.5) * bl;
          // The mural wall is blank from mural.floor0 up: no window, no sill.
          if (mural && mural.edge === i && level >= (mural.floor0 ?? 0)) continue;
          if (onMural(c - half, c + half, y - KIT.sill.height, y)) continue;
          if (covers?.sill.has(`${i}:${level}:${k}`)) continue;
          wallBox(m, [px, pz], t, n, c - half, c + half, y - KIT.sill.height, y, KIT.sill.out, style.trim, si, true, true);
          counts.sill += 1;
        }
        // Over the window: a stone lintel on brick, a thin head elsewhere.
        const frameTop = base + (level + WINDOW_CENTER + (wh + FRAME) / 2) * floorH;
        const L = KIT.lintel;
        const H = KIT.head;
        const lintelHalf = style.brick ? Math.min(((ww + FRAME) / 2 + L.extra) * bl + L.pad, bl / 2 - 0.02) : Math.min(((ww + FRAME) / 2) * bl + H.overhang, bl / 2 - 0.02);
        const h = style.brick ? L.rise * floorH : H.height;
        const y1 = Math.min(frameTop + h, ceiling - 0.02);
        const y0 = Math.min(frameTop, y1 - Math.min(h, MIN_LINTEL));
        // No room: the window is under the cornice, or the lintel goes under
        // the sill of the same window.
        if (y0 < y - 0.02 || y1 - y0 < MIN_LINTEL - 1e-6) continue;
        for (let k = 0; k < bays; k += 1) {
          const c = (k + 0.5) * bl;
          if (onMural(c - lintelHalf, c + lintelHalf, y0, y1)) continue;
          if (covers?.sill.has(`${i}:${level}:${k}`)) continue;
          wallBox(m, [px, pz], t, n, c - lintelHalf, c + lintelHalf, y0, y1, style.brick ? L.out : H.out, style.trim, si, true, true);
          if (style.brick) counts.lintel += 1;
          else counts.head += 1;
        }
      }
    }
    if (piers && len >= KIT.pier.width * 2) {
      const w = KIT.pier.width / 2;
      // The top of a pier is under the belt course.
      const y1 = base + floorH - KIT.belt.height / 2;
      for (let k = 0; k <= bays; k += 1) {
        const c = Math.min(Math.max(k * bl, w), len - w);
        if (onMural(c - w, c + w, base, y1)) continue;
        if (covers?.pier.has(`${i}:${k}`)) continue;
        wallBox(m, [px, pz], t, n, c - w, c + w, base, y1, KIT.pier.out, style.trim, si, false);
        counts.pier += 1;
      }
    }
  }
  return counts;
}

// The footprint rectangle (roof-plan.js). The roof plan and the kit use
// the same axes.
export { minRect };

function ringArea(ring) {
  let a = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % ring.length];
    a += x0 * z1 - x1 * z0;
  }
  return Math.abs(a / 2);
}

// A gable roof over the footprint's rectangle, with the ridge on the long
// axis, at `pitch` (radians). Returns false when the footprint is not near
// a rectangle or is too wide for a house roof.
// True when a gable roof fits the ring: the short side is in the span of
// the kit and the ring fills most of its rectangle.
function gableFits(ring) {
  const r = minRect(ring);
  return Boolean(r) && r.short <= KIT.roof.maxSpan && ringArea(ring) / r.area >= KIT.roof.minFill;
}

// True when buildingKit() gives the building a gable roof (gableRoof() or
// the Victorian roof), so the roof has no flat part for the roof plan. The
// roof props (props.js roofProps()) use it: a building with a gable from
// the facade rule file (#318) or from the OSM roof shape gets no roof units
// at the wall top.
export function hasGableRoof(b, style) {
  if (!(b.outer?.length >= 3) || !(b.height > 0) || b.height > KIT.roof.maxHeight) return false;
  return roofForm(b, style) === "gable" && gableFits(orientRing(b.outer, false));
}

export function gableRoof(m, ring, top, wall, shingle, style, pitch = KIT.roof.pitch) {
  const r = minRect(ring);
  if (!gableFits(ring)) return false;
  const oh = KIT.roof.overhang;
  const hl = r.long / 2 + oh;
  const hs = r.short / 2 + oh;
  const rise = (r.short / 2) * Math.tan(pitch);
  // The eave drops below the wall top by the overhang slope, as on a real
  // house, so the roof edge covers the wall top.
  const eave = top - oh * Math.tan(pitch);
  const ridge = top + rise;
  const { cx, cz, ux, uz } = r;
  const vx = -uz;
  const vz = ux;
  const at = (a, b, y) => [cx + ux * a + vx * b, y, cz + uz * a + vz * b];
  const e0 = at(-hl, -hs, eave);
  const e1 = at(hl, -hs, eave);
  const e2 = at(hl, hs, eave);
  const e3 = at(-hl, hs, eave);
  const r0 = at(-hl, 0, ridge);
  const r1 = at(hl, 0, ridge);
  const slope = Math.cos(pitch);
  quad(m, e0, e1, r1, r0, shingle, [-vx * slope, 1, -vz * slope], style);
  quad(m, e3, e2, r1, r0, shingle, [vx * slope, 1, vz * slope], style);
  // The soffit under each eave overhang is left open: it is hidden from the
  // street. The two gable ends are wall color, at the wall line.
  const g0 = at(-r.long / 2, -r.short / 2, top);
  const g1 = at(-r.long / 2, r.short / 2, top);
  const g2 = at(-r.long / 2, 0, ridge);
  tri(m, g0, g1, g2, wall, [-ux, 0, -uz], style);
  const g3 = at(r.long / 2, -r.short / 2, top);
  const g4 = at(r.long / 2, r.short / 2, top);
  const g5 = at(r.long / 2, 0, ridge);
  tri(m, g3, g4, g5, wall, [ux, 0, uz], style);
  // The underside of each slope, so the roof shows no hole from below.
  quad(m, e0, e1, r1, r0, shingle, [vx, -1, vz], style);
  quad(m, e3, e2, r1, r0, shingle, [-vx, -1, -vz], style);
  return true;
}

// A closed box on a wall: from a0 to a1 along the wall, from d0 to d1 out
// of the wall line (a negative value is inside the wall), and from y0 to
// y1. It has all 6 faces, so it shows no hole from any side. `bottom: false`
// leaves out the bottom face.
export function solidBox(m, o, t, n, a0, a1, d0, d1, y0, y1, color, style, bottom = true) {
  const at = (a, y, d) => [o[0] + t[0] * a + n[0] * d, y, o[1] + t[1] * a + n[1] * d];
  quad(m, at(a0, y0, d1), at(a1, y0, d1), at(a1, y1, d1), at(a0, y1, d1), color, [n[0], 0, n[1]], style);
  quad(m, at(a0, y0, d0), at(a1, y0, d0), at(a1, y1, d0), at(a0, y1, d0), color, [-n[0], 0, -n[1]], style);
  quad(m, at(a0, y1, d0), at(a1, y1, d0), at(a1, y1, d1), at(a0, y1, d1), color, [0, 1, 0], style);
  if (bottom) quad(m, at(a0, y0, d0), at(a1, y0, d0), at(a1, y0, d1), at(a0, y0, d1), color, [0, -1, 0], style);
  quad(m, at(a0, y0, d0), at(a0, y0, d1), at(a0, y1, d1), at(a0, y1, d0), color, [-t[0], 0, -t[1]], style);
  quad(m, at(a1, y0, d0), at(a1, y0, d1), at(a1, y1, d1), at(a1, y1, d0), color, [t[0], 0, t[1]], style);
}

// The wall i of a ring: { o: start [x, z], t: unit along, n: unit outward
// normal, len }.
function wallOf(ring, i) {
  const [px, pz] = ring[i];
  const [qx, qz] = ring[(i + 1) % ring.length];
  const len = Math.hypot(qx - px, qz - pz) || 1;
  const t = [(qx - px) / len, (qz - pz) / len];
  // The outward normal of an outer ring edge is (-dz, dx); see offsetRing().
  return { o: [px, pz], t, n: [-t[1], t[0]], len };
}

function longestWall(ring, walls = ring.map((_, i) => i)) {
  let best = -1;
  let bestLen = -1;
  for (const i of walls) {
    const len = wallOf(ring, i).len;
    if (len > bestLen) {
      best = i;
      bestLen = len;
    }
  }
  return best;
}

// The raised center parapet on the longest wall: a solid box over the
// center bays, `crown.step` meters over the parapet top, with a stone
// coping and a blank stone name panel. The panel covers 3 bays on an odd bay
// count, 4 bays on an even count of KIT.crown.wideBays or more, and else 2
// bays. A wall with 4 more bays than the panel also gets a lower step of one
// bay on each side, so the crown reads as a stepped parapet, not as a
// chimney. The boxes stand on the roof, so they are closed from the roof
// side. The panel edges are on bay lines, so they are on the window grid.
// Returns 1 when it builds the panel, else 0.
export function crownPanel(m, ring, top, style, si, wall) {
  const c = KIT.crown;
  const i = longestWall(ring);
  if (i < 0) return 0;
  const { o, t, n, len } = wallOf(ring, i);
  const bays = Math.max(1, Math.round(len / style.bay));
  if (bays < c.minBays) return 0;
  const bl = len / bays;
  const k = bays % 2 ? 3 : bays >= c.wideBays ? 4 : 2;
  const a0 = ((bays - k) / 2) * bl;
  const a1 = a0 + k * bl;
  const p = style.parapet ?? 0;
  const y1 = top + p + style.crown.step;
  raisedBox(m, o, t, n, a0, a1, top, top + p, y1, wall, style.trim, si, [true, true]);
  if (bays >= k + 4) {
    // The lower steps: their coping stops at the center box.
    const ys = top + p + c.sideStep;
    raisedBox(m, o, t, n, a0 - bl, a0, top, top + p, ys, wall, style.trim, si, [true, false]);
    raisedBox(m, o, t, n, a1, a1 + bl, top, top + p, ys, wall, style.trim, si, [false, true]);
  }
  // The name panel: blank, with no text.
  const w = (a1 - a0) * c.nameWidth;
  const am = (a0 + a1) / 2;
  const ym = top + p + style.crown.step / 2;
  const h = style.crown.step * c.nameHeight;
  wallBox(m, o, t, n, am - w / 2, am + w / 2, ym - h / 2, ym + h / 2, c.nameOut, style.trim, si);
  return 1;
}

// One raised parapet box on a wall, from a0 to a1, with its front from the
// parapet top `yp` to `y1` and its back down to the roof `top`. The front
// face starts at the parapet top, so it does not cover the parapet face of
// extrudeFootprint(). `ends` [start, end] says on which ends the coping
// sticks out.
function raisedBox(m, o, t, n, a0, a1, top, yp, y1, wall, trim, si, ends) {
  const c = KIT.crown;
  const at = (a, y, d) => [o[0] + t[0] * a + n[0] * d, y, o[1] + t[1] * a + n[1] * d];
  quad(m, at(a0, yp, 0), at(a1, yp, 0), at(a1, y1, 0), at(a0, y1, 0), wall, [n[0], 0, n[1]], si);
  solidBoxNoFront(m, o, t, n, a0, a1, -c.depth, 0, top, y1, wall, si);
  // The coping: out on all sides, and a closed box.
  const co = c.copingOut;
  solidBox(m, o, t, n, a0 - (ends[0] ? co : 0), a1 + (ends[1] ? co : 0), -c.depth - co, co, y1, y1 + KIT.coping.height, trim, si);
}

// The back, the top, and the two ends of a box from d0 to d1 (no front and
// no bottom face).
function solidBoxNoFront(m, o, t, n, a0, a1, d0, d1, y0, y1, color, style) {
  const at = (a, y, d) => [o[0] + t[0] * a + n[0] * d, y, o[1] + t[1] * a + n[1] * d];
  quad(m, at(a0, y0, d0), at(a1, y0, d0), at(a1, y1, d0), at(a0, y1, d0), color, [-n[0], 0, -n[1]], style);
  quad(m, at(a0, y1, d0), at(a1, y1, d0), at(a1, y1, d1), at(a0, y1, d1), color, [0, 1, 0], style);
  quad(m, at(a0, y0, d0), at(a0, y0, d1), at(a0, y1, d1), at(a0, y1, d0), color, [-t[0], 0, -t[1]], style);
  quad(m, at(a1, y0, d0), at(a1, y0, d1), at(a1, y1, d1), at(a1, y1, d0), color, [t[0], 0, t[1]], style);
}

// The stair bulkhead: a painted steel box on the roof at one end of the
// long axis of the footprint rectangle (`seed & 1` picks the end), with a
// darker steel coping. The box is roof-plan.js bulkheadBox(), so the roof
// props stand clear of it. Returns 1 when it builds the box, else 0. It
// builds no box when the box is too narrow or when it does not stand
// `crown.margin` from every wall.
export function stairBulkhead(m, ring, top, style, si, wall, seed) {
  const c = KIT.crown;
  const box = bulkheadBox(ring, style, seed, c);
  if (!box) return 0;
  const { cx, cz, u, v, ha, hc, height } = box;
  // A box on a "wall" through the center: o is the box center, t is u,
  // and n is v, so a runs along u and d runs along v.
  const o = [cx, cz];
  solidBox(m, o, u, v, -ha, ha, -hc, hc, top, top + height, c.metal, si, false);
  const [co, ch] = c.bulkheadCoping;
  solidBox(m, o, u, v, -ha - co, ha + co, -hc - co, hc + co, top + height, top + height + ch, c.metalCap, si);
  return 1;
}

// The crown of one building, into mesh `m`: the raised center parapet and
// the stair bulkhead. `top` is the wall top, `wall` the wall color, and
// `seed` a hash of the building id. Returns { crown, bulkhead }.
export function crownKit(m, ring, top, style, si, wall, seed) {
  if (!style.crown) return { crown: 0, bulkhead: 0 };
  return { crown: crownPanel(m, ring, top, style, si, wall), bulkhead: stairBulkhead(m, ring, top, style, si, wall, seed) };
}

// The choice of the front wall when no wall faces a street (frontEdge()).
// A wall can be the front when it is at least `minLength` of the longest
// wall. From 3 points on the wall (`samples`, fractions of the wall), the
// test marches out along the normal from `near` to `far` meters in `step`
// meter steps. It stops at the first footprint of another building. A
// neighbor wall wraps the sign band when it also faces open ground: its
// mean open distance is at least `wrapOpen`, or it faces a street.
export const FRONT = { near: 4, far: 60, step: 2, minLength: 0.7, samples: [0.25, 0.5, 0.75], wrapOpen: 20, minWrap: 4 };

// Pure: what wall i of a ring looks out on. `isStreet(x, z)` is true on a
// street; `isBlocked(x, z)` is true in the footprint of another building or
// out of the level. Returns { street, open }: the median over the sample
// lines of the distance to a street before a footprint (Infinity when a
// line has none), and the mean distance to the first footprint (FRONT.far
// when there is none). The median ignores one stray street sample, such as
// a short drive between the wall and a neighbor.
export function wallOutlook(ring, i, isStreet, isBlocked = () => false, f = FRONT) {
  const { o, t, n, len } = wallOf(ring, i);
  const streets = [];
  let open = 0;
  for (const s of f.samples) {
    const x0 = o[0] + t[0] * len * s;
    const z0 = o[1] + t[1] * len * s;
    let hit = f.far;
    let street = Infinity;
    for (let d = f.near; d <= f.far; d += f.step) {
      const x = x0 + n[0] * d;
      const z = z0 + n[1] * d;
      if (isBlocked(x, z)) {
        hit = d;
        break;
      }
      if (street === Infinity && isStreet(x, z)) street = d;
    }
    streets.push(street);
    open += hit;
  }
  streets.sort((a, b) => a - b);
  return { street: streets[Math.floor(streets.length / 2)], open: open / f.samples.length };
}

// True when the corner between wall i and the next wall is an outside
// corner, so a sign band can turn it.
function outsideCorner(ring, i) {
  const a = wallOf(ring, i);
  const b = wallOf(ring, (i + 1) % ring.length);
  return a.n[0] * b.t[0] + a.n[1] * b.t[1] < -0.5;
}

// The walls next to the front wall `edge` that the sign band wraps onto.
function wrapWalls(ring, edge, isStreet, isBlocked, streets, f) {
  const n = ring.length;
  const out = [];
  const next = (edge + 1) % n;
  const prev = (edge - 1 + n) % n;
  for (const [j, corner] of [[prev, prev], [next, edge]]) {
    if (j === edge || out.includes(j) || !outsideCorner(ring, corner)) continue;
    if (wallOf(ring, j).len < f.minWrap) continue;
    if (streets.includes(j) || wallOutlook(ring, j, isStreet, isBlocked, f).open >= f.wrapOpen) out.push(j);
  }
  return out;
}

// The front wall of a building: the longest wall that faces a street
// (streetWalls() in geo-mesh.js), with `street: true`. Else, of the long
// walls (FRONT.minLength), the wall with the nearest street in front of
// it, then the wall with the most open ground, then the longest wall, with
// `street: false`. So a shop front does not face the back of a neighbor.
// `wraps` lists the next walls that the sign band turns onto (wrapWalls()).
// Returns { edge, street, wraps }.
export function frontEdge(ring, isStreet, isBlocked = () => false, f = FRONT) {
  const walls = streetWalls(ring, isStreet);
  if (walls.length) {
    const edge = longestWall(ring, walls);
    return { edge, street: true, wraps: wrapWalls(ring, edge, isStreet, isBlocked, walls, f) };
  }
  const longest = wallOf(ring, longestWall(ring)).len;
  let best = null;
  for (let i = 0; i < ring.length; i += 1) {
    const len = wallOf(ring, i).len;
    if (len < longest * f.minLength - 1e-9) continue;
    const c = { i, len, ...wallOutlook(ring, i, isStreet, isBlocked, f) };
    if (!best || c.street < best.street || (c.street === best.street && (c.open > best.open + 1e-9 || (Math.abs(c.open - best.open) <= 1e-9 && c.len > best.len + 1e-9)))) best = c;
  }
  return { edge: best.i, street: false, wraps: wrapWalls(ring, best.i, isStreet, isBlocked, walls, f) };
}

// A double-sided quad, so an awning shows from below and from above.
function twoSided(m, a, b, c, d, color, normal, style) {
  quad(m, a, b, c, d, color, normal, style);
  quad(m, a, b, c, d, color, [-normal[0], -normal[1], -normal[2]], style);
}

// The sign band in bay k of a wall (wallOf()) with `bays` bays, from y0 to
// y1, and a blank board on it when `board` is true. The band has only a
// front face and a top face, and the board has only a front face. The
// piers stand in front of the band ends, and this keeps the triangle count
// low (there are about 2,000 bands on the BeltLine level). Returns true
// when it builds the band.
function signBay(m, { o, t, n, len }, bays, k, y0, y1, color, style, si, board, boards = null) {
  const g = KIT.sign;
  const bl = len / bays;
  const w = KIT.pier.width / 2;
  // The pier centers, as in wallDepth().
  const pier = (i) => Math.min(Math.max(i * bl, w), len - w);
  const a0 = pier(k) + g.pierGap;
  const a1 = pier(k + 1) - g.pierGap;
  if (!(y1 > y0) || a1 - a0 < 0.5) return false;
  const at = (a, y, d) => [o[0] + t[0] * a + n[0] * d, y, o[1] + t[1] * a + n[1] * d];
  const out = [n[0], 0, n[1]];
  quad(m, at(a0, y0, g.out), at(a1, y0, g.out), at(a1, y1, g.out), at(a0, y1, g.out), color, out, si);
  quad(m, at(a0, y1, 0), at(a1, y1, 0), at(a1, y1, g.out), at(a0, y1, g.out), color, [0, 1, 0], si);
  if (!board) return true;
  // A blank board on the band. It reads as a shop name at 30 m; the shop
  // name decals (render/shop-names.js) draw the name on it.
  const bw = (a1 - a0) * g.boardWidth;
  const bh = (y1 - y0) * g.boardHeight;
  const am = (a0 + a1) / 2;
  const ym = (y0 + y1) / 2;
  const d = g.out + g.boardOut;
  quad(m, at(am - bw / 2, ym - bh / 2, d), at(am + bw / 2, ym - bh / 2, d), at(am + bw / 2, ym + bh / 2, d), at(am - bw / 2, ym + bh / 2, d), style.trim, out, si);
  if (boards) {
    const [px, , pz] = at(am, ym, d);
    boards.push({ x: px, y: ym, z: pz, w: bw, h: bh, nx: n[0], nz: n[1] });
  }
  return true;
}

// The shop front on the wall `front.edge` (frontEdge()) of one storefront
// building, into mesh `m`: a painted sign band in each bay between the
// piers, a blank cream board on every second bay, the band on the corner
// bay of each wall in `front.wraps`, and awnings when
// `front.street` is false (awningsFor() covers a street wall). The walls go
// from `base`, with floors of `floorH`. `seed` picks the sign color and the
// awning bays. Returns { sign, awning }.
//
// The kit awnings are render-only. They hang under the sign band, so the
// band stays in view.
// A bay in `covers.sign` (facade-kit-glb.js) has GLB shop glass and its
// own sign board: no band there.
export function shopFront(m, ring, style, si, base, floorH, front, seed, awningColor = AWNING_COLORS[seed % AWNING_COLORS.length], boards = null, covers = null) {
  const counts = { sign: 0, awning: 0 };
  if (!front || front.edge < 0 || front.edge >= ring.length) return counts;
  const { o, t, n, len } = wallOf(ring, front.edge);
  if (len < KIT.pier.width * 2) return counts;
  const g = KIT.sign;
  const bays = Math.max(1, Math.round(len / style.bay));
  const bl = len / bays;
  const y0 = base + g.y0 * floorH;
  const y1 = base + floorH - KIT.belt.height / 2 - g.beltGap;
  const color = SIGN_COLORS[seed % SIGN_COLORS.length];
  const at = (a, y, d) => [o[0] + t[0] * a + n[0] * d, y, o[1] + t[1] * a + n[1] * d];
  for (let k = 0; k < bays; k += 1) if (!covers?.sign.has(`${front.edge}:${k}`) && signBay(m, wallOf(ring, front.edge), bays, k, y0, y1, color, style, si, k % 2 === 0, boards)) counts.sign += 1;
  // The sign band turns the corner: the bay at the corner of each wrap wall.
  for (const j of front.wraps ?? []) {
    const wj = wallOf(ring, j);
    const bj = Math.max(1, Math.round(wj.len / style.bay));
    const k = j === (front.edge + 1) % ring.length ? 0 : bj - 1;
    if (!covers?.sign.has(`${j}:${k}`) && signBay(m, wj, bj, k, y0, y1, color, style, si, true, boards)) counts.sign += 1;
  }
  if (front.street || !(style.awnings > 0)) return counts;
  const aw = KIT.awning;
  const rand = seededRandom(seed);
  const chosen = new Set();
  for (let k = 0; k < bays; k += 1) if (rand() < Math.max(style.awnings, aw.minChance)) chosen.add(k);
  if (chosen.size < 2) {
    const c0 = Math.floor((bays - 1) / 2);
    chosen.add(c0);
    chosen.add(Math.min(bays - 1, c0 + 1));
  }
  // Under the sign band, and no higher than the street awnings.
  const top = Math.min(base + awningHeight(style), y0);
  const slope = [n[0] * aw.drop, aw.out, n[1] * aw.drop];
  for (const k of [...chosen].sort((a, b) => a - b)) {
    const a0 = (k + aw.t0) * bl;
    const a1 = (k + aw.t1) * bl;
    const yb = top - aw.drop;
    twoSided(m, at(a0, top, 0.02), at(a1, top, 0.02), at(a1, yb, 0.02 + aw.out), at(a0, yb, 0.02 + aw.out), awningColor, slope, si);
    twoSided(m, at(a0, yb, 0.02 + aw.out), at(a1, yb, 0.02 + aw.out), at(a1, yb - aw.valance, 0.02 + aw.out), at(a0, yb - aw.valance, 0.02 + aw.out), awningColor, [n[0], 0, n[1]], si);
    counts.awning += 1;
  }
  return counts;
}

// The door bay of a front wall: `front.door` (frontWalk()), or the center
// bay. `bays` is the bay count of the wall.
export function doorBay(front, bays) {
  const k = front?.door;
  return Number.isInteger(k) && k >= 0 && k < bays ? k : Math.floor((bays - 1) / 2);
}

// The shop entrance on the wall `front.edge` of one storefront building,
// into mesh `m` (a depth tile): a painted door with a glass light and a
// trim surround in the door bay (doorBay()), a stone step in front of it,
// and a wall lamp on each inner pier. The walls go from `base`, with floors
// of `floorH`. The step goes down to `foot`, so it meets the ground on a
// slope. `color` is the door paint (the sign color). Returns
// { door, step, sconce }.
//
// The door stands 0.15 m over the floor line: the step is the sill of the
// door. The step and the door are render-only, like the rest of the kit.
// With `covers.door` (facade-kit-glb.js) the GLB storefront has the door:
// only the step and the lamps go here, the lamps on the GLB pilasters.
export function shopEntrance(m, ring, style, si, base, floorH, front, foot = base, color = SIGN_COLORS[0], covers = null) {
  const counts = { door: 0, step: 0, sconce: 0 };
  if (!front || front.edge < 0 || front.edge >= ring.length) return counts;
  const w = wallOf(ring, front.edge);
  const { o, t, n, len } = w;
  if (len < KIT.pier.width * 2) return counts;
  const bays = Math.max(1, Math.round(len / style.bay));
  const bl = len / bays;
  const D = KIT.door;
  const S = KIT.step;
  const k = doorBay(front, bays);
  const am = (k + 0.5) * bl;
  const half = D.width / 2;
  // The door and its surround must fit between the piers of the bay.
  if (half + D.trim <= bl / 2 - KIT.pier.width / 2 - 0.05) {
    const y0 = base + S.height;
    const y1 = y0 + D.height;
    // The step: from the foot of the plinth up to the door sill.
    wallBox(m, o, t, n, am - S.width / 2, am + S.width / 2, Math.min(foot, base), y0, S.depth, style.trim.map((v) => v * 0.9), si, false, true);
    counts.step = 1;
  }
  if (half + D.trim <= bl / 2 - KIT.pier.width / 2 - 0.05 && !covers?.door) {
    const y0 = base + S.height;
    const y1 = y0 + D.height;
    // The door leaf, and a dark glass light in it.
    wallBox(m, o, t, n, am - half, am + half, y0, y1, D.out, color, si, false, true);
    const [lw, lh] = D.light;
    const ly = y0 + D.lightY;
    faceQuad(m, w, am - lw / 2, am + lw / 2, ly, ly + lh, D.out + 0.004, style.glass.map((v) => v * 0.7), si);
    // The trim surround: two jambs and a head.
    wallBox(m, o, t, n, am - half - D.trim, am - half, y0, y1, D.trimOut, style.trim, si, false, true);
    wallBox(m, o, t, n, am + half, am + half + D.trim, y0, y1, D.trimOut, style.trim, si, false, true);
    wallBox(m, o, t, n, am - half - D.trim, am + half + D.trim, y1, y1 + D.head, D.trimOut, style.trim, si, true, true);
    counts.door = 1;
  }
  // A lamp on each inner pier, on the pier face.
  const L = KIT.sconce;
  const ys = base + Math.min(L.y * floorH, L.maxY);
  const [pw, ph, pd] = L.plate;
  const [lw2, lh2, ld] = L.lamp;
  for (let p = 1; p < bays; p += 1) {
    const c = p * bl;
    const po = covers?.pier.has(`${front.edge}:${p}`) ? GLB_PILASTER_OUT : KIT.pier.out;
    wallBox(m, o, t, n, c - pw / 2, c + pw / 2, ys - ph / 2, ys + ph / 2, po + pd, L.plateColor, si, true, true);
    wallBox(m, o, t, n, c - lw2 / 2, c + lw2 / 2, ys - lh2 / 2, ys + lh2 / 2, po + pd + ld, L.lampColor, si, true, true);
    counts.sconce += 1;
  }
  return counts;
}

// At Irwin the shader continues around the corner. The GLB dresses
// only the four bays of the primary frontage.
// Lake's short ground floor doesn't fit its glass module at all. Keep the
// openings, door, awnings and boards. Project the sash around uncovered
// panes in the same depth tile as the piers. Sources and wall audit in
// docs/art-loop/reports/pass-8-building-detail/.
function crossingSash(m, b, ring, style, si, base, floorH, front, covers, mural) {
  const market = b.id === "w211061296"; // 660 Irwin St
  if (!market && b.id !== "w211061295") return; // 700 Lake Ave
  if (!front || b.facadeRule || style.id !== "storefront") return;

  // The shop pane in geo-view.js spans 8–92% of the bay, 13–79% of
  // the floor. Stop short of the sign band at 84%.
  const bottom = base + 0.13 * floorH;
  const top = base + 0.79 * floorH;
  const rail = top - (market ? 0.72 : 0.5);
  // South to the street and around the outer corner to the trail.
  const edges = market ? [1, 3, 5, 7, 8, 9] : [0, 1];
  for (const i of edges) {
    if (i >= ring.length) continue;
    const { o, t, n, len } = wallOf(ring, i);
    if (len < 2) continue;
    if (mural?.edge === i && top + 0.12 > mural.y0 - MURAL_CLEAR) continue;
    const bays = Math.max(1, Math.round(len / style.bay));
    const width = len / bays;
    // Painted multi-light frames at the market, steel on the industrial
    // frontage. Keep the center bar aligned to the shader's mullion.
    const divided = market && n[1] > 0.95;
    const paint = divided ? [0.46, 0.1, 0.065] : market ? [0.12, 0.24, 0.44] : [0.13, 0.22, 0.25];
    const sill = market ? [0.96, 0.65, 0.22] : [0.6, 0.65, 0.62];
    const box = (x0, x1, y0, y1, out, color = paint) => wallBox(m, o, t, n, x0, x1, y0, y1, out, color, si, true, true);
    const door = i === front.edge ? doorBay(front, bays) : -1;
    for (let k = 0; k < bays; k++) {
      if (covers?.sign.has(`${i}:${k}`) || k === door) continue;
      const mid = (k + 0.5) * width;
      // The outer piers sit a half-width inside the wall (wallDepth).
      const half = width * 0.46;
      const inset = market ? 0 : KIT.pier.width / 2 + 0.01;
      const l = Math.max(mid - half, k * width + inset, 2 * inset);
      const r = Math.min(mid + half, (k + 1) * width - inset, len - 2 * inset);
      box(l, r, bottom - 0.14, bottom, 0.2, sill);
      box(l, r, top, top + 0.11, 0.16);
      box(l, l + 0.12, bottom, top, 0.14);
      box(r - 0.12, r, bottom, top, 0.14);
      box(mid - 0.07, mid + 0.07, bottom, top, 0.09);
      box(l + 0.12, r - 0.12, rail, rail + 0.08, 0.11);
      for (const x of [mid - half / 2, mid + half / 2]) {
        box(x - 0.03, x + 0.03, divided ? bottom : rail + 0.08, top, 0.055);
      }
      if (divided) box(l + 0.12, r - 0.12, bottom + 1, bottom + 1.065, 0.075);
    }
  }
}

// A flat quad on a wall (wallOf()), `d` meters out, facing out.
function faceQuad(m, { o, t, n }, a0, a1, y0, y1, d, color, si) {
  const at = (a, y) => [o[0] + t[0] * a + n[0] * d, y, o[1] + t[1] * a + n[1] * d];
  quad(m, at(a0, y0), at(a1, y0), at(a1, y1), at(a0, y1), color, [n[0], 0, n[1]], si);
}

// The vent stacks of a roof plan (roof-plan.js roofPlan()), into mesh `m`:
// a pipe and a wider cap on each vent, on the roof at `top`. Returns the
// vent count.
export function roofVents(m, parts, top, si) {
  const V = KIT.vent;
  let count = 0;
  for (const p of parts) {
    if (p.kind !== "vent") continue;
    // The plan yaw turns +x toward the long axis: (cos yaw, -sin yaw).
    const u = [Math.cos(p.yaw), -Math.sin(p.yaw)];
    const v = [-u[1], u[0]];
    const o = [p.x, p.z];
    const yc = top + p.height;
    solidBox(m, o, u, v, -V.pipe, V.pipe, -V.pipe, V.pipe, top, yc, V.color, si, false);
    solidBox(m, o, u, v, -V.cap, V.cap, -V.cap, V.cap, yc, yc + V.capHeight, V.color.map((x) => x * 0.8), si);
    count += 1;
  }
  return count;
}

// The solar rows of a roof plan (roof-plan.js roofPlan()), into mesh `m`:
// a tilted steel frame for each row, on the roof at `top`, and a dark face
// for each panel on it. The panels face the south (+z) side of the row.
// Returns the row count.
export function roofSolar(m, parts, top, si) {
  const S = KIT.solar;
  let count = 0;
  for (const p of parts) {
    if (p.kind !== "solar") continue;
    const u = [Math.cos(p.yaw), -Math.sin(p.yaw)];
    // v is the short axis of the row; it points to the south half (+z).
    let v = [-u[1], u[0]];
    if (v[1] < 0) v = [-v[0], -v[1]];
    const n = Math.max(1, Math.round((2 * p.ha) / S.module));
    const w = (2 * p.ha) / n;
    const lo = top + S.foot;
    const hi = lo + 2 * p.hc * Math.tan(S.tilt);
    const at = (a, c, y) => [p.x + u[0] * a + v[0] * c, y, p.z + u[1] * a + v[1] * c];
    const up = [v[0] * Math.sin(S.tilt), Math.cos(S.tilt), v[1] * Math.sin(S.tilt)];
    // The frame of the row: a light steel slab. The panels are a little
    // over its top, with a frame joint between two panels.
    const A = p.ha;
    quad(m, at(-A, p.hc, lo), at(A, p.hc, lo), at(A, -p.hc, hi), at(-A, -p.hc, hi), S.frame, up, si);
    quad(m, at(-A, p.hc, top), at(A, p.hc, top), at(A, p.hc, lo), at(-A, p.hc, lo), S.frame, [v[0], 0, v[1]], si);
    quad(m, at(-A, -p.hc, top), at(A, -p.hc, top), at(A, -p.hc, hi), at(-A, -p.hc, hi), S.frame, [-v[0], 0, -v[1]], si);
    quad(m, at(-A, p.hc, top), at(-A, -p.hc, top), at(-A, -p.hc, hi), at(-A, p.hc, lo), S.frame, [-u[0], 0, -u[1]], si);
    quad(m, at(A, p.hc, top), at(A, -p.hc, top), at(A, -p.hc, hi), at(A, p.hc, lo), S.frame, [u[0], 0, u[1]], si);
    // The panel faces, 2 cm over the frame top, from the high north edge
    // (c = -hc) down to the low south edge (c = +hc).
    const lift = 0.02 / Math.cos(S.tilt);
    const e = S.gap / 2;
    for (let k = 0; k < n; k += 1) {
      const a0 = -A + k * w + e;
      const a1 = a0 + w - S.gap;
      quad(m, at(a0, p.hc - e, lo + lift), at(a1, p.hc - e, lo + lift), at(a1, -p.hc + e, hi + lift), at(a0, -p.hc + e, hi + lift), S.panel, up, si);
    }
    count += 1;
  }
  return count;
}

// The along span [a0, a1] of the porch on a front wall of length `len` with
// `bays` bays and the door in bay `door`: as wide as `width` (KIT.porch.width),
// centered on the door, and kept on the wall. Returns null when the wall is
// too short for a porch.
export function porchSpan(len, bays, door, width = KIT.porch.width) {
  const P = KIT.porch;
  const w = Math.min(width, len - 0.4);
  if (w < P.minWidth) return null;
  const am = ((door + 0.5) * len) / bays;
  const a0 = Math.min(Math.max(am - w / 2, 0.2), len - 0.2 - w);
  return { a0, a1: a0 + w, door: am };
}

// The step count of a porch stair from the deck at `deck` down to the
// ground at `ground`.
export function porchSteps(deck, ground) {
  const P = KIT.porch;
  const n = Number.isFinite(ground) ? Math.ceil((deck - ground) / P.riser) - 1 : P.steps;
  return Math.min(P.maxSteps, Math.max(P.steps, n));
}

// The porch of a house on the wall `front.edge`, into mesh `m` (a depth
// tile). The porch and its stair are `front.clear` m deep or less
// (houseFronts()), so they stay off the ways and the other buildings. The
// stair goes down to `front.ground`, the ground in front of the porch. It has a deck on a skirt down
// to `foot`, knee walls with a gap at the steps, a post at each front
// corner and one in each gap side, a beam, a shed roof under the eave and
// under the first floor windows, two steps, and a painted door. `wall` is
// the wall color: the knee walls and the roof fascia match the house.
// Returns 1 when it builds the porch, else 0.
export function housePorch(m, ring, style, si, base, floorH, top, front, foot = base, wall = style.walls[0], pitch = KIT.roof.pitch) {
  const P = KIT.porch;
  if (!front || front.edge < 0 || front.edge >= ring.length) return 0;
  const w = wallOf(ring, front.edge);
  const { o, t, n, len } = w;
  const bays = Math.max(1, Math.round(len / style.bay));
  const span = porchSpan(len, bays, doorBay(front, bays));
  if (!span) return 0;
  const dt = base + P.deck;
  const ground = Number.isFinite(front.ground) ? Math.min(front.ground, base) : Math.min(foot, base);
  // The stair gets fewer steps when the full stair does not fit the clear
  // depth. Then the last step is taller, down to the ground.
  const room = Math.floor(((front.clear ?? Infinity) - P.minDepth - P.margin) / P.run + 1e-9);
  const steps = Math.min(porchSteps(dt, front.ground), room);
  if (steps < 1) return 0;
  const run = steps * P.run;
  const depth = Math.min(P.depth, (front.clear ?? Infinity) - run - P.margin);
  if (depth < P.minDepth) return 0;
  // The roof: under the eave of a gable roof and under the window sills of
  // the second floor.
  const eave = top - KIT.roof.overhang * Math.tan(pitch);
  const sill2 = floorH < top - base - 0.01 ? base + (1 + WINDOW_CENTER - (style.window[1] + FRAME) / 2) * floorH - KIT.sill.height : Infinity;
  const yb = Math.min(base + floorH - 0.1, eave - 0.1, sill2 - 0.15);
  const yf = yb - P.rise;
  if (yf - P.beam - dt < P.clear) return 0;
  const { a0, a1, door: am } = span;
  const sw = P.stepWidth / 2;
  const trim = style.trim;
  // The deck, on a skirt to the ground.
  solidBox(m, o, t, n, a0 + 0.06, a1 - 0.06, 0, depth - 0.06, Math.min(foot, ground) - 0.05, dt - 0.06, P.skirt, si, false);
  solidBox(m, o, t, n, a0, a1, 0, depth + 0.04, dt - 0.06, dt, P.wood, si, false);
  // The knee walls: the two sides, and the front with a gap at the steps.
  const kt = P.kneeT;
  const kTop = dt + P.knee;
  const ps = P.post / 2;
  solidBox(m, o, t, n, a0, a0 + kt, 0.02, depth - ps, dt, kTop, wall, si, false);
  solidBox(m, o, t, n, a1 - kt, a1, 0.02, depth - ps, dt, kTop, wall, si, false);
  solidBox(m, o, t, n, a0, am - sw - ps, depth - kt, depth, dt, kTop, wall, si, false);
  solidBox(m, o, t, n, am + sw + ps, a1, depth - kt, depth, dt, kTop, wall, si, false);
  // A trim cap on each knee wall.
  for (const [b0, b1, d0, d1] of [[a0, a0 + kt, 0.02, depth - ps], [a1 - kt, a1, 0.02, depth - ps], [a0, am - sw - ps, depth - kt, depth], [am + sw + ps, a1, depth - kt, depth]]) {
    solidBox(m, o, t, n, b0 - 0.03, b1 + 0.03, d0, d1 + 0.03, kTop, kTop + 0.06, trim, si, false);
  }
  // The posts: at the front corners and at each side of the steps.
  const yBeam = yf - P.beam;
  for (const a of [a0 + ps, am - sw - ps, am + sw + ps, a1 - ps]) solidBox(m, o, t, n, a - ps, a + ps, depth - 2 * ps, depth, dt, yBeam, trim, si, false);
  // The beam over the posts.
  solidBox(m, o, t, n, a0, a1, depth - 2 * ps, depth, yBeam, yf, trim, si);
  // The shed roof: a slab from the wall at yb down to the front at yf.
  const oh = P.overhang;
  const at = (a, y, d) => [o[0] + t[0] * a + n[0] * d, y, o[1] + t[1] * a + n[1] * d];
  const d1 = depth + oh;
  const fall = (P.rise * d1) / depth;
  const yE = yb - fall;
  const T = P.slab;
  const slope = [n[0] * (fall / d1), 1, n[1] * (fall / d1)];
  const shingle = SHINGLES[(hash32(`${front.edge}:${Math.round(len * 10)}`) >>> 0) % SHINGLES.length];
  quad(m, at(a0 - oh, yb + T, 0), at(a1 + oh, yb + T, 0), at(a1 + oh, yE + T, d1), at(a0 - oh, yE + T, d1), shingle, slope, si);
  quad(m, at(a0 - oh, yb, 0), at(a1 + oh, yb, 0), at(a1 + oh, yE, d1), at(a0 - oh, yE, d1), trim, [0, -1, 0], si);
  quad(m, at(a0 - oh, yE, d1), at(a1 + oh, yE, d1), at(a1 + oh, yE + T, d1), at(a0 - oh, yE + T, d1), trim, [n[0], 0, n[1]], si);
  quad(m, at(a0 - oh, yb, 0), at(a0 - oh, yE, d1), at(a0 - oh, yE + T, d1), at(a0 - oh, yb + T, 0), trim, [-t[0], 0, -t[1]], si);
  quad(m, at(a1 + oh, yb, 0), at(a1 + oh, yE, d1), at(a1 + oh, yE + T, d1), at(a1 + oh, yb + T, 0), trim, [t[0], 0, t[1]], si);
  // The stair: from the deck down to the ground, each step `run` m out.
  // Each step goes a little under the ground, so it meets a slope.
  for (let k = 1; k <= steps; k += 1) {
    const y = dt - (k * (dt - ground)) / (steps + 1);
    solidBox(m, o, t, n, am - sw, am + sw, depth + (k - 1) * P.run, depth + k * P.run, ground - 0.2, y, P.wood, si, false);
  }
  // The door: a painted leaf with a trim surround, on the deck.
  const D = KIT.houseDoor;
  const half = D.width / 2;
  const color = SIGN_COLORS[hash32(`${front.edge}:${Math.round(len * 100)}`) % SIGN_COLORS.length];
  const y1 = Math.min(dt + D.height, yb - D.head - 0.05);
  wallBox(m, o, t, n, am - half, am + half, dt, y1, D.out, color, si, false, true);
  wallBox(m, o, t, n, am - half - D.trim, am - half, dt, y1, D.trimOut, trim, si, false, true);
  wallBox(m, o, t, n, am + half, am + half + D.trim, dt, y1, D.trimOut, trim, si, false, true);
  wallBox(m, o, t, n, am - half - D.trim, am + half + D.trim, y1, y1 + D.head, D.trimOut, trim, si, true, true);
  return 1;
}

// The Victorian (Queen Anne) house of the historic districts (#407). The
// sources for each part are in docs/research/2026-11-28-inman-park-victorian.md.
//
// - roof: a steep hip roof at `pitch`, with a front gable of `gablePitch`
//   on the front side. The gable is `gableWidth` of the side (from `gableMin`
//   to `gableMax` m), toward the porch end (away from the turret), and
//   sticks out `gableOut` m over the wall. Its face is the accent color.
// - turret: a round (8-sided) tower on a front corner of `chance` percent of
//   the houses with a front wall of `minWall` m or more. The radius is
//   `radius` of the front wall (from `minR` to `maxR` m). The tower sticks
//   out `out` m from the two walls, rises `rise` m over the wall top, and
//   has a cone roof `cone` radii high.
// - porch: as wide as the front wall, and around the corner onto the side
//   wall for `wrap` m (a wrap porch), on turned posts (a base block, a
//   shaft, and a turned collar) no more than `postGap` m apart, with a
//   balustrade of `rail` m and a spindle frieze under the beam.
export const VICTORIAN = {
  pitch: (45 * Math.PI) / 180,
  gablePitch: (52 * Math.PI) / 180,
  gableWidth: 0.5,
  gableMin: 3,
  gableMax: 6,
  gableOut: 0.3,
  turret: { chance: 50, minWall: 7, radius: 0.17, minR: 1.2, maxR: 1.7, out: 0.5, rise: 1.2, cone: 2.2, coneOut: 0.25, band: 0.4, sides: 8 },
  porch: { wrap: 3.6, minWrap: 2, postGap: 2.6, rail: 0.85, railT: 0.07, frieze: 0.16, post: 0.13, postBase: 0.22, collar: 0.2 },
};

// Pure: the plan of one Victorian house on its front wall `edge`: the
// turret (true or false), the corner of the turret (`turretEnd` 1 is the
// end of the wall, 0 the start), its radius `r`, and the porch wrap end
// (the other corner). Deterministic for a building id.
export function victorianPlan(id, ring, edge) {
  const T = VICTORIAN.turret;
  const n = ring.length;
  const w = wallOf(ring, edge);
  const h = hash32(`${id}:victorian`);
  const turretEnd = h & 1;
  // outsideCorner(ring, i) is the corner between wall i and wall i + 1.
  const corner = (end) => (end ? edge : (edge - 1 + n) % n);
  const r = Math.min(T.maxR, Math.max(T.minR, w.len * T.radius));
  const turret = (h >>> 1) % 100 < T.chance && w.len >= T.minWall && outsideCorner(ring, corner(turretEnd));
  const wrapEnd = 1 - turretEnd;
  return { turret, turretEnd, r, wrapEnd, wrapCorner: outsideCorner(ring, corner(wrapEnd)) };
}

// Pure: the along span of the Victorian porch on a front wall of length
// `len` (porchSpan() with the whole wall), cut back at the turret corner,
// so the porch stops at the tower. Returns null when the wall is too short.
export function victorianSpan(len, bays, door, plan) {
  const span = porchSpan(len, bays, door, len);
  if (!span || !plan.turret) return span;
  const T = VICTORIAN.turret;
  const cut = 2 * plan.r - T.out + 0.1;
  let { a0, a1 } = span;
  if (plan.turretEnd) a1 = Math.min(a1, len - cut);
  else a0 = Math.max(a0, cut);
  if (a1 - a0 < KIT.porch.minWidth) return null;
  const am = Math.min(Math.max(span.door, a0 + 1), a1 - 1);
  return { a0, a1, door: am };
}

// The side wall of the wrap porch: { edge, b0, b1 } along that wall, or
// null. `end` 1 wraps onto the next wall, 0 onto the previous wall.
export function wrapWall(ring, edge, end) {
  const n = ring.length;
  const side = end ? (edge + 1) % n : (edge - 1 + n) % n;
  const len = wallOf(ring, side).len;
  const run = Math.min(VICTORIAN.porch.wrap, len - 0.4);
  if (run < VICTORIAN.porch.minWrap) return null;
  return end ? { edge: side, b0: 0, b1: run } : { edge: side, b0: len - run, b1: len };
}

// A turned post from y0 to y1 at [x, z] (the center), on wall axes t and n:
// a square base block, a thin shaft, and a turned collar at 0.4 of the
// height.
function turnedPost(m, o, t, n, a, d, y0, y1, color, si) {
  const P = VICTORIAN.porch;
  const hb = P.postBase / 2;
  const hs = P.post / 2;
  const hc = P.collar / 2;
  const base = Math.min(0.5, (y1 - y0) * 0.22);
  solidBox(m, o, t, n, a - hb, a + hb, d - hb, d + hb, y0, y0 + base, color, si, false);
  solidBox(m, o, t, n, a - hs, a + hs, d - hs, d + hs, y0 + base, y1, color, si, false);
  const yc = y0 + (y1 - y0) * 0.42;
  solidBox(m, o, t, n, a - hc, a + hc, d - hc, d + hc, yc, yc + 0.32, color, si);
}

// The posts of one porch run from a0 to a1 at depth `d`: the two ends, the
// `fixed` posts (the stair sides), and more posts so no gap is over
// VICTORIAN.porch.postGap. Returns the list of post positions.
export function porchPosts(a0, a1, fixed = []) {
  const P = VICTORIAN.porch;
  const list = [a0, ...fixed, a1].sort((x, y) => x - y);
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    if (i > 0) {
      const gap = list[i] - list[i - 1];
      const k = Math.ceil(gap / P.postGap - 1e-9);
      // No post in the stair opening.
      const stair = fixed.length === 2 && list[i - 1] === fixed[0] && list[i] === fixed[1];
      if (!stair) for (let j = 1; j < k; j += 1) out.push(list[i - 1] + (gap * j) / k);
    }
    out.push(list[i]);
  }
  return out;
}

// A balustrade from a0 to a1 along the wall axes, at depth d0..d1 (or a
// run across: along n from d0 to d1 at a0..a1): a bottom rail, a thin
// baluster panel, and a top rail.
function balustrade(m, o, t, n, a0, a1, d0, d1, dt, color, si) {
  const P = VICTORIAN.porch;
  if (a1 - a0 < 0.05 || d1 - d0 < 0.02) return;
  const yTop = dt + P.rail;
  solidBox(m, o, t, n, a0, a1, d0, d1, dt + 0.06, dt + 0.14, color, si, false);
  // The baluster panel is thinner than the rails, so it reads as a row of
  // spindles in shade.
  const inA = (d1 - d0) < (a1 - a0);
  const pa = inA ? [a0, a1] : [a0 + 0.02, a1 - 0.02];
  const pd = inA ? [d0 + 0.02, d1 - 0.02] : [d0, d1];
  solidBox(m, o, t, n, pa[0], pa[1], pd[0], pd[1], dt + 0.14, yTop - 0.08, color, si, false);
  solidBox(m, o, t, n, a0 - 0.02, a1 + 0.02, d0 - 0.02, d1 + 0.02, yTop - 0.08, yTop, color, si);
}

// The steep hip roof with a front gable over the footprint's rectangle,
// into mesh `m`. `side` (1 or -1) moves the gable toward the +t or -t end
// of the front wall `frontEdge`. Returns false when the footprint is not
// near a rectangle or is too wide, as gableRoof().
export function victorianRoof(m, ring, top, wall, shingle, accent, style, frontEdge, side = 1, pitch = VICTORIAN.pitch) {
  const V = VICTORIAN;
  const r = minRect(ring);
  if (!r || r.short > KIT.roof.maxSpan || ringArea(ring) / r.area < KIT.roof.minFill) return false;
  const oh = KIT.roof.overhang;
  const tp = Math.tan(pitch);
  const hl = r.long / 2 + oh;
  const hs = r.short / 2 + oh;
  const eave = top - oh * tp;
  const ridge = top + (r.short / 2) * tp;
  const rl = Math.max(0, r.long / 2 - r.short / 2);
  const { cx, cz, ux, uz } = r;
  const vx = -uz;
  const vz = ux;
  const at = (a, b, y) => [cx + ux * a + vx * b, y, cz + uz * a + vz * b];
  const e0 = at(-hl, -hs, eave);
  const e1 = at(hl, -hs, eave);
  const e2 = at(hl, hs, eave);
  const e3 = at(-hl, hs, eave);
  const r0 = at(-rl, 0, ridge);
  const r1 = at(rl, 0, ridge);
  const faces = [
    [e0, e1, r1, r0, [-vx * tp, 1, -vz * tp]],
    [e3, e2, r1, r0, [vx * tp, 1, vz * tp]],
    [e1, e2, r1, r1, [ux * tp, 1, uz * tp]],
    [e3, e0, r0, r0, [-ux * tp, 1, -uz * tp]],
  ];
  for (const [a, b, c, d, nn] of faces) {
    if (c === d) {
      tri(m, a, b, c, shingle, nn, style);
      // The underside, so the roof shows no hole from below.
      tri(m, a, b, c, shingle, [-nn[0], -1, -nn[2]], style);
    } else {
      quad(m, a, b, c, d, shingle, nn, style);
      quad(m, a, b, c, d, shingle, [-nn[0], -1, -nn[2]], style);
    }
  }
  // The front side of the rectangle: the side whose normal is nearest the
  // normal of the front wall.
  const fw = wallOf(ring, frontEdge >= 0 && frontEdge < ring.length ? frontEdge : longestWall(ring));
  const dv = fw.n[0] * vx + fw.n[1] * vz;
  const du = fw.n[0] * ux + fw.n[1] * uz;
  // In the gable frame: `s` along the front side, `q` out of it, from the
  // side center c; H is the half side length.
  let c, ts, ns, H;
  if (Math.abs(dv) >= Math.abs(du)) {
    const sg = dv >= 0 ? 1 : -1;
    c = [cx + vx * sg * (r.short / 2), cz + vz * sg * (r.short / 2)];
    ns = [vx * sg, vz * sg];
    ts = [ux, uz];
    H = r.long / 2;
  } else {
    const sg = du >= 0 ? 1 : -1;
    c = [cx + ux * sg * (r.long / 2), cz + uz * sg * (r.long / 2)];
    ns = [ux * sg, uz * sg];
    ts = [vx, vz];
    H = r.short / 2;
  }
  // The gable goes toward `side` of the front wall.
  const dir = (ts[0] * fw.t[0] + ts[1] * fw.t[1] >= 0 ? 1 : -1) * side;
  const wg = Math.min(V.gableMax, Math.max(V.gableMin, 2 * H * V.gableWidth), 2 * H - 0.4);
  if (wg < V.gableMin * 0.8) return true;
  const off = dir * Math.max(0, H - wg / 2 - 0.15);
  const tg = Math.tan(V.gablePitch);
  const yg = Math.min(ridge, top + (wg / 2) * tg);
  const go = V.gableOut;
  const half = (yg - top) / tg;
  const yE = yg - (half + go) * tg;
  // The gable runs back until its ridge is under the hip slope.
  const back = Math.max(0.5, (yg - eave) / tp - oh + 0.3);
  const g = (s, q, y) => [c[0] + ts[0] * (off + s) + ns[0] * q, y, c[1] + ts[1] * (off + s) + ns[1] * q];
  const left = [-ts[0] * tg + ns[0] * 0, 1, -ts[1] * tg];
  const right = [ts[0] * tg, 1, ts[1] * tg];
  quad(m, g(-half - go, go, yE), g(-half - go, -back, yE), g(0, -back, yg), g(0, go, yg), shingle, left, style);
  quad(m, g(half + go, go, yE), g(half + go, -back, yE), g(0, -back, yg), g(0, go, yg), shingle, right, style);
  quad(m, g(-half - go, go, yE), g(-half - go, -back, yE), g(0, -back, yg), g(0, go, yg), shingle, [-left[0], -1, -left[2]], style);
  quad(m, g(half + go, go, yE), g(half + go, -back, yE), g(0, -back, yg), g(0, go, yg), shingle, [-right[0], -1, -right[2]], style);
  // The gable face (painted shingles in the accent color), a trim board
  // under it, and a small attic window.
  const front = [ns[0], 0, ns[1]];
  const fq = 0.02;
  tri(m, g(-half, fq, top), g(half, fq, top), g(0, fq, yg), accent, front, style);
  solidBox(m, c, ts, ns, off - half - 0.05, off + half + 0.05, 0, 0.12, top - 0.18, top, STYLES[style]?.trim ?? wall, style, true);
  const wh = Math.min(0.9, (yg - top) * 0.45);
  if (wh > 0.35) {
    const y0 = top + (yg - top) * 0.18;
    quad(m, g(-0.28, fq + 0.01, y0), g(0.28, fq + 0.01, y0), g(0.28, fq + 0.01, y0 + wh), g(-0.28, fq + 0.01, y0 + wh), [0.16, 0.22, 0.3], front, style);
  }
  return true;
}

// The corner turret of a Victorian house on the front wall `edge`, into
// mesh `m`: an 8-sided tower from `foot` to `rise` m over the wall top
// with a tall window on each outer face of each floor, an accent band, a
// cone roof, and a finial. Returns 1 when it builds the tower.
export function victorianTurret(m, ring, edge, plan, foot, base, top, floorH, wall, accent, shingle, trim, glass, si) {
  if (!plan.turret) return 0;
  const T = VICTORIAN.turret;
  const w = wallOf(ring, edge);
  const r = plan.r;
  const inset = r - T.out;
  const a = plan.turretEnd ? w.len - inset : inset;
  const cx = w.o[0] + w.t[0] * a - w.n[0] * inset;
  const cz = w.o[1] + w.t[1] * a - w.n[1] * inset;
  const N = T.sides;
  const pt = (k, rad, y) => {
    const ang = ((k + 0.5) * 2 * Math.PI) / N;
    return [cx + Math.cos(ang) * rad, y, cz + Math.sin(ang) * rad];
  };
  const y0 = Math.min(foot, base) - 0.05;
  const yb = top + T.rise;
  // The house center, so the windows go only on the outer faces.
  let hx = 0;
  let hz = 0;
  for (const p of ring) {
    hx += p[0];
    hz += p[1];
  }
  hx = hx / ring.length - cx;
  hz = hz / ring.length - cz;
  const hl = Math.hypot(hx, hz) || 1;
  const floors = Math.max(1, Math.round((top - base) / floorH));
  for (let k = 0; k < N; k += 1) {
    const ang = ((k + 1) * 2 * Math.PI) / N;
    const nn = [Math.cos(ang), 0, Math.sin(ang)];
    const a0 = pt(k, r, y0);
    const a1 = pt(k + 1, r, y0);
    quad(m, a0, a1, pt(k + 1, r, yb - T.band), pt(k, r, yb - T.band), wall, nn, si);
    // The band under the cone.
    quad(m, pt(k, r + 0.06, yb - T.band), pt(k + 1, r + 0.06, yb - T.band), pt(k + 1, r + 0.06, yb), pt(k, r + 0.06, yb), accent, nn, si);
    quad(m, pt(k, r, yb - T.band), pt(k + 1, r, yb - T.band), pt(k + 1, r + 0.06, yb - T.band), pt(k, r + 0.06, yb - T.band), accent, [0, -1, 0], si);
    // The cone.
    const rc = r + T.coneOut;
    const apex = [cx, yb + rc * T.cone, cz];
    tri(m, pt(k, rc, yb), pt(k + 1, rc, yb), apex, shingle, [nn[0], 0.5, nn[2]], si);
    tri(m, pt(k, rc, yb), pt(k + 1, rc, yb), [cx, yb, cz], shingle, [0, -1, 0], si);
    // A tall window on each outer face of each floor.
    if ((nn[0] * hx + nn[2] * hz) / hl > -0.2) continue;
    const half = Math.sin(Math.PI / N) * r * 0.42;
    const mid = [(a0[0] + a1[0]) / 2 + nn[0] * 0.02, (a0[2] + a1[2]) / 2 + nn[2] * 0.02];
    const tx = -nn[2];
    const tz = nn[0];
    for (let f = 0; f <= floors; f += 1) {
      const yw0 = base + f * floorH + floorH * 0.28;
      const yw1 = Math.min(yw0 + floorH * 0.5, yb - T.band - 0.15);
      if (yw1 - yw0 < 0.5) continue;
      quad(m, [mid[0] - tx * half, yw0, mid[1] - tz * half], [mid[0] + tx * half, yw0, mid[1] + tz * half], [mid[0] + tx * half, yw1, mid[1] + tz * half], [mid[0] - tx * half, yw1, mid[1] - tz * half], glass, nn, si);
    }
  }
  // The finial.
  const apexY = yb + (r + T.coneOut) * T.cone;
  solidBox(m, [cx, cz], [1, 0], [0, 1], -0.06, 0.06, -0.06, 0.06, apexY - 0.2, apexY + 0.55, trim, si);
  return 1;
}

// The wrap porch of a Victorian house, into mesh `m` (a depth tile): the
// porch of housePorch() as wide as the front wall (victorianSpan()), on
// turned posts with a balustrade and a spindle frieze, and with a second
// run around the corner onto the side wall (`front.wrap`, houseFronts()).
// The two shed roofs meet on a hip line at the corner. Returns 1 when it
// builds the porch, else 0.
export function victorianPorch(m, ring, style, si, base, floorH, top, front, foot = base, wall = style.walls[0], accent = style.trim, plan = null, pitch = VICTORIAN.pitch) {
  const P = KIT.porch;
  const V = VICTORIAN.porch;
  if (!front || front.edge < 0 || front.edge >= ring.length) return 0;
  const { o, t, n, len } = wallOf(ring, front.edge);
  const bays = Math.max(1, Math.round(len / style.bay));
  const pl = plan ?? { turret: false, turretEnd: 0, r: 0, wrapEnd: 1, wrapCorner: false };
  const span = victorianSpan(len, bays, doorBay(front, bays), pl);
  if (!span) return 0;
  const dt = base + P.deck;
  const ground = Number.isFinite(front.ground) ? Math.min(front.ground, base) : Math.min(foot, base);
  const room = Math.floor(((front.clear ?? Infinity) - P.minDepth - P.margin) / P.run + 1e-9);
  const steps = Math.min(porchSteps(dt, front.ground), room);
  if (steps < 1) return 0;
  const run = steps * P.run;
  let depth = Math.min(P.depth, (front.clear ?? Infinity) - run - P.margin);
  if (depth < P.minDepth) return 0;
  // The wrap run, when the side wall has room.
  const wrap = front.wrap && Number.isFinite(front.wrap.clear) && front.wrap.clear - P.margin >= P.minDepth ? front.wrap : null;
  if (wrap) depth = Math.min(depth, wrap.clear - P.margin);
  const eave = top - KIT.roof.overhang * Math.tan(pitch);
  const sill2 = floorH < top - base - 0.01 ? base + (1 + WINDOW_CENTER - (style.window[1] + FRAME) / 2) * floorH - KIT.sill.height : Infinity;
  const yb = Math.min(base + floorH - 0.1, eave - 0.1, sill2 - 0.15);
  const yf = yb - P.rise;
  if (yf - P.beam - V.frieze - dt < P.clear) return 0;
  let { a0, a1 } = span;
  const am = span.door;
  // The front run goes past the wall corner by the porch depth on the wrap
  // end, so it covers the corner square.
  if (wrap) {
    if (pl.wrapEnd) a1 = len + depth;
    else a0 = -depth;
  }
  const sw = P.stepWidth / 2;
  const ps = V.postBase / 2;
  const trim = style.trim;
  const yBeam = yf - P.beam;
  const runs = [{ o, t, n, a0, a1, stair: true, open: wrap ? pl.wrapEnd : -1 }];
  if (wrap) {
    const s = wallOf(ring, wrap.edge);
    runs.push({ o: s.o, t: s.t, n: s.n, a0: wrap.b0, a1: wrap.b1, stair: false, open: pl.wrapEnd ? 0 : 1 });
  }
  for (const rn of runs) {
    const { o: ro, t: rt, n: rnn } = rn;
    // The deck, on a skirt to the ground.
    solidBox(m, ro, rt, rnn, rn.a0 + 0.06, rn.a1 - 0.06, 0, depth - 0.06, Math.min(foot, ground) - 0.05, dt - 0.06, P.skirt, si, false);
    solidBox(m, ro, rt, rnn, rn.a0, rn.a1, 0, depth + 0.04, dt - 0.06, dt, P.wood, si, false);
    // The balustrade: the front, with a gap at the steps, and each closed end.
    const d0 = depth - ps - 0.04;
    const d1 = depth - ps + 0.04;
    if (rn.stair) {
      balustrade(m, ro, rt, rnn, rn.a0 + ps, am - sw - ps, d0, d1, dt, trim, si);
      balustrade(m, ro, rt, rnn, am + sw + ps, rn.a1 - ps, d0, d1, dt, trim, si);
    } else balustrade(m, ro, rt, rnn, rn.a0 + ps, rn.a1 - ps, d0, d1, dt, trim, si);
    if (rn.open !== 0) balustrade(m, ro, rt, rnn, rn.a0 + ps - 0.04, rn.a0 + ps + 0.04, 0.02, depth - 2 * ps, dt, trim, si);
    if (rn.open !== 1) balustrade(m, ro, rt, rnn, rn.a1 - ps - 0.04, rn.a1 - ps + 0.04, 0.02, depth - 2 * ps, dt, trim, si);
    // The turned posts, the beam, and the spindle frieze under it.
    const fixed = rn.stair ? [am - sw - ps, am + sw + ps] : [];
    for (const a of porchPosts(rn.a0 + ps, rn.a1 - ps, fixed)) turnedPost(m, ro, rt, rnn, a, depth - ps, dt, yBeam - V.frieze, trim, si);
    solidBox(m, ro, rt, rnn, rn.a0, rn.a1, depth - 2 * ps, depth, yBeam, yf, trim, si);
    solidBox(m, ro, rt, rnn, rn.a0 + ps, rn.a1 - ps, depth - ps - 0.03, depth - ps + 0.03, yBeam - V.frieze, yBeam, accent, si);
  }
  // The shed roofs. On the wrap corner the two roofs meet on the hip line
  // from the wall corner down to the outer corner.
  const oh = P.overhang;
  const d1 = depth + oh;
  const fall = (P.rise * d1) / depth;
  const yE = yb - fall;
  const T = P.slab;
  const shingle = SHINGLES[(hash32(`${front.edge}:${Math.round(len * 10)}`) >>> 0) % SHINGLES.length];
  for (let i = 0; i < runs.length; i += 1) {
    const rn = runs[i];
    const at = (a, y, d) => [rn.o[0] + rn.t[0] * a + rn.n[0] * d, y, rn.o[1] + rn.t[1] * a + rn.n[1] * d];
    // The wall line and the eave line of this roof: [w0, w1] and [e0, e1].
    let w0 = rn.a0 - oh;
    let w1 = rn.a1 + oh;
    let e0 = w0;
    let e1 = w1;
    if (wrap && i === 0) {
      if (pl.wrapEnd) [w1, e1] = [len, len + d1];
      else [w0, e0] = [0, -d1];
    }
    if (wrap && i === 1) {
      const sl = wallOf(ring, wrap.edge).len;
      if (pl.wrapEnd) [w0, e0] = [0, -d1];
      else [w1, e1] = [sl, sl + d1];
    }
    const slope = [rn.n[0] * (fall / d1), 1, rn.n[1] * (fall / d1)];
    quad(m, at(w0, yb + T, 0), at(w1, yb + T, 0), at(e1, yE + T, d1), at(e0, yE + T, d1), shingle, slope, si);
    quad(m, at(w0, yb, 0), at(w1, yb, 0), at(e1, yE, d1), at(e0, yE, d1), trim, [0, -1, 0], si);
    quad(m, at(e0, yE, d1), at(e1, yE, d1), at(e1, yE + T, d1), at(e0, yE + T, d1), trim, [rn.n[0], 0, rn.n[1]], si);
    if (e0 === w0) quad(m, at(w0, yb, 0), at(e0, yE, d1), at(e0, yE + T, d1), at(w0, yb + T, 0), trim, [-rn.t[0], 0, -rn.t[1]], si);
    if (e1 === w1) quad(m, at(w1, yb, 0), at(e1, yE, d1), at(e1, yE + T, d1), at(w1, yb + T, 0), trim, [rn.t[0], 0, rn.t[1]], si);
  }
  // The stair and the door, as housePorch().
  for (let k = 1; k <= steps; k += 1) {
    const y = dt - (k * (dt - ground)) / (steps + 1);
    solidBox(m, o, t, n, am - sw, am + sw, depth + (k - 1) * P.run, depth + k * P.run, ground - 0.2, y, P.wood, si, false);
  }
  const D = KIT.houseDoor;
  const half = D.width / 2;
  const color = SIGN_COLORS[hash32(`${front.edge}:${Math.round(len * 100)}`) % SIGN_COLORS.length];
  const y1 = Math.min(dt + D.height + 0.2, yb - D.head - 0.05);
  wallBox(m, o, t, n, am - half, am + half, dt, y1, D.out, color, si, false, true);
  wallBox(m, o, t, n, am - half - D.trim, am - half, dt, y1, D.trimOut, trim, si, false, true);
  wallBox(m, o, t, n, am + half, am + half + D.trim, dt, y1, D.trimOut, trim, si, false, true);
  wallBox(m, o, t, n, am - half - D.trim, am + half + D.trim, y1, y1 + D.head, D.trimOut, trim, si, true, true);
  return 1;
}

// The part counts of buildingKit() and facadeKit().
const COUNT_KEYS = ["cornice", "coping", "belt", "roof", "sill", "pier", "crown", "bulkhead", "sign", "awning", "lintel", "head", "stack", "door", "step", "sconce", "vent", "porch", "solar", "muralFrame", "turret"];

// The frame of a mural (#198, pbr look): a plain cast-stone cap over the
// mural and a base under it, so the mural reads as paint on a framed wall
// panel. `over` is how far each piece runs past the mural ends, `out` how
// far it sticks out of the wall (the mural is 8 cm out), `height` its
// height, and `gap` the gap between the piece and the mural edge (m).
// `ceiling` is the trim albedo ceiling of the pbr look (pbr-palette.js
// ALBEDO.trim): the kit faces do not get the wall calibration.
export const MURAL_FRAME = { over: 0.12, out: 0.16, height: 0.2, gap: 0.03, ceiling: 0.7 };

// Builds the cap and the base of one mural (muralWalls() in geo-mesh.js) in
// the trim color of its style. Returns 1.
export function muralFrame(m, mural, style, f = MURAL_FRAME) {
  const [ax, az] = mural.a;
  const len = Math.hypot(mural.b[0] - ax, mural.b[1] - az) || 1;
  const t = [(mural.b[0] - ax) / len, (mural.b[1] - az) / len];
  const top = Math.max(...style.trim);
  const color = top > f.ceiling ? style.trim.map((v) => (v * f.ceiling) / top) : style.trim;
  const si = STYLE_INDEX[style.id];
  wallBox(m, mural.a, t, mural.n, -f.over, len + f.over, mural.y1 + f.gap, mural.y1 + f.gap + f.height, f.out, color, si);
  wallBox(m, mural.a, t, mural.n, -f.over, len + f.over, mural.y0 - f.gap - f.height, mural.y0 - f.gap, f.out, color, si);
  return 1;
}

// The kit parts for one building, into mesh `m`. Returns the part counts.
// `span` ({ foot, base, top }, src/level/geo/terrain.js) is where the walls
// stand; without it the building stands on y = 0. The small parts (sills,
// piers, lintels, heads, the stacked cornice, the shop entrance, and the
// vents) go into mesh `depth` (by default `m`).
// `mural` is the mural of the building, if it has one (see wallDepth()).
// `front` ({ edge, street, door }, frontEdges()) is the front wall. Without
// it the building gets no shop front. For a house, `front` is an entry of
// houseFronts() ({ edge, door, clear }), and the house gets a porch.
// `covers` (facade-kit-glb.js kitCovers()) are the parts the GLB facade
// kit of the pbr look replaces.
export function buildingKit(m, b, span = { base: 0, top: b.height }, depth = m, mural = null, front = null, level = null, boards = null, covers = null) {
  const style = STYLES[STYLE_INDEX[chooseStyle(b, level)]];
  const si = STYLE_INDEX[style.id];
  const ring = orientRing(b.outer, false);
  const counts = Object.fromEntries(COUNT_KEYS.map((k) => [k, 0]));
  if (ring.length < 3 || !(b.height > 0)) return counts;
  const { base, top } = span;
  const foot = span.foot ?? base;
  // The same floor count as extrudeFootprint(), so the belt course sits on
  // the line of the facade floors.
  const floors = floorCount(b, style, top - base);
  const floorH = (top - base) / floors;
  // The eave clearance of the walls and the porch: the gable pitch of the
  // facade rule file (#318) under a gable, else the kit pitch, so the pitch
  // of a flat roof changes nothing.
  const pitch = roofForm(b, style) === "gable" ? roofPitch(b, KIT.roof.pitch) : KIT.roof.pitch;
  const d = wallDepth(depth, ring, top, style, si, base, mural, floors, covers, pitch);
  counts.sill = d.sill;
  counts.pier = d.pier;
  counts.lintel = d.lintel;
  counts.head = d.head;
  if (level?.name === "beltline-eastside") crossingSash(depth, b, ring, style, si, base, floorH, front, covers, mural);
  if (style.id === "victorian-house" && b.height <= KIT.roof.maxHeight) return victorianKit(m, depth, b, ring, style, si, base, top, foot, floorH, front, mural, counts);
  if (HOUSES.has(style.id) && front && !(mural && mural.edge === front.edge)) counts.porch = housePorch(depth, ring, style, si, base, floorH, top, front, foot, wallColor(style, b.id), pitch);
  if (roofForm(b, style) === "gable" && b.height <= KIT.roof.maxHeight) {
    const shingle = SHINGLES[hash32(`${b.id}:roof`) % SHINGLES.length];
    if (gableRoof(m, ring, top, wallColor(style, b.id), shingle, si, pitch)) {
      counts.roof = 1;
      return counts;
    }
  }
  if (HOUSES.has(style.id) && b.height <= KIT.roof.maxHeight) return counts;
  const p = style.parapet ?? 0;
  if (hasCornice(style, b.height)) {
    ledge(m, ring, top - KIT.cornice.height, top, KIT.cornice.out, style.trim, si);
    counts.cornice = 1;
    // The stacked profiles: a bed molding under the cornice and a cap step
    // on it. They are small, so they go in the depth tile.
    ledge(depth, ring, top - KIT.cornice.height - KIT.bed.height, top - KIT.cornice.height, KIT.bed.out, style.trim, si);
    if (p >= KIT.cap.height + 0.1) ledge(depth, ring, top, top + KIT.cap.height, KIT.cap.out, style.trim, si);
    counts.stack = 1;
  }
  // The vent stacks of the roof plan. The roof units and the water tower
  // of the same plan are props (props.js roofProps()).
  const plan = roofPlan(b, style).parts;
  counts.vent = roofVents(depth, plan, top, si);
  counts.solar = roofSolar(m, plan, top, si);
  if (p > 0) {
    ledge(m, ring, top + p, top + p + KIT.coping.height, KIT.coping.out, style.trim, si);
    counts.coping = 1;
  }
  if (style.crown) {
    const c = crownKit(m, ring, top, style, si, wallColor(style, b.id), hash32(`${b.id}:crown`));
    counts.crown = c.crown;
    counts.bulkhead = c.bulkhead;
  }
  if (style.storefront && floors >= 2) {
    const y = base + floorH - KIT.belt.height / 2;
    ledge(m, ring, y, y + KIT.belt.height, KIT.belt.out, style.trim, si);
    counts.belt = 1;
    if (front) {
      const awningColor = AWNING_COLORS[hash32(`${b.id}:awning-color`) % AWNING_COLORS.length];
      const seed = hash32(`${b.id}:shop`);
      const c = shopFront(m, ring, style, si, base, floorH, front, seed, awningColor, boards, covers);
      counts.sign = c.sign;
      counts.awning = c.awning;
      const e = shopEntrance(depth, ring, style, si, base, floorH, front, foot, SIGN_COLORS[seed % SIGN_COLORS.length], covers);
      counts.door = e.door;
      counts.step = e.step;
      counts.sconce = e.sconce;
    }
  }
  return counts;
}

// The kit of a Victorian house (#407): the wrap porch, the hip roof with
// the front gable, and the corner turret. Returns the part counts.
// A flat rule roof (#318) keeps the porch, with no hip roof and no turret.
function victorianKit(m, depth, b, ring, style, si, base, top, foot, floorH, front, mural, counts) {
  const flat = b.facadeRule?.roof === "flat";
  const pitch = flat ? 0 : roofPitch(b, VICTORIAN.pitch);
  const edge = front?.edge ?? longestWall(ring);
  const plan = victorianPlan(b.id, ring, edge);
  const wall = wallColor(style, b.id);
  const accent = style.accents[hash32(`${b.id}:accent`) % style.accents.length];
  const shingle = SHINGLES[hash32(`${b.id}:roof`) % SHINGLES.length];
  if (front && !(mural && mural.edge === front.edge)) counts.porch = victorianPorch(depth, ring, style, si, base, floorH, top, front, foot, wall, accent, plan, pitch);
  // The gable goes toward the porch end: away from the turret.
  if (flat || !victorianRoof(m, ring, top, wall, shingle, accent, si, edge, plan.turretEnd ? -1 : 1, pitch)) return counts;
  counts.roof = 1;
  counts.turret = victorianTurret(m, ring, edge, plan, foot, base, top, floorH, wall, accent, shingle, style.trim, style.glass, si);
  return counts;
}

function withOwners(packed, m) {
  if (m.owners) packed.owners = m.owners;
  return packed;
}

function packMesh(m) {
  const out = { positions: Float32Array.from(m.positions), indices: Uint32Array.from(m.indices), colors: Float32Array.from(m.colors), facade: Float32Array.from(m.facade) };
  if (m.normals) out.normals = Float32Array.from(m.normals);
  return out;
}

// The walk from a shop door to the street (frontWalk()): the test marches
// out from `start` to `far` meters in `step` meter steps, then cuts the
// last step in half `refine` times.
export const WALK = { start: 1, far: 60, step: 2, refine: 5 };

// Pure: the door bay and the walk of the front wall `edge` of a ring. For
// each bay center (the center bays first), the test marches out along the
// wall normal. It stops at the first footprint of another building
// (`isBlocked`), or at the first street, sidewalk, path, or trail
// (`isStreet`). The bay with the nearest street gets the door. Returns
// { door, walk }: `walk` is the distance in meters from the wall to the
// street edge, or null when no bay line reaches a street.
export function frontWalk(ring, edge, bay, isStreet, isBlocked = () => false, w = WALK) {
  const { o, t, n, len } = wallOf(ring, edge);
  const bays = Math.max(1, Math.round(len / bay));
  const bl = len / bays;
  const center = (bays - 1) / 2;
  const order = [...Array(bays).keys()].sort((a, b) => Math.abs(a - center) - Math.abs(b - center) || a - b);
  let best = null;
  for (const k of order) {
    const x0 = o[0] + t[0] * (k + 0.5) * bl;
    const z0 = o[1] + t[1] * (k + 0.5) * bl;
    const at = (d) => [x0 + n[0] * d, z0 + n[1] * d];
    for (let d = w.start; d <= w.far; d += w.step) {
      if (isBlocked(...at(d))) break;
      if (!isStreet(...at(d))) continue;
      // Cut the last step down to the street edge.
      let lo = Math.max(0, d - w.step);
      let hi = d;
      for (let i = 0; i < w.refine; i += 1) {
        const mid = (lo + hi) / 2;
        if (isStreet(...at(mid))) hi = mid;
        else lo = mid;
      }
      if (!best || hi < best.hi - 1e-9) best = { door: k, hi };
      break;
    }
  }
  return best ? { door: best.door, walk: Math.round(best.hi * 1000) / 1000 } : { door: Math.floor(center), walk: null };
}

// The fronts of each level object, so the kit, the aprons, the props, and
// the lab share one computation.
const frontCache = new WeakMap();

// Pure: the front wall (frontEdge()) of every storefront building of a
// level, with its door bay and walk (frontWalk()), as a Map from the
// building id: { edge, street, wraps, door, walk }. The kit, the aprons
// (aprons.js), and the props (props.js) use the same fronts. The Map is
// kept for the level object; do not change it.
export function frontEdges(level) {
  const cached = frontCache.get(level);
  if (cached && cached.buildings === level.buildings) return cached.fronts;
  const sample = createGeoGroundSampler(level);
  const isStreet = streetTest(level, sample);
  const blockedFor = buildingTest(level, sample);
  const out = new Map();
  for (const b of level.buildings ?? []) {
    const style = STYLES[STYLE_INDEX[chooseStyle(b, level)]];
    if (!(b.outer?.length >= 3) || !style.storefront) continue;
    const ring = orientRing(b.outer, false);
    const blocked = blockedFor(b.id);
    const f = frontEdge(ring, isStreet, blocked);
    out.set(b.id, { ...f, ...frontWalk(ring, f.edge, style.bay, isStreet, blocked) });
  }
  frontCache.set(level, { buildings: level.buildings, fronts: out });
  return out;
}

// The porch test of a house (houseFronts()): the porch wall must have a
// street, a sidewalk, a path, or the trail within `maxStreet` m. The clear
// depth is tested from `start` m out to `far` m in `step` m steps, on the
// two porch edges and on the door line.
export const HOUSE_FRONT = { maxStreet: 30, start: 0.2, far: 5, step: 0.25 };

// Pure: the clear depth in front of a wall, from `a0` to `a1` along it (and
// on the line at `am`): the distance to the first way (`isStreet`) or the
// first other building (`isBlocked`), the least over the 3 lines, or h.far
// when nothing is in the way.
export function wallClear(ring, edge, a0, a1, am, isStreet, isBlocked = () => false, h = HOUSE_FRONT) {
  const { o, t, n } = wallOf(ring, edge);
  let clear = h.far;
  for (const a of [a0, am, a1]) {
    const x0 = o[0] + t[0] * a;
    const z0 = o[1] + t[1] * a;
    for (let d = h.start; d < clear; d += h.step) {
      const x = x0 + n[0] * d;
      const z = z0 + n[1] * d;
      if (isStreet(x, z) || isBlocked(x, z)) {
        clear = d;
        break;
      }
    }
  }
  return clear;
}

const houseCache = new WeakMap();

// Pure: the porch wall of every house of a level with a gable roof form,
// as a Map from the building id: { edge, street, door, walk, clear,
// ground }. `ground` is the terrain height at the foot of the stair. The
// wall is frontEdge(), and it must face a way within HOUSE_FRONT.maxStreet
// m. `door` is the bay with the nearest way (frontWalk()). `clear` is the
// clear depth in front of the porch (wallClear()), so the porch keeps off
// the ways (the skate lines), the trail, and the other buildings. The Map
// is kept for the level object; do not change it.
export function houseFronts(level) {
  const cached = houseCache.get(level);
  if (cached && cached.buildings === level.buildings) return cached.fronts;
  const sample = createGeoGroundSampler(level);
  const isStreet = streetTest(level, sample);
  const blockedFor = buildingTest(level, sample);
  const terrain = terrainOf(level);
  const out = new Map();
  for (const b of level.buildings ?? []) {
    const style = STYLES[STYLE_INDEX[chooseStyle(b)]];
    if (!(b.outer?.length >= 3) || !HOUSES.has(style.id)) continue;
    const ring = orientRing(b.outer, false);
    const blocked = blockedFor(b.id);
    const f = frontEdge(ring, isStreet, blocked);
    const walk = frontWalk(ring, f.edge, style.bay, isStreet, blocked);
    if (!f.street && !(walk.walk !== null && walk.walk <= HOUSE_FRONT.maxStreet)) continue;
    const { len } = wallOf(ring, f.edge);
    const bays = Math.max(1, Math.round(len / style.bay));
    // A Victorian house (#407) has a porch as wide as the wall, which
    // wraps around one corner onto the side wall.
    const plan = style.id === "victorian-house" ? victorianPlan(b.id, ring, f.edge) : null;
    const span = plan ? victorianSpan(len, bays, doorBay(walk, bays), plan) : porchSpan(len, bays, doorBay(walk, bays));
    if (!span) continue;
    // The edge lines are under the roof overhang.
    const oh = KIT.porch.overhang;
    const side = plan?.wrapCorner ? wrapWall(ring, f.edge, plan.wrapEnd) : null;
    const reach = KIT.porch.depth + oh;
    const ea0 = side && !plan.wrapEnd ? -reach : span.a0 - oh;
    const ea1 = side && plan.wrapEnd ? len + reach : span.a1 + oh;
    const clear = wallClear(ring, f.edge, ea0, ea1, span.door, isStreet, blocked);
    const wrap = side ? { ...side, clear: Math.round(wallClear(ring, side.edge, side.b0, side.b1, (side.b0 + side.b1) / 2, isStreet, blocked) * 100) / 100 } : null;
    // The ground at the foot of the stair, on the door line.
    const w = wallOf(ring, f.edge);
    const d = KIT.porch.depth + KIT.porch.steps * KIT.porch.run;
    const ground = terrain.height(w.o[0] + w.t[0] * span.door + w.n[0] * d, w.o[1] + w.t[1] * span.door + w.n[1] * d);
    out.set(b.id, { edge: f.edge, street: f.street, door: walk.door, walk: walk.walk, clear: Math.round(clear * 100) / 100, ground: Math.round(ground * 100) / 100, ...(wrap ? { wrap } : {}) });
  }
  houseCache.set(level, { buildings: level.buildings, fronts: out });
  return out;
}

// Returns { tiles: [{ tile, mesh }], one per building tile; depthTiles:
// [{ tile, center: [x, z], mesh }], one per DEPTH_TILE square; counts }.
// `fronts` is the Map of frontEdges(), to share it with the aprons. The
// houses get their porch walls from houseFronts().
// `boards` are the shop name boards (shop-names.js).
// `glb` (facadeKitPlacements().covers) maps a building id to the parts the
// GLB facade kit replaces (pbr look); without it the kit is all procedural.
// A claimed footprint (landmarks.js claimedIds()) gets no kit: its landmark
// model draws the whole building. Before this, the cornice, coping and
// crown of the Ponce City Market footprint stood 11 m over the roof of
// the GLB and showed as broken lines in the sky (#200).
// With `muralFrames` (the pbr look) each mural gets a cap and a base
// (muralFrame()).
export function facadeKit(level, fronts = frontEdges(level), boards = null, houses = houseFronts(level), glb = null, claimed = claimedIds(level), { muralFrames = false } = {}) {
  const tiles = new Map();
  const depthTiles = new Map();
  const counts = Object.fromEntries(COUNT_KEYS.map((k) => [k, 0]));
  const buildings = (level.buildings ?? []).slice().sort((a, b) => (a.id < b.id ? -1 : 1));
  const murals = new Map(muralWalls(level).map((mw) => [mw.id, mw]));
  for (const b of buildings) {
    if (claimed.has(b.id)) continue;
    const [x, z] = b.outer[0];
    const key = `${Math.floor(x / GEO_TILE)},${Math.floor(z / GEO_TILE)}`;
    let m = tiles.get(key);
    if (!m) tiles.set(key, (m = emptyMesh()));
    const dkey = `${Math.floor(x / DEPTH_TILE)},${Math.floor(z / DEPTH_TILE)}`;
    let dm = depthTiles.get(dkey);
    if (!dm) depthTiles.set(dkey, (dm = emptyMesh(true)));
    const front = fronts.get(b.id) ?? houses.get(b.id) ?? null;
    const mural = murals.get(b.id) ?? null;
    const v0 = m.positions.length / 3;
    const d0 = dm.positions.length / 3;
    const k0 = boards ? boards.length : 0;
    const c = buildingKit(m, b, buildingSpan(level, b), dm, mural, front, level, boards, glb?.get(b.id) ?? null);
    // The building of each sign board (the build-in moves its name decal).
    if (boards) for (let k = k0; k < boards.length; k += 1) boards[k].id = b.id;
    if (muralFrames && mural) c.muralFrame = muralFrame(m, mural, STYLES[STYLE_INDEX[chooseStyle(b, level)]]);
    for (const k of Object.keys(counts)) counts[k] += c[k] ?? 0;
    // The vertex range of each building (the build-in, src/render/build-in.js).
    if (m.positions.length / 3 > v0) (m.owners ??= []).push([b.id, v0, m.positions.length / 3]);
    if (dm.positions.length / 3 > d0) (dm.owners ??= []).push([b.id, d0, dm.positions.length / 3]);
  }
  const out = [...tiles.entries()]
    .filter(([, m]) => m.indices.length)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([tile, m]) => ({ tile, mesh: withOwners(packMesh(m), m) }));
  const depthOut = [...depthTiles.entries()]
    .filter(([, m]) => m.indices.length)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([tile, m]) => {
      const [i, j] = tile.split(",").map(Number);
      return { tile, center: [(i + 0.5) * DEPTH_TILE, (j + 0.5) * DEPTH_TILE], mesh: withOwners(packMesh(m), m) };
    });
  return { tiles: out, depthTiles: depthOut, counts };
}
