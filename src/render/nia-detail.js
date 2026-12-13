import { BufferGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments, LOD, Group, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

// Keep the aperture on its original blink morph. Only the iris turns.
export function eyeFinish(material, movement) {
  material.customProgramCacheKey = () => "nia-cornea";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.fixation = movement;
    shader.vertexShader = `uniform vec2 fixation;
      varying vec3 cornea; varying vec2 socket;
    ` + shader.vertexShader.replace("#include <morphtarget_vertex>", `
      #include <morphtarget_vertex>
      vec2 center = vec2(position.x > 0. ? 35. : -30., 1543.25);
      vec2 mm = transformed.xy * 1000. - center;
      // Keep the shadow of the lids fixed to the socket as the iris turns.
      socket = mm;
      // Project the iris onto a virtual globe using the live aperture position.
      const float radius = 15.; // Millimeters
      vec2 irisCenter = mm + vec2(.92*sign(position.x), -.14);
      vec2 xy = irisCenter / radius;
      vec3 globe = vec3(xy, sqrt(max(.01, 1.-dot(xy,xy))));
      vec3 aim = normalize(vec3(fixation * vec2(1000., -1000.) / radius,1.));
      vec3 right = normalize(cross(vec3(0.,1.,0.),aim));
      vec3 up = cross(aim,right);
      vec2 iris = vec2(dot(globe,right),-dot(globe,up)) * radius;
      vMapUv = clamp(.5 + iris / vec2(57.6,28.), .002, .998);
      // Keep the ambient iris fill registered to the moving color map.
      #ifdef USE_EMISSIVEMAP
        vEmissiveMapUv = vMapUv;
      #endif
      cornea = normalMatrix * mat3(skinMatrix) * vec3(irisCenter - 4.*aim.xy + vec2(-.94,.85), 8.);
    `);
    shader.fragmentShader = "varying vec3 cornea; varying vec2 socket;\n" +
      shader.fragmentShader.replace("#include <opaque_fragment>", `
        float corner = smoothstep(4.7,13.1,abs(socket.x));
        float lid = smoothstep(-1.9,4.5,socket.y+.024*socket.x*socket.x);
        float rim = 1.-smoothstep(-4.9,-3.2,socket.y-.01*socket.x*socket.x);
        // Let the corneal reflection dominate the underlying material gloss.
        outgoingLight -= .65*(reflectedLight.directSpecular + reflectedLight.indirectSpecular);
        outgoingLight *= (1.-.83*lid)*(1.-.52*rim)*mix(vec3(1.),vec3(.48,.28,.27),corner);
        // The sky is still visible in the curved cornea under the bridge.
        vec3 reflected = reflect(-normalize(vViewPosition),normalize(cornea));
        float sky = smoothstep(.22,.72,dot(reflected,viewMatrix[1].xyz));
        outgoingLight += vec3(.032,.043,.058)*sky*(1.-corner)*(1.-lid);
        #if NUM_DIR_LIGHTS > 0
          vec3 halfLight = normalize(directionalLights[0].direction + normalize(vViewPosition));
          float highlight = max(0., dot(normalize(cornea), halfLight));
          outgoingLight += directionalLights[0].color * (.38*pow(highlight,510.) + .023*pow(highlight,48.))*(1.-corner);
        #endif
        #include <opaque_fragment>`);
  };
}

// The sidewalls are mirrored in the GLB. Rotate the sample coordinates
// about each hub so the ink moves toward local -Z at ground contact.
export function wheelMotion(material) {
  const angle = { value: 0 };
  material.customProgramCacheKey = () => "nia-wheel";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wheelAngle = angle;
    shader.vertexShader = "uniform float wheelAngle;\n" +
      shader.vertexShader.replace("#include <uv_vertex>", `
        #include <uv_vertex>
        float c = cos(wheelAngle);
        float s = sign(position.x) * sin(wheelAngle);
        vMapUv = vec2(.5) + mat2(c, s, -s, c) * (vMapUv - .5);
      `);
  };
  return (state, dt) => {
    const distance = (state.backward ? -1 : 1) * state.speed * dt;
    angle.value = (angle.value + distance / 0.029) % (2 * Math.PI);
  };
}

const range = 1.85;
let lines;
let portrait;

// Share the download and geometry. Each player follows its own facial poses,
// including a held expression set before the optional mesh finishes loading.
function addPortrait(group, face) {
  const url = new URL("../../assets/skaters/nia/hero/portrait.glb", import.meta.url);
  portrait ??= new GLTFLoader().loadAsync(url.href);
  portrait.then(({ scene }) => {
    const detail = scene.clone();
    detail.name = "Nia portrait";
    detail.traverse((part) => {
      if (!part.morphTargetDictionary) return;
      const bindings = Object.entries(part.morphTargetDictionary).map(([name, target]) =>
        [target, face.morphTargetDictionary[name]]
      );
      part.onBeforeRender = () => {
        for (const [target, source] of bindings) {
          part.morphTargetInfluences[target] = face.morphTargetInfluences[source];
        }
      };
    });
    group.add(detail);
  }).catch((err) => {
    portrait = null;
    console.warn("Nia uses the baked face", err);
  });
}

async function readLines() {
  const response = await fetch(new URL("../../assets/skaters/nia/hero/roots.bin", import.meta.url));
  if (!response.ok) throw new Error("Root fibers HTTP " + response.status);
  const samples = new Int16Array(await response.arrayBuffer());
  if (!samples.length || samples.length % 24) throw new Error("Invalid root fibers");
  // Eight XYZ points per strand in glTF space, centered 1.6 m above ground.
  const positions = Float32Array.from(samples, (v, i) => v / 180000 + (i % 3 === 1 ? 1.6 : 0));
  const edges = [];
  for (let i = 0; i < positions.length / 3; i++) {
    if (i % 8) edges.push(i - 1, i);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(edges);
  return geometry;
}

export function portraitFibers(mesh) {
  const { skeleton } = mesh;
  const index = skeleton.bones.findIndex((bone) => bone.name.endsWith("Head"));
  if (index < 0) return;
  const head = skeleton.bones[index];
  const point = new Vector3();
  const cameraPoint = new Vector3();
  const original = mesh.onBeforeRender;
  mesh.onBeforeRender = function (renderer, scene, camera, ...args) {
    original.call(this, renderer, scene, camera, ...args);
    point.setFromMatrixPosition(head.matrixWorld);
    cameraPoint.setFromMatrixPosition(camera.matrixWorld);
    if (point.distanceTo(cameraPoint) > range * camera.zoom) return;
    mesh.onBeforeRender = original;
    const bind = skeleton.boneInverses[index].clone();
    if (mesh.userData.portraitBindInverse) bind.fromArray(mesh.userData.portraitBindInverse);
    bind.multiply(mesh.bindMatrix);
    const close = new Group();
    close.name = "Nia close details";
    close.applyMatrix4(bind);
    const lod = new LOD();
    lod.addLevel(close, 0);
    lod.addLevel(new Group(), range);
    head.add(lod);
    addPortrait(close, mesh);
    lines ??= readLines();
    lines.then((geometry) => {
      const fibers = new LineSegments(geometry, new LineBasicMaterial({
        color: 0x241610, opacity: 0.072, transparent: true, depthWrite: false,
      }));
      fibers.name = "Nia root fibers";
      close.add(fibers);
    }).catch((err) => {
      lines = null;
      console.warn("Nia uses the baked braids", err);
    });
  };
}
