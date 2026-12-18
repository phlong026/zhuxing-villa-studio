"""The lookup table and its rendered icons must match the pinned editor."""
import json
from pathlib import Path
import shutil
import subprocess
import unittest

from PIL import Image, ImageColor

STUDIO = Path(__file__).resolve().parents[1]


class FurnitureCatalog(unittest.TestCase):
    def test_builtin_keys_dimensions_and_defaults(self):
        catalog = json.loads((STUDIO / 'catalog.json').read_text(encoding='utf-8'))
        by_key = {item['key']: item for item in catalog}
        self.assertEqual(len(by_key), len(catalog))
        self.assertEqual(len(catalog), 325)
        self.assertEqual(len({item['category'] for item in catalog}), 20)
        for item in catalog:
            self.assertTrue(all(item[field] for field in ('type', 'name', 'category', 'subcategory')))
            self.assertTrue(all(item[field] > 0 for field in ('w', 'd', 'h')))
        self.assertEqual(by_key['bed18']['w'], 1800)
        self.assertEqual(by_key['cabCorner']['cab']['shape'], 'L')
        self.assertEqual(by_key['bendSofa_crescent']['opt']['shape'], 'crescent')
        self.assertTrue(by_key['ceilLamp']['ceil'])
        self.assertEqual(by_key['acWall']['z'], 2150)

    @unittest.skipUnless(shutil.which('node'), 'Requires Node')
    def test_current_editor_has_no_missing_or_changed_items(self):
        result = subprocess.run(['node', str(STUDIO / 'export_catalog.mjs')],
                                text=True, capture_output=True, timeout=10)
        self.assertEqual(result.returncode, 0, result.stderr[-500:])
        self.assertEqual(result.stdout, (STUDIO / 'catalog.json').read_text(encoding='utf-8'))

    def test_each_key_has_a_visible_plan_symbol(self):
        catalog = json.loads((STUDIO / 'catalog.json').read_text(encoding='utf-8'))
        with Image.open(STUDIO / 'catalog-symbols.png') as image:
            self.assertEqual(image.size, (128 * 16, 128 * ((len(catalog) + 15) // 16)))
            for index, item in enumerate(catalog):
                x, y = index % 16 * 128, index // 16 * 128
                tile = image.crop((x, y, x + 128, y + 128)).convert('RGB')
                lo, hi = tile.convert('L').getextrema()
                # Even the pale orange floor heating coils must be visible.
                self.assertLess(lo, 210, item['key'])
                self.assertEqual(hi, 255, item['key'])
                if item['key'] in ('sofa', 'chair', 'diningTable', 'freeExtrude'):
                    self.assertEqual(tile.getpixel((64, 64)), ImageColor.getrgb(item['color']))
                if item['key'] == 'bed18':
                    # At rot=0 the two pillows face up, the blanket is below.
                    self.assertEqual(tile.getpixel((32, 24)), (255, 255, 255))
                    self.assertEqual(tile.getpixel((32, 89)), ImageColor.getrgb(item['color']))
