import { prepareCurls } from "./marcus-curls.js";
import { attachMarcusPortrait } from "./marcus-portrait.js";
import { EYES, MOUTHS } from "./face-anim.js";
import { bindShapes, playerControls } from "./player-controls.js";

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
    set(eyes, mouth, dt) {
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
      const blink = { open: gaze?.lidDrop ?? 0, closed: 1, half: 0.52, happy: 0.105 }[eyes];
      let smile = resting ? 0.085 : 0.03;
      if (grin) smile = happy ? 0.91 : 0.52;
      if (cheering) smile = 0.76;
      const arch = happy ? 0.42 : grin ? 0.15 : 0.05;
      for (const side of ["L", "R"]) {
        const left = side === "L";
        approach("Blink." + side, blink, eyes === "closed" ? 0.013 : 0.028);
        approach("Smile." + side, smile * (left ? 1 : 0.89), left ? 0.097 : 0.128);
        approach("Arch." + side, arch * (left ? 0.78 : 1), 0.09);
      }
      const jaw = mouth === "open" ? 0.49 : happy && grin ? 0.29 : 0;
      approach("Wide", mouth === "open" && eyes === "open" ? 0.42 : 0, 0.066);
      approach("Jaw", cheering ? 0.67 : jaw, 0.084);
      approach("LipLift", cheering ? 0.67 : happy && grin ? 0.65 : 0, 0.109);
      approach("Concern", mouth === "open" && eyes === "closed" ? 0.44 : 0, 0.084);
      approach("Purse", resting ? 0.025 : 0, 0.11);
      approach("RLHalf", grin && !happy ? 1 : 0, 0.112);
      approach("RLGrin", grin && happy ? 1 : 0, 0.112);
      approach("RLCheer", cheering ? 1 : 0, 0.112);
      approach("RLFocus", happy ? 0 : gaze?.focus ?? 0, 0.066);
      approach("Focus", resting ? 0.12 : 0, 0.14);
    },
  };

  const wheels = meshes.find((m) => m.material.name === "Skates - teal urethane");
  const controls = playerControls(face, setWeight, wheels, gaze);
  if (wheels?.material.map) controls.rollWheels = wheelMotion(wheels);
  return controls;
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
