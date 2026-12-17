import { prepareCurls } from "./marcus-curls.js";
import { attachMarcusPortrait } from "./marcus-portrait.js";
import { BufferAttribute, BufferGeometry, MathUtils } from "three";
import { EYES, FACE, MOUTHS } from "./face-anim.js";
import { bindShapes, fabricMotion, playerControls, wheelTravel } from "./player-controls.js";

// The compact portrait has painted lips. Lift their corners in bind
// space, fading into the cheeks. Keep the shared source mesh pristine.
export function compactMarcusFace(meshes) {
  const head = meshes.find(mesh => mesh.material.name === "tripo_part_2_material");
  if (!head) return null;
  const source = head.geometry;
  const position = source.attributes.position;
  const smile = new BufferAttribute(new Float32Array(position.count * 3), 3);
  smile.name = "SurfSmile";
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const distance = Math.hypot((Math.abs(x) - 0.027) / 0.028, (y - 1.587) / 0.034);
    const lift = (1 - MathUtils.smoothstep(distance, 0, 1)) * MathUtils.smoothstep(z, 0.08, 0.11);
    smile.setXYZ(i, Math.sign(x) * 0.004 * lift, 0.012 * lift, 0);
  }
  const geometry = new BufferGeometry();
  geometry.attributes = { ...source.attributes };
  geometry.setIndex(source.index);
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [smile];
  head.geometry = geometry;
  head.updateMorphTargets();
  return {
    height: 1.64, meshes: [head], eyes: "open", mouth: "neutral",
    set(eyes, mouth, dt, state) {
      const goal = state?.surf ? 0.25 + 0.75 * state.lipRaise : 0;
      const weight = dt == null ? goal : MathUtils.damp(head.morphTargetInfluences[0], goal, 14, dt);
      head.morphTargetInfluences[0] = weight;
      this.mouth = weight > 0.5 ? "smile" : "neutral";
    },
  };
}

// Only the full player has authored shape keys. Blender exports the same list on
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
      const wince = state?.squint ?? 0;
      const cheering = happy && mouth === "open" && !wince;
      const intent = state?.intent ?? 0;
      const afterglow = grin && !happy ? state?.cornerPull ?? 0 : 0;
      const resting = mouth === "neutral";
      // Use the simulation's countdowns so a held pose or a pause needs no
      // separate clock. The lids compress on impact, then the cheeks lift.
      const landed = state?.smile > 0 && grin && !happy;
      const landingTime = landed ? FACE.landSmile - state.smile : 0;
      const compression = landed ? 1 - MathUtils.smoothstep(landingTime, 0.04, 0.19) : 0;
      const relief = Math.sin(Math.PI * landingTime / FACE.landSmile);
      const focus = happy || landed ? 0 : Math.max(intent, gaze?.focus ?? 0);
      // A held viewer pose has no countdown. Keep its full expression.
      const timed = cheering && (state?.cheer > 0 || state?.surf);
      const cheerOpen = timed ? state.jawOpen : 1;
      const cheek = timed ? state.cheekRaise : 0;
      const lift = timed ? 0.52 + 0.15 * state.lipRaise : 0.67;
      const lids = state?.blink ?? eyes;
      const blink = {
        open: Math.max(0, gaze?.lidDrop ?? 0) + 0.24 * compression + 0.18 * intent,
        closed: 1,
        half: 0.52,
        happy: 0.105 + 0.09 * cheek,
      }[lids];
      let smile = resting ? 0.085 : 0.03;
      if (grin) smile = happy ? 0.91 : 0.52 + 0.25 * relief - 0.24 * focus;
      if (cheering) smile = 0.89 - 0.13 * cheerOpen + 0.03 * cheek;
      smile = MathUtils.lerp(smile, 0.96, afterglow) * (1 - wince);
      const arch = happy ? 0.42 : grin ? 0.15 + 0.16 * relief : 0.05;
      for (const side of ["L", "R"]) {
        const left = side === "L";
        approach("Blink." + side, Math.max(blink, 0.91 * wince), lids === "closed" ? 0.013 : 0.028);
        approach("Smile." + side, smile * (left ? 1 : 0.89), left ? 0.097 : 0.128);
        approach("Arch." + side, arch * (left ? 0.78 : 1), 0.09);
      }
      const jaw = mouth === "open" ? 0.49 : happy && grin ? 0.29 : 0.15 * relief;
      approach("Wide", mouth === "open" && eyes === "open" ? 0.42 : 0, 0.066);
      approach("Jaw", cheering ? 0.29 + 0.38 * cheerOpen : jaw, 0.084);
      approach("LipLift", cheering ? lift : happy && grin ? 0.65 : 0.32 * relief + 0.23 * afterglow, 0.109);
      approach("Concern", mouth === "open" && eyes === "closed" && !state?.blink ? 0.44 : 0.94 * wince, 0.084);
      approach("Purse", wince ? 0.84 * wince : resting ? 0.025 : 0, 0.07);
      approach("RLHalf", grin && !happy ? (1 - afterglow) * (1 - 0.5 * (focus + relief)) : 0, 0.112);
      approach("RLGrin", cheering ? 1 - cheerOpen : happy && grin ? 1 : Math.max(afterglow, 0.5 * relief), 0.112);
      approach("RLCheer", cheering ? cheerOpen : 0, 0.112);
      approach("RLFocus", focus, 0.066);
      approach("Focus", Math.max(0.65 * intent, resting ? 0.12 : 0), 0.14);
    },
  };

  const wheels = meshes.find((m) => m.material.name === "Skates - teal urethane");
  const motion = wheels?.material.map ? wheelMotion(wheels) : null;
  const controls = playerControls(face, setWeight, wheels, gaze, motion);
  controls.flexBoots = fabricMotion(meshes, setWeight);
  return controls;
}

// The mirrored UVs run once around each wheel. Rotate the sidewall print
// without moving the contact vertices used by wheelProbe and foot IK.
function wheelMotion(wheels) {
  const angles = [0, 0];
  const material = wheels.material.clone();
  wheels.material = material;
  material.customProgramCacheKey = () => "tempo-wheel-print";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wheelAngles = { value: angles };
    shader.vertexShader =
      "uniform vec2 wheelAngles;\n" +
      shader.vertexShader.replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
        // Each ankle is 218 mm from the centre in Marcus's bind pose.
        float axle = sign(position.x - sign(position.x) * .218);
        // At the contact patch a fixed mark must travel toward local -Z.
        float angle = position.x > 0. ? wheelAngles.x : wheelAngles.y;
        vMapUv.x -= axle * angle / 6.28318530718;`,
      );
  };
  return wheelTravel(wheels, angles);
}
