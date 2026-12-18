// The editor uses millimetres in plan. Its mesh helpers take metres, with Y up
// and the bottom of each box at the supplied elevation.
const stone="#bdb5a5", plaster="#f5f2e8", bronze="#38362e", timber="#925c39";
const slate="#394348", silver="#807f75", paper="#ece7da";
const {box, cylinder, sphere}=T;
function part(parent,name,x=0,y=0,z=0) {
  const group=new T.Group();
  group.name=name;
  group.position.set(x,y,z);
  parent.add(group);
  return group;
}

function bar(parent,a,b,r,color) {
  const start=new T.Vector(...a), end=new T.Vector(...b);
  const rod=cylinder(parent,r,r,start.distanceTo(end),0,0,0,color,8);
  rod.position.lerpVectors(start,end,.5);
  rod.quaternion.setFromUnitVectors(new T.Vector(0,1,0),end.sub(start).normalize());
}

// Reflections are an illustrative material, independent of the actual openings.
let glazing;
function glass() {
  if (glazing) return glazing;
  if (typeof document==="undefined") return "#54656b";
  const canvas=document.createElement("canvas");
  canvas.width=256;canvas.height=256;
  const ctx=canvas.getContext("2d"), g=ctx.createLinearGradient(0,0,35,256);
  for (const [y,color] of [[0,"#7e939a"],[.39,"#a8bac0"],[.55,"#8c9e9c"],[.6,"#5c706c"],[1,"#273334"]])
    g.addColorStop(y,color);
  ctx.fillStyle=g;ctx.fillRect(0,0,256,256);
  ctx.fillStyle="#19211e55";
  for (let i=0;i<128;i++) ctx.fillRect(i*2,158+12*Math.sin(i/9)+5*Math.sin(i/3)+6*Math.sin(i*23),2,110);
  ctx.fillStyle="#f8ede233";
  for(let i=0;i<14;i++) for(const x of [6*i,252-6*i]) ctx.fillRect(x,0,3,256);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGB;
  glazing=new T.Basic({map,color:"#a7b1b4"});
  return glazing;
}

function fillOpening(group,o,side,classic) {
  const w=o.width/1000, h=(o.head-o.sill)/1000;
  if(o.type==="hole")return;
  const sign=side==="north"||side==="east"?-1:1;
  if (o.type==="double") {
    box(group,w,h,.09,0,0,0,"#573422");
    for(const s of [-1,1]) {
      box(group,w/2-.07,h-.12,.06,s*w/4,.06,.052,timber);
      for(let i=0;i<7;i++)box(group,.012,h-.32,.012,s*(.09+i*.116),.16,.086,"#70401f");
      box(group,.036,.75,.065,s*.10,.75,.12,"#e3b867");
    }
  } else {
    box(group,w,h,.045,0,0,0,glass());
    const panes=o.type==="sliding"?4:w>2?3:2;
    for(let i=1;i<panes;i++)
      box(group,.043,h,.107,w*(i/panes-.5),0,0,bronze);
    if(classic || w<2)box(group,w,.047,.105,0,h-.46,0,bronze);
    if(classic && side==="south") {
      for(const s of [-1,1])box(group,.022,.41,.11,s*(w/2-.15),h-.42,0,bronze);
    }
  }
  for (const s of [-1,1])box(group,.065,h,.145,s*(w-.065)/2,0,0,bronze);
  for (const y of [0,h-.065])box(group,w,.065,.15,0,y,0,bronze);
  if(o.sill>0) box(group,w+.13,.083,.25,0,-.063,sign*.125,side==="south"?bronze:stone);
  if(side!=="south")return;
  const trim=classic?timber:bronze;
  for(const s of [-1,1])box(group,.105,h+.13,.17,s*(w+.105)/2,-.03,.155,trim);
  box(group,w+.22,.11,.17,0,h,.155,trim);
  if(o.type==="double") {
    for(const s of [-1,1]){
      const x=s*1.34;
      box(group,.23,.66,.14,x,1.26,.17,bronze);
      box(group,.16,.56,.13,x,1.31,.23,"#ffdf9c");
      box(group,.02,.56,.02,x,1.31,.30,bronze);
    }
  }
}

