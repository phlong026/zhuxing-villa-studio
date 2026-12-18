// All dimensions are millimetres. The exterior and its openings belong to the
// uploaded case. Only partitions and their own doorways are generated here.
function caseProjects(brief,shell) {
  const {levels,bedrooms,baths,halls,width,depth}=brief;
  if (![1,2,3].includes(levels) || shell.length!==levels ||
      shell.some(m=>m.geo.bounds.w!==width || m.geo.bounds.h!==depth))
    throw Error("请核对外墙尺寸与立面层数。");
  if (![1,2].includes(halls) || !Number.isInteger(bedrooms) || bedrooms<1 || bedrooms>4*levels ||
      !Number.isInteger(baths) || baths<1 || baths>3*levels)
    throw Error("请按每层最多 4 卧、3 卫及全屋 1 或 2 厅调整房间需求。");
  const projects={};
  for (const [code,name] of [["A","动静分区"],["B","会客优先"],["C","首层起居"]]) {
    const layout=caseGrid(code,brief,shell);
    const floors=shell.map((m,i)=>caseFloor(layout,i,m,brief));
    const core=levels===1?"单层布局":["西侧楼梯","中置楼梯","东侧楼梯"]["ABC".indexOf(code)];
    const description=core+" · "+layout.beds.map((n,i)=>(i+1)+" 层 "+n+" 卧 "+layout.baths[i]+" 卫").join(" · ");
    projects[code]={name,description,floors,warnings:caseWarnings(floors)};
  }
  return projects;
}

function caseOpenings(shell,side) {
  return shell.flatMap(m=>m.geo.active.filter(w=>w.w.exterior===side).flatMap(w=>w.ops));
}

// Position all rear partitions together. A common axis across levels keeps
// the stair opening aligned. Prefer solid wall even if that changes bay widths.
function caseRearAxes(width,columns,ops,bath=1440) {
  const limits={bath,stair:2060,room:2000};
  const minimum=columns.reduce((s,c)=>s+limits[c],0);
  if (minimum>width && bath>1240) return caseRearAxes(width,columns,ops,1240);
  if (minimum>width)
    throw Error("当前面宽容纳不了这些卧室和卫生间，请减少房间、增加楼层或调整面宽。");
  const weights=columns.map(c=>c==="bath"?2:c==="stair"?3:5);
  const share=(width-minimum)/weights.reduce((a,b)=>a+b,0);
  let ideal=0;
  // A 20 mm search grid plus opening edges allows narrow, off-grid jambs.
  const grid=new Set([0,width]);
  for (let x=20;x<width;x+=20) grid.add(x);
  for (const {s0,s1} of ops) {
    grid.add(Math.floor(s0-70));
    grid.add(Math.ceil(s1+70));
  }
  const xs=[...grid].filter(x=>x>0 && x<width).sort((a,b)=>a-b);
  let previous=[{x:0,score:0,path:[0]}];
  for (const [i,c] of columns.entries()) {
    ideal+=limits[c]+weights[i]*share;
    const last=i===columns.length-1, next=[];
    let k=0,best;
    for (const x of last?[width]:xs) {
      while (k<previous.length && previous[k].x<=x-limits[c]) {
        if (!best || previous[k].score<best.score) best=previous[k];
        k++;
      }
      if (!best) continue;
      const clashes=last?0:ops.filter(o=>x>o.s0-60 && x<o.s1+60).length;
      next.push({x,score:best.score+clashes*1e10+(x-ideal)**2,path:[...best.path,x]});
    }
    previous=next;
  }
  // Only shrink service bays when needed to fit the site or avoid a window.
  if (previous[0].score>=1e10 && bath>1240) return caseRearAxes(width,columns,ops,1240);
  return previous[0].path;
}

