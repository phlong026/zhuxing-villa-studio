// Include garden objects in Fit without altering structural dimensions.
function studioFitBounds() {
  const b=k.geo.bounds;
  if (ot() || !k.plan.furniture.length) return b;
  let x=b.x,y=b.y,right=x+b.w,bottom=y+b.h;
  for (const item of k.plan.furniture) {
    const angle=item.rot*Math.PI/180,cos=Math.abs(Math.cos(angle)),sin=Math.abs(Math.sin(angle));
    const dx=(cos*item.w+sin*item.d)/2,dy=(cos*item.d+sin*item.w)/2;
    x=Math.min(x,item.x-dx);
    y=Math.min(y,item.y-dy);
    right=Math.max(right,item.x+dx);
    bottom=Math.max(bottom,item.y+dy);
  }
  return {x,y,w:right-x,h:bottom-y};
}

function studioItemFirst(point) {
  if (k.layer!=="layout" && k.layer!=="ceiling") return false;
  const item=pm(point);
  return item && !item.opt?.land && !["rug","rugRound","lawn"].includes(item.type);
}

function studioShowItems() {
  return document.getElementById("reviewItems")?.checked &&
    document.getElementById("reviewOriginal")?.dataset.peek!=="true";
}

function studioReviewItems(ctx) {
  if (!k.underlay?.visible || k.layer!=="layout" || !studioShowItems() || studioSession) return;
  ctx.save();
  ctx.setTransform(s1*Re.s,0,0,s1*Re.s,s1*Re.ox,s1*Re.oy);
  for (const item of k.plan.furniture) {
    if (item.opt?.zone) continue;
    const selected=k.sel.kind==="furn" && k.sel.id===item.id;
    ctx.save();
    ctx.translate(item.x,item.y);
    ctx.rotate(item.rot*Ke);
    ctx.lineWidth=(selected?2.6:1.5)/Re.s;
    ctx.strokeStyle=selected?"#0065ec":"#8243ca";
    ctx.fillStyle=selected?"#3581fe28":"#995ac910";
    ctx.fillRect(-item.w/2,-item.d/2,item.w,item.d);
    ctx.strokeRect(-item.w/2,-item.d/2,item.w,item.d);
    ctx.beginPath();
    ctx.moveTo(0,item.d/2);
    ctx.lineTo(0,item.d/2-Math.min(7/Re.s,item.d*.35));
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

// Keep the measured footprint and selection. A new type supplies its own
// height, mounting rules and options, including cabinet/ceiling geometry.
function studioReclassify(item,key) {
  if (!Object.hasOwn(Ht,key)) return null;
  const patch={id:item.id,w:item.w,d:item.d};
  if (item.opt?.site) patch.opt={site:true};
  return X1(key,item.x,item.y,item.rot,patch);
}

function studioBindObjects() {
  const pane=ye("#pane2d");
  pane.insertAdjacentHTML("beforeend",`
    <div id="studioObjectTools">
    <button id="studioObjectList" type="button" aria-haspopup="dialog">
      <svg class="i" viewBox="0 0 24 24"><path d="M4 5h2v2H4zM4 11h2v2H4zM4 17h2v2H4zM10 6h10M10 12h10M10 18h10"/></svg>构件清单 <b></b>
    </button>
    <label><input id="studioPlanRooms" type="checkbox" checked>房名</label>
    <label><input id="studioPlanDims" type="checkbox" checked>尺寸线</label>
    </div>
    <button id="studioExitCeiling" type="button" hidden>返回平面图层</button>`);
  const button=ye("#studioObjectList"),back=ye("#studioExitCeiling");
  // External dimension chains cross outdoor furniture on courtyard plans.
  const fit=studioFitBounds();
  if (fit.h>k.geo.bounds.h+500 || fit.w>k.geo.bounds.w+500) ye("#studioPlanDims").checked=false;
  ye("#studioPlanRooms").onchange=ye("#studioPlanDims").onchange=()=>ct();
  const dialog=document.createElement("dialog");
  dialog.id="studioObjects";
  dialog.setAttribute("aria-labelledby","studioObjectTitle");
  dialog.innerHTML=`
    <div class="so-head"><strong id="studioObjectTitle"></strong>
      <button type="button" aria-label="关闭清单">×</button></div>
    <div class="so-tools"><button type="button" hidden>返回清单</button>
      <input type="search" placeholder="搜索名称或类型" aria-label="搜索构件" autocomplete="off"></div>
    <p></p><div class="so-list"></div>`;
  document.body.append(dialog);
  const list=dialog.querySelector(".so-list"),search=dialog.querySelector("input");
  const previous=dialog.querySelector(".so-tools button");
  const library=A1.flatMap(group=>group.items);
  let replacing=null;
  function sync() {
    button.querySelector("b").textContent=k.plan.furniture.length;
    button.disabled=!!studioSession || !!studioDrag3D || ot();
    back.hidden=k.layer!=="ceiling";
  }
  function select(item) {
    dialog.close();
    q0("select");
    js(DS(item)?"ceiling":"layout");
    Et("furn",item.id);
  }
  function change(key) {
    const index=k.plan.furniture.indexOf(replacing);
    if (index<0 || studioSession || studioDrag3D) return;
    if (key===replacing.key) return select(replacing);
    const next=studioReclassify(replacing,key);
    if (!next) return;
    k.plan.furniture[index]=next;
    Le();
    select(next);
  }
  function render() {
    const text=search.value.trim().toLowerCase();
    const items=replacing?library:k.plan.furniture;
    const choices=items.filter(item=>[item.name,Ht[item.key]?.name,item.key,item.type].join(" ").toLowerCase().includes(text));
    const alternatives=replacing?.studioChoices || [];
    if (!text && alternatives.length)
      choices.sort((a,b)=>Number(alternatives.includes(b.key))-Number(alternatives.includes(a.key)));
    list.replaceChildren();
    for (const item of choices) {
      const row=document.createElement("div"),main=document.createElement("button");
      row.className="so-row";
      if (!replacing && k.sel.kind==="furn" && k.sel.id===item.id) row.classList.add("selected");
      const thumb=document.createElement("canvas"),label=document.createElement("span");
      thumb.width=thumb.height=92;
      const ctx=thumb.getContext("2d"),scale=76/Math.max(item.w,item.d);
      ctx.translate(46,46);
      ctx.scale(scale,scale);
      if (!replacing) ctx.rotate(item.rot*Ke);
      sh(ctx,item,1.5/scale);
      const name=document.createElement("strong"),size=document.createElement("small");
      const note=replacing ? (alternatives.includes(item.key)?" · 相似图例":"") :
        (item.studioChoices?.length?" · 待核型":"");
      name.textContent=item.name+note;
      size.textContent=item.w+" × "+item.d+" mm"+(replacing?"":" · "+item.rot+"°");
      label.append(name,size);
      main.type="button";
      main.append(thumb,label);
      main.onclick=()=>replacing?change(item.key):select(item);
      row.append(main);
      if (!replacing) {
        const swap=document.createElement("button");
        swap.type="button";
        swap.textContent="换型";
        swap.setAttribute("aria-label","更换"+item.name);
        swap.onclick=()=>open(item);
        row.append(swap);
      }
      list.append(row);
    }
    if (!choices.length) list.textContent=text?"没有找到匹配的构件":"当前没有构件，可从“更多构件”中添加。";
    list.scrollTop=0;
  }
  function open(item=null) {
    replacing=item;
    search.value="";
    previous.hidden=!item;
    dialog.querySelector("strong").textContent=item?"更换"+item.name+" · "+library.length+" 款":"构件清单 · "+k.plan.furniture.length+" 件";
    dialog.querySelector("p").textContent=item?"保留中心、宽度、进深和朝向，高度及样式沿用新构件。":"点击构件可在两侧选中。请核对相似图例，误判可换型，选中后按 Delete 可移除。";
    render();
    if (!dialog.open) dialog.showModal();
    search.focus();
  }
  button.onclick=()=>he.active ? Te("请先退出漫游再编辑构件。") : open();
  previous.onclick=()=>open();
  back.onclick=()=>js("layout");
  search.oninput=render;
  dialog.querySelector(".so-head button").onclick=()=>dialog.close();
  dialog.onkeydown=e=>e.stopPropagation();
  w0("layer",sync);
  w0("commit",sync);
  w0("floor",sync);
  sync();
}
