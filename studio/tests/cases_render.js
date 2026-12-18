{
  const check=require("node:assert/strict");
  check.equal(typeof caseViewer,"function");
  const floors=courtyardFloors("A",courtyardShell());
  const third=structuredClone(floors[1].plan);
  third.level=3;
  floors.push(villaGeometry(third));
  for (const [i,{plan}] of floors.entries()) {
    Object.assign(plan,{width:12000,paint:"#c1c2bb",tiles:"#883333",height:3000+i*200,
      roof:"hip",balcony:i===1?{pos:6250,width:3940,depth:1750,timber:true}:null});
    const markup=casePlan(floors[i],i,"left");
    check.equal(markup.includes("阳台"),i===1);
    check(!markup.includes("NaN") && !markup.includes("undefined"));
    check(markup.includes(">12000<") && markup.includes(">11000<"));
    check(markup.includes('data-wall="left"'));
    const exported=casePlan(floors[i],i,null);
    check(!exported.includes("data-wall=") && exported.includes(">12000<"));
    check(caseViewBox(floors[i]).split(" ").every(x=>Number.isFinite(+x)));
  }
  const building=caseBuilding(floors,"whole");
  building.updateMatrixWorld(true);
  check(Math.abs(building.getObjectByName("roof").getWorldPosition(new T.Vector()).y-9.96)<1e-8);
  check(building.getObjectByName("hip"));
  check.equal(building.getObjectByName("balcony").getWorldPosition(new T.Vector()).x,6.25);
  check.equal(building.getObjectByName("balcony-trim").children.length,2);
  check.equal(building.getObjectByName("post-bases").children.length,2);
  check(!caseBuilding(floors,"0").getObjectByName("balcony-trim"));
  const slab=building.getObjectByName("level-2");
  check(Math.abs(slab.position.y-6.56)<1e-8);
  check(!slab.getObjectByName("balcony"));
  const cut=caseBuilding(floors,"1");
  check(!cut.getObjectByName("roof") && !cut.getObjectByName("level-0"));
  check(cut.getObjectByName("level-1").getObjectByName("balcony"));
  for (const [view,face,reverse] of [["front","south",false],["rear","north",true],["left","west",false],["right","east",true]]) {
    const aspect=1.5, width=face==="north"||face==="south"?12:11;
    const left=.5-width/40,top=.5-9.96*aspect/40;
    const r={view,aspect,wall:[[left,top],[1-left,top],[1-left,1-top],[left,1-top]]};
    const points=caseProject(floors,r);
    const ops=floors[0].geo.walls.get(face).ops;
    check.equal(points.length,ops.length*3);
    const p=points.find(o=>o.level===1 && o.id===ops[0].o.id);
    const u=(ops[0].o.pos+120)/1000/width;
    check(Math.abs(p.x-(left+(1-left*2)*(reverse?1-u:u)))<.006,view);
    const last=points.find(o=>o.level===3 && o.id===ops[0].o.id);
    check(last.y<p.y);
    const camera=new T.Camera(30,aspect,.1,300);
    caseFrame(camera,{target:new T.Vector()},r,floors,"whole");
    const mesh=building.getObjectByName("opening-0-"+p.id);
    const centre=mesh.getWorldPosition(new T.Vector());
    centre.y+=(ops[0].o.head-ops[0].o.sill)/2000;
    centre.project(camera);
    check(Math.abs((centre.x+1)/2-p.x)<1e-8 && Math.abs((1-centre.y)/2-p.y)<1e-8);
  }
  const brief={width:13800,depth:9600,levels:1,bedrooms:2,baths:1,halls:2,senior:true,
    height:3150,roof:"flat",paint:"#bcddee",tiles:"#674834",balcony:0};
  const refs=[{view:"front",wall:[[0,0],[1,0],[1,1],[0,1]],openings:[
    {type:"door",x:.41,y:.3,w:.15,h:.7,level:1}
  ]}];
  const model=caseProjects(brief,caseShell(brief,refs)).A.floors[0];
  check(!model.plan.stair);
  check(caseBuilding([model],"whole").getObjectByName("flat"));
  const single=casePlan(model,0,"left");
  check(single.includes(">13800<") && !single.includes("NaN") && !single.includes("阳台"));
  const camera=new T.Camera(30,1.25,.1,160);
  caseFrame(camera,{target:new T.Vector()},null,[model],"0");
  for(const x of [-.12,13.68])for(const y of [0,1.18])for(const z of [-.12,9.48]){
    const p=new T.Vector(x,y,z).project(camera);
    check(Math.abs(p.x)<1 && Math.abs(p.y)<1);
  }
  // A straight-on reference with a different aspect is a dimension mismatch,
  // not a reason to switch to a telephoto bird's-eye view.
  const straight={view:"front",aspect:1.5,wall:[[.11,.28],[.89,.28],[.89,.85],[.11,.85]]};
  const base=[{plan:{width:12000,depth:11000,height:6380}}];
  const aligned=new T.Camera(30,1.5,.1,160);
  caseFrame(aligned,{target:new T.Vector()},straight,base,"whole");
  check(Math.abs(aligned.position.y-3.19)<.01);
  check(new T.Vector(5.88,8.9,5.38).project(aligned).y<1);

  // Use a known camera to photograph the four *outer* wall corners, then
  // compare the refit against independent mesh centres on the wall axis.
  const original=courtyardFloors("A",courtyardShell());
  for(const {plan} of original)plan.width=12000;
  const top=(original[0].plan.height+180+original[1].plan.height)/1000;
  for(const [index,view] of [[1,"left"],[2,"right"]]) {
    const source=new T.Camera(30,1.5,.1,160),target=new T.Vector();
    courtyardFrame(source,{target},index);
    source.lookAt(target);
    source.updateMatrixWorld();
    const z=index===1?[-.12,10.88]:[10.88,-.12];
    const wall=[[0,top],[1,top],[1,0],[0,0]].map(([i,y])=>{
      const p=new T.Vector(index===1?-.12:11.88,y,z[i]).project(source);
      return [(p.x+1)/2,(1-p.y)/2];
    });
    const matches=caseProject(original,{view,wall,aspect:1.5});
    check.equal(matches.length,4);
    for(const p of courtyardProjections(original,index)) {
      const q=matches.find(q=>q.id===p.id && q.level===p.floor);
      check(Math.hypot(q.x*1536-p.x,q.y*1024-p.y)<4,view);
    }
  }
}
