"""Small, pinned adapter for the editor bundled at upstream dd5a610.

Keep the original asset intact. Patch only its JS module, never the uploaded preset.
"""

from hashlib import sha256
from pathlib import Path

from selection3d import adapt_selection

_MODULE = '<script type="module" crossorigin>'
_MODULE_SHA256 = "f7c91cd1aba49bd6fb0f7a6e23ce29ba1ee8293edc9af8abd256aaac29cb3ab6"

# Fitting against the actual half-width viewport avoids cutting off external walls.
# Use the same target/angles as OrbitControls and project the eight box corners.
_CAMERA = """
function studioCamera(bounds) {
  const {lo,hi}=lS(), target=Ll();
  target.y=(lo+hi)/2;
  const p=ot() ? 0.88 : 0.54, t=-0.34;
  const slope=Math.tan(lt.fov*Math.PI/360);
  let r=3;
  for (const x of [-bounds.w/2000,bounds.w/2000])
    for (const y of [lo-target.y,hi-target.y])
      for (const z of [-bounds.h/2000,bounds.h/2000]) {
        const lateral=x*Math.cos(t)-z*Math.sin(t);
        const along=x*Math.sin(t)+z*Math.cos(t);
        const up=y*Math.sin(p)-along*Math.cos(p);
        const depth=y*Math.cos(p)+along*Math.sin(p);
        r=Math.max(r,depth+1.12*Math.max(Math.abs(up),Math.abs(lateral)/lt.aspect)/slope);
      }
  zt.maxDistance=Math.max(70,r*1.2);
  return {target,r,p,t};
}
"""

# The upstream 2D -> split transition animates for ~2s and discards pointer input
# during the transition. Start with the final pane widths and fit both views once.
_START = """
requestAnimationFrame(()=>{
  try {
    qT();
    k.view="split";
    Vo(jo());
  } catch (error) {
    console.error(error);
    A2.dataset.view=k.view="2d";
    Te("无法启动 3D，请使用支持 WebGL 2 的浏览器。仍可编辑平面图。");
  }
  document.querySelectorAll("#viewSeg button").forEach(button=>
    button.classList.toggle("on",button.dataset.view===k.view));
  jS();
  Ni();
  Re.base=Re.s;
  const view=location.hash.slice(1);
  if(k.view==="split" && (view==="2d" || view==="3d")) Aa(view);
});
"""


# Compare only in the interactive viewport. Reuse the same world transform,
# wall solids, opening coordinates and hit targets as the native drawing.
_CHECKS = """
window.studioRegions=()=>k.rooms.regions.map(r=>({area:r.area,rects:r.rects}));
const studioWall = {kind:"part",fill:"rgba(0,186,147,.34)",stroke:"#00ac87"};
function studioOpening(ctx,wall,op,start,end,px,selected) {
  ctx.save();
  ctx.globalAlpha = selected ? 1 : .62;
  E8(ctx,wall,op,start,end,px,selected);
  ctx.restore();
  const a=ke(wall,start), b=ke(wall,end);
  const pending=op.type==="hole";
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(a.x,a.y);
  ctx.lineTo(b.x,b.y);
  ctx.setLineDash(pending ? [px*5,px*3] : []);
  ctx.lineWidth=(selected ? 6 : 5)*px;
  ctx.strokeStyle="rgba(255,255,255,.9)";
  ctx.stroke();
  ctx.lineWidth=(selected ? 4 : 3)*px;
  ctx.strokeStyle=pending ? "#e58709" : Bn(op.type) ? "#dc315f" : "#1769eb";
  ctx.stroke();
  ctx.restore();
}
function looseEnds(plan) {
  const links = new Map();
  for (const wall of plan.walls) {
    if (wall.status === "removed") continue;
    for (const id of [wall.a,wall.b]) links.set(id,(links.get(id)||0)+1);
  }
  return plan.nodes.filter(node=>links.get(node.id)===1);
}
function studioGaps(ctx) {
  const button = document.getElementById("gapBtn");
  if (!button || document.getElementById("reviewOriginal")?.dataset.peek==="true") return;
  const tips = looseEnds(k.plan);
  button.hidden = tips.length===0;
  const label = "待核墙端 " + tips.length;
  if (button.textContent!==label) button.textContent=label;
  if (button.getAttribute("aria-pressed")!=="true") return;
  ctx.save();
  ctx.setTransform(s1,0,0,s1,0,0);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#c45213";
  ctx.fillStyle = "#ffc95455";
  for (const node of tips) {
    ctx.beginPath();
    ctx.arc(Re.ox+node.x*Re.s,Re.oy+node.y*Re.s,7,0,2*Math.PI);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
document.addEventListener("studio-refresh",ct);
"""


