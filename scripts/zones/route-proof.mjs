// Render the two cold rides on the shipped bundle, including deliberate
// location failures. No imports from /src on the server. See docs/route-proof.md.
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { endSample, packageBreaks, rideBreaks } from "../../src/playtest/continuity-check.js";
import { projectOnLine } from "../../src/playtest/trail-script.js";
import { group } from "./transfer-groups.mjs";

// The 30 location files requested from the main line. The other five are
// side paths. Unlike a count, a list catches a missing file plus a duplicate.
const locations = new Set(`ponce-trail ralph-mcgill-bridge freedom-south-pbr freedom-spawn mcgruder-pbr
irwin-krog mariposa painted-park-pbr inman-village legacy-junction legacy-angier highland-steel-pbr
dobbs legacy-factory legacy-common-ground highland-current park corridor bernina-south ladybird-grove
north-approaches skatepark gateway east ponce-approaches south-join lake-avenue-mid south-trail
highland-landings freedom-west`.split(/\s+/));
const sideLocations = ["east-sidewalks", "west-sidewalks", "west", "west-blocks", "lake-avenue-east"];
const landmarks = ["ponce-city-market", "studioplex", "telephone-factory-lofts", "new-realm-brewing",
  "bridge-freedom-parkway", "bridge-north-ave", "bridge-ponce", "bridge-ralph-mcgill"];

export function missingArt(paths, fallback, branches = false) {
  const files = new Set(paths.map(path => path.split("/").pop().replace(/-[\w-]{8}\.glb$/, ".glb")));
  return [...locations, ...(branches ? sideLocations : []), ...(fallback ? [] : landmarks)].filter(name => !files.has(name + ".glb"));
}

// Only location packages are intercepted. Landmarks must still load on fallback.
export function landmarksReady(state) {
  return state?.loaded === true && state.failed === 0 && state.glb?.models === landmarks.length;
}

// Successful HTTP responses alone cannot establish that the GLBs decoded.
export function ponceReady(zone) {
  return ["legacy", "north", "ponce"].every(id => zone?.[id] === "ready");
}

export function checkColdRide(files, counters, state, ponce) {
  assert.deepEqual(missingArt(files.map(f => f.path), false), [], "Missing route art");
  assert.ok(landmarksReady(state), "Incomplete landmarks");
  assert.ok(ponceReady(ponce), "Incomplete Ponce models");
  for (const key of ["bonks", "falls", "respawns"]) assert.equal(counters[key], 0, key);
}

export function compareTracks(loaded, blocked) {
  assert.ok(loaded.length > 1 && loaded.length === blocked.length, "Incomplete fallback samples");
  let max = 0;
  for (const [i, sample] of loaded.entries()) {
    const other = blocked[i];
    assert.equal(sample.tick, other.tick, "Mismatched fallback tick");
    for (const point of [sample, other]) {
      assert.ok(Array.isArray(point.position) && point.position.length === 3 && point.position.every(Number.isFinite),
        "Invalid fallback position");
    }
    max = Math.max(max, Math.hypot(...sample.position.map((n, j) => n - other.position[j])));
  }
  return max;
}

// runScript resolves on the next input poll. Preserve its exact final
// surface and counters even when the next drawn frame overshoots the end.
export function proofTrack(samples, ticks, terminal) {
  const track = samples.filter(s => s.tick < ticks);
  assert.ok(track.length && track.every((s, i) => s.tick === 5 * i)
    && ticks - track.at(-1).tick <= 5, "Missing or repeated simulation samples");
  const last = endSample(track.at(-1), { ...terminal, tick: ticks });
  last.groundId = terminal.groundId;
  last.yaw = terminal.yaw;
  last.camera = samples.find(s => s.tick === ticks)?.camera ?? null;
  return [...track, last];
}

