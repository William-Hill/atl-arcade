import * as THREE from "three";
import { FIXED_DT } from "../sim/fixed-step.js";
import { SKATE, SKATER_BODY, STYLE } from "../sim/skate/constants.js";
import { ATL_RYDIN } from "../sim/skate/tricks.js";
import { cheer, createFaceState, stepFace } from "./face-anim.js";
import { ANIM, CLIPS, DANCE_CLIPS, GRAB_CLIPS, beatLength, beatPhase, createAnimState, grooveRate, groupOf, respawnAnim, stepAnim, stepFacing, wrapAngle } from "./skater-anim.js";
import { hardClipHold, landingHold, wallIsTall, wallSideOf } from "./skater-response.js";
import { stompLift } from "./atown-stomp.js";
import { createBlend, leanLayers, leanTarget, rollFor, startBlend, stepBlend, stepLean } from "./anim-blend.js";
import { distance, ikWanted, legBoneNames, planFeet, solveTwoBone, stepIkWeight } from "./foot-ik.js";
import { leanClip, restFrom } from "./lean-clip.js";
import { createFxState, fxScale, stepFx } from "./anim-fx.js";
import { compactSkateHeight, createMarcusMotion } from "./marcus-motion.js";
import { createRailMotion, impactWeight, railTiming } from "./rail-motion.js";
import { createFxRig } from "./anim-fx-rig.js";

// The SPIN button also selects grooves. Use the clip's move for body rotation.
const danceMotion = new Map(STYLE.moves.flatMap((move) => move.dances.map((dance) => [dance.clip, move.anim])));
danceMotion.set(ATL_RYDIN.clip, "groove");

