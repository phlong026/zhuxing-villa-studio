"""Controller behaviour, independent of the WebGL rendering surface."""
from pathlib import Path
import shutil
import subprocess
import unittest

STUDIO = Path(__file__).resolve().parents[1]


@unittest.skipUnless(shutil.which("node"), "Node is required to exercise 3D gestures")
class Edit3D(unittest.TestCase):
    def run_js(self, cases):
        script = (STUDIO / "edit3d.js").read_text()
        subprocess.run(["node"], input=script + "\nconst assert=require('node:assert/strict');\n" + cases,
                       text=True, check=True, timeout=10)

    def test_return_from_walk_reprojects_handles_with_each_fov_change(self):
        import sys
        sys.path.insert(0, str(STUDIO))
        from editor import adapt
        page=adapt((STUDIO.parent/"assets/template.html").read_text())
        projection=page[page.index("function Il(){"):page.index("function Ih(t=lt.aspect)")]
        self.run_js(projection + """
const L0=true,Tn=()=>false,studioTop=false,he={active:false},ys=null,dh=6;
const zt={mouseButtons:{}},sr={},ot=()=>false;
const lt={fov:76,position:{distanceTo:()=>38},updateProjectionMatrix(){}};
let projected=0;
studioProjectHandles=()=>{projected=lt.fov};
for (let i=0;i<80;i++) {
  Il();
  assert.equal(projected,lt.fov);
}
assert.equal(lt.fov,45);
""")

    def test_small_projected_sofa_keeps_its_centre_draggable(self):
        self.run_js("""
const lt={updateMatrixWorld(){}},ln={getBoundingClientRect:()=>({width:620,height:774})};
const center={x:0,y:0,clone(){return this},project(){return this}};
const point={x:7/310,y:0,z:-1,clone(){return this},applyMatrix4(){return this}};
const dot={point,center,style:{setProperty(){}}};
studioHandles.set("d",dot);
studioProjectHandles();
assert(parseFloat(dot.style.left)>=330);
assert.equal(parseFloat(dot.style.top),387);
// After zooming in the handle follows its real attachment point.
point.x=60/310;
studioProjectHandles();
assert.equal(parseFloat(dot.style.left),370);
""")

    def test_saved_event_and_camera_changes(self):
        self.run_js("""
const listeners={},w0=(type,handler)=>listeners[type]=handler;
const zt={addEventListener(){}},Hs=window={addEventListener(){}},ln={};
class ResizeObserver {observe(){}}
let calls=0;
studioSyncEdit3D=()=>calls++;
studioBindEdit3D();
listeners.commit({saved:true,silent:true});
assert.equal(calls,0);
listeners.commit();
assert.equal(calls,1);
// The 6° top-view camera can move beyond the previous clipping distance
// before the viewer updates its far plane in the next animation frame.
const lt={updateMatrixWorld(){},matrixWorldInverse:{},projectionMatrix:{}};
ln.getBoundingClientRect=()=>({width:800,height:500});
const p={x:.5,y:0,clone(){return this},applyMatrix4(m){
  this.z=m===lt.matrixWorldInverse?-322:1.001;return this;
}};
const dot={point:p,style:{}};
studioHandles.set("w",dot);
studioProjectHandles();
assert(!dot.hidden);
assert.equal(dot.style.left,"600px");
""")

    def test_highlight_uses_opening_span_and_only_the_interactive_plan(self):
        self.run_js("""
const k={sel:{kind:"opening",id:"a"},plan:{openings:[{id:"a",wall:"w",width:1200,pos:1700}]},
    geo:{walls:new Map([["w",{a:{x:4,y:700},u:{x:0,y:-1},ht:120}]])}};
const Re={s:.02,ox:50,oy:30},s1=2,studioSession=null;
let peek=false,stroke;
const document={getElementById:()=>({dataset:{peek:String(peek)}})};
function ke(w,s){return {x:w.a.x+w.u.x*s,y:w.a.y+w.u.y*s}}
const ctx={save(){},restore(){},setTransform(){},translate(x,y){this.origin=[x,y]},
  rotate(a){this.angle=a},fillRect(){},strokeRect(...args){stroke=args}};
studioHighlightOpening(ctx);
assert.deepEqual(ctx.origin,[4,-1000]);
assert.equal(ctx.angle,-Math.PI/2);assert.equal(stroke[2],1200);
stroke=null;peek=true;studioHighlightOpening(ctx);
assert.equal(stroke,null);
""")

    def test_prevent_interleaved_2d_and_3d_drags(self):
        self.run_js("""
const listeners={},w0=()=>{},zt={addEventListener(){}},Hs={addEventListener(){}},ln={};
const window={addEventListener:(name,fn)=>listeners[name]=fn};
class ResizeObserver {observe(){}}
studioBindEdit3D();
const event={button:0,preventDefault(){this.prevented=true},
    stopImmediatePropagation(){this.stopped=true}};
studioDrag3D={pointerId:10};
listeners.pointerdown(event);
assert(event.prevented && event.stopped);
studioDrag3D=null;
const Ae={kind:"wall"},he={active:false},ot=()=>false,bo={},studioSession=null;
assert(studioBegin3D(event));
""")

    def test_axes_and_symmetric_handles(self):
        self.run_js("""
const wall={a:{x:500,y:4500},b:{x:500,y:500},u:{x:0,y:-1},len:4000};
const base={geo:{walls:new Map([["a",wall]])},plan:{
  openings:[{id:"w",wall:"a",width:1100,pos:1900}],
  furniture:[{id:"s",w:2200,d:900,h:800,x:3000,y:1800,rot:90}]}};
function change(kind,id,field,dx,dy){
  return studioDragPatch({base,sel:{kind,id},field},dx,dy);
}
assert.deepEqual(change("wall","a",null,-100,50),{axis:400});
assert.deepEqual(change("wall","a","length",130,170),{length:4170});
assert.deepEqual(change("opening","w",null,100,-180),{pos:2080});
assert.deepEqual(change("opening","w","width",100,50),{width:1000});
assert.deepEqual(change("furn","s",null,32,38),{x:3030,y:1840});
assert.deepEqual(change("furn","s","w",30,-50),{w:2100});
assert.deepEqual(change("furn","s","d",30,-50),{d:840});
""")

    def test_preview_cancel_invalid_release_and_undo_boundary(self):
        self.run_js("""
let commits=0, changes=0, error="";
const base={plan:{furniture:[{id:"s",x:50,y:30,rot:0}]}};
const k={...base,sel:{kind:"furn",id:"s"}},ln={hasPointerCapture:()=>false,style:{}};
function studioTransform3D(start,sel,patch){
  assert.strictEqual(start,base);
  if(patch.x<0) throw Error("冲突");
  return {plan:{furniture:[patch]}};
}
function studioSwap(next){Object.assign(k,next)}
function Nt(event){if(event==="change") changes++}
function Le(){commits++}
function oc(){}
studioSyncEdit3D=(msg="")=>{error=msg};
const read=()=>k.plan.furniture[0].x;
function drag(){
  studioDrag3D={sel:k.sel,base,field:null,pointerId:7};
  studioPreview3D(10,0);
  assert.equal(read(),60);
  studioPreview3D(50,0);
  assert.equal(read(),100);
  assert.equal(commits,0);
}
drag();studioEnd3D(false);
assert.strictEqual(k.plan,base.plan);
assert.equal(commits,0);
assert.equal(studioDrag3D,null);
drag();studioPreview3D(-200,0);studioEnd3D(true);
assert.strictEqual(k.plan,base.plan);
assert.equal(commits,0);assert.equal(error,"冲突");
drag();studioPreview3D(0,0);studioEnd3D(true);
assert.strictEqual(k.plan,base.plan);
assert.equal(commits,0);
drag();studioEnd3D(true);
assert.equal(commits,1);assert.equal(read(),100);
assert(changes>=7);
""")


if __name__ == "__main__":
    unittest.main()
