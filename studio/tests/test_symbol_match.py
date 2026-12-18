"""Recognition from pixels alone, without the editor's plan or object IDs."""

import json
from pathlib import Path
import sys
import unittest

import cv2
import numpy as np

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from symbol_match import detect_symbols


class SymbolRecognition(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog = json.loads((STUDIO / "catalog.json").read_text(encoding="utf-8"))
        cls.atlas = cv2.imread(str(STUDIO / "catalog-symbols.png"))

    def place(self, image, key, cx, cy, angle=0, mm_per_px=12, stretch=1):
        i = next(i for i, row in enumerate(self.catalog) if row["key"] == key)
        item = self.catalog[i]
        row, column = divmod(i, 16)
        thumb = self.atlas[row * 128:row * 128 + 128, column * 128:column * 128 + 128]
        px = round(max(item["w"], item["d"]) * 128 / (116 * mm_per_px))
        patch = np.rot90(cv2.resize(thumb, (round(px * stretch), px)), -angle // 90)
        height, width = patch.shape[:2]
        left, top = cx - width // 2, cy - height // 2
        image[top:top + height, left:left + width] = patch
        return item["w"] * stretch / mm_per_px, item["d"] / mm_per_px

    def test_multiple_scales_rotations_and_local_dimensions(self):
        plan = np.full((660, 1000, 3), 255, np.uint8)
        cv2.rectangle(plan, (15, 15), (970, 635), (50, 50, 50), 20)
        targets = [("bed18", 162, 176, 90, 1), ("sofa", 600, 376, 180, 1.15),
                   ("nightstand", 435, 124, 0, 1), ("wardrobe", 822, 190, 270, 1)]
        expected = [self.place(plan, key, x, y, rot, stretch=factor)
                    for key, x, y, rot, factor in targets]
        noisy = np.clip(plan.astype(float) + np.random.default_rng(7).normal(0, 2, plan.shape),
                        0, 255).astype(np.uint8)
        matches = detect_symbols(noisy, 12)
        self.assertCountEqual([m["key"] for m in matches], [t[0] for t in targets])
        for (key, x, y, angle, _), (width, depth) in zip(targets, expected):
            hit = next(m for m in matches if m["key"] == key)
            for k, v in zip(("cx", "cy", "width", "depth"), (x, y, width, depth)):
                self.assertAlmostEqual(hit[k], v, delta=3, msg=f"{key} {k}")
            if key != "nightstand":  # radial details have no unique facing
                self.assertEqual(hit["rot"], angle)
            self.assertGreater(hit["score"], 0)
            self.assertLessEqual(hit["score"], 1)

    def test_do_not_turn_walls_labels_or_featureless_floor_into_furniture(self):
        image = np.full((880, 1250, 3), 250, np.uint8)
        self.assertEqual(detect_symbols(image, 12), [])
        cv2.rectangle(image, (20, 20), (1200, 810), (45, 45, 45), 24)
        cv2.line(image, (520, 20), (520, 445), (45, 45, 45), 16)
        cv2.rectangle(image, (710, 430), (1140, 600), (210, 223, 236), -1)
        cv2.putText(image, '12.06 m2', (220, 155), 0, 1.2, (45, 45, 45), 3)
        self.assertEqual(detect_symbols(image, 12), [])

    def test_flat_fill_in_catalog_color_is_not_a_table(self):
        # A wood floor swatch happens to match the size and colour of a table,
        # but has none of the outline and shading from its symbol.
        image = np.full((250, 350, 3), 255, np.uint8)
        image[80:170, 95:255] = (95, 140, 185)
        self.assertEqual(detect_symbols(image, 10), [])

    def test_every_native_symbol_is_retrievable_in_isolation(self):
        # Identical 2D artwork (e.g. a sphere and a cone) needs a choice.
        for i, item in enumerate(self.catalog):
            with self.subTest(symbol=item["key"]):
                y, x = divmod(i, 16)
                tile = self.atlas[y*128:y*128+128, x*128:x*128+128]
                image = cv2.copyMakeBorder(tile, 16, 16, 16, 16, cv2.BORDER_CONSTANT,
                                           value=(255, 255, 255))
                results = detect_symbols(image, max(item["w"], item["d"]) / 116)
                self.assertEqual(len(results), 1)
                hit = results[0]
                self.assertIn(item["key"], [hit["key"], *hit["alternatives"]])
                self.assertAlmostEqual(hit["cx"], 80, delta=1)
                self.assertAlmostEqual(hit["cy"], 80, delta=1)

    def test_thin_rotated_symbols_keep_details_during_resampling(self):
        # These narrow symbols must shrink along one axis and grow along the
        # other. The result should not depend on which axis is horizontal.
        for mm, items in [(7, ("wallArt", "louver")), (13, ("projScreen", "screenDivider", "sheer"))]:
            plan = np.full((300, 300*len(items), 3), 255, np.uint8)
            for i, key in enumerate(items):
                self.place(plan, key, 150+i*300, 150, 180+90*(i % 2), mm_per_px=mm)
            noise = np.random.default_rng(73).normal(0, 2, plan.shape)
            results = detect_symbols(np.clip(plan+noise, 0, 255).astype(np.uint8), mm)
            self.assertCountEqual([hit["key"] for hit in results], items)

    def test_title_strokes_are_not_wall_mounted_items(self):
        plan = cv2.imread(str(STUDIO / "villa.png"))
        title = plan[-480:, -830:]
        for scale in (6, 7.3, 8):
            self.assertEqual(detect_symbols(title, scale), [])

    def test_catalog_contact_sheets(self):
        """A replay of the actual atlas, not a measure of other drawing styles."""
        # Keep each item readable and each sheet under the import resolution.
        # Each row gives an exclusive lower bound, inclusive upper bound (mm)
        # on the item's long side and the sheet's mm per pixel.
        bands = [(0, 280, 2), (280, 680, 4), (680, 1300, 7),
                 (1300, 2500, 13), (2500, 5000, 24), (5000, 8000, 35)]
        cell, columns = 264, 12
        for rotated in (False, True):
            first, alternatives, different_angles = 0, [], []
            for low, high, mm in bands:
                group = [i for i in self.catalog if low < max(i["w"], i["d"]) <= high]
                rows = (len(group) + columns - 1) // columns
                sheet = np.full((rows*cell, columns*cell, 3), 255, np.uint8)
                expected = []
                for n, item in enumerate(group):
                    y, x = divmod(n, columns)
                    cx, cy = x*cell + cell//2, y*cell + cell//2
                    angle = (n % 4)*90 if rotated else 0
                    w, d = self.place(sheet, item["key"], cx, cy, angle, mm_per_px=mm)
                    expected.append((item["key"], cx, cy, angle, w, d))
                if rotated:
                    # Keep noise generation bounded on the largest sheet.
                    rng = np.random.default_rng(42)
                    for start in range(0, len(sheet), 64):
                        band = sheet[start:start+64]
                        noise = rng.normal(0, 2, band.shape)
                        band[:] = np.clip(band+noise, 0, 255)
                hits = detect_symbols(sheet, mm)
                for key, cx, cy, angle, w, d in expected:
                    nearby = [m for m in hits if abs(m["cx"]-cx) < 4 and abs(m["cy"]-cy) < 4]
                    self.assertEqual(len(nearby), 1, (rotated, key, nearby))
                    hit = nearby[0]
                    if hit["key"] != key:
                        self.assertIn(key, hit["alternatives"], hit)
                        alternatives.append(key)
                        continue
                    first += 1
                    self.assertAlmostEqual(hit["width"], w, delta=4, msg=key)
                    self.assertAlmostEqual(hit["depth"], d, delta=4, msg=key)
                    # Symmetric artwork can be identical in multiple rotations.
                    if hit["rot"] != angle:
                        different_angles.append(key)
                self.assertEqual(len(hits), len(expected), "extra symbols in sheet")
            self.assertEqual(first + len(alternatives), len(self.catalog))
            self.assertLessEqual(len(alternatives), 3, alternatives)
            if __name__ == "__main__":
                print(json.dumps(dict(rotated_with_noise=rotated, first=first, alternatives=alternatives,
                                      angle_mismatch=len(different_angles), angle_keys=different_angles)))


if __name__ == "__main__":
    unittest.main()
