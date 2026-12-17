const assert=require("node:assert/strict");
function build(p) {
  const geo=K1(p);
  return {plan:p,geo,rooms:Fm(p,geo)};
}
// Two rooms with a shared partition. The detached wall is on the same axis
// as the top wall but must not move with it.
const plan={
  nodes:[[0,0],[4000,0],[8000,0],[0,3000],[4000,3000],[8000,3000],[9000,0],[9800,0]]
    .map(([x,y],id)=>({x,y,id})),
  walls:[[0,1],[1,2],[2,5],[5,4],[4,3],[3,0],[1,4],[6,7]]
    .map(([a,b],i)=>({a,b,id:"w"+i,t:200,status:"existing"})),
  rooms:[{id:"a",name:"客厅",x:2000,y:1500},{id:"b",name:"厨房",x:6000,y:1500}],
  structs:[],furniture:[{id:"f",key:"sofa",x:1200,y:1600,w:2200,d:950,h:820,rot:90}],
  openings:[
    {id:"glass",wall:"w0",type:"window",pos:1200,width:1400},
    {id:"door",wall:"w0",type:"door",pos:2900,width:900},
    {id:"back",wall:"w5",type:"window",pos:1500,width:1200}
  ]
};
const base=build(plan),original=JSON.stringify(plan);
function edit(kind,id,patch,source=base) {
  const result=studioTransform3D(source,{kind,id},patch);
  const {plan,geo,rooms}=result;
  // Both native renderers and subsequent 2D edits rely on shared references.
  assert.strictEqual(geo.nodes.get(0),plan.nodes[0]);
  assert.strictEqual(geo.walls.get("w0").ops[0].o,plan.openings[0]);
  assert.strictEqual(Ze(rooms,plan.rooms[0]).labels[0],plan.rooms[0]);
  assert.equal(rooms.regions.length,2);
  return result;
}
const moved=edit("wall","w0",{axis:-200});
assert.deepEqual(moved.plan.nodes.map(n=>n.y),[-200,-200,-200,3000,3000,3000,0,0]);
assert.equal(moved.geo.walls.get("w5").len,3200);
assert.equal(moved.plan.openings[2].pos,1600);
assert.equal(moved.plan.openings[2].width,1200);
assert.equal(Ze(moved.rooms,plan.rooms[0]).area,11.4);
const partition=edit("wall","w6",{axis:4200});
assert.equal(partition.geo.walls.get("w0").len,4200);
assert.equal(partition.geo.walls.get("w1").len,3800);
assert.equal(partition.geo.walls.get("w6").a.x,4200);
assert.equal(edit("wall","w0",{length:4375}).geo.walls.get("w0").len,4375);
assert.throws(()=>edit("wall","w0",{axis:3001}),/墙|房/);
assert.throws(()=>edit("wall","w6",{axis:2250}),/门窗|洞口/);
assert.throws(()=>edit("wall","w0",{axis:1500}),/房/);
assert.throws(()=>edit("wall","w0",{axis:1e8}),/墙|范围/);
const locked=structuredClone(plan);
locked.studioLocks=[studioRoomInfo(Ze(base.rooms,plan.rooms[1]))];
const fixed=build(locked);
assert.throws(()=>edit("wall","w6",{axis:4100},fixed),/厨房.*锁/);
assert.throws(()=>edit("wall","w1",{length:4200},fixed),/锁/);
assert.deepEqual(edit("wall","w5",{axis:-150},fixed).plan.studioLocks,locked.studioLocks);

