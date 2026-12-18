"""Exercise the same scripts and image analysis as the offline demonstration."""
import os
from pathlib import Path
import subprocess
import sys
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
import courtyard_demo


class CourtyardTest(unittest.TestCase):
    def run_case(self, name):
        case = (STUDIO / "tests" / f"courtyard_{name}.js").read_text()
        subprocess.run(["node"], input=courtyard_demo.engine()+"\n"+case, text=True, timeout=45, check=True)

    def test_shell(self):
        self.run_case("shell")

    def test_layouts(self):
        self.run_case("layouts")

    def test_scene(self):
        self.run_case("scene")

    def test_drawing(self):
        self.run_case("drawing")

    @unittest.skipUnless(os.environ.get("COURTYARD_IMAGES"), "requires original renders")
    def test_offline(self):
        html = courtyard_demo.build(Path(os.environ["COURTYARD_IMAGES"]))
        self.assertEqual(html.count("data:image/png;base64,"), 4)
        for word in ["<script src=", 'rel="stylesheet"', "/Users/", "<iframe"]:
            self.assertNotIn(word, html)
        script = html.split("<script>")[1].split("</script>")[0]
        subprocess.run(["node", "--check"], input=script, text=True, check=True, timeout=15)
        check = (STUDIO / "tests/courtyard_shell.js").read_text().replace(
            "courtyardShell()", "courtyardShell(measurements)")
        subprocess.run(["node"], input=script.split("// Start showroom")[0]+"\n"+check,
                       text=True, check=True, timeout=20)
