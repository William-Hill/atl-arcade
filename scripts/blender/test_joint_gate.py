"""Unit tests for joint_gate.py. Run: python3 -m unittest scripts/blender/test_joint_gate.py"""
from pathlib import Path
import copy
import sys
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import joint_gate as jg  # noqa: E402

DATA = jg.load_limits()


def rot(axis, deg):
    v = np.array(jg.AXES[axis]) * np.radians(deg)
    return jg._rodrigues(v[None])[0]


def frames(*mats):
    return np.array(mats)


# A small rig in the rest pose of the skaters: the bone direction is the
# local y axis. A leg bone points down, a left arm bone points to the left,
# and a foot bone points to the front (-y).
DOWN = np.array([[1.0, 0, 0], [0, 0, 1], [0, -1, 0]])   # local y = -z
LEFT = np.array([[0.0, 1, 0], [-1, 0, 0], [0, 0, 1]])   # local y = +x
RIGHT = jg.MIRROR @ LEFT @ jg.MIRROR                    # local y = -x
FRONT = np.array([[1.0, 0, 0], [0, -1, 0], [0, 0, -1]])  # local y = -y
UP = np.array([[1.0, 0, 0], [0, 0, -1], [0, 1, 0]])     # local y = +z (the hips and the spine)
EYE = np.eye(3)


def measure(joint, rest, turn, parent_rest=EYE, parent=None):
    """The reading of a joint after the armature-space turn `turn`."""
    prof = DATA["profiles"][DATA["joints"][joint]]
    R = frames(turn @ rest)
    Rp = frames(parent_rest if parent is None else parent)
    return {k: float(v[0]) for k, v in jg.measure_joint(joint, prof, R, Rp, rest, parent_rest).items()}


class DataFileTests(unittest.TestCase):
    def test_the_data_file_is_valid(self):
        self.assertEqual(jg.validate_limits(DATA), [])

    def test_each_mixamo_joint_has_a_profile(self):
        self.assertEqual(len(DATA["joints"]), 65)
        self.assertEqual(jg.missing_joints(DATA, ["mixamorig:" + j for j in DATA["joints"]]), [])
        self.assertEqual(jg.missing_joints(DATA, ["mixamorig:Tail", "Hips"]), ["Tail"])

    def test_a_profile_without_a_source_or_a_reason_is_a_problem(self):
        bad = copy.deepcopy(DATA)
        del bad["profiles"]["hip"]["dof"]["flexion"]["source"]
        del bad["profiles"]["hip"]["dof"]["flexion"]["reason"]
        bad["joints"]["LeftLeg"] = "nothing"
        problems = jg.validate_limits(bad)
        self.assertTrue(any("hip flexion has no source" in p for p in problems))
        self.assertTrue(any("unknown profile nothing" in p for p in problems))

    def test_a_range_must_include_the_rest_pose(self):
        bad = copy.deepcopy(DATA)
        bad["profiles"]["knee"]["dof"]["flexion"]["min"] = 5
        self.assertTrue(any("rest pose" in p for p in jg.validate_limits(bad)))