const shifted=edit("opening","door",{pos:3100});
assert.equal(shifted.geo.walls.get("w0").ops[1].s0,2650);
assert.equal(edit("opening","glass",{width:1600}).geo.walls.get("w0").ops[0].s1,2000);
assert.throws(()=>edit("opening","door",{pos:2200}),/重叠|相邻/);
assert.throws(()=>edit("opening","door",{width:2000}),/重叠|相邻/);
assert.throws(()=>edit("opening","glass",{pos:500}),/墙端|越界|超出/);
assert.throws(()=>edit("opening","back",{width:0}),/尺寸|宽度/);
const sofa=edit("furn","f",{x:1600,y:1650});
assert.deepEqual(sofa.plan.furniture[0],{...plan.furniture[0],x:1600,y:1650});
for (const change of [{w:2450},{d:1100},{h:900}]) {
  assert.deepEqual(edit("furn","f",change).plan.furniture[0],{...plan.furniture[0],...change});
}
assert.throws(()=>edit("furn","f",{w:-1}),/尺寸/);
assert.throws(()=>edit("furn","f",{x:NaN}),/数字|位置|数值/);
assert.throws(()=>edit("furn","f",{id:1}),/参数|修改/);
assert.throws(()=>edit("wall","bad",{length:2000}),/墙/);
assert.throws(()=>edit("opening","bad",{pos:2000}),/门窗|洞口/);
assert.throws(()=>edit("furn","bad",{x:100}),/家具/);
assert.equal(JSON.stringify(plan),original);

// Copy the offset, not the rendered coordinate, into the shared wall nodes.
const aligned=structuredClone(plan);
Object.assign(aligned.walls[1],{align:1,t:100});
const offset=build(aligned);
assert.equal(offset.geo.walls.get("w1").a.y,50);
const alignedMove=edit("wall","w1",{axis:-75},offset);
assert.equal(alignedMove.geo.walls.get("w1").a.y,-75);
assert.equal(alignedMove.geo.walls.get("w0").a.y,-125);
const diagonal=structuredClone(plan);
diagonal.nodes[0].x=150;
assert.throws(()=>edit("wall","w0",{axis:50},build(diagonal)),/斜墙/);
const full=structuredClone(plan);
Object.assign(full.openings[2],{type:"hole",pos:1500,width:3000});
assert.equal(edit("opening","back",{width:2600},build(full)).plan.openings[2].width,2600);
assert.throws(()=>edit("opening","back",{pos:1600},build(full)),/墙端/);

// Use the native 2D property editor's lower bounds on the 3D side too.
assert.throws(()=>edit("opening","door",{width:290}),/300/);
assert.throws(()=>edit("furn","f",{w:90}),/100/);
assert.throws(()=>edit("furn","f",{d:90}),/100/);
assert.throws(()=>edit("furn","f",{h:4}),/5/);
assert.equal(edit("furn","f",{h:5}).plan.furniture[0].h,5);
// Furniture previews drive To() without invalidating every static mesh.
assert.strictEqual(sofa.rooms,base.rooms);
assert.strictEqual(sofa.geo,base.geo);
assert.notStrictEqual(sofa.plan.furniture[0],base.plan.furniture[0]);

assert.throws(()=>edit("furn","f",{x:1e150}),/位置|范围/);
assert.throws(()=>edit("furn","f",{y:-1e10}),/位置|范围/);
assert.equal(edit("furn","f",{x:-1250}).plan.furniture[0].x,-1250);

const thick=edit("wall","w0",{t:240});
assert.equal(thick.geo.walls.get("w0").ht,120);
assert(Ze(thick.rooms,plan.rooms[0]).area<Ze(base.rooms,plan.rooms[0]).area);
assert.throws(()=>edit("wall","w0",{t:10}),/墙厚/);
assert.throws(()=>edit("wall","w6",{t:240},fixed),/厨房.*锁/);
const high=structuredClone(plan);
high.height=3200;
Object.assign(high.openings[0],{head:2400,sill:900});
const raised=edit("opening","glass",{sill:1050},build(high));
assert.equal(raised.geo.walls.get("w0").ops[0].o.sill,1050);
assert.equal(edit("opening","glass",{head:2600},raised).plan.openings[0].head,2600);
for (const patch of [{head:3300},{head:1050},{sill:-10},{sill:2600}])
  assert.throws(()=>edit("opening","glass",patch,raised),/高度|顶高|离地/);
