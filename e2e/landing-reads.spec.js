import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// Issue #481: a clean landing, a hard landing and a bail read as three
// different events (src/render/effects/landing-read.js, src/audio/sfx.js).
//
// Three matched cases at one place (the curb ledge of e2e/skate-fx.spec.js),
// with a camera at skate height (0.35 m over the ground, 3.2 m to the side):
// - clean: 50 ticks of push, then a hop;
// - hard: a drop from 3 m;
// - bail: 50 ticks of push, then a grind with no balance input.
// The capture clock (`__atl.capture`) holds the game, so each picture is 6
// simulation ticks after its event.
//
// The tests:
// - the pictures with the effects on and with prefers-reduced-motion, and a
//   run with ?fx=0. The 3 runs have the same ticks, movement, events and
//   score;
// - the 3 sounds: the game plays each one on the audio context after a key
//   press, and an offline render of each one gives a WAV file and numbers.
//
// ?look=toon: the pbr look is very slow on SwiftShader (docs/decisions.md,
// 2026-12-09, #519).

const BASE = "/?level=beltline-eastside&time=14&weather=clear&governor=0&run=free&peds=0&skaters=0&traffic=0&minimap=0&view=fixed&quality=high&look=toon";
const OUT = "reports/landing-reads";
const START = { x: -214.9, z: 772.84, yaw: 1.5525 };
const push = { frames: 50, input: { push: true } };
const CASES = [
  { name: "clean", lift: 0, script: [push, { frames: 1, input: { push: true, jump: true } }, { frames: 80, input: {} }], waits: [{ kind: "clean", phase: "touchdown" }] },
  { name: "hard", lift: 3, script: [{ frames: 80, input: {} }], waits: [{ kind: "hard", phase: "touchdown" }] },
  { name: "bail", lift: 0, script: [push, { frames: 150, input: { grind: true } }], waits: [{ kind: "bail", phase: "fall" }, { kind: "bail", phase: "touchdown" }] },
];
// The picture is this number of ticks after its event.
const AFTER = 6;
// A small frame: the software GPU is slow.
const VIEW = { width: 960, height: 540 };

async function ready(page) {
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 300000 });
}

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

// The driver in the page. The capture clock holds the game: a frame of
// hold(12) is 5 simulation ticks (the cheap way to the event on a software
// GPU), a frame of hold(60) is 1 tick.
// start(case) resets the skater; to(tick) plays to that skater tick, the
// last ticks one by one; finish() plays the script to its end. Each frame
// adds a row to the trace, and the camera stays side-on to the skater at
// skate height.
async function installDriver(page) {
  await page.evaluate(() => {
    const atl = window.__atl;
    const d = { trace: [], done: false, end: null };
    function aim() {
      const s = atl.skater;
      const [x, y, z] = s.position;
      const ground = atl.level.sample(x, z)?.height ?? y;
      // The side of the travel direction of the start, so the 3 cases have one view.
      const side = [Math.sin(d.yaw), Math.cos(d.yaw)];
      atl.setFixedCamera(x + side[0] * 3.2, ground + 0.35, z + side[1] * 3.2, x, Math.max(ground, y) + 0.55, z);
    }
    // The counts of the page, and their change since the start of a case.
    const counts = () => {
      const f = atl.feel.info.sfx;
      const e = atl.effects.info;
      return { cues: { ...f.cues }, land: f.land, played: f.played, landings: { ...e.landings }, triggers: { ...e.triggers } };
    };
    const minus = (a, b) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, typeof v === "number" ? v - b[k] : minus(v, b[k])]));
    async function frame() {
      aim();
      await atl.capture.step(1);
      const s = atl.skater;
      const c = atl.combo;
      d.trace.push([s.tick, s.state, ...s.position, s.speed, c.score, c.pending, c.multiplier]);
    }
    d.start = (c, from) => {
      const ground = atl.level.sample(from.x, from.z)?.height ?? 0;
      d.trace = [];
      d.done = false;
      d.end = null;
      d.yaw = from.yaw;
      d.base = counts();
      atl.effects.clear();
      atl.capture.hold(12);
      atl.runScript(c.script, { position: [from.x, ground + c.lift, from.z], yaw: from.yaw }).then((end) => {
        d.done = true;
        d.end = { state: end.state, position: end.position, score: end.combo.score };
      });
    };
    d.to = async (tick) => {
      atl.capture.hold(12);
      while (!d.done && atl.skater.tick + 6 < tick) await frame();
      atl.capture.hold(60);
      for (let i = 0; i < 40 && !d.done && atl.skater.tick < tick; i += 1) await frame();
      const s = atl.skater;
      return { tick: s.tick, state: s.state, position: [...s.position], speed: s.speed, bursts: atl.effects.info.bursts, spikes: atl.effects.info.spikes, lastCue: atl.feel.info.sfx.lastCue };
    };
    d.finish = async () => {
      atl.capture.hold(12);
      for (let i = 0; i < 300 && !d.done; i += 1) await frame();
      atl.capture.release();
      return { trace: d.trace, end: d.end, events: atl.events.map((e) => ({ ...e })), last: atl.feel.info.sfx.last, ...minus(counts(), d.base) };
    };
    window.__lr = d;
  });
}