def _comparison(js: str) -> str:
    # Comparison is temporary even if a previous session saved an open underlay.
    js = js.replace('uI();fN()', 'uI();if(k.underlay)k.underlay.visible=false;fN()')
    # Hidden furniture must not intercept wall/door selection on furnished plans.
    js = js.replace('function pm(t){',
                    'function pm(t){if(k.underlay?.visible&&k.layer==="layout")return null;')
    # Never paint comparison colors into exported plans, printouts or other floors.
    js = js.replace(
        "const b=k.underlay;u&&!g&&b&&b.visible",
        """const b=k.underlay;
        const studioReview=u&&!g&&b?.visible&&h==="layout";
        const peek=studioReview&&document.getElementById("reviewOriginal")?.dataset.peek==="true";
        if(studioReview) o.noDims=true;
        u&&!g&&b&&b.visible""",
    )
    js = js.replace(
        "t.globalAlpha=b.opacity,t.imageSmoothingEnabled=!0",
        """t.globalAlpha=peek ? 1 : studioReview ?
          (document.getElementById("reviewOpacity")?.valueAsNumber ?? b.opacity) : b.opacity,
        t.imageSmoothingQuality="high",t.imageSmoothingEnabled=!0""",
    )
    js = js.replace(
        'const x=h==="layout"||h==="floor";for(const D of l.regions)',
        'if(peek)return;const x=h==="layout"||h==="floor";if(!studioReview)for(const D of l.regions)',
    )
    js = js.replace('if(h==="layout"||h==="mep"||h==="ceiling"){',
                    'if(!studioReview&&(h==="layout"||h==="mep"||h==="ceiling")){')
    js = js.replace('st:z4(D.w,h,u)', 'st:studioReview&&gu(D.w)?studioWall:z4(D.w,h,u)')
    js = js.replace('E8(t,D,X.o,X.s0,X.s1,f,', '(studioReview?studioOpening:E8)(t,D,X.o,X.s0,X.s1,f,')
    js = js.replace('if(!Rr(D)||!D.labels.length)continue',
                    'if(!Rr(D)||!D.labels.length||studioReview&&!document.getElementById("reviewRooms")?.checked)continue')
    js = js.replace('H=h!=="original"&&h!=="mep"', 'H=!studioReview&&h!=="original"&&h!=="mep"')
    return js


def adapt(html: str, *, debug: bool = False) -> str:
    """Apply the studio defaults to the output of scripts/build.py."""
    before, _, body = html.partition(_MODULE)
    js, _, after = body.partition("</script>")
    if sha256(js.encode()).hexdigest() != _MODULE_SHA256:
        raise ValueError("上游设计器版本发生变化，请先复核分屏和实时联动适配。")

    # An opening drag changes wall solids but not the room signature. Use the
    # existing animation-frame queue and skip a redundant refresh on mouseup.
    js = js.replace("k.rooms!==Cm&&!u4", '(k.rooms!==Cm||Ae?.kind==="opening")&&!u4')
    # M1 refreshes the elevation dock after height edits, undo and redo.
    js = js.replace(
        "Cm=k.rooms,L0&&",
        "if(u4){cancelAnimationFrame(u4);u4=0}if(ot())M1();Cm=k.rooms,L0&&",
    )

    # The other-floor cache used to track only the count of slab openings.
    js = js.replace(
        'J.floors.map(e=>{var n;return(n=e.plan.voids)==null?void 0:n.length}).join(",")',
        'JSON.stringify(J.floors.map(e=>[e.plan.height,e.plan.voids]))',
    )
    js = js.replace("opacity:.5,visible:!1,locked:!0", "opacity:.38,visible:!1,locked:!0")
    js = js.replace(
        "function jo(){if(Tn())return Ih();",
        _CAMERA + 'function jo(){if(Tn())return Ih();if(k.view==="split"&&!xs())return studioCamera(k.geo.bounds);',
    )
    js = adapt_selection(_comparison(js))
    # The same geometry is used for edits, previews and checks on the real plan.
    sizing = "\n".join(Path(__file__).with_name(name).read_text(encoding="utf-8")
                       for name in ("sizing-openings.js", "sizing.js", "sizing-editor.js"))
    js = js.replace("function GS(){", sizing+"\nfunction GS(){")
    js = js.replace("function au(t){", "function au(t){if(studioSession)return false;")
    js = js.replace("function Le(){", "function Le(){if(studioSession||studioGuardLocks())return;")
    js = js.replace("function sT(t,e){", "function sT(t,e){if(studioWallLength(t,e))return;")
    js = js.replace("open:!0,walls:!0,rooms:!0", "open:!0,walls:!1,rooms:!1")
    js = js.replace("function GS(){", _CHECKS+"function GS(){")
    js = js.replace("overlayScreen:eH,dimLevel:n}),ot()", "overlayScreen:eH,dimLevel:n}),studioHighlightRooms(t),studioGaps(t),ot()")
    start = js.index("const f4=location.hash.slice(1);")
    end = js.index('ye("#schemeBtn").onclick', start)
    js = js[:start] + _START + js[end:]
    after = after.replace('id="stage" data-view="2d"', 'id="stage" data-view="split"')
    if debug:
        js = js.replace('location.search.includes("debug")&&(window.__designer=', 'true&&(window.__designer=')
    return before + _MODULE + js + "</script>" + after
