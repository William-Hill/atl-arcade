import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { findFxBones } from "./anim-fx-rig.js";
import { FEEL } from "./effects/feel.js";
import { GRIND_CLIPS, groupOf } from "./skater-anim.js";

// Match the range of the landing puff, in m/s into the surface.
export function impactWeight(speed) {
  return MathUtils.smoothstep(speed, FEEL.dust.minFall, FEEL.dust.fullFall);
}

// Seconds. Allow more time to cross the legs or lift the free skate.
// Marcus leads with the right and has a longer reach on the jump.
const timing = {
  nia: { approach: 0.14, pop: 0.1, descent: 0.16, stumble: 0.08 },
  marcus: { approach: 0.13, pop: 0.24, descent: 0.18, stumble: 0.12 },
};

export function railTiming(name, clip) {
  const profile = timing[name];
  if (!profile) return null;
  const extra = clip === "grind_makio" || clip === "grind_unity" ? 0.02 : 0;
  return { ...profile, approach: profile.approach + extra, pop: profile.pop + extra };
}

// Bind coordinates in metres at the underside of each skate between
// the trucks. The compact boots are asymmetric, particularly on Marcus.
const plates = {
  nia: {
    hero: [[0.136, 0.040, 0.035], [-0.136, 0.040, 0.035]],
    compact: [[0.201, 0.073, 0.055], [-0.198, 0.072, 0.055]],
  },
  marcus: {
    hero: [[0.218, 0.059, 0.031], [-0.218, 0.059, 0.031]],
    compact: [[0.217, 0.078, 0.020], [-0.228, 0.076, 0.040]],
  },
};

// prepareGrindables strips the rendered tube radius. Carry that dimension
// only on the preview view's copy, leaving the sim and extra ledges alone.
export function previewRails(grindables, objects) {
  const radii = new Map(objects.filter(o => o.kind === "rail" && o.spline && o.radius > 0)
    .map(o => [o.id, o.radius]));
  return grindables.map(g => g.kind === "rail" && g.radius == null && radii.has(g.id)
    ? { ...g, radius: radii.get(g.id) } : g);
}

function acrossBar(clip, leading) {
  // Soul and Royale leave the other boot lengthwise. Makio lifts it.
  if (clip === "grind_royale") return !leading;
  return leading || clip === "grind_frontside" || clip === "grind_unity";
}

// Only the preview's lengthwise skate needs a side contact. Cache its
// rigid vertices in foot space, including tires, axles and toe stops.
function rigidSkate(meshes, foot) {
  const vertices = [];
  const point = new Vector3();
  for (const mesh of meshes) {
    const index = mesh.skeleton.bones.indexOf(foot);
    if (index < 0) continue;
    const inverse = mesh.skeleton.boneInverses[index].clone().multiply(mesh.bindMatrix);
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      if (skinIndex.getX(i) !== index || skinWeight.getX(i) !== 1) continue;
      point.fromBufferAttribute(position, i).applyMatrix4(inverse);
      vertices.push(point.x, point.y, point.z);
    }
  }
  return vertices;
}

// Cross-section of the eight-sided tube in level-view.js. Move outward
// until the deepest enclosed vertex reaches its face at the same height.
function sideContact(vertices, matrix, radius, sign) {
  const m = matrix.elements;
  let shift = 0;
  for (let i = 0; i < vertices.length; i += 3) {
    const x = vertices[i], y = vertices[i + 1], z = vertices[i + 2];
    const height = Math.abs(m[1]*x + m[5]*y + m[9]*z + m[13]);
    if (height >= radius) continue;
    const lateral = sign * (m[2]*x + m[6]*y + m[10]*z + m[14]);
    const edge = Math.min(radius - height * (Math.SQRT2 - 1), (radius - height) * (Math.SQRT2 + 1));
    if (lateral > -edge) shift = Math.max(shift, edge - lateral);
  }
  // Leave 0.05 mm for numerical error in the subsequent ankle solve.
  return Math.max(0, shift - 0.00005) * sign;
}

