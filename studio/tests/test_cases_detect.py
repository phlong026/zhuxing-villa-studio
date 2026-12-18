"""Check the offline JS detector against local images, with no browser or network."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import unittest

import cv2


STUDIO = Path(__file__).resolve().parents[1]


@unittest.skipUnless(shutil.which("node"), "Node is required for the browser detector")
class CasesDetect(unittest.TestCase):
    def test_detection(self):
        subprocess.run(["node", str(STUDIO / "tests/cases_detect.js")], timeout=15, check=True)

    @unittest.skipUnless(os.environ.get("COURTYARD_IMAGES"), "set COURTYARD_IMAGES to exercise the four renders")
    def test_courtyard(self):
        path = Path(os.environ["COURTYARD_IMAGES"])
        js = (STUDIO / "cases/detect.js").read_text() + """
const data=new Uint8ClampedArray(require("node:fs").readFileSync(0));
console.log(JSON.stringify(detectElevation({width:1024,height:683,data},process.argv[1])));
"""
        for view, count in [("front", 6), ("rear", 6), ("left", 4), ("right", 4)]:
            im = cv2.imread(str(path / f"{view}.png"))
            for method in [cv2.INTER_AREA, cv2.INTER_LINEAR, cv2.INTER_CUBIC]:
                with self.subTest(view=view, interpolation=method):
                    small = cv2.resize(im, (1024, 683), interpolation=method)
                    pixels = cv2.cvtColor(small, cv2.COLOR_BGR2RGBA)
                    run = subprocess.run(["node", "-e", js, view], input=pixels.tobytes(),
                                         stdout=subprocess.PIPE, timeout=15, check=True)
                    result = json.loads(run.stdout)
                    openings = result["openings"]
                    self.assertEqual(result["levels"], 2)
                    self.assertEqual(len(openings), count)
                    self.assertEqual([sum(o["level"] == i for o in openings) for i in (1, 2)], [count//2]*2)
                    for o in openings:
                        self.assertTrue(0 <= o["x"] < o["x"]+o["w"] <= 1)
                        self.assertTrue(0 <= o["y"] < o["y"]+o["h"] <= 1)
                    if view == "front":
                        self.assertEqual(result["roof"], "hip")
                        self.assertTrue(result["balcony"])
                        self.assertTrue(result["timber"])
                        self.assertAlmostEqual(result["railFraction"], .38, delta=.05)
                        self.assertEqual([o["type"] for o in openings],
                                         ["window", "door", "window", "window", "sliding", "window"])
                        for entry in (openings[1], openings[4]):
                            self.assertAlmostEqual(entry["x"]+entry["w"]/2, .5, delta=.02)
                    else:
                        self.assertTrue(all(o["type"] == "window" for o in openings))
                    if view in ("left", "right"):
                        # Only the exposed side plane, excluding front openings.
                        self.assertTrue(all(o["x"]+o["w"] < .4 if view == "left"
                                            else o["x"] > .6 for o in openings))
