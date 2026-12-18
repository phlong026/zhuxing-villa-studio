const $ = id => document.getElementById(id);
const all = selector => document.querySelectorAll(selector);
const initial = {width:21040, depth:11240, garage:6800, heights:[3300,3000,3000], slab:150,
  study:false, stairStart:"right", lockVoid:false, roomDelta:0};
const historyModel = villaHistory(initial);
const fieldDefs = {
  width: ["size","总面宽",20440,22840,20],
  depth: ["size","主楼进深",10840,12440,20],
  garage:["size","车库轴距",6200,7400,20],
  slab:["slabField","统一板厚",100,240,5],
  roomDelta:["rooms","茶室净深",4020,5220,20]
};
let precise = false;
let index = 1, mode = "explode", focus = "", spec, zoom = 1, pan = [0,0], drag;
let toastTimer, renderFrame, ready = false, pendingReset = true;
const frame = $("engine");
function tell(message) {
  clearTimeout(toastTimer);
  $("notice").textContent = message;
  $("notice").hidden = false;
  toastTimer = setTimeout(() => $("notice").hidden = true, 3600);
}
function selectButtons(name, value) {
  for (const button of all(`button[data-${name}]`)) {
    button.setAttribute("aria-pressed", String(button.dataset[name] === String(value)));
  }
}
function render3D(reset = false) {
  pendingReset ||= reset;
  if (!ready || renderFrame) return;
  $("status").textContent = "更新三维…";
  renderFrame = requestAnimationFrame(() => {
    renderFrame = 0;
    const engine = frame.contentWindow;
    try {
      if (precise) {
        engine.villaQuick(null);
        engine.villaRender(spec, index, mode, focus, pendingReset);
      } else {
        engine.villaQuick(villaSolids(spec,index,mode,focus), spec, index, mode, focus, pendingReset);
      }
      if (engine.villaError) throw new Error(engine.villaError);
      pendingReset = false;
      $("loading").hidden = true;
      $("status").textContent = "平面与三维已同步";
    } catch (error) {
      console.error(error);
      sceneError();
    }
  });
}
function sceneError() {
  $("loading").hidden = false;
  $("loading").textContent = "三维启动失败，请使用开启硬件加速的 Chrome 或 Edge 打开。平面可继续改尺。";
  $("status").textContent = "仅更新平面";
}
function start3D() {
  const began = performance.now();
  frame.srcdoc = nativeEditor;
  const timer = setInterval(() => {
    const engine = frame.contentWindow;
    if (engine.villaError || performance.now() - began > 45000) {
      clearInterval(timer);
      console.error(engine.villaError || "三维初始化超时");
      sceneError();
    } else if (engine.villaRender && engine.villaQuick) {
      clearInterval(timer);
      engine.villaSelectFloor = floor => {
        if (index !== floor && !focus && !precise) switchFloor(floor,"",mode === "cut");
      };
      ready = true;
      render3D(true);
    }
  }, 70);
}

// The same HouseSpec goes to the SVG, the editor and the floor schedule.
function drawPlan() {
  $("plan").innerHTML = villaPlanSVG(spec, index, historyModel.current);
  adjustPlan();
}
function adjustPlan() {
  const svg = $("plan").firstElementChild;
  if (!svg) return;
  const box = $("plan").getBoundingClientRect();
  pan = pan.map((v,i) => {
    const edge = (i ? box.height : box.width)*(zoom-1)/2;
    return Math.min(edge, Math.max(-edge,v));
  });
  svg.style.transform = `translate(${pan[0]}px,${pan[1]}px) scale(${zoom})`;
  $("plan").dataset.zoom = String(zoom > 1);
  $("minus").disabled = zoom <= 1;
  $("plus").disabled = zoom >= 4;
}
function scalePlan(amount) {
  zoom = Math.min(4, Math.max(1, amount));
  adjustPlan();
}
$("plus").onclick = () => scalePlan(zoom*1.35);
$("minus").onclick = () => scalePlan(zoom/1.35);
$("fit").onclick = () => scalePlan(1);
$("plan").addEventListener("wheel", e => {
  e.preventDefault();
  scalePlan(zoom * (e.deltaY > 0 ? 0.88 : 1.14));
}, {passive:false});

function view(reset = true) {
  selectButtons("precise", precise);
  selectButtons("floor", index);
  selectButtons("mode", focus ? "" : mode);
  selectButtons("focus", focus);
  for (const row of all(".level[data-row]")) row.classList.toggle("active", +row.dataset.row === index);
  const floor = spec.floors[index].name;
  const labels = {all:"整栋 · "+floor+"平面", explode:"分层 · "+floor+"平面", cut:floor+"及以下", one:floor+" · 单层"};
  $("viewLabel").textContent = focus === "stair" ? (index === 2 ? "二至三层" : "一至二层")+" · 楼梯井剖切"
    : focus === "atrium" ? "二层 · " + (historyModel.current.study ? "书房楼板" : "客厅挑空") : labels[mode];
  $("orbitHint").textContent = (precise || focus ? "" : "点模型切楼层 · ") + "拖动旋转 · 滚轮缩放 · 右键平移";
  drawPlan();
  render3D(reset);
}
function switchFloor(next, nextFocus = "", reset = true) {
  if (next !== index) {
    zoom = 1;
    pan = [0,0];
  }
  index = next;
  focus = nextFocus;
  view(reset);
}
function locate(zone) {
  switchFloor(zone === "atrium" ? 1 : index, zone);
}

