(()=>{
  const el=id=>document.getElementById(id);
  const drawing=el("drawing"),stage=el("stage");
  const views=[
    ["front","正立面","每层左右各一扇大窗。中轴首层为双开门，二层为阳台玻璃门。","入户、木柱与阳台居中","门宽与窗宽由图像估算。栏杆密度、柱脚、灰瓦起伏和窗内反射有差异。"],
    ["left","左前方","左侧墙上下各两扇窗。斜视图只标侧墙，避免重复计算正面。","左侧两列窗上下对位","近侧窗和远侧窗的透视比例略有变化。屋脊长度和阳台侧边位置未完全重合。"],
    ["right","右前方","右侧墙上下各两扇窗，无侧门。前后窗距按左右墙的平均比例布置。","右侧无门，保留两列窗","原图侧墙远端收窄更明显。模型统一了两侧窗距及檐口，远端屋檐和窗台有偏差。"],
    ["rear","背立面","每层三扇窗，中间较窄，背面未见门或外挑阳台。","上下六扇窗，后墙平齐","原图中窗向画面右侧略偏，模型按对称轴居中。窗框分格、基座与屋檐厚度为近似表达。"]
  ];
  const choices={
    A:["老人套房","西北楼梯，二层 3 房 1 卫。老人房在一层东北角，去独卫无需穿过走廊。"],
    B:["宽厅会客","中置楼梯，二层 3 房 2 卫，主卧带独卫。一层客厅与玄关之间留 3.2 米宽开口。"],
    C:["双卧同层","东北楼梯，二层 2 房 2 卫，主卧带独卫。首层东南老人房与次卧分设在餐厅两侧。"]
  };
  let tab="gallery",option="A",level=0,wall="left",angle=0,cut=false,mark=false;
  let viewer,drag,shell;
  // Capture the initial document before images, SVG and the canvas are added.
  const template="<!doctype html>\n"+document.documentElement.outerHTML;
  const saved=document.documentElement.dataset.axes;
  let projects;
  const project=()=>projects[option];
  const floor=()=>project().floors[level];
  const axis=()=>floor().geo.walls.get(wall).a.x;
  const width=()=>wall==="left"?axis():11760-axis();
  const name=()=>option+"　"+choices[option][0]+"　/　"+(level?"二层":"一层");
  const toggle=(attr,value)=>document.querySelectorAll("[data-"+attr+"]").forEach(b=>
    b.classList.toggle("on",b.dataset[attr]===String(value)));
  function bind(attr,handler){
    for(const b of document.querySelectorAll("[data-"+attr+"]"))b.onclick=()=>handler(b.dataset[attr]);
  }
  function setPhoto(img,key){
    if(img.dataset.key===key)return;
    img.src=photos[key];
    img.dataset.key=key;
  }
  function boxes(view){
    const list=view.openings.map(o=>o.bbox_px);
    if(view.balcony)list.push(view.balcony.bbox_px);
    return list.map(([x,y,r,b])=>'<rect x="'+x+'" y="'+y+'" width="'+(r-x)+'" height="'+(b-y)+'" stroke="#8efdd7" fill="#07534244" stroke-width="5"/>').join("");
  }
  function gallery(){
    const [key,title,note]=views[angle];
    setPhoto(el("hero"),key);
    el("caption").textContent=title+"　/　0"+(angle+1);
    el("angleTitle").textContent=title+" · "+measurements[key].openings.length+" 处门窗";
    el("angleText").textContent=note;
    el("boxes").innerHTML=boxes(measurements[key]);
    toggle("angle",angle);
  }
  for(const [i,[key,title]] of views.entries()){
    for(const id of ["thumbs","views"]){
      const b=document.createElement("button");
      b.dataset.angle=i;
      if(id==="thumbs"){
        const img=new Image();
        img.alt="";
        setPhoto(img,key);
        b.append(img);
      }
      b.append(title);
      el(id).append(b);
    }
  }
  function show3D(parent,mode){
    if(stage.parentNode!==parent)parent.append(stage);
    stage.hidden=false;
    try{
      if(!viewer)viewer=villaViewer(stage,()=>{
        if(tab==="compare"){
          el("modelLabel").textContent="自由视角 · 点复位恢复对照";
          el("marks").setAttribute("hidden","");
          el("method").textContent="数值对应预设机位，复位后可继续核对门窗中心。";
          el("match").textContent="标出偏差";
          mark=false;
        }
      },{build:courtyardBuilding,frame:courtyardFrame,
        pixelRatio:canvas=>Math.min(3,1536/canvas.clientWidth)});
      viewer.show(project().floors,mode,angle);
      el("error").hidden=true;
    }catch(error){
      el("error").hidden=false;
      el("error").textContent="无法显示三维，请用支持 WebGL 的浏览器打开。"+error.message;
      console.error(error);
    }
  }
  function compare(){
    const [key,title,,result,difference]=views[angle], view=measurements[key];
    const {matches,mean,max}=courtyardCompare(project().floors,angle,view);
    setPhoto(el("source"),key);
    el("compareTitle").textContent=option+"　"+choices[option][0]+"　/　"+title;
    el("result").textContent=result;
    el("difference").textContent=difference;
    el("modelLabel").textContent="三维模型 · 拖动旋转";
    el("errorValue").textContent=mean.toFixed(1)+" px";
    el("errorHint").textContent=matches.length+" 处洞口 · 最大 "+max.toFixed(1)+" px";
    el("marks").innerHTML=boxes(view)+matches.map(p=>
      '<path stroke="#ffbf49" stroke-width="6" d="M'+p.sourceX+' '+p.sourceY+'L'+p.x+' '+p.y+'"/>'+
      '<circle r="10" fill="#ffbf49" stroke="#3e3219" stroke-width="3" cx="'+p.x+'" cy="'+p.y+'"/>').join("");
    el("marks").toggleAttribute("hidden",!mark);
    el("match").textContent=mark?"隐藏标记":"标出偏差";
    el("method").textContent=(mark?"绿框为图像检测，金点为模型投影。":"")+
      "以 1536 × 1024 原图核对预设机位的门窗中心，斜视图只核对侧墙。数值不含屋顶、材质或景观。";
    toggle("angle",angle);
    show3D(el("sceneFrame"),"whole");
  }
  function plan(){
    const model=floor();
    toggle("option",option);
    toggle("level",level);
    toggle("bay",wall);
    el("sheetTitle").textContent=name();
    el("details").textContent=choices[option][1];
    el("limits").textContent=option==="A"?"三卫均无外窗。老人独卫净宽 1.34 米，排风与适老净空待核。":"二层公卫有窗。一层公卫、二层主卫无外窗，排风待核。";
    el("width").value=width();
    el("minus").disabled=width()<=3460;
    el("plus").disabled=width()>=4100;
    el("undo").disabled=!project().edits.length;
    el("notice").textContent="轴距 3460–4100 mm，调整仅作用于本案本层。";
    el("notice").className="fine";
    const front=model.rooms.regions.filter(r=>r.bb.y>5000).sort((a,b)=>a.bb.x-b.bb.x);
    el("areas").innerHTML=front.map(r=>"<div>"+r.labels[0].name+"<b>"+r.area.toFixed(2)+" m²</b></div>").join("");
    for(const id of ["flat","cut"])el(id).classList.toggle("on",id===(cut?"cut":"flat"));
    drawing.toggleAttribute("hidden",cut);
    el("cutFrame").hidden=!cut;
    stage.hidden=!cut;
    el("legend").textContent=cut?"拖动旋转 · 滚轮缩放 · 绿色墙体可通过右侧调节":"拖动绿色圆点调整隔墙　/　尺寸 mm · 房间标注为净面积与净宽 × 净深（m）";
    if(cut)show3D(el("cutFrame"),String(level));
    else drawing.innerHTML=courtyardPlan(model,level,wall);
  }
  function go(next){
    tab=next;
    if(tab!=="gallery"&&!shell){
      try{
        const base=courtyardShell(measurements);
        projects=courtyardProjects(base,saved);
        shell=base;
      }catch(e){
        tab="gallery";
        el("error").hidden=false;
        el("error").textContent=e.message;
        return;
      }
      el("generate").textContent="返回三套平面　→";
    }
    for(const id of ["gallery","plans","compare"])el(id).hidden=id!==tab;
    stage.hidden=true;
    el("error").hidden=true;
    toggle("tab",tab);
    if(tab==="gallery")gallery();
    else if(tab==="plans")plan();
    else compare();
    window.scrollTo(0,0);
  }
  function snapshot(){return {level,wall,axis:axis()}}
  function remember(before){
    if(before.axis===axis())return;
    const edits=project().edits;
    edits.push(before);
    if(edits.length>50)edits.shift();
    el("undo").disabled=false;
  }
  function move(x){
    let error="";
    try{
      const next=project().floors.slice();
      next[level]=villaMove(next[level],wall,x);
      if(villaSignature(next)!==villaSignature(shell))throw Error("本次调整会改变立面，未应用。");
      project().floors=next;
    }catch(e){error=e.message}
    plan();
    if(error){
      el("notice").textContent=error;
      el("notice").className="fine warn";
    }
  }
  function change(w){
    const before=snapshot();
    move(wall==="left"?w:11760-w);
    remember(before);
  }
  function pointerX(e){
    return new DOMPoint(e.clientX,e.clientY).matrixTransform(drawing.getScreenCTM().inverse()).x;
  }
  drawing.onpointerdown=e=>{
    const handle=e.target.closest("[data-wall]");
    if(!handle||e.button!==0||drag)return;
    wall=handle.dataset.wall;
    drag={id:e.pointerId,x:pointerX(e),before:snapshot()};
    drawing.setPointerCapture(e.pointerId);
    plan();
  };
  drawing.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const {min,max}=floor().plan.editable.find(item=>item.id===wall);
    const x=drag.before.axis+Math.round((pointerX(e)-drag.x)/10)*10;
    const target=Math.min(max,Math.max(min,x));
    if(target!==axis())move(target);
  };
  drawing.onpointerup=drawing.onlostpointercapture=drawing.onpointercancel=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    if(e.type==="pointercancel")move(drag.before.axis);
    else remember(drag.before);
    drag=null;
  };
  el("undo").onclick=()=>{
    const last=project().edits.pop();
    level=last.level;wall=last.wall;move(last.axis);
  };
  el("width").onchange=e=>change(e.target.valueAsNumber);
  el("width").onkeydown=e=>{if(e.key==="Enter")e.target.blur()};
  el("minus").onclick=()=>change(Math.max(3460,width()-50));
  el("plus").onclick=()=>change(Math.min(4100,width()+50));
  el("detect").onclick=()=>{
    const hidden=el("boxes").toggleAttribute("hidden");
    el("detect").textContent=hidden?"显示识别框":"隐藏识别框";
  };
  el("generate").onclick=el("back").onclick=()=>go("plans");
  el("toCompare").onclick=()=>go("compare");
  el("match").onclick=()=>{mark=!mark;compare()};
  el("reset").onclick=compare;
  el("flat").onclick=()=>{cut=false;plan()};
  el("cut").onclick=()=>{cut=true;plan()};
  function download(filename,content,type){
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([content],{type}));
    link.download=filename;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }
  el("export").onclick=()=>{
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1780 -1420 15320 15720" width="1200" height="1231">'+courtyardPlan(floor(),level,wall)+'</svg>';
    download("溪庭-"+option+"-"+(level+1)+"F.svg",svg,"image/svg+xml;charset=utf-8");
  };
  el("save").onclick=()=>{
    const html=template.replace('data-axes="'+saved+'"','data-axes="'+courtyardSave(projects)+'"');
    download("溪庭-已调整三案.html",html,"text/html;charset=utf-8");
  };
  bind("tab",go);
  bind("angle",i=>{angle=Number(i);tab==="gallery"?gallery():compare()});
  bind("option",code=>{option=code;plan()});
  bind("level",i=>{level=Number(i);plan()});
  bind("bay",id=>{wall=id;plan()});
  go(saved?"plans":"gallery");
})();
