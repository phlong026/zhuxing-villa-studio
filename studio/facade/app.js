const byId=id=>document.getElementById(id);
const buttons=selector=>[...document.querySelectorAll(selector)];
const drawing=byId("drawing"), bay=byId("bay"), depth=byId("depth");
const catalog={
  yun:{name:"云栖雅院",tag:"01　新中式",window:"两翼对称高窗",balcony:"深色格栅栏杆",roof:"青灰瓦四坡顶"},
  qing:{name:"晴川小筑",tag:"02　现代简约",window:"两翼低窗台大窗",balcony:"通透玻璃栏板",roof:"平屋顶 · 女儿墙"}
};
let step=0,level=0,wall="left",style="yun",view="whole",angle=0;
let viewer,drag,depthStart;
const projects={};
function project() {
  if(!projects[style]){
    const floors=villaFloors(style,10200,true);
    projects[style]={floors,signature:villaSignature(floors),checks:[false,false,false,false],edits:[]};
  }
  return projects[style];
}
function applyFloors(floors){
  const state=project();
  if(villaSignature(floors)!==state.signature)throw Error("调整会改变已确认的立面，请减小改动。");
  state.floors=floors;
}
function pressed(selector,key,value){
  for(const button of buttons(selector))button.setAttribute("aria-pressed",String(button.dataset[key]===String(value)));
}
function details(){
  const design=catalog[style];
  return [["层数","地上两层"],["正面开窗",design.window],["二层阳台","居中 · "+design.balcony],["屋顶",design.roof]];
}
function approval(){
  const count=project().checks.filter(Boolean).length, ok=count===4;
  byId("all").textContent=ok?"取消全选":"全部确认";
  byId("proceed").disabled=step===0&&!ok;
  byId("footnote").textContent=step===0?(ok?"已确认 4 项，生成后锁定立面":"已确认 "+count+" / 4 项，请核对后勾选"):
    "方案沟通示意，尺寸与结构须经设计师复核";
  for(const button of buttons("[data-step]")){
    button.disabled=button.dataset.step!=="0" && (!ok||step===0);
    if(Number(button.dataset.step)===step)button.setAttribute("aria-current","step");
    else button.removeAttribute("aria-current");
  }
}
function checklist(){
  const state=project();
  byId("features").innerHTML=details().map(([title,text],i)=>
    `<label><input type="checkbox" ${state.checks[i]?"checked":""}><strong>${title}</strong><span>${text}</span></label>`).join("");
  buttons("#features input").forEach((input,i)=>input.onchange=()=>{
    state.checks[i]=input.checked;
    approval();
  });
  approval();
}
function photos(){
  const state=project();
  if(state.thumbsFor!==state.floors[0].plan.depth){
    state.thumbs=viewer.thumbnails(state.floors,[0,1,2,3]);
    state.thumbsFor=state.floors[0].plan.depth;
  }
  byId("views").innerHTML=angles.map(({label},i)=>
    `<button data-angle="${i}"><img alt="" src="${state.thumbs[i]}"><span>${label}</span></button>`).join("");
  for(const button of buttons("[data-angle]"))button.onclick=()=>{
    angle=Number(button.dataset.angle);
    viewer.fit(angle);
    pressed("[data-angle]","angle",angle);
  };
  pressed("[data-angle]","angle",angle);
}
function areaPanel(){
  const {floors}=project();
  const d=(floors[0].plan.depth/1000).toFixed(1);
  byId("assumptions").textContent="按面宽 12 米、进深 "+d+" 米试排。进深和房间布局需与业主确认，承重墙、梁柱及楼板结构需专业复核。";
  if(!step)return;
  const rooms=floors[level].rooms.regions.filter(r=>r.bb.y>5000).sort((a,b)=>a.bb.x-b.bb.x);
  byId("areaLabel").textContent=(level?"二层":"一层")+"前排房间";
  byId("summary").innerHTML=rooms.map(r=>`<div>${r.labels[0].name}<b>${r.area.toFixed(1)} m²</b></div>`).join("");
}
function showModel(){
  const cut=view!=="whole";
  byId("views").hidden=cut;
  byId("houseName").textContent=catalog[style].name;
  byId("styleLabel").textContent=cut?(level?"二层剖视":"一层剖视"):catalog[style].tag;
  if(!cut)photos();
  viewer.show(project().floors,view,angle);
  pressed("[data-view]","view",view);
  if(step===2){
    const lines=details().map(([title,value])=>`<div><svg><use href="#tick"/></svg><strong>${title}</strong><span>${value}</span></div>`);
    const note=cut?"绿色为平面中可调的两道隔墙。墙体降低显示，家具和楼梯仅示意。":
      "已保留所选立面。切换分层剖视，可查看调整后的隔墙和房间。";
    byId("matched").innerHTML=lines.join("")+"<p>"+note+"</p>";
  }
}
function paintPlan(){
  const {floors,edits}=project(), model=floors[level];
  const axis=model.geo.walls.get(wall).a.x;
  const width=wall==="left"?axis:11760-axis;
  drawing.setAttribute("viewBox",`-1780 -1420 15320 ${model.plan.depth+4720}`);
  drawing.innerHTML=villaPlan(model,level,wall,style);
  pressed("[data-level]","level",level);
  pressed("[data-id]","id",wall);
  buttons("[data-id]").forEach((btn,i)=>btn.textContent=(level?["主卧","次卧"]:["客厅","老人房"])[i]);
  byId("undo").disabled=!edits.length;
  byId("lockedHouse").textContent=catalog[style].name;
  bay.value=width;
  const limit=model.plan.editable.find(v=>v.id===wall);
  bay.min=wall==="left"?limit.min:11760-limit.max;
  bay.max=wall==="left"?limit.max:11760-limit.min;
  byId("bayRange").textContent=bay.min+" – "+bay.max+" mm";
  byId("less").disabled=width<=Number(bay.min);
  byId("more").disabled=width>=Number(bay.max);
  depth.value=model.plan.depth;
  byId("depthValue").textContent=(model.plan.depth/1000).toFixed(1)+" m";
  areaPanel();
}
function changeStep(next) {
  if(next!==0&&!project().checks.every(Boolean))return;
  if(next===1&&!project().floors[0].rooms)applyFloors(villaFloors(style));
  step=next;
  view="whole";
  byId("modelView").hidden=step===1;
  byId("draft").hidden=step!==1;
  byId("areas").hidden=step===0;
  for(const [i,id] of ["selection","edits","preview"].entries())byId(id).hidden=step!==i;
  byId("warning").textContent="";
  byId("proceed").querySelector("span").textContent=["确认立面，生成平面","查看三维预览","返回修改平面"][step];
  pressed("[data-style]","style",style);
  if(step===0)checklist();
  else approval();
  areaPanel();
  if(step===1)paintPlan();
  else showModel();
  document.querySelector(".content").scrollTop=0;
  window.scrollTo(0,0);
}

