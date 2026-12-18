// One instanced mesh for the whole building, including the stair treads.
// The names below live inside the pinned editor module and refer to Three.js.
let villaQuickView;
function villaCreateQuick() {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "display:block!important;position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab";
  villaPane.append(canvas);
  const renderer = new Ph({canvas,antialias:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,1.5));
  renderer.setClearColor(0xe7edec);
  const scene = new Ra(), camera = new Pn(36,1,.05,260);
  const orbit = new D8(camera,canvas);
  orbit.maxPolarAngle=Math.PI*.49;
  orbit.minDistance=1.3;
  orbit.maxDistance=145;
  const sun = new Jf(0xfffaf0,2.05);
  sun.position.set(3,24,14);
  sun.target.position.set(11,2,9);
  sun.castShadow=true;
  const shadow=sun.shadow;
  Object.assign(shadow.camera,{left:-18,right:18,bottom:-18,top:18,near:.5,far:66});
  shadow.camera.updateProjectionMatrix();
  shadow.mapSize.set(1024,1024);
  shadow.normalBias=.036;
  shadow.bias=-.00025;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=ap;
  renderer.shadowMap.autoUpdate=false;
  const fill = new Jf(0xe8f5ff,.7);
  fill.position.set(15,11,-8);
  scene.add(new f8(0xfffdf9,0xdce5e3,1.74),sun,sun.target,fill);
  const mesh = new u3(new tt(),new s0({roughness:.92}),3000);
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.frustumCulled=false;
  scene.add(mesh);
  const matrix=new it(), tint=new We();
  let pending=0, manual=false, latest, pointer;
  // A click picks the corresponding plan. Orbit drags and pinch gestures never select.
  canvas.addEventListener("pointerdown",event=>{
    pointer=event.isPrimary && event.button===0 ? [event.clientX,event.clientY] : null;
  });
  canvas.addEventListener("pointerup",event=>{
    if (!pointer || !latest || latest.focus || Math.hypot(event.clientX-pointer[0],event.clientY-pointer[1])>4) return;
    const rect=canvas.getBoundingClientRect(), ray=new Ch();
    const x=2*(event.clientX-rect.left)/rect.width-1, y=1-2*(event.clientY-rect.top)/rect.height;
    ray.setFromCamera({x,y},camera);
    const hit=ray.intersectObject(mesh,false)[0];
    if (hit) window.villaSelectFloor(latest.pieces[hit.instanceId][7]);
  });
  function paint() {
    if (pending) return;
    pending=requestAnimationFrame(()=>{
      pending=0;
      if (canvas.style.display!=="none") renderer.render(scene,camera);
    });
  }
  function fit() {
    if (!latest) return;
    const {pieces,focus,region,stacked}=latest;
    let x0=Infinity,y0=Infinity,h0=Infinity,x1=-Infinity,y1=-Infinity,h1=-Infinity;
    for (const [x,y,h,r,d,t] of pieces) {
      x0=Math.min(x0,x); x1=Math.max(x1,r);
      y0=Math.min(y0,y); y1=Math.max(y1,d);
      h0=Math.min(h0,h); h1=Math.max(h1,t);
    }
    const pitch=focus ? .33 : stacked ? 1.035 : .6, yaw=focus ? -.19 : -.49;
    const target=region ? new B(region.x/1000,(h1-680)/1000,region.y/1000)
      : new B((x0+x1)/2000,(h0+h1)/2000,(y0+y1)/2000);
    const slope=Math.tan(camera.fov*Math.PI/360);
    let distance=region ? Math.max(region.d,region.w/camera.aspect)/2000/slope*1.29+1 : 3;
    if (!region) for (const [l,n,b,r,s,t] of pieces) {
      for (const x of [l/1000-target.x,r/1000-target.x]) {
        for (const z of [n/1000-target.z,s/1000-target.z]) {
          const side=x*Math.cos(yaw)-z*Math.sin(yaw),along=x*Math.sin(yaw)+z*Math.cos(yaw);
          for (const y of [b/1000-target.y,t/1000-target.y]) {
            const up=y*Math.sin(pitch)-along*Math.cos(pitch);
            const depth=y*Math.cos(pitch)+along*Math.sin(pitch);
            distance=Math.max(distance,depth+1.14*Math.max(Math.abs(up),Math.abs(side)/camera.aspect)/slope);
          }
        }
      }
    }
    orbit.target.copy(target);
    camera.position.setFromSphericalCoords(distance,pitch,yaw).add(target);
    orbit.update();
    manual=false;
  }
  function size() {
    const {width,height}=villaPane.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
    if (!manual) fit();
    paint();
  }
  size();
  new ResizeObserver(size).observe(villaPane);
  orbit.addEventListener("start",()=>{manual=true});
  orbit.addEventListener("change",paint);
  return {canvas,update(pieces,stacked,focus,region,reset) {
    if (pieces.length>mesh.instanceMatrix.count) throw Error("模型超出流畅档容量");
    mesh.count=pieces.length;
    mesh.boundingSphere=null;
    for (let i=0;i<pieces.length;i++) {
      const [x,y,z,r,d,h,color]=pieces[i];
      matrix.makeScale((r-x)/1000,(h-z)/1000,(d-y)/1000);
      matrix.setPosition((x+r)/2000,(h+z)/2000,(y+d)/2000);
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,tint.setHex(color));
    }
    mesh.instanceMatrix.needsUpdate=true;
    mesh.instanceColor.needsUpdate=true;
    renderer.shadowMap.needsUpdate=true;
    latest={pieces,focus,region,stacked};
    if (reset || (focus && !manual)) fit();
    paint();
  }};
}
window.villaQuick=(pieces,spec,index,mode,focus,reset)=>{
  const detail=document.getElementById("c3d");
  if (!pieces) {
    if (villaQuickView) villaQuickView.canvas.style.setProperty("display","none","important");
    detail.style.setProperty("display","block","important");
    return;
  }
  villaQuickView ??= villaCreateQuick();
  const floor = spec.floors[focus==="stair" ? Math.max(index,1) : 1];
  const box = focus && villaDetail(floor,focus);
  detail.style.setProperty("display","none","important");
  villaQuickView.canvas.style.setProperty("display","block","important");
  villaQuickView.update(pieces,mode==="explode" || mode==="all",focus,box && {...box,y:box.z},reset);
  window.villaError="";
};
