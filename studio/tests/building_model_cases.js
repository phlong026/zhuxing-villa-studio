const assert = require('node:assert/strict');
const fs = require('node:fs');
const villaBuild = new Function(fs.readFileSync('building/model.js', 'utf8') + '\nreturn villaBuild;')();
const sample = JSON.parse(fs.readFileSync('building/villa.json', 'utf8'));
const before = JSON.stringify(sample);
const defaults = {width:21040, depth:11240, heights:[3300,3000,3000], slab:150, study:false, garage:6800};
const build = changes => villaBuild(sample, {...defaults, ...changes});
const findVoid = (floor, name) => floor.voids.find(v => v.name === name);
const findItem = (floor, key) => floor.furniture.find(item => item.key === key);

const expected = structuredClone(sample);
for (const floor of expected.floors) {
  floor.phase = 'original';
  floor.autoElec = false;
}
assert.deepEqual(build(), expected);
const withIds = structuredClone(sample);
withIds.floors[0].walls[0].id = 'north';
withIds.floors[1].furniture[0].id = 'second-stair';
const tagged = villaBuild(withIds, {...defaults, width:22040});
assert.equal(tagged.floors[0].walls[0].id, 'north');
assert.equal(tagged.floors[1].furniture[0].id, 'second-stair');

function checkGeometry(opts) {
  const {floors, slab} = build(opts);
  const {width,depth,garage,heights,stairStart,roomDelta} = opts;
  const east = width - 240, south = depth - 240;
  assert.equal(slab, opts.slab);
  assert.equal(floors.length, 3);
  for (const [i, floor] of floors.entries()) {
    assert.equal(floor.height, heights[i]);
    assert.equal(floor.autoElec, false);
    assert.equal(floor.phase, 'original');
    assert.deepEqual(floor.walls[0].a, [garage,0]);
    assert.deepEqual(floor.walls[0].b, [east,0]);
    assert.equal(floor.walls.length, sample.floors[i].walls.length);
    assert.equal(floor.furniture.length, sample.floors[i].furniture.length);
    for (const [j, wall] of floor.walls.entries()) {
      const axis = wall.a[0] === wall.b[0] ? 1 : 0;
      assert.equal(wall.a[1-axis], wall.b[1-axis]);
      let end = wall.a[axis];
      for (const [k, opening] of (wall.openings || []).entries()) {
        assert.ok(end <= opening.from && opening.from < opening.to && opening.to <= wall.b[axis],
                  JSON.stringify({opts,i,j,wall}));
        end = opening.to;
        const old = sample.floors[i].walls[j].openings[k];
        if (old.head) assert.equal(opening.head, floor.height);
        if (!old.head || !old.sill) assert.equal(opening.to-opening.from, old.to-old.from);
      }
    }
    assert.deepEqual(findItem(floor, 'elevator').at, [east-850,3300]);
    if (i > 0) {
      assert.deepEqual(findVoid(floor, '电梯井').rect, [east-1400,2650,east-300,3950]);
      const stair = findItem(floors[i-1], 'stairU');
      assert.equal(stair.h, heights[i-1]+slab);
      assert.equal(stair.opt.start, stairStart);
      assert.deepEqual([stair.rot,stair.w,stair.d,stair.opt.run,stair.opt.land], [0,3120,2480,1100,1000]);
      const [x,y] = stair.at;
      assert.deepEqual(findVoid(floor, '楼梯井').rect, [x-1560,y-1240,x+1560,y+1240]);
    }
  }
  const [first, second, third] = floors;
  assert.deepEqual(first.walls[19].b, [east,south+8000]);
  const gates = first.walls[19].openings.filter(o => !o.sill);
  assert.equal(gates[0].from, first.walls[6].openings[0].from);
  assert.deepEqual(first.furniture.filter(it => it.key === 'gate').map(it => it.at),
                   gates.map(o => [(o.from+o.to)/2,south+8000]));
  const [x0,y0,x1,y1] = findVoid(second, '客厅挑空').rect;
  assert.deepEqual([x0,y0,x1,y1], [second.walls[10].a[0],5000,east-5600,south-120]);
  assert.ok((x1-x0)*(y1-y0) > 0);
  const glass = second.walls[2].openings[1];
  assert.ok(glass.from >= x0+60 && glass.to <= x1-120);
  assert.equal(third.walls[6].a[1],4800+roomDelta);
  assert.equal(third.walls[6].openings[0].into[1],5600+roomDelta);
  assert.ok(third.rooms[0].at[1] < 4800+roomDelta && third.rooms[1].at[1] > 4800+roomDelta);
}

for (const width of [20440, 22840]) for (const depth of [10840, 12440])
for (const garage of [6200, 7400]) for (const slab of [100, 240])
for (const roomDelta of [-600, 600]) for (const stairStart of ['left','right']) {
  checkGeometry({width,depth,garage,slab,roomDelta,stairStart,heights:[3900,2800,3750]});
}

