import { AnimationClip, Quaternion, Vector3 } from "three";
import { generatedDance } from "./generated-dance.js";
import { rotate } from "./pose.js";

// The held trick poses of #510: the five grabs of both skaters, and the
// grind and manual stances that a blind judge could not tell apart. Each
// pose is built on the loaded rig from its own limb lengths, so the
// desktop and compact models of Nia and Marcus share one description.
// Axes are the game's: +x forward, +y up, +z the skater's right.
//
// Knees and elbows turn only about their hinge, as the joint gate reads
// it (scripts/blender/joint_gate.py): the hip or the shoulder carries
// the rest of the aim.

const cache = new WeakMap();
const up = new Vector3(0, 1, 0);
const across = new Vector3(0, 0, 1);
const forward = new Vector3(1, 0, 0);
const at = joint => joint.getWorldPosition(new Vector3());
const turnOf = joint => joint.getWorldQuaternion(new Quaternion()).normalize();
const v = (x, y, z) => new Vector3(x, y, z);
const quarter = Math.PI / 2;

// Turn a joint about a world axis through its own origin.
function turn(joint, rotation) {
  const parent = turnOf(joint.parent);
  joint.quaternion.premultiply(parent.clone().invert().multiply(rotation).multiply(parent));
}

// A two-bone limb at rest. `hinge` is the world axis of the middle
// joint and `bend` the way the end moves when it flexes. `straight` is
// how far the joint may open past its rest angle, in radians.
function chain(a, b, c, hinge, bend, straight) {
  const d = at(c).sub(at(b)).normalize();
  const axis = hinge.clone().addScaledVector(d, -hinge.dot(d)).normalize();
  if (axis.clone().cross(d).dot(bend) < 0) axis.negate();
  axis.applyQuaternion(turnOf(a).invert());
  return {
    a, b, c, axis, straight, restA: a.quaternion.clone(), restB: b.quaternion.clone(),
    mid: b.position.clone(), end: c.position.clone(), scale: a.getWorldScale(new Vector3()).x,
  };
}

// The distance from the root to the end of a limb, in world metres,
// with the middle joint flexed by `angle` from rest.
function span(limb, angle) {
  const q = new Quaternion().setFromAxisAngle(limb.axis, angle).multiply(limb.restB);
  return limb.end.clone().applyQuaternion(q).add(limb.mid).length() * limb.scale;
}

// Flex the hinge until the limb has the length of the reach, then swing
// the root joint to the target and roll the middle joint toward the pole.
function solve(limb, target, pole) {
  const { a, b, c } = limb;
  const root = at(a);
  const reach = target.clone().sub(root);
  let low = -limb.straight;
  let high = 2.75;
  const length = Math.min(Math.max(reach.length(), span(limb, high)), span(limb, low));
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (span(limb, mid) > length) low = mid;
    else high = mid;
  }
  a.quaternion.copy(limb.restA);
  b.quaternion.setFromAxisAngle(limb.axis, (low + high) / 2).multiply(limb.restB);
  const aim = reach.normalize();
  turn(a, new Quaternion().setFromUnitVectors(at(c).sub(root).normalize(), aim));
  // Without a pole the root joint keeps its rest twist.
  if (!pole) return at(c);
  const flat = point => point.sub(root).addScaledVector(aim, -point.dot(aim));
  const knee = flat(at(b));
  const guide = flat(root.clone().addScaledVector(aim, length / 2).add(pole));
  if (knee.lengthSq() > 1e-8 && guide.lengthSq() > 1e-8) {
    const angle = Math.atan2(knee.clone().cross(guide).dot(aim), knee.dot(guide));
    turn(a, new Quaternion().setFromAxisAngle(aim, angle));
  }
  return at(c);
}

// The boot turn from bind: yaw about the vertical, then roll about the
// boot's length (onto an edge), then pitch (toe up is positive).
function boot(yaw = 0, roll = 0, pitch = 0) {
  return new Quaternion().setFromAxisAngle(up, yaw)
    .multiply(new Quaternion().setFromAxisAngle(forward, roll))
    .multiply(new Quaternion().setFromAxisAngle(across, pitch));
}

