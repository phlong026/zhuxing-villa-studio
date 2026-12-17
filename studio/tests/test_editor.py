"""Exercise the adapted template without requiring a WebGL context in CI."""

import shutil
import subprocess
import sys
import unittest
from pathlib import Path

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from editor import adapt

TEMPLATE = STUDIO.parent / "assets" / "template.html"


class AdapterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = TEMPLATE.read_text(encoding="utf-8")
        cls.html = adapt(cls.source)

    def test_landing_mode_and_optional_debug(self):
        self.assertIn('id="stage" data-view="split"', self.html)
        self.assertIn('tool:"select"', self.html)
        self.assertIn('opacity:.38,visible:!1,locked:!0', self.html)
        self.assertIn('location.search.includes("debug")&&(window.__designer=', self.html)
        self.assertIn('true&&(window.__designer=', adapt(self.source, debug=True))

    def test_inspection_overlay_does_not_add_geometry(self):
        self.assertTrue("studioGaps(t)" in self.html)
        self.assertIn("open:!0,walls:!1,rooms:!1",self.html)
        start = self.html.index("function looseEnds(")
        fn = self.html[start:self.html.index("function studioGaps(",start)]
        if shutil.which("node"):
            script = """
const assert = require('node:assert/strict')
const p={nodes:[1,2,3,4].map(id=>({id})),
  walls:[{a:1,b:2},{a:2,b:3},{a:1,b:3,status:"removed"}]}
const orig=JSON.stringify(p)
assert.deepEqual(looseEnds(p).map(n=>n.id),[1,3])
assert.equal(orig,JSON.stringify(p))
p.walls[2].status="existing"
assert.deepEqual(looseEnds(p),[])
"""
            subprocess.run(["node"],input=fn+script,text=True,check=True,timeout=10)

    def test_comparison_is_optional_and_editable(self):
        js = (STUDIO / "toolbar.js").read_text(encoding="utf-8")
        for control in ("reviewRooms", "reviewOriginal", "reviewOpacity", "reviewLegend"):
            self.assertIn(control, js)
        for marker in ("window.studioRegions=", "studioReview&&", "studioOpening:E8",
                       "studioWall:z4", "overlayWorld:Qz,overlayScreen:eH",
                       "uI();if(k.underlay)k.underlay.visible=false;",
                       'function pm(t){if(k.underlay?.visible&&k.layer==="layout")return null;'):
            self.assertTrue(marker in self.html, marker)

    @unittest.skipUnless(shutil.which("node"), "Node is needed for overlay drawing")
    def test_opening_symbols_respect_local_coordinates_and_actual_selection(self):
        start = self.html.index("function studioOpening(")
        fn = self.html[start:self.html.index("function looseEnds(", start)]
        check = """
const assert = require("node:assert/strict");
const Bn=t=>["hole","door","double","sliding"].includes(t);
const ke=(wall,s)=>({x:wall.x,y:wall.y+s});
let pressed=false;
function E8(ctx,wall,op,a,b,f,selected){pressed=selected;}
const strokes=[];
const ctx = {save(){},restore(){},beginPath(){},moveTo(x,y){this.start=[x,y]},
  lineTo(x,y){this.end=[x,y]},setLineDash(d){this.dash=d},
  stroke(){strokes.push([this.strokeStyle,this.start,this.end,this.dash])}};
const colors = {};
for(const type of ["door","sliding","window","hole"]){
  studioOpening(ctx,{x:120,y:80},{type},500,1500,20,true);
  const [ink,a,b,dash]=strokes.at(-1);
  assert.deepEqual(a,[120,580]); assert.deepEqual(b,[120,1580]);
  assert.equal(dash.length>0,type==="hole");
  assert(pressed); colors[type]=ink;
}
assert.equal(colors.door,colors.sliding);
assert.equal(new Set(Object.values(colors)).size,3);
"""
        subprocess.run(["node"], input=fn + check, text=True, check=True, timeout=10)

    def test_unexpected_bundle_is_rejected(self):
        with self.assertRaises(ValueError):
            adapt(self.source.replace("function hB(){", "function newerBundle(){"))

    def test_preset_remains_untouched(self):
        preset = '<script id="__preset">window.__PRESET__={"name":"k.rooms!==Cm"}</script>'
        page = self.source.replace("<head>", "<head>" + preset)
        self.assertTrue(preset in adapt(page))

    @unittest.skipUnless(shutil.which("node"), "Node is needed to execute the camera calculation")
    def test_portrait_pane_and_three_storey_camera(self):
        start = self.html.index("function studioCamera(")
        camera = self.html[start:self.html.index("function jo()", start)]
        checks = """
const assert = require("node:assert/strict"), zt={}, lt={aspect:.53,fov:45};
let height=3;
const Ll=()=>({}), lS=()=>({lo:0,hi:height}), ot=()=>height>3;
const bounds={w:13000,h:11000};
const narrow=studioCamera(bounds);
lt.aspect=1.3;
const wide=studioCamera(bounds);
assert(narrow.r>wide.r && wide.r>0);
height=9.5;
const all=studioCamera(bounds);
assert.equal(all.target.y,4.75);
assert(all.r>wide.r && all.r<zt.maxDistance);
"""
        subprocess.run(["node"], input=camera + checks, text=True, check=True, timeout=10)

    @unittest.skipUnless(shutil.which("node"), "Node is needed to execute the JS callbacks")
    def test_scene_refresh_and_floor_cache(self):
        script = self.html.split('<script type="module" crossorigin>')[1].split("</script>")[0]
        subprocess.run(["node", "--input-type=module", "--check"], input=script,
                       text=True, check=True, timeout=10)
        # Use the two real event handlers, but record pending frames and scene rebuilds.
        start = script.index('w0("change",()=>{if(g$()')
        handlers = script[start:script.index('w0("select",', start)]
        signature = script[script.index("function hB(){"):script.index("function dB(t){")]
        preamble = """
const assert = require("node:assert/strict");
let k={view:'split',rooms:{}}, Ae=null, Cm=k.rooms, L0=true, u4=0, zf=false;
let rebuilds=0, dockUpdates=0, frames=new Map(), listeners={}, seq=0;
function w0(event,cb){listeners[event]=cb}
function Qs(){rebuilds++}
function ot(){return true} function M1(){dockUpdates++}
function g$(){} function To(){} function D6(){} function oc(){} function ye(){return {}}
function requestAnimationFrame(cb){frames.set(++seq,cb);return seq}
function cancelAnimationFrame(id){frames.delete(id)}
function flush(){for(const [id,cb] of frames){frames.delete(id);cb()}}
"""
        cases = """
listeners.change(); flush(); assert.equal(rebuilds,0);
Ae={kind:'opening',moved:true};
listeners.change(); listeners.change(); assert.equal(frames.size,1);
flush(); assert.equal(rebuilds,1);
listeners.change(); Ae=null; listeners.commit(); flush(); assert.equal(rebuilds,2);
assert.equal(dockUpdates,1);
Ae={kind:'wall'}; k.rooms={}; listeners.change(); flush(); assert.equal(rebuilds,3);
k.view='2d'; Ae={kind:'opening'}; listeners.change(); flush();
assert.equal(rebuilds,3); assert(zf);
const J={slab:120,floors:[{plan:{height:3000,voids:[{x:0}]}}]};
function ii(){return {}} function xs(){return false}
let key=hB(); J.floors[0].plan.height=3500; assert.notEqual(hB(),key);
key=hB(); J.floors[0].plan.voids[0].x=500; assert.notEqual(hB(),key);
"""
        subprocess.run(["node"], input=preamble + handlers + signature + cases,
                       text=True, check=True, timeout=10)
