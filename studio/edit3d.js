// Both views share k.sel and the native model. The only temporary edit state is
// the immutable baseline of the current pointer gesture, never a second scene.
let studioDrag3D=null;
const studioHandles=new Map();

// These native builders use a fixed radius, the shorter side or hard-coded
// parts on an axis. Scale that axis from the catalogue dimensions, not from a
// mesh bounding box that may include accessories, cables or open doors.
const studioFixedPlan=new Set([
  "barStool","beanbag","bicycle","bike","bin","bubblePendant","ceilLamp",
  "ceilingFan","ceilingSpeaker","chandelier","clock","coatRack","deskLamp",
  "elevator","fan","firePit","floorLamp","gardenLamp","gate","hangingChair",
  "hangingPlant","inGround","lawnLamp","manifold","ottoman","outdoorSet",
  "palm","parasol","plant","plushToy","projScreen","riser","roundBed",
  "roundTable","rugRound","screenDivider","showerScreen","showerSet","shrub",
  "sideTable","stool","tableVase","tank","towelWarmer","tree","vase",
  "wallTV","waterHeater","wifiAP"
]);
const studioFixedHeight=new Set([
  "bathHeater","bicycle","bike","chair","chaise","clock","elevator","floorHeat",
  "freeTub","grabBar","laundrySink","outdoorSet","outdoorSofa","pedestalSink",
  "plushToy","rockingChair","rug","showerSet","squat","sunLounger","toilet",
  "vanity","yogaMat"
]);

function studioNativeSize(item) {
  const preset=Ht[item.key];
  if (!preset || Ur(item)) return item;
  const fixed=studioFixedPlan.has(item.type) && (item.w!==preset.w || item.d!==preset.d);
  const height=(studioFixedHeight.has(item.type) || item.key==="pantryCounter") && item.h!==preset.h;
  if (!fixed && !height) return item;
  return {...item,w:fixed?preset.w:item.w,d:fixed?preset.d:item.d,h:height?preset.h:item.h};
}

function studioFurnitureMesh(item,plan) {
  const shape=studioNativeSize(item);
  const group=YM(shape,plan);
  if (shape!==item) group.scale.set(item.w/shape.w,item.h/shape.h,item.d/shape.d);
  return group;
}

function sh(ctx,item,px) {
  const shape=studioNativeSize(item);
  if (shape===item) return studioNativeSymbol(ctx,item,px);
  ctx.save();
  ctx.scale(item.w/shape.w,item.d/shape.d);
  studioNativeSymbol(ctx,shape,px);
  ctx.restore();
}

// The upstream arc is derived from width and angle alone. 2D draw, hit test
// and 3D extrusion all share this contour.
function ya(item) {
  const points=studioNativeOutline(item);
  if (item.opt?.shape!=="arcWall") return points;
  const depth=2*Math.max(...points.map(([,y])=>Math.abs(y)));
  return depth ? points.map(([x,y])=>[x,y*item.d/depth]) : points;
}

function studioShowCeiling(item) {
  return W0.visible || (!G2 && !Tn() && !ot() &&
    (k.layer==="ceiling" || (k.sel.kind==="furn" && k.sel.id===item.id)));
}

function studioSyncCeiling() {
  if (!L0) return;
  for (const item of k.plan.furniture) {
    if (!DS(item)) continue;
    const group=vo.get(item.id)?.g;
    if (group) LS(group,studioShowCeiling(item));
  }
  studioFadeDirty=true;
}

function studioEditable3D() {
  return k.plan.phase==="original" && k.tool==="select" && !he.active &&
    !ot() && !bo.on && !studioSession && !G2;
}