// Place the ankle and give the boot its world turn from bind.
function skate(limb, ankle, pole, turned) {
  solve(limb.leg, ankle, pole);
  limb.foot.quaternion.copy(turnOf(limb.shin).invert());
  if (turned) limb.foot.quaternion.multiply(turned);
  limb.foot.quaternion.multiply(limb.bind);
}

// A point on a boot, given in the bind frame of its ankle (metres:
// x toward the toe, y up, z to the skater's right).
function bootPoint({ foot, bind }, local) {
  return local.clone().applyQuaternion(turnOf(foot).multiply(bind.clone().invert())).add(at(foot));
}

// Bend the arm until the knuckles reach the target. Returns the gap
// that is left, in metres (0 when the hand holds).
function placeHand(limb, target, pole) {
  let wrist = target.clone();
  for (let pass = 0; pass < 5; pass++) {
    limb.hand.quaternion.copy(limb.restHand);
    solve(limb.arm, wrist, pole);
    wrist = target.clone().sub(at(limb.knuckle).sub(at(limb.hand)));
  }
  return at(limb.knuckle).distanceTo(target);
}

// A free arm: the hand goes out along `direction`, at `extend` of the
// arm's length. The shoulder swings without a twist.
function swing(limb, direction, extend, pole = null) {
  limb.hand.quaternion.copy(limb.restHand);
  const length = span(limb.arm, 0) * extend;
  solve(limb.arm, at(limb.upper).addScaledVector(direction.normalize(), length), pole);
}

// A direction given in the frame of the chest, which a free arm follows
// when the back curls or twists.
function chestward(rig, direction) {
  return direction.applyQuaternion(turnOf(rig.chest).multiply(rig.chestRest.clone().invert()));
}

// Each ankle target is relative to its own hip joint, in leg lengths.
function leg(limb, reach, pole, turned) {
  skate(limb, at(limb.thigh).add(reach.multiplyScalar(limb.length)), pole, turned);
}

// Share a bend of the back between its three joints. `fold` curls
// forward, `twist` turns to the skater's left, `side` leans right.
function torso({ spine, mid, chest, neck }, { fold = 0, twist = 0, side = 0, look = 0, axis = across, ahead = forward }) {
  for (const joint of [spine, mid, chest]) {
    rotate(joint, axis, -fold / 3);
    rotate(joint, ahead, side / 3);
    rotate(joint, up, twist / 3);
  }
  rotate(neck, axis, look);
}

function body(rig, pitch, bend) {
  rotate(rig.hips, across, pitch);
  torso(rig, bend);
}

// A slow breath keeps a held pose alive without moving the contacts.
const breath = phase => Math.sin(phase * 2 * Math.PI);

// A grab has a catch, a hold and a release. 0 at both ends of the clip,
// which loops, and 1 through the middle.
function held(phase) {
  const edge = Math.min(phase, 1 - phase) / 0.22;
  const t = Math.min(1, Math.max(0, edge));
  return t * t * (3 - 2 * t);
}

// Close the four fingers about the line of the knuckles. `grip` is 0
// for the open hand and 1 for the full hold. The thumb stays at rest.
const fingers = ["Index", "Middle", "Ring", "Pinky"];
const bends = [0.55, 0.85, 0.5];
function closeHand(limb, grip) {
  if (!limb.fingers || grip <= 0) return;
  // From the little finger to the index on a right hand: a turn about
  // this line brings the fingertips to the palm.
  const hinge = at(limb.fingers[0][0]).sub(at(limb.fingers[3][0])).normalize().multiplyScalar(limb.sign);
  for (const finger of limb.fingers) {
    finger.forEach((joint, i) => rotate(joint, hinge, bends[i] * grip));
  }
}

