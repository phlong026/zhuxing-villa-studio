const assert=require('node:assert/strict');
const shell=courtyardShell();
assert.equal(shell.length,2);
for(const [i,m] of shell.entries()){
  assert.deepEqual([m.geo.bounds.w,m.geo.bounds.h],[12000,11000]);
  const opening=side=>m.geo.walls.get(side).ops.map(({o})=>[o.type,o.pos,o.width]);
  assert.deepEqual(opening("south"),[["window",1900,2800],[i?"sliding":"double",5880,i?3100:2100],["window",9860,2800]]);
  assert.deepEqual(opening("north"),[["window",2050,2450],["window",5880,1950],["window",9710,2450]]);
  for (const side of ["east","west"])assert.deepEqual(opening(side),[["window",2850,1450],["window",8500,1450]]);
  assert.equal(m.plan.rooms.length,0);
}
