import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// #473 item 2: the geometry checks of the Ralph McGill south landing and the
// Willoughby approach (Eastside zone 3), from both directions.
//
// 1. The play surface (the collision ground of the live level): slope, steps,
//    holes and normals along the trail over the bridge and the south landing,
//    the Willoughby turn and the Willoughby access, in both directions. The
//    curb ramps and the skatepark transitions: normals against the height
//    gradient. Duplicate base faces by mapped ID in the sampler shapes.
// 2. The art meshes of the zone (Ralph McGill bridge, corridor, skatepark,
//    south join) and the geodata ground under them: flipped normals,
//    degenerate faces, duplicate faces, and coplanar faces that overlap
//    (a z-fight at a shallow camera angle), by mesh name and mapped ID.
// 3. Scripted rides through the south landing and the Willoughby turn in each
//    direction with the follow camera: falls, camera clearance, wall hits,
//    the skater in the frame, and the skater silhouette not hidden.
//
// The spec writes reports/zone3-geometry/{surface,art,rides}.json and its captures.
// The limits come from the skate constants (src/sim/skate/constants.js), so
// a tuning change moves them. On a software GPU a run takes about 15 min.

const OUT = "reports/zone3-geometry";
// Low quality and 960 x 540: SwiftShader draws about 1 frame per second here.
// The geometry checks read the meshes and the sampler, not the pixels.
const QUERY = "level=beltline&skater=nia&quality=low&governor=0&run=free&mute=1&npcs=0&peds=0&cars=0&skaters=0&wind=0";
const VIEWPORT = { width: 960, height: 540 };

// The Eastside trail polyline of the baseline replay (Ponce to Krog).
const TRAIL = JSON.parse(readFileSync("reports/eastside-baseline/replay.json", "utf8")).trail;
// The deck joints of the Ralph McGill bridge (reports/eastside-zone3/seams.json).
const NORTH_JOINT = [207.7612, -323.5431];
const SOUTH_JOINT = [242.6878, -281.563];
// The zone box (x0, x1, z0, z1) for the shape and mesh checks.
const ZONE = [180, 460, -345, 200];

// The art packages of the zone, and a skater place that loads each one.
const LOAD_AT = [
  { x: 262, z: -257, packages: ["ralph-mcgill", "corridor"] },
  { x: 300, z: -60, packages: ["skatepark"] },
  { x: 330, z: 120, packages: ["south-join"] },
];
const ART = LOAD_AT.flatMap(({ packages }) => packages);

// Coplanar limits. A face pair is coplanar when the two planes are parallel
// (normal dot over PARALLEL), every point of one face is within COPLANAR m of
// the other plane, and the two faces overlap by more than OVERLAP m. A gap
// under NEAR m with no polygon offset is listed as thin: at 100 m the 24-bit
// depth buffer (near plane 0.1 m) resolves about 6 mm.
const PARALLEL = 0.9995;
const COPLANAR = 0.001;
const NEAR = 0.006;
const OVERLAP = 0.005;

// The largest difference between the slope that the ground normal gives and
// the slope of the sampled heights (rise over run) is the roll friction over
// gravity (SKATE.coastDecel / SKATE.gravity, 0.06). Over it the skater
// speeds up or stops on a grade (gravity along the normal) that she does
// not see.
// A height step at a seam between two mapped shapes above this is a lip the
// eye sees. Under maxStep it is not a wall, so it is a note, not a failure.
const LIP = 0.02;
// A curb ramp is 8 % or less (src/level/geo/curbs.js); 0.5 % for rounding.
const CURB_RAMP_GRADE = 0.085;
// The camera stays this far over the ground under it.
const CAMERA_CLEARANCE = 0.5;
// The skater is at least this part of the screen height (feet to head).
const SILHOUETTE_MIN = 0.06;
// A mesh between the camera and the skater for longer than this (ticks of
// 1/60 s) hides her. A shorter pass behind a sign post or a lamp is listed.
const HIDDEN_TICKS = 30;

// The faults that this check found on main at 1517d59 (December 13, 2026).
// They are not in the files of lane L3 (train 3, #564), so the #473 PR lists
// them for the coordinator (F1 to F4). The spec reports a fault that matches
// an entry here as known (check, mapped ID or mesh, and a box [x0, z0, x1, z1]
// around the place) and fails on each other fault.
const KNOWN = [
  // F1: the Ralph McGill deck follows the terrain near its north joint: a
  // 1.3 m hump (35 % up, 47 % down) with a normal that gives 0.30, not 0.47.
  { finding: "F1", check: /^(grade over the push limit|ramp normal on a trail|normal against the heights)$/, id: "w83291376", box: [205, -326, 217, -313] },
  // F2: rampAt() (src/level/geo/curbs.js) adds the terrain slope to the
  // height but not to the normal; on the East Avenue slope a ramp is 14 %.
  { finding: "F2", check: /^curb ramp/, id: "w1043074287", box: [218, 186, 219, 187] },
  { finding: "F2", check: /^curb ramp/, id: "w1043074288", box: [215, 172, 216, 173] },
  // F3: the Freedom Parkway bridge decks cover their approach ways, and the
  // approach ways stay in the sampler on the same segment.
  { finding: "F3", check: /^duplicate base face$/, id: "w1451196892 + w44851092" },
  { finding: "F3", check: /^duplicate base face$/, id: "w29094065 + w525617222" },
  // F4: the zone 3 bake: ground triangles with the winding down and the
  // normals up (double-sided materials shade them dark from above), and
  // coplanar faces of two facade or path meshes with no offset.
  ...[
    "ralph-mcgill/Trail_Angier_Bank", "ralph-mcgill/Trail_Angier_Porous_Shoulder", "ralph-mcgill/Trail_Angier_Grass_Seeds",
    "corridor/Trail_Zone3_sawcut", "skatepark/Park_path_concrete001", "skatepark/Park_Deck_1", "skatepark/Park_Deck_2",
    "skatepark/Trail_Zone3_aggregate001", "skatepark/MEMORIAL_SKATEPARK", "skatepark/MEMORIAL_SKATEPARK001",
    "skatepark/SKATEPARK", "skatepark/SKATEPARK001", "skatepark/SKATEPARK002", "skatepark/SKATEPARK003",
    "south-join/Park_path_concrete002", "south-join/Trail_Zone3_brushed_concrete001", "south-join/Trail_Zone3_sawcut001",
  ].map((id) => ({ finding: "F4", check: /^(flipped normals|ground faces that face down)$/, id })),
  ...[
    "Block_Lofts_limestone_white + Block_Lofts_oxide_siding", "Block_Lofts_window_in_shade + Powder-coated_and_galvanized_steel",
    "Block_Lofts_gray_masonry + Block_Lofts_limestone_white", "Block_Lofts_gray_masonry + Block_Lofts_oxide_siding",
    "Park_path_concrete001 + Trail_Zone3_aggregate001",
  ].map((id) => ({ finding: "F4", check: /^coplanar faces with no offset$/, id })),
];

