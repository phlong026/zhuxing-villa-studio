// Use immutable plan objects. The native ka() and gB() caches key by identity.
let villaKey, villaFloorKeys=[], villaView, villaManual=false;
const villaPane=document.getElementById("pane3d"), villaCanvas=document.getElementById("c3d");

// The viewer has no walk-through or live furniture animations. Rendering
// once per edit/orbit avoids redrawing every mesh while the canvas is idle.
let villaFrame=0;
function villaDraw() {
  if (villaFrame) return;
  villaFrame=requestAnimationFrame(time=>{
    villaFrame=0;
    if (villaCanvas.style.display!=="none") n6(time);
  });
}

// Static meshes on each floor share draw calls by material. Keep glass,
// animated parents and instanced objects outside these opaque batches.
const villaBatches=new WeakMap();
function villaBatch(root) {
  if (villaBatches.has(root)) return;
  const groups=new Map(), hidden=new Set(), merged=[];
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert();
  root.traverseVisible(mesh=>{
    if (!mesh.isMesh || mesh.children.length || mesh.isInstancedMesh || mesh.isSkinnedMesh ||
        mesh.matrixWorld.determinant()<0) return;
    const geo=mesh.geometry, multi=Array.isArray(mesh.material);
    if (multi && (!geo.index || !geo.groups.length)) return;
    const faces=multi?geo.groups:[{materialIndex:0}];
    const materials=multi?mesh.material:[mesh.material];
    if (faces.some(f=>materials[f.materialIndex].transparent)) return;
    for (const face of faces) {
      const material=materials[face.materialIndex];
      const key=[material.id,mesh.castShadow,mesh.receiveShadow,mesh.renderOrder,
        !!geo.index,Object.keys(geo.attributes).sort()].join("|");
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push({mesh,material,face:multi?face:null});
    }
  });
  const copies=new Map();
  for (const parts of groups.values()) {
    const first=parts[0];
    if (parts.length<3 && !parts.some(part=>part.face)) continue;
    const geometries=parts.map(({mesh,face})=>{
      if (!copies.has(mesh)) {
        const matrix=new it().multiplyMatrices(inverse,mesh.matrixWorld);
        copies.set(mesh,mesh.geometry.clone().applyMatrix4(matrix));
      }
      const copy=copies.get(mesh);
      if (!face) return copy;
      // Native walls assign six materials per box. Keep the original face
      // indices, including door jambs and the contrasting wall tops.
      const piece=new _t();
      piece.attributes=copy.attributes;
      return piece.setIndex(Array.from(copy.index.array.subarray(face.start,face.start+face.count)));
    });
    const combined=o1(geometries,false);
    if (!combined) throw Error("三维模型的网格属性不兼容。");
    const batch=new fe(combined,first.material);
    batch.castShadow=first.mesh.castShadow;
    batch.receiveShadow=first.mesh.receiveShadow;
    batch.renderOrder=first.mesh.renderOrder;
    root.add(batch);
    merged.push(batch);
    for (const {mesh} of parts) {
      mesh.visible=false;
      hidden.add(mesh);
    }
  }
  villaBatches.set(root,{hidden,merged});
}

function villaUnbatch(root) {
  const batch=villaBatches.get(root);
  if (!batch) return;
  for (const object of batch.hidden) object.visible=true;
  for (const mesh of batch.merged) {
    root.remove(mesh);
    mesh.geometry.dispose();
  }
  villaBatches.delete(root);
}

function villaLoad(spec,index) {
  const next=zL({...spec,cur:index});
  const keys=spec.floors.map(f=>JSON.stringify([spec.look,spec.site,spec.north,f]));
  next.floors.forEach((floor,i)=>{
    const old=J.floors[i];
    if (!old) return;
    if (villaFloorKeys[i]===keys[i]) {
      next.floors[i]=old;
      return;
    }
    // zL creates new ids for every import. Match the demo's stable furniture
    // slots so To() only rebuilds meshes whose dimensions or material changed.
    for (const [n,item] of floor.plan.furniture.entries()) {
      const before=old.plan.furniture[n];
      if (before?.key===item.key) item.id=before.id;
    }
  });
  Mp(next);
  villaFloorKeys=keys;
}

function villaDetail(floor,focus) {
  const hole=floor.voids?.find(v=>v.name===(focus==="stair"?"楼梯井":"客厅挑空"));
  if (hole) {
    const [x,y,x2,y2]=hole.rect;
    return {x:(x+x2)/2,z:(y+y2)/2,w:x2-x,d:y2-y};
  }
  // The study fills the former atrium. Keep looking at that bay to compare.
  const room=floor.rooms.find(r=>r.name==="书房");
  if (!room) throw Error("当前楼层没有可观察的洞口。");
  return {x:room.at[0],z:room.at[1],w:4400,d:6000};
}

