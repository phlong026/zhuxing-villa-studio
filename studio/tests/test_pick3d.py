"""Raycast the pinned editor's real wall, glass, frame and moving leaf meshes."""

from pathlib import Path
import shutil
import subprocess
import sys
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from pick3d import adapt_pick
from selection3d import adapt_selection


class Pick3D(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = (STUDIO.parent / "assets/template.html").read_text(encoding="utf8")
        cls.source = source.split('<script type="module" crossorigin>')[1].split("</script>")[0]

    def test_rejects_changed_builder(self):
        with self.assertRaises(ValueError):
            adapt_pick(self.source.replace("u.children.slice(R)", "u.children.slice(0)"))

    @unittest.skipUnless(shutil.which("node"), "requires Node")
    def test_raycast_openings_occlusion_and_top_view(self):
        js = adapt_pick(adapt_selection(self.source))
        self.assertEqual(js.count("function studioPick3D("), 1)

        def section(start, end):
            i = js.index(start)
            return js[i:js.index(end, i)]

        # Exercise the unmodified Three.js, geometry solver, mesh merger, door
        # animation and pointer conversion without a WebGL or DOM dependency.
        engine = (
            section('const Vm="160",sr=', "const m8=[")
            + "const " + section('Bn=t=>t==="door"', ",wn={") + ";"
            + "const " + section('gu=t=>t.status!=="removed";function ke', "function hf(t,e,n,i=0)")
            + section("function o1(", "function SI(t,e=1e-4)")
            + section("function studioTagOpening(", "function kB(t)")
            + section("function Of(t)", "function ef(t,e)")
            + (STUDIO / "selection3d.js").read_text(encoding="utf8")
        )
        driver = """
const assert = require("node:assert/strict");
const kt=new Ra(),cn=new bt(),Jn=new bt(),Yn=new bt(),W0=new bt(),Nl=new Ch();
kt.add(cn,Jn,Yn,W0);
const ln={getBoundingClientRect:()=>({left:35,top:20,width:800,height:600})};
const event={clientX:435,clientY:320};
const gs=new Map(),N0=new Map(),ms=x=>({x,v:0}),F0=(x,l,h)=>Math.max(l,Math.min(x,h));
const C=()=>new Mn(),fo=()=>new Mn({transparent:true,opacity:.15});
const Wb=(_,material)=>material,Ze=()=>null,Nb=()=>false,fr=()=>1;
const ph=group=>group.clear(),HB=()=>{},JB=()=>{};
let oo=null,L0=true,G2=0,lt,studioTop=false;
const win={id:"win",type:"window",wall:"front",sill:850,head:2400,pos:2000,width:1300};
const door={...win,id:"entry",type:"door",sill:0,pos:4500,width:1000};
const plan={height:3100,nodes:[{id:"a",x:0,y:0},{id:"b",x:6500,y:0}],
  walls:[{id:"front",a:"a",b:"b",t:240}],openings:[win,door],beams:[]};
const k={plan,sel:{kind:"opening",id:win.id}};
function build(){ k.geo=K1(plan); TS(); t6(); kt.updateMatrixWorld(true) }
function pick(x,y,top=false){
  studioTop=top;
  lt=new Pn(top?6:45,4/3,.01,300);
  lt.position.set(x,top?10:y,top?0:8);
  if(top)lt.up.set(0,0,-1);
  lt.lookAt(x,y,0); lt.updateMatrixWorld(true);
  return studioPick3D(event);
}
function expect(hit,kind,id){
  assert.ok(hit,kind+" "+id);assert.equal(hit.kind,kind);assert.equal(hit.id,id);
  assert.ok(hit.point instanceof B);return hit.point;
}
build();
assert.equal(oo.visible,true);
const point=expect(pick(.5,1),"wall","front");
assert.ok(Math.abs(point.z-.12)<1e-5);
expect(pick(2,1.6),"opening","win"); // glass
expect(pick(1.375,1.6),"opening","win"); // outer frame
expect(pick(2,.3),"wall","front"); // below the sill
expect(pick(2,2.8),"wall","front"); // lintel
const leaf=expect(pick(4.02,1.6),"opening","entry");
assert.ok(leaf.z>1); // open door leaf, well beyond the wall's footprint
EB(door.id,0);kt.updateMatrixWorld(true);
expect(pick(4.02,1.6),"opening","entry"); // jamb
expect(pick(2,0,true),"opening","win");
expect(pick(4.5,0,true),"opening","entry");
expect(pick(3,0,true),"wall","front");
assert.equal(pick(-2,1),null);
const sofa=new bt(), seat=new fe(new tt(1,1,1),C());
sofa.userData.fid="sofa";sofa.add(seat);Yn.add(sofa);
sofa.position.set(.5,.5,-1);kt.updateMatrixWorld(true);
expect(pick(.5,.5),"wall","front");
cn.visible=false;expect(pick(.5,.5),"furn","sofa");cn.visible=true;
sofa.position.z=1;kt.updateMatrixWorld(true);
expect(pick(.5,.5),"furn","sofa");
const post=new fe(new tt(1,1,1),C());
post.position.set(.5,.5,2.5);Jn.add(post);kt.updateMatrixWorld(true);
assert.equal(pick(.5,.5),null); // uneditable foreground structure blocks picking
post.visible=false;expect(pick(.5,.5),"furn","sofa");
// Fading the nearest wall keeps it editable except over real furniture.
const front=cn.children.find(node=>node.userData.studioWallId==="front");
front.userData.studioFaded=true;
const core=cn.children.find(node=>node.userData.core);
core.visible=false; // the renderer hides the shared lining during a cutaway
sofa.position.z=-2;kt.updateMatrixWorld(true);
const through=expect(pick(.5,.5),"furn","sofa");
assert.ok(Math.abs(through.z+1.5)<1e-5); // use the seat surface as the drag plane
expect(pick(3,.5),"wall","front");
expect(pick(2,1.6),"opening","win");
event.altKey=true;
expect(pick(.5,.5),"wall","front");
event.altKey=false;
const inner=new fe(new tt(1,2,.2),C());
inner.position.set(.5,1,-1);inner.userData.studioWallId="inner";
cn.add(inner);kt.updateMatrixWorld(true);
expect(pick(.5,.5),"wall","front"); // solid second wall stops the ray
inner.userData.studioFaded=true;
expect(pick(.5,.5),"furn","sofa");
const chair=seat.clone();
chair.userData.fid="chair";chair.position.set(.5,.5,-1.8);
Yn.add(chair);kt.updateMatrixWorld(true);
expect(pick(.5,.5),"furn","chair"); // closest item behind two faded walls
chair.visible=false;
delete inner.userData.studioWallId;delete inner.userData.studioFaded;
expect(pick(.5,.5),"wall","front"); // untagged column blocks the hidden seat
cn.remove(inner);
sofa.position.set(2,1.5,-2);kt.updateMatrixWorld(true);
expect(pick(2,1.6),"furn","sofa");
event.altKey=true;expect(pick(2,1.6),"opening","win");event.altKey=false;
delete front.userData.studioFaded;
expect(pick(2,1.6),"opening","win"); // naturally transparent glass still selectable
sofa.position.x=4.23;kt.updateMatrixWorld(true);
expect(pick(4.23,1.6),"opening","entry");
front.userData.studioFaded=true;
expect(pick(4.23,1.6),"furn","sofa");
sofa.position.z=0;kt.updateMatrixWorld(true);
expect(pick(4.23,0,true),"opening","entry"); // top view always keeps the lintel
sofa.visible=false;
for(const type of ["bay","slideWindow","floorWindow","glassWall","window"]){
  win.type=type;build();expect(pick(1.8,1.6),"opening","win");
}
for(const type of ["double","unequal","sliding","pocket","garage","folding","door"]){
  door.type=type;build();EB(door.id,0);kt.updateMatrixWorld(true);
  expect(pick(4.23,1.6),"opening","entry");
}
win.pos=3000;build();
expect(pick(2,1.6),"wall","front");
expect(pick(3,1.6),"opening","win");
plan.nodes.push({id:"c",x:6500,y:6500});
plan.walls.push({id:"side",a:"b",b:"c",t:240});
win.wall="side";build();
lt.position.set(10.5,1.6+4*Math.tan(38*Math.PI/180),3);
lt.lookAt(6.5,1.6,3);lt.updateMatrixWorld(true);
expect(studioPick3D(event),"opening","win");
lt.position.z=5;lt.lookAt(6.5,1.6,5);lt.updateMatrixWorld(true);
expect(studioPick3D(event),"wall","side");
door.type="hole";build();
expect(pick(4.5,0,true),"opening","entry");
"""
        result = subprocess.run(
            ["node"], input=engine + driver, text=True, capture_output=True, timeout=12,
        )
        self.assertEqual(result.returncode, 0, result.stderr[-1500:])