// Native dimension text alone is hard to locate on a furnished plan.
// Draw the selected span only on the live canvas, never on the underlay peek.
function studioHighlightOpening(ctx) {
  if (k.sel.kind!=="opening" || studioSession ||
      document.getElementById("reviewOriginal")?.dataset.peek==="true") return;
  const op=k.plan.openings.find(o=>o.id===k.sel.id);
  const w=op && k.geo.walls.get(op.wall);
  if (!w) return;
  const center=ke(w,op.pos),half=w.ht+2/Re.s;
  ctx.save();
  ctx.setTransform(s1*Re.s,0,0,s1*Re.s,s1*Re.ox,s1*Re.oy);
  ctx.translate(center.x,center.y);
  ctx.rotate(Math.atan2(w.u.y,w.u.x));
  ctx.fillStyle="rgba(0,115,255,.22)";
  ctx.fillRect(-op.width/2,-half,op.width,half*2);
  ctx.strokeStyle="#006bef";
  ctx.lineWidth=2/Re.s;
  ctx.strokeRect(-op.width/2,-half,op.width,half*2);
  ctx.restore();
}

function studioDragPatch({base,sel,field},dx,dy) {
  const snap=value=>Math.round(value/10)*10;
  const {plan,geo}=base;
  if (sel.kind==="wall") {
    const wall=geo.walls.get(sel.id);
    const vertical=wall.a.x===wall.b.x;
    if (field==="length") return {length:wall.len+snap(vertical?dy:dx)};
    return {axis:vertical?wall.a.x+snap(dx):wall.a.y+snap(dy)};
  }
  if (sel.kind==="opening") {
    const op=plan.openings.find(o=>o.id===sel.id);
    const u=geo.walls.get(op.wall).u;
    const offset=snap(dx*u.x+dy*u.y);
    return field==="width" ? {width:op.width+2*offset} : {pos:op.pos+offset};
  }
  const item=plan.furniture.find(f=>f.id===sel.id);
  if (!field) return {x:item.x+snap(dx),y:item.y+snap(dy)};
  const angle=(item.rot||0)*Math.PI/180+(field==="d"?Math.PI/2:0);
  return {[field]:item[field]+2*snap(dx*Math.cos(angle)+dy*Math.sin(angle))};
}

// A handle is projected from the model after geometry, orbit or pane changes.
// Its plane is also the plane of the drag, so zoom never changes the unit scale.
function studioHandle(field,label,x,y,height,center=null) {
  let dot=studioHandles.get(field);
  if (!dot) {
    dot=document.createElement("span");
    dot.className="studio-handle";
    dot.dataset.resize=field;
    dot.addEventListener("pointerdown",event=>{
      if (event.button===0 && studioEditable3D() && !ys)
        studioStart3D(event,k.sel,field,dot.point.y);
    });
    Hs.append(dot);
    studioHandles.set(field,dot);
  }
  dot.title="拖动调整"+label;
  dot.point=new B(x/1000,height/1000,y/1000);
  dot.center=center;
}

function studioProjectHandles() {
  if (!studioHandles.size) return;
  lt.updateMatrixWorld();
  const {width,height}=ln.getBoundingClientRect();
  for (const dot of studioHandles.values()) {
    if (!dot.point) continue;
    // On a preset switch the viewer adjusts the far plane one frame later.
    const p=dot.point.clone().applyMatrix4(lt.matrixWorldInverse);
    const behind=p.z>=0;
    p.applyMatrix4(lt.projectionMatrix);
    dot.hidden=behind || Math.abs(p.x)>1 || Math.abs(p.y)>1;
    let left=(1+p.x)*width/2,top=(1-p.y)*height/2;
    if (dot.center) {
      // Foreshortening can otherwise put the depth handle over the seat.
      // Leave the centre free for moving, and link the dot to its real edge.
      const center=dot.center.clone().project(lt);
      const dx=(p.x-center.x)*width/2,dy=(center.y-p.y)*height/2;
      const distance=Math.hypot(dx,dy),extra=Math.max(0,22-distance);
      const angle=Math.atan2(dy,dx);
      left+=extra*Math.cos(angle);
      top+=extra*Math.sin(angle);
      dot.style.setProperty("--leader",extra+"px");
      dot.style.setProperty("--angle",(angle+Math.PI)+"rad");
    }
    dot.style.left=left+"px";
    dot.style.top=top+"px";
  }
}

