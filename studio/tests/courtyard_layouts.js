{
  const check=require("node:assert/strict");
  const shell=courtyardShell();
  const original=JSON.stringify(shell.map(m=>m.plan));
  const counts={
    A:[[1,2],[3,1]],
    B:[[1,1],[3,2]],
    C:[[2,1],[2,2]]
  };

  function verifyFloor(model,code,level) {
    const {plan,geo,rooms}=model;
    check.equal(geo.bounds.w,12000);
    check.equal(geo.bounds.h,11000);
    check.equal(plan.level,level+1);
    check.equal(rooms.regions.length,plan.rooms.length);
    const ofKind=kind=>plan.rooms.filter(r=>r.kind===kind);
    for (const region of rooms.regions) {
      check.equal(region.labels.length,1);
      const r=region.labels[0];
      check.ok(r.name && r.kind);
      check.equal(Ze(rooms,r),region);
      if (r.kind==="stair") {
        const {x,y,w,h}=region.bb;
        check.deepEqual(plan.stair,{x,y,w,d:h});
      }
    }
    check.deepEqual(["bedroom","bath"].map(k=>ofKind(k).length),counts[code][level]);
    for (const kind of ["kitchen","living","dining"]) check.equal(ofKind(kind).length,level?0:1);
    check.equal(ofKind("stair").length,1);
    check.equal(ofKind("bedroom").filter(r=>r.id==="senior").length,level?0:1);

    // Inspect actual jambs and trace room adjacency across the opening centres.
    const graph=new Map(plan.rooms.map(r=>[r.id,new Set()]));
    const windows=new Set();
    let entrance;
    for (const wall of geo.active) {
      let edge=wall.endA;
      for (const {s0,s1,o} of wall.ops) {
        check.ok(s0>=edge && s1<=wall.len-wall.endB);
        edge=s1;
        const sides=[-1,1].map(sign=>Ze(rooms,ke(wall,o.pos,sign*(wall.ht+100)))?.key).filter(Boolean);
        if (wall.w.exterior) {
          check.equal(sides.length,1);
          if (o.type==="window") windows.add(sides[0]);
          if (wall.w.exterior==="south" && o.type!=="window") entrance=sides[0];
        } else {
          check.equal(sides.length,2);
          const [a,b]=sides;
          check.notEqual(a,b);
          graph.get(a).add(b);
          graph.get(b).add(a);
        }
      }
      // Interior walls can terminate on the middle of an undivided exterior wall.
      for (const other of geo.active) {
        if (wall.u.x===other.u.x) continue;
        for (const point of [other.a,other.b]) {
          const dx=point.x-wall.a.x,dy=point.y-wall.a.y;
          if (dx*wall.n.x+dy*wall.n.y!==0) continue;
          const p=dx*wall.u.x+dy*wall.u.y;
          for (const {s0,s1} of wall.ops)
            check.ok(p+other.ht<=s0 || p-other.ht>=s1,"隔墙不得压住门窗洞口");
        }
      }
    }
    for (const r of [...ofKind("bedroom"),...ofKind("living")]) check.ok(windows.has(r.id),r.name+"须有外窗");
    check.equal(windows.has("bath"),level===1 && code!=="A","B、C 二层公卫应有外窗");
    check.equal(windows.has("ensuite"),false);
    check.ok(entrance);
    const stair=ofKind("stair")[0].id;
    const seen=new Set([level?stair:entrance]);
    for (const id of seen) for (const other of graph.get(id)) seen.add(other);
    check.equal(seen.size,plan.rooms.length);
    check.ok(graph.get(stair).has(ofKind("corridor")[0].id));
    for (const bath of ofKind("bath")) check.equal(graph.get(bath.id).size,1);
    const suite=code==="A"?!level:!!level;
    if (suite) check.ok(ofKind("bath").some(r=>graph.get(r.id).has(level?"master":"senior")));
  }

  const stairs=new Set(),living=[];
  for (const code of ["A","B","C"]) {
    const floors=courtyardFloors(code,shell);
    check.equal(floors.length,2);
    check.deepEqual(floors[0].plan.stair,floors[1].plan.stair);
    stairs.add(floors[0].plan.stair.x);
    living.push(floors[0].rooms.regions.find(r=>r.labels[0].kind==="living").area);
    check.equal(villaSignature(floors),villaSignature(shell));
    const snapshot=JSON.stringify(floors.map(m=>m.plan));
    for (const [level,model] of floors.entries()) {
      verifyFloor(model,code,level);
      const [left,right]=model.plan.editable;
      check.equal(left.id,"left");
      check.equal(right.id,"right");
      for (const x of [left.min,left.max]) for (const y of [right.min,right.max]) {
        const edited=villaMove(villaMove(model,"left",x),"right",y);
        verifyFloor(edited,code,level);
        check.equal(villaSignature([edited]),villaSignature([shell[level]]));
        check.equal(edited.geo.walls.get("left").a.x,x);
        check.equal(edited.geo.walls.get("right").a.x,y);
      }
      check.throws(()=>villaMove(model,"left",left.min-1),/门窗/);
      check.throws(()=>villaMove(model,"right",right.max+1),/门窗/);
      check.throws(()=>villaMove(model,"east",11200),/立面/);
    }
    check.equal(JSON.stringify(floors.map(m=>m.plan)),snapshot);
  }
  check.equal(stairs.size,3);
  check.ok(living[1]>living[0] && living[1]>living[2]);
  check.throws(()=>courtyardFloors("D",shell),/方案/);
  check.equal(JSON.stringify(shell.map(m=>m.plan)),original);
}
{
  const assert=require("node:assert/strict");
  const shell=courtyardShell();
  const cases=courtyardProjects(shell);
  cases.B.floors[1]=villaMove(cases.B.floors[1],"right",8180);
  cases.C.floors[0]=villaMove(cases.C.floors[0],"left",3570);
  const data=courtyardSave(cases);
  const opened=courtyardProjects(shell,data);
  assert.equal(courtyardSave(opened),data);
  assert.equal(opened.B.floors[1].geo.walls.get("right").a.x,8180);
  assert.equal(opened.C.floors[0].geo.walls.get("left").a.x,3570);
  assert.equal(villaSignature(opened.C.floors),villaSignature(shell));
  assert.throws(()=>courtyardProjects(shell,"1122,9238"));
  assert.throws(()=>courtyardProjects(shell,data.replace("3570","1070")));
}
