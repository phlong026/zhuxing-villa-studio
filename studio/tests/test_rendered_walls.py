"""Cross-style wall extraction, independent of the villa samples."""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from recognize import recognize, NO_PLAN


def render(night=False):
    # Two chambers with a hinged door. The front room has an entrance,
    # the far wall is glazed, and a large unconnected sofa touches the floor.
    image = Image.new("RGB", (1000, 820), "#313747" if night else "#ffffff")
    pen = ImageDraw.Draw(image)
    pen.rectangle((110,130,909,709), "#a98b71" if night else "#c0b6af")
    pen.rectangle((136,156,883,683), "#cbb69a")
    pen.rectangle((140,175,290,327), "#847a6a", "#151515", 2)
    pen.rectangle((615,391,773,462), "#766454","#111111",2)
    for k in range(5):
        pen.line((165,470+k*26,300,470+k*26), "#443728", 2)
    for x in [109,480,909]:
        pen.line((x,55,x,108),"#121212",2)
    pen.line((73,70,935,70),"#101010",2)
    for x,y,u,v in [(110,130,129,709),(890,130,909,709),(110,130,304,149),
                    (454,130,909,149),(110,690,572,709),(672,690,909,709),
                    (470,136,489,323),(470,400,489,702)]:
        pen.rectangle((x,y,u,v), "#555565" if night else "#070707","#121212",2)
    for y in [131,139,148]:
        pen.line((304,y,455,y),"#52555b",2)
    pen.line((489,400,564,400),"#252525",2)
    pen.arc((415,325,563,472),270,360,"#252525",1)
    noise = np.random.default_rng(33).integers(-5,6,(820,1000,1))
    return Image.fromarray(np.clip(np.asarray(image)+noise,0,255).astype(np.uint8))


