{
  const test=require("node:assert/strict");
  const standard={width:12000,depth:11000,levels:2,bedrooms:4,baths:3,halls:2,senior:true};
  function fixture(brief) {
    const base=courtyardShell();
    return Array.from({length:brief.levels},(_,i)=>{
      const plan=structuredClone(base[i?1:0].plan);
      Object.assign(plan,{level:i+1,width:brief.width,depth:brief.depth});
      const sx=(brief.width-240)/11760,sy=(brief.depth-240)/10760;
      for (const n of plan.nodes) { n.x=Math.round(n.x*sx); n.y=Math.round(n.y*sy); }
      for (const o of plan.openings) {
        const scale=o.wall==="north"||o.wall==="south"?sx:sy;
        o.pos=Math.round(o.pos*scale);
        o.width=Math.round(o.width*scale);
      }
      return {plan,geo:K1(plan)};
    });
  }
  function verify(floors,shell,brief) {
    test.equal(floors.length,brief.levels);
    test.equal(villaSignature(floors),villaSignature(shell));
    const labels=floors.flatMap(m=>m.plan.rooms);
    const count=k=>labels.filter(r=>r.kind===k).length;
    test.equal(count("bedroom"),brief.bedrooms);
    test.equal(count("bath"),brief.baths);
    test.equal(count("kitchen"),1);
    test.equal(count("living"),1);
    test.equal(count("dining"),brief.halls-1);
    test.equal(count("stair"),brief.levels===1?0:brief.levels);
    test.equal(labels.filter(r=>r.id==="senior").length,+brief.senior);
    if (brief.senior) test.equal(floors[0].plan.rooms.find(r=>r.id==="senior")?.kind,"bedroom");
    for (const {plan,geo,rooms} of floors) {
      test.equal(geo.bounds.w,brief.width);
      test.equal(geo.bounds.h,brief.depth);
      test.equal(rooms.regions.length,plan.rooms.length);
      for(const region of rooms.regions) {
        test.equal(region.labels.length,1);
        test.equal(Ze(rooms,region.labels[0]),region);
        if(region.labels[0].kind==="stair") {
          const {x,y,w,h}=region.bb;
          test.deepEqual(plan.stair,{x,y,w,d:h});
        }
      }
      test.deepEqual(plan.stair,floors[0].plan.stair);
      test.deepEqual(plan.editable.map(e=>e.id),["left","right"]);
    }
    test.ok(!caseWarnings(floors).some(t=>/不连通|未对位|无法到达|数量不符|压住/.test(t)),caseWarnings(floors).join("/"));
  }
  for (const changes of [{},{width:13200,depth:10800,bedrooms:5,baths:2},
      {width:18000,depth:16000,levels:3,bedrooms:7,baths:5,halls:1,senior:false},
      {width:10000,depth:9000,levels:1,bedrooms:2,baths:1},
      {levels:1,bedrooms:3,baths:2,senior:false}]) {
    const brief={...standard,...changes}, shell=fixture(brief);
    const source=JSON.stringify(shell.map(m=>m.plan));
    const projects=caseProjects(brief,shell);
    test.deepEqual(Object.keys(projects),["A","B","C"]);
    const shapes=new Set();
    for(const {name,description,floors,warnings} of Object.values(projects)) {
      test.ok(name && description);
      verify(floors,shell,brief);
      if (!Object.keys(changes).length) {
        for (const m of floors) for (const region of m.rooms.regions)
          if (region.labels[0].kind==="bath") test.ok(region.bb.w>=1300);
      }
      test.deepEqual(warnings,caseWarnings(floors));
      shapes.add(JSON.stringify(floors[0].plan.nodes));
      const before=JSON.stringify(floors.map(m=>m.plan));
      const changed=floors.map(m=>{
        for (const {id,min,max} of m.plan.editable) {
          const x=m.geo.walls.get(id).a.x;
          const to=x-min>max-x?min:max;
          test.notEqual(x,to);
          m=caseMove(m,id,to);
          test.equal(m.geo.walls.get(id).a.x,to);
        }
        test.throws(()=>caseMove(m,"south",3300),/立面|外墙/);
        test.throws(()=>caseMove(m,"left",NaN),/数值|整数|尺寸/);
        test.throws(()=>caseMove(m,"left",m.geo.walls.get("south").ops[0].o.pos),/门窗|洞口/);
        return m;
      });
      verify(changed,shell,brief);
      test.equal(JSON.stringify(floors.map(m=>m.plan)),before);
    }
    test.equal(shapes.size,3);
    test.equal(JSON.stringify(shell.map(m=>m.plan)),source);
  }
  test.ok(caseWarnings([]).length);
  const dense={...standard,levels:1};
  const tight=caseProjects(dense,fixture(dense));
  for(const p of Object.values(tight)) {
    const rooms=p.floors[0].plan.rooms;
    test.equal(rooms.filter(r=>r.kind==="bedroom").length,4);
    test.equal(rooms.filter(r=>r.kind==="bath").length,3);
    test.ok(p.warnings.some(t=>t.includes("门窗")));
  }
  const shell=fixture(standard);
  const noWindows=shell.map(({plan})=>{
    plan.openings=[];
    return {plan,geo:K1(plan)};
  });
  const empty=caseProjects(standard,noWindows);
  test.ok(empty.A.warnings.some(t=>/采光|外窗/.test(t)));
  test.ok(empty.A.warnings.some(t=>/入户/.test(t)));
  const {floors}=empty.B;
  floors[0].plan.stair.x+=100;
  test.ok(caseWarnings(floors).some(t=>/楼梯/.test(t)));
  const blocked=fixture(standard);
  const p=blocked[0].plan;
  p.openings=p.openings.filter(o=>o.wall!=="south");
  p.openings.push({id:"wide",wall:"south",pos:5880,width:11000,sill:500,head:2300,type:"window"});
  blocked[0].geo=K1(p);
  const conflict=caseProjects(standard,blocked).A;
  test.ok(conflict.warnings.some(t=>/门窗|洞口|压住/.test(t)));
  test.throws(()=>caseMove(conflict.floors[0],"left",3800),/门窗|洞口/);
  test.throws(()=>caseProjects({...standard,bedrooms:40},fixture(standard)),/卧|房/);
}
{
  // The project must honor an off-centre entrance on the actual upload path.
  const check=require("node:assert/strict");
  const brief={width:13015,depth:10835,levels:2,height:3100,bedrooms:5,baths:2,halls:2,
    senior:true,roof:"hip",balcony:2,balconyCenter:50,balconyWidth:3400,balconyDepth:1300};
  const refs=[{view:"front",wall:[[0,0],[1,0],[1,1],[0,1]],
               openings:[{type:"door",level:1,x:.13,y:.61,w:.13,h:.35}]}];
  const shell=caseShell(brief,refs);
  for (const p of Object.values(caseProjects(brief,shell))) {
    const [first,upper]=p.floors;
    const door=first.geo.walls.get("south");
    const region=Ze(first.rooms,ke(door,door.ops[0].o.pos,-250));
    check.ok(["living","entry","dining"].includes(region.labels[0].kind));
    check.ok(p.warnings.some(t=>t.includes("阳台")));
    const closed=structuredClone(upper.plan);
    closed.openings=closed.openings.filter(o=>o.wall!=="southHall");
    check.ok(caseWarnings([first,villaGeometry(closed)]).some(t=>t.includes("无法到达")));
  }
}
{
  const check=require("node:assert/strict");
  const b={width:12000,depth:11000,height:3100,levels:2,bedrooms:4,baths:3,halls:2,
    senior:true,roof:"hip",balcony:0};
  const ref={view:"front",wall:[[0,0],[1,0],[1,1],[0,1]],openings:[
    {type:"door",level:1,x:.42,y:.6,w:.16,h:.4},
    {type:"sliding",level:2,x:.4,y:.05,w:.2,h:.42}]};
  const orphan=opts=>caseProjects(opts,caseShell(opts,[ref])).A.warnings.some(s=>s.includes("外门未对应阳台"));
  check.ok(orphan(b));
  check.ok(!orphan({...b,balcony:2,balconyWidth:4000,balconyCenter:50,balconyDepth:1200}));
}