const study = build({study:true}).floors[1];
assert.deepEqual(study.voids.map(v => v.name), ['楼梯井','电梯井']);
assert.ok(study.rooms.some(r => r.name === '书房' && r.mat === 'oak'));
assert.equal(findItem(study, 'chandelier'), undefined);
assert.deepEqual(study.furniture.slice(-3).map(it => it.key), ['desk','officeChair','bookshelf']);
assert.deepEqual(study.walls[11].openings, [{type:'door',from:12700,to:13600,hinge:'from',into:[13150,5900]}]);
const minStudy = build({study:true, width:20440, garage:7400, depth:10840}).floors[1];
assert.equal(minStudy.walls[11].openings[0].to-minStudy.walls[11].openings[0].from,900);
assert.ok(minStudy.furniture.at(-1).at[0] > minStudy.walls[10].a[0]);
assert.deepEqual(build({roomDelta:500}).floors.slice(0,2), expected.floors.slice(0,2));
assert.notDeepEqual(findItem(build({roomDelta:500}).floors[2], 'mahjong').at,findItem(expected.floors[2], 'mahjong').at);
assert.deepEqual(findVoid(build({width:21440,garage:7200,lockVoid:true}).floors[1],'客厅挑空').rect,
                 [11520,5000,15600,10880]);
for (const bad of [{width:20439},{width:22841},{depth:10839},{depth:12441},{garage:6199},{garage:7401},
                   {slab:99},{slab:241},{heights:[3000,3000]},{heights:[2799,3000,3000]},
                   {heights:[3000,3901,3000]}, {heights:[3000,3000,NaN]}, {roomDelta:601}, {roomDelta:-601},
                   {roomDelta:0.5},{study:1},{stairStart:'back'},{lockVoid:true,depth:11500},
                   {lockVoid:true,width:20800},{width:'21040'}]) {
  assert.throws(() => build(bad), /[一-龥]/);
}
assert.throws(() => villaBuild({floors:[]}, defaults), /[一-龥]/);
const broken = structuredClone(sample);
broken.floors[2].voids[0].rect[0] -= 1;
assert.throws(() => villaBuild(broken, defaults), /楼梯/);
assert.equal(JSON.stringify(sample), before);

// Wall-mounted fixtures and furniture touching the south wall keep their setbacks.
for (const [width,depth,garage] of [[20440,10840,7400], [22840,12440,6200]]) {
  const [a,b,c] = build({width,depth,garage,roomDelta:600}).floors;
  const south = depth-240;
  assert.equal(findItem(a, 'workbench').at[0], garage-445);
  assert.equal(findItem(a, 'boiler').at[0], garage+295);
  assert.equal(findItem(a, 'bed15').at[1], south-1145);
  assert.equal(findItem(b, 'bed18').at[1], south-1170);
  assert.equal(findItem(b, 'bookshelf').at[0], width-5840-295);
  assert.equal(findItem(c, 'projScreen').at[1], south-150);
  const wardrobe = findItem(b, 'cabWardrobe');
  assert.ok(wardrobe.at[0]-wardrobe.w/2 >= garage+120);
  assert.ok(wardrobe.at[0]+wardrobe.w/2 <= b.walls[8].a[0]-60);
  assert.equal(findItem(c, 'mahjong').at[1], 4800 + 600 - 900);
}

// Positive depth denotes a sunken slab, not an opening through the storey.
for (const name of ['楼梯井','电梯井','客厅挑空']) {
  const sunken = structuredClone(sample);
  findVoid(sunken.floors[1],name).depth = 100;
  assert.throws(() => villaBuild(sunken, defaults), /[一-龥]/);
}
const noLanding = structuredClone(sample);
delete findItem(noLanding.floors[0], 'stairU').opt;
assert.throws(() => villaBuild(noLanding, defaults), /楼梯/);

// Independent numerical example of linked elevations and a filled slab.
const changes = {width:22440, depth:12040, garage:7200, heights:[3600,3200,3300],
                 roomDelta:500, slab:200, stairStart:'left'};
const resized = build(changes);
const filled = build({...changes,study:true});
const area = floor => floor.voids.reduce((sum, {rect:[x,y,r,b]}) => sum+(r-x)*(b-y), 0);
assert.deepEqual(findVoid(resized.floors[1], '客厅挑空').rect, [12034,5000,16600,11680]);
assert.equal(area(resized.floors[1])-area(filled.floors[1]), 30500880);
assert.equal(area(filled.floors[1]), 9167600);
assert.equal(area(filled.floors[2]), 9167600);
assert.equal(findItem(resized.floors[0],'stairU').h, 3800);
assert.equal(findItem(resized.floors[1],'stairU').h, 3400);
assert.deepEqual(resized.floors[0],filled.floors[0]);
assert.deepEqual(resized.floors[2],filled.floors[2]);
assert.equal(JSON.stringify(sample), before);
