// Three room schedules share a single exterior. Each rear core is built on the
// same axes upstairs and down. The front partitions can slide independently.
function courtyardFloors(code,shell) {
  if (!["A","B","C"].includes(code)) throw Error("请先选择 A、B 或 C 方案。");
  const [north,south]=code==="A"?[4500,5820]:code==="B"?[3900,5200]:[4360,5700];
  return shell.map(({plan:source})=>{
    const plan=structuredClone(source);
    const upper=plan.level===2;
    const end=plan.depth-240;
    plan.editable=[{id:"left",min:3460,max:4100},{id:"right",min:7660,max:8300}];
    function node(x,y) {
      const id="n"+plan.nodes.length;
      plan.nodes.push({id,x,y});
      return id;
    }
    function wall(id,x1,y1,x2,y2) {
      plan.walls.push({id,a:node(x1,y1),b:node(x2,y2),t:120,status:"existing"});
    }
    function opening(wall,pos,width,type="door",into="north") {
      plan.openings.push({id:wall+"-"+pos,wall,pos,width,type,sill:0,head:2200,into,hinge:"from"});
    }
    function room(id,name,kind,x,y=north/2) {
      plan.rooms.push({id,name,kind,x,y});
    }
    function rear(...axes) {
      for (const x of axes) wall("rear"+x,x,0,x,north);
    }
    function stair(x,width) {
      room("stair","楼梯间","stair",x);
      opening("northHall",x,width,"hole");
    }
    function bath(x) {
      room("bath","公卫","bath",x);
      opening("northHall",x,860);
    }
    wall("northHall",0,north,11760,north);
    wall("southHall",0,south,11760,south);
    room("corridor","过道","corridor",5880,(north+south)/2);

    if (code==="A") {
      // Both ground-floor bathrooms occupy one bay. Only the bedroom has
      // a door to the northern half, only the corridor to the southern half.
      rear(3440,6940,8400);
      stair(1720,2980);
      if (upper) {
        room("study","书房","study",5190);
        opening("northHall",4520,900);
        bath(7670);
        room("guest","客卧","bedroom",10080);
      } else {
        room("kitchen","厨房","kitchen",5190);
        opening("northHall",5190,1600,"sliding");
        wall("wet",6940,2300,8400,2300);
        room("ensuite","独卫","bath",7670,1210);
        opening("rear8400",1470,900,"door","west");
        room("bath","公卫","bath",7670,3400);
        opening("northHall",7670,860);
        room("senior","老人房","bedroom",10080);
      }
      opening("northHall",9270,1000);
    } else if (code==="B") {
      rear(3360,4820,6940);
      stair(5880,1800);
      if (upper) {
        rear(8400);
        bath(1680);
        room("storage","储藏室","storage",4090);
        opening("northHall",4090,860);
        room("ensuite","主卫","bath",7670);
        opening("rear8400",2900,860,"door","west");
        room("master","主卧","bedroom",10080);
        opening("northHall",10800,900);
      } else {
        bath(4090);
        room("senior","老人房","bedroom",1680);
        opening("northHall",2450,1000);
        room("kitchen","厨房","kitchen",9350);
        opening("northHall",9350,1900,"sliding");
      }
    } else {
      rear(6940,8400);
      stair(10080,2980);
      if (upper) {
        rear(3360,4820);
        room("master","主卧","bedroom",1680);
        opening("northHall",1040,900);
        room("ensuite","主卫","bath",4090);
        opening("rear3360",3200,860,"door","east");
        bath(5880);
        room("storage","储藏室","storage",7670);
        opening("northHall",7670,860);
      } else {
        bath(7670);
        rear(3980);
        room("living","客厅","living",1990);
        opening("northHall",2150,2500,"hole");
        room("kitchen","厨房","kitchen",5460);
        opening("northHall",5460,1600,"sliding");
      }
    }

    const [left,right]=code==="A"?[3900,8120]:code==="B"?[4060,8000]:[3780,7980];
    wall("left",left,south,left,end);
    wall("right",right,south,right,end);
    const front=(end+south)/2;
    if (upper) {
      if (code==="A") room("master","主卧","bedroom",left/2,front);
      if (code==="B") room("guest","客卧","bedroom",left/2,front);
      if (code==="C") room("study","书房","study",left/2,front);
      if (code==="C") room("lounge","休闲区","lounge",5880,front);
      else room("tea","茶室","study",5880,front);
      room("bed","次卧","bedroom",(right+11760)/2,front);
      opening("southHall",2450,900,"door","south");
      opening("southHall",9360,900,"door","south");
    } else if (code==="C") {
      room("guest","次卧","bedroom",left/2,front);
      room("dining","餐厅","dining",5880,front);
      room("senior","老人房","bedroom",(right+11760)/2,front);
      opening("southHall",2450,900,"door","south");
      opening("southHall",9360,1000,"door","south");
    } else {
      room("living","客厅","living",left/2,front);
      room("entry","玄关","entry",5880,front);
      room("dining","餐厅","dining",(right+11760)/2,front);
      opening("left",(end-south)/2,code==="B"?3200:2200,"hole");
      opening("right",(end-south)/2,2200,"hole");
      opening("southHall",9380,1600,"hole");
    }
    opening("southHall",5880,2300,"hole");
    const model=villaGeometry(plan);
    const {x,y,w,h}=model.rooms.regions.find(r=>r.key==="stair").bb;
    plan.stair={x,y,w,d:h};
    return model;
  });
}

// Only the twelve partition coordinates can vary. Replaying through villaMove
// gives a reopened copy the same range checks as a new edit.
function courtyardProjects(shell,saved=""){
  const projects={};
  const axes=saved?saved.split(",").map(Number):[];
  if(saved && axes.length!==12)throw Error("三案的隔墙位置记录不完整。");
  for(const code of ["A","B","C"]){
    const floors=courtyardFloors(code,shell).map(model=>{
      if(saved)for(const {id} of model.plan.editable){
        const x=axes.shift();
        if(model.geo.walls.get(id).a.x!==x)model=villaMove(model,id,x);
      }
      return model;
    });
    projects[code]={floors,edits:[]};
  }
  return projects;
}

function courtyardSave(projects){
  return ["A","B","C"].flatMap(code=>projects[code].floors.flatMap(m=>
    m.plan.editable.map(({id})=>m.geo.walls.get(id).a.x))).join(",");
}
