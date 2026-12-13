// A separate material per player keeps his gaze independent of other clones.
export function attachMarcusPortrait(meshes) {
  const iris = meshes.find((m) => m.material.name === "Tempo - umber eyes");
  if (!iris) return null;
  const movement = { value: [0, 0] };
  const eyes = (iris.material = iris.material.clone());
  eyes.roughness = 0.44;
  eyes.customProgramCacheKey = () => "tempo-optical-v2";
  eyes.onBeforeCompile = (shader) => {
    shader.uniforms.uFixation = movement;
    const varyings = "varying vec2 vSocket;\nvarying vec3 vCornea;\n";
    shader.vertexShader =
      "uniform vec2 uFixation;\n" +
      varyings +
      shader.vertexShader.replace(
        "#include <morphtarget_vertex>",
        `#include <morphtarget_vertex>
      vSocket = vMapUv;
      // Rotate the iris in a virtual globe under the morphing eyelid aperture.
      vec2 mm = (vMapUv-.5)*vec2(48.,-48.) + (transformed.xy-position.xy)*1000.;
      mm.y += .02;
      vec2 xy = mm / 16.;
      vec3 globe = vec3(xy, sqrt(max(.01,1.-dot(xy,xy))));
      vec2 gaze = uFixation*62.5*vec2(1.,-1.);
      vec3 aim = normalize(vec3(gaze,1.));
      vec3 right = normalize(cross(vec3(0.,1.,0.),aim));
      vec3 up = cross(aim,right);
      vMapUv = .5 + vec2(dot(right,globe),-dot(up,globe))/2.86;
      vec3 cornea = normalize(vec3((mm+vec2(0.,2.45)-uFixation*vec2(250.,-250.))/6.6,1.));
      vCornea = normalize(normalMatrix * mat3(skinMatrix) * cornea);`,
      );
    shader.fragmentShader =
      varyings +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
      float corner = smoothstep(.135, .32, abs(vSocket.x-.5));
      float lid = 1.-smoothstep(.422, .50, vSocket.y);
      diffuseColor.rgb *= (1.-.82*lid)*(1.-.73*corner);
      diffuseColor.gb *= 1.-.25*corner;
      diffuseColor.rgb *= vec3(.68,.66,.65);
      diffuseColor.rgb *= 1.+.66*smoothstep(.1,.36,diffuseColor.r);`,
        )
        .replace(
          "#include <opaque_fragment>",
          `#if NUM_DIR_LIGHTS > 0
        vec3 incident = directionalLights[0].direction;
        vec3 halfLight = normalize(incident+normalize(vViewPosition));
        float spec = max(0.,dot(normalize(vCornea),halfLight));
        float reflected = .48*pow(spec,343.)+.019*pow(spec,46.);
        outgoingLight += directionalLights[0].color*reflected*(1.-corner);
      #endif
      #include <opaque_fragment>`,
        );
  };

  // Diffuse light transmitted through the fronts of the eight enamel crowns.
  const teeth = meshes.find((mesh) => mesh.material.name === "Upper teeth");
  if (teeth) {
    const enamel = (teeth.material = teeth.material.clone());
    enamel.customProgramCacheKey = () => "tempo-enamel";
    enamel.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `vec3 fill = diffuseColor.rgb * min(1.,.46+.26*length(outgoingLight));
        outgoingLight = mix(outgoingLight,fill,.67);
        #include <opaque_fragment>`,
      );
    };
  }

  for (const mesh of meshes) {
    const skin = mesh.material.name.startsWith("Marcus portrait");
    const cloth = mesh.material.name.startsWith("Teal nylon");
    if (skin || mesh.material.name === "Eyelids") {
      skinFinish(mesh);
      continue;
    }
    if (!cloth) continue;
    const material = (mesh.material = mesh.material.clone());
    material.customProgramCacheKey = () => "tempo-nylon-v1";
    material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "varying vec3 vBind;\n" +
        shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvBind = position;");
      const grain = `
        vec2 yarn = (vBind.xy + vBind.z*vec2(.73,.68))*415.;
        vec2 coverage = 1.-smoothstep(vec2(.18),vec2(.52),fwidth(yarn));
        float stitch = dot(coverage,sin(yarn*6.283185));
        diffuseColor.rgb *= 1.+.04*stitch;
        float edge = 1.-max(dot(normalize(vNormal),normalize(vViewPosition)),0.);
        diffuseColor.rgb += vec3(.019,.038,.044)*pow(edge,2.);
      `;
      shader.fragmentShader =
        "varying vec3 vBind;\n" +
        shader.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n" + grain);
    };
  }

  // Pauses between small fixations, with a longer lead into a carve.
  const targets = [
    [0, 0],
    [0.57, 0.21],
    [0.38, 0.17],
    [-0.66, -0.22],
    [-0.5, -0.13],
    [0, 0.09],
  ];
  let elapsed = 0;
  let focus = 0;
  let cheerLift = 0;
  return {
    reset() {
      elapsed = 0;
      focus = 0;
      cheerLift = 0;
      movement.value.fill(0);
    },
    setCheerLift(mm) {
      cheerLift = mm;
    },
    step(yawRate, speed, dt) {
      if (!(dt > 0)) return;
      elapsed += dt;
      const [x, y] = targets[Math.floor(elapsed / 0.71) % targets.length];
      const turn = Math.tanh(yawRate * 1.15);
      const down = Math.min(1, Math.abs(speed) / 7);
      focus += (Math.abs(turn) * down - focus) * (1 - Math.exp(-dt / 0.108));
      const aim = movement.value;
      aim[0] += ((2.6 * turn + x) * 0.001 - aim[0]) * (1 - Math.exp(-dt / 0.046));
      aim[1] += ((0.47 * down + y - cheerLift) * 0.001 - aim[1]) * (1 - Math.exp(-dt / 0.067));
    },
    get focus() {
      return focus;
    },
    get lidDrop() {
      return 0.015 + 0.08 * focus + 40 * movement.value[1];
    },
    get mm() {
      return movement.value.map((n) => n * 1000);
    },
  };
}

