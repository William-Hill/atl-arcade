"""Unit tests for skin_strain.py. Run: python3 -m unittest scripts/blender/test_skin_strain.py"""
from pathlib import Path
import sys
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import skin_strain as ss  # noqa: E402


class MarcusKitTest(unittest.TestCase):
    def test_old_and_current_layouts_have_separate_limits(self):
        for parts in (ss.MARCUS_PARTS, ss.MARCUS_KIT):
            self.assertEqual(ss.marcus_parts_for(reversed(parts)), parts)
            with self.assertRaises(ValueError):
                ss.marcus_parts_for(parts[:-1])
        self.assertTrue(set(ss.MARCUS_KIT).isdisjoint(ss.MARCUS_PARTS))


def strip(n=200, spacing=0.01):
    """A strip of n quads along x: 2n+2 vertices, all weighted to bone 0."""
    xs = np.arange(n + 1) * spacing
    rest = np.concatenate([np.stack([xs, np.zeros_like(xs), np.zeros_like(xs)], 1),
                           np.stack([xs, np.full_like(xs, spacing), np.zeros_like(xs)], 1)])
    edges = []
    for i in range(n):
        edges += [(i, i + 1), (n + 1 + i, n + 2 + i), (i, n + 1 + i)]
    edges.append((n, 2 * n + 1))
    weights = np.zeros((len(rest), 2))
    weights[:, 0] = 1
    return rest, np.array(edges), weights


class RegionTests(unittest.TestCase):
    def test_region_bones_match_without_prefix(self):
        bones = ["mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                 "mixamorig:LeftHandIndex1", "mixamorig:LeftShoulder", "mixamorig:RightUpLeg",
                 "mixamorig:RightLeg", "LeftLeg"]
        regions = ss.region_bones(bones)
        self.assertEqual(regions["upper_arm_L"], [0])
        self.assertEqual(regions["forearm_L"], [1])
        self.assertEqual(regions["hand_L"], [2, 3])
        self.assertEqual(regions["shoulder_L"], [4])
        self.assertEqual(regions["thigh_R"], [5])
        self.assertEqual(regions["shin_R"], [6])
        self.assertEqual(regions["shin_L"], [7])
        self.assertEqual(regions["hand_R"], [])
        self.assertEqual(len(regions), 12)

    def test_region_edges_use_weight_and_rest_length(self):
        rest, edges, weights = strip(10)
        weights[:, 0] = 0
        weights[:3, 0] = 1  # vertices 0..2 are in the region
        picked, lengths = ss.region_edges(edges, rest, weights, [0])
        self.assertTrue(len(picked) > 0)
        for a, b in picked:
            self.assertTrue(a < 3 or b < 3)
        self.assertTrue(np.all(lengths > ss.MIN_REST_LENGTH))
        picked, _ = ss.region_edges(edges, rest, weights, [0], min_length=1.0)
        self.assertEqual(len(picked), 0)


class StrainTests(unittest.TestCase):
    def test_rest_pose_passes(self):
        rest, edges, weights = strip()
        picked, lengths = ss.region_edges(edges, rest, weights, [0])
        p99, p01, high, low = ss.strain(rest, picked, lengths)
        self.assertAlmostEqual(p99, 1)
        self.assertAlmostEqual(p01, 1)
        self.assertEqual(ss.frame_failures(p99, p01), [])

    def test_rigid_motion_passes(self):
        rest, edges, weights = strip()
        picked, lengths = ss.region_edges(edges, rest, weights, [0])
        angle = 1.1
        rot = np.array([[np.cos(angle), -np.sin(angle), 0], [np.sin(angle), np.cos(angle), 0], [0, 0, 1]])
        p99, p01, _, _ = ss.strain(rest @ rot.T + [1, 2, 3], picked, lengths)
        self.assertEqual(ss.frame_failures(p99, p01), [])

    def test_broken_weight_fails_stretch(self):
        rest, edges, weights = strip()
        picked, lengths = ss.region_edges(edges, rest, weights, [0])
        posed = rest.copy()
        posed[::3] += [0.2, 0, 0]  # a third of the vertices follow a wrong bone
        p99, p01, _, _ = ss.strain(posed, picked, lengths)
        self.assertIn("stretch", ss.frame_failures(p99, p01))

    def test_crush_fails(self):
        rest, edges, weights = strip()
        picked, lengths = ss.region_edges(edges, rest, weights, [0])
        p99, p01, _, _ = ss.strain(rest * 0.25, picked, lengths)
        self.assertEqual(ss.frame_failures(p99, p01), ["crush"])

    def test_limits_at_boundary(self):
        self.assertEqual(ss.frame_failures(2.0, 1 / 3), [])
        self.assertEqual(ss.frame_failures(2.0001, 0.3333), ["stretch", "crush"])


