"""Run python3 -B -m unittest scripts/blender/test_skin_repair.py."""

from pathlib import Path
import sys
import tempfile
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import skin_repair as sr  # noqa: E402


class FitTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with tempfile.TemporaryDirectory() as directory:
            cls.lib = sr.build(Path(directory))

    def setUp(self):
        # A one-metre seam pulled apart by two joints. One end stays pinned.
        self.poses = np.zeros((1, 2, 4, 3), np.float32)
        self.poses[0, 1, :, 0] = [1, 2, 1, 1]
        self.vertices = np.array([[1, 0, 0, 0], [0, 1, 0, 0]], np.float32)
        self.fixed = np.array([1, 0], np.int32)
        self.edges = np.array([[0, 1]], np.int32)
        self.lengths = np.ones(1, np.float32)
        self.targets = np.array([1.1], np.float32)

    def solve(self):
        sr.optimise(
            self.lib,
            self.vertices,
            self.fixed,
            self.poses,
            self.edges,
            self.lengths,
            self.targets,
            300,
        )

    def test_fit_seam_keeps_bone_positions_and_attachment(self):
        reference = self.poses.copy()
        self.solve()
        np.testing.assert_array_equal(self.poses, reference)
        np.testing.assert_array_equal(self.vertices[0], [1, 0, 0, 0])
        np.testing.assert_allclose(self.vertices.sum(1), 1, atol=1e-6)
        self.assertTrue((self.vertices >= 0).all())
        self.assertLess(self.vertices[1] @ self.poses[0, 1, :, 0], 1.15)

    def test_invalid_edge_rejected(self):
        self.edges[0, 1] = 2
        with self.assertRaises(ValueError):
            self.solve()

    def test_invalid_matrix_rejected(self):
        self.poses[0, 1, 0, 0] = np.nan
        with self.assertRaises(ValueError):
            self.solve()

    def test_zero_length_rejected(self):
        self.lengths[0] = 0
        with self.assertRaises(ValueError):
            self.solve()

    def test_pinned_vertices_cannot_be_moved_to_make_a_pass(self):
        self.fixed[:] = 1
        original = self.vertices.copy()
        self.solve()
        np.testing.assert_array_equal(self.vertices, original)


if __name__ == "__main__":
    unittest.main()