function villaFit() {
  const {spec,focus}=villaView;
  const boxes=Ua().map(i=>{
    const {plan}=J.floors[i];
    const b=(i===J.cur?k.geo:ka(plan).geo).bounds;
    const base=Nr(i);
    return {x:b.x/1000,z:b.y/1000,w:b.w/1000,d:b.h/1000,
      lo:base-J.slab/1000,hi:base+plan.height/1000};
  });
  let p=J.view3d==="all"?1.04:.62, t=-.51;
  if (focus) {
    const b=villaDetail(spec.floors[J.cur],focus);
    boxes.length=0;
    boxes.push({x:(b.x-b.w/2)/1000,z:(b.z-b.d/2)/1000,
      w:b.w/1000,d:b.d/1000,lo:-1.3,hi:.75});
    p=focus==="stair"?.29:.4;
    t=-.18;
  }
  const mid=(lo,hi)=>(Math.min(...boxes.map(lo))+Math.max(...boxes.map(hi)))/2;
  const target=new B(mid(b=>b.x,b=>b.x+b.w),mid(b=>b.lo,b=>b.hi),mid(b=>b.z,b=>b.z+b.d));
  // Same corner projection as studioCamera, with a separate box per floor:
  // the ground-floor garden must not add empty sky to the upper storeys.
  const slope=Math.tan(lt.fov*Math.PI/360);
  let r=3;
  for (const b of boxes)
    for (const x of [b.x-target.x,b.x+b.w-target.x])
      for (const y of [b.lo-target.y,b.hi-target.y])
        for (const z of [b.z-target.z,b.z+b.d-target.z]) {
          const side=x*Math.cos(t)-z*Math.sin(t),along=x*Math.sin(t)+z*Math.cos(t);
          const up=y*Math.sin(p)-along*Math.cos(p),depth=y*Math.cos(p)+along*Math.sin(p);
          r=Math.max(r,depth+1.11*Math.max(Math.abs(up),Math.abs(side)/lt.aspect)/slope);
        }
  zt.maxDistance=zt.studioMaxDistance=Math.max(120,r*1.3);
  Vo({target,r,p,t});
}

window.villaRender=(spec,index,mode,focus="",reset=false)=>{
  try {
    if (!Number.isInteger(index) || !spec.floors[index]) throw Error("楼层不存在。");
    if (!["all","explode","cut","one"].includes(mode) || !["","stair","atrium"].includes(focus))
      throw Error("不支持的三维视图。");
    // The stair opening belongs to the receiving slab. Cut off the walls
    // above the selected slab while retaining the actual stairs below it.
    if (focus==="atrium") index=1;
    if (focus==="stair") index=Math.max(1,index);
    const view=focus?"cut":mode==="explode"?"all":mode;
    const gap=Number(!focus && mode==="explode");
    const key=JSON.stringify(spec), changed=key!==villaKey, switched=index!==J.cur;
    const rebuild=changed || switched || view!==J.view3d;
    const move=gap!==ri.ex.x;
    if (changed) villaLoad(spec,index);
    else if (switched) {
      J.cur=index;
      k.plan=J.floors[index].plan;
    }
    if (changed || switched) Ha(true);
    k.view="3d";
    J.view3d=view;
    // Move the existing floor groups directly to the final vertical offset.
    Fp(gap,0);
    ri.ex.x=gap;
    villaView={spec,focus};
    const first=!L0;
    if (first) {
      oS(villaCanvas,villaPane);
      p0.shadowMap.autoUpdate=false;
      zt.enableDamping=false;
      zt.addEventListener("start",()=>{villaManual=true});
      zt.addEventListener("change",villaDraw);
      new ResizeObserver(()=>{
        R3();
        if (!villaManual) villaFit();
        villaDraw();
      }).observe(villaPane);
    } else if (rebuild) {
      for (const root of [cn,Yn,Jn,Rn]) villaUnbatch(root);
      Qs();
      To();
    } else if (move) {
      for (const {g,i} of im) g.position.y=Nr(i);
      Kn.position.y=uB();
      Va();
    }
    if (first || rebuild) {
      for (const root of [cn,Yn,Jn,Rn]) villaBatch(root);
      for (const {g} of im) villaBatch(g);
    }
    if (first || rebuild || move) p0.shadowMap.needsUpdate=true;
    nm(focus==="stair"?.08:focus==="atrium"?.85:null);
    if (first || reset || (focus && !villaManual)) {
      villaManual=false;
      villaFit();
    }
    villaDraw();
    villaKey=key;
    window.villaError="";
    return true;
  } catch(error) {
    window.villaError=error.message||String(error);
    return false;
  }
};
