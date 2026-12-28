import { Bone, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { danceTrials, jamPhrase } from "./dance-trials.js";

describe("optional dance trials", () => {
  it("keeps the shared source array and unrelated moves intact", () => {
    const animations = Object.freeze(["coast", "dance_spin", "dance_swagsurf", "dance_jamstep"]
      .map(name => Object.freeze({ name })));
    const model = { name:"marcus", animations };
    for (const flag of [null, "0", "unknown", "jamgroove"]) {
      const clips = danceTrials(model, flag);
      expect(clips).toHaveLength(animations.length);
      for (const [i, original] of animations.entries()) expect(clips[i]).toBe(original);
    }
  });

  it.each([false,true])("closes the two-beat transfer with trailing hands (step %s)", step => {
    const at = beat => jamPhrase(beat,step);
    expect(at(0).shift).toBe(-1);
    expect(at(1).shift).toBe(1);
    expect(at(2).shift).toBe(-1);
    expect(at(0.5).dip).toBeCloseTo(0);
    expect(at(0).reach).toBeCloseTo(at(2).reach);
    expect(at(0.05).reach).toBeLessThan(at(0).reach);
    expect(at(1.05).reach).toBeGreaterThan(at(1).reach);
  });
});

describe("Nia's optional Cross Step clearance (#627)", () => {
  function fixture(small, trial = "crisscross", name = "nia") {
    const root = new Bone();
    function side(prefix, z) {
      const upLeg = new Bone(), leg = new Bone(), foot = new Bone();
      root.add(upLeg);
      upLeg.add(leg);
      leg.add(foot);
      foot.name = prefix + "Foot";
      upLeg.position.set(0, 1, z);
      leg.position.set(0.18, -0.4, 0);
      foot.position.set(-0.18, -0.4, 0);
      return { upLeg, leg, foot };
    }
    const left = side("Left", -0.03), right = side("Right", 0.03);
    const bones = [left.foot, right.foot];
    const model = { name, animations: [], skinnedMesh: { skeleton: { bones } } };
    danceTrials(model, trial, small);
    return { root, left, right, clear: model.clearCross };
  }

  it("leaves unrelated trials and Marcus alone", () => {
    expect(fixture(false, "jamstep").clear).toBeUndefined();
    expect(fixture(true, "1", "marcus").clear).toBeUndefined();
  });

  it("raises a pitched toe stop on Push entry and saves the ankle", () => {
    const rig = fixture(false);
    rig.left.foot.rotation.z = -0.51;
    const saved = [];
    rig.clear(rig, 0.1, 0, bone => saved.push(bone));
    const toe = new Vector3(0.18, -0.12, 0);
    expect(rig.left.foot.localToWorld(toe).y).toBeGreaterThan(0);
    expect(saved).toContain(rig.left.foot);
  });

  it("opens the blend across the heading and keeps the compact left lead", () => {
    const rig = fixture(true, "1");
    rig.root.rotation.y = Math.PI / 2;
    const before = rig.left.leg.quaternion.clone();
    rig.clear(rig, 0.5, rig.root.rotation.y, () => {});
    const left = rig.left.foot.getWorldPosition(new Vector3());
    const right = rig.right.foot.getWorldPosition(new Vector3());
    expect(right.x - left.x).toBeGreaterThan(0.12);
    expect(left.z).toBeLessThan(right.z);
    expect(rig.left.leg.quaternion.equals(before)).toBe(true);
  });
});