function caseGrid(code,brief,shell) {
  const {levels,bedrooms,halls,width,depth}=brief;
  const beds=Array(levels).fill(0),baths=Array(levels).fill(0);
  beds[0]=levels===1?bedrooms:Math.max(bedrooms-4*(levels-1),Math.min(bedrooms,code==="C"?2:1));
  for (let i=0;i<bedrooms-beds[0];i++) beds[1+i%(levels-1)]++;
  for (let i=0;i<brief.baths;i++) baths[i<levels?i:(i+(code==="A"?0:1))%levels]++;
  // Front row has three bays. Keep two free for bedrooms upstairs so the
  // balcony generally remains communal, and put the kitchen on the north.
  const roomCount=Math.max(2,beds[0]+halls+1-3,...beds.slice(1).map(n=>n-2));
  const columns=Array(roomCount).fill("room");
  if (levels>1) columns.splice(code==="A"?0:code==="B"?1:columns.length,0,"stair");
  const bathCount=Math.max(...baths);
  for (let i=0;i<bathCount;i++) {
    const pos=bathCount===1 && code!=="B"?columns.length-1:Math.min(1+2*i,columns.length);
    columns.splice(pos,0,"bath");
  }
  const rear=caseRearAxes(width-240,columns,caseOpenings(shell,"north"));
  const sides=[...caseOpenings(shell,"west"),...caseOpenings(shell,"east")];
  const d=depth-240;
  const target=(d-1360)*({A:.5,B:.424,C:.47})[code];
  let score=Infinity,north,south;
  for (let n=3300;n<=d-4300;n+=20) for (let span=1260;span<=1560;span+=60) {
    if (n+span>d-3000) continue;
    const clashes=sides.filter(o=>[n,n+span].some(y=>y>o.s0-60 && y<o.s1+60)).length;
    const cost=clashes*1e6+Math.abs(n-target)+Math.abs(span-1380);
    if (cost<score) {score=cost;north=n;south=n+span;}
  }
  if (!north) throw Error("进深不足，无法安排过道和前后两排房间。");
  return {code,beds,baths,columns,rear,north,south};
}

// Work within one continuous strip of solid wall. During a drag a partition
// cannot jump through a window to another strip.
function caseFrontBay(id,w,ops,ratio) {
  const left=id==="left",edge=Math.round(w*.26),inner=Math.round(w*.395);
  const lo=left?edge:w-inner,hi=left?inner:w-edge;
  const target=Math.round(w*ratio);
  let ranges=[[lo,hi]];
  for (const {s0,s1} of ops) {
    ranges=ranges.flatMap(([a,b])=>[[a,Math.min(b,Math.floor(s0-70))],[Math.max(a,Math.ceil(s1+70)),b]])
      .filter(([a,b])=>a<=b);
  }
  const distance=([a,b])=>Math.max(0,a-target,target-b)+Math.max(0,300-b+a)*3;
  const [min,max]=ranges.sort((a,b)=>distance(a)-distance(b))[0] || [lo,hi];
  const margin=Math.min(180,Math.floor((max-min)/2));
  return {id,min,max,x:Math.max(min+margin,Math.min(max-margin,target))};
}

