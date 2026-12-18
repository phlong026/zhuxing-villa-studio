const assert = require("node:assert/strict");
function inspect(floors) {
  const group = villaBuilding(floors, "whole");
  group.updateMatrixWorld(true);
  const glass = [];
  for (const [i, model] of floors.entries()) {
    for (const wall of model.geo.active.filter(w=>w.w.exterior)) {
      for (const {o} of wall.ops) {
        const opening = group.getObjectByName("opening-"+i+"-"+o.id);
        assert.ok(opening);
        const center = ke(wall, o.pos);
        const p = opening.getWorldPosition(new T.Vector());
        assert.ok(Math.abs(p.x*1000-center.x)<.001 && Math.abs(p.z*1000-center.y)<.001);
        assert.ok(Math.abs(p.y*1000-(i*3380+o.sill))<.001);
        glass.push([o.id,p.x,p.y,p.z,o.width,o.head]);
      }
    }
  }
  assert.equal(glass.length,22);
  assert.ok(group.getObjectByName("balcony"));
  assert.ok(group.getObjectByName(floors[0].plan.style==="yun" ? "hip" : "flat"));
  return glass;
}
for (const style of ["yun","qing"]) {
  const floors = villaFloors(style);
  const baseline = inspect(floors);
  floors[0] = villaMove(floors[0], "left", 3900);
  assert.deepEqual(inspect(floors),baseline);
  const section = villaBuilding(floors, "0");
  assert.ok(!section.getObjectByName("roof"));
  assert.ok(section.getObjectByName("porch"));
  assert.equal(section.getObjectByName("wall-0-left").position.x,3.9);
  assert.ok(!section.getObjectByName("wall-1-left"));
  const second = villaBuilding(floors, "1");
  assert.ok(second.getObjectByName("balcony"));
  assert.ok(!second.getObjectByName("wall-0-left"));
  inspect(villaDepth(floors,11400));
}
const upstairs=villaBuilding(villaFloors("yun"),"1");
upstairs.updateMatrixWorld(true);
for(const id of ["study","guest"]){
  const floor=upstairs.getObjectByName(id).children[0];
  assert.equal(floor.getWorldPosition(new T.Vector()).z,1.88);
  assert.equal(floor.geometry.parameters.depth,3.52);
}
