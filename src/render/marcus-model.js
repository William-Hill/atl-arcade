import { prepareCurls } from "./marcus-curls.js";
import { attachMarcusPortrait } from "./marcus-portrait.js";
import { MathUtils, Quaternion, Vector3 } from "three";
import { EYES, FACE, MOUTHS } from "./face-anim.js";
import { bindShapes, playerControls } from "./player-controls.js";

// Normalized MetaHuman Animator samples retimed to one banked combo.
// The jaw peaks first, then the upper lip, then the cheeks on release.
const jawOpen = [0, 0.14, 0.36, 0.65, 0.93, 1, 0.96, 0.86, 0.69, 0.51, 0.36, 0.15, 0.08];
const lipRaise = [0, 0.05, 0.33, 0.62, 0.88, 0.98, 0.99, 0.99, 1, 0.99, 0.96, 0.9, 0.82];
const cheekRaise = [0, 0.01, 0.01, 0.07, 0.13, 0.16, 0.14, 0.16, 0.19, 0.27, 0.4, 0.77, 1];
const lookUp = [1, 0.94, 0.82, 0.39, 0.2, 0.1, 0.08, 0.04, 0.02, 0, 0.07, 0.1, 0.18];

function sampleCheer(curve, remaining) {
  const frame = (curve.length - 1) * MathUtils.clamp(1 - remaining / FACE.cheerTime, 0, 1);
  const i = Math.min(Math.floor(frame), curve.length - 2);
  return MathUtils.lerp(curve[i], curve[i + 1], frame - i);
}

// Only the full player has shape keys. Blender exports the same list on
// each primitive, with zero deltas for the keys that do not affect it.
export function marcusControls(meshes) {
  if (!meshes.some((m) => m.morphTargetDictionary?.HemDrop !== undefined)) return null;
  const setWeight = bindShapes(meshes);
  const gaze = attachMarcusPortrait(meshes);
  const portrait = meshes.find((m) => m.material.name.startsWith("Marcus portrait"));
  if (portrait && gaze) prepareCurls(portrait);
  const values = new Map();
  const face = {
    height: 1.64,
    eyes: "open",
    mouth: "neutral",
    set(eyes, mouth, dt, state) {
      if (!EYES.includes(eyes)) throw new Error(`Unknown eye state: ${eyes}`);
      if (!MOUTHS.includes(mouth)) throw new Error(`Unknown mouth state: ${mouth}`);
      face.eyes = eyes;
      face.mouth = mouth;
      // Explicit viewer poses snap. Gameplay eases each side separately.
      function approach(key, goal, seconds) {
        const old = values.get(key);
        const value = dt == null || old == null ? goal : goal + (old - goal) * Math.exp(-dt / seconds);
        values.set(key, value);
        setWeight(key, value);
      }

      const happy = eyes === "happy";
      const grin = mouth === "smile";
      const cheering = happy && mouth === "open";
      const resting = mouth === "neutral";
      // Use the simulation's countdowns so a held pose or a pause needs no
      // separate clock. The lids compress on impact, then the cheeks lift.
      const landed = state?.smile > 0 && grin && !happy;
      const landingTime = landed ? FACE.landSmile - state.smile : 0;
      const compression = landed ? 1 - MathUtils.smoothstep(landingTime, 0.04, 0.19) : 0;
      const relief = Math.sin(Math.PI * landingTime / FACE.landSmile);
      const focus = happy || landed ? 0 : gaze?.focus ?? 0;
      // A held viewer pose has no countdown. Keep its full expression.
      const timed = cheering && state?.cheer > 0;
      const cheerOpen = timed ? sampleCheer(jawOpen, state.cheer) : 1;
      const cheek = timed ? sampleCheer(cheekRaise, state.cheer) : 0;
      const lift = timed ? 0.52 + 0.15 * sampleCheer(lipRaise, state.cheer) : 0.67;
      gaze?.setCheerLift(timed ? 0.65 * sampleCheer(lookUp, state.cheer) : 0);
      const blink = {
        open: (gaze?.lidDrop ?? 0) + 0.24 * compression,
        closed: 1,
        half: 0.52,
        happy: 0.105 + 0.09 * cheek,
      }[eyes];
      let smile = resting ? 0.085 : 0.03;
      if (grin) smile = happy ? 0.91 : 0.52 + 0.25 * relief - 0.24 * focus;
      if (cheering) smile = 0.89 - 0.13 * cheerOpen + 0.03 * cheek;
      const arch = happy ? 0.42 : grin ? 0.15 + 0.16 * relief : 0.05;
      for (const side of ["L", "R"]) {
        const left = side === "L";
        approach("Blink." + side, blink, eyes === "closed" ? 0.013 : 0.028);
        approach("Smile." + side, smile * (left ? 1 : 0.89), left ? 0.097 : 0.128);
        approach("Arch." + side, arch * (left ? 0.78 : 1), 0.09);
      }
      const jaw = mouth === "open" ? 0.49 : happy && grin ? 0.29 : 0.15 * relief;
      approach("Wide", mouth === "open" && eyes === "open" ? 0.42 : 0, 0.066);
      approach("Jaw", cheering ? 0.29 + 0.38 * cheerOpen : jaw, 0.084);
      approach("LipLift", cheering ? lift : happy && grin ? 0.65 : 0.32 * relief, 0.109);
      approach("Concern", mouth === "open" && eyes === "closed" ? 0.44 : 0, 0.084);
      approach("Purse", resting ? 0.025 : 0, 0.11);
      approach("RLHalf", grin && !happy ? 1 - 0.5 * (focus + relief) : 0, 0.112);
      approach("RLGrin", cheering ? 1 - cheerOpen : happy && grin ? 1 : 0.5 * relief, 0.112);
      approach("RLCheer", cheering ? cheerOpen : 0, 0.112);
      approach("RLFocus", focus, 0.066);
      approach("Focus", resting ? 0.12 : 0, 0.14);
    },
  };

  const wheels = meshes.find((m) => m.material.name === "Skates - teal urethane");
  const controls = playerControls(face, setWeight, wheels, gaze);
  if (wheels?.material.map) controls.rollWheels = wheelMotion(wheels);
  const cuff = meshes.find((m) => m.morphTargetDictionary?.["CuffPitch.L"] !== undefined);
  if (cuff) {
    const boots = bootMotion(cuff.skeleton, setWeight);
    const folds = meshes.some((m) => m.morphTargetDictionary?.["Sleeve.L"] !== undefined)
      ? fabricMotion(cuff.skeleton, setWeight)
      : null;
    controls.flexBoots = () => {
      boots();
      folds?.();
    };
  }
  return controls;
}