function studioSyncEdit3D(error="") {
  studioSyncCeiling();
  for (const dot of studioHandles.values()) {
    dot.hidden=true;
    dot.point=null;
  }
  const {kind,id}=k.sel;
  const fields=[];
  const add=(key,label,value)=>fields.push({key,label,value});
  let name;
  const editable=studioEditable3D();
  if (editable && kind==="wall") {
    const wall=k.geo.walls.get(id);
    if (wall && (wall.a.x===wall.b.x || wall.a.y===wall.b.y)) {
      const {a,b}=wall,vertical=a.x===b.x;
      name=vertical?"纵墙":"横墙";
      add("length","墙长",wall.len);
      add("t","墙厚",wall.w.t);
      add("axis",vertical?"墙中线 X":"墙中线 Y",vertical?a.x:a.y);
      studioHandle("length","墙长",Math.max(a.x,b.x),Math.max(a.y,b.y),k.plan.height*cn.scale.y);
    }
  } else if (editable && kind==="opening") {
    const op=k.plan.openings.find(o=>o.id===id);
    const wall=op && k.geo.walls.get(op.wall);
    if (wall) {
      name=op.type==="hole"?"洞口":Bn(op.type)?"门":"窗";
      add("width","宽度",op.width);
      const from=Math.abs(wall.u.x)>Math.abs(wall.u.y)
        ? (wall.u.x>0?"左":"右") : (wall.u.y>0?"上":"下");
      add("pos","中心距"+from+"端",op.pos);
      add("sill","离地高度",op.sill);
      add("head","洞口顶高",op.head);
      const p=ke(wall,op.pos+op.width/2);
      studioHandle("width","宽度",p.x,p.y,(op.sill+op.head)/2*cn.scale.y);
    }
  } else if (editable && kind==="furn") {
    const item=k.plan.furniture.find(f=>f.id===id);
    if (item) {
      name=item.name||"家具";
      add("w","宽度",item.w);
      add("d","进深",item.d);
      add("h","高度",item.h);
      add("x","中心 X",item.x);
      add("y","中心 Y",item.y);
      const a=(item.rot||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
      const height=(vo.get(id)?.g.position.y||0)*1000+item.h/2;
      const center=new B(item.x/1000,height/1000,item.y/1000);
      studioHandle("w","宽度",item.x+c*item.w/2,item.y+s*item.w/2,height,center);
      studioHandle("d","进深",item.x-s*item.d/2,item.y+c*item.d/2,height,center);
    }
  }
  studioRenderEditBar(name?{kind,id,name,fields,dragging:!!studioDrag3D,error}:null);
  if (name) studioProjectHandles();
}

function studioClearEdit() {
  Et(null);
}

function studioEditValue(key,value) {
  if (!studioEditable3D() || studioDrag3D) return false;
  let next;
  try {
    next=studioTransform3D(studioModel(),k.sel,{[key]:value});
  } catch (error) {
    studioSyncEdit3D(error.message);
    return false;
  }
  studioSwap(next);
  Le();
  return true;
}

function studioPublish3D(model) {
  studioSwap(model);
  oc();
  Nt("change");
}

function studioPreview3D(dx,dy) {
  const drag=studioDrag3D;
  const patch=studioDragPatch(drag,dx,dy);
  if (drag.last && Object.keys(patch).every(key=>patch[key]===drag.last[key])) return;
  drag.last=patch;
  const origin=studioDragPatch(drag,0,0);
  if (Object.keys(patch).every(key=>patch[key]===origin[key])) {
    // Returning to the starting point must not clear the native redo stack.
    drag.error="";
    if (k.plan!==drag.base.plan) studioPublish3D(drag.base);
    else studioSyncEdit3D();
    return;
  }
  let next;
  try {
    next=studioTransform3D(drag.base,drag.sel,patch);
  } catch (error) {
    drag.error=error.message;
    studioSyncEdit3D(drag.error);
    return;
  }
  drag.error="";
  studioPublish3D(next);
}

function studioEnd3D(commit) {
  const drag=studioDrag3D;
  if (!drag) return;
  studioDrag3D=null;
  if (ln.hasPointerCapture(drag.pointerId)) ln.releasePointerCapture(drag.pointerId);
  ln.style.cursor="";
  if (k.plan!==drag.base.plan) {
    if (commit && !drag.error) Le();
    else {
      studioPublish3D(drag.base);
      Nt("select");
    }
  }
  studioSyncEdit3D(commit?drag.error:"");
}

function studioDragPoint(event,plane) {
  Nl.setFromCamera(Of(event),lt);
  return Nl.ray.intersectPlane(plane,new B());
}

function studioStart3D(event,sel,field,elevation) {
  event.preventDefault();
  event.stopImmediatePropagation();
  if (studioDrag3D || k.transitioning) return;
  document.activeElement?.blur();
  Et(sel.kind,sel.id);
  if (!studioEditBar || studioEditBar.bar.hidden || (k.opts.lock3d && sel.kind==="furn")) return;
  const plane=new xi(new B(0,1,0),-elevation);
  const point=studioDragPoint(event,plane);
  if (!point) return;
  // Finish a previous pending save before replacing the model with a preview.
  if (!k.saved) au(true);
  studioDrag3D={base:studioModel(),sel:k.sel,field,point,plane,
    x:event.clientX,y:event.clientY,pointerId:event.pointerId};
  ln.setPointerCapture(event.pointerId);
  ln.style.cursor="grabbing";
}

function studioMove3D(event) {
  const drag=studioDrag3D;
  if (!drag || event.pointerId!==drag.pointerId) return;
  event.stopImmediatePropagation();
  if (!drag.last && Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<4) return;
  const point=studioDragPoint(event,drag.plane);
  if (point) studioPreview3D((point.x-drag.point.x)*1000,(point.z-drag.point.z)*1000);
}

// Intercept just the single-storey edit path before OrbitControls sees a
// pointerdown. Blank space keeps its native orbit, pan and click-to-clear.
function studioBegin3D(event) {
  if (Ae) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return true;
  }
  if (he.active || ot() || bo.on || event.button!==0) return false;
  if (!studioSession && k.plan.phase!=="original") return false;
  oa=g0=null;
  if (!studioEditable3D()) return true;
  const hit=studioPick3D(event);
  if (hit) studioStart3D(event,hit,null,hit.point.y);
  else {
    const action=ef(event,false);
    if (action?.kind==="switch") return false;
    g0={none:true,x:event.clientX,y:event.clientY};
  }
  return true;
}

