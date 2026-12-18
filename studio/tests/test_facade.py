"""Check the same standalone document and upstream geometry used in the showroom."""
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
import facade_demo


@unittest.skipUnless(shutil.which("node"), "Node is required for the studio model")
class FacadeDemo(unittest.TestCase):
    def run_case(self, name):
        script = facade_demo.engine() + "\n" + (STUDIO / "tests" / name).read_text()
        subprocess.run(["node"], input=script, text=True, timeout=45, check=True)

    def test_model(self):
        self.run_case("facade_cases.js")

    def test_plan(self):
        self.run_case("facade_plan_cases.js")

    def test_scene(self):
        self.run_case("facade_scene_cases.js")

    def test_offline(self):
        html = facade_demo.build()
        self.assertEqual(html.count("<script>"), 1)
        for dependency in ('<script src=', 'rel="stylesheet"', '/Users/', '<iframe'):
            self.assertNotIn(dependency, html)
        # Three.js bundles a generic file loader. No application path should use it.
        for source in (STUDIO / "facade").glob("*.js"):
            self.assertNotIn("fetch(", source.read_text())
        subprocess.run(["node", "--check"], input=html.split("<script>")[1].split("</script>")[0],
                       text=True, timeout=10, check=True)
