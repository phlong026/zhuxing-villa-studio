// Simplified solids share the native I3 slab subtraction and Dr stair layout.
// Bounds are [west, north, bottom, east, south, top] in HouseSpec millimetres.
function villaSolids(spec, index, mode, focus) {
  const pieces = [];
  const [north, eastWall, southWall, westWall] = spec.floors[0].walls;
  const east = eastWall.a[0], south = southWall.a[1], west = westWall.a[0];
  const cut = focus === "stair" ? Math.max(1,index) : focus === "atrium" ? 1 : index;
  const gap = !focus && mode === "explode" ? 3400 : 0;
  const stone = 0xf0ebe1, trim = 0x55676b, oak = 0xb88960, clay = 0x987052;
  let level = 0;
  for (const [i,floor] of spec.floors.entries()) {
    const base = level;
    level += floor.height + spec.slab + gap;
    if (focus ? i > cut : mode === "one" && i !== index || mode === "cut" && i > index) continue;
    const limit = focus && cut === i ? (focus === "stair" ? 60 : 900) : Infinity;
    function add(x,y,b,r,d,h,color) {
      h = Math.min(limit,h);
      if (r>x && d>y && h>b) pieces.push([x,y,base+b,r,d,base+h,color,i]);
    }
    function at(x,y,b,w,d,h,color) {
      add(x-w/2,y-d/2,b,x+w/2,y+d/2,b+h,color);
    }
    const slabs = [{x:west-120,y:-120,w:east-west+240,h:south+240}];
    if (i < 2) slabs.push({x:-120,y:3680,w:west,h:south-3560});
    const holes = (floor.voids || []).map(({rect:[x,y,r,d]})=>({x,y,w:r-x,h:d-y}));
    // The selected slab edge also identifies its level in stacked views.
    const rim = !focus && mode !== "one" && i===index ? 0x21876f : 0xa6a59b;
    for (const part of slabs) {
      for (const {x,y,w,h} of I3([part],holes)) {
        add(x,y,-spec.slab,x+w,y+h,-22,rim);
        add(x,y,-22,x+w,y+h,0,part.x<0 && i ? 0xd4b38b : 0xe9d8bb);
      }
    }
    if (i === 0) {
      add(-120,south+120,-spec.slab,east+120,south+8100,-6,0xd6d7c7);
      for (let step=0;step<9;step++) at(8000,south+620+step*860,0,1460,630,25,stone);
    }
    for (const wall of floor.walls) {
      const axis = wall.a[0]===wall.b[0] ? 1 : 0;
      const c = wall.a[1-axis], t = wall.t, half = t/2;
      function strip(from,to,b,h,color,thickness=t) {
        if (to<=from || h<=b) return;
        if (axis) add(c-thickness/2,from,b,c+thickness/2,to,h,color);
        else add(from,c-thickness/2,b,to,c+thickness/2,h,color);
      }
      function masonry(a,b,lo,hi) {
        if (hi>lo && hi<=limit && (hi===floor.height || hi===1100 || hi===1500)) {
          strip(a,b,hi-35,hi,rim===0x21876f ? rim : trim,t+8);
          hi-=35;
        }
        strip(a,b,lo,hi,wall.bearing ? stone : 0xf6f1e7);
      }
      let prev=wall.a[axis]-half;
      for (const op of wall.openings || []) {
        const {from:a,to:b,type} = op;
        const sill=op.sill ?? (type==="window" ? 900 : 0), head=op.head ?? 2200;
        const low=type==="hole" && op.head===floor.height;
        const left = low && a===wall.a[axis]+1 ? prev : a;
        const right = low && b===wall.b[axis]-1 ? wall.b[axis]+half : b;
        masonry(prev,left,0,floor.height);
        masonry(left,right,0,sill);
        masonry(left,right,head,floor.height);
        if (type!=="hole") {
          const glass = ["window","floorWindow","sliding"].includes(type);
          const garage = type==="garage";
          strip(a,b,sill,head,glass ? 0x8fb4bd : garage ? 0xb2bebc : oak,55);
          strip(a,b,sill,sill+55,trim,100);
          strip(a,b,head-55,head,trim,100);
          const count = glass ? Math.max(2,Math.ceil((b-a)/1200)) : 1;
          for (let k=0;k<=count;k++) {
            const mid=a+(b-a)*k/count;
            strip(mid-26,mid+26,sill,head,trim,100);
          }
          if (garage) for (let z=300;z<head;z+=300) strip(a,b,z,z+22,trim,65);
        }
        prev=right;
      }
      masonry(prev,wall.b[axis]+half,0,floor.height);
    }
    for (const item of floor.furniture) {
      const {key,at:[x,y],rot=0,w,d} = item;
      if (key === "stairU") {
        if (focus && cut===i) continue;
        const layout = Dr({...item,type:key});
        for (const s of [...layout.steps,...layout.landings]) {
          add(x+s.x0,y+s.y0,s.top-195,x+s.x1,y+s.y1,s.top-30,0xc1aa8c);
          add(x+s.x0,y+s.y0,s.top-30,x+s.x1,y+s.y1,s.top,oak);
        }
        for (const rail of layout.rails) {
          for (let k=1;k<rail.length;k++) {
            const a=rail[k-1], b=rail[k];
            for (let j=0;j<=12;j++) {
              const u=j/12, px=x+a.x+(b.x-a.x)*u, py=y+a.y+(b.y-a.y)*u, z=a.z+(b.z-a.z)*u;
              at(px,py,z+865,Math.abs(b.x-a.x)/12+45,Math.abs(b.y-a.y)/12+45,65,trim);
              if (j%3===0) at(px,py,z-100,36,36,1000,trim);
            }
          }
        }
        continue;
      }
      const sideways = rot%180 !== 0;
      const block = (width,depth,height,color,b=0) => at(x,y,b,sideways?depth:width,sideways?width:depth,height,color);
      if (key==="elevator") block(1100,1300,floor.height,0x8a9c9e);
      if (key==="lawn") block(w,d,15,0x9fba8b);
      if (key==="pool") { block(w,d,90,stone); block(w-240,d-240,15,0x74bbc5,90); }
      if (key==="gate") {
        block(w,95,1450,trim);
        for (let a=0;a<w;a+=210) at(x-w/2+a,y,0,55,122,1480,0x829490);
      }
      if (key==="tree" || key==="bigPlant") {
        const s=key==="tree"?1:.47;
        block(170*s,170*s,2250*s,clay);
        for (const [dx,dy,z,size,color] of [[-420,0,1750,1180,0x609061],[250,330,1580,1040,0x799f64],[140,-230,2280,1170,0x8aaf74]])
          at(x+dx*s,y+dy*s,z*s,size*s,size*s,size*s,color);
      }
      if (key==="car" || key==="suv") {
        block(1820,4330,800,key==="suv"?trim:0xdeddd4,140);
        block(1580,2380,500,0x485e64,940);
        block(1480,2180,70,stone,1440);
      }
      if (key==="gazebo" || key==="carport2") {
        const depth=d||4950;
        for (const xs of [-1,1]) for (const ys of [-1,1])
          at(x+xs*(w/2-220),y+ys*(depth/2-220),0,125,125,2470,clay);
        block(w,depth,140,trim,2470);
        if (key==="gazebo") for (let j=1;j<6;j++) block(w-480*j,d-480*j,144,trim,2610+144*(j-1));
      }
      if (key.startsWith("bed") && key!=="bedBench") {
        const bw = w || Number(key.slice(3))*100;
        block(bw,2030,360,oak);
        block(bw,2000,175,0xfffcf1,360);
        at(x,y-280,535,bw,1340,80,0x99b0a8);
        at(x,y+730,535,bw-260,390,105,0xfffdf7);
      }
      if (["sofa","lSofa","theaterSofa"].includes(key)) {
        block(w||2010,850,500,0xa49b8e);
        at(x,y+(rot===180?325:-325),500,w||2010,200,380,0xb6ac9b);
      }
      if (["kitchenIsland","teaTable","desk","outdoorSet","longTable","mahjong","billiards","coffeeTable"].includes(key)) {
        const tw=w || (key==="billiards"?2400:1550), td=d || 880;
        const top=key==="coffeeTable" ? 440 : 750;
        block(tw,td,75,key==="billiards"?0x438575:oak,top-75);
        for (let a of [-1,1]) for (let b of [-1,1])
          at(x+a*((sideways?td:tw)/2-90),y+b*((sideways?tw:td)/2-90),0,72,72,top-75,clay);
        if (key==="outdoorSet") {
          for (let a of [-1,1]) for (let b of [-1,1]) {
            at(x+a*470,y+b*795,0,400,430,460,stone);
            at(x+a*470,y+b*980,460,400,60,350,stone);
          }
        }
      }
      if (["chair","officeChair","nightstand"].includes(key)) block(460,430,500,clay);
    }
  }
  return pieces;
}
