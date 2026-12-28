// The skater orchestrator: rolling and air from the controller, rails from
// the grind system. Pure. `stepSkater` is what the game loop and the tests
// call. Stats count snaps, exits, and falls for the playtest metrics.

import { GRIND, SKATE, STYLE, dancesFor, styleDuration } from "./constants.js";
import { FLAT_GROUND, createSkateState, stepSkate } from "./controller.js";
import { findSnap, prepareGrindables, startGrind, stepGrind } from "./grind.js";
import { airTurn, manualSkate, stepTricks, trickInput, trickOptions, trickStance } from "./trick-step.js";

export function createSkater(level, { position, yaw } = {}) {
  const spawn = level?.spawn ?? { position: [0, 0, 0], yaw: 0 };
  const state = createSkateState({ position: position ?? spawn.position, yaw: yaw ?? spawn.yaw });
  return {
    ...state,
    grind: null,
    grindCooldown: 0,
    grindHeld: false,
    grindBuffer: 0, // s left on a buffered grind press
    bonkCatch: null, // { speed, left }: the speed before a bonk, for a ledge catch (#262)
    justSnapped: false,
    justFell: false,
    justExited: false,
    exitReason: null,
    style: null, // { id, name, time, duration, points, anim }
    styleHeld: [false, false],
    styleCount: [0, 0],
    backward: false, // the skater rides backward (ATL style). The travel does not change.
    switchHeld: false,
    justStyled: null, // the move that just completed
    // Trick input (#327, docs/gdd/trick-input.md). Set when skaterEnv.tricks is on.
    time: 0, // s on the sim clock; the input sends lastDirAt and dirHist on this clock
    airYaw: 0, // rad: the signed sum of the yaw change in this air, with no wrap (#339)
    trick: null, // { kind, id, name, clip, dir, held }: the trick in progress
    grab: null, // the grab of this air
    manual: null, // { balance, side, meters, toe, pressT, capped, link }
    landing: null, // the touchdown result of this tick (trick-step.js)
    stats: { snaps: 0, falls: 0, exits: 0, grindTime: 0, styles: 0, respawns: 0, bonks: 0, slides: 0 },
  };
}

// `extra` adds grindables that are not level objects: the benches and the
// curbs of a geodata level (src/level/ground.js createLevelEnv()).
export function createSkaterEnv(level, extra = []) {
  return { grindables: [...(level ? prepareGrindables(level) : []), ...extra], styleMultiplier: level?.styleMultiplier ?? 1 };
}

// The sim context of one-button mode (src/input/one-button.js, GDD R12.1):
// { state: "ground" | "air" | "grind" | "manual", railInRange, skater }.
// `railInRange` is true when a grind press now would snap. A manual counts:
// a rail that comes in range during a TRICK hold takes the input (R8). The rail search
// runs only with `rail` true (TRICK is down or was down), so a frame with no
// TRICK press costs nothing.
export function oneButtonContext(s, skaterEnv = { grindables: [] }, { rail = true, k = GRIND } = {}) {
  const state = s.state === "grind" ? "grind" : s.state === "air" ? "air" : s.manual ? "manual" : "ground";
  const grindables = skaterEnv.grindables ?? [];
  const searchable = rail && state !== "grind" && (s.grindCooldown ?? 0) <= 0 && grindables.length > 0;
  // The ledge catch (#262): just after a bonk the sim snaps at a wider angle, so the context does too.
  const railInRange = searchable && Boolean(findSnap(grindables, s, k) || (s.bonkCatch && findSnap(grindables, s, { ...k, minAlongDot: k.catchAlongDot })));
  return { state, railInRange, skater: skaterEnv.skater };
}

// The constants with a body's skate constants, made once per body (not on
// every tick).
const bodyKs = new WeakMap();
function bodyK(kIn, skate) {
  const cached = bodyKs.get(skate);
  if (cached && cached.grind === kIn.grind) return cached;
  const k = { ...kIn, skate };
  bodyKs.set(skate, k);
  return k;
}

