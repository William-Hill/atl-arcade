import { MathUtils } from "three";
import { skaterGaze } from "./skater-gaze.js";
import { eyeFinish, portraitFibers, wheelMotion } from "./nia-detail.js";
import { EYES, FACE, MOUTHS } from "./face-anim.js";
import { bindShapes, fabricMotion, playerControls, playerGeometry } from "./player-controls.js";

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
function shadeLids(shader, closure) {
  shader.uniforms.lidClosure = closure;
  shader.vertexShader = "varying vec3 lidPoint;\n" + shader.vertexShader.replace(
    "#include <morphtarget_vertex>",
    "#include <morphtarget_vertex>\nlidPoint = transformed * 1000.0;"
  );
  shader.fragmentShader = "varying vec3 lidPoint;\nuniform float lidClosure;\n" +
    shader.fragmentShader.replace("#include <opaque_fragment>", `
    #if NUM_DIR_LIGHTS > 0
      float lightAngle = dot(normal, directionalLights[0].direction);
      float wrap = max(0., (lightAngle+.35)/1.35) - max(0.,lightAngle);
      outgoingLight += diffuseColor.rgb * vec3(.42,.18,.12)*smoothstep(1440.,1480.,lidPoint.y)*wrap*directionalLights[0].color;
    #endif
    // Taper the sheen along the sides of the nose and brows.
    float socket = (1.-smoothstep(.4,1.,length((mm.xy-vec2(2.+sign(mm.x)*33.,1544.))/vec2(25.,14.))))*faceShade;
    // Match the 0.48 specular weight of the neckline before blending up
    // to the face. This also covers the room reflection in the PBR viewer.
    float neck = 1.-smoothstep(1426.,1450.,mm.y);
    outgoingLight -= .52*neck*(reflectedLight.directSpecular+reflectedLight.indirectSpecular);
    outgoingLight -= (1.-neck)*reflectedLight.directSpecular*(.1+.48*max(socket,side));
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
  shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      float faceShade = smoothstep(38.,59.,mm.z);
      float lateral = abs(mm.x-2.);
      float offsetX = lateral-33.;
      float ridge = smoothstep(5.,14.,lateral)*(1.-smoothstep(17.,34.,lateral));
      float side = ridge*(1.-smoothstep(7.,29.,abs(mm.y-1519.)))*faceShade;
    `).replace("#include <roughnessmap_fragment>", `
      #include <roughnessmap_fragment>
      float nose = 1.-smoothstep(.42,1.1,length((mm.xy-vec2(3.,1514.))/vec2(16.,24.)));
      float brow = smoothstep(1548.,1560.,mm.y)*(1.-smoothstep(1572.,1582.,mm.y));
      // Keep the soft sheen on the crest of the cheek. The lower cheek,
      // forehead and sides of the nose scatter the key light more broadly.
      float cheek = 1.-smoothstep(.18,1.,length(vec2((lateral-44.)/25.,(mm.y-1518.-.32*offsetX)/16.)));
      float forehead = smoothstep(1568.,1588.,mm.y)*(1.-smoothstep(1600.,1625.,mm.y));
      float lip = 1.-smoothstep(.66,1.1,length((mm.xy-vec2(2.,1476.))/vec2(29.,13.)));
      float region = .14*brow+.044*forehead-.045*nose-.042*cheek-.126*lip;
      float finish = roughnessFactor-.095+.042*side+faceShade*region;
      roughnessFactor = mix(.64, clamp(finish,.34,.94), fine*complexion*smoothstep(1426.,1455.,mm.y));
    `);
}

