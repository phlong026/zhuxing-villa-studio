  const levels = [], stairs = [];
  let top = 0, atrium = 0;
  const holes = spec.floors.map((floor, index) => {
    levels.push(top);
    top += floor.height + (index + 1 < spec.floors.length ? spec.slab : 0);
    const stair = floor.furniture.find(item => item.key === "stairU");
    if (stair) {
      const {steps} = Dr({...stair, type:"stairU"});
      const tread = Math.min(...steps.map(s => Math.min(s.x1 - s.x0, s.y1 - s.y0)));
      stairs.push({steps:steps.length, rise:steps[0].top, tread, span:stair.h});
    }
    return (floor.voids || []).reduce((sum, {name, rect:[x,y,r,b]}) => {
      const area = (r-x)*(b-y)/1e6;
      if (name === "客厅挑空") atrium = area;
      return sum + area;
    }, 0);
  });
  return {levels, top, atrium, stairs, holes};
