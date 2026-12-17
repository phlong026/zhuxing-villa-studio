// 复用上游选择状态和命令，避免同步第二份平面数据。
document.addEventListener("DOMContentLoaded", () => {
  const $ = selector => document.querySelector(selector);
  const tools = $("#toolSeg");
  const nativeOpening = tools.querySelector('[data-tool="opening"]');
  function control(id, title, drawing, action) {
    const btn = document.createElement("button");
    btn.id = id;
    btn.type = "button";
    btn.innerHTML = '<svg class="i" viewBox="0 0 24 24">' + drawing + '</svg>' + title;
    btn.onclick = action;
    return btn;
  }
  const insert = kind => {
    const choice = $('#leftPanel [data-op="'+kind+'"]');
    if (choice) choice.click();
  };
  const door = control("addDoor","加门",'<path d="M4 20V5h2a14 14 0 0 1 14 14H4"/>',()=>insert("door"));
  const win = control("addWindow","加窗",'<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M12 4v16M3 12h18"/>',()=>insert("window"));
  nativeOpening.after(door,win);
  const compare = control("compare","对照底图",'<path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/>',()=>{
    $("#ulVis")?.click();
    sync();
  });
  compare.className="btn";
  $("#undoBtn").before(compare);
  const more = control("studioTools","更多构件",'<path d="M4 5h16M4 12h16M4 19h16"/><circle cx="9" cy="5" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="19" r="2"/>',()=>{
    const visible = document.body.classList.toggle("show-tools");
    more.classList.toggle("on",visible);
    more.setAttribute("aria-expanded",visible);
    window.dispatchEvent(new Event("resize"));
  });
  more.className="btn";
  tools.after(more);
  // 仅在上游重绘工具区时同步状态，避免拖动时查询或重建场景。
  function sync() {
    const active = $("#leftPanel [data-op].on")?.dataset.op;
    door.classList.toggle("on", active==="door");
    win.classList.toggle("on", active==="window");
    compare.disabled = !$("#ulVis");
    compare.classList.toggle("on",!!$("#ulVis")?.checked);
    compare.setAttribute("aria-pressed",!!$("#ulVis")?.checked);
  }
  new MutationObserver(sync).observe($("#leftPanel"),{childList:true,subtree:true});
  $("#leftPanel").addEventListener("change",sync);
  sync();
  $("#pane2d").insertAdjacentHTML("beforeend",'<div class="plan-tag"><strong>2D</strong> 平面编辑</div>');
  const gapBtn=document.createElement("button");
  gapBtn.id="gapBtn";
  gapBtn.title="点击标出只有一端连接的墙。请对照底图确认是否漏墙，独立隔断可忽略。";
  gapBtn.hidden=true;
  gapBtn.setAttribute("aria-pressed","false");
  gapBtn.onclick=()=>{
    gapBtn.setAttribute("aria-pressed", String(gapBtn.getAttribute("aria-pressed")!=="true"));
    document.dispatchEvent(new Event("studio-refresh"));
  };
  $("#pane2d").append(gapBtn);
  $("#pane3d").insertAdjacentHTML("beforeend",'<div class="model-tag"><i></i> 3D 联动</div>');
  $("#toolSeg [data-tool=demolish]").lastChild.textContent="删墙";
  $("#lookBtn").textContent="风格";
  $("#lightBtn").textContent="光照";
  $("#lightBtn").classList.replace("iconbtn","btn");
  $("#lightBtn").classList.add("glass");
  const hint = document.createElement("span");
  hint.id = "editHint";
  hint.textContent = "拖墙或沿墙移动门窗 · 选中后可改尺寸 · Esc 结束绘制";
  $("#stSave").before(hint);
  document.querySelector('[data-act="exportJson"]').textContent="备份方案 (.json)";
  document.querySelector('[data-act="importJson"]').textContent="打开方案备份…";
});