function walls(parent,model,i,cut,makeOpening=fillOpening) {
  const top=cut?1.18:model.plan.height/1000;
  for(const w of model.geo.active) {
    const g=part(parent,"wall-"+i+"-"+w.w.id,w.a.x/1000,0,w.a.y/1000);
    g.rotation.y=-Math.atan2(w.u.y,w.u.x);
    const t=w.w.t/1000;
    const paint=cut&&["left","right"].includes(w.w.id)?"#438471":
      w.w.exterior && model.plan.paint || plaster;
    for(const {s0,s1} of w.solids)
      box(g,(s1-s0)/1000,top,t,(s0+s1)/2000,0,0,paint);
    for(const {o} of w.ops) {
      const width=o.width/1000, x=o.pos/1000;
      const sill=o.sill/1000, head=o.head/1000;
      if (sill>0) box(g,width,Math.min(sill,top),t,x,0,0,paint);
      if (head<top) box(g,width,top-head,t,x,head,0,paint);
      if (!w.w.exterior) continue;
      if(cut) {
        if (sill && sill<top)box(g,width,.05,.15,x,sill,0,slate);
      } else {
        makeOpening(part(g,"opening-"+i+"-"+o.id,x,sill,0),o,w.w.exterior,model.plan.style==="yun");
      }
    }
  }
}

function roof(parent,d,classic,{eave=6.58,rise=2.08,ridge,width=12,tiles}={}) {
  const g=part(parent,"roof",(width-.24)/2,eave,d/2);
  g.scale.x=width/12;
  if(!classic){
    const flat=part(g,"flat");
    box(flat,13,.32,d+1.45,0,0,.14,plaster);
    box(flat,12.85,.12,d+1.32,0,-.12,.14,bronze);
    box(flat,12.18,.1,d+.42,0,.32,0,tiles||stone);
    for(const s of [-1,1]){
      box(flat,12.3,.34,.16,0,.32,s*(d/2+.16),plaster);
      box(flat,.16,.34,d+.2,s*6.06,.32,0,plaster);
    }
    return;
  }
  const hip=part(g,"hip");
  const x=6.83,z=d/2+.96,y=rise,r=ridge??(x-z+.68);
  box(hip,x*2-.18,.15,z*2-.18,0,-.16,0,timber);
  box(hip,x*2,.11,z*2,0,-.04,0,tiles||slate);
  box(hip,12.66,.14,d+.93,0,-.29,0,bronze);
  // Build four pitched surfaces and the actual raised tile seams on each face.
  function slope(a,b,c,e,steps) {
    const geo=new T.Geometry().setFromPoints([a,b,c,a,c,e].map(p=>new T.Vector(...p)));
    geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,T.Material(tiles||slate,.9,0,{side:T.DoubleSide}));
    mesh.castShadow=mesh.receiveShadow=true;
    hip.add(mesh);
    for(let i=1;i<steps;i++){
      const u=i/steps;
      const left=Math.min(u,1-u)*steps;
      const t=Math.min(1,left/((steps-(c[0]-e[0])/.155)/2));
      const foot=a.map((v,j)=>v+(b[j]-v)*u);
      const tip=[foot[0],t*y,foot[2]];
      if (a[0]===b[0]) tip[0]=a[0]+t*(e[0]-a[0]);
      else tip[2]=a[2]*(1-t);
      bar(hip,foot,tip,.026,tiles||"#566064");
    }
  }
  for (const s of [-1,1]) {
    slope([-x,0,s*z],[x,0,s*z],[r,y,0],[-r,y,0],88);
    slope([s*x,0,-z],[s*x,0,z],[s*r,y,0],[s*r,y,0],Math.round(2*z/.155));
    for (const side of [-1,1]){
      bar(hip,[s*x,.09,side*z],[s*r,y+.08,0],.105,"#2b363a");
      bar(hip,[s*x,.09,side*z],[s*(x+.18),.17,side*(z+.19)],.082,slate);
    }
  }
  bar(hip,[-r-.26,y+.08,0],[r+.26,y+.08,0],.14,"#2b363a");
  for (const s of [-1,1])bar(hip,[s*(r+.18),y+.08,0],[s*(r+.47),y+.23,0],.12,slate);
}