// One runScript call per line. Step at the existing #477 clock. Never
// capture a film frame sequence. The JPEGs are only for the review marks.
async function ridePage({ script, start, line, speed, marks }) {
  const a = window.__atl;
  const packages = () => {
    const result = {};
    for (const n of [1, 2, 3, 4, 5, 6, 7]) {
      for (const [id, state] of Object.entries(a.level["zone" + n] ?? {})) result[n + "/" + id] = state;
    }
    return result;
  };
  const settle = async () => {
    const start = performance.now();
    do {
      await a.capture.step(1);
    } while (Object.values(packages()).includes("loading") && performance.now() - start < 20000);
  };
  a.capture.hold(12);
  a.resetSkater(start.position, start.yaw);
  await a.capture.step(5);
  await settle();
  const samples = [], log = [], shots = [], contacts = [];
  const image = document.createElement("canvas");
  image.width = 640;
  image.height = 360;
  const ctx = image.getContext("2d");
  const tick0 = a.ticks;
  let terminal;
  a.runScript(script, start).then(s => {
    const [x, y, z] = s.position;
    terminal = { position: [x, y, z], groundId: s.groundId, yaw: s.yaw, ground: a.level.sample(x, z, y)?.height ?? null, ...s.stats };
  });
  a.skater.speed = speed;
  // runScript resets the crowd and skater. Include tick zero so the
  // first five ticks count toward distance and any immediate collision.
  const bumps = a.npcs.bumps;
  const initial = a.skater;
  const [ix, iy, iz] = initial.position;
  samples.push({ tick: 0, position: [ix, iy, iz], ground: a.level.sample(ix, iz, iy)?.height ?? null,
    yaw: initial.yaw, groundId: initial.groundId, camera: null, ...initial.stats, bumps: 0 });
  let prior;
  const record = tick => {
    const states = packages();
    const key = JSON.stringify(states);
    if (prior !== key) log.push({ tick, packages: states });
    prior = key;
  };
  const maxFrames = Math.ceil(script.reduce((n, e) => n + e.frames, 0) / 5) + 60;
  for (let frame = 0; frame < maxFrames && !terminal; frame++) {
    await a.capture.step(1);
    if (window.lostContext) throw Error("Lost WebGL context");
    const s = a.skater, tick = a.ticks - tick0;
    const [x, y, z] = s.position;
    const p = a.projectSkater();
    const visible = Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) <= 1;
    const station = window.routeProjection(line, x, z).s;
    samples.push({ tick, position: [x, y, z], ground: a.level.sample(x, z, y)?.height ?? null,
      yaw: s.yaw, groundId: s.groundId, camera: a.cameraPosition, ...s.stats, visible, bumps: a.npcs.bumps - bumps, station });
    const bump = samples.at(-1).bumps > (samples.at(-2)?.bumps ?? 0);
    let nearest = null;
    const check = (id, px, py, pz) => {
      if (Math.abs(py - y) > 1) return;
      const gap = Math.hypot(x - px, z - pz);
      if (gap < 0.55 && gap < (nearest?.gap ?? Infinity)) nearest = { id, gap };
    };
    for (const ped of a.peds.list) check("ped-" + ped.id, ped.x, ped.y, ped.z);
    for (const npc of a.skaters.list) check("skater-" + npc.id, ...npc.position);
    if (bump || nearest) contacts.push({ tick, seconds: tick / 60, position: [x, y, z], nearest, bump });
    record(tick);
    const next = marks[0];
    if (next && (next.end ? terminal : next.tick != null ? tick >= next.tick : station >= next.s)) {
      ctx.drawImage(document.querySelector("#stage"), 0, 0, image.width, image.height);
      shots.push({ ...marks.shift(), tick, seconds: tick / 60, position: [x, y, z], station,
        jpeg: image.toDataURL("image/jpeg", 0.8).split(",")[1] });
    }
  }
  await settle();
  record(a.ticks - tick0);
  return { samples, log, shots, terminal, contacts };
}

export async function proofRide(page, plan, folder, distance, fallback) {
  const { name, script, line, start, speed = 0 } = plan;
  const ticks = script.reduce((n, e) => n + e.frames, 0);
  const marks = [];
  if (name === "south" || name === "north") {
    for (let m = 0; m < distance; m += 75) marks.push({ mark: m, s: name === "south" ? m : distance - m });
    // The former Freedom pier (#724) falls between the 75 m stations.
    for (const m of [1068, 1072, 1076]) marks.push({ mark: m, s: name === "south" ? m : distance - m });
    marks.push({ mark: distance, s: name === "south" ? distance : 0 });
    marks.sort((a, b) => a.s - b.s);
    marks.at(-1).end = true;
  } else {
    marks.push({ tick: 0 }, { tick: ticks / 2 }, { end: true });
  }
  await page.evaluate("window.routeProjection = (" + projectOnLine.toString() + "); void 0");
  const { shots, samples, log, terminal, contacts } = await page.evaluate(ridePage, { script, line, start, speed, marks });
  assert.ok(terminal, name + " did not finish");
  const track = proofTrack(samples, ticks, terminal);
  const { summary, breaks } = rideBreaks(track, { script, expected: plan.target ?? plan.expected });
  const packages = packageBreaks(log);
  const outside = samples.filter(s => s.visible === false);
  mkdirSync(folder);
  const images = shots.map(({ jpeg, ...shot }, index) => {
    const bytes = Buffer.from(jpeg, "base64");
    const file = index + ".jpg";
    writeFileSync(folder + "/" + file, bytes);
    return { ...shot, file, bytes: bytes.length };
  });
  const faults = [];
  if (breaks.length || summary.bonks || summary.falls || summary.respawns) faults.push("controller");
  if (outside.length || shots.length !== marks.length || images.some(s => s.bytes <= 8000)) faults.push("view");
  if (marks.length > 3 && summary.meters <= distance - 10) faults.push("short ride");
  if (!fallback && (packages.failed.length || packages.loadingAtEnd.length)) faults.push("loading");
  if (plan.boundary != null && !crossesBack(track, plan.boundary)) faults.push("reversal");
  const result = { name, summary, breaks, packages, log, images, faults, contacts, bumps: samples.at(-1).bumps,
    outside: outside.length, firstOutside: outside[0], samples: track.length };
  return { result, track };
}

