"""End-to-end tests of the local, raster-only recognition CLI."""
from io import BytesIO
from pathlib import Path
import json
import subprocess
import sys
import tempfile
import unittest

from PIL import Image, ImageDraw, ImageOps


ENTRY = Path(__file__).resolve().parents[1] / "recognize.py"


def plan(outline=False, split_x=370):
    """Offset plan of two rooms with a window, an entry and an internal door."""
    image = Image.new("RGB", (900, 630), "white")
    pen = ImageDraw.Draw(image)
    for rect in [
        (80, 45, 229, 60), (350, 45, 799, 60),
        (80, 529, 489, 544), (550, 529, 799, 544),
        (80, 45, 95, 544), (784, 45, 799, 544),
        (split_x, 45, split_x + 9, 198), (split_x, 259, split_x + 9, 544)
    ]:
        pen.rectangle(rect, outline="black", fill=None if outline else "#282828")
    for y in (46, 53, 59):
        pen.line((229, y, 350, y), fill="#777")
    pen.line((split_x + 5, 199, split_x + 65, 199), fill="black")
    pen.arc((split_x - 55, 139, split_x + 65, 259), 0, 90, fill="black")
    return image


class RecognizerTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.source = self.folder / "乡墅 平面.png"

    def run_plan(self, image, *args, error=False):
        image.save(self.source)
        dest = self.folder / "out"
        result = subprocess.run([sys.executable, str(ENTRY), str(self.source), str(dest), *args],
                                text=True, capture_output=True, timeout=25)
        if error:
            self.assertNotEqual(result.returncode, 0)
            self.assertNotIn("Traceback", result.stderr)
            self.assertIn("图", result.stderr)
            self.assertFalse((dest / "spec.json").exists())
            return
        self.assertEqual(result.returncode, 0, result.stderr)
        spec = json.loads((dest / "spec.json").read_text())
        report = json.loads((dest / "report.json").read_text())
        self.assertEqual(spec["phase"], "original")
        self.assertFalse(spec.get("autoElec"))
        self.assertEqual(Path(spec["underlay"]["image"]), self.source.resolve())
        self.assertEqual(len(spec["walls"]), report["walls"])
        openings = []
        for wall in spec["walls"]:
            axis = int(wall["a"][0] == wall["b"][0])
            self.assertEqual(wall["a"][1-axis], wall["b"][1-axis])
            self.assertLess(wall["a"][axis], wall["b"][axis])
            for item in wall.get("openings", []):
                self.assertTrue(wall["a"][axis] <= item["from"] < item["to"] <= wall["b"][axis])
                openings.append(item["type"])
        self.assertEqual(len(openings) - openings.count("hole"), report["doors"] + report["windows"])
        return spec, report

    def test_calibrated_two_room_plan(self):
        spec, report = self.run_plan(plan(), "--width", "10800")
        self.assertEqual((report["walls"], report["doors"], report["windows"]), (5, 2, 1))
        self.assertFalse(any("待核草稿" in w for w in report["warnings"]))
        self.assertEqual(report["width"], 10800)
        self.assertFalse(report["estimated"])
        bg = spec["underlay"]
        self.assertAlmostEqual(bg["mmPerPx"], 15, delta=0.05)
        self.assertAlmostEqual(bg["x"], -1200, delta=20)
        self.assertAlmostEqual(bg["y"], -675, delta=20)
        self.assertTrue(any(abs(w["a"][0] - 4425) < 20 and w["b"][0] == w["a"][0]
                            for w in spec["walls"]))

    def test_estimated_scale_and_different_partition(self):
        spec, report = self.run_plan(plan(split_x=415))
        self.assertTrue(report["estimated"])
        self.assertTrue(report["warnings"])
        self.assertEqual(report["walls"], 5)
        bg = spec["underlay"]
        self.assertTrue(any(abs((w["a"][0] - bg["x"]) / bg["mmPerPx"] - 420) < 2
                            for w in spec["walls"] if w["a"][0] == w["b"][0]))

    def test_outline_raster(self):
        _, report = self.run_plan(plan(outline=True), "--width", "10800")
        self.assertGreaterEqual(report["walls"], 5)
        self.assertGreaterEqual(report["doors"], 1)
        self.assertEqual(report["windows"], 1)
        self.assertFalse(any("待核草稿" in w for w in report["warnings"]))

    def test_solid_piers_and_thin_outlines_use_original_coordinates(self):
        image = plan(outline=True)
        pen = ImageDraw.Draw(image)
        for x in (80, 360, 773):
            for y in (45, 518):
                pen.rectangle((x, y, x+26, y+26), fill="black")
        for width in (10800, 18000):
            with self.subTest(width=width):
                spec, report = self.run_plan(image, "--width", str(width), "--no-furniture")
                self.assertTrue(any("待核草稿" in w for w in report["warnings"]))
                self.assertEqual(report["width"], width)
                self.assertGreaterEqual(report["walls"], 5)
                bg = spec["underlay"]
                self.assertAlmostEqual(bg["mmPerPx"], width/720, delta=.05)
                self.assertAlmostEqual(-bg["x"]/bg["mmPerPx"], 80, delta=1)
                self.assertAlmostEqual(-bg["y"]/bg["mmPerPx"], 45, delta=1)

    def test_unpaired_grid_lines_with_dark_blocks_are_not_walls(self):
        image = Image.new("RGB", (900, 630), "white")
        pen = ImageDraw.Draw(image)
        for x in (100, 300, 500, 700):
            pen.line((x, 50, x, 560), fill="black")
            pen.rectangle((x, 50, x+27, 77), fill="black")
        for y in (50, 200, 350, 560):
            pen.line((100, y, 700, y), fill="black")
        self.run_plan(image, "--width", "12000", "--no-furniture", error=True)

    def test_upstream_color_example(self):
        with Image.open(ENTRY.parents[1] / "reference" / "example-input.jpg") as sample:
            spec, report = self.run_plan(sample, "--width", "12340")
        self.assertGreaterEqual(report["walls"], 15)
        # The corridor below two T junctions is open. Do not duplicate the
        # neighbouring door by extending either partition through it.
        self.assertEqual(report["doors"], 8)
        self.assertGreaterEqual(report["windows"], 5)
        # This particular reference has no intentional free-standing walls.
        loose = []
        for wall in spec["walls"]:
            axis = int(wall["a"][0] == wall["b"][0])
            for point in (wall["a"], wall["b"]):
                if not any(abs(point[axis] - other["a"][axis]) <= 40 and
                           other["a"][1-axis]-40 <= point[1-axis] <= other["b"][1-axis]+40
                           for other in spec["walls"] if other["a"][axis] == other["b"][axis]):
                    loose.append(point)
        self.assertEqual(loose, [])

    def test_movable_track_vs_fixed_glazing(self):
        image = plan()
        pen = ImageDraw.Draw(image)
        pen.line((229, 49, 269, 49), fill="#777")
        pen.line((269, 56, 310, 56), fill="#777")
        pen.line((310, 49, 350, 49), fill="#777")
        spec, _ = self.run_plan(image, "--width", "10800")
        self.assertIn("sliding", [o["type"] for w in spec["walls"] for o in w["openings"]])

    def test_enlarged_plan_keeps_source_pixel_calibration(self):
        with Image.open(ENTRY.parents[1] / "reference" / "example-input.jpg") as sample:
            spec, report = self.run_plan(sample.resize((2400, 1800)), "--width", "12340")
        self.assertAlmostEqual(spec["underlay"]["mmPerPx"], 8.83, delta=.1)
        self.assertAlmostEqual(spec["underlay"]["x"], -4414, delta=60)
        self.assertGreaterEqual(report["windows"], 5)

    def test_crop_to_wall_edges(self):
        spec, report = self.run_plan(plan().crop((80, 45, 800, 545)), "--width", "10800")
        self.assertEqual((report["walls"], report["doors"], report["windows"]), (5, 2, 1))
        self.assertEqual((spec["underlay"]["x"], spec["underlay"]["y"]), (0, 0))

    def test_faded_wall_and_furniture_do_not_break_enclosure(self):
        # Semi-transparent room labels and a pale bench drawn against one side.
        image = plan()
        pen = ImageDraw.Draw(image)
        pen.rectangle((80, 305, 95, 355), fill="#dadada")
        pen.rectangle((380, 350, 402, 420), fill="#bfbfbf")
        spec, report = self.run_plan(image, "--width", "10800")
        self.assertEqual(report["doors"], 2)
        self.assertTrue(any(abs(w["a"][0] - 4425) < 20 and w["a"][1] <= 140
                            and w["b"][1] > 7200 for w in spec["walls"]))

    def test_windows_split_at_partition(self):
        image = plan()
        pen = ImageDraw.Draw(image)
        # A partition touches the middle of a long glazing band.
        pen.rectangle((283, 50, 291, 529), fill="#282828")
        spec, _ = self.run_plan(image, "--width", "10800")
        top = next(w for w in spec["walls"] if w["a"][1] == w["b"][1] < 230)
        self.assertEqual(len(top["openings"]), 2)
        for hole in top["openings"]:
            self.assertFalse(hole["from"] < 3110 < hole["to"])

    def test_margin_annotation_does_not_change_calibration(self):
        image = plan()
        pen = ImageDraw.Draw(image)
        # A detached annotation, closer to the page edge than the outer wall.
        pen.rectangle((12, 362, 44, 390), fill="#454545")
        spec, _ = self.run_plan(image, "--width", "10800")
        self.assertAlmostEqual(spec["underlay"]["mmPerPx"], 15, delta=.05)
        self.assertAlmostEqual(spec["underlay"]["x"], -1200, delta=20)

    def test_long_freestanding_partition_is_not_furniture(self):
        image = plan()
        pen = ImageDraw.Draw(image)
        pen.rectangle((411, 401, 760, 408), fill="black")
        spec, _ = self.run_plan(image, "--width", "10800")
        self.assertTrue(any(5300 <= wall["a"][1] <= 5500 and wall["a"][1] == wall["b"][1]
                            and wall["b"][0]-wall["a"][0] >= 5100 for wall in spec["walls"]))

    def test_uniform_coloured_walls(self):
        for colour in ("#263d8c", "#72361f"):
            with self.subTest(colour=colour):
                image = ImageOps.colorize(plan().convert("L"), colour, "white")
                _, report = self.run_plan(image, "--width", "10800")
                self.assertEqual((report["walls"], report["doors"], report["windows"]), (5, 2, 1))

    def test_dashed_rail_between_junctions(self):
        image = plan()
        pen = ImageDraw.Draw(image)
        pen.rectangle((80, 354, 379, 361), fill="#282828")
        pen.rectangle((380, 354, 783, 361), fill="#939393")
        for x in range(380, 780, 11):
            pen.line((x, 358, x + 5, 358), fill="#737373")
        spec, _ = self.run_plan(image, "--width", "10800")
        openings = [o for w in spec["walls"] for o in w["openings"] if o["type"] == "hole"]
        self.assertEqual(len(openings), 1)
        self.assertAlmostEqual(openings[0]["from"], 4425, delta=100)
        self.assertAlmostEqual(openings[0]["to"], 10680, delta=140)

    def test_wide_window_is_not_a_garage(self):
        image = plan()
        pen = ImageDraw.Draw(image)
        pen.rectangle((120, 45, 350, 60), fill="white")
        for y in (46, 53, 59):
            pen.line((120, y, 350, y), fill="#777")
        _, report = self.run_plan(image, "--width", "10800")
        self.assertEqual((report["doors"], report["windows"]), (2, 1))

    def test_compressed_villa_uses_walls_for_scale_and_keeps_short_piers(self):
        jpeg = BytesIO()
        with Image.open(ENTRY.parent / "villa.png") as image:
            image.thumbnail((1080, 1080))
            image.convert("RGB").save(jpeg, format="JPEG", quality=78)
        with Image.open(jpeg) as image:
            spec, _ = self.run_plan(image, "--width", "21040")
        self.assertAlmostEqual(spec["underlay"]["mmPerPx"], 27.1, delta=.5)
        self.assertTrue(any(w["a"][1] == w["b"][1] and 2450 < w["a"][1] < 2900
                            and any(o["type"] == "door" for o in w["openings"])
                            for w in spec["walls"]))

    def test_low_resolution_notices_and_scale(self):
        with Image.open(ENTRY.parent / "villa.png") as image:
            image.thumbnail((800, 800))
            spec, report = self.run_plan(image, "--width", "21040")
        self.assertTrue(any("分辨率" in w for w in report["warnings"]))
        self.assertAlmostEqual(spec["underlay"]["mmPerPx"], 36.7, delta=.7)
        self.assertGreaterEqual(report["windows"], 6)

    def test_grayscale_villa_keeps_glazing(self):
        with Image.open(ENTRY.parent / "villa.png") as image:
            image.thumbnail((3600, 3600))
            spec, report = self.run_plan(image.convert("L"), "--width", "21040")
        self.assertGreaterEqual(report["windows"], 7)
        self.assertEqual(sum(o["type"] == "garage" for w in spec["walls"] for o in w["openings"]), 1)

    def test_furnished_villa(self):
        with Image.open(ENTRY.parent / "villa.png") as image:
            image.thumbnail((3600, 3600))
            spec, _ = self.run_plan(image, "--width", "21040")
        openings = [o for w in spec["walls"] for o in w["openings"]]
        types = [o["type"] for o in openings]
        east = [w for w in spec["walls"] if w["a"][0] == w["b"][0] and w["a"][0] > 20000]
        windows = [o for w in east for o in w["openings"] if o["type"] == "window"]
        # A translucent bathroom label covers the masonry before the window.
        self.assertAlmostEqual(windows[1]["from"], 7520, delta=170)
        self.assertIn("garage", types)
        self.assertIn("unequal", types)
        self.assertGreaterEqual(types.count("sliding"), 2)
        self.assertEqual(types.count("door"), 5)
        self.assertTrue(all(640 <= o["to"] - o["from"] <= 1050 for o in openings
                            if o["type"] == "door"))

    def test_blank_is_not_a_plan(self):
        self.run_plan(Image.new("RGB", (640, 480), "white"), error=True)


if __name__ == "__main__":
    unittest.main()