function sortFaults(faults) {
  const known = [];
  const fresh = [];
  for (const f of faults) {
    const k = KNOWN.find((e) => e.check.test(f.check) && e.id === f.id && (!e.box || (f.at && f.at[0] >= e.box[0] && f.at[0] <= e.box[2] && f.at[1] >= e.box[1] && f.at[1] <= e.box[3])));
    if (k) known.push({ finding: k.finding, ...f });
    else fresh.push(f);
  }
  return { known, fresh };
}

const started = Date.now();
const step = (text) => console.log(`[zone3-geometry ${Math.round((Date.now() - started) / 1000)} s] ${text}`);

// Distance along a polyline to its closest point.
function station(line, [x, z]) {
  let best = { s: 0, d: Infinity };
  let acc = 0;
  for (let i = 0; i < line.length - 1; i += 1) {
    const [ax, az] = line[i];
    const [bx, bz] = line[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (!len) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (len * len)));
    const d = Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az));
    if (d < best.d) best = { s: acc + t * len, d };
    acc += len;
  }
  return best.s;
}

const meta = { issue: 473, date: new Date().toISOString(), viewport: VIEWPORT, query: QUERY };
// Each test writes its own file, so a failed test (a new worker) does not
// lose the results of the tests before it.
const save = (name, data) => writeFileSync(`${OUT}/${name}.json`, JSON.stringify({ ...meta, ...data, errors }, null, 2) + "\n");
let page;
const errors = [];

test.beforeAll(async ({ browser }) => {
  test.setTimeout(900000);
  mkdirSync(OUT, { recursive: true });
  page = await browser.newPage({ viewport: VIEWPORT });
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error" && /Eastside zone 3|WebGL|GLTF|Draco/i.test(msg.text())) errors.push(msg.text());
  });
  await page.goto(`/?${QUERY}`);
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.level.props?.loaded, null, { timeout: 300000, polling: 500 });
  step("level ready");
  // The page tools: the level built by the same pure builder as the game,
  // the sampler helpers and the mesh checks.
  await page.evaluate(async () => {
    const { LEVELS } = await import("/src/level/levels.js");
    const { geoShapes } = await import("/src/level/geo/geo-ground.js");
    const { zone3Ways } = await import("/src/level/geo/zone3/park.js");
    const placements = await import("/src/level/geo/zone3/placements.js");
    const { pointAt, projectOnLine, followLineScript } = await import("/src/playtest/trail-script.js");
    const { SKATE, CAMERA } = await import("/src/sim/skate/constants.js");
    const body = await import("/src/sim/skate/body.js");
    const { yawFromHeading } = await import("/src/sim/skate/controller.js");
    const { isGroundDecal, isPavement } = await import("/src/render/overlay-depth.js");
    const THREE = await import("/@id/three");
    const level = await LEVELS["beltline-eastside"]();
    window.__z3 = { level, geoShapes, zone3Ways, placements, pointAt, projectOnLine, followLineScript, yawFromHeading, SKATE, CAMERA, body, isGroundDecal, isPavement, THREE };
  });
  step("tools ready");
});

test.afterAll(async () => {
  await page?.close();
});

