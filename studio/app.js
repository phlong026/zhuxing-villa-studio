const el = id => document.getElementById(id);
const editor = el("editor");
const importer = el("importDialog");
const canvas = el("picture");
const ctx = canvas.getContext("2d");
const debug = location.search === "?debug";
const idle = "建议使用正视、清晰的直墙户型图";
let report, current, file, bitmap, rotation = 0, crop, start, task, busy = false;
let imageSerial = 0;
function problem(message = "") {
  el("problem").textContent = message;
  el("problem").hidden = !message;
}
function setBusy(value, hint = idle) {
  busy = value;
  importer.classList.toggle("busy", value);
  el("go").disabled = value || !bitmap;
  el("status").textContent = hint;
  el("go").textContent = value ? "处理中…" : "识别并生成";
}
async function request(path, data, signal) {
  const response = await fetch(path, data ? {
    method:"POST", headers:{"X-Studio":"1"}, body:data, signal
  } : {signal});
  if (!response.ok) throw new Error((await response.json()).error || "本机处理失败。");
  return response;
}
function explain(e) {
  if (e.name === "TimeoutError") return "处理时间过长，请裁出单层平面，再试一次。";
  if (e instanceof TypeError) return "无法连接本机服务，请确认工作台启动窗口仍在运行。";
  return e.message;
}