export function stepSkater(prev, input = {}, dt, env = FLAT_GROUND, skaterEnv = { grindables: [] }, kIn = { skate: SKATE, grind: GRIND }) {
  // skaterEnv.skate: the skate constants of this skater's body (body.js).
  const k0 = skaterEnv.skate ? bodyK(kIn, skaterEnv.skate) : kIn;
  const grindables = skaterEnv.grindables ?? [];
  // The trick input rules (#327) are on with skaterEnv.tricks (true or
  // { oneButton, k }). Off, the old rules play (a press starts the next dance
  // of a list), so the game does not change before the input sends `dirHist`.
  const T = trickOptions(skaterEnv.tricks);
  // In a manual: push and brake are off, and the roll friction is lower (R8).
  const k = T && prev.manual ? { ...k0, skate: manualSkate(k0.skate, T.k) } : k0;
  const ctlInput = T ? trickInput(prev, input) : input;
  const wantsGrind = Boolean(input.grind);
  const grindEdge = wantsGrind && !prev.grindHeld;
  const stats = { ...prev.stats };
  let s;

  if (prev.state === "grind") {
    const jumpEdge = Boolean(input.jump) && !prev.jumpHeld;
    s = stepGrind(prev, { steer: input.steer, jump: jumpEdge }, dt, grindables, k.grind, k.skate);
    s.jumpHeld = Boolean(input.jump);
    s.jumpBuffer = 0;
    s.grindBuffer = 0;
    s.tick = prev.tick + 1;
    stats.grindTime += dt;
    if (s.justFell) stats.falls += 1;
    if (s.justExited) stats.exits += 1;
  } else {
    s = stepSkate(prev, ctlInput, dt, env, k.skate);
    if (s.respawned) stats.respawns += 1;
    // Wall contacts (#261): a bonk stops the skater, a slide does not.
    if (s.bonked) stats.bonks = (stats.bonks ?? 0) + 1;
    if (s.wallSlide) stats.slides = (stats.slides ?? 0) + 1;
    if (s.glanced) stats.glances = (stats.glances ?? 0) + 1;
    s.grindCooldown = Math.max(0, (prev.grindCooldown ?? 0) - dt);
    s.justSnapped = false;
    s.justFell = false;
    s.justExited = false;
    s.exitReason = null;
    s.endedGrind = null;
    const lean = input.steer ? Math.sign(input.steer) : stats.snaps % 2 === 0 ? 1 : -1;
    // Input buffer: a grind tap stays live for GRIND.buffer s, so a tap just
    // before the rail comes in range still snaps.
    s.grindBuffer = grindEdge ? k.grind.buffer : Math.max(0, (prev.grindBuffer ?? 0) - dt);
    // Ledge catch (#262): a bonk, and a head-on glance off a prop (a bench,
    // #692), keeps the speed from before the hit for
    // catchWindow s. A grind in that window snaps at a wider angle with that
    // speed, so a ledge hit does not end in a slow grind that tips over.
    let caught = prev.bonkCatch && prev.bonkCatch.left > dt ? { ...prev.bonkCatch, left: prev.bonkCatch.left - dt } : null;
    const before = prev.state === "air" ? Math.hypot(prev.velocity[0], prev.velocity[2]) : Math.abs(prev.speed);
    if ((s.bonked || s.glanced) && before > (caught?.speed ?? 0)) caught = { speed: before, left: k.grind.catchWindow };
    s.bonkCatch = caught;
    if ((wantsGrind || s.grindBuffer > 0) && s.grindCooldown <= 0 && grindables.length) {
      let snap = findSnap(grindables, s, k.grind);
      if (!snap && caught) snap = findSnap(grindables, s, { ...k.grind, minAlongDot: k.grind.catchAlongDot });
      if (snap) {
        s = startGrind(caught ? { ...s, speed: Math.max(Math.abs(s.speed), caught.speed) } : s, snap, lean, k.grind);
        if (T) s.grind.stance = trickStance(prev, input, dt, T);
        s.bonked = false;
        // The rail wins on a tick with a jump press and a snap (GDD R12):
        // the skater is on the rail with no air, so the tick has no jump
        // event (#479).
        s.justJumped = false;
        s.bonkCatch = null;
        s.grindBuffer = 0;
        s.jumpBuffer = 0;
        s.tick = prev.tick + 1;
        stats.snaps += 1;
      }
    }
  }
  s.grindHeld = wantsGrind;
  // The grind steps copy the previous state, so set the push and brake flags here too.
  s.pushing = s.state === "rolling" && Boolean(ctlInput.push);
  s.braking = s.state === "rolling" && Boolean(ctlInput.brake);
  s.airYaw = airTurn(prev, s, ctlInput, dt, k.skate);
  s.time = (prev.time ?? 0) + dt; // the sim clock (s); the compares use a 1e-6 slack

  // Switch: a press on the ground turns the skater to ride backward or
  // forward again. A fall or a respawn resets the skater to forward.
  const wantsSwitch = Boolean(input.switch);
  s.backward = Boolean(prev.backward);
  if (wantsSwitch && !prev.switchHeld && s.state === "rolling") s.backward = !s.backward;
  if (s.justFell || s.respawned) s.backward = false;
  s.switchHeld = wantsSwitch;
  s.stats = stats;

  // The trick input rules: grabs, stances, manual, landings, dance slots.
  if (T) return stepTricks(prev, s, input, dt, stats, skaterEnv, T, k.grind);

  // Style moves: a button press starts the next dance in that button's list,
  // while rolling at speed. A dance runs for its beats, and a held button
  // repeats the same dance. A dance stops when the skater leaves the ground.
  const held = [Boolean(input.style1), Boolean(input.style2)];
  s.justStyled = null;
  const counts = prev.styleCount ? [...prev.styleCount] : [0, 0];
  let style = prev.style ? { ...prev.style } : null;
  let repeat = null;
  if (style && s.state !== "rolling") style = null;
  if (style) {
    style.time += dt;
    if (style.time >= style.duration) {
      s.justStyled = { id: style.id, name: style.name, points: style.points };
      stats.styles += 1;
      if (held[style.button]) repeat = style;
      style = null;
    }
  }
  if (!style && s.state === "rolling" && s.speed >= STYLE.minSpeed) {
    if (repeat) {
      style = { ...repeat, time: 0 };
    } else {
      const index = held.findIndex((h, i) => h && !prev.styleHeld[i]);
      const m = STYLE.moves[index];
      if (m) {
        const dances = dancesFor(m, skaterEnv.skater);
        const dance = dances[counts[index] % dances.length];
        counts[index] += 1;
        style = { id: m.id, button: index, name: dance.name, clip: dance.clip, time: 0, duration: styleDuration(dance, skaterEnv.bpm), points: dance.points, anim: m.anim };
      }
    }
  }
  // A new press that starts no dance (#264): the HUD says why. `refused` is
  // { reason, seq }; seq counts the refusals, so a refusal on any tick of a
  // frame with many ticks still shows. A press while a dance runs is not a
  // refusal (the dance goes on).
  s.refused = prev.refused ?? null;
  if (!style && !repeat && !prev.style) {
    const pressed = held.some((h, i) => h && !prev.styleHeld?.[i]);
    const reason = !pressed ? null : s.state === "air" ? "air" : s.state === "grind" ? "grind" : s.state === "rolling" && s.speed < STYLE.minSpeed ? "slow" : null;
    if (reason) s.refused = { reason, seq: (prev.refused?.seq ?? 0) + 1 };
  }
  s.styleCount = counts;
  s.style = style;
  s.styleHeld = held;

  return s;
}

export function runSkaterScript(initial, script, { dt = 1 / 60, env = FLAT_GROUND, skaterEnv, trace = false } = {}) {
  let s = initial;
  const states = [];
  for (const entry of script) {
    for (let i = 0; i < entry.frames; i += 1) {
      s = stepSkater(s, entry.input ?? {}, dt, env, skaterEnv);
      if (trace) states.push(s);
    }
  }
  return trace ? { state: s, states } : { state: s };
}
