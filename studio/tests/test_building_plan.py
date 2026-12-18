"""Exercise the browser-free HouseSpec → SVG projection with Node."""
from pathlib import Path
import json
import subprocess
import unittest
from xml.etree import ElementTree


class BuildingPlan(unittest.TestCase):
    def test_villa_floor_projection(self):
        result = subprocess.run(["node"], text=True, capture_output=True, timeout=10,
                                cwd=Path(__file__).resolve().parents[1] / "building", input=r"""
const fs = require('node:fs');
const assert = require('node:assert/strict');
const villaPlanSVG = new Function(fs.readFileSync('plan.js', 'utf8') + '\nreturn villaPlanSVG;')();
const villaBuild = new Function(fs.readFileSync('model.js', 'utf8') + '\nreturn villaBuild;')();
const source = JSON.parse(fs.readFileSync('villa.json', 'utf8'));
const defaults = {width:21040, depth:11240, garage:6800, slab:150, heights:[3300,3000,3000],
                  roomDelta:0, study:false, stairStart:'right'};
function plans(changes) {
  const opts = {...defaults,...changes};
  const spec = villaBuild(source, opts);
  const before = JSON.stringify(spec);
  const result = spec.floors.map((floor, i) => {
    const svg = villaPlanSVG(spec, i, opts);
    for (const part of ['data-grip="width"', 'data-grip="depth"', 'data-zone="stair"',
                        '面宽 '+opts.width, '进深 '+opts.depth, '>'+opts.garage+'</text>'])
      assert.ok(svg.includes(part), part);
    for (const room of floor.rooms) assert.ok(svg.includes(room.name), room.name);
    assert.ok(!svg.includes('NaN') && !svg.includes('undefined'));
    return svg;
  });
  assert.equal(before, JSON.stringify(spec));
  assert.ok(result[2].includes('>'+(4800+opts.roomDelta)+'</text>'), '茶室轴距');
  assert.ok(result[0].includes('车库') && !result[1].includes('车库'));
  assert.ok(result[0].includes('data-zone="atrium"'));
  assert.ok(result[1].includes('data-zone="atrium"') && !result[2].includes('data-zone="atrium"'));
  if (opts.study) {
    assert.ok(result[1].includes('书房') && !result[1].includes('挑空'));
    assert.ok(!result[0].includes('上方挑空'));
  } else {
    const [l,t,r,b] = spec.floors[1].voids.find(v => v.name === '客厅挑空').rect;
    assert.ok(result[1].includes('客厅挑空') && result[1].includes((r-l)+' × '+(b-t)));
    assert.ok(result[0].includes('上方挑空'));
  }
  return result;
}
const base = plans({});
assert.notEqual(base[2], plans({stairStart:'left'})[2]);
for (const study of [false,true]) {
  plans({study,width:20440,depth:10840,garage:7400,roomDelta:-600});
  plans({study,width:22840,depth:12440,garage:6200,roomDelta:600});
}
source.floors[1].rooms[0].name = '<危险&文本>';
const escaped = villaPlanSVG(source, 1);
assert.ok(escaped.includes('&lt;危险&amp;文本&gt;') && !escaped.includes('<危险'));
console.log(JSON.stringify([...base,escaped]));
""")
        self.assertEqual(result.returncode, 0, result.stderr)
        for svg in json.loads(result.stdout):
            root = ElementTree.fromstring(svg)
            self.assertEqual(root.tag, "{http://www.w3.org/2000/svg}svg")
            self.assertEqual((root.get("width"), root.get("height")), ("100%", "100%"))
            self.assertEqual(root.get("preserveAspectRatio"), "xMidYMid meet")


if __name__ == "__main__":
    unittest.main()
