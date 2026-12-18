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
  const planTab = () => $('#leftPanel [data-tab="plan"]:not(.on)')?.click();
  const insert = kind => {
    planTab();
    const choice = $('#leftPanel [data-op="'+kind+'"]');
    if (choice) choice.click();
  };
  const door = control("addDoor","加门",'<path d="M4 20V5h2a14 14 0 0 1 14 14H4"/>',()=>insert("door"));
  const win = control("addWindow","加窗",'<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M12 4v16M3 12h18"/>',()=>insert("window"));
  nativeOpening.after(door,win);
  const compare = control("compare","对照底图",'<path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/>',()=>{
    if ($("#stage").dataset.view==="3d") $('#viewSeg [data-view="split"]').click();
    planTab();
    $("#ulVis")?.click();
    sync();
  });
  compare.className="btn";
  compare.setAttribute("aria-controls","reviewLegend");
  $("#undoBtn").before(compare);
  const pane = $("#pane2d");
  pane.insertAdjacentHTML("beforeend",`
    <div id="reviewLegend" role="group" aria-label="底图对照" hidden>
      <div class="review-colors">
        <span class="r-wall">墙线</span><span class="r-door">门</span>
        <span class="r-window">窗</span><span class="r-hole">待核洞</span>
      </div>
      <div class="review-options">
        <label>底图<input id="reviewOpacity" type="range" min="0.15" max="1" step="0.05" value="0.8" aria-label="底图透明度"></label>
        <label><input type="checkbox" id="reviewRooms">房名</label>
        <label class="review-items"><input type="checkbox" id="reviewItems" checked>构件</label>
        <button id="reviewOriginal" type="button" aria-label="按住查看原图">按住看原图</button>
      </div>
    </div>`);
  const peek = $("#reviewOriginal");
  const refresh = () => document.dispatchEvent(new Event("studio-refresh"));
  const setPeek = on => {
    if ((peek.dataset.peek==="true")===on) return;
    peek.dataset.peek=String(on);
    refresh();
  };
  peek.onpointerdown=e=>{
    if (e.button!==0) return;
    peek.setPointerCapture(e.pointerId);
    setPeek(true);
  };
  peek.onlostpointercapture=peek.onpointercancel=peek.onpointerup=peek.onblur=()=>setPeek(false);
  window.addEventListener("blur",()=>setPeek(false));
  peek.onkeydown=peek.onkeyup=e=>{
    if (e.key===" "||e.key==="Enter") {
      e.preventDefault();
      e.stopPropagation();
      setPeek(e.type==="keydown");
    }
  };
  $("#reviewOpacity").oninput=refresh;
  $("#reviewRooms").onchange=refresh;
  $("#reviewItems").onchange=refresh;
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
    // The furniture library replaces the plan tab, including its underlay checkbox.
    const visibility = $("#ulVis");
    if (visibility || $("#leftPanel [data-tab=plan].on")) compare.disabled = !visibility;
    const reviewing = visibility ? visibility.checked : !compare.disabled && compare.classList.contains("on");
    compare.classList.toggle("on",reviewing);
    compare.setAttribute("aria-pressed",reviewing);
    pane.classList.toggle("reviewing",reviewing);
    $("#reviewLegend").hidden=!reviewing;
    if (!reviewing) setPeek(false);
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
  $("#pane3d").insertAdjacentHTML("beforeend",'<div class="model-tag"><i></i> 3D 联动 · 点选构件可编辑</div>');
  $("#toolSeg [data-tool=demolish]").lastChild.textContent="删墙";
  $("#lookBtn").textContent="风格";
  $("#lightBtn").textContent="光照";
  $("#lightBtn").classList.replace("iconbtn","btn");
  $("#lightBtn").classList.add("glass");
  const hint = document.createElement("span");
  hint.id = "editHint";
  hint.textContent = "两侧均可选中和拖动 · 拖蓝点改尺寸 · Esc 取消";
  $("#stSave").before(hint);
  document.querySelector('[data-exp="3d"]').textContent="3D 画面（完整墙体）";
  document.querySelector('[data-act="exportJson"]').textContent="备份方案 (.json)";
  document.querySelector('[data-act="importJson"]').textContent="打开方案备份…";
});
