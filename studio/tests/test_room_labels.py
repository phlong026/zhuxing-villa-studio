"""OCR names are review hints. No room boundaries should be inferred here."""
import json
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
import room_labels


class Labels(unittest.TestCase):
    image = STUDIO / "villa.png"  # 4000 x 3697
    underlay = {"x": -100, "y": -200, "mmPerPx": 5}

    def test_title_dimensions_and_untrusted_text_are_ignored(self):
        self.assertEqual(room_labels.room_name("餐厅 + 客厅"), "餐厅 + 客厅")
        self.assertEqual(room_labels.room_name("楼様＋过厅"), "楼梯 + 过厅")
        self.assertEqual(room_labels.room_name("车库"), "车库")
        for text in ("独栋别墅 · 三层", "厨房 3,200 × 3,650", "2.2 m²", "车库</script>",
                     "???", "21,040", "室内设计", "客厅 + 其他乱码", "房号 1"):
            self.assertIsNone(room_labels.room_name(text))

    @patch("room_labels.sys.platform", "darwin")
    @patch("room_labels.subprocess.run")
    def test_normalized_center_to_underlay_mm(self, run):
        run.return_value.stdout = json.dumps([
            {"text": "主卧", "x": 0.25, "y": 0.2, "confidence": 0.5},
            {"text": "主卧", "x": 0.75, "y": 0.8, "confidence": 1},
            {"text": "公卫", "x": 1.1, "y": 0.2, "confidence": 1},
            {"text": "玄关", "x": 0.3, "y": 0.7, "confidence": 0.01},
            {"text": "主卧 10㎡", "x": 0.9, "y": 0.4, "confidence": 1}
        ])
        rooms, warning = room_labels.read_text(self.image)
        rooms = room_labels.project_labels(rooms, (4000, 3697), self.underlay)
        self.assertEqual(warning, "")
        self.assertEqual(rooms, [{"name": "主卧", "at": [4900, 3497]},
                                 {"name": "主卧", "at": [14900, 14588]}])
        self.assertGreater(run.call_args.kwargs["timeout"], 0)

    @patch("room_labels.sys.platform", "darwin")
    @patch("room_labels.subprocess.run")
    def test_ocr_failures_never_block_geometry(self, run):
        for failure in (subprocess.TimeoutExpired("ocr", 1), FileNotFoundError(),
                        subprocess.CalledProcessError(1, "ocr")):
            run.side_effect = failure
            rooms, warning = room_labels.read_text(self.image)
            self.assertEqual(rooms, [])
            self.assertTrue(warning)
        run.side_effect = None
        run.return_value.stdout = "bad data"
        self.assertEqual(room_labels.read_text(self.image)[0], [])

    @patch("room_labels.sys.platform", "linux")
    @patch("room_labels.subprocess.run")
    def test_skip_unsupported_systems(self, run):
        rooms, warning = room_labels.read_text(self.image)
        self.assertEqual(rooms, [])
        self.assertTrue(warning)
        run.assert_not_called()


class WidthCheck(unittest.TestCase):
    def setUp(self):
        import numpy as np
        self.gray = np.full((600, 1000), 251, np.uint8)
        self.gray[70, 100:900] = 125
        self.item = dict(text="13,240", x=.501, y=.105, confidence=.5)

    def measure(self, *items):
        return room_labels.dimension_width(items, self.gray, (100, 120, 900, 510), 12500)

    def test_verified_dimension_and_conflicting_values(self):
        self.assertEqual(self.measure(self.item), 13240)
        self.assertIsNone(self.measure(self.item, dict(self.item, text="13,540")))

    def test_reject_segment_indoor_value_and_unlikely_scale(self):
        for changes in ({"x":.45}, {"confidence":.05}, {"text":"23,240"}, {"text":"13,24"},
                        {"text":"13,240㎡"}, {"y":.5}):
            self.assertIsNone(self.measure(dict(self.item, **changes)))
        self.gray[70,100:260] = 251
        self.assertIsNone(self.measure(self.item))
        self.gray[70,:] = 125
        self.assertIsNone(self.measure(self.item))
