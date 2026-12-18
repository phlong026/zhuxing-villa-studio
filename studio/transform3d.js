// A move affects only the connected run, not every wall sharing its coordinate.
// Follow the node IDs even where aligned wall faces offset the rendered centres.
function studioMoveWallAxis(base,wall,target) {
  const axis=wall.a.x===wall.b.x ? "x" : "y";
  const delta=target-wall.a[axis];
  const moved=new Set([wall.w.a,wall.w.b]);
  const links=new Map();
  for (const w of base.geo.active) {
    if (w.a[axis]!==w.b[axis]) continue;
    for (const [from,to] of [[w.w.a,w.w.b],[w.w.b,w.w.a]]) {
      if (!links.has(from)) links.set(from,[]);
      links.get(from).push(to);
    }
  }
  for (const id of moved) {
    for (const next of links.get(id)||[]) moved.add(next);
  }
  for (const w of base.geo.active) {
    const a=moved.has(w.w.a),b=moved.has(w.w.b);
    if (!a && !b) continue;
    if (w.a.x!==w.b.x && w.a.y!==w.b.y) throw Error("有相连的斜墙，请先将墙角对齐。");
    if (a===b) continue;
    const length=w.len+(a?-delta:delta)*w.u[axis];
    if (length<Math.min(w.len,50)) throw Error("移动距离过大，相邻墙段会过短或翻转。");
  }
  const plan=structuredClone(base.plan);
  for (const n of plan.nodes) if (moved.has(n.id)) n[axis]+=delta;
  const {geo,rooms}=studioRebuildWalls(base,plan);
  return {plan,geo,rooms};
}

function studioEditOpening(base,plan,id,patch) {
  const op=plan.openings.find(item=>item.id===id);
  const wall=op && base.geo.walls.get(op.wall);
  if (!wall || !gu(wall.w)) throw Error("未找到该门窗或所在墙体。");
  if ("sill" in patch || "head" in patch) {
    Object.assign(op,patch);
    if (op.sill<0 || op.head<=op.sill || op.head>plan.height)
      throw Error("离地高度不能为负，洞口顶高须高于底部且不超过层高。");
    return;
  }
  const {left,right,items=[op],gaps}=studioOpeningLimits(wall,wall.ops.map(entry=>entry.o));
  const i=items.findIndex(item=>item.id===id);
  const prev=items[i-1],next=items[i+1];
  Object.assign(op,patch);
  if (patch.width<300) throw Error("门窗宽度不能小于 300 mm。");
  const start=op.pos-op.width/2,end=op.pos+op.width/2;
  if (start<left-1e-6 || end>wall.len-right+1e-6) {
    throw Error("门窗超出了墙端可用范围，请减小宽度或沿墙移动。");
  }
  if ((prev && start<prev.pos+prev.width/2+gaps[i]-1e-6) ||
      (next && end>next.pos-next.width/2-gaps[i+1]+1e-6)) {
    throw Error("与相邻门窗重叠或间距不足，请减小宽度或沿墙移动。");
  }
}

// Thin catalogue pieces include 15 mm thermostats and 40 mm wall panels.
function studioFurnitureMin(item,field) {
  if (field==="h") return 5;
  return Ht[item.key]?.[field]<100 ? 5 : 100;
}

// Every pointer preview is an absolute edit measured in mm from the drag start.
function studioTransform3D(base,sel,patch) {
  const {kind,id}=sel||{};
  const keys=Object.keys(patch||{});
  if (!keys.every(key=>Number.isFinite(patch[key]))) throw Error("请输入有效的位置或尺寸数值。");
  const field=keys.length===1 ? keys[0] : null;
  if (kind==="wall") {
    const wall=base.geo.walls.get(id);
    if (!wall || !gu(wall.w)) throw Error("未找到该墙体。");
    if (field==="axis") return studioMoveWallAxis(base,wall,patch.axis);
    if (field==="t") {
      if (patch.t<50 || patch.t>600) throw Error("墙厚须在 50 至 600 mm 之间。");
      const plan=structuredClone(base.plan);
      plan.walls.find(w=>w.id===id).t=patch.t;
      const {geo,rooms}=studioRebuildWalls(base,plan);
      return {plan,geo,rooms};
    }
    if (field==="length") {
      const {plan,geo,rooms}=studioSizingSolve(base,{
        mode:"wall",wallId:id,width:patch.length,depth:patch.length,
        locks:(base.plan.studioLocks||[]).map(lock=>lock.id)
      });
      return {plan,geo,rooms};
    }
  }
  if (kind==="furn") {
    const item=base.plan.furniture.find(item=>item.id===id);
    if (!item) throw Error("未找到该家具。");
    if (["w","d","h"].includes(field)) {
      const min=studioFurnitureMin(item,field);
      if (patch[field]<min || patch[field]>60000) throw Error("家具尺寸须在 "+min+" 至 60,000 mm 之间。");
    } else if (!keys.length || !keys.every(key=>key==="x" || key==="y")) {
      throw Error("不支持的家具修改参数。");
    }
    // Allow outdoor items, but keep them within one maximum plan span of
    // the house even when the position field receives scientific notation.
    const {x,y,w,h}=base.geo.bounds;
    if (patch.x<x-60000 || patch.x>x+w+60000 || patch.y<y-60000 || patch.y>y+h+60000)
      throw Error("家具位置距户型超过 60 m，请核对毫米数值。");
    // A sofa drag only invalidates its own mesh. The native change handler
    // rebuilds all static walls whenever the room object changes identity.
    const furniture=base.plan.furniture.map(f=>f===item?{...f,...patch}:f);
    return {...base,plan:{...base.plan,furniture}};
  }
  if (kind!=="opening" || !["pos","width","sill","head"].includes(field)) {
    throw Error("不支持的三维修改参数。");
  }
  const plan=structuredClone(base.plan);
  studioEditOpening(base,plan,id,patch);
  // Openings never change the room grid. Rebind labels to the
  // cloned plan so native 2D edits never write through to the drag baseline.
  const geo=K1(plan);
  const rooms={...base.rooms,regions:base.rooms.regions.map(region=>({...region}))};
  bx(plan,rooms);
  return {plan,geo,rooms};
}