// The skater ticks of the events of a case, from a play with no picture:
// the landing of "clean" and "hard", the fall and the landing of "bail".
async function eventTicks(page) {
  const ticks = {};
  for (const c of CASES) {
    await page.evaluate(({ c, from }) => window.__lr.start(c, from), { c, from: START });
    const end = await page.evaluate(() => window.__lr.finish());
    const fall = end.events.find((e) => e.type === "fall");
    const land = end.events.find((e) => e.type === "land" && (!fall || e.tick > fall.tick));
    ticks[c.name] = c.name === "bail" ? [fall?.tick, land?.tick] : [land?.tick];
    for (const t of ticks[c.name]) expect(Number.isInteger(t), `${c.name}: the event ticks ${JSON.stringify(ticks[c.name])}`).toBe(true);
  }
  return ticks;
}

// Plays the 3 cases to AFTER ticks after each event at the skater ticks
// `ticks`. `shot(name)` takes a picture, or null for no picture.
async function playCases(page, ticks, shot) {
  const out = {};
  for (const c of CASES) {
    await page.evaluate(({ c, from }) => window.__lr.start(c, from), { c, from: START });
    const reads = [];
    for (const [i, wait] of c.waits.entries()) {
      const at = await page.evaluate((t) => window.__lr.to(t), ticks[c.name][i] + AFTER);
      expect(at.tick, `${c.name}: the picture tick`).toBe(ticks[c.name][i] + AFTER);
      if (shot) await shot(`${c.name}-${wait.phase}`);
      reads.push({ ...wait, eventTick: ticks[c.name][i], at: { tick: at.tick, state: at.state, position: at.position, speed: at.speed }, bursts: at.bursts, spikes: at.spikes, lastCue: at.lastCue });
    }
    const end = await page.evaluate(() => window.__lr.finish());
    out[c.name] = { reads, ...end };
  }
  return out;
}

const sim = (run) => Object.fromEntries(Object.entries(run).map(([name, r]) => [name, { trace: r.trace, end: r.end, events: r.events }]));

