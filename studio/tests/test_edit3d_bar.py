"""Run the 3D inspector's input lifecycle against a small DOM stub."""
from pathlib import Path
import shutil
import subprocess
import unittest


FIXTURE = """
const assert = require('node:assert/strict');
function element(tag) {
  return {
    tag, children: [], dataset: {}, hidden: false,
    append(...nodes) { this.children.push(...nodes) },
    replaceChildren(...nodes) { this.children = nodes },
    setAttribute(name, value) { this[name] = value },
    focus() { document.activeElement = this },
    blur() {
      if (document.activeElement !== this) return;
      document.activeElement = null;
      this.onblur();
    }
  };
}
const pane = element("div");
const document = {
  createElement: element, activeElement: null,
  getElementById(id) { return id === "pane3d" ? pane : all(pane).find(el => el.id === id) }
};
function all(el) { return [el, ...el.children.flatMap(all)] }
const inputs = () => all(pane).filter(el => el.tag === "input");
const field = key => inputs().find(input => input.dataset.field === key);
const wall = {kind:"wall", id:"a", name:"墙体", fields:[
  {key:"length", label:"墙长", value:3500.123456},
  {key:"axis", label:"轴线位置", value:1500}]};
let calls = [], cleared = 0;
function studioEditValue(key, value) {
  calls.push([key, value]);
  const valid = key !== "length" || value > 0;
  if (valid) wall.fields.find(item => item.key === key).value = value;
  studioRenderEditBar({...wall, error:valid ? "" : "墙长无效"});
  return valid;
}
function studioClearEdit() { cleared++; studioRenderEditBar(null) }
function keydown(input, key) {
  const event = {key, preventDefault(){ this.prevented=true }, stopPropagation(){ this.stopped=true }};
  input.onkeydown(event);
  if (!event.stopped) pane.children[0].onkeydown(event);
  assert.ok(event.stopped);
  return event;
}
"""


@unittest.skipUnless(shutil.which("node"), "requires Node")
class Edit3dBar(unittest.TestCase):
    def run_js(self, checks):
        source = Path(__file__).resolve().parents[1] / "edit3d-bar.js"
        subprocess.run(["node"], input=FIXTURE + source.read_text() + checks,
                       text=True, check=True, timeout=10)

    def test_commit_one_field_on_enter_or_blur_and_cancel_on_escape(self):
        self.run_js("""
studioRenderEditBar(wall);
const length = field("length"), axis = field("axis");
assert.equal(inputs().length, 2);
length.focus();
length.blur();
assert.deepEqual(calls, []);
length.focus();
length.value = "3700";
studioRenderEditBar(wall);
assert.equal(field("length"), length);
assert.equal(length.value, "3700");
assert.ok(keydown(length, "Enter").prevented);
length.blur();
assert.deepEqual(calls, [["length",3700]]);
axis.focus();
axis.value = "-250";
axis.blur();
assert.deepEqual(calls[1], ["axis",-250]);
length.focus();
length.value = "4200";
assert.ok(!keydown(length, "Delete").prevented);
assert.ok(keydown(length, "Escape").prevented);
length.blur();
assert.equal(+length.value, 3700);
assert.equal(calls.length, 2);
""")

    def test_external_updates_do_not_revert_on_blur(self):
        self.run_js("""
studioRenderEditBar(wall);
const axis = field("axis");
axis.focus();
wall.fields[1].value = 1800;
studioRenderEditBar(wall);
axis.blur();
assert.equal(+axis.value, 1800);
assert.deepEqual(calls, []);
""")

    def test_invalid_input_does_not_replace_valid_dimension(self):
        self.run_js("""
studioRenderEditBar(wall);
const length = field("length");
length.focus();
length.value = "";
length.blur();
assert.ok(+length.value > 3500);
assert.equal(calls.length, 0);
length.focus();
length.value = "-5";
keydown(length, "Enter");
assert.ok(+field("length").value > 3500);
assert.ok(all(pane).some(el => !el.hidden && el.textContent === "墙长无效"));
assert.deepEqual(calls, [["length",-5]]);
""")

    def test_switch_selection_drag_and_clear(self):
        self.run_js("""
studioRenderEditBar(null);
assert.ok(!pane.children.length || pane.children[0].hidden);
studioRenderEditBar(wall);
const old = field("length");
old.focus();
old.value = "4000";
studioRenderEditBar({...wall, id:"b", fields:[{...wall.fields[0],value:2800},wall.fields[1]]});
old.blur();
assert.equal(+field("length").value, 2800);
assert.equal(calls.length, 0);
studioRenderEditBar({kind:"opening",id:"c",name:"窗",fields:[
  {key:"width",label:"窗宽",value:1200},{key:"pos",label:"沿墙中心",value:2500}]});
assert.deepEqual(inputs().map(input => input.dataset.field), ["width","pos"]);
const sofa = {kind:"furn",id:"s",name:"沙发",fields:["w","d","h","x","y"].map(
  (key,index)=>({key,label:key,value:1000+index}))};
studioRenderEditBar(sofa);
assert.equal(pane.children.length, 1);
assert.equal(inputs().length, 5);
field("x").focus();
sofa.fields[3].value = 1985;
studioRenderEditBar({...sofa,dragging:true});
assert.equal(+field("x").value,1985);
all(pane).find(el => el.tag === "button").onclick();
assert.equal(cleared,1);
assert.ok(pane.children[0].hidden);
""")
