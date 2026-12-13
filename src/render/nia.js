import { MathUtils } from "three";
import { skaterGaze } from "./skater-gaze.js";
import { eyeFinish, portraitFibers, wheelMotion } from "./nia-detail.js";
import { EYES, FACE, MOUTHS } from "./face-anim.js";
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
    shader.vertexShader = "varying vec3 lidPoint; varying vec3 restPoint;\n" + shader.vertexShader.replace(
      "#include <morphtarget_vertex>",
      "#include <morphtarget_vertex>\nrestPoint = position; lidPoint = transformed * 1000.0;"
    );
    shader.fragmentShader = "varying vec3 lidPoint; varying vec3 restPoint;\nuniform float lidClosure;\n" +
      shader.fragmentShader.replace("#include <opaque_fragment>", `
      #if NUM_DIR_LIGHTS > 0
        float lightAngle = dot(normal, directionalLights[0].direction);
        float wrap = max(0., (lightAngle+.35)/1.35) - max(0.,lightAngle);
        outgoingLight += diffuseColor.rgb * vec3(.42,.18,.12)*smoothstep(1440.,1480.,lidPoint.y)*wrap*directionalLights[0].color;
      #endif
      // Taper the sheen along the sides of the nose and brows.
      float socket = (1.-smoothstep(.4,1.,length((mm.xy-vec2(2.+sign(mm.x)*33.,1544.))/vec2(25.,14.))))*faceShade;
      outgoingLight -= reflectedLight.directSpecular * (.1+.48*max(socket,side));
      // A soft occlusion below the lower lid rolls off into the cheekbone.
      float trough = 1.-smoothstep(0.,6.5,abs(mm.y-1532.-.016*offsetX*offsetX));
      outgoingLight *= 1.-fine*faceShade*trough*(1.-smoothstep(7.,23.,abs(offsetX)))*.16;
      float u = abs(lidPoint.x - 2.0) - 33.0;
      float v = lidPoint.y - (1538.7 + 0.11*u + 0.011*u*u);
      float close = smoothstep(0.45, 1.0, lidClosure) * smoothstep(30.0, 50.0, lidPoint.z);
      float fold = close * (1.0 - smoothstep(14.0, 19.0, abs(u))) *
                   (1.0 - smoothstep(1.4, 5.0, abs(v)));
      vec3 lid = vec3(0.13,0.043,0.021) * (0.36 + min(1.0, length(outgoingLight)));
      float lash = 1.0 - smoothstep(0.25,1.36,abs(v));
      outgoingLight = mix(outgoingLight, lid * (1.0 - 0.91 * lash), fold);
      // Trace the wet edge and crease just below the moving lid.
      float arc = v-.34+.02*u;
      float crease = 1.-smoothstep(.18,1.48,abs(arc+3.1));
      float lowerRim = 1.-smoothstep(.05,.7,abs(arc));
      outgoingLight *= 1.-socket*(1.-close)*(.32*crease+.35*(1.-smoothstep(0.,1.2,abs(arc+1.))));
      outgoingLight += vec3(.077,.048,.040)*(1.-smoothstep(3.,11.,abs(u)))*lowerRim*socket*(1.-close);
      float waterline = (1.0-smoothstep(0.1,1.3,abs(v+0.7))) *
                        (1.0-smoothstep(10.0,17.0,abs(u))) * smoothstep(30.0,50.0,lidPoint.z);
      outgoingLight = mix(outgoingLight, min(outgoingLight,vec3(.18,.068,.038)),waterline);
      #include <opaque_fragment>`);
    shader.fragmentShader = `
      float hashSkin(vec2 p) {
        vec3 q=fract(p.xyx*vec3(.1031,.1071,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float marbling(vec2 p) {
        vec2 f=fract(p), b=floor(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hashSkin(b),hashSkin(b+vec2(1.,0.)),f.x),
                   mix(hashSkin(b+vec2(0.,1.)),hashSkin(b+1.),f.x),f.y)-.5;
      }
    ` + shader.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      vec3 mm = restPoint*1000.;
      float faceShade = smoothstep(38.,59.,mm.z);
      float lateral = abs(mm.x-2.);
      float offsetX = lateral-33.;
      float ridge = smoothstep(5.,14.,lateral)*(1.-smoothstep(17.,34.,lateral));
      float side = ridge*(1.-smoothstep(7.,29.,abs(mm.y-1519.)))*faceShade;
      // Wrap the field around the temples so it stays round in profile.
      vec2 planar = vec2(76.*atan(mm.x, mm.z+8.), mm.y);

      float fine = 1.-smoothstep(.3,1.6,length(fwidth(mm)));
      float grain = fine * marbling(planar*3.1);
      float complexion = smoothstep(.018,.085,diffuseColor.r);
      float flecks = smoothstep(.28,.46,marbling(planar*1.55));
      float variation = fine*(grain*.125 + .13*marbling(planar*.51) - .218*flecks);
      diffuseColor.rgb *= 1.+complexion*variation;
    `).replace("#include <roughnessmap_fragment>", `
      #include <roughnessmap_fragment>
      float nose = 1.-smoothstep(.42,1.1,length((mm.xy-vec2(3.,1514.))/vec2(16.,24.)));
      float brow = smoothstep(1548.,1560.,mm.y)*(1.-smoothstep(1572.,1582.,mm.y));
      // Keep the soft sheen on the crest of the cheek. The lower cheek,
      // forehead and sides of the nose scatter the key light more broadly.
      float cheek = 1.-smoothstep(.18,1.,length(vec2((lateral-44.)/25.,(mm.y-1518.-.32*offsetX)/16.)));
      float forehead = smoothstep(1568.,1588.,mm.y)*(1.-smoothstep(1600.,1625.,mm.y));
      float lip = 1.-smoothstep(.66,1.1,length((mm.xy-vec2(2.,1476.))/vec2(29.,13.)));
      float region = .14*brow+.044*forehead-.045*nose-.075*cheek-.126*lip;
      float finish = roughnessFactor-.095+variation*.25+.042*side+faceShade*region;
      roughnessFactor = mix(.64, clamp(finish,.34,.94), fine*complexion);
    `).replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      vec3 pores = vec3(grain,marbling(planar*2.52+31.),marbling(planar*3.64+21.));
      normal = normalize(normal+fine*complexion*pores*.145);
    `);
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

