// The fill of the effect quads in the busy sequence (#495), in Node. No
// browser and no GPU: the numbers come from the instance arrays and the
// camera matrices (src/render/effects/fx-fill.js).
//
// The script plays the busy sequence (src/render/effects/busy-sequence.js)
// through the effects layer, one frame for each tick, and records the fill
// of each frame: the area of all effect quads as a part of the screen. It
// does this for each tier, with reduced motion, with each effect alone (the
// isolated toggles), and with the quad trim off (the state before #495).
//
//   node scripts/fx-fill.mjs [--out reports/fx/495/fill.json]
//
// The camera: 16:9, a vertical field of view of 60 degrees, 7 m behind the
// skater and 2.6 m up. It moves with the skater and does not turn.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import * as THREE from "three";
import { createEffects } from "../src/render/effects/effects-view.js";
import { BUSY, busySequence, replaySequence } from "../src/render/effects/busy-sequence.js";
import { EFFECT_TIERS } from "../src/render/effects/fx.js";
import { FILL_BUDGET, SHAPE_NAMES } from "../src/render/effects/fx-fill.js";
import { fovTarget } from "../src/render/effects/feel.js";
import { CAMERA as FOLLOW } from "../src/sim/skate/constants.js";

const args = process.argv.slice(2);
const arg = (n, f) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : f);
const out = arg("out", null);

// The follow camera at the speed of the sequence (src/sim/skate/constants.js
// CAMERA): the rest distance and the speed pullback behind the skater, the
// height, and the look-at point ahead of the skater. The field of view has
// the boost of feel.js at that speed.
const pull = Math.min(BUSY.speed * FOLLOW.speedPullback, FOLLOW.maxPullback);
export const CAMERA = { fov: 60 + fovTarget(BUSY.speed), aspect: 16 / 9, back: FOLLOW.distance + pull, up: FOLLOW.height, look: FOLLOW.lookHeight, ahead: FOLLOW.lookAhead * Math.min(1, BUSY.speed / 12) };

// One run. Returns the fill of each frame and its sums.
export function fillRun({ tier, reduced = false, only = null, trim = true, cap = null, ticks = BUSY.ticks }) {
  const camera = new THREE.PerspectiveCamera(CAMERA.fov, CAMERA.aspect, 0.1, 2000);
  camera.position.set(-CAMERA.back, CAMERA.up, 0);
  camera.lookAt(CAMERA.ahead, CAMERA.look, 0);
  camera.updateMatrixWorld(true);
  const fx = createEffects({ camera, tier, only, trim, cap, win: null });
  if (reduced) fx.setReducedMotion(true);
  fx.hold(true);
  const seq = busySequence({ ticks });
  const frames = [];
  const byShape = Object.fromEntries(SHAPE_NAMES.map((n) => [n, 0]));
  let screen = 0;
  let peak = { tick: 0, fill: 0 };
  let sum = 0;
  let maxInstances = 0;
  replaySequence(fx, seq, {
    camera,
    cameraTick: 0,
    each: (t) => {
      const e = fx.estimateFill();
      frames.push(Number(e.fill.toFixed(5)));
      sum += e.fill;
      screen += e.screen;
      for (const n of SHAPE_NAMES) byShape[n] += e.byShape[n];
      if (e.fill > peak.fill) peak = { tick: t, fill: e.fill, screen: e.screen, byShape: { ...e.byShape } };
      maxInstances = Math.max(maxInstances, fx.info.bursts + fx.info.lines + fx.info.spikes);
    },
  });
  const info = fx.info;
  fx.dispose();
  const r = (v) => Number(v.toFixed(5));
  return {
    tier,
    reducedMotion: reduced,
    only,
    trim,
    cap,
    ticks,
    mean: r(sum / ticks),
    peak: { tick: peak.tick, fill: r(peak.fill) },
    // The mean fill of each shape and of the screen mesh.
    meanByShape: Object.fromEntries([...SHAPE_NAMES.map((n) => [n, r(byShape[n] / ticks)]), ["screen", r(screen / ticks)]]),
    peakByShape: peak.byShape ? Object.fromEntries([...SHAPE_NAMES.map((n) => [n, r(peak.byShape[n])]), ["screen", r(peak.screen)]]) : null,
    maxInstances,
    clipped: info.pool.clipped,
    frames,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const rows = [];
  for (const tier of ["low", "phone", "high"]) {
    rows.push(fillRun({ tier, trim: false }));
    rows.push(fillRun({ tier }));
  }
  // The candidate cap of the landing dust (fx.js EFFECT_CAPS), not on by default.
  rows.push(fillRun({ tier: "phone", cap: ["dust"] }));
  rows.push(fillRun({ tier: "phone", reduced: true }));
  rows.push(fillRun({ tier: "high", reduced: true }));
  // The isolated toggles: each effect row alone, on the phone tier.
  const kinds = Object.keys(EFFECT_TIERS).filter((k) => k !== "spikes");
  const isolated = [];
  for (const kind of kinds) {
    isolated.push(fillRun({ tier: "phone", only: [kind], trim: false }));
    isolated.push(fillRun({ tier: "phone", only: [kind] }));
  }
  const pct = (v) => `${(v * 100).toFixed(2)} %`;
  const pad = (s, n) => String(s).padEnd(n);
  console.log(`${pad("tier", 6)} ${pad("reduced", 8)} ${pad("only", 12)} ${pad("trim", 6)} ${pad("cap", 6)} ${pad("mean", 9)} ${pad("peak", 9)} ${pad("tick", 5)} ${pad("inst", 5)} cut`);
  for (const r of [...rows, ...isolated]) console.log(`${pad(r.tier, 6)} ${pad(r.reducedMotion, 8)} ${pad(r.only?.[0] ?? "all", 12)} ${pad(r.trim, 6)} ${pad(r.cap?.[0] ?? "-", 6)} ${pad(pct(r.mean), 9)} ${pad(pct(r.peak.fill), 9)} ${pad(r.peak.tick, 5)} ${pad(r.maxInstances, 5)} ${r.clipped}`);
  const phone = rows.find((r) => r.tier === "phone" && r.trim && !r.cap && !r.reducedMotion);
  console.log(`phone budget: peak ${pct(phone.peak.fill)} of ${pct(FILL_BUDGET.phone.peak)}, mean ${pct(phone.mean)} of ${pct(FILL_BUDGET.phone.mean)}`);
  if (out) {
    const file = resolve(process.cwd(), out);
    mkdirSync(dirname(file), { recursive: true });
    const result = { date: new Date().toISOString().slice(0, 10), node: process.version, note: "Node, no browser and no GPU. The fill is the area of all effect quads as a part of the screen (1 = each pixel one time); quads that overlap count again. It is the upper limit: no depth test. One frame for each tick of 1/60 s.", camera: CAMERA, sequence: { ticks: BUSY.ticks, cycle: BUSY.cycle, speed: BUSY.speed }, budget: FILL_BUDGET, rows, isolated };
    writeFileSync(file, `${JSON.stringify(result)}\n`);
    console.log(`wrote ${out}`);
  }
}
