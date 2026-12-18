const assert = require("node:assert/strict");

function exteriorSignature({geo}) {
  return geo.active.filter(w=>w.w.exterior).map(w=>[
    w.w.exterior, ...w.ops.map(({o})=>[o.type, o.pos, o.width, o.sill, o.head])
  ]);
}

function verifyFloor(model, depth) {
  const {plan,geo,rooms}=model;
  assert.equal(plan.depth,depth);
  assert.equal(geo.bounds.w,12000);
  assert.equal(geo.bounds.h,depth);
  assert.equal(geo.walls.get("south").a.y,depth-240);
  assert.equal(rooms.regions.length,8);
  for (const r of rooms.regions) {
    assert.equal(r.labels.length,1);
    assert.ok(r.labels[0].name);
    assert.equal(Ze(rooms,r.labels[0]),r);
  }
  for (const wall of geo.active) {
    let end=wall.endA;
    for (const {s0,s1,o} of wall.ops) {
      assert.ok(s0>=end && s1<=wall.len-wall.endB);
      assert.ok(o.sill>=0 && o.head>o.sill && o.head<=plan.height);
      end=s1;
    }
  }
  // A partition meeting the middle of an unbroken wall must land on solid material.
  for (const {id} of plan.editable) {
    const partition=geo.walls.get(id);
    for (const horizontal of geo.active.filter(w=>w.a.y===w.b.y && w.a.y>=partition.a.y)) {
      for (const {s0,s1} of horizontal.ops)
        assert.ok(partition.a.x+partition.ht<=s0 || partition.a.x-partition.ht>=s1);
    }
  }
}

for (const style of ["yun","qing"]) {
  const initial=villaFloors(style);
  const original=JSON.stringify(initial.map(m=>m.plan));
  assert.equal(initial.length,2);
  assert.deepEqual(initial[0].plan.stair,initial[1].plan.stair);
  const moved=initial.map((model,i)=>{
    verifyFloor(model,10200);
    const wide=style==="qing";
    const pane=x=>["window",x,wide?2500:2200,wide?180:530,wide?2650:2600];
    assert.deepEqual(exteriorSignature(model).find(row=>row[0]==="south"),
      ["south",pane(1800),[i?"sliding":"double",5880,i?3000:1800,0,2500],pane(9960)]);
    assert.throws(()=>villaMove(model,"south",9200),/立面|外墙/);
    assert.throws(()=>villaMove(model,"left",NaN),/尺寸|数值/);
    assert.throws(()=>villaMove(model,"left",3000),/立面|门窗/);
    assert.throws(()=>villaMove(model,"right",7200),/3200 至 4000/);
    const [a,b]=model.plan.editable;
    const x=i?a.max:a.min, y=i?b.min:b.max;
    const next=villaMove(villaMove(model,a.id,x),b.id,y);
    verifyFloor(next,10200);
    assert.deepEqual(exteriorSignature(next),exteriorSignature(model));
    assert.equal(next.geo.walls.get(a.id).a.x,x);
    assert.equal(next.geo.walls.get(b.id).a.x,y);
    const span=next.rooms.regions.find(r=>r.labels[0].x===5880 && r.labels[0].y>5000);
    assert.equal(span.bb.w,y-x-120);
    assert.equal(span.area,span.bb.w*span.bb.h/1e6);
    return next;
  });
  const movedBefore=JSON.stringify(moved.map(m=>m.plan));
  for (let depth=9600;depth<=11400;depth+=100) {
    const changed=villaDepth(moved,depth);
    changed.forEach((model,i)=>{
      verifyFloor(model,depth);
      assert.deepEqual(exteriorSignature(model),exteriorSignature(initial[i]));
      assert.deepEqual(model.plan.stair,initial[i].plan.stair);
      for (const {id} of model.plan.editable) {
        assert.equal(model.geo.walls.get(id).b.x,moved[i].geo.walls.get(id).b.x);
        assert.equal(model.geo.walls.get(id).b.y,depth-240);
      }
      const x=3200+(depth/100%9)*100;
      const edited=villaMove(model,"left",x);
      verifyFloor(edited,depth);
      assert.equal(edited.geo.walls.get("left").a.x,x);
      assert.deepEqual(exteriorSignature(edited),exteriorSignature(initial[i]));
    });
  }
  for (const depth of [9500,11500,10250,NaN]) {
    assert.throws(()=>villaDepth(moved,depth),/进深/);
    assert.throws(()=>villaFloors(style,depth),/进深/);
  }
  assert.equal(JSON.stringify(initial.map(m=>m.plan)),original);
  assert.equal(JSON.stringify(moved.map(m=>m.plan)),movedBefore);
}
assert.throws(()=>villaFloors("unknown"),/立面/);

// The gallery exposes only the shell. The signed-off envelope has to match
// both the new layout and every later geometry candidate.
for (const style of ["yun","qing"]) {
  const shell=villaFloors(style,10200,true);
  assert.equal(shell[0].plan.rooms.length,0);
  const sample=villaFloors(style);
  assert.throws(()=>villaMove(sample[0],"left",3600.5),/毫米/);
  const lock=villaSignature(shell);
  assert.deepEqual(villaSignature(villaDepth(sample,10900)),lock);
  const shifted=structuredClone(sample[0].plan);
  shifted.openings[0].pos+=50;
  assert.notDeepEqual(villaSignature([villaGeometry(shifted),sample[1]]),lock);
  const shiftedWall=structuredClone(sample[0].plan);
  for (const n of shiftedWall.nodes) n.x+=120;
  assert.notDeepEqual(villaSignature([villaGeometry(shiftedWall),sample[1]]),lock);
}