function skinAndHair(meshes, closure, movement) {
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
    if (material.name.startsWith("Nia matching dark brown")) eyeFinish(material, movement);
    if (material.name.startsWith("Ivory enamel")) {
      // Fill the enamel in the shadow of the upper lip and darken the corners.
      material.emissive.copy(material.color).multiplyScalar(.19);
      material.customProgramCacheKey = () => "nia-enamel";
      material.onBeforeCompile = (shader) => {
        shader.vertexShader = "varying float enamelX;\n" + shader.vertexShader.replace(
          "#include <begin_vertex>", "#include <begin_vertex>\nenamelX = position.x * 1000.;"
        );
        shader.fragmentShader = "varying float enamelX;\n" + shader.fragmentShader.replace("#include <opaque_fragment>", `
          float sides = smoothstep(5.,21.,abs(enamelX-2.));
          outgoingLight *= 1. - .7*sides;
          #include <opaque_fragment>`);
      };
    }
    if (body) shadeBody(material);
    if (material.name.startsWith("Nia skin baked")) shadeLids(material, closure);
    if (/^(Inner lip|Ivory enamel)/.test(mesh.material.name)) {
      mesh.material.userData.rim = true;
    }
  }
}

const BLINK = { open: 0.21, closed: 1, half: 0.57, happy: 0.32 };