// The scale of the procedural layers (#291) from the page: `?animfx=0` turns
// them off, and `prefers-reduced-motion` makes them smaller.
export function pageFxScale() {
  const g = globalThis;
  const param = g.location ? new URLSearchParams(g.location.search).get("animfx") : null;
  const reduced = Boolean(g.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  return fxScale({ param, reduced });
}

// rad. The largest body turn in one frame that counts as a turn (#291).
const MAX_TURN_STEP = 0.5;

// The skater bound to the controller output. It starts as a capsule (the
// nose cone shows the facing). attachModel() swaps in a GLB skater and plays
// its clips from the state -> clip table in skater-anim.js.
//
// Options (#107):
// - lean: the body banks into a carve, and the carve clips add a lean pose
//   on top of the coast and the push.
// - footIk: the skates touch the ground (stairs, ramps). It needs
//   `sampleGround(x, z, y)`, the level ground sampler.
// - fxScale: the scale of the procedural layers (#291). The default reads
//   the page.
export function createSkaterView({ lean: leanOn = true, footIk = false, sampleGround = null, grindables = [], fxScale: fxLevel = pageFxScale(), strideLayer = null } = {}) {
  const group = new THREE.Group();
  group.name = "skater";
  const bodyLength = SKATER_BODY.height - 2 * SKATER_BODY.radius;
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(SKATER_BODY.radius, bodyLength, 4, 12),
    new THREE.MeshStandardMaterial({ color: 0xff5fb2, roughness: 0.5 }),
  );
  body.position.y = SKATER_BODY.height / 2;
  body.castShadow = true;
  group.add(body);

  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(0.15, 0.4, 8),
    new THREE.MeshStandardMaterial({ color: 0xfff3e0, roughness: 0.5 }),
  );
  nose.rotation.z = -Math.PI / 2;
  nose.position.set(SKATER_BODY.radius + 0.1, 0.5, 0);
  group.add(nose);

  let model = null;
  let mixer = null;
  // The model turns inside this pivot to ride backward.
  const pivot = new THREE.Group();
  pivot.name = "skater-facing";
  group.add(pivot);
  let facing = 0;
  // The beat clock (s since beat 0). Groove clips play in phase with it.
  let clock = 0;
  let bpm;
  const actions = new Map();
  let anim = createAnimState();
  let current = null;
  let jamStepDrawTime = 0;
  let faceState = createFaceState();
  let heldFace = null;
  // The procedural layers (#291): the bone rig, the layer state, and the body
  // turn (the dance spin plus the facing) of the frame before.
  let rig = null;
  let fx = createFxState();
  let frozen = false;
  let prevTurn = null;

  // The clip weights (anim-blend.js). A clip that fades out keeps its time,
  // so a change back to it in the middle of the fade does not pop.
  let blend = null;
  // The carve lean: the bank angle (rad) and the additive lean poses.
  let lean = 0;
  const leanActions = new Map();
  // Foot IK: the leg bones, the IK weight, and the cost of the last frame.
  let ikOn = footIk;
  let ground = sampleGround;
  let legs = null;
  let marcus = null;
  let stride = null;
  let railMotion = null;
  let timing = null;
  let rail = null;
  let skateHeight = null;
  let ikWeight = 0;
  let ikMs = 0;
  let ikPlan = null;
  // The bone values before the IK of the last frame. They go back before
  // the next mixer update, so a bone with no clip track does not drift.
  const saved = [];
  const railOffset = new THREE.Vector3();
  let railEntry = 0;
  let snapTick = 0;

  function beginRailEntry(state, dt) {
    const { grind } = state;
    let { approach } = railTiming(model.name, state.trick?.clip);
    // After a long pause the old mesh may be nowhere near the rail.
    if (dt >= approach) return 0;
    railOffset.copy(group.position).addScaledVector(_v.fromArray(state.velocity), dt);
    railOffset.sub(_v.fromArray(state.position));
    // A higher or more distant bar needs a longer transfer. The end of
    // the rail below still sets the latest possible plate contact.
    if (marcus) approach += 0.08 * THREE.MathUtils.smoothstep(railOffset.length(), 0.1, 0.8);
    snapTick = state.tick - Math.round(grind.time / FIXED_DT);
    if (!rail || !(state.speed > 0)) return approach;
    const ahead = grind.direction > 0 ? rail.total - grind.s : grind.s;
    return Math.min(approach, grind.time + ahead / state.speed);
  }

  // Carry the approach through an immediate hop. The offset belongs to
  // the snap tick, so repeated renders and hit stop cannot extend it.
  function placePlayer(state) {
    const { grind } = state;
    if (timing && state.state === "grind" && grind) {
      if (rail?.id !== grind.id) rail = grindables.find((g) => g.id === grind.id);
      const dt = (state.tick - anim.prevTick) * FIXED_DT;
      if (anim.prevTick !== null && grind.time < dt) railEntry = beginRailEntry(state, dt);
    } else if (state.state !== "air" || (state.airFrom !== "grind" && state.airFrom !== "fall")) {
      railEntry = 0;
    }
    group.position.fromArray(state.position);
    if (!railEntry) return;
    const elapsed = (state.tick - snapTick + 1) * FIXED_DT;
    if (!(elapsed > 0 && elapsed < railEntry)) return;
    const remaining = 1 - elapsed / railEntry;
    group.position.addScaledVector(railOffset, THREE.MathUtils.smoothstep(remaining, 0, 1));
    group.position.y += 0.4 * remaining * (1 - remaining);
  }

  // Switching skaters keeps the current move and its scoring clock. Resolve
  // the pose and body rotation together against the newly attached rig.
  function danceForModel(state) {
    const { style } = state;
    if (!style || !model) return state;
    // Older replays can name ATL Rydin while carrying the Sit Spin clip.
    const requested = style.name === ATL_RYDIN.name ? ATL_RYDIN.clip : style.clip;
    const clip = actions.has(requested) ? requested : DANCE_CLIPS[0];
    return clip === style.clip ? state : { ...state, style: { ...style, clip } };
  }

  // The clips that the model can play now (stepAnim): its own clips, less
  // the wall slide clip at a wall that is too low for the hand.
  const canPlay = (state) => (name) => actions.has(name) && (!wallSideOf(name) || wallIsTall(state, wallSideOf(name), ground));

  function enter(name, fade, style) {
    const next = actions.get(name);
    if (!next) return;
    if (timing && fade > 0) {
      if (name === "jump" && blend?.target.startsWith("grind_")) {
        fade = railTiming(model.name, blend.target).pop;
      }
      if (name === "land_stumble" && blend?.weights.land) fade = timing.stumble;
      if (name.startsWith("grind_") && !blend?.target.startsWith("grind_")) {
        fade = railEntry || railTiming(model.name, name).approach;
      }
    }
    if (marcus) fade = marcus.begin(blend, name, fade, beatLength(bpm), next.getClip().easeRightPush);
    if (!marcus && blend && fade > 0) {
      if (name === ATL_RYDIN.clip) fade = 0.8 * beatLength(bpm);
      if (name === "dance_swagsurf") fade = 0.45 * beatLength(bpm);
    }
    const w0 = blend?.weights[name] ?? 0;
    // A clip with no weight starts again. A clip that still fades out
    // keeps its time. A one-time clip (a jump, a landing) always starts
    // again.
    if (w0 <= 0 || CLIPS[name]?.once) {
      next.reset();
      if (CLIPS[name]?.beat) {
        next.timeScale = grooveRate(bpm);
        next.time = beatPhase(clock, next.getClip().duration, bpm);
      } else if (CLIPS[name]?.tempo) {
        next.timeScale = grooveRate(bpm);
        // A short coast can start while the dance button resolves. Carry
        // the moving push through the blend while it still has weight.
        const offset = model.controls?.pushDanceOffsets?.[name];
        if (offset !== undefined && blend?.weights.push > 0 && legs) {
          const leftLoaded = legs.left.foot.getWorldPosition(_a).y <= legs.right.foot.getWorldPosition(_b).y;
          // Give the right skate time to come down before the left leads.
          fade = beatLength(bpm) * (leftLoaded ? 0.5 : 0.45);
          next.time = offset;
        }
      }
    }
    // Held Jam Step restarts its score clock on a whole simulation tick.
    // Stretch only the generated trial to that interval.
    const clip = next.getClip();
    if (clip.userData?.jamStepTrial && style?.duration > 0) {
      jamStepDrawTime = 0;
      const ticks = Math.ceil((style.duration - 1e-6) / FIXED_DT);
      next.timeScale = clip.duration / (ticks * FIXED_DT);
    }
    if (!next.isScheduled()) next.play();
    blend = blend ? startBlend(blend, name, fade) : createBlend(name);
    current = next;
  }

  // Ease the tucked skates toward the first landing pose on descent.
  // Keep the action paused until enter() starts the actual impact.
  function prepareLanding(state, dt, previous) {
    let lead = timing?.descent;
    const land = actions.get("land");
    const grab = marcus && groupOf(anim.clip) === "trick";
    if (!lead || !land || !ground || (anim.clip !== "jump" && !grab) || state.state !== "air") return;
    const fallSpeed = -state.velocity?.[1];
    if (!(fallSpeed > 0)) return;
    // A late grab inherits the paused preparation in its starting
    // weights. Replace that share instead of fading away from contact.
    const inherited = blend.weights.land ?? 0;
    if (inherited && !(grab && land.paused)) return;
    const [x, y, z] = state.position;
    const floor = skateGround(x, z, y);
    const height = floor ? Math.max(0, y - floor.height) : Infinity;
    const contactSpeed = Math.sqrt(fallSpeed ** 2 + 2 * SKATE.gravity * height);
    const remaining = (contactSpeed - fallSpeed) / SKATE.gravity;
    if (marcus) {
      // A grab needs time to release the skate. On small hops fit the
      // preparation into the descent from the apex, with a 140 ms floor
      // on the blend time to bound the rate over shallow steps.
      const descent = Math.max(0.14, contactSpeed / SKATE.gravity);
      lead = Math.min(descent, lead + 0.05 * impactWeight(contactSpeed) + (grab ? 0.05 : 0));
    }
    const target = THREE.MathUtils.smoothstep(lead - remaining, 0, lead);
    // Bound the rate across changes of surface, e.g. leaving a ledge.
    const step = 1.5 * dt / lead;
    const weight = THREE.MathUtils.clamp(target, previous - step, previous + step);
    if (weight <= inherited) return;
    land.time = 0;
    land.paused = true;
    const scale = (1 - weight) / (1 - inherited);
    for (const name in blend.weights) blend.weights[name] *= scale;
    blend.weights.land = weight;
  }

  function applyWeights(speed = 0, dt = 0) {
    // Both takes share a support clock. Hold it through a full glide so
    // stopping the mixer actions cannot restart the next push on one side.
    const push = blend.weights.push ?? 0;
    if (stride && push) {
      const target = THREE.MathUtils.smoothstep(speed, 3, 9);
      const power = THREE.MathUtils.damp(stride.power ?? target, target, 12, dt);
      stride.power = Math.abs(power - target) < 1e-4 ? target : power;
      const rate = danceMotion.has(blend.target) ? 0.5 : 0.76 + 0.32 * stride.power;
      stride.time = (stride.time + dt * rate) % stride.duration;
    }
    for (const [name, a] of actions) {
      let w = blend.weights[name] ?? 0;
      if (stride && (name === "push" || name === "push_relaxed")) {
        w = push * (name === "push" ? stride.power : 1 - stride.power);
        a.time = push ? marcus.pushSample(stride, dt, push) : stride.time;
        a.paused = true;
      }
      if (w > 0) {
        if (!a.isScheduled()) a.play();
        a.enabled = true;
        if (!stride && name === "push") a.timeScale = marcus && danceMotion.has(blend.target) ? 0.5 : 1;
        a.setEffectiveWeight(w);
      } else if (a.isScheduled()) a.stop();
    }
  }

  function applyLean() {
    // Marcus banks with the group on Push. Bringing in the additive
    // pelvis turn too would twist the supporting skate across the path.
    const base = stride ? "coast" : anim.clip;
    const layers = leanLayers(leanOn ? lean : 0, base);
    const baseWeight = blend.weights[base] ?? 0;
    for (const [name, a] of leanActions) {
      const w = (layers[name] ?? 0) * baseWeight;
      if (w > 1e-3) {
        if (!a.isScheduled()) a.play();
        a.setEffectiveWeight(w);
      } else if (a.isScheduled()) a.stop();
    }
  }

  function restoreBones() {
    // A transition and terrain IK can both save the same bone.
    for (let i = saved.length - 1; i >= 0; i--) {
      const s = saved[i];
      s.bone.position.copy(s.position);
      s.bone.quaternion.copy(s.quaternion);
    }
    saved.length = 0;
  }

  function saveBone(bone) {
    saved.push({ bone, position: bone.position.clone(), quaternion: bone.quaternion.clone() });
  }

  // Turns a bone so that the direction `from` (world) goes to `to`.
  function turnBone(bone, from, to) {
    _q.setFromUnitVectors(from.normalize(), to.normalize());
    bone.getWorldQuaternion(_qa);
    _qa.premultiply(_q);
    bone.parent.getWorldQuaternion(_qb).invert();
    bone.quaternion.copy(_qb.multiply(_qa));
    bone.updateMatrixWorld(true);
  }

  // Both the terrain IK and the final wheel correction use the same
  // two-bone solve. Preserve the ankle orientation across the leg turn.
  const pos = (bone) => bone.getWorldPosition(_v).toArray();
  function moveAnkle(l, target, tilt = null) {
    l.foot.getWorldQuaternion(_qf).normalize();
    const hip = pos(l.upLeg);
    const knee = pos(l.leg);
    const sol = solveTwoBone(hip, knee, pos(l.foot), target, knee);
    turnBone(l.upLeg, _a.fromArray(knee).sub(_b.fromArray(hip)), _c.fromArray(sol.knee).sub(_b));
    l.leg.getWorldPosition(_b);
    l.foot.getWorldPosition(_a);
    turnBone(l.leg, _a.sub(_b), _c.fromArray(sol.ankle).sub(_b));
    if (tilt) {
      _q.setFromAxisAngle(_a.fromArray(tilt.axis), tilt.angle);
      _qf.premultiply(_q);
    }
    l.foot.parent.getWorldQuaternion(_qb).invert();
    l.foot.quaternion.copy(_qb.multiply(_qf));
    l.foot.updateMatrixWorld(true);
    if (!tilt) {
      // Remove residual rotation from the imported nonuniform scale.
      l.foot.getWorldQuaternion(_qa).normalize();
      l.foot.quaternion.multiply(_qa.invert().multiply(_qf)).normalize();
      l.foot.updateMatrixWorld(true);
    }
  }

  function lowerSkate(leg, requested) {
    const hip = pos(leg.upLeg);
    const knee = pos(leg.leg);
    const ankle = pos(leg.foot);
    const reach = (distance(hip, knee) + distance(knee, ankle)) * 0.999;
    const depth = Math.sqrt(Math.max(0, reach ** 2 - (hip[0] - ankle[0]) ** 2 - (hip[2] - ankle[2]) ** 2));
    const extension = Math.min(requested, Math.max(0, depth - (hip[1] - ankle[1])));
    if (extension > 0) {
      ankle[1] -= extension;
      moveAnkle(leg, ankle);
    }
    return extension;
  }

  // A free skate can reach inside a tree's padded collider. The sampler
  // returns its top even above the probe, hiding the supporting wheel.
  function skateGround(x, z, probeY) {
    const hit = ground(x, z, probeY);
    return hit && hit.height > probeY && hit.id?.startsWith("prop:") ? null : hit;
  }

  // The trailing skate can dip 20 cm into a banked glide and 23 cm
  // into Sit Spin as the hips pass over the supporting leg.
  function canSettle(gap) {
    const carving = stride && (blend.weights.carve_left || blend.weights.carve_right);
    const lift = (marcus && blend.weights.dance_sitspin) || carving ? 0.3 : 0.16;
    return gap > -lift && gap < 0.16;
  }

  // The Stomp has a short flight inside a grounded dance. Follow the
  // mixer clock through speed changes, interruptions and crossfades.
  function danceLift() {
    const weight = blend.weights.dance_atownstomp;
    return weight ? weight * stompLift(actions.get("dance_atownstomp").time / ANIM.clipBeat) : 0;
  }

  // The compact rig skips terrain IK. Carry its lowest wheel along the
  // controller floor and ease the correction out on other moves.
  function settleCompactRoll(state) {
    let rolling = 0;
    for (const clip in blend.weights) {
      const clipGroup = groupOf(clip);
      if (clipGroup === "roll" || clipGroup === "land" || clipGroup === "contact" || (stride && clipGroup === "carve") || danceMotion.has(clip)) rolling += blend.weights[clip];
    }
    if (!rolling) return;
    // Keep support through a stop or the first frame of a jump out of the dip.
    if (blend.weights.dance_swagsurf && (blend.weights.idle || state.justJumped)) rolling = 1;
    // Even a late grab can still carry a little air weight at contact.
    if (marcus && groupOf(anim.clip) === "land") rolling = 1;
    const gap = skateHeight() - state.position[1];
    if (canSettle(gap)) group.position.y += (0.0005 + danceLift() - gap) * rolling;
  }

  // After clip blending, lean and ankle tilt, place the lowest wheel
  // just above the ground. Only a two-foot glide brings both skates down.
  function settleWheels(state) {
    if (state.state !== "rolling" && state.state !== "air") return;
    const [x, y, z] = state.position;
    const floor = ground(x, z, y + 0.3);
    if (!floor) return [Infinity, Infinity];
    group.updateMatrixWorld(true);
    const [left, right] = model.controls.wheelGaps(skateGround, floor.normal ?? [0, 1, 0]);
    const gap = Math.min(left, right);
    if (!canSettle(gap) || (state.state === "air" && gap >= 0)) return [left, right];
    let lower = 0;
    const difference = Math.abs(left - right);
    let correction = 0;
    if (state.state === "rolling" && ikWeight > 0 && difference < 0.2) {
      let planted = 0;
      for (const clip of ["idle", "coast", "carve_left", "carve_right", ATL_RYDIN.clip]) planted += blend.weights[clip] ?? 0;
      correction = difference * Math.min(1, planted);
      if (correction > 0) {
        const high = left > right ? legs.left : legs.right;
        const low = left > right ? legs.right : legs.left;
        lower = correction - lowerSkate(high, correction * 0.5);
        const target = pos(low.foot);
        target[1] += lower;
        moveAnkle(low, target);
      }
    }
    const lift = danceLift();
    group.position.y += 0.0005 + lift - gap - lower;
    // Remaining clearance above the support skate after the glide correction.
    const clearance = difference - correction;
    return left > right ? [clearance + lift, lift] : [lift, clearance + lift];
  }

  function applyFootIk(state) {
    group.updateMatrixWorld(true);
    const feet = {};
    for (const side of ["left", "right"]) {
      const l = legs[side];
      feet[side] = { ankle: pos(l.foot), toe: l.toe ? pos(l.toe) : null };
    }
    const plan = planFeet({ rootY: state.position[1], feet, sample: skateGround, weight: ikWeight });
    for (const b of legs.all) saveBone(b);
    if (plan.pelvis) {
      legs.hips.getWorldPosition(_v);
      _v.y += plan.pelvis;
      legs.hips.parent.worldToLocal(_v);
      legs.hips.position.copy(_v);
      legs.hips.updateMatrixWorld(true);
    }
    for (const side of ["left", "right"]) {
      const l = legs[side];
      moveAnkle(l, plan[side].target, plan[side].tilt);
    }
    ikPlan = plan;
  }

  return {
    group,
    body,
    get model() {
      return model;
    },
    get clip() {
      return model ? anim.clip : null;
    },
    get facing() {
      return facing;
    },
    // The face decal state: { eyes, mouth }, or null without a face.
    get face() {
      return model?.face ? { eyes: model.face.eyes, mouth: model.face.mouth } : null;
    },
    // The brow focus of the face (0 to 1), for the tests.
    get faceIntent() {
      return faceState.intent;
    },
    // Holds the face in one state ({ eyes, mouth }), for the tests. null
    // gives the face back to the animation.
    holdFace(state) {
      heldFace = state ? { eyes: state.eyes, mouth: state.mouth } : null;
    },
    // Stops the clips (true) or plays them again (false), for the tests.
    freezePose(on) {
      frozen = Boolean(on);
      if (mixer) mixer.timeScale = frozen ? 0 : 1;
    },
    // The player cheers after banking a combo.
    cheer() {
      faceState = cheer(faceState);
    },
    // Starts the procedural layers again from rest: for a view that did not
    // sync for a time (a culled NPC), and for the test page.
    resetFx() {
      fx = createFxState();
      prevTurn = null;
      if (rig) rig.reset();
    },
    // The procedural layers of the last frame, for the tests: the hip drop
    // (m), the lag rotation vector (rad), and the spine twist (rad).
    get fx() {
      return rig ? { drop: fx.drop, lag: [...fx.out], twist: fx.twistOut } : null;
    },
    // The effective weight of each clip in the mixer, for the tests. The
    // lean poses have the keys "lean:carve_left" and "lean:carve_right".
    get weights() {
      const out = {};
      for (const [name, a] of actions) if (a.isScheduled()) out[name] = Number(a.getEffectiveWeight().toFixed(3));
      for (const [name, a] of leanActions) if (a.isScheduled()) out[`lean:${name}`] = Number(a.getEffectiveWeight().toFixed(3));
      return out;
    },
    // The bank angle (rad) of the carve lean.
    get lean() {
      return lean;
    },
    // Foot IK: on or off, the IK weight (0 to 1), and the time (ms) of the
    // last IK frame.
    get footIk() {
      return { on: ikOn && Boolean(legs) && Boolean(ground), weight: ikWeight, ms: ikMs, plan: ikPlan };
    },
    setFootIk(on) {
      ikOn = Boolean(on);
      if (!ikOn) {
        restoreBones();
        ikWeight = 0;
      }
    },
    setGround(sample) {
      ground = sample;
    },
    setLean(on) {
      leanOn = Boolean(on);
    },
    // loaded: the result of loadSkaterModel().
    // A second call swaps the skater in place (#97, MOB-13): the old model
    // and its mixer go, and the new model starts with no clip history.
    // sync() or respawn() then gives it the pose of the run state.
    attachModel(loaded) {
      if (model) {
        restoreBones();
        mixer?.stopAllAction();
        mixer?.uncacheRoot(model.root);
        pivot.remove(model.root);
      }
      model = loaded;
      model.controls?.reset();
      body.visible = false;
      nose.visible = false;
      pivot.add(loaded.root);
      mixer = new THREE.AnimationMixer(loaded.root);
      actions.clear();
      leanActions.clear();
      saved.length = 0;
      const coast = loaded.animations.find((c) => c.name === "coast");
      const hasStrides = loaded.animations.some((c) => c.name === "push_relaxed");
      for (const clip of loaded.animations) {
        // Keep the beat-synced glide under Marcus's carve performance.
        // The original carve hips pull both skates sideways on release.
        const glide = hasStrides && coast && groupOf(clip.name) === "carve";
        const action = mixer.clipAction(glide ? carveOverCoast(clip, coast) : clip);
        if (CLIPS[clip.name]?.once) {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
        }
        actions.set(clip.name, action);
      }
      rig = fxLevel > 0 ? createFxRig(loaded.root) : null;
      fx = createFxState();
      prevTurn = null;
      // The lean poses: the carve clips less the coast, as additive layers.
      // The bones are at rest here, so a carve track with no coast track
      // takes its rest value as the reference (lean-clip.js).
      const rest = restFrom(loaded.root);
      for (const side of ["carve_left", "carve_right"]) {
        const carve = loaded.animations.find((c) => c.name === side);
        if (!coast || !carve) continue;
        const clip = leanClip(carve, coast, rest, `lean_${side}`);
        const action = mixer.clipAction(clip);
        leanActions.set(side, action);
      }
      // The leg bones for the foot IK, by name.
      const bones = loaded.skinnedMesh.skeleton.bones;
      const names = legBoneNames(bones.map((b) => b.name));
      const byName = (n) => bones.find((b) => b.name === n) ?? null;
      legs = null;
      if (names) {
        const side = (k) => ({ upLeg: byName(names[k].upLeg), leg: byName(names[k].leg), foot: byName(names[k].foot), toe: names[k].toe ? byName(names[k].toe) : null });
        legs = { hips: byName(names.hips), left: side("left"), right: side("right") };
        legs.all = [legs.hips, ...["left", "right"].flatMap((k) => [legs[k].upLeg, legs[k].leg, legs[k].foot])];
      }
      marcus = createMarcusMotion(group, legs, saveBone, moveAnkle);
      stride = marcus && hasStrides
        ? { duration: actions.get("push").getClip().duration, power: null, time: 0 }
        : null;
      timing = railTiming(model.name);
      railMotion = createRailMotion(group, model, legs, saveBone, moveAnkle);
      railEntry = 0;
      skateHeight = railMotion && !model.controls ? compactSkateHeight(model.skinnedMeshes) : null;
      anim = createAnimState();
      faceState = createFaceState();
      current = null;
      blend = null;
      lean = 0;
      ikWeight = 0;
      facing = 0;
      pivot.rotation.y = 0;
      enter(anim.clip, 0);
      applyWeights();
    },
    // Moves the group to the state position and heading only, with no clip,
    // lean or IK update. A view out of the camera uses it (#189), so its
    // body and its shadow do not stay at an old place.
    place(state) {
      group.position.set(state.position[0], state.position[1], state.position[2]);
      group.rotation.y = state.yaw;
    },
    // Puts the view on a new skater at once (#231): a respawn or a fast
    // travel. The group gets the state position and heading, with no lean.
    // The model gets the clip and the facing of the new state, with no fade
    // and no turn from the old facing. The pose is applied at once, so it is
    // correct also while the render is paused (the Autopilot).
    // The face (a cheer, a blink) and the foot IK plan of the old run do
    // not carry over.
    respawn(state) {
      railEntry = 0;
      rail = null;
      railMotion?.reset();
      group.position.set(state.position[0], state.position[1], state.position[2]);
      group.rotation.set(0, state.yaw, 0, "YXZ");
      lean = 0;
      faceState = createFaceState();
      ikPlan = null;
      model?.contacts?.(null);
      model?.controls?.reset();
      if (!model?.controls) model?.face?.set("open", "neutral");
      anim = respawnAnim(danceForModel(state));
      if (stride) {
        stride.time = 0;
        stride.power = null;
      }
      facing = anim.facing;
      pivot.rotation.y = facing;
      if (!mixer) return;
      restoreBones();
      rig?.restore();
      rig?.reset();
      fx = createFxState();
      prevTurn = null;
      ikWeight = 0;
      blend = null;
      current = null;
      enter(anim.clip, 0, state.style);
      // A model swap can land partway through a dance. Resume on its
      // scoring beat.
      if (state.style?.time > 0 && CLIPS[anim.clip]?.tempo) {
        current.time = current.getClip().userData?.jamStepTrial
          ? state.style.time * current.timeScale
          : beatPhase(state.style.time, current.getClip().duration, bpm);
      }
      applyWeights(state.speed);
      applyLean();
      mixer.update(0);
      model.controls?.flexBoots?.();
    },
    // beat: optional { time, bpm } from the game beat clock. Without it the
    // view counts its own time at the default BPM.
    sync(state, dt = 1 / 60, beat = null) {
      state = danceForModel(state);
      const previousTick = anim.prevTick;
      placePlayer(state);
      let spin = 0;
      let rock = 0;
      // Style moves: "spin" turns the body once. The capsule rocks for "tilt";
      // the model dances instead.
      if (state.style) {
        const p = Math.min(state.style.time / state.style.duration, 1);
        const motion = danceMotion.get(state.style.clip) ?? state.style.anim;
        if (motion === "tilt" && !model) rock = Math.sin(p * Math.PI * 4) * 0.45;
        else if (motion === "spin") spin = p * Math.PI * 2;
      }
      if (mixer) {
        if (beat && Number.isFinite(beat.time)) {
          clock = beat.time;
          bpm = beat.bpm;
        } else clock += dt;
        // The clip values go back before play(): a new action saves the bone
        // values as its original state, and these must not hold the layers.
        // Undo in the reverse order of the changes: the foot IK (applied
        // last) first, then the anim-fx rig. The other order writes the
        // rig's twist back each frame, and the hips turn without a stop.
        restoreBones();
        if (rig) rig.restore();
        // Balance-outs arrive on manualEnd for one tick. Let the preview
        // use the existing stumble transition without changing sim events.
        const poseState = model.trickPreview && state.manualEnd?.result === "stumble" && !state.landing
          ? { ...state, landing: state.manualEnd } : state;
        const r = stepAnim(anim, poseState, dt, { has: canPlay(state) });
        anim = r.anim;
        if (r.change) {
          enter(r.change.to, r.change.fade, state.style);
          // A bonk is not a touchdown: no impact scale and no knee
          // compression from the fall speed of an earlier landing.
          if (groupOf(anim.clip) === "land" && anim.clip !== "bonk" && actions.has(anim.clip)) {
            const lock = anim.lock;
            railMotion?.touchdown(current, anim, r.change.from, state.landFall);
            if (anim.clip === "land_hard") {
              // The hard clip (#107) holds as long as a hard `land`, so it
              // stays shorter than a stumble (#749).
              const hard = hardClipHold(CLIPS.land.lock, anim.lock - lock);
              anim.lock = hard.hold;
              current.timeScale = hard.rate;
            } else {
              // With no hard clip: the land clip, slower and held longer.
              // The stretch does not multiply the impact scale of Marcus (#749).
              anim.lock = landingHold(lock, anim.lock, r.change.stretch);
              current.timeScale = lock / anim.lock;
            }
          }
        }
      } else anim = stepAnim(anim, state, dt).anim; // The capsule leans too.
      const timeScale = mixer ? mixer.timeScale : 1;
      lean = stepLean(lean, leanOn ? leanTarget(state, anim.yawRate) : 0, dt * timeScale);
      // Count only new rail ticks, even through cosmetic hit stop.
      // A touch flick can start a fresh blend several ticks after entry.
      const enteringRail = railEntry && state.state === "grind" && !frozen;
      const blendDt = enteringRail
        ? (state.tick - Math.max(previousTick, snapTick - 1)) * FIXED_DT
        : dt * timeScale;
      if (marcus) {
        // Finish an interrupted spin by plate contact, when the body
        // and rail must share the same forward axis.
        const halfTurn = beatLength(bpm) / 2;
        spin = marcus.turn(spin, blendDt, enteringRail ? Math.min(halfTurn, railEntry) : halfTurn);
      }
      const bank = railMotion && state.state === "grind" ? 0 : grindLean(state) + rollFor(lean);
      group.rotation.set(bank, state.yaw + spin, rock, "YXZ");
      if (mixer) {
        const previousLand = blend.weights.land ?? 0;
        blend = stepBlend(blend, blendDt);
        prepareLanding(state, dt * mixer.timeScale, previousLand);
        applyWeights(state.speed, dt * timeScale);
        applyLean();
        facing = stepFacing(facing, anim.facing, dt);
        pivot.rotation.y = facing;
        // Track the portion drawn within a simulation tick independently of
        // the mixer's wrapped time. Extra draws at the seam must stay at zero.
        if (state.tick !== previousTick) jamStepDrawTime = 0;
        if (!frozen && dt > 0 && state.style?.clip === anim.clip && current?.getClip().userData?.jamStepTrial) {
          jamStepDrawTime = Math.min(FIXED_DT, jamStepDrawTime + dt * timeScale);
          const sample = (state.style.time + jamStepDrawTime) * current.timeScale;
          const phase = sample >= current.getClip().duration - 1e-9 ? 0 : sample;
          // The mixer advances the action once more before sampling its tracks.
          current.time = phase - dt * timeScale * current.timeScale;
        }
        mixer.update(dt);
        if (rig) {
          // Frozen (for the tests): the layers hold their last values.
          const fdt = frozen ? 0 : dt;
          const turn = spin + facing;
          // A turn step larger than MAX_TURN_STEP in one frame is a cut (a spin
          // dance that stops), not a body turn. It gives no lag.
          const step = prevTurn !== null ? wrapAngle(turn - prevTurn) : 0;
          const spinRate = fdt > 0 && Math.abs(step) <= MAX_TURN_STEP ? step / fdt : 0;
          if (fdt > 0) prevTurn = turn;
          const omega = rig.measure(fdt);
          if (!frozen) fx = stepFx(fx, { clip: anim.clip, clock, bpm, yawRate: anim.yawRate, spin: spinRate, omega, up: rig.up, scale: fxLevel }, fdt);
          // Lag and counter-twist move the palms away from the fitted
          // boots. Keep tracking momentum, fading its rotation back in
          // as the grab releases. Vertical drop moves both together.
          const grip = model.trickPreview
            ? GRAB_CLIPS.reduce((sum, clip) => sum + (blend.weights[clip] ?? 0), 0) : 0;
          const free = 1 - THREE.MathUtils.smoothstep(grip, 0, 1);
          rig.apply(grip ? { ...fx, twistOut: fx.twistOut * free, out: fx.out.map(v => v * free) } : fx);
        }
        marcus?.transfer(dt * timeScale);
        // The offline stride eval can add a pose before the normal contact solve.
        if (stride && strideLayer) strideLayer({ state, stride, blend, lean, legs, saveBone, moveAnkle });
        if (model.clearCross && legs && !frozen && state.state === "rolling" && blend.weights.dance_crisscross) {
          model.clearCross(legs, blend.weights.dance_crisscross, state.yaw + spin + facing, saveBone);
        }
        const ikReady = ikOn && legs && ground;
        let wheelClearance;
        ikWeight = ikReady && state.state !== "grind" ? stepIkWeight(ikWeight, ikWanted(state, anim.clip), dt) : 0;
        if (ikReady) {
          const t0 = performance.now();
          if (ikWeight > 0) applyFootIk(state);
          if (model.controls?.wheelGaps && !frozen) wheelClearance = settleWheels(state);
          ikMs = performance.now() - t0;
        }
        const surfTakeoff = state.justJumped && blend.weights.dance_swagsurf;
        if (skateHeight && ground && (state.state === "rolling" || surfTakeoff)) settleCompactRoll(state);
        railMotion?.balance(state, blend, rail);
        model.controls?.flexBoots?.();
        model.contacts?.(state.state === "grind" ? null : ground);
        if (!frozen && model.controls) {
          model.controls.advanceJacket(state, dt);
          model.controls.rollWheels?.(state, dt, wheelClearance);
        }
        if (model.face) {
          const clipBeat = (current?.time ?? 0) / ANIM.clipBeat;
          // A missed GRIND press (#694) shows the focus face of a trick input (#107).
          faceState = stepFace(faceState, anim.clip, dt, Boolean(state.trickPend) || anim.response.miss > 0, clipBeat);
          if (!frozen) model.controls?.gaze?.step(anim.yawRate, state.speed, dt, faceState);
          const f = heldFace ?? faceState;
          model.face.set(f.eyes, f.mouth, heldFace ? undefined : dt, f);
        }
      }
    },
  };
}

function carveOverCoast(carve, coast) {
  const legs = (track) => /(Hips|Leg|Foot|ToeBase)\./.test(track.name);
  const upper = carve.tracks.filter((track) => !legs(track));
  return new THREE.AnimationClip(carve.name, carve.duration, upper.concat(coast.tracks.filter(legs)));
}

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _qf = new THREE.Quaternion();

// On a rail the capsule leans with the balance meter, toward the side the
// skater falls off: a positive balance falls to the right (+z at yaw 0), and
// a positive rotation about the forward axis tilts the top toward +z.
export function grindLean(state) {
  return state.state === "grind" && state.grind ? state.grind.balance * 0.6 : 0;
}