// All three pieces share bind coordinates, including the narrow untextured
// bridge at the neck. Sample the volume before skinning or expression motion.
function shadeSkin(material, closure) {
  material.customProgramCacheKey = () => closure ? "skater-face-nia-eyelids" : "nia-body-skin";
  material.onBeforeCompile = (shader) => {
    if (closure) shadeLids(shader, closure);
    shader.vertexShader = "varying vec3 skinPoint;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nskinPoint = position * 1000.;"
    );
    shader.fragmentShader = `
      varying vec3 skinPoint;

      // Four XY corners of a slice, interpolated between adjacent Z planes.
      vec4 skinCorners(vec3 cell) {
        vec4 h = dot(cell, vec3(1., 157., 113.)) + vec4(0., 1., 157., 158.);
        h = fract(h*.1031);
        h *= h+33.33;
        return fract(h*(h+h))-.5;
      }
      float skinNoise(vec3 p) {
        vec3 cell = floor(p);
        vec3 f = smoothstep(vec3(0.), vec3(1.), fract(p));
        vec4 corners = mix(skinCorners(cell), skinCorners(cell+vec3(0.,0.,1.)), f.z);
        vec2 row = mix(corners.xz, corners.yw, f.x);
        return mix(row.x, row.y, f.y);
      }
    ` + shader.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      vec3 mm = skinPoint;
      // The body atlas shares a material with the tank and joggers.
      float warmth = (diffuseColor.r-diffuseColor.g)/max(.001,diffuseColor.r);
      float pigment = ${closure ? "1." : "smoothstep(.38,.60,warmth)"};
      float complexion = pigment*smoothstep(.018,.085,diffuseColor.r);
      float footprint = max(length(dFdx(mm)), length(dFdy(mm)));
      float fine = 1.-smoothstep(.3,1.6,footprint);
      float detail = complexion*fine;
      // Broad changes in undertone, smaller pigment clusters and shallow
      // pits. Fade out the smallest features first as pixels get larger.
      float undertone = skinNoise(mm*.086);
      float mottling = skinNoise(mm*.42);
      float grain = skinNoise(mm*1.75);
      float pits = smoothstep(.18,.46,grain);
      float pores = grain-.75*pits;
      float poreCoverage = 1.-smoothstep(.24,.65,footprint);
      float variation = .19*mottling+(.15*pores-.24*pits)*poreCoverage;
      diffuseColor.rgb *= 1.+detail*(variation+undertone*vec3(.105,.16,.20));

      // A shallow ridge on each clavicle converges on the hollow at
      // the base of the neck. Only the front of the upper chest is exposed.
      float x = abs(mm.x);
      float chest = smoothstep(-12.,9.,mm.z)*(1.-smoothstep(66.,96.,x));
      float hollow = 1.-smoothstep(0.,1.,length((mm.xy-vec2(0.,1384.))/vec2(14.,12.)));
      float crest = 1373.+.22*x+2.*sin(.073*x);
      float bone = smoothstep(3.,16.,x)*(1.-smoothstep(0.,11.,abs(mm.y-crest)));
      float relief = .056*mottling+chest*(1.6*bone-1.3*hollow);
      diffuseColor.rgb *= 1.+detail*chest*(.095*bone-.21*hollow);
    `).replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      // Perturb along the deformed surface, so the pore relief turns with
      // her head. Both the derivatives and the height are in millimeters.
      vec3 dx = dFdx(-vViewPosition)*1000.;
      vec3 dy = dFdy(-vViewPosition)*1000.;
      vec3 across = cross(dy,normal);
      vec3 along = cross(normal,dx);
      float area = dot(dx,across);
      // Differentiate the two raw heights before fading. The footprint
      // already contains derivatives, which GLSL cannot differentiate again.
      vec2 heights = vec2(relief,.075*pores);
      vec2 coverage = vec2(1.,poreCoverage);
      vec3 slope = dot(dFdx(heights),coverage)*across+dot(dFdy(heights),coverage)*along;
      normal = normalize(normal-detail*sign(area)*slope/max(.001,abs(area)));
      #ifdef STANDARD
        roughnessFactor = clamp(roughnessFactor+detail*(.44*variation-.027),.04,1.);
      #endif
    `).replace("#include <emissivemap_fragment>", `
      #include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb*pigment*vec3(.21,.23,.26);
    `).replace("#include <opaque_fragment>", `
      // A cool skylight bounce when the overpass blocks direct sun.
      float incident = (reflectedLight.directDiffuse.r+reflectedLight.indirectDiffuse.r)/max(.001,diffuseColor.r);
      float shade = 1.-smoothstep(.22,.85,incident);
      outgoingLight += shade*complexion*diffuseColor.rgb*vec3(.23,.32,.42);
      #include <opaque_fragment>
    `);
  };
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
    if (/^(Wrapped plait|Nia swept braids)/.test(material.name)) {
      if (material.name.startsWith("Wrapped plait")) {
        material.userData.rim = true;
        material.color.setRGB(.032,.019,.013);
      }
      // Use the braid texture for reflected skylight so the dark spaces
      // between rows stay dark even in the shade.
      material.emissiveMap = material.map;
      material.emissive.setRGB(.32,.39,.48);
    }
    const body = /^(Warm cream rib cotton|Nia .*continuous body)/.test(material.name);
    const skin = body || /^(Nia skin baked|Nia neckline)/.test(material.name);
    if (skin) {
      material.userData.rim = true;
      shadeSkin(material, material.name.startsWith("Nia skin baked") ? closure : null);
    }
    if (material.name.startsWith("Nia matching dark brown")) {
      material.emissiveMap = material.map;
      material.emissive.setRGB(.32,.36,.41).multiply(material.color);
      material.userData.rim = true;
      eyeFinish(material, movement);
    }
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
    if (/^(Inner lip|Ivory enamel)/.test(mesh.material.name)) {
      mesh.material.userData.rim = true;
    }
  }
}