for (const i of [2,1,0]) {
  const floor = source.floors[i].name;
  $("schedule").insertAdjacentHTML("beforeend", `
    <div class="level" data-row="${i}"><button data-floor="${i}">${i+1}F · ${floor}</button>
    <span id="level${i}"></span>
    <input type="number" aria-label="${floor}净高" title="${floor}净高 2800 至 3900 mm" id="height${i}" min="2800" max="3900" step="1">
    <span id="holes${i}"></span></div>`);
  $("height"+i).onchange = e => {
    const heights = [...historyModel.current.heights];
    heights[i] = e.target.valueAsNumber;
    change({heights});
  };
}
for (const [key, [parent,label,min,max,step]] of Object.entries(fieldDefs)) {
  $(parent).insertAdjacentHTML("beforeend", `
    <div class="field"><label for="${key}">${label}</label>
    <input type="range" aria-label="拖动调整${label}" min="${min}" max="${max}" step="${step}" id="range-${key}">
    <input type="number" min="${min}" max="${max}" step="1" title="${min} 至 ${max} mm" id="${key}"></div>`);
  $(key).onchange = e => dimension(key, e.target.valueAsNumber, true);
  const slider = $("range-"+key);
  slider.oninput = () => dimension(key, slider.valueAsNumber, false);
  slider.onchange = finishEdit;
  slider.onblur = finishEdit;
}
function dimension(key, value, done) {
  const patch = {[key]:key === "roomDelta" ? value-4620 : value};
  if (historyModel.current.lockVoid) {
    if (key === "width") patch.garage = value - 14240;
    if (key === "garage") patch.width = value + 14240;
  }
  if (key === "roomDelta" && (index !== 2 || focus)) switchFloor(2);
  change(patch, done);
}
function updateHistory() {
  $("undo").disabled = !historyModel.canUndo;
  $("redo").disabled = !historyModel.canRedo;
}
function finishEdit() {
  historyModel.finish();
  updateHistory();
}
function change(patch, done = true) {
  const next = {...historyModel.current,...patch};
  try {
    spec = villaBuild(source, next);
    historyModel.preview(next);
    if (done) finishEdit();
  } catch (error) {
    tell(error.message);
  }
  showSettings();
  view(false);
}
function restore(action) {
  historyModel[action]();
  spec = villaBuild(source, historyModel.current);
  showSettings();
  view(false);
}
function showSettings() {
  const state = historyModel.current, metrics = villaMetrics(spec);
  $("range-width").max = $("width").max = state.lockVoid ? 21640 : 22840;
  for (const key of Object.keys(fieldDefs)) {
    const value = key === "roomDelta" ? state.roomDelta+4620 : state[key];
    $(key).value = $("range-"+key).value = value;
  }
  $("depth").disabled = $("range-depth").disabled = state.lockVoid;
  $("width").title = `20440 至 ${$("width").max} mm`;
  $("lock").checked = state.lockVoid;
  $("lockLine").hidden = state.study;
  selectButtons("study", state.study);
  selectButtons("start", state.stairStart);
  $("zone").textContent = state.study ? "看书房" : "看挑空";
  $("opening").textContent = state.study ? "补齐二层楼板，栏板改为带门隔墙。保留楼梯井和电梯井。"
    : `挑空 ${metrics.atrium.toFixed(2)} m² · ${state.lockVoid ? "面宽与车库等量联动，进深固定" : "随面宽、进深和车库轴距调整"}`;
  $("rises").innerHTML = metrics.stairs.map((s,i) =>
    `<div><strong>${i+1} → ${i+2} 层</strong>　${s.span} mm · ${s.steps} 级<br>级高 ${+s.rise.toFixed(1)} mm · 最小踏面 ${+s.tread.toFixed(1)} mm</div>`).join("");
  $("media").textContent = `影音室净深 ${state.depth - 5220 - state.roomDelta} mm · 仅移动三层隔墙`;
  $("extent").textContent = `面宽 ${state.width} × 主楼进深 ${state.depth} mm · 板厚 ${state.slab} mm`;
  $("top").textContent = `三层顶标高 +${(metrics.top/1000).toFixed(3)} m`;
  for (const i of [0,1,2]) {
    $("height"+i).value = state.heights[i];
    $("level"+i).textContent = (i ? "+" : "±") + (metrics.levels[i]/1000).toFixed(3);
    $("holes"+i).textContent = metrics.holes[i].toFixed(2)+" m²";
  }
  updateHistory();
}