// 浏览器只记录最后一次识别使用的图纸和参数，编辑数据由上游按预设 ID 另存。
async function recent(operation, value) {
  const db = await new Promise((resolve,reject)=>{
    const req = indexedDB.open("villa-studio",1);
    req.onupgradeneeded = () => req.result.createObjectStore("recent");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise((resolve,reject)=>{
      const tx = db.transaction("recent", operation === "get" ? "readonly" : "readwrite");
      const store = tx.objectStore("recent");
      const req = operation === "put" ? store.put(value,"last") : store[operation]("last");
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
function showRecent(exists) {
  el("recent").hidden = el("forget").hidden = !exists;
}
// Check original text positions, not the names auto-assigned by the editor.
function checkRooms(labels, regions) {
  const missing = [], outside = [];
  const names = regions.map(()=>[]);
  for (const {name,at:[x,y]} of labels) {
    const index = regions.findIndex(region=>region.rects.some(r=>
      x>=r.x && x<r.x+r.w && y>=r.y && y<r.y+r.h));
    if (index>=0) names[index].push(name);
    else if (["庭院","露台","内院","前院","后院","花园","天井"].includes(name)) outside.push(name);
    else missing.push(name);
  }
  const shared = names.filter(group=>group.length>1).map(group=>group.join("、"));
  return {missing,shared,outside,unnamed:names.filter(group=>!group.length).length};
}
function scanPath(furniture) {
  if (furniture.disabled) return "家具识别已关闭";
  const vision = furniture.vision;
  if (!vision) return "仅图例匹配";
  if (vision.status==="covered") return "图例匹配充分，跳过增强";
  if (vision.status==="unavailable") return "本机模型未启动，已用图例匹配";
  if (vision.status==="failed") return "视觉增强失败，已用图例匹配";
  const mode = vision.status==="partial" ? "视觉增强部分完成" : "本机视觉增强";
  return mode+" · 补充 "+vision.added+" 件 · 校正 "+vision.adjusted+" 处朝向";
}
function info(showReport) {
  el("infoTitle").textContent = showReport ? "识别明细" : "操作指南";
  el("help").hidden = showReport;
  el("details").hidden = !showReport;
  el("redoImport").hidden = !showReport || !current;
  if (showReport) {
    const details = el("details");
    details.replaceChildren();
    function line(tag,text) {
      const item = document.createElement(tag);
      item.textContent = text;
      details.append(item);
    }
    line("h3","导入时的识别结果");
    line("p",report.walls+" 段墙体　"+report.doors+" 处门洞　"+report.windows+" 处窗洞"+(report.other ? "　"+report.other+" 处其他开口" : ""));
    const furniture = report.furniture;
    if (furniture?.disabled) line("p",scanPath(furniture));
    if (furniture && !furniture.disabled) {
      const counts = new Map();
      for (const item of furniture.objects) counts.set(item.name,(counts.get(item.name)||0)+1);
      line("h3","图库构件 · "+furniture.count+" 件");
      line("p",scanPath(furniture));
      if (counts.size) line("p",[...counts].map(([name,n])=>name+(n>1?" × "+n:"")).join("、"));
      line("p","从 "+furniture.catalogCount+" 个内置构件中匹配。高度按图库默认值，尺寸和朝向请对照底图。打开“构件清单”可逐件选中、换型。");
    }
    const regions = editor.contentWindow.studioRegions?.();
    if (regions) {
      const labels = report.labels || [];
      line("h3","当前平面 · "+regions.length+" 个闭合区域");
      if (!regions.length) {
        line("p","墙体未闭合成可计量的房间，面积暂不可用。点“对照底图”检查外墙。若显示“待核墙端”，可点击定位断点，再用“画墙”补齐缺口。");
      } else if (labels.length) {
        const {missing,shared,outside,unnamed} = checkRooms(labels,regions);
        line("p","底图读到 "+labels.length+" 处房名。按原图位置与当前墙线核对，房名仅供参考。");
        if (missing.length) line("p",missing.join("、")+"未落在闭合区内。请检查断墙、漏墙或房名位置。");
        for (const group of shared) line("p",group+"落在同一区域。若不是开放空间，请检查隔墙。");
        if (unnamed) line("p",unnamed+" 个闭合区没有对应房名，请核对是否多画了墙。");
        if (outside.length) line("p",outside.join("、")+"未围合，室外边界和栏杆需单独核对。");
        if (labels.some(l=>l.name.includes("挑空"))) line("p","底图含挑空标注。请单独核对楼板开洞，房名不会自动切除楼板。");
      } else line("p","没有读到可用房名，请对照底图检查分区。");
    }
    line("h3","建模尺寸");
    line("p","面宽 "+report.width/1000+" 米（"+(report.fromDimension?"图上标注，待确认":report.estimated?"自动估算":"手动指定")+"），净高 "+report.height/1000+" 米。");
    line("h3","请对照底图核查");
    for (const warning of report.warnings) line("p",warning);
    line("p","墙体和洞口数来自导入时的草稿。编辑器可能拆分相交墙段或调整开口，后续手工修改不计入这里。改变识别参数会从底图重新建模。");
  }
  el("info").showModal();
}
function showModel(data, record = null) {
  current = record;
  report = data.report;
  el("title").textContent = record ? record.name : "三室两卫";
  el("title").title = el("title").textContent;
  el("label").hidden = false;
  el("label").classList.toggle("review",!!record);
  el("label").textContent = !record ? "已校示例" :
    (report.fromDimension ? "标注面宽 " : report.estimated ? "面宽估算 " : "面宽 ") + report.width/1000 + " m · 待校图";
  if (record && report.furniture) {
    if (!report.furniture.disabled) el("label").textContent+=" · "+report.furniture.count+" 件构件";
    el("label").textContent+=" · "+scanPath(report.furniture);
  }
  el("result").hidden = !record;
  el("loading").hidden = false;
  el("loadText").textContent = "准备平面与三维视图…";
  editor.onload = () => { el("loading").hidden = true; };
  editor.srcdoc = data.editor;
}
function openImport() {
  problem();
  if (!importer.open) importer.showModal();
  setBusy(false);
  recent("get").then(item=>showRecent(!!item)).catch(()=>{
    el("remember").checked = false;
    el("remember").disabled = true;
    el("status").textContent = "此浏览器未提供本地图纸记录。";
  });
}
function drawImage(target) {
  target.save();
  target.fillStyle = "white";
  target.fillRect(0,0,canvas.width,canvas.height);
  target.translate(canvas.width/2,canvas.height/2);
  target.rotate(rotation * Math.PI/2);
  target.drawImage(bitmap,-bitmap.width/2,-bitmap.height/2);
  target.restore();
}
function paint() {
  if (!bitmap) return;
  drawImage(ctx);
  if (!crop) return;
  const {x,y,w,h} = crop;
  ctx.fillStyle = "#152d3b66";
  ctx.beginPath();
  ctx.rect(0,0,canvas.width,canvas.height);
  ctx.rect(x,y,w,h);
  ctx.fill("evenodd");
  ctx.strokeStyle = "#068967";
  ctx.lineWidth = 2 * canvas.width / Math.max(1,canvas.clientWidth);
  ctx.strokeRect(x,y,w,h);
}
function layoutPreview() {
  const w = rotation%2 ? bitmap.height : bitmap.width;
  const h = rotation%2 ? bitmap.width : bitmap.height;
  canvas.width = w;
  canvas.height = h;
  const board = canvas.parentElement;
  const ratio = Math.min((board.clientWidth-4)/w,(board.clientHeight-4)/h);
  canvas.style.width = w*ratio + "px";
  canvas.style.height = h*ratio + "px";
  paint();
}
async function selectFile(input, page=1, preset=null) {
  const serial = ++imageSerial;
  problem();
  bitmap?.close();
  bitmap = null;
  file = input;
  el("drop").hidden = false;
  el("preview").hidden = true;
  setBusy(true,"读取图纸…");
  try {
    if (!input.size || input.size > 24*1024*1024) throw Error("文件为空或超过 24 MB，请换一张图。");
    let image = input, pages = 1;
    if (input.type==="application/pdf" || (!input.type && input.name.toLowerCase().endsWith(".pdf"))) {
      const reply = await request("/api/page?page="+page,input,AbortSignal.timeout(30000));
      pages = Number(reply.headers.get("X-Pages"));
      image = await reply.blob();
    } else if (!["image/png","image/jpeg","image/webp"].includes(input.type)) {
      throw Error("请上传 JPG、PNG、WebP 或 PDF。");
    }
    const decoded = await createImageBitmap(image).catch(()=>{throw Error("图片无法解码，请换一张图。");});
    if (serial !== imageSerial) {decoded.close();return;}
    if (decoded.width*decoded.height > 40000000) {decoded.close();throw Error("图纸大于 4000 万像素，请截取单层后上传。");}
    bitmap = decoded;
    rotation = 0;
    crop = null;
    el("fileName").textContent = input.name;
    el("fileName").title = input.name;
    el("pages").hidden = pages<2;
    el("page").replaceChildren();
    for (let i=1;i<=Math.min(pages,9999);i++) el("page").add(new Option(i+" / "+pages,i,false,i===page));
    el("width").value = preset?.width ?? "";
    el("height").value = preset?.height ?? "3.2";
    if (preset?.blob) {
      el("furniture").checked = preset.furniture !== false;
      el("vision").checked = preset.vision === true;
      syncVision();
    }
    el("drop").hidden = true;
    el("preview").hidden = false;
    layoutPreview();
  } catch (e) {
    if (serial===imageSerial) problem(explain(e));
  } finally {
    if (serial===imageSerial) setBusy(false);
  }
}
function point(e) {
  const box = canvas.getBoundingClientRect();
  const clamp = x => Math.min(1,Math.max(0,x));
  return {x:Math.round(clamp((e.clientX-box.left)/box.width)*canvas.width),
          y:Math.round(clamp((e.clientY-box.top)/box.height)*canvas.height)};
}
canvas.onpointerdown = e => {
  if (e.button!==0 || busy) return;
  canvas.setPointerCapture(e.pointerId);
  start = point(e);
  crop = null;
  paint();
};
canvas.onpointermove = e => {
  if (!start) return;
  const p = point(e);
  crop = {x:Math.min(start.x,p.x),y:Math.min(start.y,p.y),
          w:Math.abs(start.x-p.x),h:Math.abs(start.y-p.y)};
  paint();
};
canvas.onpointerup = canvas.onpointercancel = () => {
  start = null;
  if (crop && Math.min(crop.w,crop.h)<8) {crop=null;paint();}
};
async function croppedImage() {
  const {x,y,w,h} = crop || {x:0,y:0,w:canvas.width,h:canvas.height};
  if (Math.min(w,h)<180) throw Error("识别区域过小，宽和高都需要至少 180 像素。");
  const out = document.createElement("canvas");
  const scale = Math.min(1,3600/Math.max(w,h));
  out.width = Math.round(w*scale);
  out.height = Math.round(h*scale);
  const c = out.getContext("2d");
  c.scale(out.width/w,out.height/h);
  c.translate(-x,-y);
  drawImage(c);
  return await new Promise((resolve,reject)=>out.toBlob(blob=>blob ? resolve(blob) : reject(Error("图片处理失败，请缩小图纸。"))));
}
function syncVision() {
  el("vision").disabled = !el("furniture").checked;
}
async function generate(saved=null) {
  if (busy) return;
  const width = el("width").value;
  const height = el("height").value;
  if (!saved && ((!el("width").validity.valid) || !height || !el("height").validity.valid)) {
    problem("请使用米为单位。面宽可填 2 至 60，楼层净高可填 2 至 6。");return;
  }
  const controller = new AbortController();
  task = controller;
  // Records predating object recognition must reopen under the same plan ID.
  const furniture = saved ? saved.furniture === true : el("furniture").checked;
  const vision = furniture && (saved ? saved.vision === true : el("vision").checked);
  setBusy(true,vision ? "正在识别户型和家具，本机视觉增强可能需要几分钟…" :
    furniture ? "正在识别墙体、门窗和图库构件…" : "正在识别墙体与门窗…");
  problem();
  try {
    const record = saved || {name:file.name,blob:await croppedImage(),width,height,furniture,vision};
    const params = new URLSearchParams({height:Math.round(record.height*1000)});
    if (!furniture) params.set("furniture","0");
    if (vision) {
      params.set("vision","1");
      // A fresh import starts a new draft. Reopening reuses its saved edits.
      if (!saved) record.visionRun=crypto.randomUUID();
      if (record.visionRun) params.set("visionRun",record.visionRun);
    }
    if (record.width) params.set("width",Math.round(record.width*1000));
    if (debug) params.set("debug","1");
    const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(vision ? 200000 : 95000)]);
    const data = await (await request("/api/recognize?"+params,record.blob,signal)).json();
    if (controller.signal.aborted) return;
    showModel(data,record);
    importer.close();
    if (!saved && el("remember").checked) {
      recent("put",record).catch(()=>{el("label").textContent+=" · 未留存原图，请备份方案";});
    }
  } catch(e) {
    if (!controller.signal.aborted) problem(explain(e));
  } finally {
    if (task===controller) {task=null;setBusy(false);}
  }
}
el("import").onclick = openImport;
el("result").onclick = ()=>info(true);
el("guide").onclick = ()=>info(false);
el("redoImport").onclick = ()=>{
  el("info").close();openImport();
  selectFile(new File([current.blob],current.name,{type:"image/png"}),1,current);
};
for (const btn of document.querySelectorAll("[data-close]")) btn.onclick=()=>btn.closest("dialog").close();
importer.onclose = ()=>{
  ++imageSerial;
  task?.abort();
  bitmap?.close();
  bitmap=null;crop=null;start=null;file=null;
  el("preview").hidden=true;el("drop").hidden=false;el("width").value="";
  el("height").value="3.2";
  el("furniture").checked=el("vision").checked=true;
  syncVision();
  setBusy(false);
};
el("furniture").onchange = syncVision;
syncVision();
el("go").onclick = ()=>generate();
el("file").onchange = e=>{
  if(e.target.files.length) selectFile(e.target.files[0]);
  e.target.value="";
};
el("replace").onclick=el("drop").onclick=()=>el("file").click();
el("sample").onclick=async()=>{
  try{
    const blob=await (await request("/villa.png")).blob();
    await selectFile(new File([blob],"乡墅一层彩平.png",{type:"image/png"}),1,{width:"21.04",height:"3.3"});
  } catch(e) {problem(explain(e));}
};
el("recent").onclick=async()=>{
  try {
    const item=await recent("get");
    if(item) await generate(item);
    else problem("未找到上次图纸。");
  } catch(e) {problem(explain(e));}
};
el("forget").onclick=async()=>{
  try {
    await recent("delete");showRecent(false);
    el("status").textContent="已移除最近图纸。已保存的编辑进度仍保留在本浏览器。";
  } catch(e) {problem(explain(e));}
};
el("page").onchange=()=>selectFile(file,Number(el("page").value));
el("rotateBtn").onclick=()=>{rotation=(rotation+1)%4;crop=null;layoutPreview();};
el("restore").onclick=()=>{crop=null;paint();};
window.onresize=()=>{if(bitmap && importer.open) layoutPreview();};
window.ondragover=e=>{if(e.dataTransfer.types.includes("Files")){e.preventDefault();importer.classList.add("drag");}};
window.ondragleave=()=>importer.classList.remove("drag");
window.ondrop=e=>{
  e.preventDefault();importer.classList.remove("drag");
  if(!busy && e.dataTransfer.files.length){
    if(el("info").open)el("info").close();
    openImport();selectFile(e.dataTransfer.files[0]);
  }
};
(async()=>{
  try {
    const r=await request("/api/example"+(debug?"?debug":""),null,AbortSignal.timeout(25000));
    const data=await r.json();
    if (!current) showModel(data);
  } catch(e) {
    if (!current) {
      el("loadText").textContent=explain(e);
      el("loading").querySelector(".spinner").hidden=true;
    }
  }
})();