class MeasureTests(unittest.TestCase):
    def test_rest_pose_reads_zero(self):
        for joint, rest in (("LeftUpLeg", DOWN), ("LeftLeg", DOWN), ("LeftFoot", FRONT), ("Spine", UP)):
            for v in measure(joint, rest, EYE).values():
                self.assertAlmostEqual(v, 0.0, places=6)

    def test_hip_flexion_and_abduction_signs(self):
        # The thigh to the front (-y): a turn of -60 about x.
        m = measure("LeftUpLeg", DOWN, rot("x", -60))
        self.assertAlmostEqual(m["flexion"], 60, places=4)
        self.assertAlmostEqual(m["abduction"], 0, places=4)
        # The left thigh to the left (+x): a turn of -30 about y.
        m = measure("LeftUpLeg", DOWN, rot("y", -30))
        self.assertAlmostEqual(m["abduction"], 30, places=4)

    def test_the_right_side_is_mirrored(self):
        # The right thigh to the right (-x) is abduction also.
        m = measure("RightUpLeg", DOWN, rot("y", 30))
        self.assertAlmostEqual(m["abduction"], 30, places=4)
        self.assertAlmostEqual(m["flexion"], 0, places=4)

    def test_twist_is_separate_from_swing(self):
        m = measure("LeftUpLeg", DOWN, rot("x", -40) @ rot("z", 25))
        self.assertAlmostEqual(m["flexion"], 40, places=4)
        self.assertAlmostEqual(abs(m["twist"]), 25, places=4)

    def test_the_parent_pose_does_not_change_the_reading(self):
        body = rot("z", 70) @ rot("x", 20)
        m = measure("LeftLeg", DOWN, body @ rot("x", 90), parent_rest=DOWN, parent=body @ DOWN)
        self.assertAlmostEqual(m["flexion"], 90, places=4)
        self.assertAlmostEqual(m["off_hinge"], 0, places=4)

    def test_the_bone_roll_does_not_change_the_reading(self):
        rolled = DOWN @ rot("y", 33)  # the same direction, another roll
        m = measure("LeftLeg", rolled, rot("x", 90), parent_rest=rolled, parent=rolled)
        self.assertAlmostEqual(m["flexion"], 90, places=4)

    def test_a_knee_bent_to_the_side_is_off_its_hinge(self):
        m = measure("LeftLeg", DOWN, rot("y", 60))
        self.assertAlmostEqual(m["off_hinge"], 90, places=4)
        # A small bend has no clear axis.
        self.assertEqual(measure("LeftLeg", DOWN, rot("y", 10))["off_hinge"], 0.0)

    def test_the_arm_swing_is_read_from_the_side_of_the_body(self):
        # T-pose: abduction 90. Arm down at the side: 0.
        self.assertAlmostEqual(measure("LeftArm", LEFT, EYE)["abduction"], 90, places=4)
        m = measure("LeftArm", LEFT, rot("y", 90))
        self.assertAlmostEqual(m["abduction"], 0, places=4)
        self.assertAlmostEqual(m["flexion"], 0, places=4)
        # Straight to the front: flexion 90. Straight to the back: -90.
        self.assertAlmostEqual(measure("LeftArm", LEFT, rot("z", -90))["flexion"], 90, places=4)
        self.assertAlmostEqual(measure("LeftArm", LEFT, rot("z", 90))["flexion"], -90, places=4)
        self.assertAlmostEqual(measure("RightArm", RIGHT, rot("z", -90))["flexion"], -90, places=4)

    def test_ankle_signs(self):
        self.assertAlmostEqual(measure("LeftFoot", FRONT, rot("x", 30))["plantarflexion"], 30, places=4)
        self.assertAlmostEqual(measure("LeftFoot", FRONT, rot("x", -30))["plantarflexion"], -30, places=4)

    def test_step_angles(self):
        R = frames(EYE, rot("z", 10), rot("z", 185), rot("z", 185))
        np.testing.assert_allclose(jg.step_angles(R), [10, 175, 0], atol=1e-6)


def clip(turns=None, skate_z=None, n=4):
    """A sample of a leg and an arm; `turns` = {joint: [turn at each frame]}."""
    rest = {"Hips": UP, "LeftArm": LEFT}
    parent = {"Hips": None, "LeftArm": "Hips"}
    order = ["Hips", "LeftArm"]
    for side in ("Left", "Right"):
        chain = [side + b for b in ("UpLeg", "Leg", "Foot", "ToeBase")]
        rest.update({chain[0]: DOWN, chain[1]: DOWN, chain[2]: FRONT, chain[3]: FRONT})
        parent.update(dict(zip(chain, ["Hips"] + chain[:3])))
        order += chain
    turns = turns or {}
    rot_out = {j: [] for j in order}
    for f in range(n):
        world = {}
        for j in order:
            base = world[parent[j]] @ rest[parent[j]].T if parent[j] else EYE
            # The turn is in armature axes, after the parent.
            world[j] = base @ turns.get(j, [EYE] * n)[f] @ rest[j]
            rot_out[j].append(world[j])
    return {"rot": {j: np.array(v) for j, v in rot_out.items()}, "rest": rest, "parent": parent,
            "skate_z": skate_z or {"Left": [0.0] * n, "Right": [0.0] * n}}


