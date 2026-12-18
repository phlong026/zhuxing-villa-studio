// HouseSpec and the SVG share the same millimetre coordinates, including the courtyard.
// Keep the frame stable while the pointer changes the building dimensions.
function villaPlanSVG(spec, index, opts = {}) {
  const floor = spec.floors[index];
  const [north, eastWall, southWall, westWall] = spec.floors[0].walls;
  const width = opts.width ?? eastWall.a[0] + eastWall.t;
  const depth = opts.depth ?? southWall.a[1] + north.t;
  const garage = opts.garage ?? westWall.a[0];
  const east = width - eastWall.t, south = depth - north.t;
  const annexY = spec.floors[0].walls[4].a[1];
  const ink = '#213e38', paper = '#fffdf7', green = '#007961', orange = '#ab5419';
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" preserveAspectRatio="xMidYMid meet"
    viewBox="-900 -2700 25900 ${index === 0 ? 24000 : 16800}" aria-label="${['一','二','三'][index]}层平面图"
    style="display:block;user-select:none;font-family:system-ui,'PingFang SC','Microsoft YaHei',sans-serif">`];
  const add = item => parts.push(item);
  const rect = (x,y,w,h,fill,attrs='') => add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${attrs}/>`);
  const line = (d,color,weight,attrs='') => add(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${weight}" ${attrs}/>`);
  function label(x,y,text,size=595,color=ink,halo=paper) {
    const safe = String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    add(`<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="${size}" font-weight="600"
      fill="${color}" stroke="${halo}" stroke-width="150" stroke-linejoin="round" paint-order="stroke">${safe}</text>`);
  }

  const stair = (floor.furniture.find(item => item.key === 'stairU') ||
                 spec.floors[index-1].furniture.find(item => item.key === 'stairU'));
  const core = stair.at[0] - stair.w/2 - 120;
  const upper = spec.floors[1];
  const voidBox = upper.voids.find(v => v.name === '客厅挑空');
  const studyWall = upper.walls.find(w => w.a[1] === 5000 && w.b[0] === core && w.b[1] === 5000);
  const [ax,ay,bx,by] = voidBox ? voidBox.rect : [...studyWall.a, core, south-120];

  // The west wing is a garage, then a roof terrace, then a projection below 3F.
  rect(garage,0,east-garage,south,paper);
  if (index === 0) {
    rect(0,annexY,garage,south-annexY,'#f5f3ea');
    rect(0,south,east,floor.walls.at(-1).b[1]-south,'#eef3e7');
  } else if (index === 1) {
    rect(0,annexY,garage,south-annexY,'#e7efe7');
    for (let y=annexY+450; y<south; y+=450) line(`M0 ${y}H${garage}`,'#d4e2d7',23);
  } else {
    rect(0,annexY,garage,south-annexY,'none','stroke="#a2b7af" stroke-width="36" stroke-dasharray="210 150"');
    label(garage/2,(annexY+south)/2,'下层露台',550,'#81968d');
    rect(core,5000,east-core,south-5000,'#e7efe7');
  }
  if (index === 1) {
    rect(ax,ay,bx-ax,by-ay,voidBox ? '#fff1dc' : '#dcf3e8');
    if (voidBox) {
      for (let t=400; t<bx-ax+by-ay; t+=420) {
        const x=Math.min(t,bx-ax), y=Math.min(t,by-ay);
        line(`M${ax+t-y} ${ay+y}L${ax+x} ${ay+t-x}`,'#f2cf9d',36);
      }
    }
  }
  // A few light furniture outlines orient the plan without obscuring the wall cuts.
  for (const {key, at:[x,y], rot, w, d} of floor.furniture) {
    const groupStart = parts.length;
    add(`<g transform="translate(${x} ${y}) rotate(${rot || 0})" stroke="#a7b7ad" stroke-width="38">`);
    const box = (a,b,fill='none',r=70) => rect(-a/2,-b/2,a,b,fill,`rx="${r}"`);
    if (key === 'suv' || key === 'car') {
      const a = key === 'suv' ? 1950 : 1800, b = key === 'suv' ? 4900 : 4600;
      box(a,b,'#f9faf6',420);
      box(a-240,2850,'#dbe5e1',340);
      box(a-430,1650,'#f9faf6',190);
    } else if (['bed12','bed15','bed18'].includes(key)) {
      const a = w || Number(key.slice(3))*100;
      box(a,d || 2050,'#f9f5ea');
      rect(-a/2+110,-890,a-220,400,paper,'rx="90"');
      line(`M${-a/2} -320h${a}`,'#a7b7ad',38);
    } else if (['sofa','lSofa','theaterSofa'].includes(key)) {
      const a = w || 2200;
      box(a,950,'#f0efe5',140);
      rect(-a/2+160,-230,a-320,685,paper,'rx="90"');
      if (key === 'lSofa') rect(a/2-860,260,860,950,'#f0efe5','rx="90"');
    } else if (key === 'longTable') box(2400,1000,'#f5efe2');
    else if (key === 'chair' || key === 'officeChair') box(490,490,paper,165);
    else if (key === 'desk') box(w || 1200,570,'#f5efe2');
    else if (key === 'bookshelf') box(w || 1500,360,'#eee6d7');
    else if (key === 'billiards') box(1600,2850,'#d9e9df');
    else if (key === 'teaTable') box(2200,850,'#f5efe2');
    else if (key === 'outdoorSet') box(1700,1700,'#fafaf4',850);
    else if (key === 'pool') {
      box(w,d,'#cde6e6',250);
      box(w-320,d-320,'#d8eeed',190);
    } else if (key === 'lawn') box(w,d,'#e0ebd6');
    else if (key === 'gazebo') {
      box(w,d,'#f2ead7');
      line(`M${-w/2} ${-d/2}l${w} ${d}m0 ${-d}l${-w} ${d}`,'#c3c5b2',44);
    } else if (key === 'stepStones') {
      for (let a=-d/2; a<d/2-220; a+=540) rect(-480,a,960,380,paper,'rx="45"');
    } else if (key === 'tree' || key === 'bigPlant') {
      box(w||660,d||660,'#cfdfc9',1100);
      box((w||660)*0.65,(d||660)*0.65,'#deebd8',900);
    } else if (key === 'elevator') {
      box(1100,1300,'#edf2ee');
      line('M-550 -650L550 650M550 -650L-550 650','#93aea1',45);
    }
    if (parts.length === groupStart+1) parts.pop();
    else add('</g>');
  }

  // Draw each opening in its wall's local frame. A low sill on a "hole" is a parapet.
  for (const {a,b,t,openings=[]} of floor.walls) {
    const vertical = a[0] === b[0], axis = vertical ? 0 : 1;
    const start = a[1-axis], end = b[1-axis], offset = a[axis];
    add(`<g transform="${vertical ? 'matrix(0 1 1 0 '+offset+' 0)' : 'translate(0 '+offset+')'}">`);
    const wall = (left,right) => {
      if (right>left) rect(left,-t/2,right-left,t,ink);
    };
    let cursor = start-t/2;
    for (const op of openings) {
      const {from,to,type} = op;
      const len = to-from;
      wall(cursor,from);
      cursor = to;
      if (type === 'hole') {
        if (op.sill) rect(from,-t/2,len,t,'#7d998c');
      } else if (['door','double','unequal'].includes(type)) {
        const side = op.into && op.into[axis] < offset ? -1 : 1;
        function leaf(x,r,sign) {
          const turn = side === sign ? 1 : 0;
          line(`M${x} 0v${side*r}`,ink,58);
          line(`M${x+sign*r} 0A${r} ${r} 0 0 ${turn} ${x} ${side*r}`,'#83998f',36);
        }
        if (type === 'door') {
          if (op.hinge === 'to') leaf(to,len,-1);
          else leaf(from,len,1);
        } else {
          const r = type === 'double' ? len/2 : len*2/3;
          leaf(from,r,1);
          leaf(to,len-r,-1);
        }
      } else {
        rect(from,-t/2,len,t,'#d7e8e7');
        line(`M${from} ${-t/2}h${len}M${from} ${t/2}h${len}`,'#527972',43);
        if (type === 'sliding') line(`M${from} -40h${len*0.56}M${to} 40h${-len*0.56}`,ink,47);
        else if (type === 'garage') line(`M${from} 0h${len}`,ink,70,'stroke-dasharray="150 65"');
        else line(`M${from+len/2} ${-t/2}v${t}`,'#527972',55);
      }
    }
    wall(cursor,end+t/2);
    add('</g>');
  }

  for (const {at:[x,y],name} of floor.rooms) {
    if (['楼梯','挑空','书房'].includes(name)) continue;
    label(x,y,name,name.length>2 ? 535 : 590);
  }
  if (index < 2) {
    const color = voidBox ? orange : green;
    const mid = (ax+bx)/2, cy = (ay+by)/2;
    add('<g data-zone="atrium" style="cursor:pointer">');
    const border = index === 0 && !voidBox ? 'none' : color;
    rect(ax+60,ay+60,bx-ax-120,by-ay-120,'none',`pointer-events="all" stroke="${border}" stroke-width="45" stroke-dasharray="180 110"`);
    if (index === 0) {
      if (voidBox) label(mid,ay+600,'上方挑空',490,orange);
    } else {
      label(mid,cy-335,voidBox ? '客厅挑空' : '书房',610,color);
      label(mid,cy+415,`${bx-ax} × ${by-ay}`,470,color);
    }
    add('</g>');
  }

  // Same three-flight allocation as stairU in the original engine, without winders.
  const {w,d,opt:{run,land}} = stair;
  const n = Math.max(6,Math.round(stair.h/170)), back = w-2*run;
  const middle = Math.max(1,Math.round(n*back/(2*(d-land)+back)));
  const first = Math.round((n-middle)/2);
  const left = (opts.stairStart ?? stair.opt.start) === 'left';
  const x = stair.at[0]-w/2, y = stair.at[1]-d/2;
  add(`<g data-zone="stair" style="cursor:pointer" transform="translate(${x} ${y})">`);
  rect(0,0,w,d,'#d5eee3',`stroke="${green}" stroke-width="62"`);
  add(`<g transform="${left ? 'translate('+w+' 0) scale(-1 1)' : 'scale(1)'}">`);
  for (const [a,count] of [[w-run,first],[0,n-first-middle]]) {
    for (let k=0;k<count;k++) line(`M${a} ${land+(d-land)*k/count}h${run}`,'#69a893',37);
  }
  for (let k=0;k<=middle;k++) line(`M${run+back*k/middle} 0v${land}`,'#69a893',37);
  const start = index === 2 ? run/2 : w-run/2, finish = w-start;
  line(`M${start} ${d-180}V${land/2}H${finish}V${d-180}m-205 -285l205 285 205 -285`,green,79,'stroke-linejoin="round"');
  add('</g>');
  label(w/2,land+(d-land)/2,index === 2 ? '下' : '上',515,green);
  label(w/2,d+435,index === 0 ? '楼梯' : '楼梯井',480,green);
  add(`<title>楼梯${index === 0 ? '' : '井'} · ${left ? '左' : '右'}侧起步 · ${n} 级</title></g>`);

  const dim = '#657f77';
  const ticks = [0,garage,core,east];
  line(`M0 -835H${east}M-120 -1850H${east+120}`,dim,30);
  for (let i=0;i<ticks.length;i++) {
    const x = ticks[i];
    line(`M${x} -260V-1190m-115 470l230 -230`,dim,34);
    if (i) label((ticks[i-1]+x)/2,-855,x-ticks[i-1],510,dim);
  }
  for (const x of [-120,east+120]) line(`M${x} -1300V-2170m-120 440l240 -240`,dim,38);
  label(east/2,-1870,`面宽 ${width}`,620,ink);
  add(`<g transform="translate(${east+1670} 0) rotate(90)">`);
  line(`M-120 0H${south+120}M-120 -340V1320M${south+120} -340V1320`,dim,33);
  label(south/2,0,`进深 ${depth}`,620,ink);
  add('</g>');

  if (index === 2) {
    const partition = floor.walls[6].a[1];
    add(`<g transform="translate(${garage-1070} 0) rotate(90)">`);
    line(`M0 0H${south}M0 270V-840M${partition} 270V-840M${south} 270V-840`,dim,32);
    label(partition/2,0,partition,505,dim);
    label((south+partition)/2,0,south-partition,505,dim);
    add('</g>');
  }

  for (const axis of ['width','depth']) {
    const horizontal = axis === 'width';
    const x = horizontal ? east+120 : (garage+east)/2;
    const y = horizontal ? south/2 : south+120;
    add(`<g data-grip="${axis}" transform="translate(${x} ${y}) rotate(${horizontal ? 0 : 90})"
      style="cursor:${horizontal ? 'ew' : 'ns'}-resize;touch-action:none"><title>拖动调整整栋${horizontal ? '面宽' : '进深'}</title>`);
    rect(-960,-980,1920,1960,'none','pointer-events="all"');
    rect(-650,-485,1300,970,green,'rx="485" stroke="#fff" stroke-width="90"');
    line('M-115 -190L-325 0L-115 190M115 -190L325 0L115 190','#fff',85,'stroke-linecap="round" stroke-linejoin="round"');
    add('</g>');
  }
  return parts.join('') + '</svg>';
}
