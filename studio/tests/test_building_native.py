"""Run the pinned viewer, including native slab meshes, without a GPU."""
from pathlib import Path
import subprocess
import sys
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from editor import adapt
from building.native import preview_html


class BuildingNative(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        html = adapt((STUDIO.parent / "assets/template.html").read_text(encoding="utf-8"))
        result = preview_html(html)
        cls.module = result.split('<script type="module" crossorigin>', 1)[1].split("</script>", 1)[0]

    def test_viewer_replaces_editor_bootstrap(self):
        self.assertIn("window.villaRender", self.module)
        self.assertNotIn("eW();uI();", self.module)
        self.assertNotIn('new ResizeObserver(R3).observe(Hs),R3(),uz()', self.module)
        self.assertNotIn('window.addEventListener("beforeunload"', self.module)
        self.assertNotIn("R3(),requestAnimationFrame(IS)", self.module)
        self.assertNotIn("LU(p0)", self.module)
        self.assertIn("new D8(lt,ln)", self.module)  # native OrbitControls
        with self.assertRaises(ValueError):
            preview_html("<html></html>")

    def test_native_modes_and_slab_openings(self):
        # Keep the actual zL, Mp, K1, Fm, Ua, Mi, Vo, nm and slab constructors.
        # Replace only the DOM and WebGL rendering calls.
        setup = """
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const spec=JSON.parse(readFileSync('villa.json','utf8'));
const original=JSON.stringify(spec);
const element={
  querySelector(){return this},querySelectorAll(){return []},createElement(){return this},
  getElementById(){return this},addEventListener(){},style:{}
};
const window=globalThis, frames=[], handlers={};
Object.assign(window,{__PRESET__:{spec},location:{search:'',href:'about:srcdoc'},document:element,
  MutationObserver:class{observe(){}},ResizeObserver:class{observe(){}},Image:class{},
  addEventListener(){},removeEventListener(){},requestAnimationFrame(fn){return frames.push(fn)},
  devicePixelRatio:1,innerWidth:900,innerHeight:650});
"""
        checks = """
oS=()=>{
  L0=true;
  cn=new bt; Yn=new bt; Jn=new bt; Rn=new bt;
  p0={clippingPlanes:[],shadowMap:{}};
  lt=new Pn(45,1.4,.05,300);
  zt={target:new B(),update(){},addEventListener(type,fn){handlers[type]=fn}};
};
To=()=>{};
Qs=()=>{};
const draw=(index,mode,focus='',reset=true)=>{
  assert.equal(window.villaRender(spec,index,mode,focus,reset),true,window.villaError);
  assert.ok(Number.isFinite(lt.position.length()));
};
let draws=0;
n6=()=>{draws++};
draw(0,'all');
assert.equal(p0.shadowMap.autoUpdate,false);
assert.equal(p0.shadowMap.needsUpdate,true);
assert.equal(frames.length,1);
frames.shift()(10);
assert.equal(draws,1);
assert.equal(frames.length,0,'static villa must not draw continuously');
p0.shadowMap.needsUpdate=false;
handlers.change({});
handlers.change({});
assert.equal(frames.length,1,'coalesce many orbit events');
frames.shift()(20);
assert.equal(p0.shadowMap.needsUpdate,false,'reuse shadow map while orbiting');
element.style.display='none';
handlers.change({});
frames.shift()(30);
assert.equal(draws,2,'do not render the hidden detailed canvas');
element.style.display='block';
assert.deepEqual(Ua(),[0,1,2]);
assert.equal(ri.exT,0);
const pose=lt.position.clone(), firstPlan=k.plan, second=J.floors[1].plan;
spec.floors[0].height+=150;
draw(0,'all','',false);
assert.ok(lt.position.equals(pose),'size edits should preserve camera');
assert.notEqual(k.plan,firstPlan);
assert.equal(J.floors[1].plan,second,'retain the unchanged floor cache');
assert.equal(Mi(2),6750);
spec.floors[0].height-=150;
draw(1,'explode');
assert.equal(J.view3d,'all');
assert.equal(ri.exT,1);
draw(1,'one');
assert.equal(ri.exT,0);
assert.deepEqual(Ua(),[1]);
draw(1,'cut');
assert.deepEqual(Ua(),[0,1]);
draw(0,'all','atrium');
assert.equal(J.cur,1,'atrium belongs to second-floor slab');
assert.equal(k.plan,second,'camera commands must not reparse all floors');
assert.equal(Math.round(zt.target.x*1000),13160);
assert.ok(p0.clippingPlanes[0].constant>0 && p0.clippingPlanes[0].constant<2);
// Raycast the actual Three.js slab, not an SVG approximation of its openings.
function hasSlab(x,z) {
  const geometry=yh(fS(k.plan),-.006,J.slab/1000-.012);
  const mesh=new fe(geometry);
  const hits=new Ch(new B(x,1,z),new B(0,-1,0)).intersectObject(mesh);
  geometry.dispose();
  return hits.length>0;
}
assert.ok(!hasSlab(13.16,7.94) && !hasSlab(16.88,1.36));
assert.ok(hasSlab(12,3.3));
draw(2,'all','stair');
assert.equal(J.cur,2);
assert.equal(Math.round(zt.target.x*1000),16880);
assert.ok(!hasSlab(16.88,1.36) && hasSlab(13.16,7.94));
draw(0,'all');
assert.equal(p0.clippingPlanes.length,0);
assert.equal(JSON.stringify(spec),original,'viewer must not mutate shared spec');
spec.floors[1].voids.splice(1,1);
spec.floors[1].rooms.find(room=>room.name==='挑空').name='书房';
draw(1,'one','atrium');
assert.ok(hasSlab(13.16,7.94),'conversion to study should close the slab');
window.villaRender(spec,99,'one','',true);
assert.ok(window.villaError);
draw(0,'all');
assert.equal(ts.length,0,'do not populate editor history');
// Three walls with different top material plus a separate pane of glass.
const root=new bt(), side=new Mn(), top=new Mn(), pane=new Mn({transparent:true});
for(let i=0;i<3;i++) {
  const wall=new fe(new tt(1,1,1),[side,side,top,side,side,side]);
  wall.position.x=2*i;
  root.add(wall);
}
const glass=new fe(new tt(1,1,1),pane);
root.add(glass);
villaBatch(root);
const visible=root.children.filter(mesh=>mesh.visible);
assert.equal(visible.length,3);
assert.ok(visible.includes(glass));
assert.equal(visible.find(mesh=>mesh.material===top).geometry.index.count,18);
assert.equal(visible.find(mesh=>mesh.material===side).geometry.index.count,90);
villaUnbatch(root);
assert.equal(root.children.length,4);
assert.ok(root.children.every(mesh=>mesh.visible));
"""
        result = subprocess.run(["node", "--input-type=module"], cwd=STUDIO / "building",
                                input=setup + self.module + checks, text=True,
                                capture_output=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr[-1800:])


if __name__ == "__main__":
    unittest.main()