export async function runProof({ browser, open, skater, ride, distance, inventory, folder, fallback }) {
  const { page, meta, requests, errors, blocked, workers, settle } = await open(browser, skater, fallback);
  const { result, track } = await proofRide(page, ride, folder, distance, fallback);
  const files = [];
  if (fallback) {
    const loaded = JSON.parse(readFileSync(folder.replace(/-fallback$/, "") + "/result.json"));
    assert.equal(loaded.meta.origin, meta.origin);
    assert.equal(loaded.meta.bundle, meta.bundle);
    assert.equal(loaded.meta.player, skater);
    assert.equal(loaded.name, ride.name);
    assert.deepEqual(loaded.faults, []);
    assert.equal(loaded.meta.renderer, meta.renderer);
    assert.equal(loaded.meta.chrome, meta.chrome);
    result.difference = compareTracks(loaded.track, track);
    result.groundChanges = track.filter((s, i) => s.groundId !== loaded.track[i].groundId).length;
    result.cameraDifference = Math.max(...track.map((s, i) => s.camera ? Math.hypot(...s.camera.map((n, j) => n - loaded.track[i].camera[j])) : 0));
    if (!(result.difference < 0.01) || result.groundChanges) result.faults.push("fallback drift");
    result.blocked = [...blocked].sort();
  } else {
    await settle();
    result.ponce = await page.evaluate(() => window.__atl.level.zone1);
    if (!ponceReady(result.ponce)) result.faults.push("Ponce loading");
    files.push(...await inventory(page, requests));
    assert.ok(files.every(f => f.bytes > 0 && f.status === 200));
    assert.equal(files.filter(f => f.path.includes("/geo-mesh-worker-")).length, 1);
    assert.ok(workers.size && [...workers.keys()].every(url => url.startsWith("blob:")));
    result.bytes = files.reduce((sum, f) => sum + f.bytes, 0);
    result.families = Object.fromEntries(Object.entries(Object.groupBy(files, f => group(f.path)))
      .map(([key, rows]) => [key, rows.reduce((sum, f) => sum + f.bytes, 0)]).sort((a, b) => b[1] - a[1]));
  }
  result.landmarks = await page.evaluate(() => window.__atl.level.landmarks);
  if (!landmarksReady(result.landmarks)) result.faults.push("landmark loading");
  result.missing = missingArt(fallback ? result.blocked : files.map(f => f.path), fallback);
  if (result.missing.length) result.faults.push("missing art");
  if (errors.length) result.faults.push("browser errors");
  const receipt = { date: new Date().toISOString(), meta, clockFps: 12, ...result, errors, files, track };
  writeFileSync(folder + "/result.json", JSON.stringify(receipt) + "\n");
  console.log(ride.name, result.summary, result.bytes, result.difference, result.missing, errors);
  await page.close();
  assert.deepEqual(result.faults, []);
}

// Reaching the planned end alone is not enough to establish a reversal.
export function crossesBack(track, boundary) {
  const side = s => Math.sign(s.position[2] - boundary);
  const first = side(track[0]);
  return first !== 0 && side(track.at(-1)) === first && track.some(s => side(s) === -first);
}

export function selectBranches(data, skater, only) {
  assert.equal(data.skater, skater);
  const branches = data.plans.filter(p => ["turn", "side"].includes(p.group));
  assert.equal(branches.filter(p => p.group === "turn").length, 11);
  assert.equal(branches.filter(p => p.group === "side").length, 68);
  assert.equal(new Set(branches.map(p => p.name)).size, 79);
  assert.ok(branches.every(p => /^[\w-]+$/.test(p.name) && (p.group !== "turn" || Number.isFinite(p.boundary))));
  const selected = branches.filter(p => !only || only.test(p.name));
  assert.ok(selected.length, "No matching side paths or turns");
  return selected;
}

export async function runBranches({ browser, open, skater, folder, plansFile }) {
  const data = readFileSync(plansFile);
  const plansHash = createHash("sha256").update(data).digest("hex");
  const only = process.env.CONTINUITY_ONLY;
  const plans = selectBranches(JSON.parse(data), skater, only ? new RegExp(only) : null);
  mkdirSync(folder);
  const { page, meta, errors, settle, requests } = await open(browser, skater);
  const rides = [];
  let missing = null;
  const save = () => writeFileSync(folder + "/result.json", JSON.stringify({
    date: new Date().toISOString(), meta, plansHash, only, missing, clockFps: 12, expected: plans.length, rides, errors,
  }) + "\n");
  for (const plan of plans) {
    const { result } = await proofRide(page, plan, folder + "/" + plan.name, null, false);
    rides.push(result);
    console.log(plan.name, result.summary.meters, result.faults);
    save();
  }
  await settle();
  assert.ok(landmarksReady(await page.evaluate(() => window.__atl.level.landmarks)), "Incomplete landmarks");
  missing = missingArt([...requests.values()].filter(f => f.status === 200 && f.bytes).map(f => f.path), false, true);
  save();
  await page.close();
  if (plans.length === 79) {
    assert.deepEqual(missing, []);
    assert.ok(rides.some(r => ["legacy", "north", "ponce"].every(id => r.packages.ready.includes("1/" + id))), "Incomplete Ponce models");
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(rides.filter(r => r.faults.length).map(r => [r.name, r.faults]), []);
}
