import io
import json
import sys
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path

import fitz
from PIL import Image

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
import server


class Workflow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.http = server.local_server(0)
        cls.thread = threading.Thread(target=cls.http.serve_forever, daemon=True)
        cls.thread.start()
        cls.port = cls.http.server_port
        cls.image = (STUDIO.parent / "reference/example-input.jpg").read_bytes()

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()
        cls.thread.join()

    def fetch(self, path, body=None, origin=None, declared_size=None):
        conn = HTTPConnection("127.0.0.1", self.port, timeout=65)
        headers = {"Origin": origin or f"http://127.0.0.1:{self.port}", "X-Studio": "1"}
        if declared_size:
            headers["Content-Length"] = str(declared_size)
        conn.request("GET" if body is None else "POST", path, body, headers)
        response = conn.getresponse()
        data = response.read()
        conn.close()
        return response.status, response.headers, data

    def test_local_only_and_bad_files(self):
        self.assertEqual(self.fetch('/api/recognize', b'xx', 'https://example.org')[0], 403)
        self.assertEqual(self.fetch('/../../README.md')[0], 404)
        self.assertEqual(self.fetch('/api/recognize?width=-1', self.image)[0], 400)
        self.assertEqual(self.fetch('/api/recognize', b'text')[0], 400)
        self.assertEqual(self.fetch('/api/recognize', b'', declared_size=server.MAX_BODY+1)[0], 413)

    def test_pdf_page(self):
        with fitz.open() as doc:
            doc.new_page(width=600, height=800)
            doc.new_page(width=900, height=480)
            data = doc.tobytes()
        status, headers, image = self.fetch('/api/page?page=2', data)
        self.assertEqual(status, 200)
        self.assertEqual(headers['X-Pages'], '2')
        with Image.open(io.BytesIO(image)) as page:
            self.assertGreater(page.width, page.height)
        self.assertEqual(self.fetch('/api/page?page=3', data)[0], 400)

    def test_real_upload_builds_editor(self):
        status, headers, body = self.fetch('/api/recognize?width=12340&height=3200', self.image)
        self.assertEqual(status, 200, body[:220])
        data = json.loads(body)
        self.assertFalse(data['report']['estimated'])
        self.assertGreater(data['report']['walls'], 5)
        spec = data['editor'].split('window.__PRESET__=', 1)[1].split('</script>', 1)[0].strip().rstrip(';')
        preset = json.loads(spec)
        self.assertEqual(preset['spec']['phase'], 'original')
        self.assertEqual(preset['spec']['height'], 3200)
        self.assertEqual(len(preset['spec']['walls']),data['report']['walls'])
        self.assertTrue(preset['underlay']['src'].startswith('data:image/'))
        self.assertIn('id="c3d"', data['editor'])
        self.assertNotIn('/Users/', data['editor'])

    def test_villa_sample_is_processed_from_image(self):
        code, _, image = self.fetch('/villa.png')
        self.assertEqual(code, 200)
        status, _, body = self.fetch('/api/recognize?width=21040', image)
        self.assertEqual(status, 200, body[:120])
        data = json.loads(body)
        spec = json.loads(data['editor'].split('window.__PRESET__=',1)[1].split('</script>',1)[0].rstrip(';'))["spec"]
        report = data["report"]
        self.assertNotIn("example", report)
        self.assertEqual(len(spec["furniture"]), report["furniture"]["count"])
        self.assertEqual({f["key"] for f in spec["furniture"]} & {"sofa","chair","wardrobe","bed15","longTable"},
                         {"sofa","chair","wardrobe","bed15","longTable"})
        self.assertEqual(spec["furniture"][0]["at"],report["furniture"]["objects"][0]["at"])
        self.assertTrue(spec["studioDetected"])
        self.assertIn("studioObjectList", data["editor"])
        empty = server.recognize(image, {"width":["21040"],"furniture":["0"]}, False)
        raw = empty["editor"].split("window.__PRESET__=",1)[1].split("</script>",1)[0].rstrip(";")
        self.assertFalse(json.loads(raw)["spec"].get("furniture"))
        self.assertTrue(empty["report"]["furniture"]["disabled"])
        self.assertGreater(report["doors"], 3)
        self.assertGreater(report["windows"], 3)
        self.assertEqual(report["doors"]+report["windows"]+report["other"],
                         sum(len(w.get("openings",[])) for w in spec["walls"]))

    def test_room_labels_and_full_size_underlay(self):
        data = server.recognize((STUDIO / "villa.png").read_bytes(), {"width": ["20800"]}, False)
        preset = json.loads(data["editor"].split("window.__PRESET__=", 1)[1].split("</script>", 1)[0].rstrip(";"))
        self.assertEqual(preset["underlay"]["imgW"], 3600)
        self.assertEqual(data["report"]["width"], 20800)
        self.assertFalse(data["report"]["fromDimension"])
        self.assertEqual(preset["spec"]["rooms"], data["report"]["labels"])
        self.assertTrue(data["report"]["labels"] or any("房名" in s for s in data["report"]["warnings"]))

    def test_vision_parameter_and_saved_plan_identity(self):
        from tempfile import TemporaryDirectory
        def preset_id(folder,x,width,run="first"):
            data=server.build(folder,dict(name="测试",height=3000,walls=[],rooms=[],
                studioVision=True,studioVisionRun=run,furniture=[dict(key="chair",at=[x,400])],
                underlay=dict(image=str(STUDIO/"villa.png"),x=0,y=0,mmPerPx=width/4000)),{},False)
            return json.loads(data["editor"].split("window.__PRESET__=",1)[1].split("</script>",1)[0].rstrip(";"))["id"]
        self.assertEqual(self.fetch("/api/recognize?vision=5",self.image)[0],400)
        with TemporaryDirectory() as temp:
            folder=Path(temp)
            first=preset_id(folder,700,21040)
            self.assertEqual(first,preset_id(folder,705,21040))
            self.assertNotEqual(first,preset_id(folder,705,18000))
            self.assertNotEqual(first,preset_id(folder,705,21040,"another"))

    def test_example_and_static(self):
        self.assertIn('导入户型图', self.fetch('/')[2].decode())
        self.assertTrue(json.loads(self.fetch('/api/example')[2])['report']['example'])
        self.assertEqual(self.fetch('/api/recognize?height=abc', self.image)[0], 400)
        self.assertEqual(self.fetch('/api/page?page=1', b'broken')[0], 400)


if __name__ == '__main__':
    unittest.main()
