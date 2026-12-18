"""Small, pinned adapter for the editor bundled at upstream dd5a610.

Keep the original asset intact. Patch only its JS module, never the uploaded preset.
"""

from hashlib import sha256
from pathlib import Path

from pick3d import adapt_pick
from selection3d import adapt_selection

_MODULE = '<script type="module" crossorigin>'
_MODULE_SHA256 = "f7c91cd1aba49bd6fb0f7a6e23ce29ba1ee8293edc9af8abd256aaac29cb3ab6"


def _camera(js: str) -> str:
    controls = Path(__file__).with_name("camera.js").read_text(encoding="utf-8")
    # Reuse the overhead projection and pan controls only. The color-plan
    # rendering path changes wall heights, materials and opening visibility.
    hooks = {
        'function jo(){if(Tn())return Ih();':
            controls + 'function jo(){if(Tn())return Ih();if(studioTop)return {...Ih(),p:0};'
            'if(!xs()&&(!ot()||k.view==="split"))return studioCamera(studioFitBounds());',
        'const t=Tn()&&!he.active,e=t?dh:':
            'const t=(studioTop||Tn())&&!he.active,e=t?dh:',
        # Leaving walk mode interpolates the FOV without an orbit event.
        'lt.updateProjectionMatrix()),zt.enableRotate=!t':
            'lt.updateProjectionMatrix(),studioProjectHandles()),zt.enableRotate=!t',
        'zt.maxDistance=t?3e3:ot()?120:70':
            'zt.maxDistance=t?3e3:Math.max(ot()?120:70,zt.studioMaxDistance||0)',
        'kt.fog.near=l?1e4:45,kt.fog.far=l?2e4:100':
            'kt.fog.near=l||studioTop?1e4:45,kt.fog.far=l||studioTop?2e4:100',
        'function Vp(t){if(he.active||ys)return;':
            'function Vp(t){if(he.active||ys)return;if(studioTop&&!Tn())studioSetCamera("bird");',
        'document.querySelectorAll("#camSeg button").forEach(t=>t.classList.toggle("on",t.dataset.cam===(he.active?"fp":"bird")))':
            '(studioSyncCamera(),studioSyncEdit3D())',
        # Leave the 3D camera alone behind the single-floor 2D canvas. The
        # native animation fits a top-down pose while the pane is still wide.
        'k.transitioning=!0,e==="2d"': 'k.transitioning=!0,e==="2d"&&ot()',
        'if(e==="3d"){const o={...Re}': 'if(e==="3d"&&ot()){const o={...Re}',
        'setTimeout(()=>{k.transitioning=!1},700)': 'setTimeout(studioLayoutReady,700)',
        # Changing materials must not move the camera to the native 79° preset.
        ',n==="diorama"&&e==="real"&&!he.active&&!tc()&&Yi(Nh(),1100)': '',
        'Vo(s==="diorama"?Nh():jo())': 'Vo(jo())',
        'ye("#lookPose").onclick=()=>{!L0||tc()||(he.active&&_o(!0),Yi(Nh(),1100))}':
            'ye("#lookPose").onclick=()=>studioSetCamera("top")',
    }
    start = js.index('document.querySelectorAll("#camSeg button").forEach(t=>t.onclick')
    end = js.index('ye("#undoBtn").onclick', start)
    js = js[:start] + 'studioBindCamera();' + js[end:]
    for original, replacement in hooks.items():
        if js.count(original) != 1:
            raise ValueError(f"上游相机适配点发生变化 {original}")
        js = js.replace(original, replacement)
    return js


# The upstream 2D -> split transition animates for ~2s and discards pointer input
# during the transition. Start with the final pane widths and fit both views once.
_START = """
requestAnimationFrame(()=>{
  try {
    qT();
    studioBindEdit3D();
    studioBindOcclusion();
    studioBindObjects();
    zt.addEventListener("start",()=>{studioManual=true;});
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
window.studioRegions=()=>k.rooms.regions.filter(Rr).map(r=>({area:r.area,rects:r.rects}));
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
    # Only the objects shown in comparison mode should receive 2D input.
    js = js.replace('function pm(t){',
                    'function pm(t){if(k.underlay?.visible&&k.layer==="layout"&&!studioShowItems())return null;')
    # Never paint comparison colors into exported plans, printouts or other floors.
    js = js.replace(
        "const b=k.underlay;u&&!g&&b&&b.visible",
        """const b=k.underlay;
        const studioReview=u&&!g&&b?.visible&&h==="layout";
        const peek=studioReview&&document.getElementById("reviewOriginal")?.dataset.peek==="true";
        if(studioReview || (u&&!g&&h==="layout"&&document.getElementById("studioPlanDims")?.checked===false))
          o.noDims=true;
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
                    'if(!Rr(D)||!D.labels.length||studioReview&&!document.getElementById("reviewRooms")?.checked||!studioReview&&u&&!g&&h==="layout"&&document.getElementById("studioPlanRooms")?.checked===false)continue')
    js = js.replace('H=h!=="original"&&h!=="mep"', 'H=!studioReview&&h!=="original"&&h!=="mep"')
    return js


