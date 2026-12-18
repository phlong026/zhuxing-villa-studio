"""Build the offline showroom from the same pinned studio engine, without user presets."""
import argparse
from hashlib import sha256
from pathlib import Path

from editor import _MODULE, _MODULE_SHA256

STUDIO = Path(__file__).resolve().parent
DEMO = STUDIO / "facade"


def engine():
    template = (STUDIO.parent / "assets/template.html").read_text(encoding="utf-8")
    module = template.partition(_MODULE)[2].partition("</script>")[0]
    if sha256(module.encode()).hexdigest() != _MODULE_SHA256:
        raise ValueError("设计器模板已变化，请复核几何与渲染接口。")

    def section(start, end):
        left = module.index(start)
        return module[left:module.index(end, left)]

    # Keep minified names local. Include Three r160, OrbitControls and studio's
    # mesh/material helpers, without booting editor storage, UI or event handlers.
    render = "\n".join([
        "const T=(()=>{",
        section("/**\n * @license\n * Copyright 2010-2023 Three.js", "const m8="),
        section('const Cy={type:"change"}', "class ZN "),
        section("const L9=new Map", "const fn=new Map"),
        section("const fo=()=>C(", "const vb=new Map"),
        section("function O(", "function YM("),
        """return {Group:bt,Mesh:fe,Geometry:_t,Vector:B,Color:We,Material:C,
          box:O,cylinder:le,sphere:Co,DoubleSide:Gt,Renderer:Ph,Scene:Ra,
          Camera:Pn,Orbit:D8,Hemisphere:f8,Sun:Jf,Fog:s8,SoftShadow:ap,
          CanvasTexture:Si,SRGB:It,Basic:Mn,Instances:u3,Matrix:it,
          SphereGeometry:ni,BoxGeometry:tt,CylinderGeometry:h0};})();"""
    ])
    return "\n".join([
        render,
        'const gu=w=>w.status!=="removed";',
        section("function Os(", "function ji("),
        section("function ke(", "function T_("),
        *((STUDIO / name).read_text(encoding="utf-8") for name in (
            "sizing-openings.js", "sizing.js", "transform3d.js", "facade/model.js",
            "facade/plan.js", "facade/scene.js")),
    ])


def build():
    html = (DEMO / "index.html").read_text(encoding="utf-8")
    css = (DEMO / "showroom.css").read_text(encoding="utf-8")
    js = "\n".join([engine(), (DEMO / "viewer.js").read_text(encoding="utf-8"),
                    (DEMO / "app.js").read_text(encoding="utf-8")])
    license_text = (STUDIO.parent / "LICENSE").read_text(encoding="utf-8")
    return (html.replace("/* styles */", css).replace("<!-- license -->", f"<!--\n{license_text}\n-->")
            .replace("/* showroom */", js))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="生成可离线打开的乡墅立面演示")
    parser.add_argument("-o", type=Path, default=Path("乡墅立面签单演示.html"))
    args = parser.parse_args()
    args.o.parent.mkdir(exist_ok=True, parents=True)
    args.o.write_text(build(), encoding="utf-8")
    print(args.o.resolve())