export function attachNia(meshes) {
  if (!meshes.some((m) => m.morphTargetDictionary?.["Blink.L"] !== undefined)) return null;
  const closure = { value: 0 };
  const movement = { value: [0, 0] };
  const fixation = { value: [0, 0] };
  const gaze = skaterGaze(fixation);
  skinAndHair(meshes, closure, movement);
  const values = new Map();
  function approach(name, goal, dt, seconds) {
    const previous = values.get(name) ?? goal;
    const value = dt == null ? goal : goal + (previous - goal) * Math.exp(-dt / seconds);
    values.set(name, value);
    setWeight(name, value);
    return value;
  }
  const setWeight = bindShapes(meshes);
  const teeth = meshes.find((m) => m.material.name.startsWith("Ivory enamel"));
  const wheels = meshes.find((m) => m.material.name.includes("honey urethane"));
  const face = {
    meshes: meshes.filter((m) => m.material.name.startsWith("Nia skin baked")),
    height: 1.54,
    set(eyes, mouth, dt, state) {
      if (!EYES.includes(eyes)) throw new Error(`Unknown eye state: ${eyes}`);
      if (!MOUTHS.includes(mouth)) throw new Error(`Unknown mouth state: ${mouth}`);
      // A held viewer pose has no clock and looks straight ahead.
      movement.value = dt == null ? [0, 0] : fixation.value;
      face.eyes = eyes;
      face.mouth = mouth;
      const happy = eyes === "happy";
      const cheering = happy && mouth === "open";
      const smile = mouth === "smile";
      const resting = mouth === "neutral";
      const landing = state?.smile > 0 && smile && !happy;
      const elapsed = landing ? FACE.landSmile - state.smile : 0;
      const relief = Math.sin(Math.PI * elapsed / FACE.landSmile);
      const impact = landing ? 1 - MathUtils.smoothstep(elapsed, .04, .18) : 0;
      // Use the brow compression from the MetaHuman impact pose before
      // the cheeks lift. A held viewer expression always resets this.
      const tension = landing ? .59 * impact : gaze.focus;
      const focus = happy || dt == null ? 0 : tension;
      const lid = eyes === "open" && dt != null ? BLINK.open + gaze.lidDrop + .21 * impact : BLINK[eyes];
      const cheer = cheering && state?.cheer > 0
        ? MathUtils.smoothstep(FACE.cheerTime - state.cheer, .04, .21) * MathUtils.smoothstep(state.cheer, 0, .38)
        : 1;
      // The cheek correctives already lift the outside of the mouth. Keep
      // the skating smile small and ease the right corner in a little later.
      const lift = happy ? .74 : smile ? .44 + .19 * relief - .12 * focus : .075;
      for (const side of ["L", "R"]) {
        closure.value = approach("Blink." + side, lid, dt, eyes === "closed" ? .012 : .025);
        const corner = side === "R" && (happy || smile) ? lift * .92 : lift;
        approach("Smile." + side, corner, dt, side === "L" ? .105 : .135);
        approach("Arch." + side, happy ? .08 : .06 + .08 * relief, dt, .088);
      }
      approach("Wide", mouth === "open" && eyes === "open" ? .08 : 0, dt, .06);
      const jaw = mouth === "open" ? (happy ? .32 * cheer : .48) : 0;
      teeth.visible = approach("Jaw", jaw, dt, .068) > .06;
      approach("LipLift", cheering ? .93 * cheer : 0, dt, .074);
      approach("Concern", mouth === "open" && eyes === "closed" ? .32 : 0, dt, .08);
      approach("Purse", resting ? .09 : 0, dt, .11);
      approach("Focus", resting ? .08 : 0, dt, .1);
      approach("RLHalf", smile && !happy ? 1 - relief : 0, dt, .084);
      approach("RLGrin", cheering ? 1 - cheer : happy && smile ? 1 : relief, dt, .09);
      approach("RLCheer", cheering ? cheer : 0, dt, .09);
      approach("RLFocus", focus, dt, .065);
    },
  };
  if (face.meshes.length) portraitFibers(face.meshes[0]);
  const controls = playerControls(face, setWeight, wheels, gaze);
  if (wheels?.material.map) controls.rollWheels = wheelMotion(wheels.material);
  return controls;
}
