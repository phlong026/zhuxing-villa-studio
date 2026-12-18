const assert=require("node:assert/strict");
const shell=courtyardShell();
const baseline=villaSignature(shell);
for(const code of ["A","B","C"]){
  const data=courtyardFloors(code,shell);
  for(const level of [0,1]){
    data[level]=villaMove(data[level],"left",3600);
    const cut=courtyardBuilding(data,String(level));
    assert.equal(cut.getObjectByName("wall-"+level+"-left").position.x,3.6);
    assert.ok(cut.getObjectByName(level?"balcony":"porch"));
    assert.ok(!cut.getObjectByName("roof"));
    assert.ok(cut.getObjectByName("stair"));
  }
  assert.equal(villaSignature(data),baseline);
  const root=courtyardBuilding(data,"whole");
  root.updateMatrixWorld(true);
  for(const n of ["hip","balcony","porch","post-west","post-east"])assert.ok(root.getObjectByName(n),n);
  // A single pair of column bases, aligned with the porch in plan.
  const porch=root.getObjectByName("porch");
  const bases=porch.children.filter(m=>m.position.y>0);
  assert.equal(bases.length,2);
  for(const [i,side] of ["west","east"].entries()){
    const p=root.getObjectByName("post-"+side).getWorldPosition(new T.Vector());
    const foot=bases[i].getWorldPosition(new T.Vector());
    assert.ok(Math.hypot(p.x-foot.x,p.z-foot.z)<.001);
  }
  for(const m of root.getObjectByName("foundation").children){
    if(m.geometry?.type!=="BoxGeometry")continue;
    const {width,height,depth}=m.geometry.parameters;
    const q=m.getWorldPosition(new T.Vector());
    if(Math.abs(q.x-5.88)<width/2 && q.z+depth/2>=10.76 && q.y<2.48)
      assert.ok(q.y+height/2<=.001,"基础不得高出门槛");
  }
  let count=0;
  for(const [level,model] of data.entries())for(const w of model.geo.active.filter(w=>w.w.exterior)) {
    for(const {o} of w.ops){
      const mesh=root.getObjectByName("opening-"+level+"-"+o.id);
      const p=mesh.getWorldPosition(new T.Vector()), c=ke(w,o.pos);
      assert.deepEqual([p.x,p.y,p.z].map(n=>Math.round(1000*n)),[c.x,o.sill+level*3140,c.y]);
      count++;
    }
  }
  assert.equal(count,20);
  for(let i=0;i<4;i++){
    const camera=new T.Camera(30,1.5,.1,160),target=new T.Vector();
    courtyardFrame(camera,{target},i);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const q=new T.Vector(5.88,3.5,5.38).project(camera);
    assert.ok(Math.abs(q.x)<.13 && Math.abs(q.y)<.2);
    assert.ok(i===3?camera.position.z<0:camera.position.z>11);
  }
}
const poses=courtyardPoses.map((_,index)=>courtyardProjections(shell,index));
assert.deepEqual(poses.map(ops=>ops.length),[6,4,4,6]);
for(const ops of poses)for(const [i,p] of ops.entries()){
  assert.ok(p.x>0&&p.x<1536&&p.y>0&&p.y<1024);
  if(i && p.floor===ops[i-1].floor)assert.ok(p.x>ops[i-1].x);
}
assert.equal(poses[0][1].x,768);
assert.equal(poses[0][1].id,"south-5880");
// In both generated obliques the ridge is visibly above the near eave.
// Reject a fit which collapses the entire near roof slope at eye level.
{
  const model=courtyardBuilding(courtyardFloors("A",shell),"whole");
  model.updateMatrixWorld(true);
  const hip=model.getObjectByName("hip");
  const front=hip.children.find(child=>child.geometry.attributes.position.count===6 && child.geometry.attributes.position.getZ(0)>0);
  const vertex=i=>new T.Vector().fromBufferAttribute(front.geometry.attributes.position,i).applyMatrix4(front.matrixWorld);
  for(const index of [1,2]){
    const camera=new T.Camera(30,1.5,.1,160),target=new T.Vector();
    courtyardFrame(camera,{target},index);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const ridge=vertex(index===1?5:2).project(camera);
    const eave=vertex(index===1?0:1).project(camera);
    assert.ok((ridge.y-eave.y)*512>35,"侧视屋脊应高于近侧檐口");
  }
}