function studioBindEdit3D() {
  w0("commit",info=>{if (!info?.saved) studioSyncEdit3D();});
  for (const event of ["select","change","tool","phase","layer"])
    w0(event,()=>studioSyncEdit3D());
  zt.addEventListener("change",studioProjectHandles);
  new ResizeObserver(studioProjectHandles).observe(ln);
  Hs.addEventListener("pointermove",studioMove3D,true);
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
    Hs.addEventListener(type,event=>{
      if (event.pointerId!==studioDrag3D?.pointerId) return;
      if (type==="pointerup") studioMove3D(event);
      studioEnd3D(type==="pointerup");
    },true);
  }
  Hs.addEventListener("dblclick",event=>{
    if (event.target!==ln || he.active) return;
    if (studioSession) return event.stopImmediatePropagation();
    if (!studioEditable3D()) return;
    const hit=studioPick3D(event);
    if (!hit) return;
    event.stopImmediatePropagation();
    if (hit.kind==="opening" && gs.has(hit.id)) {
      Y8(hit.id);
      rs();
    }
  },true);
  Hs.addEventListener("wheel",event=>{
    if (studioDrag3D) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },{passive:false,capture:true});
  window.addEventListener("pointerdown",event=>{
    if (!studioDrag3D) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  },true);
  window.addEventListener("keydown",event=>{
    if (!studioDrag3D) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key==="Escape") studioEnd3D(false);
  },true);
  window.addEventListener("blur",()=>studioEnd3D(false));
}
