"""Exercise every built-in key with the pinned picker, drawing and mesh builders."""
from pathlib import Path
import shutil
import subprocess
import sys
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from editor import _furniture


@unittest.skipUnless(shutil.which("node"), "Requires Node")
class CatalogEdit(unittest.TestCase):
    def test_catalog_selection_and_dimensions(self):
        js = _furniture((STUDIO.parent / "assets/template.html").read_text())

        def section(start, end):
            offset = js.index(start)
            return js[offset:js.index(end, offset)]

        # The gallery, native model factory, raycaster, 2D picker and symbol
        # drawing all run without WebGL. Skip the texture and palette passes.
        parts = [
            section("const Ke=Math.PI/180,", "const Ri="),
            section('const Vm="160",sr=', "const m8=["),
            "const " + section("Zs={paint:", "function my("),
            section("function pm(", "function ZS("),
            section("function xI(", "const qe=512"),
            section("const Lu=new B;", "const PM=0"),
            section("const dN=t=>", "function _8("),
            section("function bN(", "function vN("),
            section("const An=", "const kr="),
            section("const DS=t=>", "function bh("),
            section("function Of(t)", "function ef(t,e)"),
            section("function gS(", "function SB("),
            section("function To()", "function t6()"),
        ]
        for path in ("transform3d.js", "selection3d.js", "occlusion.js", "edit3d.js",
                     "pick3d.js", "tests/catalog_edit_cases.js"):
            parts.append((STUDIO / path).read_text())
        result = subprocess.run(["node"], input="\n".join(parts), text=True,
                                capture_output=True, timeout=35)
        self.assertEqual(result.returncode, 0, result.stderr[-1500:])


if __name__ == "__main__":
    unittest.main()
