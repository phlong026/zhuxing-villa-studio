"""Check the lightweight viewport against the source stairs, floor cuts and model."""
from pathlib import Path
import subprocess
import sys
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))


class FastDrawing(unittest.TestCase):
    def test_fast_mesh(self):
        from building_demo import primitive_layout
        checks = """
const assert = require('node:assert/strict');
const sample=JSON.parse(require('node:fs').readFileSync('villa.json','utf8'));
const options={width:21040,depth:11240,garage:6800,slab:150,heights:[3300,3000,3000],study:false};
const draw=(changes={},index=1,mode="all",focus="")=>
  villaSolids(villaBuild(sample,{...options,...changes}),index,mode,focus);
const all=draw();
assert.deepEqual([...new Set(all.map(box=>box[7]))],[0,1,2]);
assert.ok(all.some(box=>box[7]===1 && box[6]===0x21876f));
assert.ok(draw({},2,"explode").some(box=>box[7]===2 && box[6]===0x21876f));
assert.ok(!draw({},2,"explode").some(box=>box[7]===1 && box[6]===0x21876f));
assert.ok(all.length>220 && all.length<3000);
assert.ok(all.every(box=>box.slice(0,6).every(Number.isFinite)));
const exists=(boxes,x,y,h)=>boxes.some(([l,t,b,r,d,z])=>l<x&&x<r&&t<y&&y<d&&b<h&&h<z);
assert.ok(exists(all,12000,3100,3350));
assert.ok(!exists(all,13160,7940,3350));
assert.ok(exists(draw({study:true}),13160,7940,3350));
assert.ok(exists(all,13160,7940,6500));
assert.ok(!exists(all,16880,1800,3360));
assert.ok(exists(all,17900,2480,155),'first step at right');
assert.ok(exists(draw({stairStart:'left'}),15860,2480,155),'first step mirrored');
assert.ok(!exists(draw({},0,'one'),12000,3100,3350));
assert.ok(!exists(draw({},1,'cut'),13160,7940,6500));
assert.ok(exists(draw({width:22440}),22200,5300,5000));
assert.ok(exists(draw({heights:[3600,3100,3000],slab:200}),12000,3100,3610));
assert.ok(!exists(draw({},1,'all','atrium'),13160,7940,6500));
assert.ok(exists(draw({study:true},1,'all','atrium'),13160,7940,3380));
"""
        program = primitive_layout() + (STUDIO / "building/model.js").read_text() + checks
        subprocess.run(["node"], cwd=STUDIO / "building", input=program, text=True, check=True)
