// Run against the real templates, room tracer and Three meshes.
{
  const check=require("node:assert/strict");
  check.equal(typeof courtyardPlan,"function");
  check.equal(typeof courtyardInterior,"function");
  function checkDrawing(model,level) {
    const before=JSON.stringify(model.plan);
    const markup=courtyardPlan(model,level,"left");
    check(markup.includes(">12000<") && markup.includes(">11000<"));
    check(markup.includes(level?"阳台":"门廊"));
    check(!markup.includes("NaN") && !markup.includes("undefined"));
    for(const id of ["left","right"]) check(markup.includes('data-wall="'+id+'"'));
    const width=model.geo.walls.get("right").a.x-model.geo.walls.get("left").a.x;
    check(markup.includes(">"+width+"<"));
    const section=new T.Group();
    courtyardInterior(section,model,level);
    section.updateMatrixWorld(true);
    for (const {labels,bb,area} of model.rooms.regions) {
      const {name,id,kind}=labels[0];
      check(markup.includes(">"+name+"<"));
      check(markup.includes(">"+area.toFixed(1)+" m²<"));
      const metres=mm=>(mm/1000).toFixed(mm%10?3:2);
      check(markup.includes(">"+metres(bb.w)+"×"+metres(bb.h)+" m<"));
      const room=section.getObjectByName(id);
      check(room,id);
      const floor=room.children[0];
      check.equal(floor.geometry.parameters.width,bb.w/1000);
      check.equal(floor.geometry.parameters.depth,bb.h/1000);
      const furniture=room.getObjectByName("furniture");
      if (!["corridor","entry"].includes(kind)) check(furniture.children.length>0,id);
      furniture.traverse(mesh=>{
        if (!mesh.geometry) return;
        mesh.geometry.computeBoundingBox();
        const edges=mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
        check(edges.min.x*1000>=bb.x-1 && edges.max.x*1000<=bb.x+bb.w+1,id+" 跨越左右墙");
        check(edges.min.z*1000>=bb.y-1 && edges.max.z*1000<=bb.y+bb.h+1,id+" 跨越前后墙");
        if (id==="ensuite" && !level && mesh.geometry.type==="CylinderGeometry") {
          const door=model.plan.openings.find(o=>o.type==="door" && o.into==="west");
          check(edges.max.x*1000<=bb.x+bb.w-door.width,"独卫坐便器挡住门扇");
        }
      });
    }
    check.equal(JSON.stringify(model.plan),before);
  }
  for(const option of ["A","B","C"]) {
    for(const [level,model] of courtyardFloors(option,courtyardShell()).entries()) {
      checkDrawing(model,level);
      const [left,right]=model.plan.editable;
      checkDrawing(villaMove(villaMove(model,left.id,left.max),right.id,right.min),level);
    }
  }
}