test("the play surface: slope, steps, normals and duplicate base faces", async () => {
  test.setTimeout(600000);
  const trailNorth = station(TRAIL, NORTH_JOINT);
  const trailSouth = station(TRAIL, SOUTH_JOINT);
  const surface = await page.evaluate(({ TRAIL, trailNorth, trailSouth, ZONE, LIP, CURB_RAMP_GRADE }) => {
    const { level, geoShapes, zone3Ways, placements, pointAt, projectOnLine, SKATE } = window.__z3;
    const sample = (x, z, y) => window.__atl.level.sample(x, z, y);
    const r = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
    const slice = (line, a, b) => {
      const out = [pointAt(line, a)];
      let acc = 0;
      for (let i = 0; i < line.length - 1; i += 1) {
        acc += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
        if (acc > a && acc < b) out.push(line[i + 1]);
      }
      out.push(pointAt(line, b));
      return out;
    };
    const length = (line) => projectOnLine(line, ...line.at(-1)).s;
    const NORMAL_SLOPE_LIMIT = SKATE.coastDecel / SKATE.gravity;
    const { willoughby, trail } = zone3Ways(level);
    const turn = willoughby.points[0];
    const turnS = projectOnLine(TRAIL, ...turn).s;
    const fieldWalk = level.strips.find(({ id }) => id === placements.FIELD_WALK);

    // Samples a line every `stepM` m. The probe height follows the ground,
    // so the bridge deck stays under the probe and the street under it is
    // left out.
    function walk(line, stepM = 0.25) {
      const len = length(line);
      const out = [];
      let y = sample(...line[0])?.height ?? 0;
      for (let s = 0; s <= len + 1e-6; s += stepM) {
        const [x, z] = pointAt(line, s);
        const g = sample(x, z, y + 0.6);
        out.push({ s, x, z, h: g ? g.height : null, n: g ? g.normal : null, id: g ? g.id : null });
        if (g) y = g.height;
      }
      return out;
    }

    // The metrics of one direction of a sampled line.
    function measure(points, stepM) {
      const m = { meters: r(points.at(-1).s - points[0].s, 2), samples: points.length, holes: [], maxRise: 0, maxDrop: 0, maxGrade: 0, worstGrade: null, gradeSpans: [], minNormalY: 1, ramps: 0, rampSpans: [], maxNormalSlope: 0, worstNormal: null, normalSpans: [], creases: 0, seams: [], ids: [] };
      // A span: the first and last place of a run of samples over a limit.
      const span = (list, p, on) => {
        const last = list.at(-1);
        if (!on) {
          if (last && !last.closed) last.closed = true;
          return;
        }
        if (last && !last.closed) {
          last.to = at(p);
          last.samples += 1;
        } else list.push({ id: p.id, from: at(p), to: at(p), samples: 1 });
      };
      const at = (p) => [r(p.x, 2), r(p.h ?? 0, 3), r(p.z, 2)];
      const win = Math.round(1 / stepM);
      for (let i = 0; i < points.length; i += 1) {
        const p = points[i];
        if (p.h === null) {
          m.holes.push(at(p));
          continue;
        }
        if (m.ids.at(-1) !== p.id) m.ids.push(p.id);
        m.minNormalY = Math.min(m.minNormalY, p.n[1]);
        if (p.n[1] < SKATE.rampNormalY) m.ramps += 1;
        span(m.rampSpans, p, p.n[1] < SKATE.rampNormalY);
        const prev = points[i - 1];
        if (prev?.h != null) {
          const dh = p.h - prev.h;
          m.maxRise = Math.max(m.maxRise, dh);
          m.maxDrop = Math.max(m.maxDrop, -dh);
          if (prev.id !== p.id) m.seams.push({ at: at(p), from: prev.id, to: p.id, step: r(dh) });
        }
        const ahead = points[i + win];
        if (ahead?.h != null) {
          const grade = Math.abs(ahead.h - p.h) / (ahead.s - p.s);
          span(m.gradeSpans, p, grade >= SKATE.pushAccel / SKATE.gravity);
          if (grade > m.maxGrade) {
            m.maxGrade = grade;
            m.worstGrade = { from: at(p), to: at(ahead), ids: [...new Set([p.id, ahead.id])] };
          }
        }
        // The slope along the line from the normal, against the sampled
        // heights (central difference). Not across a seam, and not on a
        // crease (a terrain triangle edge): there the two one-sided slopes
        // do not agree, and no single normal is right.
        const a = points[i - 1];
        const b = points[i + 1];
        const crease = a?.h != null && b?.h != null && Math.abs((b.h - p.h) - (p.h - a.h)) / stepM > 0.02;
        if (crease) m.creases += 1;
        if (!crease && a?.h != null && b?.h != null && a.id === p.id && b.id === p.id) {
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const run = Math.hypot(dx, dz);
          const fromNormal = -(p.n[0] * dx + p.n[2] * dz) / run / p.n[1];
          const fromHeights = (b.h - a.h) / run;
          const diff = Math.abs(fromNormal - fromHeights);
          span(m.normalSpans, p, diff > NORMAL_SLOPE_LIMIT);
          if (diff > m.maxNormalSlope) {
            m.maxNormalSlope = diff;
            m.worstNormal = { at: at(p), id: p.id, fromNormal: r(fromNormal, 4), fromHeights: r(fromHeights, 4) };
          }
        }
      }
      m.maxRise = r(m.maxRise);
      m.maxDrop = r(m.maxDrop);
      m.maxGrade = r(m.maxGrade, 4);
      m.minNormalY = r(m.minNormalY, 4);
      m.maxNormalSlope = r(m.maxNormalSlope, 4);
      m.lips = m.seams.filter((s) => Math.abs(s.step) > LIP);
      for (const list of [m.gradeSpans, m.rampSpans, m.normalSpans]) for (const e of list) delete e.closed;
      return m;
    }

    // Both directions of a line: the reverse is sampled again, so the probe
    // height comes from the other side.
    function both(line) {
      const stepM = 0.25;
      const reverse = line.slice().reverse();
      return { forward: measure(walk(line, stepM), stepM), reverse: measure(walk(reverse, stepM), stepM) };
    }

    const lines = {
      // From 20 m north of the north deck joint, over the deck and the south
      // landing, to 80 m south of the south joint.
      "ralph-mcgill-south-landing": slice(TRAIL, trailNorth - 20, trailSouth + 80),
      // The trail 30 m each side of the Willoughby turn.
      "trail-at-willoughby-turn": slice(TRAIL, turnS - 30, turnS + 30),
      // The turn from the trail (northbound side) onto the access.
      "willoughby-turn-mouth": [...slice(TRAIL, turnS - 14, turnS), ...willoughby.points.slice(1, 4)],
      // The whole Willoughby access to the field walk.
      "willoughby-access": willoughby.points,
      // The athletic field walk to the skatepark west entry.
      "field-walk": fieldWalk.points,
    };
    const routes = Object.fromEntries(Object.entries(lines).map(([name, line]) => [name, both(line)]));

    // The shapes of the sampler in the zone box: curb ramps, and duplicate
    // base faces by mapped ID.
    const inZone = ([x, z]) => x >= ZONE[0] && x <= ZONE[1] && z >= ZONE[2] && z <= ZONE[3];
    const shapes = geoShapes(level).filter((s) => {
      const p = s.a ?? s.ramp?.a ?? s.rings?.[0]?.[0];
      return p && inZone(p);
    });
    const key = (s) => {
      const q = (v) => Math.round(v * 100);
      if (s.ramp) return `ramp|${s.ramp.a.map(q)}|${s.ramp.b.map(q)}|${q(s.ramp.r)}`;
      // A deck triangle: its 3 corners in any order (the plan view: a
      // deck has one surface over a point).
      if (s.triangle) return `triangle|${s.rings[0].map((p) => p.map(q).join(",")).sort().join("|")}`;
      if (s.a) return `${s.kind}|${[s.a, s.b].map((p) => p.map(q).join(",")).sort().join("|")}|${q(s.r)}|${q(s.top)}`;
      return `${s.kind}|${s.rings.map((ring) => ring.map((p) => p.map(q).join(",")).join(";")).join("/")}|${q(s.top ?? 0)}`;
    };
    // A sliver deck triangle: two corners in the same centimeter. It has no
    // area to stand on, so it is counted, not compared.
    const slivers = {};
    const groups = new Map();
    for (const s of shapes) {
      if (s.triangle && new Set(s.rings[0].map((p) => p.map((v) => Math.round(v * 100)).join(","))).size < 3) {
        slivers[s.id] = (slivers[s.id] ?? 0) + 1;
        continue;
      }
      const k = key(s);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(s);
    }
    const where = (s) => (s.a ? [s.a, s.b] : s.ramp ? [s.ramp.a, s.ramp.b] : s.rings[0]).map((p) => p.map((v) => r(v, 2)));
    const duplicateShapes = [...groups.values()].filter((list) => list.length > 1).map((list) => ({
      kind: list[0].kind ?? (list[0].triangle ? "triangle" : "ring"), ids: list.map((s) => s.id), at: where(list[0]),
      tops: list.map((s) => (s.triangle ? null : r(s.top ?? 0))),
    }));
    const dupIds = (list) => {
      const seen = new Map();
      for (const item of list) seen.set(item.id, (seen.get(item.id) ?? 0) + 1);
      return [...seen.entries()].filter(([, n]) => n > 1).map(([id, n]) => ({ id, n }));
    };
    const zoneStrips = level.strips.filter((s) => s.points.some(inZone));
    const duplicateIds = {
      strips: dupIds(zoneStrips),
      skateSurfaces: dupIds((level.skateSurfaces ?? []).filter((s) => (s.points ?? s.outer ?? []).some(inZone))),
      objects: dupIds(level.objects.filter((o) => o.position && inZone([o.position[0], o.position[2]]))),
    };

    // The curb ramps: the sampled grade along each ramp, and the normal
    // against it.
    const ramps = shapes.filter((s) => s.kind === "ramp").map((s) => {
      const { a, b } = s.ramp;
      const run = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const pts = [];
      for (let t = 0.05; t <= run - 0.05 + 1e-9; t += 0.05) {
        const x = a[0] + ((b[0] - a[0]) * t) / run;
        const z = a[1] + ((b[1] - a[1]) * t) / run;
        const g = sample(x, z, (window.__atl.level.terrainHeight(x, z) ?? 0) + 1);
        pts.push({ t, x, z, g });
      }
      let maxGrade = 0;
      let maxNormalSlope = 0;
      let minNormalY = 1;
      let offRamp = 0;
      for (let i = 1; i < pts.length - 1; i += 1) {
        const [p0, p, p1] = [pts[i - 1], pts[i], pts[i + 1]];
        if (!p0.g || !p.g || !p1.g || p0.g.id !== s.id || p.g.id !== s.id || p1.g.id !== s.id) {
          offRamp += 1;
          continue;
        }
        const grade = (p1.g.height - p0.g.height) / (p1.t - p0.t);
        maxGrade = Math.max(maxGrade, Math.abs(grade));
        const dx = (b[0] - a[0]) / run;
        const dz = (b[1] - a[1]) / run;
        const fromNormal = -(p.g.normal[0] * dx + p.g.normal[2] * dz) / p.g.normal[1];
        maxNormalSlope = Math.max(maxNormalSlope, Math.abs(fromNormal - grade));
        minNormalY = Math.min(minNormalY, p.g.normal[1]);
      }
      return { id: s.id, a: a.map((v) => r(v, 2)), run: r(run, 2), rise: r(s.ramp.h1 - s.ramp.h0), maxGrade: r(maxGrade, 4), maxNormalSlope: r(maxNormalSlope, 4), minNormalY: r(minNormalY, 4), samples: pts.length, offRamp };
    });

    // The skatepark deck and transitions: a 0.5 m grid over the traced
    // plaza. The normal against the height gradient (central differences).
    const plaza = placements.plaza;
    const inside = (x, z, ring) => {
      let c = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, zi] = ring[i];
        const [xj, zj] = ring[j];
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
      }
      return c;
    };
    const xs = plaza.map((p) => p[0]);
    const zs = plaza.map((p) => p[1]);
    const park = { points: 0, creases: 0, minNormalY: 1, maxAngleDeg: 0, worst: null, over2deg: 0, faceDown: 0, launch: 0, holes: 0 };
    const e = 0.02;
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) {
      for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.5) {
        if (!inside(x, z, plaza)) continue;
        const probe = (window.__atl.level.terrainHeight(x, z) ?? 0) + 3;
        const g = sample(x, z, probe);
        if (!g) {
          park.holes += 1;
          continue;
        }
        park.points += 1;
        if (g.normal[1] <= 0) park.faceDown += 1;
        if (g.normal[1] < SKATE.launchNormalY) park.launch += 1;
        park.minNormalY = Math.min(park.minNormalY, g.normal[1]);
        const gx0 = sample(x - e, z, probe);
        const gx1 = sample(x + e, z, probe);
        const gz0 = sample(x, z - e, probe);
        const gz1 = sample(x, z + e, probe);
        if ([gx0, gx1, gz0, gz1].some((q) => !q || q.id !== g.id)) continue;
        // One triangle: the two one-sided slopes agree. A point near a
        // triangle edge or a crease is left out.
        const agree = (lo, hi) => Math.abs((hi.height - g.height) - (g.height - lo.height)) / e < 0.01;
        if (!agree(gx0, gx1) || !agree(gz0, gz1)) {
          park.creases += 1;
          continue;
        }
        const nx = -(gx1.height - gx0.height) / (2 * e);
        const nz = -(gz1.height - gz0.height) / (2 * e);
        const l = Math.hypot(nx, 1, nz);
        const dot = (g.normal[0] * nx + g.normal[1] + g.normal[2] * nz) / l;
        const angle = (Math.acos(Math.min(1, dot)) * 180) / Math.PI;
        if (angle > 2) park.over2deg += 1;
        if (angle > park.maxAngleDeg) {
          park.maxAngleDeg = angle;
          park.worst = { at: [r(x, 2), r(g.height), r(z, 2)], id: g.id, normal: g.normal.map((v) => r(v, 4)), fromHeights: [nx / l, 1 / l, nz / l].map((v) => r(v, 4)) };
        }
      }
    }
    park.maxAngleDeg = r(park.maxAngleDeg, 2);
    park.minNormalY = r(park.minNormalY, 4);

    return {
      limits: { maxStep: SKATE.maxStep, dropThreshold: SKATE.dropThreshold, rampNormalY: SKATE.rampNormalY, pushGrade: r(SKATE.pushAccel / SKATE.gravity, 3), launchNormalY: SKATE.launchNormalY, normalSlope: r(NORMAL_SLOPE_LIMIT, 3), parkNormalDeg: 2, lip: LIP, curbRampGrade: CURB_RAMP_GRADE },
      trailId: trail.id,
      routes,
      ramps,
      park,
      shapes: shapes.length,
      duplicateShapes,
      slivers,
      duplicateIds,
    };
  }, { TRAIL, trailNorth, trailSouth, ZONE, LIP, CURB_RAMP_GRADE });
  step(`surface: ${Object.keys(surface.routes).length} routes, ${surface.ramps.length} curb ramps, ${surface.park.points} park points, ${surface.shapes} shapes`);

  const { limits } = surface;
  const faults = [];
  for (const [name, { forward, reverse }] of Object.entries(surface.routes)) {
    for (const [dir, m] of [["forward", forward], ["reverse", reverse]]) {
      const where = `${name} ${dir}`;
      expect.soft(m.holes, `${where}: holes in the ground`).toEqual([]);
      expect.soft(m.maxRise, `${where}: step up`).toBeLessThanOrEqual(limits.maxStep);
      expect.soft(m.maxDrop, `${where}: drop`).toBeLessThan(limits.dropThreshold);
      for (const [check, list] of [["grade over the push limit", m.gradeSpans], ["ramp normal on a trail", m.rampSpans], ["normal against the heights", m.normalSpans]]) {
        for (const e of list) faults.push({ check, route: where, id: e.id, at: [e.from[0], e.from[2]], from: e.from, to: e.to });
      }
    }
  }
  for (const ramp of surface.ramps) {
    if (ramp.maxGrade > limits.curbRampGrade) faults.push({ check: "curb ramp grade", id: ramp.id, at: ramp.a, value: ramp.maxGrade });
    if (ramp.minNormalY <= 0) faults.push({ check: "curb ramp normal faces down", id: ramp.id, at: ramp.a });
    if (ramp.maxNormalSlope > limits.normalSlope) faults.push({ check: "curb ramp normal against the heights", id: ramp.id, at: ramp.a, value: ramp.maxNormalSlope });
  }
  for (const d of surface.duplicateShapes) faults.push({ check: "duplicate base face", id: [...new Set(d.ids)].sort().join(" + "), at: d.at[0], segment: d.at });
  const { known, fresh } = sortFaults(faults);
  save("surface", { surface, known, fresh });
  expect.soft(surface.park.holes, "skatepark: holes").toBe(0);
  expect.soft(surface.park.faceDown, "skatepark: normals that face down").toBe(0);
  expect.soft(surface.park.over2deg, `skatepark: normals over 2 degrees from the heights, worst ${JSON.stringify(surface.park.worst)}`).toBe(0);
  expect.soft(surface.duplicateIds, "duplicate mapped IDs").toEqual({ strips: [], skateSurfaces: [], objects: [] });
  expect(fresh, "play surface faults that are not in KNOWN").toEqual([]);
});

