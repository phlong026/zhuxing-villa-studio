"""Run the selection renderer against the same events as the studio template."""

from pathlib import Path
import shutil
import subprocess
import sys
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from selection3d import adapt_selection


class Selection3D(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = (STUDIO.parent / "assets/template.html").read_text(encoding="utf8")
        cls.js = adapt_selection(source.split('<script type="module" crossorigin>')[1].split("</script>")[0])

    def test_reuses_selection_and_rebuild_hooks(self):
        for anchor in (
            'w0("select",()=>{var e;t6();',
            'va(Yn),Fr=!0,t6()',
            'G2++,t6()',
            'G2=Math.max(0,G2-1),t6()',
            'function NS(){return studioExportPNG()',
        ):
            self.assertTrue(anchor in self.js, anchor)
        self.assertEqual(self.js.count("function t6(){"), 1)
        self.assertFalse("e.g.add(oo)" in self.js)

    @unittest.skipUnless(shutil.which("node"), "requires Node")
    def test_live_object_identity_dimensions_and_clearing(self):
        # Reuse the pinned Three.js classes and the editor's actual wall solver
        # without starting a DOM or WebGL renderer.
        three = self.js[self.js.index('const Vm="160",sr='):self.js.index("const m8=[")]
        geometry = "const " + self.js[
            self.js.index('gu=t=>t.status!=="removed";function ke'):self.js.index("function hf(t,e,n,i=0)")
        ]
        geometry += self.js[self.js.index("function I3(t,e){"):self.js.index("function hS(){")]
        js = (STUDIO / "selection3d.js").read_text(encoding="utf8")
        driver = """
const assert = require("node:assert/strict");
const kt=new Ra(),cn=new bt(),Jn=new bt(),W0=new bt(),Ke=Math.PI/180;
let oo=null,L0=true,G2=0;
const win={id:"w1",type:"window",wall:"a",sill:900,head:2500,pos:1900,width:1200};
const win2={...win,id:"w2",pos:4200,width:800};
const sofa={id:"s",w:2400,d:910,h:750,x:2000,y:3200,rot:90};
const model=new bt();model.position.set(2,.15,3.2);model.rotation.y=-Math.PI/2;
const plan={
  height:3100, furniture:[sofa], openings:[win,win2],
  nodes:[{id:"n1",x:2100,y:500},{id:"n2",x:2100,y:5700}],
  walls:[{id:"a",a:"n1",b:"n2",t:240}],
  structs:[{id:"column",kind:"column",x:3100,y:4200,w:300,d:500,rot:45}],
  beams:[{id:"beam",a:{x:0,y:0},b:{x:3000,y:4000},w:240,depth:400}]
};
const k={sel:{},plan,geo:K1(plan),rooms:{regions:[
  {labels:[{id:"r1"}],rects:[{x:0,y:0,w:3000,h:3000},{x:3000,y:0,w:2000,h:2000}]}
]}};
const vo=new Map([["s",{g:model}]]);
const sel=(kind,id)=>{k.sel={kind,id};t6()};
let exported;
function ic(){exported=oo.visible}
const ln={toBlob:fn=>fn("PNG")};
"""
        assertions = """
sel("opening","w1");
assert.equal(oo.name,"studio-selection");
assert.equal(oo.userData.id,"w1");
assert.equal(oo.userData.kind,"opening");
const first = oo.children[0];
assert.deepEqual(first.position,new B(2.1,1.7,2.4));
assert.deepEqual(first.scale,new B(1.2,1.6,.24));
assert.equal(first.rotation.y,-Math.PI/2);
assert.equal(first.children[0].material.depthWrite,false);
assert.equal(first.children[0].material.depthTest,false);
assert.equal(first.children[1].geometry.attributes.position.count,24);
assert.equal(first.children[0].raycast(),undefined);
sel("opening","w2");
assert.equal(first.position.z,4.7);
assert.equal(first.scale.x,.8);
assert.equal(oo.userData.id,"w2");
win2.pos=4050;k.geo=K1(plan);
t6();
assert.equal(first.position.z,4.55);
assert.equal(oo.children[0],first);
assert.equal(kt.children.length,1);
sel("wall","a");
assert.equal(oo.userData.id,"a");
assert.equal(first.scale.y,3.1);
assert.equal(first.scale.x,1.3);
assert.equal(oo.children.filter(x=>x.visible).length,7);
sel("furn","s");
assert.equal(oo.children.filter(x=>x.visible).length,1);
assert.deepEqual(first.scale,new B(2.4,.75,.91));
assert.deepEqual(first.position,new B(2,.525,3.2));
assert.equal(first.rotation.y,-Math.PI/2);
assert.equal(model.children.length,0);
model.position.set(3,.15,4);model.rotation.y=0;sofa.w=3200;
t6();
assert.equal(first.scale.x,3.2);
assert.equal(first.position.z,4);
assert.equal(first.rotation.y,0);
sel("room","r1");
assert.equal(oo.children.filter(x=>x.visible).length,2);
assert.deepEqual(first.scale,new B(3,.015,3));
plan.voids=[{x:0,y:0,w:3000,h:1000}];t6();
assert.deepEqual(first.scale,new B(3,.015,2));
const lamp=new bt();lamp.userData.elecId="lamp";
lamp.add(new fe(new tt(.5,.25,.5),new Mn()));
lamp.position.set(1,2,3);W0.add(lamp);
sel("elec","lamp");
assert.equal(oo.visible,true);
assert.deepEqual(first.scale,new B(.5,.25,.5));
assert.deepEqual(first.position,new B(1,2,3));
sel("beam","beam");
assert.deepEqual(first.scale,new B(5,.4,.24));
assert.equal(first.position.y,2.9);
sel("struct","column");
assert.deepEqual(first.scale,new B(.3,3.1,.5));
assert.equal(first.rotation.y,-Math.PI/4);
sel("node","n1");
assert.equal(first.position.x,2.1);
win.type="door";win.sill=0;win.head=2300;win.width=900;
plan.nodes.forEach(p=>p.x+=1200);
k.geo=K1(plan);sel("opening","w1");
assert.deepEqual(first.position,new B(3.3,1.15,2.4));
assert.deepEqual(first.scale,new B(.9,2.3,.24));
studioExportPNG();
assert.equal(exported,false);
assert.equal(oo.visible,true);
G2=1;t6();assert.equal(oo.visible,false);
G2=0;t6();assert.equal(oo.visible,true);
sel("opening","unknown");assert.equal(oo.visible,false);
sel("opening","w1");sel(null,null);assert.equal(oo.visible,false);
assert.equal(oo.userData.id,null);
assert.equal(oo.userData.kind,null);
"""
        result = subprocess.run(
            ["node"], input=three + geometry + driver + js + assertions,
            text=True, capture_output=True, timeout=10,
        )
        self.assertEqual(result.returncode, 0, result.stderr[-1200:])