class ClipRecordTests(unittest.TestCase):
    def test_collects_all_failures(self):
        record = ss.ClipRecord(["a", "b"], {"a": (2.0, 1 / 3), "b": (1.25, None)})
        record.add(0, "a", 1.1, 0.9, 1.2, 0.8)
        record.add(0, "b", 1.3, 0.1, 1.4, 0.05)
        record.add(1, "a", 2.5, 0.2, 3.0, 0.1)
        record.add(1, "b", 1.0, 1.0, 1.0, 1.0)
        out = record.summary()
        self.assertFalse(out["pass"])
        self.assertEqual(out["frames"], [0, 1])
        kinds = sorted((f["frame"], f["region"], f["kind"]) for f in out["failures"])
        # "b" has no crush limit, so its p01 of 0.1 is not a failure.
        self.assertEqual(kinds, [(0, "b", "stretch"), (1, "a", "crush"), (1, "a", "stretch")])
        self.assertEqual(out["regions"]["a"]["max_p99_frame"], 1)
        self.assertEqual(out["regions"]["b"]["min_p01_frame"], 0)
        self.assertEqual(ss.worst_failure_frame(out["failures"]), 1)

    def test_worst_frame_none_without_failures(self):
        self.assertIsNone(ss.worst_failure_frame([]))


class RatchetTests(unittest.TestCase):
    LIMITS = {"a": (2.0, 1 / 3), "b": (1.25, None)}

    def clips(self, p99, p01, region="a"):
        return {"c": {"regions": {region: {"max_p99": p99, "max_p99_frame": 3,
                                           "min_p01": p01, "min_p01_frame": 4}}}}

    def test_within_baseline_passes(self):
        base = self.clips(2.5, 0.2)
        self.assertEqual(ss.ratchet(self.clips(2.54, 0.16), base, self.LIMITS), [])

    def test_exact_tolerance_passes_for_all_4_decimal_values(self):
        for k in range(600, 3300):
            base = self.clips(2 + k / 1000, k / 10000)
            now = self.clips(round(2.05 + k / 1000, 4), round(k / 10000 - 0.05, 4))
            self.assertEqual(ss.ratchet(now, base, self.LIMITS), [])

    def test_worse_than_baseline_fails(self):
        base = self.clips(2.5, 0.2)
        kinds = [r["kind"] for r in ss.ratchet(self.clips(2.6, 0.1), base, self.LIMITS)]
        self.assertEqual(kinds, ["stretch", "crush"])

    def test_baseline_under_limit_keeps_limit(self):
        base = self.clips(1.2, 0.9)
        self.assertEqual(ss.ratchet(self.clips(1.9, 0.4), base, self.LIMITS), [])
        self.assertEqual(len(ss.ratchet(self.clips(2.1, 0.4), base, self.LIMITS)), 1)

    def test_new_clip_gets_hard_limits(self):
        self.assertEqual(len(ss.ratchet(self.clips(2.1, 0.5), {}, self.LIMITS)), 1)

    def test_no_crush_limit_region(self):
        base = self.clips(1.3, 0.5, "b")
        self.assertEqual(ss.ratchet(self.clips(1.34, 0.01, "b"), base, self.LIMITS), [])


if __name__ == "__main__":
    unittest.main()
