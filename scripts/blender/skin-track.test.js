import { expect, it } from "vitest";
import { Quaternion, Vector3 } from "three";
import { poseTrack } from "./skin-track.js";

const values = { getElement: i => [[1, 1, 1], [1, 2, 1], [1, 3, 1]][i] };
it("holds STEP shin scale up to each key and clamps both ends", () => {
  const scale = new Vector3();
  const track = poseTrack(scale, [1, 2, 3], values, "STEP");
  expect([0, 1, 1.99, 2, 2.5, 3, 4].map(t => {
    track.apply(t);
    return scale.y;
  })).toEqual([1, 1, 1, 2, 2, 3, 3]);
});

it("blends only linear translations and rotations", () => {
  const position = new Vector3();
  poseTrack(position, [1, 2], values, "LINEAR").apply(1.5);
  expect(position.y).toBe(1.5);
  const q = new Quaternion();
  const rotations = { getElement: i => i ? [0, 2, 0, 0] : [0, 0, 0, 2] };
  poseTrack(q, [1, 2], rotations, "STEP").apply(1.5);
  expect(q.toArray()).toEqual([0, 0, 0, 1]);
  poseTrack(q, [1, 2], rotations, "LINEAR").apply(1.5);
  expect(q.y).toBeCloseTo(Math.SQRT1_2);
  expect(q.w).toBeCloseTo(Math.SQRT1_2);
});

it("rejects spline data instead of consuming tangents as poses", () => {
  expect(() => poseTrack(new Vector3(), [1, 2], values, "CUBICSPLINE")).toThrow(/Unsupported/);
});