class RenderedWalls(unittest.TestCase):
    def scan(self, image):
        with TemporaryDirectory() as temp:
            dest = Path(temp)
            src = dest/"input.png"
            image.save(src)
            recognize(src,dest,9600,furniture=False)
            return json.loads((dest/"spec.json").read_text())

    def test_dark_solid_and_outlined_walls_keep_two_rooms_and_openings(self):
        for night in [False, True]:
            with self.subTest(night=night):
                spec=self.scan(render(night))
                self.assertAlmostEqual(spec["underlay"]["mmPerPx"],12,delta=.2)
                walls=spec["walls"]
                self.assertEqual(len(walls),5)
                for wall in walls:
                    axis=int(wall["a"][0]==wall["b"][0])
                    for p in (wall["a"],wall["b"]):
                        self.assertTrue(any(c["a"][axis]==c["b"][axis]==p[axis]
                                            and c["a"][1-axis]<=p[1-axis]<=c["b"][1-axis]
                                            for c in walls))
                kinds=[o["type"] for w in walls for o in w["openings"]]
                self.assertIn("door",kinds)
                self.assertIn("window",kinds)

    def test_shadow_and_light_stripes_alone_are_not_a_building(self):
        image=Image.new("RGB",(900,800),"#363546")
        pen=ImageDraw.Draw(image)
        for y in range(90,700,65):
            pen.rectangle((100,y,675,y+15),"#9e835e","#151515",2)
        with self.assertRaisesRegex(ValueError,NO_PLAN):
            self.scan(image)

    def test_stair_edges_are_not_glazing_but_three_tracks_are(self):
        from rendered_walls import _tracks
        image=np.full((90,200),185,np.uint8)
        image[[30,50],:]=75
        self.assertLess(_tracks(image,40,10,190,20),2)
        image[40,:]=90
        self.assertEqual(_tracks(image,40,10,190,20),3)

    def test_projecting_window_keeps_clear_recess(self):
        from rendered_walls import _join, Strip
        parts=[Strip(0,100,0,90,20),Strip(0,100,260,460,20),
               Strip(1,80,100,150,20),Strip(1,270,100,150,20)]
        image=np.full((220,480),175,np.uint8)
        image[[142,150,158],80:270]=20
        image[100,90:260]=80
        result=_join(parts,image,20)
        self.assertEqual(len([w for w in result if w.axis==0]),2)

    def test_cut_party_wall_requires_a_real_continuous_edge(self):
        from rendered_walls import Strip, _crop_wall
        image=np.full((720,900),123,np.uint8)
        parts=[Strip(0,y,100,894,18) for y in (100,325,600)]
        _crop_wall(parts,image,18)
        self.assertEqual(len(parts),3)
        image[100:601,892:894]=20
        _crop_wall(parts,image,18)
        self.assertEqual((parts[-1].axis,parts[-1].center,parts[-1].start,parts[-1].end),
                         (1,899,100,600))

    def test_short_window_inside_partially_shaded_wall(self):
        from rendered_walls import Strip, _join
        image=np.full((180,720),195,np.uint8)
        image[80:101,20:700]=94
        image[80:101,385:470]=224
        image[[82,90,98],385:470]=67
        pieces=[Strip(0,90,24,250,20),Strip(0,90,470,695,20)]
        walls=_join(pieces,image,20)
        self.assertEqual(len(walls),1)
        a,b,kind=walls[0].openings[0]
        self.assertEqual(kind,"window")
        self.assertAlmostEqual(a,385,delta=12)
        self.assertEqual(b,470)

    def test_long_detached_annotation_does_not_change_the_building_scale(self):
        image=render()
        ImageDraw.Draw(image).rectangle((24,256,35,564),"#121212")
        spec=self.scan(image)
        self.assertEqual(len(spec["walls"]),5)
        self.assertAlmostEqual(spec["underlay"]["mmPerPx"],12,delta=.2)

    def test_heavy_piers_link_pale_walls_only_on_repeated_axes(self):
        from rendered_walls import _piers
        image=np.full((700,900),190,np.uint8)
        for y in (80,350,620):
            for x in (80,450,820):
                image[y-10:y+10,x-10:x+10]=6
        image[155:175,282:302]=5
        piers=_piers(image,np.zeros_like(image),10)
        self.assertTrue(all(any(p.axis==axis and abs(p.center-80)<2 for p in piers) for axis in (0,1)))
        self.assertFalse(any(abs(p.center-165)<10 or abs(p.center-292)<10 for p in piers))

    def test_partial_shading_without_ink_outlines(self):
        from rendered_walls import reconstruct
        image = Image.new("RGB", (1000, 820), "#ffffff")
        pen = ImageDraw.Draw(image)
        pen.rectangle((110,130,909,709), "#d7c5bf")
        for box in [(110,130,129,709),(890,130,909,709),(110,130,909,149),
                    (110,690,909,709),(470,136,489,702)]:
            pen.rectangle(box, "#888888")
        walls, bounds, _ = reconstruct(np.asarray(image.convert("L")), np.asarray(image), 9600)
        self.assertEqual(len(walls), 5)
        self.assertAlmostEqual(bounds[2]-bounds[0], 800, delta=5)

    def test_thin_sliding_track_between_jambs_but_not_a_broken_tile_seam(self):
        from rendered_walls import Strip, _join
        for width in (40, 180):
            image = np.full((220, 480), 190, np.uint8)
            image[87:96,24:150] = image[87:96,330:420] = 70
            image[90:93,150:150+width] = 110
            pieces = [Strip(0,91,24,150,8), Strip(0,91,330,420,8)]
            walls = _join(pieces, image, 16)
            if width == 180:
                self.assertEqual(walls[0].openings, [(150,330,"sliding")])
            else:
                self.assertEqual(len(walls), 2)

    def test_flat_color_plans_with_dark_masonry_stay_on_ink_path(self):
        from rendered_walls import reconstruct
        image = Image.new("RGB", (900, 800), "#e7d9ce")
        pen = ImageDraw.Draw(image)
        for x in [100, 460, 780]:
            pen.rectangle((x,120,x+19,684), "#606060", "#111111", 2)
        for y in [120, 665]:
            pen.rectangle((100,y,799,y+19), "#606060", "#111111", 2)
        self.assertIsNone(reconstruct(np.asarray(image.convert("L")),np.asarray(image),11500))

    def test_pale_cut_surfaces_on_a_shaded_floor(self):
        from rendered_walls import reconstruct
        image = Image.new("RGB", (1000, 820), "white")
        pen = ImageDraw.Draw(image)
        pen.rectangle((110,130,909,709), "#a9907e")
        for box in [(110,130,129,709),(890,130,909,709),(110,130,909,149),
                    (110,690,909,709),(470,136,489,702)]:
            pen.rectangle(box, "#d5d1cd")
        result = reconstruct(np.asarray(image.convert("L")), np.asarray(image), 9600)
        self.assertIsNotNone(result)
        self.assertEqual(len(result[0]), 5)

    def test_wide_gate_with_matching_leaves_and_short_jambs(self):
        from rendered_walls import Strip, _join
        for leaves in (False, True):
            image = np.full((320, 520), 210, np.uint8)
            image[232:249,100:130] = image[232:249,354:384] = 78
            if leaves:
                image[156:240,128:131] = image[156:240,354:357] = 32
            pieces = [Strip(0,240,100,130,16), Strip(0,240,354,384,16),
                      Strip(1,100,80,240,16), Strip(1,384,80,240,16)]
            walls = _join(pieces, image, 16)
            self.assertEqual(len(walls), 3 if leaves else 4)
            if leaves:
                self.assertIn((130,354,"double"),[item for wall in walls for item in wall.openings])

    def test_central_folded_gate_and_clear_recess_are_distinct(self):
        from rendered_walls import Strip, _join
        for leaf in (False, True):
            image = np.full((320,520), 210, np.uint8)
            image[232:249,100:148] = image[232:249,328:376] = 95
            if leaf:
                image[180:240,236:240] = 30
                image[216:242,148:151] = image[216:242,325:328] = 30
            parts = [Strip(0,240,100,148,16),Strip(0,240,328,376,16),
                     Strip(1,100,240,294,16),Strip(1,376,240,294,16)]
            walls = _join(parts,image,16)
            self.assertEqual(len(walls), 3 if leaf else 4)

    def test_short_jambs_must_repeat_between_two_cross_walls(self):
        from rendered_walls import _short_jambs, Strip
        span = np.r_[102:113, 170:182, 222:235]
        samples = np.array([span, np.full_like(span, 86), np.full_like(span, 8),
                            np.full_like(span, 116), np.ones_like(span)])
        cross = [Strip(1, x, 36, 198, 16) for x in (100,236)]
        self.assertFalse(_short_jambs(samples,0,cross[:1],16,123))
        self.assertFalse(_short_jambs(samples[:,:11],0,cross,16,123))
        walls = _short_jambs(samples,0,cross,16,123)
        self.assertEqual(len(walls), 1)
        self.assertEqual((walls[0].start,walls[0].end),(100,236))
        self.assertEqual(len(walls[0].openings),2)
