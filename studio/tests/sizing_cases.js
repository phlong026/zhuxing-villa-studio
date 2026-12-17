const assert = require("node:assert/strict");
const plan={nodes:[],walls:[],rooms:[],structs:[],furniture:[{x:1550,y:1400,w:1200,d:500}],openings:[]};
function segment(a,b) {
  const wall={id:"w"+plan.walls.length,a,b,t:200,status:"existing"};
  plan.walls.push(wall);
  return wall.id;
}
for (let y=0;y<=2;y++) for(let x=0;x<=3;x++) {
  let id=y*4+x+1;
  plan.nodes.push({id,x:x*4000,y:y*3000});
  if(x)segment(id-1,id);
  if(y)segment(id-4,id);
  if(x && y)plan.rooms.push({id:"r"+id,name:"房间"+id,x:x*4000-2000,y:y*3000-1500});
}
plan.openings.push({id:'bay',type:'window',wall:'w0',pos:2100,width:2200});
function build(p) {const geo=K1(p);return {plan:p,geo,rooms:Fm(p,geo)}}
const base=build(plan), original=JSON.stringify(plan);
const spec={mode:"room",roomId:"r6",width:4300,depth:2800,fixedX:"left",fixedY:"top",keepOuter:false,locks:[]};
function edit(changes={}, source=base){
  const result=studioSizingSolve(source,{...spec,...changes});
  for(const w of result.geo.active)assert.ok(w.a.x===w.b.x || w.a.y===w.b.y);
  assert.equal(result.rooms.regions.length,6);
  assert.equal(result.plan.openings[0].width,2200);
  return result;
}
function room(result,id){return result.state.rooms.find(r=>r.id===id)}
const local=edit();
assert.equal(room(local,"r6").width,4300);
assert.equal(local.state.width,12700);
assert.equal(local.state.depth,6200);
assert.equal(local.geo.bounds.x,-100);
assert.equal(local.plan.openings[0].wall,"w0");
assert.ok(local.plan.openings[0].pos>2100);
assert.ok(local.plan.furniture[0].x>1550);
assert.equal(local.plan.furniture[0].w,1200);
assert.equal(room(local,'r7').width,3800);
const compensate=edit({keepOuter:true});
assert.equal(compensate.state.width,12200);
assert.equal(room(compensate,"r6").width,4300);
assert.ok(room(compensate,"r7").width<3800);
const whole=edit({mode:'building',width:11100,depth:6750,locks:['r7'],fixedX:'right',fixedY:'bottom'});
assert.equal(whole.state.width,11100);
assert.equal(whole.state.depth,6750);
assert.equal(whole.geo.bounds.x1,12100);
assert.equal(whole.geo.bounds.y1,6100);
assert.equal(room(whole,'r7').width,3800);
assert.equal(room(whole,'r7').depth,2800);
assert.equal(room(whole,'r7').area,10.64);
assert.equal(room(whole,'r7').locked,true);
assert.throws(()=>edit({locks:['r6']}),/锁/);
assert.throws(()=>edit({locks:['r6','r7','r8'],mode:'building',width:12500,depth:6200}),/锁/);
assert.throws(()=>edit({width:800}),/门窗|开口|洞口|过小|不足/);
assert.throws(()=>edit({width:NaN}),/尺寸|数字/);
assert.throws(()=>edit({width:61000}),/尺寸|范围/);
const reverse=edit({roomId:"r8",fixedX:'right',width:4600,depth:3300});
assert.equal(room(reverse,"r8").width,4600);
assert.equal(reverse.geo.bounds.x1,12100);
assert.equal(reverse.state.depth,6700);
assert.equal(JSON.stringify(plan),original);

// A direct wall-length edit must move the whole alignment, including the
// opposite end of the adjoining perpendicular wall.
const wallEdit=edit({mode:'wall',wallId:'w0',width:4350,depth:4350});
assert.equal(wallEdit.geo.walls.get('w0').len,4350);
assert.equal(wallEdit.state.width,12550);
assert.equal(room(wallEdit,'r6').width,4150);
assert.equal(room(wallEdit,'r10').width,4150);
assert.equal(room(wallEdit,'r7').width,3800);

// It must remain possible to remove a lock after drawing an unrelated diagonal.
const angled=structuredClone(whole.plan);
angled.nodes.push({id:81,x:500,y:500},{id:82,x:1200,y:1000});
angled.walls.push({id:"angle",a:81,b:82,t:100,status:"existing"});
const angledBase=build(angled);
const unlock={mode:'building',locks:[],width:angledBase.geo.bounds.w,depth:angledBase.geo.bounds.h};
assert.throws(()=>studioSizingSolve(angledBase,{...unlock,width:13500}),/斜墙/);
const unlocked=studioSizingSolve(angledBase,unlock);
assert.deepEqual(unlocked.plan,{...angled,studioLocks:[]});
assert.equal(angled.studioLocks.length,1);

// Native label drags change the label coordinates but reuse the old region grid.
const movedLabel=build(structuredClone(plan));
const lock=studioSizingState(movedLabel).rooms.find(r=>r.id==='r6');
movedLabel.plan.rooms[0].x+=4000;
assert.throws(()=>studioCheckLocks([lock],movedLabel.rooms),/锁/);

const tiny=structuredClone(plan);
tiny.openings=[];
assert.throws(()=>studioSizingSolve(build(tiny),{...spec,width:300,depth:300}),/房间|面积/);
// All labels matter, not only the first one used for the region key.
const multi=structuredClone(tiny);
multi.rooms.push({id:'second',x:3700,y:1500,name:'餐厅'});
const shared=build(multi);
assert.equal(shared.rooms.regions[0].labels.length,2);
assert.throws(()=>studioSizingSolve(shared,{...spec,width:600}),/房名/);
