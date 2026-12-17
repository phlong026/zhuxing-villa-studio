// Distances are measured from wall.a along the centre line. Keep an existing
// short jamb (e.g. glazing split at a T) instead of forcing a wider one.
function studioOpeningLimits(wall, openings) {
  const items = [...openings].sort((a,b)=>a.pos-b.pos);
  const first = items[0], last = items[items.length-1];
  const start = Math.max(0, first.pos-first.width/2);
  const end = Math.max(0, wall.len-last.pos-last.width/2);
  const left = Math.min(start, Math.max(30,wall.endA));
  const right = Math.min(end, Math.max(30,wall.endB));
  const full = items.length===1 && first.type==="hole" && first.width>=wall.len*.8 &&
    start===left && end===right;
  // A continuous open edge across a void follows its two supporting walls.
  if (full) return {full,left,right,min:left+right+Math.min(first.width,300)};

  let min = left+right;
  const gaps = items.map((item,i)=>{
    const prev = items[i-1];
    const room = prev ? item.pos-prev.pos-(item.width+prev.width)/2 : 0;
    const gap = Math.max(0,Math.min(30,room));
    min += item.width+gap;
    return gap;
  });
  return {items,gaps,left,right,min};
}

function studioMinWall(wall, openings) {
  return openings.length ? studioOpeningLimits(wall,openings).min : 0;
}

function studioFitOpenings(plan,before,after,lockedWalls) {
  const groups = new Map();
  for (const op of plan.openings) {
    if (!groups.has(op.wall)) groups.set(op.wall,[]);
    groups.get(op.wall).push(op);
  }
  const updates = [];
  for (const [id,ops] of groups) {
    const old = before.walls.get(id), wall = after.walls.get(id);
    if (!old || !wall) throw Error("门窗所在墙段缺失，请先检查墙体连接。");
    if (Math.abs(wall.len-old.len)<1e-6) continue;
    const {full,left,right,min,items,gaps} = studioOpeningLimits(old,ops);
    if (wall.len < min-1e-6) {
      const label = lockedWalls?.has(id) ? "锁定房间的墙段" : "门窗所在墙段";
      throw Error(label+"至少需要 "+Math.ceil(min)+" mm，当前仅 "+Math.floor(wall.len)+" mm。请增大尺寸或调整洞口。");
    }
    if (full) {
      const width = wall.len-left-right;
      updates.push([ops[0],{width,pos:left+width/2}]);
      continue;
    }
    // Clamp each target between the previous jamb and the last possible
    // position leaving space for all remaining openings. Never resize a door.
    const spare = Math.max(0,wall.len-min);
    let packed = left, previous = left;
    for (const [i,op] of items.entries()) {
      packed += gaps[i];
      const wanted = op.pos*wall.len/old.len-op.width/2;
      const edge = Math.max(previous+gaps[i], Math.min(wanted,packed+spare));
      updates.push([op,{pos:edge+op.width/2}]);
      packed += op.width;
      previous = edge+op.width;
    }
  }
  for (const [op,patch] of updates) Object.assign(op,patch);
}