// Use bind-space coordinates so the skin texture follows the morphs.
function skinFinish(mesh) {
  const mat = (mesh.material = mesh.material.clone());
  mat.customProgramCacheKey = () => "tempo-dermis-1";
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 vRest;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest=position;");
    shader.fragmentShader =
      `
      varying vec3 vRest;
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
    ` +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
      #include <map_fragment>
      vec3 mm=vRest*1000.;
      vec2 planar=mm.xy+mm.z*vec2(.19,-.42);
      float fine=1.-smoothstep(.3,1.6,length(fwidth(planar)));
      float complexion=smoothstep(.016,.086,diffuseColor.r);
      float mottling=.12*marbling(planar*.54)+.08*marbling(planar*.18);
      float freckles=smoothstep(.26,.45,marbling(planar*1.57));
      float pores=marbling(planar*3.1);
      float shift=mottling+fine*(pores*.21-.23*freckles);
      diffuseColor.rgb *= (1.+shift)*vec3(.94,.96,1.0);
      diffuseColor.rgb += vec3(.003,.0017,.001);
      float lip=1.-smoothstep(.77,1.15,length((mm.xy-vec2(3.,1583.))/vec2(28.,10.)));
      float nose=1.-smoothstep(.53,1.25,length((mm.xy-vec2(3.,1627.))/vec2(15.,27.)));
    `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `
      #include <roughnessmap_fragment>
      roughnessFactor=mix(.64,.467-.084*lip-.063*nose+shift*.31,complexion);
    `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
      #include <normal_fragment_maps>
      vec3 grain=vec3(pores,marbling(planar*2.52+31.),marbling(planar*3.64+21.));
      normal=normalize(normal+fine*grain*.235);
    `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
      #if NUM_DIR_LIGHTS > 0
        float cosine=dot(normal,directionalLights[0].direction);
        float scatter=max(0.,(cosine+.35)/1.35)-max(0.,cosine);
        outgoingLight+=diffuseColor.rgb*vec3(.43,.18,.12)*scatter*complexion*directionalLights[0].color;
      #endif
      #include <opaque_fragment>
    `,
        );
  };
}