function balcony(parent,d,classic,spec) {
  const w=classic?4.5:5.2;
  const g=part(parent,"balcony",spec?spec.pos/1000:5.88,0,d+.12);
  if (spec) g.scale.set(spec.width/(w*1000),1,spec.depth/1550);
  box(g,w,.24,1.55,0,-.24,.775,plaster);
  box(g,w+.04,.06,1.57,0,-.23,.785,bronze);
  const rail=classic?bronze:"#607877";
  if(classic) {
    for(let i=-15;i<=15;i++)box(g,.032,.91,.04,i*.14,.07,1.49,bronze);
    box(g,w-.12,.055,.06,0,.12,1.49,bronze);
  } else {
    const panel=T.Material("#96bbbd",.24,.1,{transparent:true,opacity:.5});
    box(g,w-.1,.94,.03,0,.04,1.49,panel);
  }
  for(const s of [-1,1]){
    for(let j=0;j<=10;j++)box(g,.04,.98,.04,s*(w/2-.06),0,.14*j+.09,rail);
    box(g,.08,.075,1.5,s*(w/2-.06),.96,.75,bronze);
    box(g,.105,1.04,.1,s*(w/2-.07),0,1.48,bronze);
  }
  box(g,w,.08,.09,0,.96,1.49,bronze);
}

function porch(root,d,classic,posts) {
  const parent=part(root,"porch");
  for(let j=0;j<3;j++)box(parent,(classic?4.5:5.22)+j*.36,.12,2.14+j*.31,5.88,-.12*(j+1),d+1.04+j*.155,paper);
  const x=posts?posts.x/1000:classic?2.06:2.43;
  const z=posts?posts.y/1000+.12:1.46;
  for(const s of [-1,1]) box(parent,.36,posts?posts.height/1000:.48,.36,5.88+s*x,0,d+z,posts?stone:silver);
}

function trim(parent,d,classic) {
  box(parent,12.1,.36,d+.34,5.88,-.36,d/2,stone);
  box(parent,12.36,.16,d+.6,5.88,3.20,d/2,plaster);
  box(parent,12.39,.065,d+.63,5.88,3.12,d/2,bronze);
  for(const s of [-1,1]) {
    const x=5.88+s*(classic?2.06:2.43);
    box(parent,.275,3.16,.28,x,0,d+1.46,classic?timber:plaster);
    for(const h of [0,3.38]) {
      const slatStart=classic?2.55:2.23;
      for(let j=0;j<(classic?4:6);j++) {
        const px=5.88+s*(slatStart+.085*j);
        box(parent,.048,2.76,.155,px,h+.12,d+.19,timber);
      }
      box(parent,.27,3.18,.24,5.88+s*5.82,h,d+.1,classic?stone:bronze);
      box(parent,.27,3.18,.24,5.88+s*5.82,h,-.1,stone);
    }
    if(classic) {
      box(parent,.22,3.1,.25,x,3.38,d+.21,timber);
      box(parent,.32,.22,.33,x,6.16,d+.21,bronze);
    }
  }
  if (classic) {
    for(let i=0;i<46;i++)box(parent,.085,.13,.56,-.28+i*.274,6.28,d+.52,timber);
    for(const s of [-1,1])box(parent,4.05,.11,.48,5.88+s*4.08,2.89,d+.28,slate);
  } else {
    box(parent,5.19,.23,1.49,5.88,6.44,d+.85,plaster);
    box(parent,5.19,.07,1.45,5.88,6.37,d+.85,timber);
  }
}