// Bring a hand and a skate together, as a skater does: first curl the
// spine toward the skate, then pull the skate the rest of the way.
// `grip` is the point on the boot in its bind frame.
function grab(rig, arm, held, grip, { elbow, curl = 0.6, twist = 0, pole, turned, hold = 1 }) {
  const reach = span(arm.arm, 0.35) + arm.palm;
  const target = () => grip.isVector3 ? bootPoint(held, grip) : grip();
  const short = () => at(arm.upper).distanceTo(target()) - reach;
  for (let step = 0; step < 12 && short() > 0; step++) {
    torso(rig, { fold: curl / 12, twist: twist / 12, look: curl / 30 });
  }
  for (let pass = 0; pass < 3 && pole; pass++) {
    const gap = short();
    if (gap <= 0) break;
    const pulled = at(held.foot).add(at(arm.upper).sub(target()).normalize().multiplyScalar(gap + 0.01));
    skate(held, pulled, pole, turned);
  }
  const gap = placeHand(arm, target(), elbow);
  closeHand(arm, hold);
  if (hold === 1 && arm.fingers) {
    rig.curls.push(at(arm.fingers[0][2]).distanceTo(at(arm.hand)) / arm.open);
  }
  if (hold === 1) return rig.gaps.push(gap);
  // Before the catch and after the release the hand is off the skate,
  // back along the line to its shoulder.
  const off = at(arm.upper).sub(target()).normalize().multiplyScalar(0.10 * (1 - hold));
  placeHand(arm, target().add(off), elbow);
}

const air = {
  // Both knees tuck. The right hand crosses the body to the outside of
  // the left skate. The left arm goes back and up.
  air_mute(rig, phase) {
    const [left, right] = rig.limbs;
    const b = breath(phase);
    const hold = held(phase);
    const loose = 0.05 * (1 - hold);
    body(rig, -0.26, { fold: 0.45, twist: 0.24, look: 0.34 });
    const pole = v(0.7, 0.6, 0);
    leg(left, v(0.28, -0.22 + 0.01 * b, 0.02), pole);
    leg(right, v(0.22, -0.30 - loose + 0.01 * b, 0.02), v(0.7, 0.6, 0.12));
    grab(rig, right, left, v(0.09, 0.0, -left.half), { elbow: v(0.1, 0.2, 0.6), twist: 0.4, pole, hold });
    swing(left, chestward(rig, v(-0.12, 0.55 + 0.04 * b, -0.82)), 0.93);
  },
  // The left skate comes up behind and the right hand takes it behind
  // the back. The right knee tucks forward and the back arches.
  air_japan(rig, phase) {
    const [left, right] = rig.limbs;
    const b = breath(phase);
    const hold = held(phase);
    const loose = 0.05 * (1 - hold);
    body(rig, 0.26, { fold: -0.36 + loose, twist: -0.66, look: -0.10 });
    const pole = v(0.25, -1, -0.05);
    const turned = boot(0, 0.15, -1.75);
    leg(left, v(-0.34, -0.17 - loose + 0.01 * b, 0.10), pole, turned);
    leg(right, v(0.34, -0.34 - loose, 0.0), v(0.6, 0.7, 0.1));
    grab(rig, right, left, v(0.10, 0.05, left.half * 0.8), { elbow: null, curl: -0.18, twist: -0.3, pole, turned, hold });
    swing(left, chestward(rig, v(0.55, 0.62 + 0.04 * b, -0.56)), 0.93);
  },
  // The left knee tucks to the chest and the left hand holds that
  // skate. The right leg kicks out straight. The right arm goes up.
  air_liukang(rig, phase) {
    const [left, right] = rig.limbs;
    const b = breath(phase);
    const hold = held(phase);
    const loose = 0.05 * (1 - hold);
    body(rig, -0.10, { fold: 0.28 - 2 * loose, twist: -0.18, look: 0.16 });
    const pole = v(0.7, 0.6, -0.08);
    leg(left, v(0.26, -0.28 - loose + 0.01 * b, -0.04), pole);
    leg(right, v(0.86 - 2 * loose, -0.52 - 2 * loose, 0.10), v(0.2, 1, 0), boot(0, 0, 0.45));
    grab(rig, left, left, v(0.06, 0.0, -left.half), { elbow: v(-0.5, 0.1, -0.6), twist: -0.25, pole, hold });
    swing(right, chestward(rig, v(0.02, 0.78 + 0.04 * b, 0.62)), 0.93);
  },
  // Both knees pull up to the chest and both hands hold the shins
  // below the knee pads.
  air_tuckknee(rig, phase) {
    const b = breath(phase);
    const hold = held(phase);
    const loose = 0.05 * (1 - hold);
    body(rig, -0.10, { fold: 0.56 - 2 * loose, look: 0.34 });
    for (const limb of rig.limbs) {
      leg(limb, v(0.22, -0.12 - 2 * loose + 0.01 * b, limb.sign * 0.02), v(0.6, 0.8, limb.sign * 0.03));
    }
    for (const limb of rig.limbs) {
      const shin = () => at(limb.shin).lerp(at(limb.foot), 0.5).add(v(0.05, 0.02, limb.sign * 0.05));
      grab(rig, limb, limb, shin, { elbow: v(-0.4, -0.2, limb.sign * 0.7), hold });
    }
  },
};

