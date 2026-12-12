import { EYES, MOUTHS } from "./face-anim.js";
import { bindShapes, playerControls } from "./player-controls.js";

// The desktop export starts every track at Blender frame 1. Three.js holds
// the first pose until that key, adding a frame to every loop. Normalize once
// at parse time so the player, viewer and clones all use the authored span.
export function alignNiaClips(animations) {
  const firstFrame = Math.fround(1 / 30);
  const tracks = animations.flatMap((clip) => clip.tracks);
  if (!tracks.every((track) => track.times[0] === firstFrame)) return;
  for (const track of tracks) {
    // GLTFLoader shares time arrays, even between clips. Shift each once.
    if (track.times[0] === firstFrame) track.shift(-firstFrame);
  }
  for (const clip of animations) clip.resetDuration();
}

// Give the lids their own shading as the blink morph closes. Exported normals
// belong to the open-eye sculpt, which otherwise catches light inside the fold.
function shadeLids(material, closure) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lidClosure = closure;
    shader.vertexShader = "varying vec3 lidPoint;\n" + shader.vertexShader.replace(
      "#include <morphtarget_vertex>",
      "#include <morphtarget_vertex>\nlidPoint = transformed * 1000.0;"
    );
    shader.fragmentShader = "varying vec3 lidPoint;\nuniform float lidClosure;\n" +
      shader.fragmentShader.replace("#include <opaque_fragment>", `
      float u = abs(lidPoint.x - 2.0) - 33.0;
      float v = lidPoint.y - (1538.7 + 0.11*u + 0.011*u*u);
      float close = smoothstep(0.45, 1.0, lidClosure) * smoothstep(30.0, 50.0, lidPoint.z);
      float fold = close * (1.0 - smoothstep(14.0, 19.0, abs(u))) *
                   (1.0 - smoothstep(1.4, 5.0, abs(v)));
      vec3 lid = vec3(0.13,0.043,0.021) * (0.36 + min(1.0, length(outgoingLight)));
      float lash = 1.0 - smoothstep(0.25,1.36,abs(v));
      outgoingLight = mix(outgoingLight, lid * (1.0 - 0.91 * lash), fold);
      float waterline = (1.0-smoothstep(0.1,1.3,abs(v+0.7))) *
                        (1.0-smoothstep(10.0,17.0,abs(u))) * smoothstep(30.0,50.0,lidPoint.z);
      outgoingLight = mix(outgoingLight, min(outgoingLight,vec3(.18,.068,.038)),waterline);
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => "skater-face-nia-eyelids";
}

// The body atlas also contains the tee, joggers and wristband. Mask the skin
// by pigment in linear RGB so the same bounce reaches both sides of the seam.
function shadeBody(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", `
      #include <emissivemap_fragment>
      float warmth = (diffuseColor.r - diffuseColor.g) / max(.001,diffuseColor.r);
      float skin = smoothstep(.38,.60,warmth);
      totalEmissiveRadiance *= skin;
      `);
  };
  material.customProgramCacheKey = () => "nia-body-skin";
}

function skinAndHair(meshes, closure) {
  // Reserve the bright outline for the outer silhouette. The eyelids, nostrils
  // and inner lip also have grazing angles, especially during a blink.
  for (const mesh of meshes) {
    // The expanded ink hull cuts through Nia's eyelids and lips.
    if (mesh.morphTargetInfluences?.length) mesh.userData.skipOutline = true;
    // SkeletonUtils shares materials across clones. Each face needs its own uniforms.
    const material = mesh.material.clone();
    mesh.material = material;
    if (material.name.startsWith("Wrapped plait")) {
      material.userData.rim = true;
      material.color.setRGB(.032,.019,.013);
    }
    const body = /^(Warm cream rib cotton|Nia .*continuous body)/.test(material.name);
    const skin = body || /^(Nia skin baked|Nia neckline)/.test(material.name);
    if (skin || material.name.startsWith("Nia matching dark brown")) {
      material.emissiveMap = material.map;
      material.emissive.setRGB(.21,.23,.26).multiply(material.color);
      material.userData.rim = true;
    }
    if (body) shadeBody(material);
    if (material.name.startsWith("Nia skin baked")) shadeLids(material, closure);
    if (/^(Inner lip|Ivory enamel)/.test(mesh.material.name)) {
      mesh.material.userData.rim = true;
    }
  }
}

const BLINK = { open: 0, closed: 1, half: 0.5, happy: 0.08 };

export function attachNia(meshes) {
  if (!meshes.some((m) => m.morphTargetDictionary?.["Blink.L"] !== undefined)) return null;
  const closure = { value: 0 };
  skinAndHair(meshes, closure);
  const setWeight = bindShapes(meshes);
  const teeth = meshes.find((m) => m.material.name.startsWith("Ivory enamel"));
  const wheels = meshes.find((m) => m.material.name.includes("honey urethane"));
  const face = {
    meshes: meshes.filter((m) => m.material.name.startsWith("Nia skin baked")),
    height: 1.54,
    set(eyes, mouth) {
      if (!EYES.includes(eyes)) throw new Error(`Unknown eye state: ${eyes}`);
      if (!MOUTHS.includes(mouth)) throw new Error(`Unknown mouth state: ${mouth}`);
      face.eyes = eyes;
      face.mouth = mouth;
      closure.value = BLINK[eyes];
      teeth.visible = mouth === "open";
      const happy = eyes === "happy";
      const smile = mouth === "smile" ? (happy ? 0.8 : 0.56) : (happy ? 0.84 : 0.075);
      for (const side of ["L", "R"]) {
        setWeight("Blink." + side, closure.value);
        setWeight("Smile." + side, smile);
        setWeight("Arch." + side, happy ? 0.2 : 0.06);
      }
      setWeight("Wide", mouth === "open" && eyes === "open" ? 0.08 : 0);
      setWeight("Jaw", mouth === "open" ? (happy ? 0.32 : 0.48) : 0);
      setWeight("LipLift", happy && mouth === "open" ? 0.93 : 0);
      setWeight("Concern", mouth === "open" && eyes === "closed" ? 0.32 : 0);
      setWeight("Purse", mouth === "neutral" ? 0.09 : 0);
      // Hold the same resting expression through all stages of a blink.
      setWeight("Focus", mouth === "neutral" ? 0.08 : 0);
    },
  };
  return playerControls(face, setWeight, wheels);
}
