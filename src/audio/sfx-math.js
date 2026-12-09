// Game-feel sounds (#105): the pure part. The sounds are synthesized in
// sfx.js (no sample files), so they need no license and no provenance.json.
//
// Each function gives the parameters of one sound from the game state:
// the gain (0..1), the pitch in Hz, the length in s, and the noise part.
// Real skaters must review the sounds and the tuning (AGENTS.md).

export const SFX = {
  // The bonk: a low body thud with a short knock. Louder for a faster hit.
  bonk: { gain: [0.28, 0.6], freq: [120, 85], length: 0.22, knock: 0.2, cooldown: 0.12 },
  // The landing: a wheel clack on a small drop, a deep thud on a big one.
  // `fullHeight` is the fall height (m) of the loudest, lowest landing.
  land: { gain: [0.1, 0.55], freq: [240, 70], length: [0.07, 0.26], noise: [0.35, 0.18], fullHeight: 2.2, minHeight: 0.04 },
  // Landing reads (#481, src/render/effects/landing-read.js): each kind has
  // its own shape, so a player can tell them apart with no picture.
  // - clean: two bright wheel clacks `gap` s apart (the front and the rear
  //   wheels) on the thud of the fall height at `thud` of its level. The
  //   clacks lead: the band-pass keeps a small part of the noise, so their
  //   `gain` is high.
  // - hard: one low, long thud with a dull whump of noise and no clack.
  //   `minLevel` is the least level 0..1 of a hard landing (a stumble from
  //   a small hop is still heavy). `fromHeight` is the free fall (m) at
  //   the hard landing speed of 7 m/s, for a call with only a height.
  // - bail: no hit. A noise band and a soft tone that both fall for
  //   `length` s (the wheels skid out). The touchdown of a bail is a soft,
  //   dull thud.
  clean: { gap: 0.06, band: [2600, 3300], gain: [0.45, 0.8], second: 0.8, tick: 0.035, thud: 0.5 },
  hard: { fromHeight: 1.225, minLevel: 0.6, freq: 0.8, length: 1.35, band: 420, noise: 0.9, noiseLength: 0.2 },
  bail: { length: 0.34, band: [2200, 450], noise: 0.7, tone: [392, 196], toneGain: 0.16, thud: { freq: 110, gain: 0.16, length: 0.14 } },
  // The scrape: band-passed noise while the skater slides on a wall.
  scrape: { gain: [0.06, 0.2], band: [1500, 3200], minSpeed: 1, fullSpeed: 11, attack: 0.03, release: 0.08 },
};

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const lerp = (a, b, t) => a + (b - a) * t;

// Pure: the bonk sound for a strength 0..1 (feel.js feelTriggers().bonk).
export function bonkVoice(strength, k = SFX) {
  const t = clamp01(strength);
  if (t <= 0) return null;
  const B = k.bonk;
  return { gain: lerp(B.gain[0], B.gain[1], t), freq: lerp(B.freq[0], B.freq[1], t), length: B.length, knock: B.knock * t };
}

// Pure: the landing sound for a fall height (m). A higher fall is louder,
// lower and longer, with less of the bright wheel noise. A landing from
// almost no height (a step down) is silent.
export function landVoice(height, k = SFX) {
  const L = k.land;
  if (!(height >= L.minHeight)) return null;
  // A square-root curve: a small drop is audible, a big one is not too loud.
  const t = Math.sqrt(clamp01(height / L.fullHeight));
  return { gain: lerp(L.gain[0], L.gain[1], t), freq: lerp(L.freq[0], L.freq[1], t), length: lerp(L.length[0], L.length[1], t), noise: lerp(L.noise[0], L.noise[1], t) };
}

// Pure: the sound of a landing read (landing-read.js landingRead()), as a
// list of parts for sfx.js. Returns null (silent) or { kind, phase, parts }.
// A part is a tone { type: "tone", at, freq, endFreq, gain, length } or a
// band of noise { type: "noise", at, band, endBand, q, gain, length }; `at`
// is the start in s after the event.
export function landingCue(read, k = SFX) {
  if (!read) return null;
  const cue = (parts) => ({ kind: read.kind, phase: read.phase, parts });
  if (read.kind === "bail") {
    const B = k.bail;
    if (read.phase === "touchdown") return cue([{ type: "tone", at: 0, freq: B.thud.freq, endFreq: B.thud.freq * 0.5, gain: B.thud.gain, length: B.thud.length }]);
    return cue([
      { type: "noise", at: 0, band: B.band[0], endBand: B.band[1], q: 3, gain: B.noise, length: B.length },
      { type: "tone", at: 0, freq: B.tone[0], endFreq: B.tone[1], gain: B.toneGain, length: B.length },
    ]);
  }
  if (read.kind === "hard") {
    const H = k.hard;
    const L = k.land;
    const t = Math.max(H.minLevel, Math.sqrt(clamp01(read.height / L.fullHeight)));
    const gain = lerp(L.gain[0], L.gain[1], t);
    const freq = lerp(L.freq[0], L.freq[1], t) * H.freq;
    const length = lerp(L.length[0], L.length[1], t) * H.length;
    return cue([
      { type: "tone", at: 0, freq, endFreq: Math.max(30, freq * 0.35), gain, length },
      { type: "noise", at: 0, band: H.band, endBand: H.band * 0.6, q: 0.8, gain: gain * H.noise, length: H.noiseLength },
    ]);
  }
  const v = landVoice(read.height, k);
  if (!v) return null;
  const C = k.clean;
  const tick = lerp(C.gain[0], C.gain[1], Math.sqrt(clamp01(read.height / k.land.fullHeight)));
  return cue([
    { type: "tone", at: 0, freq: v.freq, endFreq: Math.max(30, v.freq * 0.35), gain: v.gain * C.thud, length: v.length },
    { type: "noise", at: 0, band: C.band[0], endBand: C.band[0], q: 1.2, gain: tick, length: C.tick },
    { type: "noise", at: C.gap, band: C.band[1], endBand: C.band[1], q: 1.2, gain: tick * C.second, length: C.tick },
  ]);
}

// Pure: the scrape level for a slide at `speed` m/s, or 0 for no slide.
// Returns { gain, band } (band: the center of the band-pass in Hz).
export function scrapeLevel(sliding, speed, k = SFX) {
  const S = k.scrape;
  const v = Math.abs(speed ?? 0);
  if (!sliding || v < S.minSpeed) return { gain: 0, band: S.band[0] };
  const t = clamp01((v - S.minSpeed) / (S.fullSpeed - S.minSpeed));
  return { gain: lerp(S.gain[0], S.gain[1], t), band: lerp(S.band[0], S.band[1], t) };
}