export function createRailMotion(root, model, legs, saveBone, moveAnkle) {
  if (!legs || !timing[model.name]) return null;
  const upper = findFxBones(root);
  if (!upper.Spine || !upper.Spine2 || !upper.Neck || !upper.LeftArm || !upper.RightArm) return null;
  const { left, right, hips } = legs;
  const feet = [left, right];
  const lead = model.name === "nia" ? 0 : 1;
  const { skeleton, bindMatrix } = model.skinnedMesh;
  const points = plates[model.name][model.controls ? "hero" : "compact"];
  const anchors = feet.map(({ foot }, i) => {
    const inverse = skeleton.boneInverses[skeleton.bones.indexOf(foot)];
    return new Vector3().fromArray(points[i]).applyMatrix4(bindMatrix).applyMatrix4(inverse);
  });
  const skateVertices = [];
  const local = new Matrix4();
  const dir = new Vector3();
  const sideOffsets = [new Vector3(), new Vector3()];
  const offsets = [new Vector3(), new Vector3()];
  const a = new Vector3();
  const pelvis = new Vector3();
  const q = new Quaternion();
  let drift = 0;
  let landing = null;

  function reset() {
    drift = 0;
    landing = null;
    for (const offset of [...offsets, ...sideOffsets]) offset.setScalar(0);
  }

  // The sim retains landFall after touchdown. Only consume it when
  // arriving from air, never on a later manual balance-out.
  function touchdown(action, anim, from, speed) {
    if (model.name !== "marcus") return;
    landing = null;
    action.timeScale = 1;
    if (!Number.isFinite(speed) || (from !== "jump" && groupOf(from) !== "trick")) return;
    const impact = impactWeight(speed);
    const stumble = anim.clip === "land_stumble";
    // Stretch the authored recovery along with its visual lock. The
    // stumble already sits lower and waves the arms for an extra 100 ms.
    const duration = anim.lock;
    anim.lock += 0.18 * impact - 0.06;
    action.timeScale = duration / anim.lock;
    landing = { action, clip: anim.clip, duration, depth: impact * (stumble ? 0.055 : 0.095) };
  }

  // Use the action clock so hit stop also freezes the knees. An
  // interruption carries only the outgoing share of the compression.
  function compression(blend) {
    if (!landing) return 0;
    const { action, clip, duration, depth } = landing;
    const weight = blend.weights[clip];
    if (!weight) {
      // Hit stop can hold the incoming stumble at zero for several frames.
      if (blend.target !== clip) landing = null;
      return 0;
    }
    const t = action.time;
    return depth * weight * MathUtils.smoothstep(t, 0, 0.09) * (1 - MathUtils.smoothstep(t, 0.09, duration));
  }

  // Tilt about the direction of travel in each joint's parent frame.
  function rock(bone, angle) {
    saveBone(bone);
    root.getWorldQuaternion(q);
    a.set(1, 0, 0).applyQuaternion(q);
    bone.parent.getWorldQuaternion(q);
    a.applyQuaternion(q.invert());
    bone.quaternion.premultiply(q.setFromAxisAngle(a, angle));
  }

  function balance(state, blend, rail) {
    let weight = 0;
    for (const clip of GRIND_CLIPS) weight += blend.weights[clip] ?? 0;
    const depth = compression(blend);
    if (!weight && !depth) return;
    const riding = state.state === "grind";
    if (riding) drift = state.grind?.balance ?? 0;
    const amount = drift * weight;
    const targets = feet.map(({ foot }, i) => {
      const offset = offsets[i];
      const sideOffset = sideOffsets[i];
      foot.getWorldPosition(a);
      if (riding) {
        offset.setScalar(0);
        sideOffset.setScalar(0);
        // The wheels can straddle a narrow rail. On a broad ledge
        // keep the authored wheel height instead.
        // Release a skate with the outgoing stance when a late flick
        // changes which boots cross the bar.
        let support = 0;
        // Greybox uses a 50 mm radius tube. In the preview, put the
        // transverse plate on the crown of wider bars. Keep the existing
        // narrow-rail solution, free foot and ledge height unchanged.
        const wide = model.trickPreview && rail?.radius > 0.03 && rail.radius <= 0.05;
        if (rail?.kind === "rail" && (rail.radius <= 0.03 || wide)) {
          for (const clip of GRIND_CLIPS) {
            if (acrossBar(clip, i === lead)) support += blend.weights[clip] ?? 0;
          }
        }
        const parallel = blend.weights[i === lead ? "grind_royale" : "grind_soul"] ?? 0;
        // The cross-section is constant along a straight, level bar only.
        // A sampled curve or kink can turn under the toe even with zero rise.
        const straight = rail?.points?.length === 2 && rail.points[0][1] === rail.points[1][1];
        if (wide && straight && rail.kind === "rail" && parallel > 0.82 && !support && !state.velocity?.[1]) {
          const vertices = skateVertices[i] ??= rigidSkate(model.skinnedMeshes, foot);
          local.copy(root.matrixWorld).invert().multiply(foot.matrixWorld);
          // The presentation root can still be easing onto the rail.
          if (state.position) {
            root.worldToLocal(dir.fromArray(state.position));
            local.elements[13] -= dir.y;
            local.elements[14] -= dir.z;
          }
          const side = Math.sign(dir.copy(anchors[i]).applyMatrix4(local).z);
          sideOffset.z = sideContact(vertices, local, rail.radius, side) * MathUtils.smoothstep(parallel, 0.82, 1);
          // Let the trailing Soul toe clear the crossing boot during entry.
          if (i !== lead) sideOffset.x = -Math.abs(sideOffset.z) * 0.35;
        }
        if (support) {
          offset.copy(anchors[i]).applyMatrix4(foot.matrixWorld);
          root.worldToLocal(offset);
          // Centering both crossed skates on a wide bar can overlap the
          // boots. Give Unity at least 13 cm each side of the rail origin
          // along the stride, preserving a wider authored split.
          const unity = wide ? (blend.weights.grind_unity ?? 0) / support : 0;
          const sign = i === lead ? 1 : -1;
          const shift = sign * Math.min(0, sign * offset.x - 0.13) * unity;
          const velocity = state.velocity;
          if (velocity?.[1]) {
            const horizontal = Math.hypot(velocity[0], velocity[2]);
            if (horizontal > 0) offset.y -= (offset.x - shift) * velocity[1] / horizontal;
          }
          if (wide) offset.y -= rail.radius;
          offset.x = shift;
          // Fade the correction in only as the boot turns across the bar.
          offset.multiplyScalar(-MathUtils.smoothstep(weight, 0.5, 1) * (support / weight));
        }
      }
      root.worldToLocal(a);
      a.addScaledVector(offset, weight);
      // Release the side contact early as the stance opens on dismount.
      a.addScaledVector(sideOffset, riding ? weight : weight * MathUtils.smoothstep(weight, 0.66, 1));
      return root.localToWorld(a).toArray();
    });
    for (const bone of legs.all) saveBone(bone);
    hips.getWorldPosition(pelvis);
    root.worldToLocal(pelvis);
    pelvis.z += 0.09 * amount;
    pelvis.y -= 0.035 * amount ** 2 + depth;
    root.localToWorld(pelvis);
    hips.position.copy(hips.parent.worldToLocal(pelvis));
    moveAnkle(left, targets[0]);
    moveAnkle(right, targets[1]);
    if (!amount) return;
    rock(upper.Spine, -0.17 * amount);
    rock(upper.Spine2, -0.09 * amount);
    rock(upper.Neck, 0.19 * amount);
    rock(upper.LeftArm, -0.24 * amount);
    rock(upper.RightArm, -0.24 * amount);
  }

  return { balance, reset, touchdown };
}
