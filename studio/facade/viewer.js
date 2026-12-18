// A landscaped presentation base. A fixed seed keeps all angles consistent.
function garden(root,d) {
  const g=part(root,"garden",5.88,-.36,d/2);
  let seed=123;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  const a=d/2, green=["#77925b","#9da85c","#597b54","#859959"];
  box(g,18.4,.34,d+7.3,0,-.38,.48,"#aaa18e");
  box(g,18.36,.08,d+7.26,0,-.06,.48,"#c5c3a9");
  box(g,13.8,.08,d+2.3,0,-.04,.2,"#ddd6c5");
  for(let s of [-1,1]) {
    box(g,6.09,.075,2.58,s*5.03,0,a+2.64,"#9ca876");
    box(g,1.88,.075,d+2.72,s*7.99,0,-.6,"#9da978");
    box(g,3.6,.09,.24,s*4.19,.045,a+1.13,stone);
  }
  for(let j=0;j<4;j++)box(g,3.84,.085,.48,0,0,a+2.35+j*.51,paper);
  function bush(x,y,z,s,color) {
    const mesh=sphere(g,s,x,y,z,color);
    mesh.scale.set(1,.76,.92);
    mesh.receiveShadow=true;
  }
  function tree(x,z,h) {
    const offset=rand()-.5;
    bar(g,[x,0,z],[x+offset,h*.79,z+.2],.081,"#69543f");
    for(let i=0;i<9;i++){
      const t=i*2.4;
      const px=x+offset+.92*Math.cos(t), pz=z+.7*Math.sin(t), py=h*(.55+i*.047);
      bar(g,[x+offset*.6,h*.42,z],[px,py,pz],.039,"#69543f");
      for(let j=0;j<9;j++) {
        const r=rand()*.41+.24;
        bush(px+rand()-.5,py+rand()*.8,pz+rand()-.5,r,green[(i+j)%4]);
      }
    }
  }
  tree(-7.77,a-.92,4.6);tree(-7.66,-a,3.5);tree(7.83,-a+.86,5.5);
  tree(8.08,a-1.4,2.7);
  for(const s of [-1,1]) {
    for(let j=0;j<58;j++){
      const x=s*(2.68+rand()*5.88),z=a+1.55+rand()*.92;
      const radius=.15+rand()*.34;
      bush(x,radius*.82,z,radius,green[j%4]);
    }
    for(let j=0;j<15;j++)bush(s*(7.45+.8*rand()),.33,rand()*d-a,rand()*.38+.25,green[j%4]);
    for(const z of [a+2.9,a+3.76]){
      box(g,.15,.52,.15,s*2.18,.08,z,bronze);
      box(g,.13,.11,.13,s*2.18,.49,z,"#ffe2af");
      box(g,.18,.045,.18,s*2.18,.6,z,bronze);
    }
  }
}

// Repeat identical trim, leaves and tile profiles in a single draw per finish.
function instanceMeshes(root) {
  root.updateMatrixWorld(true);
  const batches=new Map();
  root.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const geo=mesh.geometry, p=geo.parameters;
    let unit;
    if(geo.type==="BoxGeometry")unit=[p.width,p.height,p.depth];
    else if(geo.type==="CylinderGeometry" && p.radiusTop===p.radiusBottom)
      unit=[p.radiusTop,p.height,p.radiusBottom];
    else if(geo.type==="SphereGeometry")unit=[p.radius,p.radius,p.radius];
    else return;
    const key=geo.type+mesh.material.id;
    if(!batches.has(key))batches.set(key,[]);
    batches.get(key).push({mesh,unit});
  });
  for (const list of batches.values()) {
    if(list.length<3)continue;
    const sample=list[0].mesh;
    const type=sample.geometry.type;
    const shape=type==="BoxGeometry"?new T.BoxGeometry():
      type==="SphereGeometry"?new T.SphereGeometry(1,12,9):new T.CylinderGeometry(1,1,1,8);
    const batch=new T.Instances(shape,sample.material,list.length);
    batch.castShadow=batch.receiveShadow=true;
    for(const [index,{mesh,unit}] of list.entries()){
      batch.setMatrixAt(index,mesh.matrixWorld.clone().scale(new T.Vector(...unit)));
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    root.add(batch);
  }
}

