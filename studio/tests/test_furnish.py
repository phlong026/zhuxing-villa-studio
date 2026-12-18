"""Recognized furniture must be driven by the pixels and the underlay transform."""
import sys
import unittest
from pathlib import Path

import cv2
import numpy as np

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))


class FurnitureRecognition(unittest.TestCase):
    def setUp(self):
        from furnish import recognize_furniture
        self.run_scan = recognize_furniture

    def test_actual_villa_uses_the_wall_transform_and_separate_chairs(self):
        image = cv2.imread(str(STUDIO / "villa.png"))
        bg = dict(mmPerPx=7.3024, x=-4085, y=-3902)
        items, summary = self.run_scan(image, bg)
        self.assertEqual(len(items), summary["count"])
        self.assertGreaterEqual(summary["catalogCount"], 325)
        by_key={i["key"]:i for i in summary["objects"]}
        self.assertEqual(by_key["longTable"]["name"], "长餐桌")
        self.assertEqual(by_key["bedBench"]["name"], "沙发脚踏")
        self.assertIn("cabSlide", by_key["wardrobe"]["alternatives"])
        self.assertEqual(sum(i["key"] == "chair" for i in items), 6)
        self.assertEqual(sum(i["key"] == "nightstand" for i in items), 2)
        self.assertEqual(sum(i["key"] == "sunLounger" for i in items), 2)
        self.assertEqual(sorted(i["rot"] for i in items if i["key"] == "chair"), [0]*3+[180]*3)
        for key, x, y, w, d, rot in [
            ("sofa", 12410, 9580, 3180, 940, 180),
            ("bed15", 16800, 9950, 1540, 2050, 180),
            ("wardrobe", 15740, 7900, 1700, 600, 270),
            ("longTable", 13200, 2440, 2390, 1000, 0),
        ]:
            found = [i for i in items if i["key"] == key]
            self.assertEqual(len(found), 1, (key, found))
            candidate = found[0]
            self.assertEqual(candidate["rot"], rot)
            for actual, expected in zip([*candidate["at"],candidate["w"],candidate["d"]], [x,y,w,d]):
                self.assertAlmostEqual(actual, expected, delta=125)

    def test_relocated_rotated_symbols_and_empty_background(self):
        image = cv2.imread(str(STUDIO / "villa.png"))
        image = cv2.resize(image, (3600,3327), interpolation=cv2.INTER_AREA)
        patch = cv2.rotate(image[1590:1732,1825:2244], cv2.ROTATE_90_CLOCKWISE)
        board = np.full((850, 1000, 3), 240, np.uint8)
        bg = dict(mmPerPx=8.11, x=-210, y=90)
        self.assertEqual(self.run_scan(board, bg)[0], [])
        for x in [55, 575]:
            board[190:190+patch.shape[0],x:x+patch.shape[1]] = patch
        compressed = cv2.imdecode(cv2.imencode(".jpg",board,[cv2.IMWRITE_JPEG_QUALITY,84])[1],1)
        found = sorted((i for i in self.run_scan(compressed,bg)[0] if i["key"]=="sofa"),
                       key=lambda i: i["at"][0])
        self.assertEqual(len(found),2)
        for item,x in zip(found,[55,575]):
            self.assertEqual(item["rot"],270)
            self.assertAlmostEqual(item["at"][0],(x+70)*8.11-210,delta=80)
            self.assertAlmostEqual(item["at"][1],400*8.11+90,delta=80)
            self.assertGreater(item["w"],item["d"]*3)

    def test_floor_coverings_do_not_suppress_furniture_or_create_duplicates(self):
        from furnish import project_items
        def mark(key, size, score):
            return dict(key=key, width=size,depth=size,cx=230,cy=300,rot=0,score=score)
        detected=[mark("rug",310,.99),mark("chair",40,.95),mark("chair",38,.94)]
        items,_=project_items(detected,dict(mmPerPx=10,x=5,y=10),(600,650))
        self.assertCountEqual([i["key"] for i in items],["rug","chair"])

    def test_deck_is_inserted_below_outdoor_seating(self):
        from furnish import project_items
        chair = dict(key="chair", width=45, depth=55, cx=110, cy=80, rot=90, score=.97)
        deck = dict(key="landDeck", width=400, depth=400, cx=200, cy=200, rot=0, score=.93)
        items,_ = project_items([chair,deck],dict(mmPerPx=10,x=0,y=0),(500,500))
        self.assertEqual([i["key"] for i in items], ["landDeck","chair"])
