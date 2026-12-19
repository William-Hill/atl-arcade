// A stress run of the effect emitters (#492), in Node. No browser, no GPU.
// It drives the effects layer (src/render/effects/effects-view.js) with
// controller states made here: repeated grinds, wall slides, hard landings,
// bails, on-beat moves and landmark claims. One rendered frame follows each
// simulation tick of 1/60 s.
//
// For each scenario, each tier and the reduced-motion setting it records:
// - the spawn counts of each emitter (the burst counts are null on a commit
//   before the burst pool);
// - the most live effects and the most instances of one frame;
// - the instances that the layer cut;
// - the heap bytes that one tick and one frame make (the allocation), from
//   the sampling heap profiler of V8, which also counts the objects that a
//   collection took away. It gives the functions that made the most bytes.
//
//   node scripts/fx-stress.mjs [--out reports/fx/emitter-stress.json] [--label after]
//
// The script starts itself again with --expose-gc, so each measured part
// starts from a collected heap.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Session } from "node:inspector";

const SELF = fileURLToPath(import.meta.url);
if (typeof globalThis.gc !== "function") {
  const r = spawnSync(process.execPath, ["--expose-gc", SELF, ...process.argv.slice(2)], { stdio: "inherit" });
  process.exit(r.status ?? 1);
}

const THREE = await import("three");
const { createEffects } = await import("../src/render/effects/effects-view.js");
const { claimSpecs } = await import("../src/landmarks/claim-fx.js");

const args = process.argv.slice(2);
const arg = (n, f) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : f);
const out = arg("out", null);
const label = arg("label", "run");
const DT = 1 / 60;

// The sampling heap profiler. One sample for each `SAMPLE` bytes on
// average; V8 scales the sizes, so the sum is the bytes of all allocations.
const SAMPLE = 64;
const session = new Session();
session.connect();
const post = (method, params) =>
  new Promise((ok, fail) => {
    session.post(method, params, (err, r) => (err ? fail(err) : ok(r)));
  });
function sumProfile(node, by) {
  let total = 0;
  for (const a of node.selfSize ? [node] : []) {
    total += a.selfSize;
    const name = a.callFrame.functionName || "(top)";
    by.set(name, (by.get(name) ?? 0) + a.selfSize);
  }
  for (const c of node.children ?? []) total += sumProfile(c, by);
  return total;
}

const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
camera.position.set(-8, 4, 0);
camera.lookAt(0, 1, 0);
camera.updateMatrixWorld(true);

// A controller state. The skater goes along +x.
function state(tick, over = {}) {
  const speed = over.speed ?? 9;
  return { state: "rolling", tick, position: [tick * speed * DT, 0, 0], velocity: [speed, 0, 0], speed, yaw: 0, airTime: 0, grind: null, ...over };
}

// The scenarios. Each gives the controller state of a tick, and the moves
// and the claims of that tick. They are loops, so a run has many bursts.
const SCENARIOS = {
  // A roll at 5 m/s with no effect: the cost of the layer with nothing to draw.
  idle: { ticks: 600, at: (t) => state(t, { speed: 5 }) },
  // A wall slide that does not stop: 2 or 3 sparks on each tick.
  wallSlide: { ticks: 600, at: (t) => state(t, { wallSlide: true }) },
  // A hard landing each 20 ticks: dust, a ground ring and an impact frame.
  landings: {
    ticks: 600,
    at: (t) => (t % 20 === 19 ? state(t, { state: "air", airTime: 1.2, velocity: [9, -9, 0] }) : state(t, { justLanded: t % 20 === 0 && t > 0 })),
  },
  // Grinds of 40 ticks, each with a start burst and a fall off the rail
  // (a skid), then 20 ticks of roll.
  grinds: {
    ticks: 600,
    at: (t) => {
      const u = t % 60;
      if (u < 40) return state(t, { state: "grind", grind: { id: "rail" }, justSnapped: u === 0 });
      return state(t, { justFell: u === 40 });
    },
  },
  // The busy case: a grind, a fall into a wall slide at trail speed, a hard
  // landing, an on-beat move each 30 ticks and a landmark claim each 120.
  mixed: {
    ticks: 1200,
    at: (t) => {
      const u = t % 120;
      if (u < 40) return state(t, { speed: 11, state: "grind", grind: { id: "rail" }, justSnapped: u === 0 });
      if (u < 100) return state(t, { speed: 11, wallSlide: true, justFell: u === 40 });
      if (u === 100) return state(t, { speed: 11, state: "air", airTime: 1.2, velocity: [11, -9, 0] });
      return state(t, { speed: 11, justLanded: u === 101, wallSlide: true });
    },
    moves: (t) => (t % 30 === 5 ? [{ onBeat: true }] : []),
    claim: (t) => t % 120 === 60,
  },
  // More than a game can ask for, to show the cap: the mixed case with an
  // on-beat move and a landmark claim on each tick.
  flood: {
    ticks: 600,
    at: (t) => SCENARIOS.mixed.at(t),
    moves: () => [{ onBeat: true }],
    claim: () => true,
  },
};

