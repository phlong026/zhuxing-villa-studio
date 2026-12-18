"""Regression tests for pixel-space furniture comparisons."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

from PIL import Image, ImageColor

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from bench_furniture import COLORS, _overlay, compare, score


class FurnitureBenchmark(unittest.TestCase):
    def test_matching_is_class_sensitive_one_to_one_and_angle_independent(self):
        gt = {"classes": ["bed", "table", "chair"], "items": [
            ["bed", 0, 0, 100, 60, 0], ["table", 150, 0, 180, 50, None],
            ["chair", 270, 0, 290, 30, 90], ["rug", 0, 0, 280, 70, 180]]}
        pred = {"items": [
            ["bed", 0, 0, 100, 60, 180, "bed15"], ["bed", 0, 0, 80, 60, 0],
            ["table", 150, 0, 165, 50, 0], ["bed", 270, 0, 290, 30, 90],
            ["lamp", 0, 0, 10, 20, 90]]}
        result = score(gt, pred)
        self.assertEqual((result["tp"], result["fp"], result["fn"]), (2, 2, 1))
        self.assertEqual(result["precision"], .5)
        self.assertAlmostEqual(result["recall"], 2/3)
        self.assertAlmostEqual(result["f1"], 4/7)
        self.assertEqual(result["direction_total"], 1)
        self.assertEqual(result["direction_annotated"], 2)
        self.assertEqual(result["direction_wrong"], 1)
        self.assertEqual(result["by_class"]["chair"]["fn"], 1)
        self.assertEqual(result["ignored"], [pred["items"][-1]])
        self.assertEqual(result["matches"][0]["prediction"], pred["items"][0])

    def test_ambiguous_pair_and_unknown_direction(self):
        gt = {"classes":["bed"], "items":[["bed",0,0,10,10,270],["bed",4,0,14,10,0]]}
        # Only the first prediction could match the second bed.
        pred = {"items":[["bed",1,0,11,10,None],["bed",-2,0,8,10,-90]]}
        result = score(gt, pred)
        self.assertEqual(result["tp"], 2)
        self.assertEqual(result["direction_correct"], 1)
        self.assertEqual(result["direction_unknown"], 1)
        self.assertEqual(result["direction_total"], 2)
        self.assertEqual(result["direction_wrong"], 0)
        empty = score(gt, {"items":[]})
        self.assertEqual(empty["f1"], 0)
        self.assertIsNone(empty["precision"])
        self.assertIsNone(empty["direction_accuracy"])

    def test_wrong_class_in_same_box_keeps_both_errors_visible(self):
        gt = {"classes":["bed", "sofa"], "items":[["bed",20,20,130,90,0]]}
        result = score(gt, {"items":[["sofa",20,20,130,90,0]]})
        layer = _overlay(Image.new("RGB", (150,120), "white"), result)
        palette = {rgb for _,rgb in layer.getcolors(maxcolors=150*120)}
        for key in ("miss","extra"):
            self.assertIn(ImageColor.getrgb(COLORS[key]), palette)

    def test_compare_does_not_change_source_or_resample_coordinates(self):
        gt = {"title":"庭院住宅", "classes":["sofa"], "items":[["sofa",5,7,118,80,0]]}
        with tempfile.TemporaryDirectory() as root:
            source = Path(root)/"sample.png"
            out = Path(root)/"review"
            Image.new("RGB", (240,180), "white").save(source)
            original = source.read_bytes()
            compare(source, gt, {"items":[]}, gt, out)
            self.assertEqual(source.read_bytes(), original)
            data = json.loads((out/"metrics.json").read_text())
            self.assertEqual(data["before"]["fn"], 1)
            self.assertEqual(data["after"]["tp"], 1)
            for name in ["before", "after"]:
                with Image.open(out/(name+".png")) as layer:
                    self.assertEqual(layer.size, (240,180))
                    self.assertNotEqual(layer.getpixel((5,7)), (255,255,255))
                    self.assertEqual(layer.getpixel((200,130)), (255,255,255))
            with Image.open(out/"compare.png") as comparison:
                self.assertGreater(comparison.width, 480)
