// Placement is shared by the SVG symbols and the cutaway meshes. Only
// furnishings are scaled. The floor and room labels always use the traced room.
function courtyardFurniture({labels,bb:{w,h,y}}) {
  const kind=labels[0].kind;
  const key=kind==="bedroom"?"bed":kind;
  let sx=1,sy=1,dy=0,toiletX=510;
  if (key==="stair") {
    sx=w/2280;
  } else if (key==="kitchen") {
    sx=w/3420;
    sy=h/3520;
  } else if (key==="bath") {
    sx=Math.min(1,(w-60)/1630);
    sy=Math.min(1,(h-60)/3330);
    // In A's compact ensuite the door sweeps from the east wall to the west.
    if (labels[0].id==="ensuite" && h<2500) toiletX=(220-w/2)/sx;
  } else if (key==="storage") {
    sx=Math.min(1,(w-100)/1900);
    dy=-h/2+300;
  } else if (y<1000 && ["bed","study","dining"].includes(key)) {
    // North rooms open off the corridor. Leave space for the door swing.
    dy=Math.min(0,h/2-2100);
  }
  return {key,sx,sy,dy,toiletX};
}

function courtyardPlan(model,level,selectedWall) {
  return villaPlan(model,level,selectedWall,"yun",courtyardFurniture);
}

function courtyardInterior(parent,model,level) {
  interior(parent,model,courtyardFurniture);
}
