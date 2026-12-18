// A labelled image keeps its direction even if the file chooser sorts names.
// The user can reassign any side in the photo step.
function caseAssign(names,taken){
  if(names.length+taken.length>4)throw Error("每个方向用一张图，最多 4 张。请先移除图片或使用「替换此图」。");
  const used=new Set(taken);
  const views=names.map(name=>{
    const lower=name.toLowerCase();
    const words=Array.from(lower,c=>c>="a"&&c<="z"?c:" ").join("").split(" ");
    const view=lower.includes("左")||words.includes("left")?"left":
      lower.includes("右")||words.includes("right")?"right":
      lower.includes("正")||words.includes("front")?"front":
      ["背","后立面","后面"].some(k=>lower.includes(k))||lower.startsWith("后")||
        words.includes("rear")||words.includes("back")?"rear":
      lower.includes("前")?"front":null;
    if(view && used.has(view))throw Error(caseViews[view].label+"已有图片，请用「替换此图」或单独选择其他方向。");
    if(view)used.add(view);
    return view;
  });
  const free=Object.keys(caseViews).filter(view=>!used.has(view));
  return views.map(view=>view||free.shift());
}

// Finishes, height and balcony details can be rebuilt around the edited plan.
function caseLayoutKey(brief,refs){
  const {width,depth,levels,bedrooms,baths,halls,senior}=brief;
  return JSON.stringify([width,depth,levels,bedrooms,baths,halls,senior,
    refs.map(r=>[r.key,r.view,r.wall,r.openings])]);
}

function caseAxes(projects){
  const result={};
  for(const [key,p] of Object.entries(projects))
    result[key]=p.floors.map(m=>m.plan.editable.map(w=>m.geo.walls.get(w.id).a.x));
  return result;
}

function caseReplay(projects,saved){
  for(const [key,p] of Object.entries(projects)){
    p.floors=p.floors.map((m,i)=>{
      for(const [j,{id}] of m.plan.editable.entries()){
        const axis=saved[key]?.[i]?.[j];
        if(axis!==m.geo.walls.get(id).a.x)m=caseMove(m,id,axis);
      }
      return m;
    });
    p.warnings=caseWarnings(p.floors);
  }
}

function caseErrors(floors,ref){
  const points=caseProject(floors,ref);
  return ref.openings.map((o,i)=>{
    const p=points.find(q=>q.id===ref.view+"-"+i && q.level===o.level);
    if(!p)throw Error("门窗与平面不对应，请重新生成。");
    const x=o.x+o.w/2,y=o.y+o.h/2;
    return {x,y,px:p.x,py:p.y,distance:Math.hypot((x-p.x)*ref.pixelWidth,(y-p.y)*ref.pixelHeight)};
  });
}
