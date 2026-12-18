"""Build the local, browser-only multi-view villa workbench."""
import argparse
from base64 import b64encode
import json
from pathlib import Path

import courtyard_demo

STUDIO = Path(__file__).resolve().parent
CASES = STUDIO / "cases"


def engine():
    modules = ("shell", "detect", "layouts", "render", "session")
    browser = [(CASES / f"{name}.js").read_text(encoding="utf-8") for name in modules]
    return "\n".join([courtyard_demo.engine(), *browser])


def build(examples=None):
    samples = {}
    if examples:
        for view in ("front", "left", "right", "rear"):
            data = (examples / f"{view}.png").read_bytes()
            samples[view] = "data:image/png;base64," + b64encode(data).decode("ascii")
    js = engine() + "\n" + (CASES / "app.js").read_text(encoding="utf-8")
    html = (CASES / "index.html").read_text(encoding="utf-8")
    return (html.replace("/* styles */", (CASES / "style.css").read_text(encoding="utf-8"))
            .replace("<!-- license -->", "<!--\n"+(STUDIO.parent / "LICENSE").read_text()+"\n-->")
            .replace("/* samples */", json.dumps(samples))
            .replace("/* workbench */", js))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="生成可直接打开的多角度立面工作台")
    parser.add_argument("--examples", type=Path, help="可选的四张试用 PNG 所在目录")
    parser.add_argument("-o", type=Path, required=True)
    args = parser.parse_args()
    args.o.parent.mkdir(parents=True, exist_ok=True)
    args.o.write_text(build(args.examples), encoding="utf-8")
    print(args.o.resolve())
