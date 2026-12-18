(()=>{
  const $=id=>document.getElementById(id);
  const directions=Object.keys(caseViews);
  const kinds={door:"门",window:"窗",sliding:"移门"};
  const roofNames={hip:"四坡顶",flat:"平屋顶"};
  const pages=["photos","brief","plans","review"];
  const exampleImages=JSON.parse($("samples").textContent);
  $("samples").textContent="{}";
  const initial=JSON.parse($("data").textContent);
  $("data").textContent="null";
  const template="<!doctype html>\n"+document.documentElement.outerHTML;
  const refs=initial?.refs||[];
  const stacks=new Map();
  let page="photos",current=0,selected=0,tool="select",gesture;
  let projects,modelKey,layoutKey,option=initial?.option||"A",level=initial?.level||0,wall="left",cut=false;
  let viewer,marks=false,moving,busy=false,replacing=false;
  const active=()=>refs[current];
  const chosen=()=>projects[option];
  const floor=()=>chosen().floors[level];
  const position=()=>floor().geo.walls.get(wall).a.x;
  const clamp=(x,low=0,high=1)=>Math.max(low,Math.min(high,x));
  const round=x=>Math.round(100*x);
  function button(parent,text,action,on=false){
    const b=document.createElement("button");
    b.type="button";b.textContent=text;b.classList.toggle("on",on);
    b.onclick=action;parent.append(b);return b;
  }
  function note(text="",working=false){
    $("status").hidden=!text;
    $("status").textContent=text;
    $("status").classList.toggle("busy",working);
    if(text)$("status").scrollIntoView({block:"nearest"});
  }
  function showImage(img,ref){
    if(img.dataset.source!==ref.key){
      img.src=ref.src;
      img.dataset.source=ref.key;
    }
  }
  function download(name,type,content){
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([content],{type}));
    a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  }
  function save(){
    const brief=readBrief();
    const axes=sameLayout(brief)?caseAxes(projects):null;
    if(projects&&!axes&&!confirm("输入条件或标注已变更，副本只保存原图、标注和需求，不含原隔墙位置。继续保存吗？"))return;
    if(axes && !$("requirements").checkValidity()){
      go("brief");$("requirements").reportValidity();return;
    }
    const state={refs,brief,option,level,axes};
    // User filenames are data only. Keep embedded JSON away from the HTML parser.
    const json=JSON.stringify(state).replaceAll("<","\\u003c");
    const start='<script id="data" type="application/json">';
    const at=template.indexOf(start)+start.length;
    const end=template.indexOf("</scr"+"ipt>",at);
    const html=template.slice(0,at)+json+template.slice(end);
    download("乡墅立面-可编辑案例.html","text/html;charset=utf-8",html);
  }
  $("save").onclick=save;

  // The photo stays local. Only a bounded working raster is sent to the detector.
  function readFile(file){
    if(!["image/jpeg","image/png","image/webp"].includes(file.type)||!file.size||file.size>24*1024*1024)
      throw Error("请选择 24 MB 以内的非空 JPG、PNG 或 WebP 图片。");
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(Error("无法读取图片，请重新选择。"));
      reader.readAsDataURL(file);
    });
  }
  async function measure(src,view,manualWall){
    const img=new Image();
    img.src=src;
    try{await img.decode()}catch{throw Error("图片解码失败，请换用完整的 JPG、PNG 或 WebP。")}
    const pixelWidth=img.naturalWidth,pixelHeight=img.naturalHeight;
    if(Math.min(pixelWidth,pixelHeight)<180 || pixelWidth*pixelHeight>40e6)
      throw Error("图片短边至少 180 像素，总像素不超过 4000 万。");
    const scale=Math.min(1,1024/Math.max(pixelWidth,pixelHeight));
    const c=document.createElement("canvas");
    c.width=Math.round(scale*pixelWidth);c.height=Math.round(scale*pixelHeight);
    const ctx=c.getContext("2d");
    ctx.imageSmoothingQuality="high";
    ctx.drawImage(img,0,0,c.width,c.height);
    const result=detectElevation(ctx.getImageData(0,0,c.width,c.height),view,manualWall);
    return {...result,pixelWidth,pixelHeight,aspect:pixelWidth/pixelHeight};
  }
  async function work(action){
    if(busy)return;
    busy=true;
    note("正在本机分析墙面和门窗…",true);
    for(const node of [document.querySelector("header"),$("photos")])node.inert=true;
    try{await action();note()}
    catch(e){note(e.message)}
    finally{
      busy=false;
      for(const node of [document.querySelector("header"),$("photos")])node.inert=false;
    }
  }
  function recommend(){
    const main=refs.find(r=>r.view==="front");
    if(!main)return;
    if(main.levels)$("levels").value=main.levels;
    if(main.roof)$("roof").value=main.roof;
    const door=main.openings.find(o=>o.type==="sliding"&&o.level>1);
    $("balcony").value=main.balcony&&main.levels>1?(door?.level||2):0;
    $("timber").checked=!!main.timber;
    delete $("balconyWidth").dataset.manual;
    if(main.railFraction && $("width").valueAsNumber)
      $("balconyWidth").value=round(main.railFraction*$("width").valueAsNumber)/100;
    if(door){
      const ratio=caseRectify(main.wall,door.x+door.w/2,door.y).x;
      $("balconyCenter").value=clamp(round(ratio),15,85);
    }
    balconyFields();
  }
  function importImages(files,example=false){
    if(!files.length)return;
    work(async()=>{
      const views=replacing?[active().view]:caseAssign(files.map(f=>f.name),refs.map(r=>r.view));
      const incoming=[];
      for(const [i,view] of views.entries()){
        const src=example?exampleImages[view]:await readFile(files[i]);
        const result=await measure(src,view);
        incoming.push({src,view,key:String(Date.now())+"-"+i,name:files[i].name,...result});
      }
      // Commit a batch only after every file has decoded.
      if(replacing){
        stacks.delete(active());
        refs[current]=incoming[0];
      }else refs.push(...incoming);
      refs.sort((a,b)=>directions.indexOf(a.view)-directions.indexOf(b.view));
      current=refs.indexOf(incoming.find(r=>r.view==="front")||incoming[0]);
      if(views.includes("front"))recommend();
      selected=0;tool="select";go("photos");
    });
  }
  function choose(replace){
    if(replace&&active().changed&&!confirm("替换后会移除此图的手动标注，继续吗？"))return;
    replacing=replace;
    $("upload").multiple=!replace;
    $("upload").click();
  }
  $("upload").onchange=e=>{
    const files=Array.from(e.target.files);
    e.target.value="";
    importImages(files);
  };
  $("choose").onclick=$("addPhoto").onclick=()=>choose(false);
  $("replace").onclick=()=>choose(true);
  $("remove").onclick=()=>{
    if(active().changed&&!confirm("移除后会丢失此图的手动标注，继续吗？"))return;
    stacks.delete(active());
    refs.splice(current,1);
    current=0;selected=0;tool="select";go("photos");
  };
  if(exampleImages.front){
    $("outline").style.display="none";
    $("coverImage").src=exampleImages.front;
    $("coverImage").hidden=$("sample").hidden=false;
    $("sample").onclick=()=>{
      replacing=false;
      importImages(directions.map(view=>({name:view+".png"})),true);
    };
  }
  $("start").ondragover=e=>{e.preventDefault();$("start").classList.add("drag")};
  $("start").ondragleave=()=>$("start").classList.remove("drag");
  $("start").ondrop=e=>{
    e.preventDefault();$("start").classList.remove("drag");
    replacing=false;importImages(Array.from(e.dataTransfer.files));
  };
  $("view").onchange=e=>{
    const ref=active(), switched=refs.find(r=>r.view===e.target.value);
    const changes=[[ref,e.target.value]];
    if(switched)changes.push([switched,ref.view]);
    if(changes.some(([r])=>r.changed)&&!confirm("切换方向将重新识别涉及的图片并覆盖手动标注。继续吗？")){
      e.target.value=ref.view;return;
    }
    work(async()=>{
      const results=[];
      for(const [r,view] of changes)results.push(await measure(r.src,view));
      changes.forEach(([r,view],i)=>{
        Object.assign(r,results[i],{view,changed:false});
        stacks.delete(r);
      });
      if(changes.some(([r])=>r.view==="front"))recommend();
      selected=0;tool="select";photos();
    });
  };

  // Geometry edits use normalized coordinates so resizing the browser never
  // moves an opening relative to the source image.
  const overlay=$("overlay");
  function snap(){
    const {wall,openings,levels,roof,balcony,railFraction,timber,warnings,changed}=active();
    return structuredClone({wall,openings,levels,roof,balcony,railFraction,timber,warnings,changed});
  }
  function record(before){
    const r=active(),history=stacks.get(r)||[];
    history.push(before);
    if(history.length>45)history.shift();
    stacks.set(r,history);r.changed=true;
  }
  function photoSize(node,ref,cap){
    node.style.aspectRatio=String(ref.aspect);
    node.style.maxWidth="min(100%, "+(cap*ref.aspect)+"vh)";
  }
  function photos(){
    const r=active();
    $("start").hidden=$("steps").hidden=!!r;
    $("calibrate").hidden=!r;
    $("save").disabled=!r;
    if(!r)return;
    $("addPhoto").disabled=refs.length===4;
    $("view").value=r.view;
    $("viewTitle").textContent=caseViews[r.view].label+"　/　"+(current+1)+" · "+refs.length;
    $("viewHint").textContent=(["left","right"].includes(r.view)?"斜视图只圈对应侧墙，正面不重复计入。":"校准檐下墙面，底边对齐室内地坪。")+"方向按文件名和选择顺序预填，切换可交换两图。";
    showImage($("original"),r);
    photoSize($("picture"),r,62);
    overlay.setAttribute("viewBox","0 0 "+r.pixelWidth+" "+r.pixelHeight);
    $("thumbs").replaceChildren();
    refs.forEach((item,i)=>{
      const b=button($("thumbs"),caseViews[item.view].label,()=>{
        current=i;selected=0;tool="select";note();photos();
      },current===i);
      const pic=new Image();pic.alt="";pic.src=item.src;
      b.prepend(pic);b.title=item.name;
    });
    refresh();
  }
  function refresh(){
    const r=active();
    $("found").textContent=(r.levels?r.levels+" 层候选":"层数待核")+" · "+r.openings.length+" 处门窗"+
      (r.view==="front"?" · "+(roofNames[r.roof]||"屋顶待核")+(r.balcony?" · 有阳台候选":""):"");
    $("confidence").textContent=r.warnings.slice(0,2).join("");
    $("undoBox").disabled=!stacks.get(r)?.length;
    $("corners").classList.toggle("on",tool==="corners");
    $("addBox").classList.toggle("on",tool==="draw");
    $("instructions").textContent=tool==="corners"?"拖动四个金色圆点，沿墙外皮从左上角顺时针定位。点击「按墙重测」可更新门窗。":
      tool==="draw"?"在图上按住并拖出矩形，松开后设置类型和楼层。":"选框后可拖动位置，拖右下角圆点缩放。金线为墙面边界，绿色为门窗。";
    $("boxList").replaceChildren();
    r.openings.forEach((o,i)=>button($("boxList"),(i+1)+" · "+o.level+"F "+kinds[o.type],()=>{
      selected=i;tool="select";refresh();
    },i===selected));
    const o=r.openings[selected];
    $("boxEditor").hidden=!o;
    if(o){
      $("kind").value=o.type;$("storey").value=o.level;
      $("boxSize").textContent="第 "+(selected+1)+" 框　"+Math.round(o.w*r.pixelWidth)+" × "+Math.round(o.h*r.pixelHeight)+" px";
    }
    $("correctionTip").textContent=r.view==="front"?"首层至少标出一樘入户门。层数、屋顶、阳台和颜色在下一步修改。":"漏检可补画，多余框可删除。若墙面被遮挡，请结合其他角度复核。";
    draw();
  }
  function polygon(r){
    return r.wall.map(([x,y])=>[x*r.pixelWidth,y*r.pixelHeight].join(",")).join(" ");
  }
  function draw(){
    const r=active(),W=r.pixelWidth,H=r.pixelHeight,u=W/1000;
    let svg='<polygon points="'+polygon(r)+'" stroke="#ffc666" fill="#fee89009" stroke-dasharray="'+9*u+' '+6*u+'" stroke-width="'+2.5*u+'"/>';
    for(const [i,o] of r.openings.entries()){
      const x=o.x*W,y=o.y*H,w=o.w*W,h=o.h*H,on=i===selected;
      const color=on?"#ffe088":"#75ffd2";
      svg+='<rect data-box="'+i+'" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" stroke="'+color+'" stroke-width="'+(on?4:2.4)*u+'" fill="'+(on?"#fff4b23d":"#0d685530")+'"/>';
      svg+='<circle data-box="'+i+'" cx="'+(x+11*u)+'" cy="'+(y+11*u)+'" r="'+13*u+'" fill="'+color+'"/>'+
        '<text x="'+(x+11*u)+'" y="'+(y+17*u)+'" text-anchor="middle" font-size="'+17*u+'" font-weight="700" fill="#173c34">'+(i+1)+'</text>';
      if(on&&tool==="select")svg+='<circle data-size="1" cx="'+(x+w)+'" cy="'+(y+h)+'" r="'+10*u+'" stroke="#53452a" fill="#ffe088"/>';
    }
    if(tool==="corners")r.wall.forEach(([x,y],i)=>{
      svg+='<circle data-corner="'+i+'" cx="'+x*W+'" cy="'+y*H+'" r="'+12*u+'" stroke="#755527" stroke-width="'+2*u+'" fill="#ffc666"/>';
    });
    overlay.innerHTML=svg;
  }
  const mouse=(node,e)=>new DOMPoint(e.clientX,e.clientY).matrixTransform(node.getScreenCTM().inverse());
  function point(e){
    const p=mouse(overlay,e),r=active();
    return [clamp(p.x/r.pixelWidth),clamp(p.y/r.pixelHeight)];
  }
  overlay.onpointerdown=e=>{
    if(e.button!==0||gesture)return;
    const [x,y]=point(e),data=e.target.dataset,r=active();
    const before=snap();
    let mode=tool;
    if(mode==="draw"){
      const v=caseWallValid(r.wall)?caseRectify(r.wall,x,y).y:y;
      const n=r.levels||Number($("levels").value);
      selected=r.openings.length;
      r.openings.push({type:"window",x,y,w:0,h:0,level:clamp(Math.ceil((1-v)*n),1,n)});
    }else if(mode==="corners"){
      if(data.corner===undefined)return;
    }else if(data.size)mode="scale";
    else if(data.box!==undefined)selected=Number(data.box);
    else return;
    gesture={x,y,mode,before,id:e.pointerId,corner:Number(data.corner)};
    overlay.setPointerCapture(e.pointerId);refresh();
  };
  overlay.onpointermove=e=>{
    if(!gesture||gesture.id!==e.pointerId)return;
    const [x,y]=point(e),g=gesture,r=active(),o=r.openings[selected],old=g.before.openings[selected];
    if(g.mode==="corners")r.wall[g.corner]=[x,y];
    else if(g.mode==="draw")Object.assign(o,{x:Math.min(x,g.x),y:Math.min(y,g.y),w:Math.abs(x-g.x),h:Math.abs(y-g.y)});
    else if(g.mode==="scale"){
      o.w=clamp(x-o.x,.006,1-o.x);o.h=clamp(y-o.y,.01,1-o.y);
    }else{
      o.x=clamp(old.x+x-g.x,0,1-o.w);o.y=clamp(old.y+y-g.y,0,1-o.h);
    }
    draw();
  };
  overlay.onpointerup=overlay.onpointercancel=overlay.onlostpointercapture=e=>{
    if(!gesture||gesture.id!==e.pointerId)return;
    const g=gesture,r=active(),o=r.openings[selected];
    gesture=null;
    const bad=g.mode==="draw"&&(o.w<.006||o.h<.01);
    if(bad||e.type==="pointercancel"||!caseWallValid(r.wall)){
      Object.assign(r,g.before);selected=0;
      note(bad?"请按住并拖出门窗矩形。":"本次标注已取消，请核对四角。");
    }else if(JSON.stringify(g.before)!==JSON.stringify(snap())){
      record(g.before);note();
      if(g.mode==="draw")tool="select";
    }
    refresh();
  };
  $("corners").onclick=()=>{tool=tool==="corners"?"select":"corners";refresh()};
  $("addBox").onclick=()=>{tool=tool==="draw"?"select":"draw";refresh()};
  $("redetect").onclick=()=>work(async()=>{
    const ref=active(),result=await measure(ref.src,ref.view,ref.wall);
    record(snap());Object.assign(ref,result);
    if(ref.view==="front")recommend();
    selected=0;tool="select";refresh();
  });
  $("undoBox").onclick=()=>{
    const before=stacks.get(active()).pop();
    const wasRetest=active().levels!==before.levels||active().roof!==before.roof||
      active().railFraction!==before.railFraction||active().timber!==before.timber;
    Object.assign(active(),before);
    if(wasRetest&&active().view==="front")recommend();
    selected=0;tool="select";refresh();
  };
  $("deleteBox").onclick=()=>{
    record(snap());active().openings.splice(selected,1);
    selected=Math.max(0,selected-1);refresh();
  };
  $("kind").onchange=$("storey").onchange=()=>{
    record(snap());
    Object.assign(active().openings[selected],{type:$("kind").value,level:Number($("storey").value)});
    refresh();
  };

  const distances=["width","depth","height","balconyWidth","balconyDepth"];
  function readBrief(){
    const b={roof:$("roof").value,paint:$("paint").value,tiles:$("tiles").value,senior:$("senior").checked,timber:$("timber").checked};
    for(const k of distances)b[k]=Math.round(1000*$(k).valueAsNumber);
    for(const k of ["bedrooms","baths","levels","halls","balcony","balconyCenter"])
      b[k]=$(k).value===""?NaN:Number($(k).value);
    return b;
  }
  function balconyFields(){
    const off=$("balcony").value==="0";
    $("balconyFields").hidden=off;
    $("balconyFields").querySelectorAll("input").forEach(field=>field.disabled=off);
  }
  $("balcony").onchange=balconyFields;
  $("width").onchange=()=>{
    const front=refs.find(r=>r.view==="front");
    if(front?.railFraction && $("width").validity.valid && !$("balconyWidth").dataset.manual)
      $("balconyWidth").value=round(front.railFraction*$("width").valueAsNumber)/100;
  };
  $("balconyWidth").oninput=()=>{$("balconyWidth").dataset.manual="1"};
  function briefPage(){
    const front=refs.find(r=>r.view==="front");
    showImage($("frontPreview"),front);
    const unseen=directions.filter(k=>!refs.some(r=>r.view===k));
    $("missing").textContent=unseen.length?"待补图 · "+unseen.map(k=>caseViews[k].label).join("、")+"。暂留实墙，不推测门窗。":"四个方向均有原图。";
    $("summary").replaceChildren();
    for(const r of refs){
      const row=document.createElement("div");
      row.className="between";
      row.textContent=caseViews[r.view].label+"　"+r.openings.length+" 处"+(r.changed?" · 已校正":"");
      button(row,"修改",()=>{current=refs.indexOf(r);go("photos")} ).className="light";
      $("summary").append(row);
    }
    const levels=[...new Set(refs.map(r=>r.levels).filter(Boolean))];
    $("observed").textContent="正面推测"+(front.levels?front.levels+" 层":"层数不明")+"，"+
      (roofNames[front.roof]||"屋顶待确认")+"，"+(front.balcony?"有阳台候选"+(front.timber?"及木色饰柱。":"。"):"阳台未识别，请确认。")+
      (levels.length>1?"各角度开口行数不同，请复核楼层。":"");
    balconyFields();
  }
  // Do not retain a generated plan against a newly changed set of openings.
  function key(){
    return JSON.stringify([readBrief(),refs.map(r=>[r.key,r.view,r.wall,r.openings])]);
  }
  function validModel(){return !!projects&&modelKey===key()}
  function sameLayout(brief){return !!projects&&layoutKey===caseLayoutKey(brief,refs)}
  function generate(saved){
    const brief=readBrief(),shell=caseShell(brief,refs);
    const next=caseProjects(brief,shell);
    const restore=saved||(sameLayout(brief)?caseAxes(projects):null);
    if(restore)caseReplay(next,restore);
    for(const project of Object.values(next)){
      project.undo=[];
      if(caseSignature(project.floors)!==caseSignature(shell))
        throw Error("方案与立面不一致，请重新校正。");
    }
    projects=next;modelKey=key();
    layoutKey=caseLayoutKey(brief,refs);
    if(!restore){option="A";level=0}
    cut=false;wall="left";
  }
  $("requirements").onsubmit=e=>{
    e.preventDefault();
    try{
      if(!validModel())generate();
      go("plans");
    }catch(error){note(error.message)}
  };
  const drawing=$("planSvg"),canvas=$("canvas");
  function orbit(){
    if(page!=="review")return;
    marks=false;
    $("cameraLabel").textContent="自由视角 · 复位恢复对照";
    $("targets").setAttribute("hidden","");
    $("marks").textContent="标记偏差";
    $("explain").textContent="数值对应预设机位。点「复位」恢复原图对照。";
  }
  function render(parent,mode){
    if(canvas.parentNode!==parent)parent.append(canvas);
    canvas.hidden=false;
    try{
      if(!viewer)viewer=caseViewer(canvas,orbit);
      viewer.show(chosen().floors,mode,active());
    }catch(e){
      note("三维显示失败，请确认浏览器已启用 WebGL。"+e.message);
      console.error(e);
    }
  }
  function planPage(){
    const project=chosen(),m=floor(),b=m.plan.brief;
    $("given").textContent=b.width/1000+" × "+b.depth/1000+" m　/　"+b.levels+" 层　"+b.bedrooms+" 房 "+b.baths+" 卫 "+b.halls+" 厅";
    $("planTitle").textContent=option+"　"+project.name+"　/　"+(level+1)+" 层";
    $("floors").replaceChildren();
    project.floors.forEach((_,i)=>button($("floors"),(i+1)+" 层",()=>{level=i;planPage()},level===i));
    $("options").replaceChildren();
    for(const [code,item] of Object.entries(projects)){
      const b=button($("options"),"",()=>{option=code;note();planPage()},code===option);
      for(const [tag,text] of [["b",code],["span",item.name],["small",item.description]]){
        const line=document.createElement(tag);
        line.textContent=text;b.append(line);
      }
    }
    $("roomCount").textContent=m.plan.rooms.filter(r=>["bedroom","living","dining","kitchen"].includes(r.kind))
      .map(r=>r.name).join(" · ");
    for(const b of document.querySelectorAll("[data-wall-id]"))b.classList.toggle("on",b.dataset.wallId===wall);
    const limit=m.plan.editable.find(item=>item.id===wall);
    const x=position();
    Object.assign($("axis"),{value:x,min:limit.min,max:limit.max});
    $("limit").textContent="距西外墙中线 "+limit.min+"–"+limit.max+" mm，外墙和门窗已锁定。";
    $("minus").disabled=x<=limit.min;$("plus").disabled=x>=limit.max;
    $("undo").disabled=!project.undo.length;
    $("areas").replaceChildren();
    const rooms=m.rooms.regions.filter(r=>r.bb.y+r.bb.h>=b.depth-500).sort((a,b)=>a.bb.x-b.bb.x);
    for(const room of rooms){
      const d=document.createElement("div"),area=document.createElement("b");
      d.textContent=room.labels[0].name;area.textContent=room.area.toFixed(2)+" m²";
      d.append(area);$("areas").append(d);
    }
    $("risks").replaceChildren();
    for(const warning of project.warnings){
      const line=document.createElement("div");
      line.textContent=warning;$("risks").append(line);
    }
    drawing.toggleAttribute("hidden",cut);
    $("sectionFrame").hidden=!cut;
    $("sectionMode").textContent=cut?"返回平面":"三维剖视";
    $("legend").textContent=cut?"拖动旋转，滚轮缩放 · 楼梯及家具为示意":"拖动绿色手柄修改隔墙 · 轴距 mm，净尺寸 m，面积 m²";
    if(cut)render($("sectionFrame"),String(level));
    else{
      canvas.hidden=true;
      drawing.setAttribute("viewBox",caseViewBox(m));
      drawing.innerHTML=casePlan(m,level,wall);
    }
  }
  function move(x){
    const project=chosen();
    try{
      const next=project.floors.slice();
      next[level]=caseMove(floor(),wall,x);
      if(caseSignature(next)!==caseSignature(project.floors))throw Error("隔墙调整影响了外立面。");
      project.floors=next;
      project.warnings=caseWarnings(next);
      note();planPage();
    }catch(error){$("axis").value=position();note(error.message)}
  }
  function keep(before){
    if(before===position())return;
    const undo=chosen().undo;
    undo.push({before,wall,level});
    if(undo.length>50)undo.shift();
    $("undo").disabled=false;
  }
  function resizeBay(x){
    const before=position();
    move(x);keep(before);
  }
  $("axis").onchange=e=>resizeBay(e.target.valueAsNumber);
  $("axis").onkeydown=e=>{if(e.key==="Enter")e.target.blur()};
  $("minus").onclick=()=>resizeBay(Math.max(Number($("axis").min),position()-50));
  $("plus").onclick=()=>resizeBay(Math.min(Number($("axis").max),position()+50));
  for(const b of document.querySelectorAll("[data-wall-id]"))b.onclick=()=>{wall=b.dataset.wallId;planPage()};
  $("undo").onclick=()=>{
    const last=chosen().undo.pop();
    level=last.level;wall=last.wall;move(last.before);
  };
  drawing.onpointerdown=e=>{
    const handle=e.target.closest("[data-wall]");
    if(!handle||moving||e.button!==0)return;
    wall=handle.dataset.wall;
    moving={id:e.pointerId,x:mouse(drawing,e).x,before:position()};
    drawing.setPointerCapture(e.pointerId);planPage();
  };
  drawing.onpointermove=e=>{
    if(!moving||moving.id!==e.pointerId)return;
    const target=moving.before+Math.round((mouse(drawing,e).x-moving.x)/10)*10;
    const x=clamp(target,Number($("axis").min),Number($("axis").max));
    if(x!==position())move(x);
  };
  drawing.onpointerup=drawing.onpointercancel=drawing.onlostpointercapture=e=>{
    if(!moving||moving.id!==e.pointerId)return;
    if(e.type==="pointercancel")move(moving.before);
    else keep(moving.before);
    moving=null;
  };
  $("sectionMode").onclick=()=>{cut=!cut;planPage()};
  $("export").onclick=()=>{
    const view=caseViewBox(floor());
    const [,,w,h]=view.split(" ").map(Number);
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="'+Math.round(1280*h/w)+
      '" viewBox="'+view+'">'+casePlan(floor(),level,null)+'</svg>';
    download("方案"+option+"-"+(level+1)+"F.svg","image/svg+xml;charset=utf-8",svg);
  };
  function review(){
    const r=active(),W=r.pixelWidth,H=r.pixelHeight,u=W/1000;
    $("angles").replaceChildren();
    refs.forEach((item,i)=>button($("angles"),caseViews[item.view].label,()=>{current=i;review()},current===i));
    $("reviewTitle").textContent=option+"　"+chosen().name+"　/　"+caseViews[r.view].label;
    showImage($("referencePhoto"),r);
    for(const node of [$("comparePhoto"),$("viewer")])photoSize(node,r,64);
    $("cameraLabel").textContent="三维模型 · 拖动旋转";
    const diffs=caseErrors(chosen().floors,r);
    const mean=diffs.reduce((s,p)=>s+p.distance,0)/diffs.length;
    const max=Math.max(...diffs.map(p=>p.distance));
    const svg=$("targets");
    svg.setAttribute("viewBox","0 0 "+W+" "+H);
    svg.toggleAttribute("hidden",!marks);
    svg.innerHTML='<polygon fill="none" stroke="#ffcb6b" stroke-width="'+2*u+'" points="'+polygon(r)+'"/>'+
      diffs.map(({x,y,px,py},i)=>{
        const o=r.openings[i];
        return '<rect x="'+o.x*W+'" y="'+o.y*H+'" width="'+o.w*W+'" height="'+o.h*H+'" stroke="#77ffe1" stroke-width="'+3*u+'" fill="#19896433"/>'+
          '<path stroke="#ffc04d" stroke-width="'+3*u+'" d="M'+x*W+' '+y*H+'L'+px*W+' '+py*H+'"/>'+
          '<circle cx="'+px*W+'" cy="'+py*H+'" r="'+6*u+'" stroke="#614316" fill="#ffcb60"/>';
      }).join("");
    $("marks").textContent=marks?"隐藏标记":"标记偏差";
    $("errorValue").textContent=diffs.length?mean.toFixed(1)+" px":"无匹配点";
    $("errorHint").textContent=diffs.length?diffs.length+" 处洞口 · 最大 "+max.toFixed(1)+" px":"请检查是否漏检门窗";
    $("method").textContent=caseViews[r.view].label+"门窗中心平均偏差　/　原图 "+W+" × "+H;
    $("explain").textContent=(marks?"绿色为当前标注，金点为模型投影。":"")+
      "按墙角拟合机位，核对本面已标门窗。斜视图只计侧墙。误差使用参与建模的标注，不衡量材质、屋形及整栋相似度。";
    render($("viewer"),"whole");
  }
  $("marks").onclick=()=>{marks=!marks;review()};
  $("reset").onclick=review;
  $("correction").onclick=()=>go("photos");
  function go(next){
    if(busy&&next!=="photos")return;
    if(next!=="photos"&&!refs.some(r=>r.view==="front"))return note("请先上传正面图，或把已有图片的方向改为正立面。");
    if(["plans","review"].includes(next)&&!validModel()){
      go("brief");note("请核对最新的客户需求与立面，并点击生成三套平面。");return;
    }
    page=next;note();
    for(const name of pages)$(name).hidden=name!==page;
    for(const b of document.querySelectorAll("[data-page]"))b.classList.toggle("on",b.dataset.page===page);
    canvas.hidden=true;
    if(page==="photos"){tool="select";selected=0;photos()}
    if(page==="brief")briefPage();
    if(page==="plans")planPage();
    if(page==="review")review();
    window.scrollTo(0,0);
  }
  for(const b of document.querySelectorAll("[data-page],[data-go]"))b.onclick=()=>go(b.dataset.page||b.dataset.go);
  $("toBrief").onclick=()=>go("brief");
  $("toReview").onclick=()=>go("review");
  if(initial){
    for(const [k,v] of Object.entries(initial.brief)){
      if(k==="senior"||k==="timber")$(k).checked=v;
      else $(k).value=distances.includes(k)?v/1000:v;
    }
    $("balconyWidth").dataset.manual="1";
    $("save").disabled=false;
  }
  try{
    if(initial?.axes)generate(initial.axes);
    go(projects?"plans":"photos");
  }catch(error){go("photos");note("打开副本时无法恢复平面，请核对立面后重新生成。"+error.message)}
})();
