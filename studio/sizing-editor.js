// The session owns a stable baseline. Only the Apply path enters Le(), the
// editor's history/auto-save transaction. Repeated previews never accumulate.
let studioSession=null;
function studioModel() {
  return {plan:k.plan,geo:k.geo,rooms:k.rooms};
}
function studioSwap(model) {
  J.floors[J.cur].plan=k.plan=model.plan;
  k.geo=model.geo;
  k.rooms=model.rooms;
  O4=qw();
}
// Only fit the plan. The 3D camera stays where the user left it.
function studioFrame() {
  requestAnimationFrame(()=>{
    jS();
    Ni();
    Re.base=Re.s;
    ct();
  });
}
function studioShowPreview(model) {
  studioSwap(model);
  // The native change event invalidates both the plan and 3D meshes.
  oc(); // The native status bar otherwise updates only on commit.
  Nt("change");
  studioFrame();
}
function studioGuardLocks() {
  if (!k.plan.studioLocks?.length || wi<0) return false;
  try {
    Ha();
    studioCheckLocks(k.plan.studioLocks,k.rooms);
    return false;
  } catch(error) {
    Xw(ts[wi],J.cur);
    Te(error.message);
    return true;
  }
}
function studioWallLength(wall,value) {
  if (k.plan.phase!=="original" || ot()) return false;
  const w=k.geo.walls.get(wall.id);
  if (!w || !gu(wall) || (w.a.x!==w.b.x && w.a.y!==w.b.y)) return false;
  try {
    const model=studioSizingSolve(studioModel(),{
      mode:"wall",wallId:wall.id,width:value,depth:value,
      locks:(k.plan.studioLocks||[]).map(room=>room.id)
    });
    studioSwap(model);
    Le();
  } catch(error) {
    const input=document.getElementById("wLen");
    if (input) input.value=Math.round(w.len);
    Te(error.message);
  }
  return true;
}
function studioHighlightRooms(ctx) {
  if (!studioSession) return;
  ctx.save();
  ctx.setTransform(s1*Re.s,0,0,s1*Re.s,s1*Re.ox,s1*Re.oy);
  for (const room of k.rooms.regions) {
    const id=studioRoomInfo(room).id;
    const target=studioSession.target===id;
    if (!target && !studioSession.locks?.includes(id)) continue;
    ctx.fillStyle=target?"rgba(6,177,145,.20)":"rgba(65,114,219,.13)";
    for (const rect of room.rects) ctx.fillRect(rect.x,rect.y,rect.w,rect.h);
  }
  ctx.restore();
}
function studioTrial(request) {
  if (!studioSession) throw Error("请重新打开尺寸面板。");
  return studioSizingSolve(studioSession.base,request);
}
window.studioSizing={
  start(){
    if (studioSession) throw Error("请先结束当前尺寸调整。");
    if (!k.geo.active.length) throw Error("请先导入或绘制墙体。");
    if (ot()) throw Error("当前仅支持单层方案。请分别导入每层户型图。");
    if (k.plan.phase!=="original") throw Error("请先切换到原始结构阶段。");
    if (!k.saved) au(true);
    if (k.view!=="split" && L0) {
      k.view=A2.dataset.view="split";
      document.querySelectorAll("#viewSeg button").forEach(b=>b.classList.toggle("on",b.dataset.view==="split"));
      qT();
    }
    q0("select");
    const base=studioModel();
    const room=k.sel.kind==="room" && k.rooms.regions.find(r=>r.labels.some(l=>l.id===k.sel.id));
    const selected=room?studioRoomInfo(room).id:null;
    studioSession={base,target:selected,locks:(k.plan.studioLocks||[]).map(l=>l.id)};
    studioFrame();
    return studioSizingState(base,selected);
  },
  calc(request){return studioTrial(request).state;},
  preview(request){
    const next=studioTrial(request);
    this.mark(request);
    studioShowPreview(next);
    return next.state;
  },
  mark(request){
    if (!studioSession) return;
    studioSession.target=request.mode==="room"?request.roomId:null;
    studioSession.locks=request.locks;
    ct();
  },
  reset(){
    if (studioSession && k.plan!==studioSession.base.plan) studioShowPreview(studioSession.base);
  },
  apply(request){
    const next=studioTrial(request);
    studioSession=null;
    studioSwap(next);
    Le();
    studioFrame();
    Te("尺寸与房间锁定已应用，可撤销");
    return next.state;
  },
  cancel(){
    this.reset();
    studioSession=null;
    Nt("select");
    studioFrame();
  }
};
// Do not allow a second editor action on a disposable preview. Camera orbit
// remains enabled. Form keys and Escape are handled by the panel itself.
document.addEventListener("keydown",event=>{
  if (studioSession) event.stopPropagation();
});
for (const event of ["pointerdown","dblclick","contextmenu","drop"]) {
  document.addEventListener(event,e=>{
    if (studioSession && e.target.closest("#pane2d")) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },true);
}