// The first poll can precede the frame that starts a load (#763).
// Wait for each required package, including ones already prefetched.
async function waitForArt(packages, timeout) {
  await page.waitForFunction((names) => {
    const status = window.__atl.level.zone3;
    return names.every((name) => status[name] === "ready") && !Object.values(status).includes("loading");
  }, packages, { timeout, polling: 500 });
}

test("the art meshes: flipped normals, duplicate and coplanar faces", async () => {
  test.setTimeout(900000);
  for (const { x, z, packages } of LOAD_AT) {
    await page.evaluate(([x, z]) => window.__atl.resetSkater([x, (window.__atl.level.sample(x, z)?.height ?? 23) + 0.1, z], 0), [x, z]);
    await waitForArt(packages, 300000);
  }
  const status = await page.evaluate(() => window.__atl.level.zone3);
  step(`art ${JSON.stringify(status)}`);
  for (const name of ART) expect(status[name], `art ${name}`).toBe("ready");

  const art = await page.evaluate(({ ART, ZONE, PARALLEL, COPLANAR, NEAR, OVERLAP }) => {
    const { THREE, isGroundDecal, isPavement } = window.__z3;
    const scene = window.__atl.scene;
    scene.updateMatrixWorld(true);
    const root = scene.getObjectByName("Eastside zone 3");
    const PLANT = /bunchgrass|seed heads|Landscape_Tree|Grass|Shrub|Blooms/i;
    const GROUND = /^(Trail|Park[ _]Deck|Park[ _]path)/i;
    const r = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

    // Every triangle in world space: 9 numbers, the face normal, the plane,
    // the mesh index.
    const meshes = [];
    const tris = [];
    function addMesh(o, group, filter) {
      const geo = o.geometry;
      const pos = geo?.attributes?.position;
      if (!pos) return;
      const nor = geo.attributes.normal;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const info = {
        name: o.name, group, visible: o.visible, triangles: 0, degenerate: 0, flipped: 0, flippedArea: 0, faceDown: 0,
        decal: Boolean(o.userData.groundDecal) || isGroundDecal(o.name), pavement: isPavement(o.name), ground: GROUND.test(o.name),
        offset: mats.some((m) => m?.polygonOffset), side: mats.map((m) => m?.side ?? 0), plant: PLANT.test(o.name),
      };
      const index = geo.index;
      const count = index ? index.count : pos.count;
      const nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
      const va = new THREE.Vector3();
      const vb = new THREE.Vector3();
      const vc = new THREE.Vector3();
      const n0 = new THREE.Vector3();
      const n1 = new THREE.Vector3();
      const n2 = new THREE.Vector3();
      const meshIndex = meshes.length;
      meshes.push(info);
      for (let t = 0; t < count; t += 3) {
        const ia = index ? index.getX(t) : t;
        const ib = index ? index.getX(t + 1) : t + 1;
        const ic = index ? index.getX(t + 2) : t + 2;
        va.fromBufferAttribute(pos, ia).applyMatrix4(o.matrixWorld);
        vb.fromBufferAttribute(pos, ib).applyMatrix4(o.matrixWorld);
        vc.fromBufferAttribute(pos, ic).applyMatrix4(o.matrixWorld);
        if (filter && !filter(va, vb, vc)) continue;
        info.triangles += 1;
        const e1 = vb.clone().sub(va);
        const e2 = vc.clone().sub(va);
        const n = e1.cross(e2);
        const area = n.length() / 2;
        if (area < 1e-6) {
          info.degenerate += 1;
          continue;
        }
        n.normalize();
        if (nor) {
          n0.fromBufferAttribute(nor, ia).applyMatrix3(nm);
          n1.fromBufferAttribute(nor, ib).applyMatrix3(nm);
          n2.fromBufferAttribute(nor, ic).applyMatrix3(nm);
          if (n0.add(n1).add(n2).dot(n) < 0) {
            info.flipped += 1;
            info.flippedArea += area;
          }
        }
        if ((info.ground || info.decal) && n.y < 0) info.faceDown += 1;
        if (info.plant) continue;
        tris.push({ m: meshIndex, v: [va.x, va.y, va.z, vb.x, vb.y, vb.z, vc.x, vc.y, vc.z], n: [n.x, n.y, n.z], d: n.dot(va), area });
      }
    }

    const groups = {};
    for (const name of ART) {
      const g = root.getObjectByName(name);
      groups[name] = g ? 0 : null;
      g?.traverse((o) => {
        if (o.isMesh && !o.isInstancedMesh && !o.isBatchedMesh && !o.isSkinnedMesh) {
          addMesh(o, name);
          groups[name] += 1;
        }
      });
    }
    // The geodata ground (surface and marking tiles) in the zone box, only
    // near the art ground faces (the cells below).
    const artCount = tris.length;
    const CELL = 1;
    // The cell bounds of a triangle grow by the largest face distance of
    // the checks (NEAR), so two faces closer than NEAR across a cell
    // boundary share a cell. The pair rule below uses the same bounds.
    const PAD = NEAR;
    const cellsOf = (t) => {
      const v = t.v;
      const x0 = Math.floor((Math.min(v[0], v[3], v[6]) - PAD) / CELL);
      const x1 = Math.floor((Math.max(v[0], v[3], v[6]) + PAD) / CELL);
      const y0 = Math.floor((Math.min(v[1], v[4], v[7]) - PAD) / CELL);
      const y1 = Math.floor((Math.max(v[1], v[4], v[7]) + PAD) / CELL);
      const z0 = Math.floor((Math.min(v[2], v[5], v[8]) - PAD) / CELL);
      const z1 = Math.floor((Math.max(v[2], v[5], v[8]) + PAD) / CELL);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > 2000) return null;
      t.lo = [x0, y0, z0];
      const out = [];
      for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) for (let k = z0; k <= z1; k++) out.push(`${i},${j},${k}`);
      return out;
    };
    const grid = new Map();
    let tooLarge = 0;
    const insert = (ti, onlyExisting) => {
      const cells = cellsOf(tris[ti]);
      if (!cells) {
        tooLarge += 1;
        return;
      }
      for (const c of cells) {
        let list = grid.get(c);
        if (!list) {
          if (onlyExisting) continue;
          grid.set(c, (list = []));
        }
        list.push(ti);
      }
    };
    for (let i = 0; i < artCount; i += 1) insert(i, false);
    const inZone = (v) => v.x >= ZONE[0] && v.x <= ZONE[1] && v.z >= ZONE[2] && v.z <= ZONE[3];
    let baseMeshes = 0;
    scene.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isBatchedMesh || !/^(surface|markings)-/.test(o.name)) return;
      const before = tris.length;
      addMesh(o, "geodata", (a, b, c) => inZone(a) && inZone(b) && inZone(c));
      baseMeshes += 1;
      for (let i = before; i < tris.length; i += 1) insert(i, true);
    });

    // The pairs in each cell.
    const key = (t) => {
      const q = (k) => `${Math.round(t.v[k] * 1000)},${Math.round(t.v[k + 1] * 1000)},${Math.round(t.v[k + 2] * 1000)}`;
      return [q(0), q(3), q(6)].sort().join("|");
    };
    const shares = (a, b) => {
      for (let i = 0; i < 9; i += 3) for (let j = 0; j < 9; j += 3) if (Math.abs(a.v[i] - b.v[j]) < 1e-4 && Math.abs(a.v[i + 1] - b.v[j + 1]) < 1e-4 && Math.abs(a.v[i + 2] - b.v[j + 2]) < 1e-4) return true;
      return false;
    };
    // The overlap depth of two triangles in the plane across the largest
    // axis of the normal (separating axis test, 2D).
    function overlap(a, b) {
      const n = a.n;
      const ax = Math.abs(n[0]);
      const ay = Math.abs(n[1]);
      const az = Math.abs(n[2]);
      const [u, w] = ay >= ax && ay >= az ? [0, 2] : ax >= az ? [1, 2] : [0, 1];
      const pa = [[a.v[u], a.v[w]], [a.v[3 + u], a.v[3 + w]], [a.v[6 + u], a.v[6 + w]]];
      const pb = [[b.v[u], b.v[w]], [b.v[3 + u], b.v[3 + w]], [b.v[6 + u], b.v[6 + w]]];
      let depth = Infinity;
      for (const poly of [pa, pb]) {
        for (let i = 0; i < 3; i += 1) {
          const [x0, y0] = poly[i];
          const [x1, y1] = poly[(i + 1) % 3];
          let nx = y1 - y0;
          let ny = x0 - x1;
          const l = Math.hypot(nx, ny);
          if (!l) continue;
          nx /= l;
          ny /= l;
          const proj = (p) => p.map(([x, y]) => x * nx + y * ny);
          const A = proj(pa);
          const B = proj(pb);
          const o = Math.min(Math.max(...A), Math.max(...B)) - Math.max(Math.min(...A), Math.min(...B));
          if (o <= 0) return 0;
          depth = Math.min(depth, o);
        }
      }
      // The depth along the projection: a slope makes the true overlap longer.
      return depth;
    }
    const duplicates = new Map();
    const coplanar = new Map();
    const thin = new Map();
    const add = (map, a, b, extra) => {
      const ma = meshes[a.m];
      const mb = meshes[b.m];
      const names = [ma.name, mb.name].sort();
      const k = names.join(" + ");
      let e = map.get(k);
      if (!e) map.set(k, (e = { meshes: names, groups: [...new Set([ma.group, mb.group])], pairs: 0, offset: ma.offset || mb.offset, decal: ma.decal || mb.decal, at: null, ...extra }));
      e.pairs += 1;
      e.at ??= [r((a.v[0] + a.v[3] + a.v[6]) / 3, 2), r((a.v[1] + a.v[4] + a.v[7]) / 3, 3), r((a.v[2] + a.v[5] + a.v[8]) / 3, 2)];
      return e;
    };
    for (const [cell, list] of grid) {
      const [cx, cy, cz] = cell.split(",").map(Number);
      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          const ia = list[i];
          const ib = list[j];
          if (ia >= artCount && ib >= artCount) continue; // base against base: not the art
          const a = tris[ia];
          const b = tris[ib];
          if (ia === ib) continue;
          const dot = a.n[0] * b.n[0] + a.n[1] * b.n[1] + a.n[2] * b.n[2];
          if (dot < PARALLEL) continue;
          // A pair is in each cell that both faces touch: take it only in
          // the first of those cells.
          if (Math.max(a.lo[0], b.lo[0]) !== cx || Math.max(a.lo[1], b.lo[1]) !== cy || Math.max(a.lo[2], b.lo[2]) !== cz) continue;
          if (key(a) === key(b)) {
            add(duplicates, a, b);
            continue;
          }
          let gap = 0;
          for (let k = 0; k < 9; k += 3) gap = Math.max(gap, Math.abs(a.n[0] * b.v[k] + a.n[1] * b.v[k + 1] + a.n[2] * b.v[k + 2] - a.d));
          if (gap >= NEAR) continue;
          if (a.m === b.m && shares(a, b)) continue;
          if (overlap(a, b) <= OVERLAP) continue;
          add(gap < COPLANAR ? coplanar : thin, a, b);
        }
      }
    }
    // The mapped ID of the base faces in each coplanar or duplicate entry.
    const mapped = (e) => {
      if (!e.groups.includes("geodata") || !e.at) return e;
      const g = window.__atl.level.sample(e.at[0], e.at[2], e.at[1] + 0.5);
      return { ...e, mappedId: g?.id ?? null };
    };
    const list = (map) => [...map.values()].map(mapped).sort((p, q) => q.pairs - p.pairs);
    return {
      groups,
      baseMeshes,
      artTriangles: artCount,
      baseTriangles: tris.length - artCount,
      tooLarge,
      meshes: meshes.filter((m) => m.group !== "geodata" || m.degenerate || m.flipped || m.faceDown).map((m) => ({ ...m })),
      duplicates: list(duplicates),
      coplanar: list(coplanar),
      thin: list(thin),
    };
  }, { ART, ZONE, PARALLEL, COPLANAR, NEAR, OVERLAP });
  step(`art: ${art.artTriangles} art and ${art.baseTriangles} base triangles, ${art.duplicates.length} duplicate, ${art.coplanar.length} coplanar, ${art.thin.length} thin mesh pairs`);

  const faults = [];
  for (const m of art.meshes) {
    if (m.flipped) faults.push({ check: "flipped normals", id: `${m.group}/${m.name}`, value: m.flipped, area: Math.round(m.flippedArea * 1000) / 1000 });
    if (m.faceDown) faults.push({ check: "ground faces that face down", id: `${m.group}/${m.name}`, value: m.faceDown });
  }
  // A coplanar pair of two meshes is a fault unless one mesh is a decal
  // with a constant polygon offset (src/render/overlay-depth.js, #484), or
  // the game never draws the two together: the old deck paving of the
  // Ralph McGill bridge is hidden while the corridor is in view
  // (src/render/eastside-zone3.js). Faces that overlap in one mesh are
  // listed in art.json, not failed: one material, so no color changes.
  const replaced = (e) => e.meshes.includes("Trail_Ralph_McGill_Deck") && e.groups.includes("corridor");
  for (const e of art.coplanar) {
    if (e.offset || replaced(e) || e.meshes[0] === e.meshes[1]) continue;
    faults.push({ check: "coplanar faces with no offset", id: e.meshes.join(" + "), at: [e.at[0], e.at[2]], value: e.pairs });
  }
  for (const e of art.duplicates) faults.push({ check: "duplicate faces", id: e.meshes.join(" + "), at: [e.at[0], e.at[2]], value: e.pairs });
  const { known, fresh } = sortFaults(faults);
  save("art", { art, known, fresh });
  expect(fresh, "art faults that are not in KNOWN").toEqual([]);
});