// Lower and turn the pelvis, then lean the spine about the body's own
// side axis so the head stays over the skates.
function crouch(rig, { drop, yaw = 0, lean = 0, x = 0, z = 0, twist = 0, side = 0 }) {
  const { hips, height, limbs } = rig;
  hips.position.copy(hips.parent.worldToLocal(v(x, height - drop * limbs[0].length, z)));
  rotate(hips, up, yaw);
  rig.yaw = yaw;
  torso(rig, {
    fold: lean, twist, side, look: -lean * 0.6,
    axis: across.clone().applyAxisAngle(up, yaw), ahead: forward.clone().applyAxisAngle(up, yaw),
  });
}

// The knee points between the pelvis and the boot, so the hip and the
// ankle share a turned-out skate.
function kneeFor(rig, yaw, share = 0.55) {
  return forward.clone().applyAxisAngle(up, rig.yaw + (yaw - rig.yaw) * share);
}

// Put the plate of a skate (between the trucks) over a point of the
// rail line. The ankle sits behind the plate center along the boot.
function plant(rig, limb, x, z, { yaw = 0, roll = 0, pitch = 0, lift = 0, share } = {}) {
  const heel = limb.plate;
  const ankle = v(x - heel * Math.cos(yaw), limb.floor + lift + limb.settle, z + heel * Math.sin(yaw));
  skate(limb, ankle, kneeFor(rig, yaw, share), boot(yaw, roll, pitch));
}

// Balance a skate on one axle. The contact patch of that wheel pair
// stays at (x, z) on the ground while the boot pitches about it.
function wheelie(limb, x, z, pitch, axle) {
  const radius = limb.wheel;
  const arm = v(-axle, limb.floor - radius, 0).applyAxisAngle(across, pitch);
  skate(limb, v(x, radius + limb.settle, z).add(arm), forward, boot(0, 0, pitch));
}

// Small balance corrections through the loop. The skates do not move.
const sway = (phase, turns = 2) => Math.sin(phase * turns * 2 * Math.PI);

const grinds = {
  // The body turns 90 degrees to the rail. Both skates sit across it
  // with low knees, and the arms point along the rail.
  grind_frontside(rig, phase) {
    const [left, right] = rig.limbs;
    const s = sway(phase);
    crouch(rig, { drop: 0.30 + 0.008 * s, yaw: quarter, lean: 0.36, z: 0.13 });
    plant(rig, left, -0.25, 0, { yaw: quarter + 0.2 });
    plant(rig, right, 0.25, 0, { yaw: quarter - 0.2 });
    swing(left, v(-1, -0.22 + 0.05 * s, -0.25), 0.9);
    swing(right, v(1, -0.22 - 0.05 * s, -0.25), 0.9);
  },
};

