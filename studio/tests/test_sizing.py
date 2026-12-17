"""Exercise dimension edits against the pinned editor's actual wall and room geometry."""
from pathlib import Path
import shutil
import subprocess
import unittest

STUDIO = Path(__file__).resolve().parents[1]


@unittest.skipUnless(shutil.which("node"), "Node is required for the editor geometry")
class Sizing(unittest.TestCase):
    def test_orthogonal_edits(self):
        template = (STUDIO.parent / "assets/template.html").read_text()
        geometry = template[template.index("function ke("):template.index("function T_(")]
        script = 'const gu=w=>w.status!=="removed";\n' + geometry
        for path in ("sizing-openings.js", "sizing.js", "tests/sizing_cases.js"):
            script += "\n" + (STUDIO / path).read_text()
        subprocess.run(["node"], input=script, text=True, check=True, timeout=25)

    def test_workbench_injects_sizing_and_preserves_upstream_history(self):
        import sys
        sys.path.insert(0, str(STUDIO))
        import server
        page = server.example(False)["editor"]
        for token in ('id="sizingPanel"', 'id="sizingBtn"', 'window.studioSizing', 'function studioSizingSolve(',
                      'function studioFitOpenings(', 'function studioGuardLocks(', 'if(studioSession)return',
                      'function sT(t,e){if(studioWallLength(t,e))return;'):
            self.assertTrue(token in page, token)

    @unittest.skipUnless(shutil.which("node"), "requires Node")
    def test_preview_updates_status_and_only_intercepts_original_single_floor(self):
        script = (STUDIO / 'sizing-editor.js').read_text()
        script = script[:script.index("function studioHighlightRooms")]
        script += """
const assert=require('node:assert/strict');
const J={cur:0,floors:[{}]}, k={plan:{phase:'renovation'}};
let multilevel=false, status, event;
function ot(){return multilevel}
function oc(){status=k.rooms.area}
function qw(){return 'signature'}
function requestAnimationFrame(){}
function Nt(kind){event=kind}
assert.equal(studioWallLength({id:'new-wall'},2500),false);
k.plan.phase='original';multilevel=true;
assert.equal(studioWallLength({id:'wall'},2500),false);
studioShowPreview({plan:k.plan,rooms:{area:191.70}});
assert.equal(status,191.70);
assert.equal(event,'change');
"""
        subprocess.run(["node"], input=script, text=True, check=True, timeout=4)
