"""Import options, recognition results and room labels in the workbench."""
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
    def test_zero_spaces_explain_unavailable_area_until_walls_are_fixed(self):
        js = (Path(__file__).resolve().parents[1] / "app.js").read_text()
        review = js[js.index("function checkRooms("):js.index("function showModel(")]
        script = """
const assert = require('node:assert/strict');
const elements={}, document={createElement:()=>({})};
const el=id=>elements[id]??={showModal(){},replaceChildren(){this.lines=[]},
  append(item){this.lines.push(item.textContent)}};
const regions=[],editor={contentWindow:{studioRegions:()=>regions}};
const current={},report={walls:3,doors:0,windows:0,width:12000,height:3200,warnings:[]};
function details(){info(true);return el('details').lines.join(' ')}
for(const labels of [[],[{name:'卧室',at:[2000,2000]}]]) {
  report.labels=labels;
  const message=details();
  for(const word of ['0 个闭合区域','墙体未闭合','面积暂不可用','对照底图','待核墙端','画墙'])
    assert(message.includes(word),message+" missing "+word);
}
regions.push({area:16,rects:[{x:0,y:0,w:4000,h:4000}]});
const repaired=details();
assert(repaired.includes('1 个闭合区域'));
assert(repaired.includes('底图读到 1 处房名'));
assert(!repaired.includes('面积暂不可用'));
"""
        subprocess.run(["node"],input=review+script,text=True,check=True,timeout=10)

    @unittest.skipUnless(shutil.which("node"), "requires Node")
    def test_recent_plans_reuse_their_original_scan_mode(self):
        js = (Path(__file__).resolve().parents[1] / "app.js").read_text()
        start = js.index("async function generate(")
        generate = js[start:js.index('el("import").onclick', start)]
        script = """
const assert = require("node:assert/strict");
let busy=false, task, url, timeout, stored, debug=false;
const crypto=require("node:crypto");
const file={name:"sample.png"}, importer={close(){}};
const fields={width:{value:"12"},height:{value:"3.2"},remember:{checked:true},
  furniture:{checked:true},vision:{checked:true}};
const el=id=>({...fields[id],validity:{valid:true}});
const problem=e=>{if(e)throw Error(e)}, showModel=()=>{}, setBusy=()=>{};
const request=async path=>{url=path;return {json:async()=>({})}};
const croppedImage=async()=>"blob", recent=async(op,value)=>{stored=value};
const AbortSignal={timeout:ms=>{timeout=ms},any:()=>{}};
function check(furniture,vision) {
  const params=new URLSearchParams(url.split("?")[1]);
  assert.equal(params.get("furniture"),furniture ? null : "0");
  assert.equal(params.get("vision"),vision ? "1" : null);
  assert.equal(timeout,vision ? 200000 : 95000);
}
(async()=>{
  for(const record of [{},{furniture:false},{furniture:true},
      {furniture:true,vision:false},{furniture:true,vision:true},{furniture:false,vision:true}]) {
    await generate({...record,height:3.2,width:21.04});
    check(!!record.furniture,!!record.furniture && !!record.vision);
  }
  assert.equal(stored,undefined);
  for(const [furniture,vision] of [[true,true],[true,false],[false,true]]) {
    fields.furniture.checked=furniture;
    fields.vision.checked=vision;
    await generate();
    check(furniture,furniture && vision);
    if(furniture && vision) {
      const run=new URLSearchParams(url.split("?")[1]).get("visionRun");
      assert.equal(run.length,36);
      assert.equal(stored.visionRun,run);
      await generate(stored);
      assert.equal(new URLSearchParams(url.split("?")[1]).get("visionRun"),run);
      await generate();
      assert.notEqual(stored.visionRun,run);
      delete stored.visionRun;
    }
    assert.deepEqual(stored,{name:file.name,blob:"blob",width:"12",height:"3.2",
      furniture,vision:furniture && vision});
  }
})();
"""
        subprocess.run(["node"],input=generate+script,text=True,check=True,timeout=10)

    @unittest.skipUnless(shutil.which("node"), "requires Node")
    def test_actual_scan_status_in_header_and_details(self):
        js = (Path(__file__).resolve().parents[1] / "app.js").read_text()
        review = js[js.index("function checkRooms("):js.index("function openImport(")]
        script = """
const assert = require('node:assert/strict');
const elements={},editor={contentWindow:{}},document={createElement:()=>({})};
const el=id=>elements[id]??={classList:{toggle(){}},showModal(){},
  replaceChildren(){this.lines=[]},append(item){this.lines.push(item.textContent)}};
let current, report;
for (const [status,expected] of [
  ['ok',['视觉增强','补充 3 件','校正 2 处朝向']],
  ['partial',['部分完成','补充 3 件','校正 2 处朝向']],
  ['unavailable',['模型未启动','图例']],
  ['failed',['增强失败','图例']],
  ['covered',['图例','跳过增强']],
  [null,['仅图例']]
]) {
  const vision=status ? {status,added:3,adjusted:2} : undefined;
  showModel({report:{width:12000,height:3200,warnings:[],furniture:{count:0,objects:[],vision}}},
            {name:"plan.jpg"});
  info(true);
  for (const message of [el('label').textContent, el('details').lines.join(' ')]) {
    for (const term of expected) assert(message.includes(term),message+" missing "+term);
    if (!['ok','partial'].includes(status)) assert(!message.includes("补充 3 件"));
  }
}
"""
        subprocess.run(["node"],input=review+script,text=True,check=True,timeout=10)

    @unittest.skipUnless(shutil.which("node"), "requires Node")
    def test_vision_controls_on_new_and_reimported_plans(self):
        studio = Path(__file__).resolve().parents[1]
        html = (studio / "index.html").read_text()
        self.assertIn("checked", html.split('id="vision"',1)[1].split(">",1)[0])
        js = (studio / "app.js").read_text()
        select = js[js.index("async function selectFile("):js.index("function point(")]
        sync = js[js.index("function syncVision("):js.index("async function generate(")]
        script = """
const assert = require("node:assert/strict");
const fields={},el=id=>fields[id]??={replaceChildren(){},add(){}};
const problem=e=>{if(e)throw Error(e)},setBusy=()=>{},layoutPreview=()=>{};
const createImageBitmap=async()=>({width:500,height:700,close(){}}),Option=class {};
let imageSerial=0,bitmap,file,rotation,crop;
(async()=>{
  const input={size:5000,type:"image/png",name:"plan.png"};
  el("furniture").checked=false;
  el("vision").checked=true;
  syncVision();
  assert.equal(el("vision").disabled,true);
  el("furniture").checked=true;
  syncVision();
  assert.equal(el("vision").disabled,false);
  el("vision").checked=false;
  await selectFile(input,1,{width:"21.04",height:"3.3"});
  assert.equal(el("vision").checked,false,"example should respect manual setting");
  for(const preset of [{furniture:true,vision:true},{furniture:false,vision:false},
                        {furniture:true},{}]){
    await selectFile(input,1,{...preset,blob:input});
    assert.equal(el("vision").disabled,preset.furniture===false);
    assert.equal(el("vision").checked,preset.vision===true);
  }
})();
"""
        subprocess.run(["node"],input=select+sync+script,text=True,check=True,timeout=10)
