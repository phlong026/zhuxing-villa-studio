// 尺寸面板保留打开时的数值。所有试算均从同一个基准方案开始。
document.addEventListener("DOMContentLoaded", () => {
  const el = id => document.getElementById(id);
  let api;
  el("studioTools").insertAdjacentHTML("beforebegin", `
    <button class="btn" type="button" id="sizingBtn" aria-controls="sizingPanel" aria-expanded="false">
      <svg class="i" viewBox="0 0 24 24"><path d="M3 7V3h18v4M3 17v4h18v-4M3 12h18M7 8l-4 4 4 4m10-8 4 4-4 4"/></svg>尺寸联动
    </button>`);
  el("stage").insertAdjacentHTML("afterend", `
    <section id="sizingPanel" hidden aria-label="尺寸联动">
      <div class="sz-head">
        <strong>尺寸联动</strong><span id="sizeLive" role="status"></span>
        <button id="sizeClose" type="button" title="取消并关闭 (Esc)" aria-label="关闭尺寸面板">×</button>
      </div>
      <div id="sizeBody">
        <div class="sz-switch">
          <button id="sizeBuilding" type="button">整栋尺寸</button>
          <button id="sizeRoom" type="button">单个开间</button>
        </div>
        <select id="sizeRoomId" aria-label="选择房间"></select>
        <div class="sz-pair">
          <label><span id="sizeX">面宽</span><span class="sz-number"><input id="sizeWidth" type="number" inputmode="decimal" min="0.5" step="any" required><span>mm</span></span></label>
          <label><span id="sizeY">进深</span><span class="sz-number"><input id="sizeDepth" type="number" inputmode="decimal" min="0.5" step="any" required><span>mm</span></span></label>
          <select id="sizeFixedX" aria-label="横向固定边"><option value="left">固定左侧</option><option value="right">固定右侧</option></select>
          <select id="sizeFixedY" aria-label="纵向固定边"><option value="top">固定上侧</option><option value="bottom">固定下侧</option></select>
        </div>
        <label id="sizeKeepLine"><input type="checkbox" id="sizeKeepOuter">保持整栋面宽与进深</label>
        <p class="sz-note" id="sizeRule"></p>
        <div id="sizeLockGroup">
          <div class="sz-heading"><strong>锁定房间尺寸</strong><span id="sizeLockCount"></span></div>
          <div id="sizeLocks" role="group" aria-label="锁定房间尺寸"></div>
          <p class="sz-note">勾选后净宽和进深不变，可随相邻墙体平移。</p>
        </div>
        <div id="sizeSummary">
          <div class="sz-heading"><strong>联动结果</strong><span>当前 → 调整后</span></div>
          <div id="sizeRows"></div>
          <p id="sizeChanges"></p>
        </div>
      </div>
      <div class="sz-actions">
        <p id="sizeError" role="alert" hidden></p>
        <div><button type="button" id="sizeCancel">取消</button>
          <button type="button" id="sizePreview">预览</button>
          <button type="button" id="sizeApply">应用</button></div>
      </div>
    </section>`);

  const button = el("sizingBtn"), panel = el("sizingPanel");
  const width = el("sizeWidth"), depth = el("sizeDepth"), picker = el("sizeRoomId");
  const keep = el("sizeKeepOuter"), preview = el("sizePreview"), apply = el("sizeApply");
  const activeRoom = state => state.rooms.find(room => room.id === picker.value);
  const currentSize = () => mode === "room" ? activeRoom(base) : base;
  const millimetres = n => Number(n.toFixed(3));
  let base, mode, lockInputs, disabledTools, timer, showing;

  function setOpen(open) {
    if (open) disabledTools = [...button.parentElement.children].filter(t => t !== button && !t.inert);
    for (const control of disabledTools) control.inert = open;
    document.body.classList.toggle("studio-sizing", open);
    button.setAttribute("aria-expanded", String(open));
    panel.hidden = !open;
    window.dispatchEvent(new Event("resize"));
  }

  function message(text = "") {
    el("sizeError").textContent = text;
    el("sizeError").hidden = !text;
  }

  function request() {
    // Keep unedited, fractional dimensions from earlier proportional adjustments.
    const read = (input, original) => Number(input.value) === millimetres(original)
      ? original : Number(input.value);
    const current = currentSize();
    return {
      mode, roomId: picker.value, width: read(width,current.width), depth: read(depth,current.depth),
      fixedX: el("sizeFixedX").value, fixedY: el("sizeFixedY").value,
      keepOuter: mode === "room" && keep.checked,
      locks: lockInputs.filter(box => box.checked).map(box => box.value)
    };
  }

  function summary(next) {
    const rows = el("sizeRows");
    rows.replaceChildren();
    function row(label, start, end, unit = "mm") {
      const format = n => unit === "㎡" ? n.toFixed(2) : String(millimetres(n));
      const line = document.createElement("div");
      const a = document.createElement("span"), b = document.createElement("b");
      a.textContent = label;
      b.textContent = (format(start) === format(end) ? "" : format(start) + " → ") + format(end) + " " + unit;
      line.append(a, b);
      rows.append(line);
    }
    row("整栋面宽", base.width, next.width);
    row("整栋进深", base.depth, next.depth);
    row("套内面积", base.area, next.area, "㎡");
    if (mode === "room") {
      const before = activeRoom(base), after = activeRoom(next);
      row("开间净宽", before.width, after.width);
      row("净进深", before.depth, after.depth);
      row("房间面积", before.area, after.area, "㎡");
    }
    el("sizeChanges").textContent = next === base ? "输入尺寸后，平面和三维同步预览。" :
      `变动　${next.changedWalls} 段墙 · ${next.changedOpenings} 处洞口 · ${next.changedRooms} 个区域`;
  }

  function resetPreview() {
    if (showing) api.reset();
    showing = false;
    preview.textContent = "预览";
    el("sizeLive").textContent = "当前方案";
  }

  function conflict(error) {
    resetPreview();
    message(error.message);
    preview.disabled = apply.disabled = true;
    el("sizeSummary").hidden = true;
  }

  function refresh() {
    clearTimeout(timer);
    timer = null;
    const input = request();
    api.mark?.(input);
    const current = currentSize();
    const locked = mode === "room" && input.locks.includes(picker.value);
    width.disabled = depth.disabled = keep.disabled = locked;
    el("sizeLockCount").textContent = `已锁 ${input.locks.length} 间`;
    el("sizeRule").textContent = locked ? "房间已锁定。取消下方勾选后可编辑。" :
      mode === "building" ? "按外墙外皮计算，差值由可变开间分摊。" :
      keep.checked ? "按净尺寸调整，其他可变开间补足差值。" : "按净尺寸调整，整栋外轮廓随之变化。";
    if (locked) {
      input.width = current.width;
      input.depth = current.depth;
      width.value = millimetres(current.width);
      depth.value = millimetres(current.depth);
    }
    message();
    el("sizeSummary").hidden = false;
    if (!["width","depth"].every(key => input[key] > 0 &&
        (input[key] === current[key] || Number.isInteger(input[key] * 2)))) {
      conflict(new Error("请填写大于 0 的尺寸，精确到 0.5 毫米。"));
      return;
    }
    const resized = input.width !== current.width || input.depth !== current.depth;
    const lockChanged = base.rooms.some(r => Boolean(r.locked) !== input.locks.includes(r.id));
    try {
      if (resized) {
        summary(api.preview(input));
        showing = true;
        preview.textContent = "看原方案";
        el("sizeLive").textContent = "实时预览";
      } else {
        resetPreview();
        summary(base);
        if (lockChanged) el("sizeChanges").textContent = "点击应用保存房间锁定设置。";
      }
      preview.disabled = !resized;
      apply.disabled = !resized && !lockChanged;
    } catch (error) {
      conflict(error);
    }
  }

  function choose(nextMode) {
    mode = nextMode;
    const single = mode === "room";
    el("sizeBuilding").setAttribute("aria-pressed", String(!single));
    el("sizeRoom").setAttribute("aria-pressed", String(single));
    picker.hidden = el("sizeKeepLine").hidden = !single;
    el("sizeX").textContent = single ? "开间净宽" : "整栋面宽";
    el("sizeY").textContent = single ? "净进深" : "整栋进深";
    const target = currentSize();
    width.value = millimetres(target.width);
    depth.value = millimetres(target.depth);
    refresh();
  }

  function populateRooms() {
    const locks = el("sizeLocks");
    picker.replaceChildren();
    locks.replaceChildren();
    lockInputs = base.rooms.map(room => {
      const label = document.createElement("label");
      const box = document.createElement("input"), name = document.createElement("span");
      const option = document.createElement("option");
      const text = `${room.name} · ${millimetres(room.width)} × ${millimetres(room.depth)} mm`;
      option.value = box.value = room.id;
      option.textContent = label.title = text;
      picker.append(option);
      box.type = "checkbox";
      box.checked = room.locked;
      box.onchange = refresh;
      name.textContent = room.name;
      label.append(box, name);
      locks.append(label);
      return box;
    });
    el("sizeRoom").disabled = el("sizeLockGroup").hidden = !base.rooms.length;
    picker.value = base.selected || base.rooms[0]?.id || "";
  }

  function close(commit) {
    clearTimeout(timer);
    try {
      if (commit) api.apply(request());
      else if (base) api.cancel();
    } catch (error) {
      conflict(error);
      return;
    }
    base = null;
    showing = false;
    setOpen(false);
    button.focus();
  }

  button.onclick = () => {
    if (!panel.hidden) return close(false);
    api = window.studioSizing;
    setOpen(true);
    try {
      base = api.start();
    } catch (error) {
      message(error.message);
      el("sizeBody").hidden = preview.disabled = apply.disabled = true;
      return;
    }
    el("sizeBody").hidden = false;
    el("sizeBody").scrollTop = 0;
    el("sizeFixedX").value = "left";
    el("sizeFixedY").value = "top";
    keep.checked = false;
    populateRooms();
    choose(base.selected && activeRoom(base) ? "room" : "building");
    if (!width.disabled) width.select();
  };
  el("sizeBuilding").onclick = () => choose("building");
  el("sizeRoom").onclick = picker.onchange = () => choose("room");
  el("sizeFixedX").onchange = el("sizeFixedY").onchange = keep.onchange = refresh;
  width.oninput = depth.oninput = () => {
    clearTimeout(timer);
    preview.disabled = apply.disabled = true;
    el("sizeLive").textContent = "更新中…";
    timer = setTimeout(refresh, 220);
  };
  width.onchange = depth.onchange = () => { if (timer) refresh(); };
  preview.onclick = () => showing ? resetPreview() : refresh();
  apply.onclick = () => close(true);
  el("sizeCancel").onclick = el("sizeClose").onclick = () => close(false);
  window.addEventListener("keydown", event => {
    if (panel.hidden) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      close(false);
    } else if (event.key === "Enter" && (event.target === width || event.target === depth)) {
      event.preventDefault();
      refresh();
    }
  }, true);
});
