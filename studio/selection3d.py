"""Replace the pinned viewer's furniture-only selection marker."""

from pathlib import Path


def adapt_selection(js: str) -> str:
    start = js.index("function t6(){")
    end_marker = "e.g.add(oo)}}"
    end = js.index(end_marker, start) + len(end_marker)
    renderer = Path(__file__).with_suffix(".js").read_text(encoding="utf8")
    js = js[:start] + renderer + js[end:]

    # Suppress editor overlays for both single snapshots and multi-frame exports.
    replacements = {
        "function NS(){return ic(),new Promise(t=>ln.toBlob(t))}":
            "function NS(){return studioExportPNG()}",
        "G2++,()=>{e.remove(),G2=Math.max(0,G2-1)}":
            "G2++,t6(),()=>{e.remove(),G2=Math.max(0,G2-1),t6()}",
    }
    for original, updated in replacements.items():
        if js.count(original) != 1:
            raise ValueError("3D selection export hook changed in the editor template")
        js = js.replace(original, updated)
    return js
