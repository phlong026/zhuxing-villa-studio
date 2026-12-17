// Millimetres throughout. A single mapping per axis keeps shared wall nodes
// coincident and every horizontal/vertical edge parallel to its original.
function studioRoomInfo(region) {
  return {
    id:region.key ?? ("region-"+region.idx),
    name:region.labels.map(label=>label.name).join(" + ") || "区域 "+region.idx,
    width:region.bb.w, depth:region.bb.h, area:region.area
  };
}

function studioSizingState(model, selected=null) {
  const b=model.geo.bounds;
  const locked=new Set((model.plan.studioLocks || []).map(lock=>lock.id));
  const rooms=model.rooms.regions.filter(Rr).map(region=>{
    const info=studioRoomInfo(region);
    return {...info,locked:locked.has(info.id)};
  });
  const area=rooms.reduce((sum,r)=>sum+r.area,0);
  return {width:b.w,depth:b.h,area,rooms,selected};
}

// Find the wall centre behind a room face. Centre and clear dimensions differ
// by the thickness of the two enclosing walls, including any alignment offsets.
function studioRoomEdges(geo,region,axis,lines) {
  const side=axis==="x"?"y":"x", span=axis==="x"?"w":"h";
  const otherSpan=axis==="x"?"h":"w";
  const start=region.bb[axis],end=start+region.bb[span];
  return [start,end].map((face,i)=>{
    let nearest=lines[0], best=Infinity;
    for (const w of geo.active) {
      if (w.a[axis]!==w.b[axis]) continue;
      const lo=Math.min(w.a[side],w.b[side]),hi=Math.max(w.a[side],w.b[side]);
      if (hi<=region.bb[side] || lo>=region.bb[side]+region.bb[otherSpan]) continue;
      const dist=Math.abs(w.a[axis]+(i?-w.ht:w.ht)-face);
      if (dist<best) {
        best=dist;
        nearest=geo.nodes.get(w.w.a)[axis];
      }
    }
    if (best>25) {
      // A solid column or a projecting stub can also delimit an L-shaped room.
      nearest=lines.reduce((a,b)=>Math.abs(a-face)<Math.abs(b-face)?a:b);
    }
    return lines.indexOf(nearest);
  });
}

