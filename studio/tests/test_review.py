"""Recheck the OCR anchors against the current plan, including manual corrections."""
import shutil
import subprocess
import unittest
from pathlib import Path


class Review(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "requires Node")
    def test_labels_are_not_room_boundaries(self):
        js = (Path(__file__).resolve().parents[1] / "app.js").read_text()
        start = js.index("function checkRooms(")
        check = js[start:js.index("function info(", start)]
        script = """
const assert = require('node:assert/strict');
const labels = [{name:"茶室",at:[1,1]},{name:"影音室",at:[2,5]},
                {name:"庭院",at:[10,15]},{name:"公卫",at:[9,9]}];
const rect = (y,h)=>({x:0,y,w:4,h});
const joined = [{rects:[rect(0,3),rect(3,4)]}];
const before = JSON.stringify(labels);
assert.deepEqual(checkRooms(labels,joined), {
  missing:["公卫"], shared:["茶室、影音室"], outside:["庭院"], unnamed:0
});
const split = [{rects:[rect(0,3)]},{rects:[rect(3,4)]},{rects:[rect(10,1)]}];
assert.deepEqual(checkRooms(labels,split), {
  missing:["公卫"], shared:[], outside:["庭院"], unnamed:1
});
assert.equal(before,JSON.stringify(labels));
"""
        subprocess.run(["node"], input=check+script, text=True, check=True, timeout=10)

    @unittest.skipUnless(shutil.which("node"), "requires Node")
    def test_recent_plans_reuse_their_original_scan_mode(self):
        js = (Path(__file__).resolve().parents[1] / "app.js").read_text()
        start = js.index("async function generate(")
        generate = js[start:js.index('el("import").onclick', start)]
        script = """
const assert = require("node:assert/strict");
let busy=false, task, url, debug=false;
const el=()=>({value:"3.2",checked:true}), importer={close(){}};
const problem=e=>{if(e)throw Error(e)}, showModel=()=>{}, setBusy=()=>{};
const request=async path=>{url=path;return {json:async()=>({})}};
(async()=>{
  for(const record of [{},{furniture:false},{furniture:true}]) {
    await generate({...record,height:3.2,width:21.04});
    assert.equal(new URLSearchParams(url.split("?")[1]).get("furniture"),
      record.furniture===true ? null : "0");
  }
})();
"""
        subprocess.run(["node"],input=generate+script,text=True,check=True,timeout=10)
