"""Verify the bird's-eye camera and wall materials with the bundled Three.js."""
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from editor import adapt


class WallVisibility(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.template = (STUDIO.parent / "assets/template.html").read_text(encoding="utf8")

    def test_editor_updates_after_orbit_rebuild_and_drag(self):
        html = adapt(self.template)
        for marker in ('id="studioAutoFade"', 'studioBindOcclusion();',
                       'studioUpdateOcclusion(),mS()', 'studioResetOcclusion();gB(),TS()',
                       'studioFadeDirty=!0,va(Yn)', 'G2++,studioResetOcclusion()',
                       'function NS(){return studioSolidSnapshot()'):
            self.assertEqual(html.count(marker), 1, marker)

    @unittest.skipUnless(shutil.which("node"), "Requires Node")
    def test_occlusion_switches_with_camera_without_changing_the_plan(self):
        source = self.template
        engine = source[source.index('const Vm="160",sr='):source.index("const m8=[")]
        engine += source[source.index("const cm=t=>{for(let e=t.object"):source.index("function ef(t,e){Nl.")]
        controls = (STUDIO / "occlusion.js").read_text(encoding="utf8")
        cases = """
const assert=require('node:assert/strict');
const kt=new Ra(),cn=new bt(),Yn=new bt(),lt=new Pn(45,1.4,.01,300),vo=new Map();
const k={view:'split',plan:{height:3200,furniture:[]}},he={active:false},bo={on:false},wl={on:false};
let studioTop=false,G2=0,top=false,multi=false,orbit;
const Tn=()=>top,ot=()=>multi,DS=()=>false,button={setAttribute(key,value){this[key]=value}},
  ye=()=>button,zt={addEventListener(name,cb){assert.equal(name,'change');orbit=cb}};
kt.add(cn,Yn);
const wallMat=new Mn({color:'#ccc'}),capMat=new Mn({color:'#222'});
function wall(id,x,z,span=5,h=3.2){
  const g=new bt(),face=new fe(new tt(span,h,.2),[wallMat,wallMat,capMat,wallMat,wallMat,wallMat]);
  face.castShadow=true;face.position.y=h/2;g.position.set(x,0,z);
  g.userData.studioWallId=id;g.add(face);cn.add(g);return g;
}
const front=wall('a',0,1.6),back=wall('b',0,-1.6),adjacent=wall('c',7,1.6);
const core=new fe(new tt(5,3,.18),wallMat);core.userData.core=true;cn.add(core);
const skirt=new fe(new tt(5,.08,.02),wallMat);skirt.userData.studioWallId='a';cn.add(skirt);
const sofa={id:'s',type:'sofa',w:2200,d:950,h:820,x:0,y:0};
const group=new bt();vo.set('s',{g:group});Yn.add(group);k.plan.furniture.push(sofa);
const initial=JSON.stringify(k.plan);
function pose(x,y,z) {
  lt.position.set(x,y,z);lt.lookAt(0,.4,0);lt.updateMatrixWorld(true);
  orbit();studioUpdateOcclusion();
}
const faded=()=>[...new Set(cn.children.filter(c=>c.userData.studioFaded).map(c=>c.userData.studioWallId))];
const original=front.children[0].material;
studioBindOcclusion();
// Orbiting a furnished plan must not test every wall mesh against every ray.
function countHits(mesh) {
  let visits=0;
  const cast=mesh.raycast;
  mesh.raycast=function(...args){visits++;return cast.apply(this,args)};
  return ()=>visits;
}
const away=countHits(adjacent.children[0]),near=countHits(front.children[0]);
pose(0,8,10);
assert.deepEqual(faded(),['a']);
assert.equal(away(),0); // outside every sightline
assert.equal(near(),1); // already known to occlude the first sample
assert(button['aria-pressed']==='true');
assert.equal(core.visible,false);
assert.equal(skirt.userData.studioFaded,true);
assert.equal(skirt.material.depthWrite,false);
assert.equal(front.children[0].castShadow,false);
const ghost=front.children[0].material;
assert(ghost.every(m=>m.transparent && !m.depthWrite && m.opacity>0 && m.opacity<.5));
assert.strictEqual(back.children[0].material[0],wallMat);
assert.equal(wallMat.transparent,false);
assert.equal(capMat.opacity,1);
pose(.1,8,10);
assert.strictEqual(front.children[0].material,ghost);
pose(0,8,-10);
assert.deepEqual(faded(),['b']);
assert.strictEqual(front.children[0].material,original);
assert.equal(front.children[0].castShadow,true);
pose(0,16,1);
assert.deepEqual(faded(),[]);
assert(core.visible);
pose(0,8,10);
button.onclick();studioUpdateOcclusion();
assert.deepEqual(faded(),[]);assert.equal(button['aria-pressed'],'false');
assert.equal(core.visible,true);
button.onclick();studioUpdateOcclusion();
assert.deepEqual(faded(),['a']);
for(const mode of [v=>studioTop=v,v=>top=v,v=>multi=v,v=>he.active=v,v=>wl.on=v,v=>bo.on=v]){
  mode(true);studioUpdateOcclusion();assert.deepEqual(faded(),[]);assert(core.visible);
  mode(false);studioUpdateOcclusion();assert.deepEqual(faded(),['a']);
}
assert.equal(JSON.stringify(k.plan),initial);
// A resized pane changes the frustum without changing the orbit.
group.position.x=7;lt.aspect=.45;lt.updateProjectionMatrix();
pose(0,8,10);assert.deepEqual(faded(),[]);
lt.aspect=1.7;lt.updateProjectionMatrix();studioUpdateOcclusion();
assert.deepEqual(faded(),['c']);
lt.fov=12;lt.updateProjectionMatrix();studioUpdateOcclusion();
assert.deepEqual(faded(),[]);
lt.fov=45;lt.updateProjectionMatrix();group.position.x=0;
const inner=wall('d',0,1);studioResetOcclusion();pose(0,8,10);
assert.deepEqual(faded(),['a','d']);
group.position.set(0,0,3);studioFadeDirty=true;studioUpdateOcclusion();
assert.deepEqual(faded(),[]); // no wall behind the sofa should fade
group.position.set(0,0,0);group.visible=false;studioFadeDirty=true;studioUpdateOcclusion();
assert.deepEqual(faded(),[]);
group.visible=true;pose(0,8,10);
assert.deepEqual(faded(),['a','d']);
function studioExportPNG(){assert.deepEqual(faded(),[]);assert(core.visible);return 'opaque'}
assert.equal(studioSolidSnapshot(),'opaque');
studioUpdateOcclusion();assert.deepEqual(faded(),['a','d']);
let disposed=false;
front.children[0].material[0].addEventListener('dispose',()=>disposed=true);
studioResetOcclusion();
assert(disposed);assert.strictEqual(front.children[0].material,original);
assert.equal(core.visible,true);
cn.clear();const low=wall('low',0,1.6,4,.15);
pose(0,8,10);
assert.deepEqual(faded(),[]); // sightline passes above the low wall
const partial=wall('edge',.86,1.1,.45);
pose(0,8,10);
assert.deepEqual(faded(),['edge']); // only the right armrest is covered
partial.children[0].visible=false;pose(0,8,10);assert.deepEqual(faded(),[]);
partial.children[0].visible=true;
group.rotation.y=Math.PI/2;studioFadeDirty=true;studioUpdateOcclusion();
assert.deepEqual(faded(),[]);
// Villa one, 38° elevation and 44° azimuth. A second wall starts halfway
// across the projected right armrest. The four corner rays miss that wall.
studioResetOcclusion();cn.clear();
wall('neighbour',18.102,11.102,5.58,3.35);
group.rotation.y=0;group.position.set(12.438,0,8.948);
lt.position.set(33.601,27.601,29.456);lt.lookAt(10.52,1.675,5.614);
orbit();studioUpdateOcclusion();
assert.deepEqual(faded(),['neighbour']);
// Background floor finishes must not hide walls until explicitly selected.
for (const floor of [{type:'rug'},{type:'rugRound'},{type:'lawn'},{opt:{site:true,land:true}}]){
  const item={...sofa,...floor};
  k.plan.furniture=[item];k.sel={};
  assert.deepEqual([...studioOccludingWalls()],[]);
  k.sel={kind:'furn',id:item.id};
  assert.deepEqual([...studioOccludingWalls()],['neighbour']);
}
// Outdoor chairs and tables are still furniture, even off the ground slab.
k.plan.furniture=[{...sofa,opt:{site:true}}];k.sel={};
assert.deepEqual([...studioOccludingWalls()],['neighbour']);
// The mesh uses preset dimensions internally, but the probes already use
// edited plan dimensions. Never multiply the camera samples a second time.
group.scale.set(.15,1,1);
assert.deepEqual([...studioOccludingWalls()],['neighbour']);
"""
        result = subprocess.run(["node"], input=engine + controls + cases, text=True,
                                capture_output=True, timeout=12)
        self.assertEqual(result.returncode, 0, result.stderr[-1200:])


if __name__ == "__main__":
    unittest.main()
