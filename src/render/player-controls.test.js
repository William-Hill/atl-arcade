import { describe, expect, it } from "vitest";
import { Bone, BufferGeometry, Float32BufferAttribute, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from "three";
import { rigidWheelProbe, spreadOf } from "./player-controls.js";

// #700: the animation lab reads the lowest and the highest wheel of each
// skate. Wheels 0 to 3 are on the left skate, and 4 to 7 are on the right.
describe("spreadOf", () => {
  it("gives the lowest and the highest wheel of each skate", () => {
    const ids = [0, 0, 1, 2, 3, 4, 5, 6, 7, 7];
    const heights = [0.03, 0.001, 0.002, 0.004, 0.003, -0.01, 0.02, 0, 0.05, 0.01];
    const [left, right] = spreadOf(ids, heights);
    expect(left).toEqual({ low: 0.001, high: 0.004 });
    expect(right).toEqual({ low: -0.01, high: 0.02 });
  });

  it("shows a skate that does not tilt on a slope", () => {
    // The lowest wheel touches, but the wheels up the slope are in the ramp.
    const [left] = spreadOf([0, 1, 2, 3], [0.0005, 0.0005, -0.09, -0.09]);
    expect(left.high).toBe(0.0005);
    expect(left.low).toBe(-0.09);
  });

  it("ignores a vertex with no ground and gives null for a skate with no wheel", () => {
    const [left, right] = spreadOf([0, 1], [NaN, 0.01]);
    expect(left).toEqual({ low: 0.01, high: 0.01 });
    expect(right).toBeNull();
  });
});

describe("rigid wheel contacts", () => {
  function rig() {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([1, 0.3, 1, 0.9, 0, -1, -0.3, 0, 1], 3));
    geometry.setAttribute("skinIndex", new Uint16BufferAttribute([0,1,0,0, 0,1,0,0, 1,0,0,0], 4));
    geometry.setAttribute("skinWeight", new Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0], 4));
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = [new Float32BufferAttribute(new Array(9).fill(0), 3)];
    const mesh = new SkinnedMesh(geometry);
    mesh.position.set(1, -2, 3);
    const bones = [new Bone(), new Bone()];
    mesh.add(...bones);
    mesh.updateMatrixWorld(true);
    mesh.bind(new Skeleton(bones));
    mesh.morphTargetInfluences[0] = 1;
    return mesh;
  }

  it("matches Three for every vertex across changing poses, scale and root transforms", () => {
    const mesh = rig();
    const probe = rigidWheelProbe(mesh);
    for (const angle of [0.12, -0.42, 0.9]) {
      mesh.rotation.y = angle;
      mesh.skeleton.bones[0].rotation.x = angle;
      mesh.skeleton.bones[1].scale.y = 1 + angle;
      mesh.updateMatrixWorld(true);
      probe.refresh();
      for (let i = 0; i < 3; i++) {
        expect(probe.read(i, new Vector3()).toArray()).toEqual(mesh.getVertexPosition(i, new Vector3()).toArray());
      }
    }
  });

  it("uses generic skinning for weighted or morphing wheels", () => {
    const mesh = rig();
    mesh.geometry.attributes.skinWeight.setXY(0, 0.75, 0.25);
    expect(rigidWheelProbe(mesh)).toBeNull();
    mesh.geometry.attributes.skinWeight.setXY(0, 1, 0);
    mesh.geometry.morphAttributes.position[0].setZ(2, 0.001);
    expect(rigidWheelProbe(mesh)).toBeNull();
    mesh.geometry.morphAttributes.position[0].setZ(2, 0);
    mesh.geometry.morphTargetsRelative = false;
    expect(rigidWheelProbe(mesh)).toBeNull();
  });
});
