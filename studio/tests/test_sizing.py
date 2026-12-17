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
                      'function studioFitOpenings(', 'function studioGuardLocks(', 'if(studioSession||studioDrag3D)return',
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

    def test_resize_preview_does_not_move_the_camera(self):
        source=(STUDIO/'sizing-editor.js').read_text()
        frame=source[source.index("function studioFrame("):source.index("function studioShowPreview(")]
        fixture="""
const assert=require('node:assert/strict');
let pose={pitch:41,yaw:-52,zoom:1.8}, redraw=0;
const Re={}, L0=true,k={view:"split"},he={active:false};
function requestAnimationFrame(fn){fn()}
function jS(){} function Ni(){} function ct(){redraw++}
function Vo(next){pose=next} function jo(){return {pitch:59,yaw:-19,zoom:1}}
studioFrame();
assert.deepEqual(pose,{pitch:41,yaw:-52,zoom:1.8});
assert.equal(redraw,1);
"""
        subprocess.run(["node"],input=frame+fixture,text=True,check=True,timeout=5)

    def test_opening_dimensions_keeps_walk_mode(self):
        script=(STUDIO/"sizing-editor.js").read_text()
        script=script[:script.index('document.addEventListener("keydown"')]
        fixture="""
const assert=require('node:assert/strict');
const he={active:true},k={geo:{active:[{}]},plan:{phase:'original'},sel:{},saved:true,view:'split'};
function ot(){return false}
function _o(){he.active=false}
function q0(){} function requestAnimationFrame(){} function studioSizingState(){return {}}
window.studioSizing.start();
assert(he.active,'opening the panel must not exit a walkthrough');
"""
        subprocess.run(["node"],input="const window={};\n"+script+fixture,text=True,check=True,timeout=4)
