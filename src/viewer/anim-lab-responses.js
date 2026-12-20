import * as THREE from "three";
import { BEAT, SKATE } from "../sim/skate/constants.js";
import { createSkateState, stepSkate } from "../sim/skate/controller.js";

// The response sheet of the animation lab (#107): the wall slide, the
// glance, the bonk, the hard landing, the bail and the missed GRIND press,
// each with its response clip (scripts/assets/response-clips.mjs).
// The pure sim (stepSkate) drives the skater on the greybox level where it
// can: the wall slide and the bonk at the north building, the glance at a
// post, and the landings. The stumble, the bail and the missed GRIND press
// use the sim state with the flag of the event added, because the
// controller alone does not make them.

const DT = 1 / 60;
const UP = [0, 1, 0];
// The post of the glance tiles: a solid circle as a street prop (#692).
const POST = { dx: 5, r: 0.45, height: 2.2 };

export function createResponseSheet({ view, scene, sample, spot, fmtWeights }) {
  const ground = (x, z) => sample(x, z)?.height ?? 0;
  const env = { sampleGround: (x, z, y) => sample(x, z, y) };
  const post = new THREE.Mesh(new THREE.CylinderGeometry(POST.r, POST.r, POST.height, 16), new THREE.MeshStandardMaterial({ color: 0x4e7d4a, roughness: 0.8 }));
  post.position.set(spot.x + POST.dx, ground(spot.x, spot.z) + POST.height / 2, spot.z);
  post.visible = false;
  scene.add(post);
  const postEnv = {
    sampleGround(x, z, y) {
      if (Math.hypot(x - post.position.x, z - post.position.z) <= POST.r) return { height: ground(spot.x, spot.z) + POST.height, normal: UP, id: "prop:tree_round", glance: true };
      return sample(x, z, y);
    },
  };

  let s = null;
  // The beat clock of the frames (s), or null for the clock of the view.
  // The coast plays in phase with it, so two tiles with the same clock have
  // the same body pose.
  let beat = null;
  // The skater at a place with a speed along its heading.
  function start({ x, z, yaw, speed = 0, up = 0 }) {
    s = createSkateState({ position: [x, ground(x, z) + up, z], yaw });
    s.speed = speed;
    s.velocity = [Math.cos(yaw) * speed, 0, -Math.sin(yaw) * speed];
    if (up > 0) {
      s.state = "air";
      s.airFrom = "jump";
    }
    view.respawn(s);
  }
  // One sim tick and one view frame. `extra` adds the flags that the
  // controller alone does not set.
  function tick(input = {}, e = env, extra = null) {
    s = stepSkate(s, input, DT, e);
    if (beat !== null) beat += DT;
    view.sync(extra ? { ...s, ...extra } : s, DT, beat === null ? null : { time: beat, bpm: BEAT.bpm });
    return s;
  }
  // Steps until `test(state)` is true, 240 ticks at most. Returns the ticks.
  function until(test, input = {}, e = env, extra = null) {
    for (let i = 1; i <= 240; i += 1) if (test(tick(input, e, extra))) return i;
    throw new Error("the event did not come in 240 ticks");
  }
  const steps = (n, input = {}, e = env) => {
    for (let i = 0; i < n; i += 1) tick(input, e);
  };
  const info = (extra = {}) => ({ text: `${view.clip} | ${fmtWeights(view.weights)}`, clip: view.clip, weights: view.weights, speed: s.speed, ...extra });
  // The camera in front of the skater, or at her side.
  const front = (dist = 4.6) => () => [Math.cos(s.yaw) * dist, 0.35, -Math.sin(s.yaw) * dist];
  const side = (dist = 4.6) => () => [Math.sin(s.yaw) * dist, 0.25, Math.cos(s.yaw) * dist];
  const sec = (frames) => `+${(frames * DT).toFixed(2)} s`;

  // --- Row 1: the wall slide and the glance ------------------------------
  // The face of building-north is at z = -10. East with the wall on the
  // left, west with the wall on the right. The steer holds into the wall.
  const slideTile = (label, yaw, steer, x) => ({
    label,
    cam: front(),
    setup() {
      start({ x, z: -9.2, yaw, speed: 8 });
      const at = until((st) => st.wallSlide, { steer });
      steps(18, { steer });
      return info({ slideAt: at, sliding: s.wallSlide });
    },
  });
  const glanceTile = (dz) => ({
    label: `glance off a post ${sec(9)}`,
    cam: front(),
    setup() {
      start({ x: spot.x, z: spot.z + dz, yaw: 0, speed: 8 });
      const yaw0 = s.yaw;
      until((st) => st.glanced, {}, postEnv);
      const turn = s.yaw - yaw0;
      steps(9, {}, postEnv);
      return info({ turn });
    },
  });
  const rowSlide = [
    {
      label: "coast (no contact)",
      cam: front(),
      setup() {
        start({ x: -14, z: -8, yaw: 0, speed: 8 });
        steps(40);
        return info();
      },
    },
    slideTile("wall slide, the wall on her left", 0.1, 1, -14),
    slideTile("wall slide, the wall on her right", Math.PI - 0.1, -1, 14),
    glanceTile(0.12),
    glanceTile(-0.12),
  ];

  // --- Row 2: the bonk -----------------------------------------------------
  const bonkTile = (label, speed, z, after) => ({
    label: `${label} ${sec(after)}`,
    cam: side(),
    setup() {
      start({ x: 0, z, yaw: Math.PI / 2, speed });
      let before = 0;
      until((st) => {
        if (!st.bonked) before = Math.abs(st.speed);
        return st.bonked;
      });
      steps(after);
      return info({ before });
    },
  });
  const rowBonk = [
    bonkTile("bonk at 6 m/s", 6, -8, 3),
    bonkTile("bonk at 6 m/s", 6, -8, 10),
    bonkTile("bonk at 6 m/s", 6, -8, 22),
    bonkTile("bonk at 2.5 m/s", 2.5, -9.2, 6),
    bonkTile("bonk at 1 m/s", 1, -9.4, 6),
  ];

  // --- Row 3: the landings -------------------------------------------------
  // A hop is a clean landing. A drop of 2.5 m is a hard landing: the fall
  // speed is over the limit of the cosmetic hit stop.
  function land(drop, extra = null) {
    if (drop) start({ x: spot.x, z: spot.z, yaw: 0, speed: 4, up: drop });
    else {
      start({ x: spot.x, z: spot.z, yaw: 0, speed: 4 });
      steps(20);
      tick({ jump: true });
    }
    // The touchdown frame carries `extra` (the stumble result of the sim).
    until((st) => st.justLanded, {}, env, extra);
    return s.landFall;
  }
  // The frames that the landing clip holds on a coast after the touchdown.
  function holdFrames(drop) {
    land(drop);
    const clip = view.clip;
    let n = 0;
    while (view.clip === clip && n < 120) {
      tick();
      n += 1;
    }
    return n;
  }
  const landTile = (label, drop, after, extra = null) => ({
    label: `${label} ${sec(after)}`,
    cam: side(),
    setup() {
      const fall = land(drop, extra);
      steps(after);
      return info({ fall });
    },
  });
  const STUMBLE = { landing: { result: "stumble", airTime: 0.5, airFrom: "jump" } };
  const rowLand = [
    landTile("clean landing (a hop)", 0, 6),
    landTile("hard landing (a 2.5 m drop)", 2.5, 6),
    landTile("clean landing", 0, 21),
    landTile("hard landing", 2.5, 21),
    landTile("stumble landing", 0, 8, STUMBLE),
  ];

  // --- Row 4: the bail and the missed GRIND press -------------------------
  const fall = (i) => ({ ...s, state: "air", airFrom: "fall", airTime: i * DT, position: [s.position[0], ground(spot.x, spot.z) + 0.6 - 0.05 * i, s.position[2]], velocity: [2, -3, 0], tick: s.tick + i });
  const bailTile = (label, after) => ({
    label,
    cam: side(),
    setup() {
      start({ x: spot.x, z: spot.z, yaw: 0, speed: 3 });
      steps(20);
      for (let i = 1; i <= 10; i += 1) view.sync(fall(i), DT);
      s = { ...s, speed: 1, tick: s.tick + 10 };
      for (let i = 1; i <= after; i += 1) view.sync({ ...s, tick: s.tick + i }, DT);
      return info();
    },
  });
  const faceCam = { cam: front(1.7), lookY: 1.3 };
  // `side`: +1 with the rail on her left, -1 on her right, 0 for no miss.
  const missTile = (label, side, after, cam = faceCam) => ({
    label,
    ...cam,
    setup() {
      // To the side of the post of the glance tiles, so the camera sees her.
      start({ x: spot.x, z: spot.z + 3, yaw: 0, speed: 5 });
      beat = 0;
      steps(40);
      // The sim sets grindMissed on one tick (#694).
      tick({}, env, side ? { grindMissed: { id: "lab-rail", side } } : null);
      steps(after - 1);
      beat = null;
      return info({ intent: view.faceIntent, text: `${view.clip} | face intent ${view.faceIntent.toFixed(2)}` });
    },
  });
  const rowBail = [
    bailTile(`bail, touchdown ${sec(12)}`, 12),
    missTile("GRIND press with a rail (no miss)", 0, 6),
    missTile(`missed GRIND press, the face ${sec(6)}`, 1, 6),
    missTile(`missed press, the rail on her left ${sec(10)}`, 1, 10, { cam: front() }),
    missTile(`missed press, the rail on her right ${sec(10)}`, -1, 10, { cam: front() }),
  ];

  return {
    rows() {
      post.visible = true;
      return [rowSlide, rowBonk, rowLand, rowBail];
    },
    done() {
      post.visible = false;
    },
    // The hold of the landing clip (frames) for a hop and for a 2.5 m drop.
    landHold: () => ({ clean: holdFrames(0), hard: holdFrames(2.5), gravity: SKATE.gravity }),
  };
}
