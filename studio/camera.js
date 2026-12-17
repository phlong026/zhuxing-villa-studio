// Keep the top view independent of the drawing and of the color-plan style.
let studioTop=false, studioManual=false;

// A preset fits the destination pane once its width transition has finished.
// Do not reframe edits, user-defined orbits, or a walk through the model.
function studioLayoutReady() {
  if (Hs.getAnimations().some(animation=>animation.transitionProperty)) {
    requestAnimationFrame(studioLayoutReady);
    return;
  }
  k.transitioning=false;
  if (studioManual || studioSession || he.active || ot() || k.view==="2d") return;
  R3();
  Vo(jo());
}

function studioSyncCamera() {
  const active=he.active?"fp":(studioTop||Tn()?"top":"bird");
  for (const button of document.querySelectorAll("#camSeg button")) {
    const on=button.dataset.cam===active;
    button.classList.toggle("on",on);
    button.setAttribute("aria-pressed",String(on));
  }
}

function studioSetCamera(mode) {
  if (!L0 || tc() || k.transitioning) return;
  if (mode==="fp") return Vp();
  if (he.active) _o(true);
  // Color plans flatten the walls and only support a vertical camera.
  if (Tn() && mode==="bird") {
    if (studioSession) return Te("彩平图固定为正俯视，请先结束尺寸预览再切换到鸟瞰。");
    gh({style:"real"});
    Te("已退出彩平图，恢复写实鸟瞰。");
  }
  // Discard residual drag momentum before applying an explicit preset.
  const damping=zt.enableDamping;
  zt.enableDamping=false;
  zt.update();
  zt.enableDamping=damping;
  studioManual=false;
  studioTop=mode==="top" && !Tn();
  Il();
  Vo(jo());
  Va();
  studioSyncCamera();
}

function studioBindCamera() {
  for (const button of document.querySelectorAll("#camSeg button"))
    button.onclick=()=>studioSetCamera(button.dataset.cam);
  ye("#camReset").onclick=()=>studioSetCamera("bird");
  w0("commit",studioSyncCamera);
  studioSyncCamera();
}

// Fit all eight bounding-box corners to the actual viewport. OrbitControls
// measures its polar angle down from the vertical, not up from the ground.
function studioCamera(bounds) {
  const {lo,hi}=lS(), target=Ll();
  target.y=(lo+hi)/2;
  const p=(90-38)*Math.PI/180, t=-35*Math.PI/180;
  // Use the final orbit FOV even when leaving the walk camera mid-transition.
  const slope=Math.tan(45*Math.PI/360);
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
  zt.maxDistance=zt.studioMaxDistance=Math.max(70,r*1.2);
  return {target,r,p,t};
}
