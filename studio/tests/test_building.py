"""The three-floor workbench uses the real editor and an offline, isolated document."""
from http.client import HTTPConnection
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
import server


class WholeBuilding(unittest.TestCase):
    def test_editor_accepts_multi_floor_spec(self):
        spec = json.loads((STUDIO / "building/villa.json").read_text())
        with tempfile.TemporaryDirectory() as folder:
            result = server.build(Path(folder), spec, {"example": True}, False)
        preset = json.loads(result["editor"].split("window.__PRESET__=", 1)[1].split("</script>")[0])
        self.assertEqual(result["report"]["heights"], [3300, 3000, 3000])
        self.assertEqual(len(preset["spec"]["floors"]), 3)
        for floor in preset["spec"]["floors"]:
            self.assertFalse(floor["autoElec"])
            self.assertEqual(floor["phase"], "original")

    def test_offline_and_workbench(self):
        with server.local_server(0) as http:
            thread = threading.Thread(target=http.serve_forever, daemon=True)
            thread.start()
            try:
                for path in ("/", "/building"):
                    conn = HTTPConnection("127.0.0.1", http.server_port, timeout=12)
                    conn.request("GET", path)
                    res = conn.getresponse()
                    self.assertEqual(res.status, 200)
                    page = res.read().decode()
                    conn.close()
                    if path == "/":
                        self.assertIn('href="/building"', page)
                    else:
                        self.assertIn("villaPlanSVG", page)
                        self.assertIn("villaRender", page)
                        self.assertNotIn("/Users/", page)
                        self.assertNotIn('<script src=', page)
                        js = page.split('<script id="workbench">')[1].split('</script>')[0]
                        subprocess.run(["node", "--check"], input=js, text=True, check=True)
            finally:
                http.shutdown()
                thread.join()

    def test_commands(self):
        from building_demo import primitive_layout
        command = (STUDIO / "building/history.js").read_text()
        checks = """
const assert = require('node:assert/strict');
const b = JSON.parse(require('node:fs').readFileSync('villa.json', 'utf8'));
const h = villaHistory({width:21040});
h.preview({width:21540});
h.preview({width:22040});
h.finish();
assert.equal(h.current.width,22040);
h.undo();
assert.equal(h.current.width,21040);
assert.equal(h.canUndo,false);
h.redo();
assert.equal(h.current.width,22040);
h.undo();
h.preview({width:21600});
h.finish();
assert.equal(h.canRedo,false);
const m = villaMetrics(b);
assert.deepEqual(m.levels,[0,3450,6600]);
assert.equal(m.top,9600);
assert.equal(m.atrium,23.9904);
assert.equal(m.stairs[0].steps,20);
assert.equal(m.stairs[0].tread,184);
assert.equal(m.stairs[0].rise,172.5);
b.floors[1].voids.splice(1,1);
assert.equal(villaMetrics(b).atrium,0);
"""
        subprocess.run(["node"], input=primitive_layout() + command + checks, cwd=STUDIO / "building",
                       text=True, check=True)


if __name__ == "__main__":
    unittest.main()