const nia = {
  ...air,
  ...grinds,
  // The left skate sits across the rail under the hips, on its plate.
  // The right skate lifts up behind the hip.
  grind_makio(rig, phase) {
    const [left, right] = rig.limbs;
    const s = sway(phase);
    crouch(rig, { drop: 0.20 + 0.008 * s, yaw: 0.9, lean: 0.30, x: -0.02, z: 0.06, twist: -0.2 });
    plant(rig, left, 0, 0, { yaw: quarter });
    leg(right, v(-0.30, -0.22 + 0.01 * s, 0.10), v(0.5, -1, 0.2), boot(0.7, 0, -1.5));
    swing(left, v(0.5, -0.20 + 0.05 * s, -0.85), 0.88);
    swing(right, v(0.2, -0.15 - 0.05 * s, 1), 0.88);
  },
  // A T: the left skate runs along the rail on its inside edge and the
  // right skate sits across it behind. Open a little to the travel, low.
  grind_royale(rig, phase) {
    const [left, right] = rig.limbs;
    const s = sway(phase);
    crouch(rig, { drop: 0.34 + 0.008 * s, yaw: -0.3, lean: 0.42, x: -0.02, twist: 0.2 });
    plant(rig, left, 0.24, 0, { roll: 0.36, lift: 0.01 });
    plant(rig, right, -0.20, 0, { yaw: -quarter });
    swing(left, v(0.55, -0.35 + 0.05 * s, -0.8), 0.85);
    swing(right, v(0.35, -0.35 - 0.05 * s, 0.9), 0.85);
  },
  // The left skate sits across the rail in front. The right skate
  // trails along the rail, rolled onto its edge.
  grind_soul(rig, phase) {
    const [left, right] = rig.limbs;
    const s = sway(phase);
    crouch(rig, { drop: 0.21 + 0.008 * s, yaw: 0.5, lean: 0.26, x: -0.09, twist: -0.25 });
    plant(rig, left, 0.24, 0, { yaw: quarter });
    plant(rig, right, -0.14, 0, { roll: -0.42, lift: 0.012 });
    swing(left, v(0.75, -0.08 + 0.05 * s, -0.65), 0.88);
    swing(right, v(-0.22, -0.15 - 0.05 * s, 1), 0.88);
  },
  // The right skate carries the weight on its rear wheels. The left
  // skate reaches out in front with the toe up. The body leans back.
  manual(rig, phase) {
    const [left, right] = rig.limbs;
    const s = sway(phase, 1);
    crouch(rig, { drop: 0.20 + 0.006 * s, lean: -0.16, x: -0.16 });
    wheelie(right, -0.08, right.stance, 0.30 + 0.02 * s, right.rear);
    wheelie(left, 0.34, left.stance, 0.50 - 0.02 * s, left.rear);
    swing(left, v(0.8, -0.30 + 0.04 * s, -0.55), 0.85);
    swing(right, v(0.7, -0.35 - 0.04 * s, 0.65), 0.85);
  },
  // Both skates roll on the front wheels with the heels up, short of
  // the toe stops. The knees drive forward over the toes.
  manual_toe(rig, phase, small) {
    const [left, right] = rig.limbs;
    const s = sway(phase, 1);
    const pitch = -(small ? 0.21 : 0.19);
    crouch(rig, { drop: 0.16 + 0.006 * s, lean: 0.34, x: 0.10 });
    wheelie(left, 0.20, left.stance, pitch + 0.01 * s, left.front);
    wheelie(right, -0.04, right.stance, pitch - 0.01 * s, right.front);
    swing(left, v(-0.35, -0.55 + 0.04 * s, -0.75), 0.85);
    swing(right, v(-0.35, -0.55 - 0.04 * s, 0.75), 0.85);
  },
};

const marcus = {
  ...air,
  ...grinds,
  // The legs cross, right in front. Both skates ride the outside edge.
  grind_unity(rig, phase) {
    const [left, right] = rig.limbs;
    const s = sway(phase);
    crouch(rig, { drop: 0.30 + 0.008 * s, lean: 0.30, x: -0.02 });
    plant(rig, right, 0.17, -0.02, { yaw: 0.8, roll: 0.36, lift: 0.012 });
    plant(rig, left, -0.17, 0.02, { yaw: -0.8, roll: -0.36, lift: 0.012 });
    swing(left, v(0.2, -0.25 + 0.05 * s, -1), 0.88);
    swing(right, v(0.2, -0.25 - 0.05 * s, 1), 0.88);
  },
};

const moves = { nia, marcus };

// The hands that hold in each grab. Their fingers close in the clip;
// the other hand keeps the fingers of the source clip.
const grabbing = {
  air_mute: ["Right"], air_japan: ["Right"], air_liukang: ["Left"], air_tuckknee: ["Left", "Right"],
};