function studioAxis(base,request,axis,locks) {
  const {geo,rooms}=base;
  const isX=axis==="x";
  const dimension=isX?"width":"depth", span=isX?"w":"h";
  const reverse=isX?request.fixedX==="right":request.fixedY==="bottom";
  const lines=[...new Set(geo.active.flatMap(w=>[geo.nodes.get(w.w.a)[axis],geo.nodes.get(w.w.b)[axis]]))].sort((a,b)=>a-b);
  const intervals=lines.slice(1).map((n,i)=>({length:n-lines[i],change:0,fixed:false}));
  const last=lines.length-1;
  const bounds=new Map();
  const limits=[];
  for (const r of rooms.regions) {
    const info=studioRoomInfo(r), edges=studioRoomEdges(geo,r,axis,lines);
    const [a,b]=edges;
    bounds.set(info.id,{...info,a,b});
    if (a>=b) continue;
    if (locks.has(info.id)) {
      for (let j=a;j<b;j++) intervals[j].fixed=true;
    }
    // Prevent collapsed spaces while keeping small existing shafts editable.
    limits.push({a,b,spare:Math.max(0,info[dimension]-300)});
  }
  for (const w of geo.active) {
    if (w.a[axis]===w.b[axis]) continue;
    const ends=[geo.nodes.get(w.w.a)[axis],geo.nodes.get(w.w.b)[axis]];
    const a=lines.indexOf(Math.min(...ends)), b=lines.indexOf(Math.max(...ends));
    const minimum=studioMinWall(w,w.ops.map(x=>x.o));
    limits.push({a,b,spare:Math.max(0,w.len-minimum)});
  }
  for (const [i,it] of intervals.entries()) {
    limits.push({a:i,b:i+1,spare:Math.max(0,it.length-50)});
  }
  let a=0,b=last,current=geo.bounds[span];
  if (request.mode==="room") {
    const target=bounds.get(request.roomId);
    if (!target || target.a>=target.b) throw Error("无法定位该房间的边界，请先检查围合墙线。");
    ({a,b}=target);
    current=target[dimension];
  }
  if (request.mode==="wall") {
    const w=geo.walls.get(request.wallId);
    if (w.a[axis]===w.b[axis]) return v=>v;
    a=lines.indexOf(Math.min(w.a[axis],w.b[axis]));
    b=lines.indexOf(Math.max(w.a[axis],w.b[axis]));
    current=w.len;
  }
  const target=request[dimension];
  if (!Number.isFinite(target) || target<=0 || target>60000) {
    throw Error("请输入大于 0 且不超过 60,000 mm 的尺寸。");
  }
  const delta=target-current;
  if (Math.abs(delta)<.0001) return v=>v;
  if (request.mode==="room" && locks.has(request.roomId)) throw Error("这个房间已锁定，请先取消锁定。");

  // Share the change in proportion to available spans. When a wall reaches
  // its last possible jamb, freeze that range and redistribute the remainder.
  function distribute(left,right,amount) {
    let movable=[];
    for (let i=left;i<right;i++) if(!intervals[i].fixed) movable.push(i);
    if (!movable.length) throw Error("这侧没有可调整的区段。请更换固定边、解除房间锁定或允许总尺寸变化。");
    while (Math.abs(amount)>.0001) {
      if (!movable.length) throw Error("可用墙长不足，门窗或房间无法容纳。请减小改动幅度或解除部分锁定。");
      const sum=movable.reduce((s,i)=>s+intervals[i].length,0);
      let share=amount/sum,stop=null;
      if (amount<0) {
        for (const cap of limits) {
          const length=movable.reduce((s,i)=>s+(i>=cap.a&&i<cap.b?intervals[i].length:0),0);
          if (!length) continue;
          let free=cap.spare;
          for(let i=cap.a;i<cap.b;i++) free+=intervals[i].change;
          const floor=-Math.max(0,free)/length;
          if (share<floor) { share=floor; stop=cap; }
        }
      }
      for (const i of movable) intervals[i].change+=share*intervals[i].length;
      amount-=share*sum;
      if (!stop) break;
      movable=movable.filter(i=>i<stop.a||i>=stop.b);
    }
  }
  distribute(a,b,delta);
  const compensate=request.mode==="room" && request.keepOuter;
  if (compensate) distribute(reverse?0:b,reverse?a:last,-delta);
  const shift=[reverse&&!compensate?-delta:0];
  for (const band of intervals) shift.push(shift.at(-1)+band.change);
  return value=>{
    if (value<=lines[0]) return value+shift[0];
    if (value>=lines[last]) return value+shift[last];
    const i=lines.findIndex(pos=>pos>=value)-1;
    return Math.round((value+shift[i]+(value-lines[i])*intervals[i].change/intervals[i].length)*1000)/1000;
  };
}

function studioCheckLocks(locks,rooms) {
  for (const lock of locks) {
    const r=rooms.regions.find(v=>studioRoomInfo(v).id===lock.id);
    if (!r || (r.labels[0] && Ze(rooms,r.labels[0])!==r) ||
        Math.abs(r.bb.w-lock.width)>.01 || Math.abs(r.bb.h-lock.depth)>.01 ||
        Math.abs(r.area-lock.area)>.001) {
      throw Error("「"+lock.name+"」尺寸已锁定，请先解锁或调整其他开间。");
    }
  }
}

// Direct wall moves and dimension edits must enforce identical opening,
// room-boundary and lock checks before a preview can enter the editor.
function studioRebuildWalls(base,plan,original=studioSizingState(base)) {
  const rough=K1(plan);
  if (rough.bounds.w>60000 || rough.bounds.h>60000 || rough.bounds.w*rough.bounds.h>1500000000) {
    throw Error("调整后的平面超出工作台可处理范围，请减小尺寸。");
  }
  studioFitOpenings(plan,base.geo,rough,new Set());
  const geo=K1(plan),rooms=Fm(plan,geo);
  studioCheckLocks(plan.studioLocks || [],rooms);
  const state=studioSizingState({plan,geo,rooms});
  const next=new Map(state.rooms.map(r=>[r.id,r]));
  const labels=new Map(rooms.regions.map(region=>[region.key,region.labels.map(label=>label.id)]));
  const lostLabel=base.rooms.regions.some(region=>region.labels.some(label=>!labels.get(region.key)?.includes(label.id)));
  if (lostLabel || state.rooms.length!==original.rooms.length || original.rooms.some(r=>!next.has(r.id))) {
    throw Error("调整会改变房间围合或房名归属。请检查墙端，或减小调整幅度。");
  }
  return {plan,geo,rooms,state,next};
}