function caseFloor(layout,index,source,brief) {
  const {code,columns,rear,north,south}=layout;
  const plan=structuredClone(source.plan), w=brief.width-240, d=brief.depth-240;
  const upper=index>0, ops=caseOpenings([source],"south");
  const left=caseFrontBay("left",w,ops,{A:.32,B:.375,C:.343}[code]);
  const right=caseFrontBay("right",w,ops,{A:.67,B:.69,C:.626}[code]);
  const front=[0,left.x,right.x,w];
  plan.editable=[left,right].map(({id,min,max})=>({id,min,max}));
  plan.brief={...brief};
  delete plan.stair;
  function wall(id,x1,y1,x2,y2) {
    const a="case-"+id+"-a", b="case-"+id+"-b";
    plan.nodes.push({id:a,x:x1,y:y1},{id:b,x:x2,y:y2});
    plan.walls.push({id,a,b,t:120,status:"existing"});
  }
  function open(wall,pos,width,type,into) {
    plan.openings.push({id:wall+"-"+pos,wall,pos,width,type,into,hinge:"from",sill:0,head:2200});
  }
  wall("northHall",0,north,w,north);
  wall("southHall",0,south,w,south);
  wall("left",left.x,south,left.x,d);
  wall("right",right.x,south,right.x,d);
  for (const x of rear.slice(1,-1)) wall("rear"+x,x,0,x,north);
  plan.rooms.push({id:"corridor",kind:"corridor",name:"过道",x:w/2,y:(north+south)/2});

  // Keep entry and balcony doors in public space. Assign roles to bays,
  // independently of the geometry of the customer's uploaded exterior.
  const door=ops.find(({o})=>o.type!=="window");
  const entry=door?front.slice(1).findIndex(x=>x>door.o.pos):1;
  const wings=[0,2,1].filter(i=>i!==entry);
  const frontKinds=[],backKinds=[];
  let beds=layout.beds[index],baths=layout.baths[index];
  const spare=columns.filter(c=>c==="room").length+3-beds-brief.halls-1;
  if (upper) {
    frontKinds[entry]="lounge";
    for (const i of wings) {
      frontKinds[i]=beds>0?"bedroom":"study";
      if (beds>0) beds--;
    }
  } else {
    const halls=brief.halls===2?["living","dining"]:["living"];
    frontKinds[entry]=spare>0?"entry":halls.pop();
    if (code==="C") wings.reverse();
    for (const i of wings) {
      if (beds && (code==="C" || !halls.length || (code==="A" && frontKinds.includes("living")))) {
        frontKinds[i]="bedroom"; beds--;
      } else if (halls.length) frontKinds[i]=halls.shift();
      else frontKinds[i]="study";
    }
    backKinds.push(...halls,"kitchen");
  }
  backKinds.push(...Array(beds).fill("bedroom"));
  const rearKinds=columns.map(c=>{
    if (c==="stair") return c;
    if (c==="bath") return baths-- > 0?"bath":"storage";
    return backKinds.shift() || (upper?"study":"storage");
  });
  const names={bedroom:"卧室",study:"书房",lounge:"休闲区",kitchen:"厨房",storage:"储藏室",
    stair:"楼梯间",bath:"卫生间",living:brief.halls===1?"客餐厅":"客厅",dining:"餐厅",entry:"玄关"};
  const serial={};
  function addRoom(kind,x,y) {
    const n=serial[kind]=(serial[kind]||0)+1;
    const senior=kind==="bedroom" && !upper && brief.senior && n===1;
    const id=senior?"senior":kind+(n>1?n:"");
    const name=senior?"老人房":names[kind]+(n>1?n:"");
    plan.rooms.push({id,name,kind,x,y});
  }
  for (const [i,kind] of frontKinds.entries()) {
    const a=[0,left.max,right.max][i], b=[left.min,right.min,w][i];
    const passage=["entry","living","dining","lounge"].includes(kind);
    const x=Math.round((a+b)/2);
    addRoom(kind,x,(south+d)/2);
    open("southHall",x,passage?Math.min(2200,b-a-480):950,passage?"hole":"door","south");
  }
  for (const [i,kind] of rearKinds.entries()) {
    const a=rear[i],b=rear[i+1],x=Math.round((a+b)/2);
    addRoom(kind,x,north/2);
    const type=kind==="kitchen"?"sliding":["stair","living","dining"].includes(kind)?"hole":"door";
    open("northHall",x,type==="door"?860:Math.min(2100,b-a-340),type,"north");
  }
  if (code==="B" && !upper) {
    for (const [id,i] of [["left",0],["right",1]])
      if (frontKinds.slice(i,i+2).every(k=>["entry","living","dining"].includes(k)))
        open(id,Math.round((d-south)/2),Math.min(3200,d-south-900),"hole","east");
  }
  const model=villaGeometry(plan);
  const stair=model.rooms.regions.find(r=>r.key==="stair");
  if (stair) {
    const {x,y,w,h}=stair.bb;
    plan.stair={x,y,w,d:h};
  }
  return model;
}

function caseMove(model,id,axis) {
  const limit=model.plan.editable.find(e=>e.id===id);
  if (!limit) throw Error("立面和楼梯已锁定，请选择前排隔墙。");
  if (!Number.isInteger(axis)) throw Error("请输入整数毫米。");
  if (axis<limit.min || axis>limit.max ||
      caseOpenings([model],"south").some(o=>axis>o.s0-60 && axis<o.s1+60))
    throw Error("隔墙超出可调范围或压住门窗，请在 "+limit.min+" 至 "+limit.max+" 毫米间调整。");
  return studioTransform3D(model,{kind:"wall",id},{axis});
}

