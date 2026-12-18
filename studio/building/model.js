// All coordinates are absolute mm in the original three-storey HouseSpec.
// Rebuild from the same sample for every preview so rounding never accumulates.
function villaBuild(source, opts) {
  if (!Array.isArray(source?.floors) || source.floors.length !== 3 || !source.floors.every(f =>
      Array.isArray(f?.walls) && Array.isArray(f.rooms) && Array.isArray(f.furniture))) {
    throw new Error('需要完整的三层乡墅原始模型');
  }
  const {width, depth, garage, heights, slab, study, stairStart='right', lockVoid=false, roomDelta=0} = opts || {};
  function check(label, value, min, max) {
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new Error(label + '须为 ' + min + ' 至 ' + max + ' 毫米的整数');
    }
  }
  check('总面宽', width, 20440, 22840);
  check('主楼进深', depth, 10840, 12440);
  check('车库轴距', garage, 6200, 7400);
  check('楼板厚度', slab, 100, 240);
  check('三层茶室隔墙偏移', roomDelta, -600, 600);
  if (!Array.isArray(heights) || heights.length !== 3) throw new Error('请设置三层净高');
  for (let i=0; i<3; i++) check((i+1)+' 层净高', heights[i], 2800, 3900);
  if (typeof study !== 'boolean' || typeof lockVoid !== 'boolean') throw new Error('挑空设置无效');
  if (stairStart !== 'left' && stairStart !== 'right') throw new Error('楼梯起步方向须为左或右');

  const villa = structuredClone(source);
  villa.slab = slab;
  for (const floor of villa.floors) {
    for (const hole of floor.voids || []) {
      if (hole.depth > 0 && ['客厅挑空','楼梯井','电梯井'].includes(hole.name)) {
        throw new Error(floor.name + hole.name + '需要贯通楼板，不能设为下沉区');
      }
    }
  }
  const upper = villa.floors[1];
  const atrium = upper.voids?.find(v => v.name === '客厅挑空');
  const rail = upper.walls.find(w => w.a[0] === 11120 && w.a[1] === 5000 && w.b[0] === 15200);
  const room = upper.rooms.find(r => r.name === '挑空');
  if (!atrium || !rail || !room) throw new Error('二层缺少原始挑空、栏板或房间');
  if (study) {
    upper.voids = upper.voids.filter(v => v !== atrium);
    Object.assign(room, {name:'书房', mat:'oak'});
    rail.openings = [{type:'door', from:12700, to:13600, hinge:'from', into:[13150,5900]}];
    upper.furniture = upper.furniture.filter(item => item.key !== 'chandelier');
    upper.furniture.push(
      {key:'desk', at:[13150,9200], rot:180, w:1600},
      {key:'officeChair', at:[13150,8550], rot:180},
      {key:'bookshelf', at:[11410,7400], rot:270, w:2000}
    );
  }

  // Keep the east stair / lift bay rigid. The garage and the centre bays
  // absorb the remaining width independently. Only the south bays grow in Y.
  const dx = width - 21040, dy = depth - 11240;
  function xAt(x) {
    if (x <= 6800) return Math.round(x * garage / 6800);
    if (x >= 15200) return x + dx;
    return garage + Math.round((x - 6800) * (15200 + dx - garage) / 8400);
  }
  function yAt(y) {
    if (y <= 5000) return y;
    if (y >= 11000) return y + dy;
    return y + Math.round((y - 5000) * dy / 6000);
  }
  // The atrium ends on the inside face of the 240 mm south wall.
  if (!study && lockVoid && (xAt(15200)-xAt(11120) !== 4080 || dy !== 0)) {
    throw new Error('挑空已锁定为 4080 × 5880 毫米，请先解锁或等量调整车库和总面宽');
  }

  for (const [index, floor] of villa.floors.entries()) {
    const originalHeight = floor.height;
    floor.height = heights[index];
    floor.autoElec = false;
    floor.phase = 'original';
    const partition = index === 2 ? roomDelta : 0;
    function point([x,y]) {
      // The 2.8 m fitted wardrobe needs its full width plus its original
      // 200 mm west offset and the 60 mm east wall face.
      const westBath = index === 1 && x === 10200;
      return [westBath ? Math.max(xAt(x),garage+3060) : xAt(x),
              partition && y === 4800 && x <= 11000 ? y + partition : yAt(y)];
    }
    for (const wall of floor.walls) {
      const axis = wall.a[1] === wall.b[1] ? 0 : 1;
      const along = axis === 0 ? xAt : yAt;
      const teaWall = index === 2 && wall.a[1] === 4800 && axis === 0;
      wall.a = point(wall.a);
      wall.b = point(wall.b);
      const openings = wall.openings || [];
      for (const op of openings) {
        if (op.head === originalHeight) op.head = floor.height;
        if (op.type === 'hole' && op.sill && op.head === floor.height) continue;
        const span = op.to - op.from;
        let centre = along((op.from + op.to) / 2);
        // Keep the full-height window clear of the cross walls at both jambs.
        if (op.type === 'floorWindow') {
          centre = Math.max(xAt(11120)+60+span/2, Math.min(centre,xAt(15200)-120-span/2));
          if (centre+span/2 > xAt(15200)-120) throw new Error('挑空两侧墙间距不足以保留落地窗');
        }
        op.from = centre - span / 2;
        op.to = centre + span / 2;
        if (op.into) op.into = teaWall ? [xAt(op.into[0]),op.into[1]+partition] : point(op.into);
      }
      // Low walls are modelled as continuous high openings, interrupted by
      // fixed-width driveway and pedestrian gates in the courtyard wall.
      let previous = wall.a[axis];
      for (const [j, op] of openings.entries()) {
        if (op.type === 'hole' && op.sill && op.head === floor.height) {
          op.from = j ? previous : wall.a[axis]+1;
          op.to = openings[j+1]?.from ?? wall.b[axis]-1;
        }
        if (!(previous <= op.from && op.from < op.to && op.to <= wall.b[axis])) {
          throw new Error(floor.name + '门窗超出墙段或互相重叠');
        }
        previous = op.to;
      }
    }
    for (const opening of floor.voids || []) {
      const [left,top,right,bottom] = opening.rect;
      opening.rect = [xAt(left),yAt(top),xAt(right),opening === atrium ? 10880+dy : yAt(bottom)];
    }
    // Transfer the setback of fitted pieces, beds and plumbing from their
    // original supporting wall. Freestanding items follow the room instead.
    const originalWalls = source.floors[index].walls;
    function anchor(item, at, axis) {
      const cross = 1-axis;
      let nearest = item.key === 'cabWardrobe' && axis === 0 ? 1600 : 1200;
      for (const [j, wall] of originalWalls.entries()) {
        if (wall.a[axis] !== wall.b[axis] || at[cross] < wall.a[cross] || at[cross] > wall.b[cross]) continue;
        const offset = at[axis]-wall.a[axis];
        if (Math.abs(offset) > nearest) continue;
        nearest = Math.abs(offset);
        item.at[axis] = floor.walls[j].a[axis]+offset;
      }
    }
    for (const item of [...floor.rooms, ...floor.furniture, ...(floor.structs || [])]) {
      const [x,y] = item.at;
      item.at = point(item.at);
      if (index === 2 && x > 6800 && x < 11000) {
        // Distribute the displacement between the tea and cinema rooms.
        item.at[1] = y < 4800 ? y + Math.round(partition*y/4800)
          : y + partition + Math.round((dy-partition)*(y-4800)/6200);
      }
      if (item.key || item.kind) {
        anchor(item, [x,y], 0);
        anchor(item, [x,y], 1);
      }
    }
  }

  // Both U stairs start and finish at the south edge. Mirroring the
  // starting side leaves the projected footprint and the north landing fixed.
  for (const i of [1,2]) {
    const floor = villa.floors[i];
    const stair = villa.floors[i-1].furniture.find(it => it.key === 'stairU');
    const hole = floor.voids?.find(v => v.name === '楼梯井')?.rect;
    if (!stair?.opt || !hole || stair.rot !== 0 ||
        !(stair.opt.run > 0 && stair.opt.run*2 < stair.w && stair.opt.land > 0 && stair.opt.land < stair.d) ||
        hole[0] !== stair.at[0]-stair.w/2 || hole[2] !== stair.at[0]+stair.w/2 ||
        hole[1] !== stair.at[1]-stair.d/2 || hole[3] !== stair.at[1]+stair.d/2) {
      throw new Error(floor.name + '楼梯井与下层楼梯未对齐');
    }
    stair.h = villa.floors[i-1].height + slab;
    stair.opt.start = stairStart;
    const shaft = floor.voids.find(v => v.shaft)?.rect;
    for (const level of [villa.floors[i-1],floor]) {
      const lift = level.furniture.find(it => it.key === 'elevator');
      if (!lift || !shaft || lift.at[0]*2 !== shaft[0]+shaft[2] || lift.at[1]*2 !== shaft[1]+shaft[3]) {
        throw new Error(floor.name + '电梯井与电梯未对齐');
      }
    }
  }
  return villa;
}
