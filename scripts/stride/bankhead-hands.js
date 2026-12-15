import { Line3, MathUtils, Vector3 } from "three";

function bindPosition(skeleton, joint) {
  const inverse = skeleton.boneInverses[skeleton.bones.indexOf(joint)];
  return new Vector3().setFromMatrixPosition(inverse.clone().invert());
}

// Marcus's desktop hand is rigidly weighted to the wrist. Reuse the
// Bankhead clip's finger curls by splitting that weight along each digit
// in bind space, as in skater_hands.py. Only edit the replay's copy.
function weightFingers(mesh, hand, chains) {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const { bones } = mesh.skeleton;
  const wrist = bones.indexOf(hand);
  const fingers = chains.map(chain => {
    const indices = [wrist, ...chain.map(joint => bones.indexOf(joint))];
    const points = chain.map(joint => bindPosition(mesh.skeleton, joint));
    const axis = new Line3(points[0], points[3]);
    const direction = axis.delta(new Vector3()).normalize();
    return { axis, direction, indices, points };
  });
  const point = new Vector3();
  const nearest = new Vector3();
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) !== wrist || skinWeight.getX(i) < 1) continue;
    point.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix);
    let closest;
    let distance = Infinity;
    for (const finger of fingers) {
      finger.axis.closestPointToPoint(point, true, nearest);
      const d = nearest.distanceToSquared(point);
      if (d < distance) {
        closest = finger;
        distance = d;
      }
    }
    const { indices, points, direction } = closest;
    const along = point.dot(direction);
    for (let joint = 2; joint >= 0; joint--) {
      const blend = MathUtils.smoothstep(along - points[joint].dot(direction), -0.012, 0.012);
      if (!blend) continue;
      skinIndex.setXYZW(i, indices[joint], indices[joint + 1], 0, 0);
      skinWeight.setXYZW(i, 1 - blend, blend, 0, 0);
      break;
    }
  }
}

// A keyed finger joint can curl even when the skin stays open. Track the
// actual vertex nearest each fingertip in the rest pose on either rig.
function fingertip(meshes, joint) {
  const target = bindPosition(meshes[0].skeleton, joint);
  const point = new Vector3();
  let closest;
  let distance = Infinity;
  for (const mesh of meshes) {
    const { position } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix);
      const d = point.distanceToSquared(target);
      if (d < distance) {
        closest = { mesh, i };
        distance = d;
      }
    }
  }
  const { mesh, i } = closest;
  return () => mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
}

export function bankheadHands(model, bone, repairWeights) {
  const mesh = model.skinnedMesh;
  if (repairWeights) mesh.geometry = mesh.geometry.clone();
  const hands = ["Left", "Right"].map(side => {
    const hand = bone(side + "Hand");
    const chains = ["Thumb", "Index", "Middle", "Ring", "Pinky"].map(name =>
      [1, 2, 3, 4].map(n => bone(side + "Hand" + name + n)));
    if (repairWeights) weightFingers(mesh, hand, chains);
    const [thumb, ...fingers] = chains.map(chain => ({
      base: chain[0],
      read: fingertip(model.skinnedMeshes, chain[3]),
    }));
    return { hand, thumb, fingers, indexBend: chains[1][2] };
  });
  const wrist = new Vector3();
  const knuckle = new Vector3();
  const axis = new Vector3();
  return () => {
    model.root.updateMatrixWorld(true);
    let extension = -Infinity;
    let thumbGap = 0;
    for (const { hand, thumb, fingers, indexBend } of hands) {
      hand.getWorldPosition(wrist);
      for (const { base, read } of fingers) {
        base.getWorldPosition(knuckle);
        axis.subVectors(knuckle, wrist).normalize();
        // Negative when the fingertip curls back behind its knuckle.
        extension = Math.max(extension, read().sub(knuckle).dot(axis));
      }
      thumbGap = Math.max(thumbGap, thumb.read().distanceTo(indexBend.getWorldPosition(knuckle)));
    }
    return { extension, thumbGap };
  };
}
