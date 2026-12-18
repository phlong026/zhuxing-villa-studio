"""Self-contained three-floor workspace. Pin preview and stair data to one editor."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import tempfile

from editor import _MODULE, _MODULE_SHA256

ROOT = Path(__file__).resolve().parents[1]
PARTS = ROOT / "studio/building"


def primitive_layout():
    js = (ROOT / "assets/template.html").read_text().partition(_MODULE)[2].partition("</script>")[0]
    if sha256(js.encode()).hexdigest() != _MODULE_SHA256:
        raise ValueError("请先核对新版楼梯和楼板几何。")
    # Use the native step layout, including the treads across the U-turn.
    def section(start, end):
        left = js.index(start)
        return js[left:js.index(end, left)]
    return "\n".join([
        "const villaPrimitives=(()=>{",
        "const " + section("S8=170", ",La=") + ";",
        section("function pM(", "function gN("),
        section("function Dr(", "function dM("),
        section("function I3(", "const fS="),
        (PARTS / "solids.js").read_text(),
        "function villaMetrics(spec){",
        (PARTS / "metrics.js").read_text(),
        "}",
        "return {villaSolids,villaMetrics};})();",
        "const {villaSolids,villaMetrics}=villaPrimitives;",
    ])


def inline(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")


def build_page(build_editor):
    from building.native import preview_html
    spec = json.loads((PARTS / "villa.json").read_text())
    with tempfile.TemporaryDirectory() as folder:
        editor = build_editor(Path(folder), spec, {"example": True}, False)["editor"]
    page = (PARTS / "index.html").read_text()
    head, marker, body = preview_html(editor).partition(_MODULE)
    module, close, tail = body.partition("</script>")
    preview = head + marker + module + "\n" + (PARTS / "quick.js").read_text() + close + tail
    js = "\n".join([
        "const source = " + inline(spec) + ";",
        "const nativeEditor = " + inline(preview) + ";",
        primitive_layout(),
        *((PARTS / name).read_text() for name in ("history.js", "model.js", "plan.js", "app.js")),
    ])
    return (page.replace("<!-- license -->", "<!--\n" + (ROOT / "LICENSE").read_text() + "\n-->")
            .replace("/* styles */", (PARTS / "style.css").read_text())
            .replace("/* workspace */", js))


if __name__ == "__main__":
    from server import build
    parser = argparse.ArgumentParser()
    parser.add_argument("-o", type=Path, required=True)
    outfile = parser.parse_args().o
    outfile.parent.mkdir(parents=True, exist_ok=True)
    outfile.write_text(build_page(build), encoding="utf-8")
    print(outfile.resolve())
