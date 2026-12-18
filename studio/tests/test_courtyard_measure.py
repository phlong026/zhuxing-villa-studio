"""Exercise courtyard measurements with synthetic and optional original images."""
import os
from pathlib import Path
import sys
import unittest

import numpy as np

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from courtyard.measure import analyze, report


class CourtyardMeasure(unittest.TestCase):
    def test_no_detections_on_blank_wall(self):
        for view in ("front", "left", "right", "rear"):
            white = np.full((512, 768, 3), 255, np.uint8)
            result = analyze(white, view)
            self.assertEqual(result["openings"], [])
            self.assertIsNone(result["inferred_levels"])
            self.assertIsNone(result.get("balcony"))

    def test_responds_to_actual_pixels(self):
        wall = np.full((1024, 1536, 3), 245, np.uint8)
        for y in [335, 625]:
            for x in [280, 1000]:
                wall[y:y+160, x:x+210] = 30
        measured = analyze(wall, "rear")
        self.assertEqual(measured["inferred_levels"], 2)
        self.assertEqual(len(measured["openings"]), 4)
        wall[625:785, 280:490] = 245
        measured = analyze(wall, "rear")
        self.assertEqual(len(measured["openings"]), 3)
        self.assertEqual(sum(o["floor"] == 1 for o in measured["openings"]), 1)

    @unittest.skipUnless(os.environ.get("COURTYARD_IMAGES"), "set COURTYARD_IMAGES for original-image regression")
    def test_original_views(self):
        images = Path(os.environ["COURTYARD_IMAGES"])
        data = report(images)
        for view, expected in {"front": 6, "rear": 6, "left": 4, "right": 4}.items():
            with self.subTest(view=view):
                measure = data["views"][view]
                self.assertEqual(measure["inferred_levels"], 2)
                self.assertEqual(len(measure["openings"]), expected)
                for level in (1, 2):
                    row = [item for item in measure["openings"] if item["floor"] == level]
                    self.assertEqual(len(row), expected // 2)
                    for item in row:
                        self.assertTrue(0 < item["center_ratio"] < 1)
                        x0, y0, x1, y1 = item["bbox_px"]
                        self.assertLess(x0, x1)
                        self.assertLess(y0, y1)
        front = data["views"]["front"]
        self.assertTrue(front["balcony"])
        self.assertTrue(any(item["kind"] == "entry_candidate" for item in front["openings"]))
        self.assertIsNone(data["views"]["rear"]["balcony"])