const NO_MOVES = [];

// One run of a scenario. `measure` true: the heap bytes of the run and the
// functions that made them. A measured run does not read `info`, because
// that test hook makes objects that a game frame does not make.
async function run(name, tier, reduced, measure) {
  const sc = SCENARIOS[name];
  const fx = createEffects({ camera, tier, win: null });
  if (reduced) fx.setReducedMotion(true);
  // The states are made before the measured part: they are the controller's
  // work, not the work of the effects.
  const states = [];
  for (let t = 0; t <= sc.ticks; t += 1) states.push(sc.at(t));
  const moves = [];
  for (let t = 0; t <= sc.ticks; t += 1) moves.push(sc.moves ? sc.moves(t) : NO_MOVES);
  const opts = { skater: null, active: true };
  let maxLive = 0;
  let maxInstances = 0;
  let maxSkate = 0;
  if (measure) {
    globalThis.gc();
    await post("HeapProfiler.startSampling", { samplingInterval: SAMPLE, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  }
  for (let t = 1; t <= sc.ticks; t += 1) {
    const next = states[t];
    fx.observe(states[t - 1], next, moves[t], DT);
    if (sc.claim?.(t)) for (const spec of claimSpecs(next.position, fx.accentAt(next.position[0], next.position[2]).color, fx.policy, t)) fx.burst(spec);
    opts.skater = next;
    fx.update(DT, opts);
    if (!measure) {
      const info = fx.info;
      maxInstances = Math.max(maxInstances, info.bursts);
      maxSkate = Math.max(maxSkate, info.skate);
      maxLive = Math.max(maxLive, info.bursts - info.skate);
    }
  }
  let bytes = null;
  let top = null;
  if (measure) {
    const { profile } = await post("HeapProfiler.stopSampling");
    const by = new Map();
    bytes = sumProfile(profile.head, by);
    top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([fn, b]) => ({ fn, bytesPerTick: Math.round(b / sc.ticks) }));
  }
  const info = fx.info;
  fx.dispose();
  return { info, maxLive, maxInstances, maxSkate, bytes, top };
}

const rows = [];
for (const name of Object.keys(SCENARIOS)) {
  for (const [tier, reduced] of [["low", false], ["phone", false], ["high", false], ["high", true]]) {
    // Two runs first, so the measured run is in compiled code.
    await run(name, tier, reduced, true);
    const counts = await run(name, tier, reduced, false);
    const heap = await run(name, tier, reduced, true);
    const ticks = SCENARIOS[name].ticks;
    const p = counts.info.pool;
    rows.push({
      scenario: name,
      tier,
      reducedMotion: reduced,
      ticks,
      triggers: counts.info.triggers,
      landings: counts.info.landings,
      impacts: counts.info.impacts,
      spawned: { bursts: counts.info.burstPool?.spawned ?? null, grindSparks: p.spawned.grind, carveSparks: p.spawned.carve, trailSamples: p.spawned.trail },
      reused: { bursts: counts.info.burstPool?.recycled ?? null, skateSparks: p.recycled },
      maxLiveBursts: counts.maxLive,
      maxSkateInstances: counts.maxSkate,
      maxInstances: counts.maxInstances,
      cap: p.max,
      clipped: p.clipped,
      bytesPerTick: Math.round(heap.bytes / ticks),
      // At 60 ticks per second.
      kilobytesPerSecond: Math.round((heap.bytes / ticks) * 60 / 1024),
      topAllocators: heap.top,
    });
  }
}

const result = { label, date: new Date().toISOString().slice(0, 10), node: process.version, note: "Node, no browser and no GPU. One rendered frame for each simulation tick of 1/60 s. bytesPerTick: heap bytes that one tick and one frame of the effects layer make.", rows };
const pad = (s, n) => String(s).padEnd(n);
console.log(`${pad("scenario", 10)} ${pad("tier", 6)} ${pad("reduced", 7)} ${pad("bursts", 7)} ${pad("reused", 7)} ${pad("live", 5)} ${pad("skate", 5)} ${pad("inst", 5)} ${pad("cut", 5)} ${pad("B/tick", 7)} top allocators`);
for (const r of rows) console.log(`${pad(r.scenario, 10)} ${pad(r.tier, 6)} ${pad(r.reducedMotion, 7)} ${pad(r.spawned.bursts ?? "-", 7)} ${pad(r.reused.bursts ?? "-", 7)} ${pad(r.maxLiveBursts, 5)} ${pad(r.maxSkateInstances, 5)} ${pad(r.maxInstances, 5)} ${pad(r.clipped, 5)} ${pad(r.bytesPerTick, 7)} ${r.topAllocators.slice(0, 3).map((a) => `${a.fn} ${a.bytesPerTick}`).join(", ")}`);
if (out) {
  const file = resolve(process.cwd(), out);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
  console.log(`wrote ${out}`);
}
