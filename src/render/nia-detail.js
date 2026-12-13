import { BufferGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments, LOD, Group, Vector3 } from "three";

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
      vec2 aim = fixation * vec2(1000., -1000.);
      float depth = sqrt(max(0., 1.-dot(mm,mm)/196.));
      vec2 slide = (transformed.xy-position.xy)*1000. - depth*aim;
      // Center the irises under the relaxed lids with slight convergence.
      slide += vec2(.83*sign(position.x), -.46);
      vMapUv = clamp(vMapUv + slide/vec2(55.766,-27.883), .002, .998);
      cornea = normalMatrix * mat3(skinMatrix) * vec3(mm-.28*aim+vec2(.83*sign(position.x),.56), 6.6);
    `);
    shader.fragmentShader = "varying vec3 cornea; varying vec2 socket;\n" +
      shader.fragmentShader.replace("#include <opaque_fragment>", `
        float corner = smoothstep(8.,16.,abs(socket.x));
        float lid = smoothstep(-2.1,3.2,socket.y+.016*socket.x*socket.x);
        outgoingLight *= (1.-.66*lid)*mix(vec3(1.),vec3(.39,.24,.2),corner);
        #if NUM_DIR_LIGHTS > 0
          vec3 halfLight = normalize(directionalLights[0].direction + normalize(vViewPosition));
          float highlight = max(0., dot(normalize(cornea), halfLight));
          outgoingLight += directionalLights[0].color * (.3*pow(highlight,380.) + .015*pow(highlight,45.))*(1.-corner);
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
    const bind = skeleton.boneInverses[index].clone().multiply(mesh.bindMatrix);
    lines ??= readLines();
    lines.then((geometry) => {
      const fibers = new LineSegments(geometry, new LineBasicMaterial({
        color: 0x241610, opacity: 0.072, transparent: true, depthWrite: false,
      }));
      fibers.name = "Nia root fibers";
      fibers.applyMatrix4(bind);
      const lod = new LOD();
      lod.addLevel(fibers, 0);
      lod.addLevel(new Group(), range);
      head.add(lod);
    }).catch((err) => {
      lines = null;
      console.warn("Nia uses the baked braids", err);
    });
  };
}
