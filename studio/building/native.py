"""Read-only three-dimensional viewer for the already adapted studio editor."""
from pathlib import Path

_MODULE = '<script type="module" crossorigin>'
_FRAME = """
<style>
body>:not(.app),.app>:not(main),.app>main>:not(#stage),
#stage>:not(#pane3d),#pane3d>:not(#c3d){display:none!important}
html,body,.app,.app>main,#stage,#pane3d,#c3d{
  display:block!important;position:absolute!important;inset:0!important;
  width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;
  margin:0!important;padding:0!important;border:0!important;overflow:hidden!important;
  opacity:1!important;pointer-events:auto!important;transition:none!important
}
#c3d{touch-action:none;cursor:grab}
#c3d:active{cursor:grabbing}
</style>
<script>
window.addEventListener("error",event=>{
  window.villaError=event.message||"原生三维场景加载失败";
});
</script>
"""


def preview_html(html: str) -> str:
    """Keep the native building engine and OrbitControls, skip all editor startup."""
    head, marker, body = html.partition(_MODULE)
    module, close, tail = body.partition("</script>")
    # editor.adapt already checks the upstream module hash. Match only its code
    # here, so a preset room name cannot be mistaken for a patch location.
    boot = "eW();uI();"
    gestures = "new ResizeObserver(R3).observe(Hs),R3(),uz(),requestAnimationFrame(IS)"
    if not close or module.count(boot) != 1 or module.count(gestures) != 1:
        raise ValueError("三维预览适配点已变更，请复核工作台模板。")
    # The fast preset keeps native textures, disables the full-size GTAO
    # compositor and selects DPR 1. Draws are now scheduled by the bridge.
    module = module.split(boot, 1)[0].replace(gestures, "R3()")
    module = module.replace("LU(p0)", 'Gi.level="fast",Gi.auto=!1')
    module = module.replace("i.shadow.mapSize.set(2048,2048)", "i.shadow.mapSize.set(1024,1024)")
    # Small furniture bevels account for most vertices at villa scale.
    module = module.replace("N3(),is=document", "N3(),Er.on=!1,is=document")
    # Upstream also reads preferences while declaring constants, before uI().
    storage = "const localStorage={getItem(){return null},setItem(){},removeItem(){}};\n"
    bridge = Path(__file__).with_name("native.js").read_text(encoding="utf-8")
    tail = tail.replace('id="stage" data-view="split"', 'id="stage" data-view="3d"', 1)
    # server.build appends studio's interactive toolbar after the editor markup.
    markup, toolbar, footer = tail.rpartition("<script>")
    if toolbar and "studioTools" in footer:
        tail = markup + "</body>\n</html>"
    return head + _FRAME + marker + storage + module + "\n" + bridge + close + tail
