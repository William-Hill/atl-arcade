import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { WHEEL_RADIUS, applyWheelSpin, createWheelSpin, findWheels, stepWheelSpin } from "./skate-wheels.js";

const rolling = (speed) => ({ state: "rolling", speed });

describe("stepWheelSpin", () => {
  it("rolls the wheels at speed / radius", () => {
    const s = stepWheelSpin(createWheelSpin(), rolling(3.6), 0.1);
    expect(s.rate).toBeCloseTo(-3.6 / WHEEL_RADIUS, 6);
    expect(s.angle).toBeCloseTo(-0.1 * (3.6 / WHEEL_RADIUS) + 2 * Math.PI * 2, 6);
  });

  it("keeps the angle in [0, 2 pi)", () => {
    let s = createWheelSpin();
    for (let i = 0; i < 100; i++) s = stepWheelSpin(s, rolling(8), 1 / 60);
    expect(s.angle).toBeGreaterThanOrEqual(0);
    expect(s.angle).toBeLessThan(2 * Math.PI);
  });

  it("turns the other way when the model faces back (ride backward)", () => {
    const fwd = stepWheelSpin(createWheelSpin(), rolling(2), 0.05, { facing: 0 });
    const back = stepWheelSpin(createWheelSpin(), rolling(2), 0.05, { facing: Math.PI });
    expect(back.rate).toBeCloseTo(-fwd.rate, 6);
  });

  it("lets the wheels coast down in the air and on a rail", () => {
    const start = stepWheelSpin(createWheelSpin(), rolling(5), 1 / 60);
    for (const state of ["air", "grind"]) {
      const s = stepWheelSpin(start, { state, speed: 5 }, 0.5);
      expect(Math.abs(s.rate)).toBeLessThan(Math.abs(start.rate));
      expect(Math.sign(s.rate)).toBe(Math.sign(start.rate));
    }
  });

  it("does not move with no time step", () => {
    const start = stepWheelSpin(createWheelSpin(), rolling(5), 1 / 60);
    expect(stepWheelSpin(start, rolling(5), 0).angle).toBe(start.angle);
  });
});

describe("findWheels and applyWheelSpin", () => {
  function rig() {
    const foot = new THREE.Bone();
    foot.name = "mixamorig:LeftFoot";
    const wheel = new THREE.Bone();
    wheel.name = "skate_wheel_L_front_a";
    wheel.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.3);
    foot.add(wheel);
    const root = new THREE.Group();
    root.add(foot);
    return { root, wheel };
  }

  it("finds only the wheel bones and keeps their rest rotation", () => {
    const { root, wheel } = rig();
    const wheels = findWheels(root);
    expect(wheels.map((w) => w.bone)).toEqual([wheel]);
    expect(wheels[0].rest.equals(wheel.quaternion)).toBe(true);
  });

  it("turns each wheel about its own +Y axis (the axle)", () => {
    const { root, wheel } = rig();
    const wheels = findWheels(root);
    applyWheelSpin(wheels, 1.2);
    const expected = wheels[0].rest.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 1.2));
    expect(wheel.quaternion.angleTo(expected)).toBeLessThan(1e-6);
    // The axle (local +Y) does not move.
    const axle = new THREE.Vector3(0, 1, 0).applyQuaternion(wheel.quaternion);
    const restAxle = new THREE.Vector3(0, 1, 0).applyQuaternion(wheels[0].rest);
    expect(axle.distanceTo(restAxle)).toBeLessThan(1e-6);
  });

  it("finds no wheels on a skater without them", () => {
    const root = new THREE.Group();
    root.add(new THREE.Bone());
    expect(findWheels(root)).toEqual([]);
  });
});