// One drag or one range gesture is one reversible change. Keep compact numeric
// snapshots, not copies of the editor's room grids.
function snapshot(){
  return {level,wall,depth:project().floors[0].plan.depth,
    axes:project().floors.map(m=>m.plan.editable.map(({id})=>m.geo.walls.get(id).a.x))};
}
function remember(before){
  const state=project(), after=snapshot();
  if(before.depth===after.depth && before.axes.every((pair,i)=>pair.every((x,j)=>x===after.axes[i][j])))return;
  state.edits.push(before);
  if(state.edits.length>40)state.edits.shift();
  byId("undo").disabled=false;
}
function move(axis) {
  const state=project(), floors=state.floors.slice();
  try{
    floors[level]=villaMove(floors[level],wall,axis);
    applyFloors(floors);
    byId("warning").textContent="";
  }catch(error){
    byId("warning").textContent=error.message;
  }
  paintPlan();
}
function moveBay(width) {
  const before=snapshot();
  move(wall==="left"?width:11760-width);
  remember(before);
}
function pointerX(event){
  return new DOMPoint(event.clientX,event.clientY).matrixTransform(drawing.getScreenCTM().inverse()).x;
}
drawing.onpointerdown=event=>{
  const handle=event.target.closest("[data-wall]");
  if(!handle||event.button!==0||drag)return;
  wall=handle.dataset.wall;
  const model=project().floors[level];
  drag={start:pointerX(event),axis:model.geo.walls.get(wall).a.x,before:snapshot(),id:event.pointerId};
  drawing.setPointerCapture(event.pointerId);
  paintPlan();
};
drawing.onpointermove=event=>{
  if(!drag||drag.id!==event.pointerId)return;
  const model=project().floors[level], {min,max}=model.plan.editable.find(w=>w.id===wall);
  const target=Math.round((drag.axis+pointerX(event)-drag.start)/50)*50;
  const pos=Math.max(min,Math.min(max,target));
  if(pos!==model.geo.walls.get(wall).a.x)move(pos);
  byId("warning").textContent=pos===target?"":"已到隔墙移动边界，保留外窗和门洞。";
};
drawing.onpointerup=drawing.onpointercancel=drawing.onlostpointercapture=event=>{
  if(!drag||event.pointerId!==drag.id)return;
  if(event.type==="pointercancel")move(drag.axis);
  else remember(drag.before);
  drag=null;
};
bay.onchange=()=>moveBay(bay.valueAsNumber);
bay.onkeydown=event=>{if(event.key==="Enter")bay.blur()};
byId("less").onclick=()=>moveBay(Math.max(Number(bay.min),bay.valueAsNumber-100));
byId("more").onclick=()=>moveBay(Math.min(Number(bay.max),bay.valueAsNumber+100));
depth.oninput=()=>{
  if(!depthStart)depthStart=snapshot();
  try {
    applyFloors(villaDepth(project().floors,depth.valueAsNumber));
    byId("warning").textContent="";
  }catch(error){
    byId("warning").textContent=error.message;
  }
  paintPlan();
};
depth.onchange=()=>{
  if(depthStart)remember(depthStart);
  depthStart=null;
};
byId("undo").onclick=()=>{
  const state=project(), before=state.edits.pop();
  level=before.level;wall=before.wall;
  applyFloors(villaDepth(state.floors,before.depth).map((model,i)=>{
    for (const [j,{id}] of model.plan.editable.entries()){
      const axis=before.axes[i][j];
      if(model.geo.walls.get(id).a.x!==axis)model=villaMove(model,id,axis);
    }
    return model;
  }));
  byId("warning").textContent="";
  paintPlan();
};
for(const button of buttons("[data-level]"))button.onclick=()=>{
  level=Number(button.dataset.level);
  changeStep(1);
};
for(const button of buttons("[data-id]"))button.onclick=()=>{
  wall=button.dataset.id;
  byId("warning").textContent="";
  paintPlan();
};
for(const button of buttons("[data-view]"))button.onclick=()=>{
  view=button.dataset.view;
  if(view!=="whole")level=Number(view);
  showModel();
  areaPanel();
  window.scrollTo(0,0);
};
byId("home").onclick=()=>{
  viewer.fit(angle);
  pressed("[data-angle]","angle",angle);
};
byId("all").onclick=()=>{
  const checks=project().checks;
  checks.fill(!checks.every(Boolean));
  checklist();
};
for(const button of buttons("[data-style]"))button.onclick=()=>{
  style=button.dataset.style;
  angle=0;level=0;wall="left";
  changeStep(0);
};
for(const button of buttons("[data-step]"))button.onclick=()=>changeStep(Number(button.dataset.step));
byId("proceed").onclick=()=>changeStep(step===1?2:1);
byId("restart").onclick=()=>byId("resetDialog").showModal();
byId("resetDialog").onclose=()=>{
  if(byId("resetDialog").returnValue!=="reset")return;
  byId("resetDialog").returnValue="";
  for (const key of Object.keys(projects))delete projects[key];
  style="yun";level=angle=0;wall="left";
  changeStep(0);
};
try{
  viewer=villaViewer(byId("scene"),()=>pressed("[data-angle]","angle",-1));
  const cards=buttons("[data-style] img");
  cards[1].src=viewer.thumbnails(villaFloors("qing",10200,true),[0])[0];
  photos();
  cards[0].src=project().thumbs[0];
  changeStep(0);
  byId("waiting").hidden=true;
}catch (error) {
  console.error(error);
  byId("waiting").textContent="模型未能启动。请在支持 WebGL 的桌面浏览器中打开，并检查硬件加速。";
  for(const control of buttons("button,input"))control.disabled=true;
}
