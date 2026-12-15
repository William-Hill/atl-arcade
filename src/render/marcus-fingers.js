import { BufferGeometry, Line3, MathUtils, Vector3 } from "three";

// Chase detail already owns a geometry and swaps its index at distance.
// Viewers and replays share the GLB buffers through a private wrapper.
export function prepareFingers(mesh, bone, hasPrivateGeometry = false) {
  if (!hasPrivateGeometry) {
    const source = mesh.geometry;
    const geometry = new BufferGeometry();
    geometry.attributes = { ...source.attributes };
    geometry.setIndex(source.index);
    geometry.morphAttributes = source.morphAttributes;
    geometry.morphTargetsRelative = source.morphTargetsRelative;
    geometry.groups = source.groups.slice();
    mesh.geometry = geometry;
  }
  const { geometry } = mesh;
  for (const key of ["skinIndex", "skinWeight"]) geometry.setAttribute(key, geometry.attributes[key].clone());
  for (const side of ["Left", "Right"]) {
    weightFingers(mesh, bone(side + "Hand"), fingerChains(bone, side));
  }
}

export function fingerChains(bone, side) {
  return ["Thumb", "Index", "Middle", "Ring", "Pinky"].map(name =>
    [1, 2, 3, 4].map(n => bone(side + "Hand" + name + n)));
}

export function bindPosition(skeleton, joint) {
  const inverse = skeleton.boneInverses[skeleton.bones.indexOf(joint)];
  return new Vector3().setFromMatrixPosition(inverse.clone().invert());
}

// Marcus's desktop hand is rigidly weighted to the wrist. Reuse the
// Bankhead clip's finger curls by splitting that weight along each digit
// in bind space, as in skater_hands.py. Only edit the player’s private skin attributes.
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