const BLINK = { open: 0.21, closed: 1, half: 0.57, happy: 0.32 };

export function attachNia(meshes, chase = false) {
  if (!meshes.some((m) => m.morphTargetDictionary?.["Blink.L"] !== undefined)) return null;
  const closure = { value: 0 };
  const movement = { value: [0, 0] };
  const fixation = { value: [0, 0] };
  const gaze = skaterGaze(fixation);
  skinAndHair(meshes, closure, movement);
  if (chase) {
    for (const mesh of meshes) {
      if (mesh.morphTargetDictionary) playerGeometry(mesh);
    }
  }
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
      const intent = state?.intent ?? 0;
      const wince = state?.squint ?? 0;
      const tension = landing ? .59 * impact : Math.max(gaze.focus, intent);
      const focus = happy || dt == null ? 0 : tension;
      const timed = cheering && (state?.cheer > 0 || state?.surf);
      const cheer = timed ? state.jawOpen : 1;
      const cheek = timed ? state.cheekRaise : 0;
      const grin = Math.max(relief, state?.cornerPull ?? 0);
      const lids = state?.blink ?? eyes;
      const opening = lids === "open" && dt != null
        ? BLINK.open + gaze.lidDrop + .21 * impact + .16 * intent
        : BLINK[lids] + (lids === "happy" ? .08 * cheek : 0);
      const lid = Math.max(opening, .89 * wince);
      // Nia's cheek correctives already lift the outside of the mouth.
      // Keep the smile small and ease the right corner in a little later.
      const lift = (happy ? .74 : smile ? .44 + .19 * grin - .12 * focus : .075) * (1 - wince);
      for (const side of ["L", "R"]) {
        closure.value = approach("Blink." + side, lid, dt, lids === "closed" ? .012 : .025);
        const corner = side === "R" && (happy || smile) ? lift * .92 : lift;
        approach("Smile." + side, corner, dt, side === "L" ? .105 : .135);
        approach("Arch." + side, happy ? .08 : .06 + .08 * grin, dt, .088);
      }
      approach("Wide", mouth === "open" && eyes === "open" ? .08 : 0, dt, .06);
      const jaw = mouth === "open" ? (happy ? .32 * cheer : .48) : 0;
      teeth.visible = approach("Jaw", jaw, dt, .068) > .06;
      const lip = timed ? state.lipRaise : 1;
      approach("LipLift", cheering ? .93 * lip : .13 * grin, dt, .074);
      approach("Concern", mouth === "open" && eyes === "closed" && !state?.blink ? .32 : .72 * wince, dt, .08);
      approach("Purse", Math.max(.63 * wince, resting ? .09 : 0), dt, .11);
      approach("Focus", Math.max(.48 * intent, resting ? .08 : 0), dt, .1);
      approach("RLHalf", smile && !happy ? 1 - grin : 0, dt, .084);
      approach("RLGrin", cheering ? 1 - cheer : happy && smile ? 1 : grin, dt, .09);
      approach("RLCheer", cheering ? cheer : 0, dt, .09);
      approach("RLFocus", focus, dt, .065);
    },
  };
  if (face.meshes.length) portraitFibers(face.meshes[0]);
  const motion = wheels?.material.map ? wheelMotion(wheels) : null;
  const controls = playerControls(face, setWeight, wheels, gaze, motion);
  // Enter as the feet open, before the first left-led crossing. Offsets
  // are in authored seconds (30 fps), independent of playback tempo.
  controls.pushDanceOffsets = { dance_crisscross: 3 / 30, dance_prep: 9 / 30, dance_smoothquad: 0 };
  // Nia wears the sleeves pushed up. They gather from 10 to 51 degrees
  // off the bind axis, covering her smaller bends during a push or carve.
  controls.flexBoots = fabricMotion(meshes, setWeight, 0.985, 0.635);
  return controls;
}
