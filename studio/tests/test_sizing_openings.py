"""Exercise door/window attachment using the actual editor module source."""
from pathlib import Path
import shutil
import subprocess
import unittest


@unittest.skipUnless(shutil.which("node"), "node is needed for the sizing tests")
class OpeningFit(unittest.TestCase):
    def run_js(self, body):
        code = (Path(__file__).resolve().parents[1] / "sizing-openings.js").read_text()
        setup = """
const assert=require("node:assert/strict");
const wall=(len,endA=120,endB=120)=>({len,endA,endB});
const geo=(...walls)=>({walls:new Map(walls.map((w,i)=>[i,w]))});
const opening=(type,pos,width,id,wall=0)=>({id,wall,type,pos,width,head:2400,sill:900});
const fit=(ops,a,b)=>studioFitOpenings({openings:ops},geo(a),geo(b),new Set());
"""
        subprocess.run(["node"], input=code+setup+body, text=True, check=True, timeout=10)

    def test_relative_center_no_resize_and_no_mutation_of_other_fields(self):
        self.run_js("""
const window=opening("window",1000,1200,"win");
const door=opening("door",3000,900,"door");
const original=[{...window},{...door}];
assert.equal(studioMinWall(wall(4000),[]),0);
fit([window,door],wall(4000),wall(5000));
assert.deepEqual([window,door],[{...original[0],pos:1250},{...original[1],pos:3750}]);
""")

    def test_shrink_accommodates_all_windows_and_keeps_input_order(self):
        self.run_js("""
const a=opening("window",1800,1100,"a"), b=opening("door",3000,1000,"b");
const doors=[b,a];
const min=studioMinWall(wall(4000),doors);
assert.equal(min,2370);
fit(doors,wall(4000),wall(min));
assert.equal(a.pos,670);
assert.equal(b.pos,1750);
assert.deepEqual(doors.map(o=>o.id),["b","a"]);
assert.equal(b.pos-b.width/2-(a.pos+a.width/2),30);
""")

    def test_existing_short_jamb_and_adjacent_glazing(self):
        self.run_js("""
const o=opening("window",1837,1004,"east");
const x=wall(2408,125.5,125.5);
fit([o],x,x);
assert.equal(o.pos,1837);
assert.equal(studioMinWall(x,[o]),1198.5);
const left=opening("window",700,1000,"a"), right=opening("window",1700,1000,"b");
const old=wall(2400);
assert.equal(studioMinWall(old,[right,left]),2240);
fit([right,left],old,wall(2240));
assert.deepEqual([left.pos,right.pos],[620,1620]);
""")

    def test_full_span_void_follows_wall_other_passages_stay_fixed(self):
        self.run_js("""
const rail=opening("hole",2038,4076,"void");
fit([rail],wall(4076,58.5,129),wall(4576,58.5,129));
assert.deepEqual([rail.pos,rail.width],[2288,4576]);
const inset=opening("hole",1460,2800,"inset");
fit([inset],wall(3000,60,140),wall(2750,60,140));
assert.deepEqual([inset.pos,inset.width],[1335,2550]);
const hole=opening("hole",1600,900,"passage");
fit([hole],wall(3200),wall(2950));
assert.equal(hole.width,900);
""")

    def test_conflict_is_atomic_and_explains_required_length(self):
        self.run_js("""
const ops=[opening("window",1000,1200,"w1"),opening("garage",3000,5000,"g",1)];
const original=JSON.stringify(ops);
assert.throws(()=>studioFitOpenings({openings:ops},geo(wall(3000),wall(6000)),
  geo(wall(4000),wall(5200)),new Set([1])), /5240/);
assert.equal(JSON.stringify(ops),original);
assert.throws(()=>studioFitOpenings({openings:ops},geo(wall(3000),wall(6000)),
  geo(wall(4000)),new Set()), /墙/);
assert.equal(JSON.stringify(ops),original);
""")