def _furniture(js: str) -> str:
    # Snap only shallow raster errors to a wall. Leave larger overlaps visible
    # for review rather than moving furniture far from the reference image.
    hooks = {
        'WL(n),UL(n);': 'WL(n,t.studioDetected?45:120),t.studioDetected||UL(n);',
        'function WL(t){': 'function WL(t,tolerance=120){',
        'f<-.5&&f>-120&&': 'f<-.5&&f>-tolerance&&',
        'const d=X1(u.key,u.at[0],u.at[1],u.rot??0,h);':
            'const d=X1(u.key,u.at[0],u.at[1],u.rot??0,h);if(u.studioChoices)d.studioChoices=u.studioChoices;',
        'const p=a1.find(v=>W3(n,v));if(p){':
            'const p=a1.find(v=>W3(n,v));if(p&&!studioItemFirst(i)){',
        'function sh(t,e,n){': 'function studioNativeSymbol(t,e,n){',
        'function ya(t){': 'function studioNativeOutline(t){',
        'g:YM(n,k.plan)': 'g:studioFurnitureMesh(n,k.plan)',
        'DS(n)&&LS(s.g,W0.visible)': 'DS(n)&&LS(s.g,studioShowCeiling(n))',
        '["w","d"].includes(S)?100:': '["w","d"].includes(S)?studioFurnitureMin(w,S):',
        'const Ll=()=>{const t=k.geo.bounds;': 'const Ll=()=>{const t=studioFitBounds();',
        'const e=k.geo.bounds,n=Math.max(e.h,e.w/t)': 'const e=studioFitBounds(),n=Math.max(e.h,e.w/t)',
        'function Ni(t=Re.W,e=Re.H){const n=k.geo.bounds,':
            'function Ni(t=Re.W,e=Re.H){const n=studioFitBounds(),',
    }
    for original, updated in hooks.items():
        if js.count(original) != 1:
            raise ValueError(f"上游图库构件适配点发生变化 {original}")
        js = js.replace(original, updated)
    return js


def _occlusion(js: str) -> str:
    # Invalidate on geometry changes and door animation, then update once
    # before drawing. Never carry temporary materials into a rebuild or export.
    hooks = {
        'function Qs(){if(!L0)return;gB(),TS()':
            'function Qs(){if(!L0)return;studioResetOcclusion();gB(),TS()',
        'va(Yn),Fr=!0,t6()': 'studioFadeDirty=!0,va(Yn),Fr=!0,t6()',
        'Ia(n.s,N0.get(e)?1:0,t,n.w)&&X8(n)':
            'Ia(n.s,N0.get(e)?1:0,t,n.w)&&(studioFadeDirty=!0,X8(n))',
        'mS(),bB(),sB(kt,lt.position)': 'studioUpdateOcclusion(),mS(),bB(),sB(kt,lt.position)',
        'G2++,t6()': 'G2++,studioResetOcclusion(),t6()',
        'function NS(){return studioExportPNG()}': 'function NS(){return studioSolidSnapshot()}',
    }
    for original, updated in hooks.items():
        if js.count(original) != 1:
            raise ValueError(f"上游三维透明墙适配点发生变化 {original}")
        js = js.replace(original, updated)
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
    js = _camera(js)
    js = _furniture(_occlusion(adapt_pick(adapt_selection(_comparison(js)))))
    down = 'if(t.target!==ln||ys)return;'
    if js.count(down) != 1:
        raise ValueError("上游三维手势适配点发生变化")
    js = js.replace(down, down + 'if(studioBegin3D(t))return;')
    js = js.replace('ln.style.cursor=ef(t,he.active)?',
                    'ln.style.cursor=(studioEditable3D()?studioPick3D(t):ef(t,he.active))?')
    # The same geometry is used for edits, previews and checks on the real plan.
    modules = ("sizing-openings.js", "sizing.js", "sizing-editor.js",
               "transform3d.js", "edit3d-bar.js", "edit3d.js", "occlusion.js", "object-list.js")
    controls = "\n".join(Path(__file__).with_name(name).read_text(encoding="utf-8") for name in modules)
    js = js.replace("function GS(){", controls+"\nfunction GS(){")
    js = js.replace("function au(t){", "function au(t){if(studioSession||studioDrag3D)return false;")
    js = js.replace("function Le(){", "function Le(){if(studioSession||studioGuardLocks())return;")
    js = js.replace("function sT(t,e){", "function sT(t,e){if(studioWallLength(t,e))return;")
    js = js.replace("open:!0,walls:!0,rooms:!0", "open:!0,walls:!1,rooms:!1")
    js = js.replace("function GS(){", _CHECKS+"function GS(){")
    js = js.replace("overlayScreen:eH,dimLevel:n}),ot()", "overlayScreen:eH,dimLevel:n}),studioHighlightRooms(t),studioHighlightOpening(t),studioReviewItems(t),studioGaps(t),ot()")
    start = js.index("const f4=location.hash.slice(1);")
    end = js.index('ye("#schemeBtn").onclick', start)
    js = js[:start] + _START + js[end:]
    after = after.replace('id="stage" data-view="2d"', 'id="stage" data-view="split"')
    after = after.replace(
        '<button data-cam="fp">',
        '<button data-cam="top"><svg class="i" viewBox="0 0 24 24">'
        '<path d="M3 3h18v18H3zM3 12h11M14 3v18"/></svg>正俯视</button>'
        '<button data-cam="fp">', 1)
    after = after.replace(
        '<button class="iconbtn" id="lightBtn"',
        '<button class="btn glass" id="studioAutoFade" aria-pressed="true" '
        'title="自动淡化挡住家具的墙。按住 Option 或 Alt 可优先选前面的墙、门窗。">'
        '<svg class="i" viewBox="0 0 24 24"><path d="M3 6h11v14H3z" stroke-dasharray="3 2"/>'
        '<path d="M10 4h11v14h-4M10 4v2"/></svg>自动透墙</button>'
        '<button class="iconbtn" id="lightBtn"', 1)
    if debug:
        js = js.replace('window.__designer={', 'window.__designer={studioPick3D,')
        js = js.replace('location.search.includes("debug")&&(window.__designer=', 'true&&(window.__designer=')
    return before + _MODULE + js + "</script>" + after
