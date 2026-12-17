import { Vector3 } from "three";
import { bindPosition, fingerChains, prepareFingers } from "../../src/render/marcus-fingers.js";

// A keyed finger joint can curl even when the skin stays open. Track the
// actual vertex nearest each fingertip in the rest pose on either rig.
export function fingertip(meshes, joint) {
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
  if (repairWeights) prepareFingers(model.skinnedMesh, bone);
  const hands = ["Left", "Right"].map(side => {
    const hand = bone(side + "Hand");
    const chains = fingerChains(bone, side);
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