// Metres to raise both skates so the lowest wheel meets the ground. The
// boots differ between the rigs, and an edge or one axle shows it.
const settle = {
  "nia-desktop": { manual: -0.002, grind_royale: 0.001 },
  "nia-compact": { manual: 0.015, manual_toe: -0.006, grind_makio: -0.002, grind_soul: -0.002 },
  "marcus-desktop": { grind_unity: -0.013 },
  "marcus-compact": { grind_unity: 0.003 },
};

// The knuckle-to-target gap of each hold, for the tests and the report:
// { "nia-desktop": { clip: metres } }. A gap means the arm cannot reach.
export const holdGaps = {};

// How far each grabbing hand closes: the distance from the wrist to the
// last index joint, as a share of the open hand. Same keys as holdGaps.
export const holdCurls = {};

// Measure the limbs once, on the rig at rest.
function measure(rig, bone, name, small) {
  rig.mid = bone("Spine1");
  rig.chestRest = turnOf(rig.chest);
  for (const [i, limb] of rig.limbs.entries()) {
    const side = i ? "Right" : "Left";
    limb.knuckle = bone(side + "HandMiddle1");
    const chains = fingers.map(name => [1, 2, 3].map(n => bone(side + "Hand" + name + n)));
    limb.fingers = chains.every(chain => chain.every(Boolean)) ? chains : null;
    if (limb.fingers) limb.open = at(chains[0][2]).distanceTo(at(limb.hand));
    limb.restHand = limb.hand.quaternion.clone();
    limb.leg = chain(limb.thigh, limb.shin, limb.foot, across, v(-1, 0, 0), 0.12);
    limb.arm = chain(limb.upper, limb.elbow, limb.hand, up, forward, 0.2);
    limb.length = span(limb.leg, 0);
    limb.palm = at(limb.hand).distanceTo(at(limb.knuckle));
    limb.toe = at(bone(side + "ToeBase")).x - at(limb.foot).x;
    limb.half = small || name === "marcus" ? 0.07 : 0.06;
    limb.plate = 0.06;
    // The axles and the wheel radius, from the bind boot (metres from the ankle).
    limb.rear = -0.015;
    limb.front = limb.toe + 0.015;
    limb.wheel = 0.03;
    limb.stance = at(limb.foot).z;
  }
}

export function withTrickHolds(model, small) {
  const { animations } = model;
  if (!cache.has(animations)) {
    const bones = model.skinnedMesh.skeleton.bones;
    const bone = suffix => bones.find(joint => joint.name.endsWith(suffix));
    const extra = [bone("Hips"), bone("Spine1"), bone("Head")];
    const key = `${model.name}-${small ? "compact" : "desktop"}`;
    const gaps = {};
    const curls = {};
    const clips = animations.map(clip => {
      const move = moves[model.name]?.[clip.name];
      if (!move) return clip;
      let worst = 0;
      const rise = settle[key]?.[clip.name] ?? 0;
      const pose = (rig, phase) => {
        // Every sample starts at rest, so the first one can measure.
        if (!rig.mid) measure(rig, bone, model.name, small);
        rig.gaps = [];
        rig.curls = [];
        rig.yaw = 0;
        for (const limb of rig.limbs) limb.settle = rise;
        move(rig, phase, small);
        worst = Math.max(worst, ...rig.gaps);
        if (rig.curls.length) curls[clip.name] = Math.max(...rig.curls);
      };
      const hands = (grabbing[clip.name] ?? []).flatMap(side =>
        fingers.flatMap(name => [1, 2, 3].map(n => bone(side + "Hand" + name + n)))).filter(Boolean);
      const hold = generatedDance(model, clip.name, 1, clip.duration, pose, extra.concat(hands));
      gaps[clip.name] = worst;
      // The tracks of this hold only: another grab can close a hand that
      // is free here, and that hand keeps its source fingers.
      const generated = new Set(hold.tracks.map(track => track.name));
      // Keep the source fingers and toes, which the pose does not set.
      const kept = clip.tracks.filter(track => !generated.has(track.name) && /Hand\w+\d\.|Toe/.test(track.name));
      return new AnimationClip(clip.name, clip.duration, hold.tracks.concat(kept));
    });
    holdGaps[key] = gaps;
    holdCurls[key] = curls;
    cache.set(animations, clips);
    model.root.updateMatrixWorld(true);
  }
  return cache.get(animations);
}