function studioSizingSolve(base,request) {
  const original=studioSizingState(base);
  if (!base.geo.active.length) throw Error("请先导入或绘制墙体。");
  const locks=new Set(request.locks);
  const plan=structuredClone(base.plan);
  plan.studioLocks=original.rooms.filter(r=>locks.has(r.id)).map(({id,name,width,depth,area})=>({id,name,width,depth,area}));
  // Changing only the locks must work even after an unrelated diagonal was drawn.
  const current=request.mode==="room"?original.rooms.find(r=>r.id===request.roomId):original;
  if (request.mode!=="wall" && current && current.width===request.width && current.depth===request.depth) {
    const geo=K1(plan),rooms=Fm(plan,geo);
    studioCheckLocks(plan.studioLocks,rooms);
    return {plan,geo,rooms,state:studioSizingState({plan,geo,rooms})};
  }
  if (base.geo.active.some(w=>w.a.x!==w.b.x && w.a.y!==w.b.y)) {
    throw Error("发现斜墙，请先对齐墙角再做正交尺寸联动。");
  }
  const x=studioAxis(base,request,"x",locks),y=studioAxis(base,request,"y",locks);
  function move(item) {
    if (Number.isFinite(item.x)) item.x=x(item.x);
    if (Number.isFinite(item.y)) item.y=y(item.y);
  }
  for (const group of [plan.nodes,plan.rooms,plan.furniture,plan.structs,plan.comments,plan.elec]) {
    for (const item of group || []) move(item);
  }
  for (const hole of plan.voids || []) {
    const right=x(hole.x+hole.w),bottom=y(hole.y+hole.h);
    move(hole);
    hole.w=right-hole.x;
    hole.h=bottom-hole.y;
  }
  for (const item of [...(plan.beams||[]),...(plan.measures||[])]) {
    if (item.a && item.b) { move(item.a); move(item.b); }
    if (Number.isFinite(item.x1)) {
      item.x1=x(item.x1); item.x2=x(item.x2);
      item.y1=y(item.y1); item.y2=y(item.y2);
    }
  }
  const {geo,rooms,state,next}=studioRebuildWalls(base,plan,original);
  const result=request.mode==="room"?next.get(request.roomId):state;
  if (request.mode==="wall") {
    const wall=geo.walls.get(request.wallId);
    const wanted=wall.a.x===wall.b.x?request.depth:request.width;
    if (Math.abs(wall.len-wanted)>.01) throw Error("该墙段无法按目标长度对齐。");
  } else if (Math.abs(result.width-request.width)>.01 || Math.abs(result.depth-request.depth)>.01 ||
     (request.mode==="room" && request.keepOuter && (Math.abs(state.width-original.width)>.01 || Math.abs(state.depth-original.depth)>.01))) {
    throw Error("未能精确满足目标尺寸，请核对墙面、柱子和房间边界。");
  }
  const moved=(a,b)=>Math.abs(a.x-b.x)>.001 || Math.abs(a.y-b.y)>.001;
  state.changedWalls=geo.active.filter(w=>{
    const before=base.geo.walls.get(w.w.id);
    return moved(w.a,before.a)||moved(w.b,before.b);
  }).length;
  state.changedOpenings=plan.openings.filter((op,i)=>{
    const from=base.plan.openings[i], prev=base.geo.walls.get(op.wall),now=geo.walls.get(op.wall);
    return moved(ke(prev,from.pos),ke(now,op.pos)) || Math.abs(from.width-op.width)>.001;
  }).length;
  state.changedRooms=original.rooms.filter(r=>{
    const dest=next.get(r.id);
    return Math.abs(dest.width-r.width)>.01 || Math.abs(dest.depth-r.depth)>.01 || Math.abs(dest.area-r.area)>.001;
  }).length;
  return {plan,geo,rooms,state};
}
