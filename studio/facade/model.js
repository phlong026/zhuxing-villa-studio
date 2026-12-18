// All coordinates are wall centre lines in mm. The unbroken outer walls own
// their openings, so moving a partition never scales or relocates a window.
function villaCheckDepth(depth) {
  if (!Number.isInteger(depth) || depth<9600 || depth>11400 || depth%100)
    throw Error("进深须在 9.6 到 11.4 米之间，以 0.1 米为步长。");
}

function villaGeometry(plan) {
  const geo=K1(plan);
  return {plan,geo,rooms:Fm(plan,geo)};
}

function villaFloors(style, depth=10200, shellOnly=false) {
  if (style!=="yun" && style!=="qing") throw Error("请选择已有的乡墅立面。");
  villaCheckDepth(depth);
  const south=depth-240;
  return [1,2].map(level=>{
    const upper=level===2;
    const plan={
      style,level,depth,height:3200,phase:"original",
      nodes:[],walls:[],openings:[],rooms:[],structs:[],furniture:[],
      editable:[{id:"left",min:3200,max:4000},{id:"right",min:7760,max:8560}],
      stair:{x:7420,y:120,w:2280,d:3520}
    };
    function node(x,y) {
      const match=plan.nodes.find(n=>n.x===x && n.y===y);
      if (match) return match.id;
      const id="n"+plan.nodes.length;
      plan.nodes.push({id,x,y});
      return id;
    }
    function wall(id,x1,y1,x2,y2,outer=false) {
      const w={id,a:node(x1,y1),b:node(x2,y2),t:outer?240:120,status:"existing"};
      if (outer) w.exterior=id;
      plan.walls.push(w);
    }
    function opening(wall,type,pos,width,sill=0,head=2200) {
      plan.openings.push({id:wall+"-"+pos,wall,type,pos,width,sill,head});
    }
    function room(id,name,x,y) {
      plan.rooms.push({id,name,x,y});
    }

    wall("north",0,0,11760,0,true);
    wall("south",0,south,11760,south,true);
    wall("west",0,0,0,south,true);
    wall("east",11760,0,11760,south,true);
    const pane=style==="yun"?[2200,530,2600]:[2500,180,2650];
    opening("south","window",1800,...pane);
    opening("south",upper?"sliding":"double",5880,upper?3000:1800,0,2500);
    opening("south","window",9960,...pane);
    for (const x of [1800,5480]) opening("north","window",x,1800,900,2500);
    opening("north","window",8560,1200,1000,2500);
    opening("north","window",10760,900,1500,2500);
    opening("west","window",1850,1500,900,2500);
    opening("east","window",1850,900,1500,2500);
    for (const side of ["west","east"]) opening(side,"window",7440,1800,700,2500);

    if (shellOnly) return {plan,geo:K1(plan)};

    wall("northHall",0,3700,11760,3700);
    wall("southHall",0,5000,11760,5000);
    for (const x of [3600,7360,9760]) wall("rear"+x,x,0,x,3700);
    wall("left",3600,5000,3600,south);
    wall("right",8160,5000,8160,south);
    opening("northHall",upper?"door":"sliding",2380,upper?900:1600);
    opening("northHall",upper?"door":"hole",5480,upper?900:2400);
    opening("northHall","hole",8560,2080);
    opening("northHall","door",10760,900);
    opening("southHall",upper?"door":"hole",2400,900);
    opening("southHall","hole",5880,2400);
    opening("southHall","door",9360,900);
    if (!upper) opening("left","hole",2400,2000);

    room(upper?"study":"kitchen",upper?"书房":"厨房",1800,1850);
    room(upper?"guest":"dining",upper?"客卧":"餐厅",5480,1850);
    room("stair","楼梯间",8560,1850);
    room("bath","卫生间",10760,1850);
    room("corridor","过厅",5880,4350);
    const front=(5000+south)/2;
    room(upper?"master":"living",upper?"主卧":"客厅",1800,front);
    room(upper?"lounge":"hall",upper?"家庭厅":"堂屋",5880,front);
    room(upper?"bed":"senior",upper?"次卧":"老人房",9960,front);
    return villaGeometry(plan);
  });
}

function villaMove(model, wallId, axis) {
  const limits=model.plan.editable.find(item=>item.id===wallId);
  if (!limits) throw Error("立面和楼梯间已固定，请选择前排隔墙。");
  if (!Number.isFinite(axis)) throw Error("请输入有效的隔墙位置数值。");
  if (!Number.isInteger(axis)) throw Error("请按整数毫米输入开间宽度。");
  if (axis<limits.min || axis>limits.max) {
    const min=wallId==="left"?limits.min:11760-limits.max;
    const max=wallId==="left"?limits.max:11760-limits.min;
    throw Error("超出立面门窗预留范围，请在 "+min+" 至 "+max+" 毫米之间调整开间。");
  }
  return studioTransform3D(model,{kind:"wall",id:wallId},{axis});
}

function villaDepth(floors, depth) {
  villaCheckDepth(depth);
  // Keep the stair core and both side windows anchored to the north. Stretch
  // only the front bays, preserving every partition edit on both floors.
  return floors.map(model=>{
    const plan=structuredClone(model.plan);
    const delta=depth-plan.depth;
    for (const n of plan.nodes) if (n.y===plan.depth-240) n.y+=delta;
    for (const r of plan.rooms) if (r.y>5000) r.y+=delta/2;
    plan.depth=depth;
    return villaGeometry(plan);
  });
}

// Compare each opening in world coordinates along its facade. Only the south
// plane may translate with depth. Side windows retain their north datum.
function villaSignature(floors) {
  return JSON.stringify(floors.map(({plan,geo})=>[
    plan.style,plan.level,plan.height,geo.bounds.x,geo.bounds.y,geo.bounds.w,
    geo.active.filter(w=>w.w.exterior).map(w=>{
      const position=point=>[point.x,point.y-(w.w.exterior==="south"?plan.depth:0)];
      return [w.w.exterior,position(w.a),w.w.t,...w.ops.map(({o})=>
        [o.type,position(ke(w,o.pos)),o.width,o.sill,o.head])];
    })
  ]));
}