class EvaluateTests(unittest.TestCase):
    def test_the_rest_pose_passes(self):
        r = jg.evaluate_clip(DATA, clip())
        self.assertEqual(r["status"], "PASS")
        self.assertEqual(r["fail"], [])

    def test_a_normal_stance_passes(self):
        turns = {"LeftUpLeg": [rot("x", -60)] * 4, "LeftLeg": [rot("x", 100)] * 4, "LeftFoot": [rot("x", -35)] * 4}
        self.assertEqual(jg.evaluate_clip(DATA, clip(turns))["status"], "PASS")

    def test_a_joint_over_its_limit_fails_with_the_worst_frame(self):
        turns = {"LeftFoot": [EYE, rot("x", -30), rot("x", -80), rot("x", -60)]}
        r = jg.evaluate_clip(DATA, clip(turns))
        self.assertEqual(r["status"], "FAIL")
        self.assertEqual(r["worst"]["check"], "joint limit")
        self.assertEqual(r["worst"]["name"], "LeftFoot plantarflexion min")
        self.assertEqual(r["worst"]["frame"], 2)
        self.assertAlmostEqual(r["worst"]["value"], -80.0)
        self.assertAlmostEqual(r["worst"]["ratio"], 80 / 50, places=3)

    def test_an_ankle_flip_between_2_frames_fails(self):
        turns = {"LeftFoot": [EYE, EYE, rot("z", 175), rot("z", 175)]}
        r = jg.evaluate_clip(DATA, clip(turns))
        flips = [x for x in r["fail"] if x["check"] == "ankle flip"]
        self.assertEqual(len(flips), 1)
        self.assertEqual(flips[0]["frame"], 2)
        self.assertAlmostEqual(flips[0]["value"], 175.0)

    def test_a_slow_ankle_turn_in_range_is_not_a_flip(self):
        turns = {"LeftFoot": [rot("x", a) for a in (0, 20, 40, 60)]}
        self.assertEqual(jg.evaluate_clip(DATA, clip(turns))["status"], "PASS")

    def test_a_wheel_flip_fails_when_the_ankle_does_not_move(self):
        # The whole leg turns half a turn in 1 frame: the ankle is still.
        turns = {"LeftUpLeg": [EYE, EYE, rot("z", 20), rot("z", 20)], "Hips": [EYE, EYE, rot("z", 120), rot("z", 120)]}
        r = jg.evaluate_clip(DATA, clip(turns))
        kinds = {x["check"] for x in r["fail"]}
        self.assertIn("wheel flip", kinds)
        self.assertNotIn("ankle flip", kinds)

    def test_a_body_spin_of_a_normal_speed_is_not_a_wheel_flip(self):
        turns = {"Hips": [rot("z", 60 * f) for f in range(4)]}
        self.assertEqual(jg.evaluate_clip(DATA, clip(turns))["status"], "PASS")

    def test_a_skate_below_the_ground_fails_over_5_mm(self):
        ok = jg.evaluate_clip(DATA, clip(skate_z={"Left": [0.0, -0.004, 0.0, 0.01], "Right": [0.0] * 4}))
        self.assertEqual(ok["status"], "PASS")
        bad = jg.evaluate_clip(DATA, clip(skate_z={"Left": [0.0, -0.004, -0.012, 0.01], "Right": [0.0] * 4}))
        self.assertEqual(bad["status"], "FAIL")
        self.assertEqual(bad["worst"]["check"], "ground")
        self.assertEqual(bad["worst"]["frame"], 2)
        self.assertAlmostEqual(bad["worst"]["value"], 0.012)

    def test_a_value_that_is_not_a_number_fails(self):
        s = clip()
        s["rot"]["LeftLeg"][2, 0, 0] = np.nan
        r = jg.evaluate_clip(DATA, s)
        self.assertEqual(r["status"], "FAIL")
        self.assertEqual(r["worst"]["check"], "data")
        self.assertEqual(r["worst"]["name"], "LeftLeg rotation is not a number")
        self.assertEqual(r["worst"]["frame"], 2)
        r = jg.evaluate_clip(DATA, clip(skate_z={"Left": [0.0, np.nan, 0.0, 0.0], "Right": [0.0] * 4}))
        self.assertEqual(r["status"], "FAIL")
        self.assertEqual(r["worst"]["name"], "Left skate height is not a number")

    def test_a_missing_foot_bone_or_a_skate_with_no_vertices_fails(self):
        s = clip()
        for d in (s["rot"], s["rest"], s["parent"]):
            del d["RightToeBase"], d["RightFoot"]
        r = jg.evaluate_clip(DATA, s)
        self.assertEqual(r["status"], "FAIL")
        self.assertIn("RightFoot is not in the rig", [x["name"] for x in r["fail"]])
        r = jg.evaluate_clip(DATA, clip(skate_z={"Left": [0.0] * 4, "Right": []}))
        self.assertEqual(r["status"], "FAIL")
        self.assertIn("Right skate has no vertices", [x["name"] for x in r["fail"]])

    def test_the_worst_frame_is_the_first_of_equal_frames(self):
        tiny = jg._rodrigues(np.array([[1e-9, 0.0, 0.0]]))[0]
        turns = {"LeftFoot": [EYE, rot("x", -80), tiny @ rot("x", -80), rot("x", -80)]}
        self.assertEqual(jg.evaluate_clip(DATA, clip(turns))["worst"]["frame"], 1)

    def test_the_loop_seam_is_in_the_result(self):
        turns = {"LeftArm": [rot("y", a) for a in (0, 10, 20, 30)]}
        self.assertAlmostEqual(jg.evaluate_clip(DATA, clip(turns))["loop_seam_max_deg"], 30.0)
        self.assertEqual(jg.evaluate_clip(DATA, clip())["loop_seam_max_deg"], 0.0)

    def test_an_end_marker_must_stay_at_rest(self):
        s = clip()
        s["rest"]["LeftToe_End"] = FRONT
        s["parent"]["LeftToe_End"] = "LeftToeBase"
        s["rot"]["LeftToe_End"] = np.array([rot("x", 5) @ FRONT] * 4)
        r = jg.evaluate_clip(DATA, s)
        self.assertEqual(r["status"], "FAIL")
        self.assertTrue(r["worst"]["name"].startswith("LeftToe_End"))


if __name__ == "__main__":
    unittest.main()
