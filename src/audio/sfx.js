// Game-feel sounds (#105): bonk, landing and wall scrape, synthesized with
// Web Audio on the beat clock's AudioContext (beat-clock.js). There are no
// sample files. The parameters come from sfx-math.js; the triggers from the
// controller flags (src/render/effects/feel.js feelTriggers()).
//
// The sounds play only when the beat clock runs (after the first gesture)
// and is not muted (?mute=1). prefers-reduced-motion does not turn them
// off: it is about motion on the screen.

import { feelTriggers } from "../render/effects/feel.js";
import { landingRead } from "../render/effects/landing-read.js";
import { SFX, bonkVoice, landingCue, scrapeLevel } from "./sfx-math.js";

// One second of white noise for a context. `random` gives values 0..1.
export function makeNoise(c, random = Math.random) {
  const buffer = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = buffer.getChannelData(0);
  for (let i = 0; i < d.length; i += 1) d[i] = random() * 2 - 1;
  return buffer;
}

// Plays the parts of a cue (sfx-math.js landingCue()) on the context `c`
// from the time `t`. `noise` is a noise buffer, `offset` its start (s).
export function playParts(c, t, parts, noise, offset = 0) {
  for (const p of parts) {
    const at = t + p.at;
    const g = c.createGain();
    g.gain.setValueAtTime(p.gain, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + p.length);
    if (p.type === "tone") {
      const osc = c.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(p.freq, at);
      osc.frequency.exponentialRampToValueAtTime(p.endFreq, at + p.length);
      osc.connect(g).connect(c.destination);
      osc.start(at);
      osc.stop(at + p.length + 0.02);
    } else {
      const src = c.createBufferSource();
      src.buffer = noise;
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(p.band, at);
      if (p.endBand !== p.band) bp.frequency.exponentialRampToValueAtTime(p.endBand, at + p.length);
      bp.Q.value = p.q;
      src.connect(bp).connect(g).connect(c.destination);
      src.start(at, offset);
      src.stop(at + p.length + 0.02);
    }
  }
}

// Renders the cue of a landing read to samples, with no speaker (#481: the
// evidence of the three sounds). `Offline` is OfflineAudioContext. The
// noise is seeded, so two renders are the same. Resolves with
// { sampleRate, samples } or null for a silent read.
export async function renderLandingCue(read, { Offline = globalThis.OfflineAudioContext, sampleRate = 44100, seconds = 0.6 } = {}) {
  const cue = landingCue(read);
  if (!cue || !Offline) return null;
  const c = new Offline(1, Math.round(sampleRate * seconds), sampleRate);
  let seed = 0x2f6e2b1;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
  playParts(c, 0.01, cue.parts, makeNoise(c, random));
  const out = await c.startRendering();
  return { sampleRate, samples: out.getChannelData(0) };
}

// `clock` has `ctx`, `running` and `muted` (a BeatClock).
export function createSfx(clock, k = SFX) {
  let noise = null;
  let ctxOf = null;
  let scrape = null;
  let lastBonk = -Infinity;
  // `cues` counts the landing reads (#481) by kind; a bail counts once, at
  // its fall. `lastCue` is the last read with a sound.
  const info = { bonk: 0, land: 0, scrapeTicks: 0, played: 0, last: null, cues: { clean: 0, hard: 0, bail: 0 }, lastCue: null };

  function ready() {
    if (!clock || !clock.running || clock.muted) return null;
    const c = clock.ctx;
    if (c !== ctxOf) {
      ctxOf = c;
      noise = null;
      scrape = null;
    }
    return c;
  }

  // One second of white noise, made once per context.
  function noiseBuffer(c) {
    noise ??= makeNoise(c);
    return noise;
  }

  // A pitched thud: a sine that falls an octave and a half, with a fast decay.
  function thud(c, t, freq, gain, length) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * 0.35), t + length);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(g).connect(c.destination);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  // A short noise hit through a band-pass: the knock of a bonk, the clack
  // of the wheels.
  function hit(c, t, center, gain, length) {
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c);
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = center;
    bp.Q.value = 1.2;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    src.connect(bp).connect(g).connect(c.destination);
    src.start(t, Math.random() * 0.5);
    src.stop(t + length + 0.02);
  }

  function bonk(strength) {
    const voice = bonkVoice(strength, k);
    if (!voice) return;
    info.bonk += 1;
    info.last = { kind: "bonk", ...voice };
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    if (t - lastBonk < k.bonk.cooldown) return;
    lastBonk = t;
    thud(c, t, voice.freq, voice.gain, voice.length);
    if (voice.knock > 0) hit(c, t, 900, voice.knock, 0.05);
    info.played += 1;
  }

  // A landing read (#481): a clean landing, a hard landing or a bail.
  function landing(read) {
    const cue = landingCue(read, k);
    if (!cue) return;
    if (read.phase === "touchdown") {
      info.land += 1;
      info.last = { kind: "land", cue: read.kind, height: read.height, gain: cue.parts[0].gain, freq: cue.parts[0].freq, length: cue.parts[0].length };
    }
    if (read.phase === "fall" || read.kind !== "bail") info.cues[read.kind] += 1;
    info.lastCue = { kind: read.kind, phase: read.phase, parts: cue.parts.length };
    const c = ready();
    if (!c) return;
    playParts(c, c.currentTime, cue.parts, noiseBuffer(c), Math.random() * 0.5);
    info.played += 1;
  }

  // A touchdown from `height` m with no skater state: a clean landing, or a
  // hard one from the height of a fall at the hard landing speed.
  function land(height) {
    landing({ kind: height >= k.hard.fromHeight ? "hard" : "clean", phase: "touchdown", height, speed: 0, stumble: false });
  }

  // The scrape is one looping noise source; each slide tick sets its level
  // and schedules a fade to 0, so the sound stops by itself when the slide
  // ticks stop (the slide ends, a pause, photo mode).
  function scrapeTick(sliding, speed) {
    const level = scrapeLevel(sliding, speed, k);
    if (level.gain > 0) info.scrapeTicks += 1;
    const c = ready();
    if (!c) return;
    if (!scrape) {
      if (level.gain <= 0) return;
      const src = c.createBufferSource();
      src.buffer = noiseBuffer(c);
      src.loop = true;
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = 2.5;
      const g = c.createGain();
      g.gain.value = 0;
      src.connect(bp).connect(g).connect(c.destination);
      src.start();
      scrape = { src, bp, g };
    }
    const t = c.currentTime;
    scrape.g.gain.cancelScheduledValues(t);
    scrape.g.gain.setTargetAtTime(level.gain, t, k.scrape.attack);
    scrape.g.gain.setTargetAtTime(0, t + 0.06, k.scrape.release);
    scrape.bp.frequency.setTargetAtTime(level.band, t, 0.05);
    if (level.gain > 0) info.played += 1;
  }

  return {
    // A simulation tick: the skater before and after.
    observe(prev, next) {
      const f = feelTriggers(prev, next);
      if (f.bonk > 0) bonk(f.bonk);
      landing(landingRead(prev, next));
      if (f.slide || scrape) scrapeTick(Boolean(f.slide), f.slide ? f.slide.speed : 0);
    },
    bonk,
    land,
    landing,
    get info() {
      return { ...info, cues: { ...info.cues }, running: Boolean(clock?.running), muted: Boolean(clock?.muted) };
    },
  };
}
