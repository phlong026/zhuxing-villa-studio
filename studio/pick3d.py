"""Attach plan IDs while the pinned viewer builds its scene."""

from pathlib import Path


def adapt_pick(js: str) -> str:
    picker = Path(__file__).with_suffix(".js").read_text(encoding="utf8")
    # Keep the viewer's own opening flag and animation hierarchy intact. Its
    # opening loop first adds masonry, then the actual door or window parts.
    hooks = {
        "function TS(){": picker + "\nfunction TS(){",
        "u=new bt;u.position.set(l.a.x/1e3":
            "u=new bt;u.userData.studioWallId=c.id;u.position.set(l.a.x/1e3",
        "N=Math.min(P.sill,L);":
            "N=Math.min(P.sill,L);const studioMasonry=u.children.length;",
        "N>0&&M(I-.6,E+.6,0,N);":
            "N>0&&M(I-.6,E+.6,0,N);const studioParts=u.children.length;",
        "}}u.children.slice(R)":
            "}studioTagOpening(u,studioMasonry,studioParts,P.id)}u.children.slice(R)",
        "d.userData.capMat=f,cn.add(d)":
            "d.userData.capMat=f,d.userData.studioWallId=c.id,cn.add(d)",
        'f.userData.role="skirt",cn.add(f)':
            'f.userData.role="skirt",f.userData.studioWallId=c.w.id,cn.add(f)',
    }
    for original, replacement in hooks.items():
        if js.count(original) != 1:
            raise ValueError(f"上游 3D 点选适配点发生变化 {original}")
        js = js.replace(original, replacement)
    return js
