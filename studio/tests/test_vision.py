"""Photo-plan scan must work from model detections alone, with no plan identifier."""
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

import numpy as np

STUDIO=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(STUDIO))
from vision_furniture import detect, parse, find_local_model


class Vision(unittest.TestCase):
    def setUp(self):
        self.img = np.full((1000,1000,3), 214, np.uint8)
        self.img[::17,:,:] = 100

    def test_parse_rejects_invalid_items_and_no_free_text_becomes_a_key(self):
        rows = [["bed",100,130,300,370,"B"],["other",0,0,100,200,"T"],
                ["bed",3,5,-2,8,"R"],["sofa",2,"4",200,210,"L"],["chair",0,0,1001,3,"T"],
                ["bed",1,True,90,90,"B"],["desk",1,3,65,80,"oops"],[None],None]
        raw = json.dumps(dict(items=rows))
        self.assertEqual(parse(raw), rows[:1])
        with self.assertRaises(ValueError):
            parse('{"items":null}')

    def test_only_the_known_local_vision_service_is_used(self):
        ident="unsloth/Qwen4-35B-A3B-GGUF:UD-Q4_K_M"
        with patch("vision_furniture._request",return_value={"data":[{"id":ident,"vision":True}]}) as req:
            self.assertEqual(find_local_model(),ident)
            self.assertEqual(req.call_args.args[0],"/v1/models")
        for row in ({"id":ident},{"id":"unknown","vision":True}):
            with patch("vision_furniture._request",return_value={"data":[row]}):
                self.assertIsNone(find_local_model())

    def test_bed_rotated_left_by_paired_cabinets_replaces_bad_back_prediction(self):
        rows=[["bed",100,300,310,460,"T"],["nightstand",260,250,310,300,"N"],
              ["nightstand",260,460,310,510,"N"],["wardrobe",20,300,80,535,"T"]]
        hits=detect(self.img,10,rows,[["bed",101,299,312,461,"B"]])
        beds=[x for x in hits if x["key"].startswith("bed")]
        self.assertEqual(len(beds),1)
        self.assertEqual(beds[0]["rot"],90)
        self.assertAlmostEqual(beds[0]["width"],160,delta=3)
        self.assertAlmostEqual(beds[0]["depth"],210,delta=3)
        self.assertEqual(sum(h["key"]=="nightstand" for h in hits),2)
        self.assertEqual(next(h["rot"] for h in hits if h["key"]=="wardrobe"),270)

    def test_room_scale_and_relative_directions(self):
        rows=[["sofa",500,740,780,825,"T"],["coffee",590,600,710,680,"N"],
              ["table",350,100,510,190,"N"],["chair",400,195,445,248,"T"],
              ["chair",100,200,105,205,"R"],["bed",0,0,800,800,"L"],
              ["nightstand",850,20,900,70,"N"]]
        hits=detect(self.img,10,rows,[])
        self.assertEqual(len(hits),4)
        self.assertEqual(next(h["rot"] for h in hits if h["key"]=="chair"),180)
        self.assertEqual(next(h["rot"] for h in hits if h["key"]=="sofa"),180)

    def test_model_unavailable_preserves_local_recognition_and_warns(self):
        from furnish import recognize_furniture
        with patch("vision_furniture.find_local_model", return_value=None):
            items,detail=recognize_furniture(self.img,dict(mmPerPx=10,x=0,y=0),vision=True)
        self.assertFalse(items)
        self.assertEqual(detail["vision"]["status"],"unavailable")

    def test_default_does_not_contact_model(self):
        from furnish import recognize_furniture
        with patch("vision_furniture._request",side_effect=AssertionError):
            _,detail=recognize_furniture(self.img,dict(mmPerPx=10,x=0,y=0))
        self.assertNotIn("vision",detail)

    def test_supplement_in_existing_frame_without_double_counting(self):
        from furnish import recognize_furniture
        native=dict(key="bed18",cx=150,cy=210,width=140,depth=220,rot=0,score=.99)
        rows=[["bed",80,100,220,320,"T"],["table",350,100,510,190,"N"],
              ["chair",400,195,445,248,"T"]]
        with patch("furnish.color_symbols",return_value=[native]), \
             patch("symbol_match.detect_symbols",return_value=[]), \
             patch("vision_furniture.scan",return_value=([rows],"partial")):
            items,detail=recognize_furniture(self.img,dict(mmPerPx=10,x=-100,y=20),vision=True)
        self.assertEqual(len(items),3)
        self.assertEqual(detail["vision"],dict(status="partial",added=2,adjusted=1))
        self.assertEqual(next(i["at"] for i in items if i["key"]=="chair"),[4125,2235])

    def test_native_plan_does_not_need_second_inference(self):
        from furnish import recognize_furniture
        hits=[dict(key={50:"bed18",150:"sofa",250:"nightstand"}.get(x,"chair"),cx=x,cy=50,width=35,depth=50,rot=0,score=.98)
              for x in range(50,950,100)]
        with patch("furnish.color_symbols", return_value=hits), \
             patch("symbol_match.detect_symbols", return_value=[]), \
             patch("vision_furniture._request",side_effect=AssertionError):
            items,detail=recognize_furniture(self.img,dict(mmPerPx=10,x=0,y=0),vision=True)
        self.assertEqual(len(items),9)
        self.assertEqual(detail["vision"]["status"],"covered")

    def test_retry_format_error_once_without_fabricating_a_box(self):
        from vision_furniture import scan
        valid='{"items":[["bed",[100,100,290,300],"L"]]}'
        def response(text):
            return dict(choices=[dict(message=dict(content=text))])
        with patch("vision_furniture.find_local_model",return_value="local"), \
             patch("vision_furniture._request",side_effect=[response("not json"),response(valid),response('{"items":[]}')]) as ask:
            rows,status=scan(self.img)
        self.assertEqual(status,"ok")
        self.assertEqual(ask.call_count,3)
        self.assertEqual(rows[0],[["bed",100,100,290,300,"L"]])

    def test_one_dining_group_is_not_coverage_of_the_house(self):
        from furnish import recognize_furniture
        chairs=[dict(key="chair",cx=x,cy=50,width=35,depth=50,rot=0,score=.98)
                for x in range(50,950,100)]
        bed=dict(key="bed18",cx=400,cy=250,width=180,depth=220,rot=0,score=.97)
        with patch("furnish.color_symbols", return_value=chairs+[bed]), \
             patch("symbol_match.detect_symbols", return_value=[]), \
             patch("vision_furniture.scan",return_value=([[["nightstand",250,140,300,190,"N"]],[]],"ok")):
            objects,detail=recognize_furniture(self.img,dict(mmPerPx=10,x=0,y=0),vision=True)
        self.assertEqual(detail["vision"]["added"],1)
        self.assertEqual(sum(o["key"]=="nightstand" for o in objects),1)

    def test_chairs_face_long_edge_and_bedside_chests_do_not_override_pillows(self):
        rows=[["table",100,100,360,185,"N"],["chair",110,45,155,100,"L"],
              ["bed",500,500,685,720,"L"],["nightstand",450,500,495,590,"N"]]
        hits=detect(self.img,10,rows,[])
        self.assertEqual(next(h["rot"] for h in hits if h["key"]=="chair"),0)
        self.assertEqual(next(h["rot"] for h in hits if h["key"].startswith("bed")),270)

    def test_detail_scan_moves_local_boxes_back_to_parent_coordinates(self):
        from vision_furniture import project_crop
        rows=[["chair",200,100,400,300,"TR"]]
        self.assertEqual(project_crop(rows,(100,100,600,500),(1000,800)),
                         [["chair",200,175,300,275,"TR"]])

    def test_table_and_chairs_are_replaced_as_one_group(self):
        rows=[["table",100,90,310,310,"N"],["chair",155,105,205,161,"T"],
              ["sofa",100,780,320,870,"B"]]
        detail=[["table",150,150,270,270,"N"],["chair",185,90,235,140,"T"],
                ["chair",185,280,235,330,"B"],["chair",270,150,328,210,"TR"]]
        hits=detect(self.img,10,rows,[],detail)
        self.assertEqual(len(hits),5)
        self.assertEqual(sum(h["key"]=="chair" for h in hits),3)
        self.assertEqual(next(h["width"] for h in hits if h["key"]=="roundTable"),120)
