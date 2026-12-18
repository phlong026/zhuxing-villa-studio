"""The floor plan remains the only source of truth during recognition review."""
from pathlib import Path
import shutil
import subprocess
import unittest


@unittest.skipUnless(shutil.which('node'), 'Node is required')
class ObjectList(unittest.TestCase):
    def test_reclassify_and_fit_outside_objects(self):
        source = (Path(__file__).resolve().parents[1] / "object-list.js").read_text()
        checks = """
const assert = require('node:assert/strict');
const original={id:'a',key:'wardrobe',rot:270,x:5000,y:11000,w:3000,d:650,h:2200,cab:{cols:[]}};
const k={geo:{bounds:{x:0,y:0,w:10000,h:9000}},plan:{furniture:[original]}};
const ot=()=>false, Ht={desk:{name:'书桌',w:1400,d:600,h:760}};
const X1=(key,x,y,rot,patch)=>({...Ht[key],key,x,y,rot,...patch});
const converted=studioReclassify(original,'desk');
assert.deepEqual(converted,{id:'a',key:'desk',name:'书桌',x:5000,y:11000,rot:270,w:3000,d:650,h:760});
assert.strictEqual(k.plan.furniture[0],original);
const outside=studioReclassify({...original,opt:{site:true,shelves:3}},'desk');
assert.deepEqual(outside.opt,{site:true});
assert.equal(studioFitBounds().h,12500);
assert.equal(k.geo.bounds.h,9000);
assert.equal(studioReclassify(original,'bad'),null);
"""
        result = subprocess.run(["node"],input=source+checks,text=True,capture_output=True,timeout=10)
        self.assertEqual(result.returncode,0,result.stderr[-600:])
