"""Exercise the sizing form and preview lifecycle with a fake editor API."""
from pathlib import Path
import shutil
import subprocess
import unittest


@unittest.skipUnless(shutil.which("node"), "requires Node")
class SizingPanel(unittest.TestCase):
    def test_preview_locks_conflicts_and_cancel(self):
        path = Path(__file__).resolve().parents[1] / "sizing-panel.js"
        code = path.read_text()
        fixture = """
const assert = require("node:assert/strict");
const ids = new Map();
let keydown, ready, timer, request, marked, committed, cancelled = 0, resets = 0;
function element() {
  return {children:[],classList:{toggle(){}},setAttribute(){},insertAdjacentHTML(){},
          append(...children){this.children.push(...children)},
          replaceChildren(...children){this.children=children},focus(){},select(){}};
}
function field(id) {
  if (!ids.has(id)) ids.set(id, element());
  return ids.get(id);
}
global.document = {body:element(),getElementById:field,createElement:element,
  addEventListener(type,cb){if(type==='DOMContentLoaded')ready=cb;else keydown=cb}};
field("sizingPanel").hidden = true;
field("sizingBtn").parentElement = {children:[field("sizingBtn"),field("undoBtn")]};
global.window = {dispatchEvent(){},addEventListener(type,cb){if(type==='keydown')keydown=cb}};
global.setTimeout=cb=>(timer=cb,1);
global.clearTimeout=()=>{timer=null};
const initial = {width:14000,depth:9500,area:96.75,selected:null,rooms:[
 {id:"a",name:"车库",width:6503.5,depth:6100,area:39.67,locked:false},
 {id:"b",name:"公卫",width:2400,depth:2450,area:5.88,locked:true}]};
window.studioSizing = {
  start(){return initial}, mark(req){marked=req},
  preview(req) {
    request=req;
    if(req.width<1800)throw Error('窗宽超出可用墙段');
    return {...initial,width:14600,area:100.07,changedWalls:5,changedOpenings:2,changedRooms:1};
  },
  cancel(){cancelled++}, reset(){resets++}, apply(req){committed=req}
};
function flush(){if(timer)timer()}
"""
        tests = """
ready();
field("sizingBtn").onclick();
assert.equal(field("sizingPanel").hidden,false);
assert.equal(field("undoBtn").inert,true);
assert.equal(+field("sizeWidth").value,14000);
field("sizeRoom").onclick();
assert.equal(+field("sizeWidth").value,6503.5);
assert.equal(marked.roomId,"a");
assert.equal(marked.mode,"room");
field("sizeWidth").value="7103.5";field("sizeWidth").oninput();flush();
assert.equal(request.mode,"room");
assert.equal(request.roomId,"a");
assert.equal(request.width,7103.5);
assert.equal(request.depth,6100);
assert.deepEqual(request.locks,["b"]);
assert.equal(field("sizeApply").disabled,false);
field("sizePreview").onclick();assert.equal(resets,1);
field("sizePreview").onclick();
field("sizeWidth").value="100";field("sizeWidth").oninput();flush();
assert.equal(field("sizeApply").disabled,true);
assert.match(field("sizeError").textContent,/窗宽/);
field("sizeCancel").onclick();
assert.equal(cancelled,1);
assert.equal(field("undoBtn").inert,false);
assert.equal(field("sizingPanel").hidden,true);
field("sizingBtn").onclick();
field("sizeBuilding").onclick();
field("sizeFixedY").value="bottom";
field("sizeDepth").value="10500";field("sizeDepth").oninput();flush();
field("sizeApply").onclick();
assert.equal(committed.mode,"building");
assert.equal(committed.fixedY,"bottom");
assert.equal(committed.depth,10500);
// A prior proportional resize leaves fractional room dimensions. Changing
// only one field must preserve the other exact value, not round it.
initial.rooms[0].depth = 6123.136999999999;
initial.selected = "a";
field("sizingBtn").onclick();
field("sizeWidth").value="6900";field("sizeWidth").oninput();flush();
assert.equal(request.width,6900);
assert.equal(request.depth,initial.rooms[0].depth);
field("sizeKeepOuter").checked=true;field("sizeKeepOuter").onchange();
assert.equal(request.keepOuter,true);
const lockA = field("sizeLocks").children[0].children[0];
lockA.checked=true;
lockA.onchange();
assert.equal(field("sizeWidth").disabled,true);
assert.deepEqual(marked.locks,["a","b"]);
assert.equal(field("sizeApply").disabled,false);
field("sizeApply").onclick();
assert.deepEqual(committed.locks,["a","b"]);
assert.equal(committed.width,initial.rooms[0].width);
field("sizingBtn").onclick();
field("sizeDepth").value="6500";field("sizeDepth").oninput();
keydown({key:"Escape",preventDefault(){},stopImmediatePropagation(){}});
assert.equal(cancelled,2);
assert.equal(timer,null);
assert.equal(field("sizingPanel").hidden,true);
"""
        subprocess.run(["node"], input=fixture+code+tests, text=True, check=True, timeout=10)
