"""Use the studio engine to run the same local upload and modelling code."""
import subprocess
import sys
import unittest
from pathlib import Path

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
import cases_demo


class RealCases(unittest.TestCase):
    def run_js(self, name):
        src = (STUDIO / "tests" / f"cases_{name}.js").read_text()
        subprocess.run(["node"], input=cases_demo.engine()+"\n"+src,
                       text=True, timeout=60, check=True)

    def test_calibration_and_shell(self):
        self.run_js("shell")

    def test_session(self):
        self.run_js("session")

    def test_layouts(self):
        self.run_js("layouts")

    def test_render(self):
        self.run_js("render")

    def test_offline(self):
        html = cases_demo.build()
        self.assertEqual(html.count("<script>"), 1)
        self.assertIn('type="file"', html)
        self.assertNotIn('/Users/', html)
        self.assertNotIn('src="http', html)
        for path in (STUDIO / 'cases').glob('*.js'):
            self.assertNotIn('fetch(', path.read_text())
        script = html.split('<script>')[1].split('</script>')[0]
        subprocess.run(['node', '--check'], input=script, text=True, timeout=15, check=True)
