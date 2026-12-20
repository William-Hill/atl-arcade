// The compact decals and modeled faces share the same gameplay clock.
// Both portraits use the same performance samples with different amplitudes.
export const EYES = ["open", "half", "closed", "happy"];
export const MOUTHS = ["neutral", "smile", "open"];

export const FACE = {
  blinkMin: 2.2, // s between blinks
  blinkMax: 5.0,
  blink: [
    // [eyes, duration s]: one blink
    ["half", 0.04],
    ["closed", 0.07],
    ["half", 0.05],
  ],
  cheerTime: 1.2, // s of the cheer face after a banked combo
  focusTime: 0.24,
  winceTime: 0.36,
  grinTime: 0.62,
  landSmile: 0.7, // s of the smile after a landing
};

// Normalized MetaHuman Animator samples retimed to one banked combo.
// The jaw peaks first, then the upper lip, then the cheeks on release.
const jawOpen = [0, 0.14, 0.36, 0.65, 0.93, 1, 0.96, 0.86, 0.69, 0.51, 0.36, 0.15, 0.08];
const lipRaise = [0, 0.05, 0.33, 0.62, 0.88, 0.98, 0.99, 0.99, 1, 0.99, 0.96, 0.9, 0.82];
const cheekRaise = [0, 0.01, 0.01, 0.07, 0.13, 0.16, 0.14, 0.16, 0.19, 0.27, 0.4, 0.77, 1];
const lookUp = [1, 0.94, 0.82, 0.39, 0.2, 0.1, 0.08, 0.04, 0.02, 0, 0.07, 0.1, 0.18];

// Bilateral averages from the same MetaHuman take, normalized separately.
// Brows 15-39 (stride 3), lids 47-65 and mouth corners 53-69 (stride 2).
const browDown = [0.04, 0.45, 0.6, 0.63, 0.81, 0.95, 1, 0.5, 0];
const squint = [0.02, 0.05, 0.22, 0.59, 0.8, 1, 0.78, 0.58, 0.18, 0];
const cornerPull = [0.14, 0.34, 0.56, 0.78, 1, 0.74, 0, 0, 0.01];

function sample(curve, remaining, duration = FACE.cheerTime) {
  if (remaining <= 0) return 0;
  const frame = (curve.length - 1) * (1 - remaining / duration);
  const i = Math.min(Math.floor(frame), curve.length - 2);
  return curve[i] + (curve[i + 1] - curve[i]) * (frame - i);
}

// The base face for each clip. Other clips default to a neutral mouth.
const MOODS = {
  idle: { eyes: "open", mouth: "smile" },
  push: { eyes: "open", mouth: "neutral" },
  coast: { eyes: "open", mouth: "smile" },
  ride_back: { eyes: "open", mouth: "smile" },
  carve_left: { eyes: "open", mouth: "smile" },
  carve_right: { eyes: "open", mouth: "smile" },
  jump: { eyes: "open", mouth: "neutral" },
  land: { eyes: "open", mouth: "smile" },
  manual: { eyes: "open", mouth: "neutral" },
  bail: { eyes: "closed", mouth: "open" },
};
const CHEER = { eyes: "happy", mouth: "open" };

export function moodFor(clip) {
  if (!clip) return { eyes: "open", mouth: "neutral" };
  if (clip.startsWith("dance_")) return { eyes: "happy", mouth: "smile" };
  if (clip.startsWith("air_")) return { eyes: "open", mouth: "open" };
  if (clip.startsWith("grind_")) return { eyes: "open", mouth: "neutral" };
  return MOODS[clip] ?? { eyes: "open", mouth: "neutral" };
}

// A small deterministic random source, so that the tests and the playtest
// harness see the same blinks.
function nextRandom(seed) {
  const s = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return { seed: s, value: s / 4294967296 };
}

function blinkGap(seed) {
  const r = nextRandom(seed);
  return { seed: r.seed, gap: FACE.blinkMin + r.value * (FACE.blinkMax - FACE.blinkMin) };
}

export function createFaceState(seed = 1) {
  const r = blinkGap(seed >>> 0);
  return {
    seed: r.seed, untilBlink: r.gap, blinkTime: -1, blink: null,
    cheer: 0, smile: 0, pendingTrick: false, focus: 0, wince: 0, grin: 0,
    intent: 0, squint: 0, cornerPull: 0, jawOpen: 0, lipRaise: 0, cheekRaise: 0, lookUp: 0,
    clip: null, eyes: "open", mouth: "neutral", surf: false,
  };
}

