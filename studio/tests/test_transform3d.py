"""Run direct 3D edits with the pinned editor's actual geometry and room tracer."""
from pathlib import Path
import shutil
import subprocess
import unittest

STUDIO = Path(__file__).resolve().parents[1]


@unittest.skipUnless(shutil.which("node"), "Node is required for the editor geometry")
class Transform3D(unittest.TestCase):
    def test_direct_edits(self):
        template = (STUDIO.parent / "assets/template.html").read_text()
        geometry = template[template.index("function Os("):template.index("function ji(")]
        geometry += template[template.index("function ke("):template.index("function T_(")]
        script = 'const gu=w=>w.status!=="removed",Ht={};\n' + geometry
        for path in ("sizing-openings.js", "sizing.js", "transform3d.js", "tests/transform3d_cases.js"):
            script += "\n" + (STUDIO / path).read_text()
        subprocess.run(["node"], input=script, text=True, check=True, timeout=25)