test("three matched cases at skate height: the same simulation with the effects, with reduced motion and with no effects", async ({ browser }) => {
  // Headless Chromium renders on the CPU: each page load is slow.
  test.setTimeout(3000000);
  mkdirSync(OUT, { recursive: true });
  const runs = {};
  let ticks = null;
  for (const [variant, query, reduced] of [
    ["motion", "&mute=1", false],
    ["reduced", "&mute=1", true],
    ["nofx", "&mute=1&fx=0", false],
  ]) {
    const context = await browser.newContext({ viewport: VIEW, reducedMotion: reduced ? "reduce" : "no-preference" });
    const page = await context.newPage();
    const errors = collectErrors(page);
    await page.goto(BASE + query);
    await ready(page);
    await installDriver(page);
    // The event ticks come from the first run. The other runs must show
    // the same events at the same ticks.
    ticks ??= await eventTicks(page);
    const shot = variant === "nofx" ? null : (name) => page.screenshot({ path: `e2e/__screenshots__/landing-reads-${name}-${variant}.jpg`, type: "jpeg", quality: 85, timeout: 300000 });
    runs[variant] = await playCases(page, ticks, shot);
    expect(await page.evaluate(() => window.__atl.effects.info.reducedMotion)).toBe(reduced);
    expect(errors, `page errors: ${errors.join(" | ")}`).toEqual([]);
    await context.close();
  }

  const { motion, reduced, nofx } = runs;
  // Each case is the read that its name says, at the same tick in each run.
  expect(motion.hard.reads[0].eventTick).toBeGreaterThan(25); // 3 m at gravity 20: 0.55 s
  expect(motion.bail.events.some((e) => e.type === "fall")).toBe(true);
  expect(motion.bail.events.some((e) => e.type === "bail")).toBe(true);
  for (const name of ["clean", "hard"]) expect(motion[name].events.some((e) => e.type === "bail"), `${name} has no bail`).toBe(false);

  // Feedback only: the ticks, the movement, the events and the score are
  // the same with the effects, with reduced motion and with ?fx=0.
  expect(sim(reduced)).toEqual(sim(motion));
  expect(sim(nofx)).toEqual(sim(motion));

  // With the effects: each kind has its own particles. A clean landing has
  // dust only; a hard landing has the ring and the impact frame; a bail
  // has the skid.
  expect(motion.clean.triggers).toMatchObject({ landRing: 0, skid: 0, land: 0 });
  expect(motion.clean.triggers.dust).toBe(1);
  expect(motion.hard.triggers).toMatchObject({ landRing: 1, skid: 0, land: 1 });
  expect(motion.bail.triggers).toMatchObject({ landRing: 0, skid: 1 });
  expect(motion.clean.landings).toMatchObject({ clean: 1, hard: 0, bail: 0 });
  expect(motion.hard.landings).toMatchObject({ clean: 0, hard: 1, bail: 0 });
  // After the bail the skater rolls on to the end of the script, so a later
  // small drop can add a clean landing. It is after the pictures.
  expect(motion.bail.landings).toMatchObject({ hard: 0, bail: 1 });
  expect(motion.hard.reads[0].bursts).toBeGreaterThan(motion.clean.reads[0].bursts);
  expect(motion.bail.reads[0].bursts).toBeGreaterThanOrEqual(6);
  // With reduced motion and with ?fx=0: no particle. The sound counts stay.
  for (const run of [reduced, nofx]) {
    for (const name of ["clean", "hard", "bail"]) {
      for (const r of run[name].reads) expect(r.bursts + r.spikes, `${name}: no particle`).toBe(0);
      expect(run[name].cues).toEqual(motion[name].cues);
    }
  }
  expect(reduced.clean.cues).toMatchObject({ clean: 1, hard: 0, bail: 0 });
  expect(reduced.hard.cues).toMatchObject({ clean: 0, hard: 1, bail: 0 });
  expect(reduced.bail.cues).toMatchObject({ hard: 0, bail: 1 });

  const brief = (run) => Object.fromEntries(Object.entries(run).map(([name, r]) => [name, { reads: r.reads, end: r.end, ticks: r.trace.length, events: r.events.map((e) => `${e.tick}:${e.type}`), cues: r.cues, landings: r.landings, triggers: r.triggers }]));
  writeFileSync(`${OUT}/cases.json`, `${JSON.stringify({ date: new Date().toISOString(), start: START, after: AFTER, ticks, sameSimulation: true, motion: brief(motion), reduced: brief(reduced), nofx: brief(nofx) }, null, 2)}\n`);
});

// A mono 16-bit WAV file from samples -1..1.
function wav(samples, sampleRate) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + samples.length * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sampleRate, 24);
  b.writeUInt32LE(sampleRate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i += 1) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return b;
}

// The numbers of one sound. `length`: the time (s) from the first to the
// last 5 ms window over 5 % of the loudest window. `bright`: the part of
// the energy over about 1500 Hz (a one-pole high-pass). `clacks`: the
// onsets of the bright part. `fall`: the zero crossings of the second half
// of the sound over those of the first half (under 1: the pitch falls).
function measure(samples, sampleRate) {
  const win = Math.round(sampleRate * 0.005);
  const a = Math.exp((-2 * Math.PI * 1500) / sampleRate);
  const high = new Float64Array(samples.length);
  let low = 0;
  let eAll = 0;
  let eHigh = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    low = a * low + (1 - a) * samples[i];
    high[i] = samples[i] - low;
    eAll += samples[i] * samples[i];
    eHigh += high[i] * high[i];
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  const rms = (arr) => {
    const out = [];
    for (let i = 0; i + win <= arr.length; i += win) {
      let e = 0;
      for (let j = i; j < i + win; j += 1) e += arr[j] * arr[j];
      out.push(Math.sqrt(e / win));
    }
    return out;
  };
  const env = rms(samples);
  const top = Math.max(...env);
  const first = env.findIndex((v) => v > top * 0.05);
  const last = env.findLastIndex((v) => v > top * 0.05);
  const envHigh = rms(high);
  const topHigh = Math.max(...envHigh);
  let clacks = 0;
  let quiet = true;
  for (const v of envHigh) {
    if (quiet && v > topHigh * 0.45) {
      clacks += 1;
      quiet = false;
    } else if (!quiet && v < topHigh * 0.2) quiet = true;
  }
  const crossings = (from, to) => {
    let n = 0;
    for (let i = from + 1; i < to; i += 1) if (samples[i - 1] < 0 !== samples[i] < 0) n += 1;
    return n;
  };
  const i0 = first * win;
  const i1 = (last + 1) * win;
  const mid = Math.round((i0 + i1) / 2);
  return { peak, length: (last - first + 1) * 0.005, bright: eHigh / eAll, clacks, fall: crossings(mid, i1) / Math.max(1, crossings(i0, mid)) };
}

