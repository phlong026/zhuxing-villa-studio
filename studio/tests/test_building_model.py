"""Check whole-villa edits against the three-storey HouseSpec used by the studio."""
from pathlib import Path
import shutil
import subprocess
import unittest


class BuildingModel(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "Node is required for the villa model")
    def test_villa_edits(self):
        subprocess.run(["node", "tests/building_model_cases.js"], check=True, timeout=15,
                       cwd=Path(__file__).resolve().parents[1])


if __name__ == "__main__":
    unittest.main()
