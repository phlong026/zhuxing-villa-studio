"""Build the standalone 溪庭 comparison with its four calibrated source images."""
import argparse
from base64 import b64encode
import json
from pathlib import Path

from courtyard.measure import report
import facade_demo

STUDIO = Path(__file__).resolve().parent
DEMO = STUDIO / "courtyard"


def engine():
    return "\n".join([facade_demo.engine(), (STUDIO / "facade/viewer.js").read_text(),
                      *((DEMO / f"{name}.js").read_text()
                        for name in ("shell", "layouts", "drawing", "exterior"))])


def build(images):
    views = report(images)["views"]
    for view, count in (("front", 6), ("rear", 6), ("left", 4), ("right", 4)):
        v = views[view]
        if (v["inferred_levels"] != 2 or len(v["openings"]) != count
                or v["size_px"] != [1536, 1024] or (view == "front" and not v["balcony"])):
            raise ValueError(f"{view} 的检测结果与样例不一致，请重新标定。")
    photos = {key: "data:image/png;base64," + b64encode((images / item["file"]).read_bytes()).decode()
              for key, item in views.items()}
    html = (DEMO / "index.html").read_text()
    js = "\n".join([engine(), "const measurements="+json.dumps(views)+";",
                    "// Start showroom", "const photos="+json.dumps(photos)+";",
                    (DEMO / "app.js").read_text()])
    return (html.replace("/* styles */", (DEMO / "style.css").read_text())
            .replace("<!-- license -->", "<!--\n"+(STUDIO.parent / "LICENSE").read_text()+"\n-->")
            .replace("/* showroom */", js))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="从溪庭样例四个视角的 PNG 构建离线演示")
    parser.add_argument("--images", type=Path, required=True)
    parser.add_argument("-o", type=Path, required=True)
    args = parser.parse_args()
    args.o.parent.mkdir(parents=True, exist_ok=True)
    args.o.write_text(build(args.images), encoding="utf-8")
    print(args.o.resolve())