const angles=[
  {label:"右前方",yaw:28},
  {label:"正立面",yaw:0},
  {label:"左前方",yaw:-36},
  {label:"背立面",yaw:160},
];
function villaViewer(canvas,onOrbit,custom) {
  const renderer=new T.Renderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true});
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.type=T.SoftShadow;
  const scene=new T.Scene(), camera=new T.Camera(30,1,.1,160);
  const controls=new T.Orbit(camera,canvas);
  controls.enablePan=false;
  controls.minDistance=10;
  controls.maxDistance=65;
  controls.maxPolarAngle=Math.PI*.5;
  controls.minPolarAngle=.025;
  controls.rotateSpeed=.65;
  controls.addEventListener("start",onOrbit);
  scene.add(new T.Hemisphere("#f2f8ff","#e1d6c2",1.85));
  const sun=new T.Sun("#fff1db",2.08);
  sun.position.set(-5,22,20);
  sun.target.position.set(5.88,1,5);
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-15,right:15,top:15,bottom:-15,near:2,far:55});
  sun.shadow.mapSize.set(2048,2048);
  sun.shadow.normalBias=.018; sun.shadow.bias=-.00016;
  const bounce=new T.Sun("#eef7ff",.72);
  bounce.position.set(15,7,-3);
  scene.add(sun,sun.target,bounce);

  let house, floors, view, angle=0;
  const render=()=>renderer.render(scene,camera);
  let settingPose=false;
  controls.addEventListener("change",()=>{if(!settingPose)render()});
  function size(w,h,ratio){
    if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
  }
  function fit(index) {
    angle=index;
    const cut=view!=="whole";
    if (custom) {
      camera.clearViewOffset();
      camera.fov=30;
      camera.updateProjectionMatrix();
      if (!cut || custom.frameCut) {
        (cut?custom.frameCut:custom.frame)(camera,controls,index,floors,view);
        controls.update();
        render();
        return;
      }
    }
    const d=(floors[0].plan.depth-240)/1000;
    const yaw=(cut?-16:angles[index].yaw)*Math.PI/180;
    const pitch=(cut?61:index===1?6:16)*Math.PI/180;
    // Fit the plinth and eaves separately. Fitting a tall box around the
    // garden would waste most of the drawing space above the lawn.
    const center=cut?.48:2.61;
    const offset=cut?.4:.45;
    const limits=cut?[[6,d/2+.45,1.18],[3,d/2+(view==="0"?2.73:1.68),-.36]]:
      [[9.2,d/2+3.65,-.74],[6.9,d/2+1,6.66],[2.2,.5,8.96]];
    const slope=Math.tan(Math.PI/12);
    let distance=0;
    for(const [w,h,height] of limits)for(const x of [-w,w])for(const z of [-h,h]){
      const y=height-center, lateral=x*Math.cos(yaw)-z*Math.sin(yaw);
      const along=x*Math.sin(yaw)+z*Math.cos(yaw);
      const up=y*Math.cos(pitch)-along*Math.sin(pitch);
      const near=y*Math.sin(pitch)+along*Math.cos(pitch);
      distance=Math.max(distance,near+Math.max(1.08*Math.abs(lateral)/camera.aspect,1.17*Math.abs(up))/slope);
    }
    controls.target.set(5.88,center,d/2+offset);
    camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
      .multiplyScalar(distance).add(controls.target);
    settingPose=true;
    controls.update();
    settingPose=false;
    render();
  }
  function resize() {
    if (!canvas.clientWidth || !canvas.clientHeight || !house)return;
    size(canvas.clientWidth,canvas.clientHeight,custom?.pixelRatio?.(canvas)??Math.min(1.75,window.devicePixelRatio));
    fit(angle);
  }
  function load(next,mode) {
    if(house) {
      scene.remove(house);
      house.traverse(obj=>{
        if(obj.isInstancedMesh)obj.dispose();
        if(obj.geometry)obj.geometry.dispose();
      });
    }
    floors=next;view=mode;
    house=(custom?.build??villaBuilding)(floors,view);
    if(!custom && view==="whole")garden(house,(floors[0].plan.depth-240)/1000);
    instanceMeshes(house);
    scene.add(house);
    renderer.shadowMap.needsUpdate=true;
  }
  function thumbnails(data,indices) {
    load(data,"whole");
    size(300,192,1);
    const results=indices.map(i=>{
      fit(i);
      return canvas.toDataURL("image/png");
    });
    return results;
  }
  new ResizeObserver(()=>{
    if (canvas.clientWidth!==canvas.width/renderer.getPixelRatio() ||
        canvas.clientHeight!==canvas.height/renderer.getPixelRatio())resize();
  }).observe(canvas);
  return {thumbnails,fit,show(data,mode,index) {
    if (data!==floors || mode!==view)load(data,mode);
    angle=index;
    resize();
  }};
}