function interior(parent,model,place) {
  const wood="#c49768", ivory="#fff9ec", moss="#759287";
  for(const r of model.rooms.regions) {
    const placement=place?.(r);
    const {x,y,w,h}=r.bb, id=placement?.key ?? r.labels[0].id;
    const room=part(parent,r.labels[0].id,(x+w/2)/1000,0,(y+h/2)/1000);
    const bedroom=["master","guest","senior","bed"].includes(id);
    const floor=bedroom?"#ddbd99":id==="bath"?"#acbfbe":id==="stair"?silver:"#e9decd";
    box(room,w/1000,.035,h/1000,0,-.025,0,floor);
    const shift=placement?placement.dy/1000:id==="guest"?-.33:id==="study"?-.32:0;
    const g=part(room,"furniture",0,0,shift);
    if (placement) g.scale.set(placement.sx,1,placement.sy);
    if (bedroom) {
      box(g,1.64,.34,2.08,0,.01,0,wood);
      box(g,1.61,.22,2.03,0,.35,0,ivory);
      box(g,1.64,.085,1.15,0,.565,.44,moss);
      for(const s of [-1,1])box(g,.62,.13,.4,s*.373,.57,-.71,ivory);
    } else if(id==="living"||id==="lounge"){
      box(g,2.55,.03,2.4,0,.01,0,"#d4c6ab");
      box(g,.83,.67,2.62,-.86,.03,0,moss);
      box(g,.2,.31,2.62,-1.17,.7,0,moss);
      for(const s of [-1,1])box(g,.62,.17,1.12,-.72,.56,s*.61,"#99ada0");
      box(g,.68,.42,1.25,.29,.04,0,wood);
    } else if(id==="kitchen"){
      box(g,.65,.9,3.44,-1.36,0,0,ivory);
      box(g,2.66,.9,.65,.32,0,-1.43,ivory);
      box(g,.75,.03,.44,.16,.90,-1.45,silver);
      for(const s of [-1,1])cylinder(g,.16,.16,.05,-1.36,.9,s*.24,bronze);
    } else if(id==="dining"||id==="study"){
      box(g,1.72,.12,.88,0,.72,0,wood);
      for(const s of [-1,1]) for(const t of [-1,1]){
        box(g,.11,.72,.11,s*.71,0,t*.32,wood);
        box(g,.47,.49,.44,s*.44,0,t*.77,moss);
      }
    } else if(id==="storage"){
      box(g,1.9,1.08,.52,0,0,0,wood);
      for(const x of [-.62,0,.62]) box(g,.6,1,.035,x,.035,.25,ivory);
    } else if(id==="bath"){
      box(g,1.46,.73,.53,0,0,-1.4,ivory);
      cylinder(g,.24,.17,.49,(placement?.toiletX ?? 510)/1000,0,.15,ivory).scale.z=1.36;
    } else if(id==="stair"){
      // The low section represents the flight direction, not a rise/run detail.
      const run=model.plan.stair.d/1000-.96;
      // In the courtyard section the first tread starts at the landing edge.
      const start=(placement ? .48 : .96)-run/2;
      for(let i=0;i<9;i++) for(const s of [-1,1]) {
        const rise=placement ? (s<0?9-i:10+i)*.06 : .04+(s===1?9-i:i+1)*.07;
        box(g,1.08,rise,run/9,s*.56,0,start+(i+.5)*run/9,paper);
      }
      box(g,2.25,.55,.96,0,0,-run/2,stone);
    }
  }
}

function villaBuilding(floors,view) {
  const group=new T.Group(), cut=view!=="whole";
  const classic=floors[0].plan.style==="yun";
  const d=(floors[0].plan.depth-240)/1000;
  for(const [i,model] of floors.entries()) {
    if(cut && view!==String(i))continue;
    const storey=part(group,"level-"+i,0,cut?0:i*3.38);
    box(storey,12,.18,d+.24,5.88,-.18,d/2,paper);
    walls(storey,model,i,cut);
    if (i===1) balcony(storey,d,classic);
    else porch(storey,d,classic);
    if (cut) interior(storey,model);
  }
  if(!cut) {
    trim(group,d,classic);
    roof(group,d,classic);
  }
  return group;
}