// Re-check the actual edited polygons and opening centres, not just a list of
// intended room names. This also runs after a case is reopened.
function caseWarnings(floors) {
  if (!Array.isArray(floors) || !floors.length ||
      floors.some(m=>!m?.plan?.brief || !m.geo || !m.rooms)) return ["缺少楼层或需求，请重新生成。"];
  const warnings=[];
  const brief=floors[0].plan.brief;
  const all=floors.flatMap(m=>m.plan.rooms);
  const count=kind=>all.filter(r=>r.kind===kind).length;
  if (floors.length!==brief.levels || count("bedroom")!==brief.bedrooms ||
      count("bath")!==brief.baths || count("living")!==1 || count("dining")!==brief.halls-1 ||
      count("kitchen")!==1 || !!brief.senior!==floors[0].plan.rooms.some(r=>r.id==="senior" && r.kind==="bedroom"))
    warnings.push("楼层或房间数量不符，请重新生成。");
  for (const [i,{plan,geo,rooms}] of floors.entries()) {
    const warn=message=>warnings.push((i+1)+" 层 · "+message);
    if (geo.bounds.w!==brief.width || geo.bounds.h!==brief.depth) warn("外墙尺寸与需求不符。");
    if (rooms.regions.length!==plan.rooms.length || rooms.regions.some(r=>r.labels.length!==1)) {
      warn("房间围合或房名归属异常，无法核实动线。");
      continue;
    }
    const byId=new Map(plan.rooms.map(r=>[r.id,r]));
    const graph=new Map(plan.rooms.map(r=>[r.id,new Set()]));
    const light=new Set(),clashes=new Set();
    let entrance;
    for (const wall of geo.active) {
      for (const {s0,s1,o} of wall.ops) {
        const adjacent=[-1,1].map(sign=>Ze(rooms,ke(wall,o.pos,sign*(wall.ht+80)))?.key).filter(Boolean);
        if (wall.w.exterior) {
          const room=byId.get(adjacent[0]);
          if (o.type==="window" || o.type==="sliding" || o.type==="floorWindow") light.add(room?.id);
          if (wall.w.exterior==="south" && o.type!=="window" && o.type!=="floorWindow") {
            entrance=room?.id;
            if (room && !["entry","living","dining","lounge"].includes(room.kind))
              warn((i?"阳台":"入户")+"门通向"+room.name+"，请核对通行和私密性。");
          }
          for (const inner of geo.active) {
            if (inner.w.exterior || inner.u.x===wall.u.x) continue;
            for (const p of [inner.a,inner.b]) {
              const dx=p.x-wall.a.x,dy=p.y-wall.a.y;
              if (dx*wall.n.x+dy*wall.n.y!==0) continue;
              const at=dx*wall.u.x+dy*wall.u.y;
              if (at+inner.ht>s0 && at-inner.ht<s1)
                clashes.add({north:"北",south:"南",west:"西",east:"东"}[wall.w.exterior]);
            }
          }
        } else if (adjacent.length===2) {
          const [a,b]=adjacent;
          graph.get(a).add(b);
          graph.get(b).add(a);
        }
      }
    }
    if (clashes.size) warn("隔墙压住"+[...clashes].join("、")+"侧门窗洞口，请调整墙位或复核立面。");
    if (!i && !entrance) warn("缺少可识别的入户门，入口动线待确认。");
    if (i) {
      const doors=geo.active.filter(w=>w.w.exterior).flatMap(w=>w.ops.filter(({o})=>o.sill===0));
      const balcony=plan.balcony;
      const matched=doors.filter(({o,s0,s1})=>balcony && o.wall==="south" &&
        s0>=balcony.pos-balcony.width/2 && s1<=balcony.pos+balcony.width/2);
      if (balcony && !matched.length) warn("阳台范围内未找到完整门洞，请复核出入口和阳台位置。");
      if (matched.length<doors.length) warn("外门未对应阳台，请复核门窗类型、位置及外部平台。");
    }
    const stair=rooms.regions.find(r=>r.key==="stair")?.bb;
    if (floors.length>1) {
      const {x,y,w,d}=floors[0].plan.stair||{};
      if (!stair || !plan.stair || stair.x!==x || stair.y!==y || stair.w!==w || stair.h!==d ||
          plan.stair.x!==x || plan.stair.y!==y || plan.stair.w!==w || plan.stair.d!==d)
        warn("楼梯间缺失或上下层未对位。");
    }
    const start=i?"stair":entrance;
    if (start) {
      const seen=new Set([start]);
      for (const id of seen) for (const next of graph.get(id)||[]) seen.add(next);
      const lost=plan.rooms.filter(r=>!seen.has(r.id)).map(r=>r.name);
      if (lost.length) warn("从"+(i?"楼梯":"入户门")+"无法到达"+lost.join("、")+"。");
    }
    const dark=plan.rooms.filter(r=>["living","bedroom","dining","study","kitchen","bath"].includes(r.kind) &&
      !light.has(r.id)).map(r=>r.name);
    if (dark.length) warn(dark.join("、")+"未匹配外窗，请核对采光和通风。");
    if (!plan.rooms.some(r=>r.kind==="bath")) warn("本层无卫生间，需跨层使用。");
    const small=rooms.regions.filter(r=>{
      const kind=r.labels[0].kind;
      const target=kind==="bath"?1300:["living","bedroom"].includes(kind)?2400:0;
      return Math.min(r.bb.w,r.bb.h)<target;
    }).map(r=>r.labels[0].name);
    if (small.length) warn(small.join("、")+"净尺寸较紧，请核对家具与通行。");
  }
  return warnings;
}