test("rides through the south landing and the Willoughby turn, both directions", async () => {
  test.setTimeout(1800000);
  const north = station(TRAIL, NORTH_JOINT);
  const south = station(TRAIL, SOUTH_JOINT);
  const rides = await page.evaluate(({ TRAIL, north, south }) => {
    const { level, zone3Ways, pointAt, projectOnLine, followLineScript, yawFromHeading, body } = window.__z3;
    const { willoughby } = zone3Ways(level);
    const turn = willoughby.points[0];
    const turnS = projectOnLine(TRAIL, ...turn).s;
    const slice = (line, a, b) => {
      const out = [pointAt(line, a)];
      let acc = 0;
      for (let i = 0; i < line.length - 1; i += 1) {
        acc += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
        if (acc > a && acc < b) out.push(line[i + 1]);
      }
      out.push(pointAt(line, b));
      return out;
    };
    // The trail runs north to south in the baseline line. The access leaves
    // the trail at its first point.
    const access = willoughby.points.slice(0, 5);
    const lines = {
      "landing-southbound": { line: slice(TRAIL, north - 15, south + 45), cruise: 7, lookAhead: 5, shots: { landing: south - north + 15 + 2 } },
      "landing-northbound": { line: slice(TRAIL, north - 15, south + 45).reverse(), cruise: 7, lookAhead: 5, shots: { landing: 43 } },
      "turn-in-from-north": { line: [...slice(TRAIL, turnS - 25, turnS), ...access.slice(1)], cruise: 4.75, lookAhead: 2.35, shots: { turn: 25 } },
      "turn-out-to-north": { line: [...access.slice(1).reverse(), ...slice(TRAIL, turnS - 25, turnS).reverse()], cruise: 4.75, lookAhead: 2.35, shots: null },
    };
    const env = { sampleGround: (x, z, y) => window.__atl.level.sample(x, z, y), bounds: window.__atl.level.bounds, spawn: window.__atl.level.spawn };
    const k = body.skateFor(body.bodyFor("nia"));
    const out = {};
    for (const [name, spec] of Object.entries(lines)) {
      const { line } = spec;
      const len = projectOnLine(line, ...line.at(-1)).s;
      // The turn-out shot is where the access meets the trail.
      const shots = spec.shots ?? { turn: projectOnLine(line, ...turn).s };
      const [x, z] = line[0];
      const spawn = { position: [x, window.__atl.level.sample(x, z)?.height ?? 0, z], yaw: yawFromHeading(line[1][0] - x, line[1][1] - z) };
      const meters = len - 1;
      const { script, state, offTrack } = followLineScript(line, spawn, env, { cruise: spec.cruise, lookAhead: spec.lookAhead, meters, frames: Math.ceil((meters / spec.cruise + 12) * 60), startSpeed: 0, finishPushStrokes: true, k });
      out[name] = { line, spawn, script, meters, shots, planned: { end: state.position, offTrack, ticks: script.reduce((n, e) => n + e.frames, 0) } };
    }
    return out;
  }, { TRAIL, north, south });

  const results = {};
  for (const [name, ride] of Object.entries(rides)) {
    step(`ride ${name}: ${ride.meters.toFixed(1)} m, ${ride.planned.ticks} ticks`);
    // The art of the ride is in view before the ride starts.
    await page.evaluate(({ spawn }) => window.__atl.resetSkater(spawn.position, spawn.yaw), ride);
    const packages = name.startsWith("landing-") ? ["ralph-mcgill", "corridor"] : ["corridor", "skatepark"];
    await waitForArt(packages, 120000);
    await page.evaluate(({ script, spawn }) => {
      const { THREE } = window.__z3;
      const scene = window.__atl.scene;
      // The occluders: the drawn meshes of the scene, not the skater. The
      // batched and instanced meshes (trees, props, building modules) are
      // included: their raycast skips the hidden instances.
      const occluders = [];
      scene.traverse((o) => {
        if (o.isMesh && !o.isSkinnedMesh && o.geometry?.attributes?.position) occluders.push(o);
      });
      const shown = (o) => {
        if ([o.material].flat().every((m) => m?.visible === false)) return false;
        for (let p = o; p; p = p.parent) if (!p.visible) return false;
        return true;
      };
      const ray = new THREE.Raycaster();
      const cam = new THREE.Vector3();
      const chest = new THREE.Vector3();
      window.__frames = [];
      window.__done = false;
      let n = 0;
      const look = () => {
        if (window.__done) return;
        const s = window.__atl.skater;
        const c = window.__atl.cameraPosition;
        const g = window.__atl.level.sample(c[0], c[2], c[1]);
        const f = { tick: window.__atl.ticks, skater: [...s.position], camera: c, clearance: g ? c[1] - g.height : null, height: window.__atl.skaterScreenHeight(), screen: window.__atl.projectSkater(), state: s.state, ground: s.groundId };
        // The skater silhouette: a ray from the camera to the chest, every
        // third frame. A hit before the skater hides her.
        if (n++ % 3 === 0) {
          cam.set(...c);
          chest.set(s.position[0], s.position[1] + 1.0, s.position[2]);
          const dist = cam.distanceTo(chest);
          ray.set(cam, chest.clone().sub(cam).normalize());
          ray.far = dist - 0.4;
          const hit = ray.intersectObjects(occluders.filter(shown), false)[0];
          f.hidden = hit ? hit.object.name || hit.object.parent?.name || "mesh" : null;
        }
        window.__frames.push(f);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
      window.__atl.recorder.start(1);
      window.__ride = window.__atl.runScript(script, spawn).then((end) => {
        window.__done = true;
        return { position: end.position, stats: end.stats };
      });
    }, ride);
    // Captures at the shot places, while the ride runs.
    const shots = Object.entries(ride.shots).sort((a, b) => a[1] - b[1]);
    for (const [shot, at] of shots) {
      await page.waitForFunction(({ line, at }) => {
        const { projectOnLine } = window.__z3;
        const p = window.__atl.skater.position;
        return window.__done || projectOnLine(line, p[0], p[2]).s >= at;
      }, { line: ride.line, at }, { timeout: 900000, polling: 200 });
      await page.screenshot({ path: `${OUT}/${name}-${shot}.png` });
    }
    const end = await page.evaluate(async () => {
      const end = await window.__ride;
      const samples = window.__atl.recorder.stop();
      return { ...end, frames: window.__frames, wallHits: samples.filter((s) => s.wallHit).length, recorder: samples.length };
    });
    const frames = end.frames;
    const along = station(ride.line, [end.position[0], end.position[2]]);
    const lowest = frames.reduce((m, f) => (f.clearance !== null && f.clearance < m.clearance ? f : m), { clearance: Infinity });
    const smallest = frames.reduce((m, f) => (f.height < m.height ? f : m), { height: Infinity });
    const outOfFrame = frames.filter((f) => !(Math.abs(f.screen.x) < 1 && Math.abs(f.screen.y) < 1 && f.screen.z < 1));
    const hidden = frames.filter((f) => f.hidden);
    // The runs of hidden samples (every third frame is a sample) in ticks.
    const samples = frames.filter((f) => "hidden" in f);
    const spans = [];
    for (let i = 0; i < samples.length; i += 1) {
      if (!samples[i].hidden) continue;
      const first = i;
      while (i + 1 < samples.length && samples[i + 1].hidden) i += 1;
      const next = samples[i + 1] ?? samples[i];
      spans.push({ by: [...new Set(samples.slice(first, i + 1).map((f) => f.hidden))], at: samples[first].skater.map((v) => Math.round(v * 10) / 10), ticks: next.tick - samples[first].tick });
    }
    const result = {
      meters: Math.round(along * 100) / 100,
      planned: ride.planned,
      end: end.position,
      falls: end.stats.falls,
      respawns: end.stats.respawns,
      frames: frames.length,
      wallHits: end.wallHits,
      minClearance: Math.round(lowest.clearance * 1000) / 1000,
      minClearanceAt: lowest.camera,
      minScreenHeight: Math.round(smallest.height * 1000) / 1000,
      outOfFrame: outOfFrame.length,
      hiddenFrames: hidden.length,
      hiddenBy: [...new Set(hidden.map((f) => f.hidden))],
      hiddenSpans: spans,
      longestHiddenTicks: spans.reduce((m, s) => Math.max(m, s.ticks), 0),
      grounds: [...new Set(frames.map((f) => f.ground))],
      airFrames: frames.filter((f) => f.state === "air").length,
      shots: Object.keys(ride.shots).map((s) => `${name}-${s}.png`),
    };
    results[name] = result;
    save("rides", { rides: results });
    step(`ride ${name}: ${JSON.stringify(result)}`);
    expect.soft(result.falls + result.respawns, `${name}: falls and respawns`).toBe(0);
    expect.soft(result.meters, `${name}: covered the line`).toBeGreaterThan(ride.meters * 0.95);
    expect.soft(result.wallHits, `${name}: camera wall hits`).toBe(0);
    expect.soft(result.minClearance, `${name}: camera over the ground`).toBeGreaterThanOrEqual(CAMERA_CLEARANCE);
    expect.soft(result.outOfFrame, `${name}: skater out of the frame`).toBe(0);
    expect.soft(result.minScreenHeight, `${name}: skater silhouette size`).toBeGreaterThanOrEqual(SILHOUETTE_MIN);
    expect.soft(result.longestHiddenTicks, `${name}: skater hidden by ${JSON.stringify(result.hiddenSpans)}`).toBeLessThanOrEqual(HIDDEN_TICKS);
  }
  expect(errors).toEqual([]);
});
