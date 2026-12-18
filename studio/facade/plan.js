// SVG and the studio geometry share millimetres, with north at the top.
// Room fills, labels and furniture follow the clear bounds after each edit.
function villaPlan({plan,geo,rooms},level,selectedWall,style,place,front) {
  const ink="#303b39", green="#186653", muted="#62716b", paper="#f8f8f5";
  const bounds=geo.bounds;
  const parts=[];
  function rect(x,y,w,h,fill,stroke="none",weight=18,radius=0) {
    parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${weight}"/>`);
  }
  function path(d,color=muted,weight=18,fill="none") {
    parts.push(`<path d="${d}" stroke="${color}" stroke-width="${weight}" fill="${fill}"/>`);
  }
  function text(x,y,value,size,color=ink,weight=500) {
    const label=String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
    parts.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="middle">${label}</text>`);
  }
  function group(transform) { parts.push(`<g transform="${transform}">`); }
  function end() { parts.push("</g>"); }

  // Furnishing symbols are for scale only, independent of the wall solids.
  function furnish({bb:{x,y,w,h}},key,placement) {
    const line="#a1aba1", fill="#faf9f3";
    function box(x,y,w,h,r=36) { rect(x,y,w,h,fill,line,19,r); }
    // Keep bedroom and study furnishings clear of the doors into the hall.
    const dy=placement?.dy ?? (key==="study"?-320:0);
    group(`translate(${x+w/2} ${y+h/2+dy})`);
    if (placement) group(`scale(${placement.sx} ${placement.sy})`);
    if (key==="kitchen") {
      box(-1685,-1720,650,3440);
      box(-1010,-1755,2660,650);
      box(-215,-1670,750,440,75);
      for (const cy of [-240,240]) parts.push(`<circle cx="-1360" cy="${cy}" r="155" fill="none" stroke="${line}" stroke-width="24"/>`);
      path("M-890 -1755v650 M900 -1755v650 M-1685 650h650",line);
    } else if (key==="dining" || key==="study") {
      for (const dx of [-440,440]) {
        for (const dy of [-770,770]) box(dx-235,dy-220,470,440,110);
      }
      box(-860,-440,1720,880,110);
    } else if (key==="bath") {
      box(-730,-1665,1460,530);
      box(-325,-1580,650,360,115);
      const toiletX=placement?.toiletX ?? 510, tank=placement?510:610;
      box(toiletX-240,-180,480,655,210);
      box(toiletX-tank/2,-260,tank,150);
    } else if (["guest","master","bed","senior"].includes(key)) {
      const top=key==="guest"?-1370:-1040;
      box(-820,top,1640,2080,65);
      for (const dx of [-680,65]) box(dx,top+130,620,400,90);
      path(`M-820 ${top+840}h1640 M-820 ${top+925}h1640`,line);
    } else if (key==="storage") {
      box(-950,-260,1900,520);
      path("M-310 -260v520M310 -260v520",line);
    } else if (key==="living" || key==="lounge") {
      rect(-1275,-1200,2550,2400,"#ebe7db",line,14,80);
      box(-1275,-1310,830,2620,125);
      for (const dy of [-1170,50]) box(-1030,dy,580,1120,80);
      box(-50,-625,680,1250,100);
    }
    if (placement) end();
    end();
  }

  const surface=id=>["kitchen","bath","stair"].includes(id)?"#e8eeeb":
    ["guest","master","bed","senior","study"].includes(id)?"#f2ebe0":"#f4f2ea";
  const regions=rooms.regions.map(room=>{
    const placement=place?.(room);
    const key=placement?.key ?? room.key;
    for (const r of room.rects) rect(r.x,r.y,r.w,r.h,surface(key));
    furnish(room,key,placement);
    return {room,key};
  });

  const stair=plan.stair;
  if (stair) {
    group(`translate(${stair.x} ${stair.y})`);
    for (let i=0;i<9;i++) path(`M0 ${960+i*(stair.d-960)/9}h${stair.w}`,"#a2ada6");
    path(`M${stair.w/2} 960V${stair.d}`,muted,42);
    path(`M${stair.w/4} ${stair.d-210}V550H${stair.w*3/4}V${stair.d-220}m-140-210 140 210 140-210`,muted,25);
    end();
  }

  const centre=bounds.x+bounds.w/2;
  group(`translate(${front?.pos ?? centre} ${bounds.y1})`);
  if (front?.steps) {
    for (let i=2;i>=0;i--) {
      const width=front.width+300*i;
      rect(-width/2,0,width,front.depth-560+280*i,"#edece5",muted,24);
    }
  } else if (front?.width || (!front && level)) {
    const width=front?.width ?? (style==="yun"?4500:5200);
    const depth=front?.depth ?? 1550;
    rect(-width/2,0,width,depth,"#edece5",muted,28);
    rect(75-width/2,0,width-150,depth-75,"none",muted);
    text(0,front?depth/2+100:875,"阳台",305,muted,550);
  } else if (!front) {
    for (let i=2;i>=0;i--) {
      const width=(style==="yun"?4500:5220)+360*i;
      rect(-width/2,0,width,1990+310*i,"#edece5",muted,24);
    }
    const column=plan.porch?.x??(style==="yun"?2060:2430);
    for (const x of [-column,column]) rect(x-180,(plan.porch?.y??1340)-180,360,360,ink);
    text(0,1080,"门廊",305,muted,550);
  }
  end();

  function leaf(hinge,y,dx,dy) {
    path(`M${hinge+dx} ${y}a${Math.abs(dx)} ${Math.abs(dx)} 0 0 ${dx*dy>0?1:0} ${-dx} ${dy}`,muted,20);
    path(`M${hinge} ${y}v${dy}`,ink,42);
  }
  for (const wall of geo.active) {
    const {w,ht}=wall;
    group(`translate(${wall.a.x} ${wall.a.y}) rotate(${Math.atan2(wall.u.y,wall.u.x)*180/Math.PI})`);
    for (const {s0,s1} of wall.solids) rect(s0,-ht,s1-s0,2*ht,ink);
    for (const {o,s0,s1} of wall.ops) {
      const span=s1-s0;
      if (o.type==="window") {
        rect(s0,-ht,span,ht*2,"#e7f3f2",ink,24);
        path(`M${s0} 0h${span}`,muted,24);
        const panes=span>2000?3:2;
        for (let i=1;i<panes;i++) path(`M${s0+i*span/panes} ${-ht}v${ht*2}`,muted,24);
      } else if (o.type==="sliding") {
        const panels=w.exterior?4:2;
        for (let i=0;i<panels;i++)
          rect(s0+i*span/panels,i%2?2:-50,span/panels,48,paper,ink,24);
      } else if (o.type==="double") {
        const side=w.exterior==="north"||w.exterior==="east"?1:-1;
        leaf(s0,side*ht,span/2,side*span/2);
        leaf(s1,side*ht,-span/2,side*span/2);
      } else if (o.type==="door") {
        // Convert the compass direction to the wall's local normal.
        const normal={east:wall.n.x,west:-wall.n.x,north:-wall.n.y,south:wall.n.y};
        const side=normal[o.into] || (w.id==="northHall"?-1:1);
        const reverse=o.hinge==="to";
        leaf(reverse?s1:s0,side*ht,reverse?-span:span,side*span);
      }
    }
    end();
  }

  for (const {key,room:{labels,bb,area}} of regions) {
    const x=bb.x+bb.w/2, y=bb.y+bb.h/2;
    if (place) {
      const metres=mm=>(mm/1000).toFixed(mm%10?3:2);
      const dims=metres(bb.w)+"×"+metres(bb.h)+" m";
      // Keep the annotation clear of the door leaves in the two small baths.
      const compact=key==="bath" && bb.h<2500;
      const cy=compact?bb.y+(labels[0].id==="ensuite"?450:660):y;
      const width=Math.min(bb.w-60,1750);
      parts.push('<g opacity=".82">');
      rect(x-width/2,cy-(compact?402:505),width,compact?800:1010,surface(key),"none",0,55);
      end();
      const nameSize=Math.min(compact?275:322,width/labels[0].name.length);
      text(x,cy-(compact?120:175),labels[0].name,nameSize,ink,620);
      text(x,cy+(compact?123:145),area.toFixed(1)+" m²",compact?235:263,muted);
      text(x,cy+(compact?355:428),dims,Math.min(238,width/(dims.length*.55)),muted);
      continue;
    }
    parts.push('<g opacity=".90">');
    rect(x-640,y-405,1280,835,surface(key),"none",0,55);
    end();
    text(x,y-38,labels[0].name,340,ink,620);
    text(x,y+333,area.toFixed(1)+" m²",282,muted);
  }

  // Outer dimensions reference finished faces. The three front bays use axes.
  function dimension(stops,y,from,overall) {
    const tone=overall?ink:muted;
    path(`M${stops[0]-150} ${y}H${stops.at(-1)+150}`,tone,16);
    for (const [i,x] of stops.entries()) {
      path(`M${x} ${from}V${y+(y<from?-145:145)}`,"#96a49c",15);
      path(`M${x-77} ${y+77}l154 -154`,tone,34);
      if (i) text((x+stops[i-1])/2,y-95,Math.round(x-stops[i-1]),overall?324:300,tone,overall?630:520);
    }
  }
  dimension([bounds.x,bounds.x1],-830,-205,true);
  group("rotate(-90)");
  dimension([-bounds.y1,-bounds.y],-920,-210,true);
  end();
  const movable=plan.editable.map(({id})=>geo.walls.get(id));
  const gap=front?front.depth+690:3090;
  dimension([0,...movable.map(w=>w.a.x),geo.walls.get("east").a.x],bounds.y1+gap,bounds.y1+(front?front.depth+70:level?1640:2680),false);
  group(`translate(${bounds.x1+1010} 930)`);
  text(0,-520,"N",320,ink,600);
  path("M0 -340L-230 410 0 270 230 410Z",ink,28);
  path("M0 -340L-230 410 0 270Z",ink,18,ink);
  end();

  // A null selection requests a clean drawing for export.
  if (front && selectedWall===null) return parts.join("");
  for (const {w,a,b,solids} of movable) {
    const active=w.id===selectedWall;
    parts.push(`<g transform="translate(${a.x} ${a.y})" data-wall="${w.id}" style="cursor:ew-resize">`);
    parts.push(`<rect x="-285" width="570" height="${b.y-a.y}" fill="none" pointer-events="all"/>`);
    for (const {s0,s1} of solids) {
      if (active) rect(-130,s0,260,s1-s0,"#becec1");
      rect(-70,s0,140,s1-s0,green);
    }
    group("translate(0 840)");
    parts.push(`<circle r="386" fill="${active?green:"#ffffff"}" stroke="${green}" stroke-width="42"/>`);
    path("M-215 0H215 M-84 -131L-215 0 -84 131 M84 -131L215 0 84 131",active?"white":green,55);
    end();
    end();
  }
  return parts.join("");
}
