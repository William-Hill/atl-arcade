"""Offline guards for scripts/naip-roofs.py. Run with python3 scripts/test_naip_roofs.py."""
import runpy
import unittest
from pathlib import Path

import cv2
import numpy as np

tools = runpy.run_path(str(Path(__file__).with_name("naip-roofs.py")))


class RoofTests(unittest.TestCase):
    def test_rejects_missing_or_unreviewed_rights_notice(self):
        for tags in [{}, {"TIFFTAG_DOCUMENTNAME": "Northeast Atlanta SW 3308414",
                          "TIFFTAG_IMAGEDESCRIPTION": "public domain"}]:
            with self.assertRaisesRegex(ValueError, "rights notice"):
                tools["check_notice"](tags)

    def test_registration_refuses_a_shift_over_four_metres(self):
        polygons = [np.array([[x, y], [x+36, y], [x+36, y+20], [x, y+20]])
                    for y in range(50, 570, 81) for x in range(50, 570, 93)]
        for dx in (2, 18):
            image = np.zeros((680, 680), np.uint8)
            cv2.fillPoly(image, polygons, 200, offset=(dx, 0))
            bands = np.stack([image] * 4)
            if dx == 2:
                _, result = tools["registration"](bands, polygons)
                self.assertLess(result["offsetMeters"], 1)
            else:
                with self.assertRaisesRegex(ValueError, "registration"):
                    tools["registration"](bands, polygons)

    def test_median_masks_vegetation_shadow_and_canopy(self):
        rings = [np.array([[5, 5], [95, 5], [95, 95], [5, 95]], np.int32)]
        canopy = np.zeros((100, 100), bool)
        inverse = np.eye(3)[:, :2]
        image = np.full((4, 100, 100), 128, np.uint8)
        image[:, :, :30] = 24
        image[3, :, 30:50] = 245
        image[:, :, 55:60] = 216
        sample = tools["measure"](image, rings, canopy, inverse, 6)
        self.assertEqual(sample[0], "808080")
        canopy[:, 50:] = True
        self.assertIsNone(tools["measure"](image, rings, canopy, inverse, 6))


if __name__ == "__main__":
    unittest.main()