test("the three sounds: the game plays each one, and an offline render gives three different shapes", async ({ page }) => {
  test.setTimeout(1500000);
  await page.setViewportSize(VIEW);
  mkdirSync(OUT, { recursive: true });
  const errors = collectErrors(page);
  // No ?mute=1: a key press starts the beat clock, so the sounds play.
  await page.goto(`${BASE}&music=0`);
  await ready(page);
  await page.keyboard.press("Shift");
  await page.waitForFunction(() => window.__atl.feel.info.sfx.running, null, { timeout: 30000 });
  await installDriver(page);
  const ticks = await eventTicks(page);
  const played = await playCases(page, ticks, null);
  // Clean: 1 sound. Hard: 1. Bail: the fall and its touchdown.
  expect(played.clean.played).toBe(1);
  expect(played.hard.played).toBe(1);
  expect(played.bail.played).toBeGreaterThanOrEqual(2);
  expect(played.bail.cues).toMatchObject({ hard: 0, bail: 1 });
  expect(played.clean.reads[0].lastCue).toMatchObject({ kind: "clean", parts: 3 });
  expect(played.hard.reads[0].lastCue).toMatchObject({ kind: "hard", parts: 2 });
  expect(played.bail.reads[0].lastCue).toMatchObject({ kind: "bail", phase: "fall", parts: 2 });
  expect(played.bail.reads[1].lastCue).toMatchObject({ kind: "bail", phase: "touchdown", parts: 1 });

  // The offline render of the sound of each case, from its measured fall.
  const heights = { clean: played.clean.last.height, hard: played.hard.last.height };
  const reads = {
    clean: { kind: "clean", phase: "touchdown", height: heights.clean },
    hard: { kind: "hard", phase: "touchdown", height: heights.hard },
    bail: { kind: "bail", phase: "fall", height: 0 },
  };
  const rendered = await page.evaluate(async (reads) => {
    const { renderLandingCue } = await import("/src/audio/sfx.js");
    const out = {};
    for (const [name, read] of Object.entries(reads)) {
      const r = await renderLandingCue(read, { sampleRate: 22050 });
      out[name] = { sampleRate: r.sampleRate, samples: Array.from(r.samples) };
    }
    return out;
  }, reads);
  const numbers = {};
  for (const [name, r] of Object.entries(rendered)) {
    writeFileSync(`${OUT}/${name}.wav`, wav(r.samples, r.sampleRate));
    numbers[name] = measure(r.samples, r.sampleRate);
  }
  const { clean, hard, bail } = numbers;
  // Clean: two bright clacks, the shortest sound.
  expect(clean.clacks).toBe(2);
  expect(clean.bright).toBeGreaterThan(hard.bright * 5);
  expect(clean.length).toBeLessThan(hard.length);
  // Hard: one dull hit, the loudest.
  expect(hard.clacks).toBe(1);
  expect(hard.bright).toBeLessThan(0.1);
  expect(hard.peak).toBeGreaterThan(clean.peak * 1.3);
  // Bail: no hit, the longest, and the pitch falls.
  expect(bail.length).toBeGreaterThan(clean.length * 1.5);
  expect(bail.fall).toBeLessThan(0.75);
  expect(bail.peak).toBeLessThan(hard.peak);
  writeFileSync(`${OUT}/sounds.json`, `${JSON.stringify({ date: new Date().toISOString(), heights, played: { clean: played.clean.reads, hard: played.hard.reads, bail: played.bail.reads }, numbers }, null, 2)}\n`);
  expect(errors, `page errors: ${errors.join(" | ")}`).toEqual([]);
});