// Starts the cheer face (a banked combo).
export const cheer = (state) => ({ ...state, cheer: FACE.cheerTime, smile: 0, focus: 0, grin: 0 });

function blinkEyes(t) {
  let acc = 0;
  for (const [eyes, d] of FACE.blink) {
    acc += d;
    if (t < acc) return eyes;
  }
  return null;
}

const BLINK_LENGTH = FACE.blink.reduce((n, [, d]) => n + d, 0);

// One frame. `clip` is the body clip that plays now.
export function stepFace(prev, clip, dt, pendingTrick = false, beat = 0) {
  if (dt <= 0) return prev;
  const entered = clip !== prev.clip;
  const prepare = (pendingTrick && !prev.pendingTrick) || (entered && clip === "jump");
  const rough = clip === "land_stumble" || clip === "land_hard" || clip === "bonk";
  const landed = entered && clip === "land";
  const trick = entered && (clip?.startsWith("dance_") || clip?.startsWith("air_") ||
    clip?.startsWith("grind_") || clip?.startsWith("manual"));
  const impact = landed || rough || clip === "bail";
  const next = { ...prev, clip, pendingTrick };
  // The brow follows a pending input into its trick, then releases at contact.
  next.focus = Math.max(0, prev.focus - dt);
  if (prepare) next.focus = FACE.focusTime;
  if (impact) next.focus = 0;

  // Only a completed cheer leaves a grin. A new effort replaces it.
  if (impact || prepare || trick) {
    next.cheer = 0;
    next.grin = 0;
    next.smile = landed ? FACE.landSmile : 0;
  } else {
    next.cheer = Math.max(0, prev.cheer - dt);
    next.grin = prev.cheer > 0 && next.cheer === 0 ? FACE.grinTime : Math.max(0, prev.grin - dt);
    next.smile = Math.max(0, prev.smile - dt);
  }
  next.wince = rough ? (entered ? FACE.winceTime : Math.max(0, prev.wince - dt)) : 0;
  next.intent = sample(browDown, next.focus, FACE.focusTime);
  next.squint = sample(squint, next.wince, FACE.winceTime);
  next.cornerPull = sample(cornerPull, next.grin, FACE.grinTime);
  next.jawOpen = sample(jawOpen, next.cheer);
  next.lipRaise = sample(lipRaise, next.cheer);
  next.cheekRaise = sample(cheekRaise, next.cheer);
  next.lookUp = sample(lookUp, next.cheer);

  let face = moodFor(clip);
  // Anticipate the lift slightly so the eased jaw opens at the crest.
  // The cheeks stay up a little longer as the chin drops.
  next.surf = clip === "dance_swagsurf" && !next.cheer;
  if (next.surf) {
    const rise = Math.PI * (beat - 0.73);
    next.jawOpen = 0.46 * (1 + Math.cos(rise));
    next.lipRaise = 0.5 + 0.48 * Math.cos(rise - 0.16);
    next.cheekRaise = 0.5 + 0.5 * Math.cos(rise - 0.42);
    next.lookUp = 0.5 + 0.5 * Math.cos(rise + 0.6);
    face = CHEER;
  }
  if ((next.smile > 0 || next.grin > 0) && face.mouth === "neutral") face = { ...face, mouth: "smile" };
  if (next.cheer > 0) face = CHEER;

  // Finish a blink already in progress even if the mouth begins a cheer.
  // A wince counts as a blink, avoiding a second closure on release.
  if (rough && entered && next.blinkTime < 0) {
    const r = blinkGap(next.seed);
    next.seed = r.seed;
    next.untilBlink = r.gap;
  }
  if (next.blinkTime >= 0) {
    next.blinkTime += dt;
    if (next.blinkTime >= BLINK_LENGTH) {
      next.blinkTime = -1;
      const r = blinkGap(next.seed);
      next.seed = r.seed;
      next.untilBlink = r.gap;
    }
  } else {
    next.untilBlink -= dt;
    if (next.untilBlink <= 0 && face.eyes === "open" && !next.focus && !next.smile) next.blinkTime = 0;
  }
  next.blink = clip !== "bail" && next.blinkTime >= 0 ? blinkEyes(next.blinkTime) : null;
  next.eyes = face.eyes === "open" ? next.blink ?? "open" : face.eyes;
  next.mouth = face.mouth;
  return next;
}