$("plan").onpointerdown = e => {
  if (e.button !== 0 || drag) return;
  const grip = e.target.closest("[data-grip]")?.dataset.grip;
  if (grip === "depth" && historyModel.current.lockVoid) return tell("原挑空已锁定，请先解锁再改进深");
  const zone = e.target.closest("[data-zone]")?.dataset.zone;
  if (!grip && !zone && zoom === 1) return;
  const matrix = $("plan").firstElementChild.getScreenCTM().inverse();
  drag = {id:e.pointerId, grip, zone, x:e.clientX, y:e.clientY, matrix, pan,
    start:historyModel.current[grip], moved:false};
  $("plan").setPointerCapture(e.pointerId);
  e.preventDefault();
};
$("plan").onpointermove = e => {
  if (drag?.id !== e.pointerId) return;
  const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
  if (!drag.moved && Math.hypot(dx,dy) < 3) return;
  drag.moved = true;
  const key = drag.grip;
  if (!key) {
    pan = [drag.pan[0]+dx, drag.pan[1]+dy];
    return adjustPlan();
  }
  const delta = key === "width" ? dx*drag.matrix.a : dy*drag.matrix.d;
  const value = Math.max(+$(key).min, Math.min(+$(key).max, drag.start + Math.round(delta/10)*10));
  if (value !== historyModel.current[key]) dimension(key, value, false);
};
$("plan").onpointerup = e => {
  if (drag?.id !== e.pointerId) return;
  if (!drag.moved && drag.zone) locate(drag.zone);
  drag = null;
  finishEdit();
};
$("plan").onlostpointercapture = $("plan").onpointercancel = () => {
  if (drag) { drag = null; restore("cancel"); }
};
for (const button of all("[data-precise]")) button.onclick = () => {
  precise = button.dataset.precise === "true";
  view(true);
};
for (const button of all("[data-floor]")) button.onclick = () => switchFloor(+button.dataset.floor);
for (const button of all("[data-mode]")) button.onclick = () => {
  mode = button.dataset.mode;
  focus = "";
  view();
};
for (const button of all("[data-focus]")) button.onclick = () => locate(button.dataset.focus);
for (const button of all("[data-study]")) button.onclick = () => {
  const study = button.dataset.study === "true";
  if (study !== historyModel.current.study) change({study,lockVoid:false});
  switchFloor(1,"atrium");
};
for (const button of all("[data-start]")) button.onclick = () => {
  change({stairStart:button.dataset.start});
  locate("stair");
};
$("lock").onchange = e => change({lockVoid:e.target.checked});
$("reframe").onclick = () => { focus = ""; view(); };
$("third").onclick = () => { mode = "one"; switchFloor(2); };
for (const button of all("[data-expand]")) button.onclick = () => {
  const main = document.querySelector("main");
  if (main.dataset.expanded) delete main.dataset.expanded;
  else main.dataset.expanded = button.dataset.expand;
  requestAnimationFrame(() => { adjustPlan(); render3D(true); });
};
$("undo").onclick = () => restore("undo");
$("redo").onclick = () => restore("redo");
$("reset").onclick = () => {
  change(initial);
  mode = "explode";
  scalePlan(1);
  switchFloor(1);
};
document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    if (drag) { drag = null; restore("cancel"); }
    else if (e.target.type === "number") { showSettings(); e.target.blur(); }
    else if (document.querySelector("main").dataset.expanded) {
      document.querySelector("main [data-expand]").click();
    } else $("reframe").click();
  }
  if (e.target.type === "number") {
    if (e.key === "Enter") e.target.blur();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    $(e.shiftKey ? "redo" : "undo").click();
  }
});
$("save").onclick = () => {
  const project = {format:"villa-3f-v1", settings:historyModel.current, spec};
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(project,null,2)], {type:"application/json"}));
  a.download = `三层乡墅-${project.settings.width}×${project.settings.depth}-${project.settings.study?"书房":"挑空"}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 15000);
};
$("load").onclick = () => $("file").click();
$("file").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = "";
  try {
    if (file.size > 1024*1024) throw new Error("方案文件过大");
    const saved = JSON.parse(await file.text());
    if (saved?.format !== "villa-3f-v1" || !saved.settings) throw new Error("格式不符");
    // Never evaluate imported geometry. Only restore the validated template dimensions.
    const state = Object.fromEntries(Object.keys(initial).map(key => [key,saved.settings[key]]));
    villaBuild(source, state);
    change(state);
    switchFloor(1);
    tell("已打开整栋方案，可撤销本次载入");
  } catch (error) {
    tell("无法载入，请使用本工作台保存的三层方案。"+error.message);
  }
};
spec = villaBuild(source, initial);
showSettings();
view();
start3D();
