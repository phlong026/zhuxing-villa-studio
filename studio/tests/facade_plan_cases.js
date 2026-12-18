// Run with the same template geometry, studio transforms and villa model as the demo.
{
  const check = require("node:assert/strict");
  check.equal(typeof villaPlan, "function");
  for (const style of ["yun", "qing"]) {
    for (const depth of [9600, 10200, 11400]) {
      const floors = villaFloors(style, depth);
      for (const [level, model] of floors.entries()) {
        const before = JSON.stringify(model.plan);
        const svg = villaPlan(model, level, "left", style);
        check(!svg.includes("NaN") && !svg.includes("undefined"));
        check(svg.includes(">12000<") && svg.includes(">" + depth + "<"));
        check(svg.includes(">4560<"), "show the centre bay, measured from wall axes");
        for (const region of model.rooms.regions) {
          check(svg.includes(">" + region.labels[0].name + "<"));
          check(svg.includes(">" + region.area.toFixed(1) + " m²<"));
        }
        for (const id of ["left", "right"]) check(svg.includes('data-wall="' + id + '"'));
        check(svg.includes(level ? "阳台" : "门廊"));
        check.notEqual(svg, villaPlan(model, level, "right", style));
        const edited = villaMove(model, "left", 3900);
        const changed = villaPlan(edited, level, "left", style);
        check(changed.includes(">3900<") && changed.includes(">4260<"));
        check(!changed.includes(">4560<"));
        const rightRoom = edited.rooms.regions.find(r => r.key === (level ? "lounge" : "hall"));
        check(changed.includes(">" + rightRoom.area.toFixed(1) + " m²<"));
        check.equal(JSON.stringify(model.plan), before, "drawing should not edit the floor");
      }
    }
  }
}