// Project each joint's local Y onto its rest axis. A twist about
// the limb does not compress the sleeve or the shorts.
function fabricMotion({ bones, boneInverses }, setWeight) {
  const joints = [];
  for (const side of ["Left", "Right"]) {
    for (const [part, shape] of [["ForeArm", "Sleeve"], ["Leg", "Shorts"]]) {
      const index = bones.findIndex((bone) => bone.name.endsWith(side + part));
      const bone = bones[index];
      const rest = new Vector3(0, 1, 0)
        .transformDirection(boneInverses[index].clone().invert())
        .transformDirection(boneInverses[bones.indexOf(bone.parent)]);
      joints.push({ bone, rest, key: shape + "." + side[0] });
    }
  }
  const axis = new Vector3();
  return () => {
    for (const { bone, rest, key } of joints) {
      axis.set(0, 1, 0).applyQuaternion(bone.quaternion);
      setWeight(key, MathUtils.clamp((0.94 - axis.dot(rest)) / 0.92, 0, 1));
    }
  };
}

// The high top and lower calf share a bend below the rig's ankle pivot.
// Measure shin tilt in the boot's bind axes after mixing and terrain IK.
// Both bones inherit the same world rotation, so only the local foot
// quaternion changes each frame. The tread and wheels have zero deltas.
function bootMotion({ bones, boneInverses }, setWeight) {
  const boots = ["Left", "Right"].map((side) => {
    const index = bones.findIndex((bone) => bone.name.endsWith(side + "Foot"));
    const foot = bones[index];
    const shinIndex = bones.indexOf(foot.parent);
    return {
      foot,
      up: new Vector3(0, 1, 0).transformDirection(boneInverses[shinIndex]),
      bind: new Quaternion().setFromRotationMatrix(boneInverses[index]).invert(),
      pitch: "CuffPitch." + side[0],
      lateral: "CuffSide." + side[0],
    };
  });
  const inverse = new Quaternion();
  const tilt = new Vector3();
  return () => {
    for (const boot of boots) {
      inverse.copy(boot.foot.quaternion).invert();
      tilt.copy(boot.up).applyQuaternion(inverse).applyQuaternion(boot.bind);
      setWeight(boot.pitch, -tilt.z);
      setWeight(boot.lateral, tilt.x);
    }
  };
}

// The mirrored UVs run once around each wheel. Rotate the sidewall print
// without moving the contact vertices used by wheelProbe and foot IK.
function wheelMotion(wheels) {
  const turns = { value: 0 };
  const material = wheels.material.clone();
  wheels.material = material;
  material.customProgramCacheKey = () => "tempo-wheel-print";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWheelTurns = turns;
    shader.vertexShader =
      "uniform float uWheelTurns;\n" +
      shader.vertexShader.replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
        // Each ankle is 218 mm from the centre in Marcus's bind pose.
        float axle = sign(position.x - sign(position.x) * .218);
        // At the contact patch a fixed mark must travel toward local -Z.
        vMapUv.x -= axle * uWheelTurns;`,
      );
  };
  // World diameter after scaling the player to his dossier height.
  const circumference = Math.PI * 0.058;
  return (state, dt) => {
    const distance = (state.backward ? -1 : 1) * state.speed * dt;
    turns.value = (turns.value + distance / circumference) % 1;
  };
}
