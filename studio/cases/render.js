// Plan geometry is in millimetres. Three uses metres, with positive Z to the south.
function caseFront(plan) {
  if(plan.balcony)return plan.balcony;
  const door=plan.level===1 && plan.openings.find(o=>o.wall==="south" && o.type!=="window");
  return door?{pos:door.pos,width:door.width+560,depth:1660,steps:true}:{depth:0};
}

function caseFurniture(room) {
  const p=courtyardFurniture(room),{w,h}=room.bb;
  const size={bed:[1640,2080],study:[1720,1980],dining:[1720,1980],
    living:[2550,2620],lounge:[2550,2620]}[p.key];
  if(size) {
    p.sx=Math.min(1,(w-80)/size[0]);
    p.sy=Math.min(1,(h-80)/size[1]);
    p.dy=Math.max(p.dy,40-(h-size[1]*p.sy)/2);
  }
  return p;
}

function casePlan(model,levelIndex,selectedWall) {
  return villaPlan(model,levelIndex,selectedWall,model.plan.style,caseFurniture,caseFront(model.plan));
}

function caseViewBox({plan}) {
  return [-1780,-1420,plan.width+3320,plan.depth+caseFront(plan).depth+2450].join(" ");
}

function caseOpeningMesh(group,o,side) {
  if(o.type==="double") {
    if(side==="north"||side==="east")group.rotation.y=Math.PI;
    group.scale.set(o.width/2000,(o.head-o.sill)/2480,1);
    courtyardOpening(group,{...o,width:2000,sill:0,head:2480},side);
  } else {
    courtyardOpening(group,o,side);
  }
}

function caseBuilding(floors,mode) {
  const root=new T.Group(),cut=mode!=="whole";
  const first=floors[0].plan, w=first.width/1000,d=first.depth/1000;
  const x=w/2-.12,z=d/2-.12, hip=first.roof==="hip";
  let y=0;
  for(const [i,model] of floors.entries()) {
    if(cut && String(i)!==mode)continue;
    const {plan}=model, h=plan.height/1000;
    const storey=part(root,"level-"+i,0,cut?0:y,0);
    box(storey,w,.18,d,x,-.18,z,stone);
    walls(storey,model,i,cut,caseOpeningMesh);
    const front=caseFront(plan);
    if(plan.balcony)balcony(storey,d-.24,hip,plan.balcony);
    else if(front.steps) {
      const steps=part(storey,"steps",front.pos/1000,0,d-.12);
      for(let j=0;j<3;j++) {
        const depth=front.depth/1000-.56+j*.28;
        box(steps,front.width/1000+j*.30,.12,depth,0,-.12*(j+1),depth/2,paper);
      }
    }
    if(cut)interior(storey,model,caseFurniture);
    else if(i>0) {
      box(storey,w+.16,.14,d+.16,x,-.16,z,first.paint);
      box(storey,w+.18,.037,d+.18,x,-.185,z,bronze);
    }
    y+=h+.18;
  }
  if(!cut) {
    const balconySpec=floors.find(m=>m.plan.balcony)?.plan.balcony;
    if(balconySpec?.timber){
      const trim=part(root,"balcony-trim",balconySpec.pos/1000,0,d-.12+Math.min(.65,balconySpec.depth/1000-.18));
      const half=balconySpec.width/2000;
      const feet=part(root,"post-bases",trim.position.x,0,trim.position.z);
      for(const side of [-1,1]){
        const axis=side*(half-.24);
        box(trim,.26,y-.34,.26,axis,0,0,"#925c3b");
        box(feet,.36,.54,.36,axis,-.37,0,stone);
      }
    }
    roof(root,d-.24,hip,{eave:y-.18,width:w,tiles:first.tiles,
      rise:Math.min(w,d)*.245,ridge:Math.max(1,6*(1-.52*d/w))});
    box(root,w+.1,.19,d+.1,x,-.37,z,silver);
    box(root,w+5,.09,d+5,x,-.46,z+.40,"#d9d2c1");
  }
  return root;
}

function caseSize(floors) {
  const {width,depth}=floors[0].plan;
  const height=floors.reduce((sum,m)=>sum+m.plan.height+180,-180);
  return {w:width/1000,d:depth/1000,h:height/1000};
}

// A physical perspective fit, not a warp of the annotated photograph.
// In wall-local coordinates try yaw, pitch and distance. For each pose solve
// focal length and lens shift by least squares over all four outside corners.
function caseFit(reference,width,height,offset) {
  const {wall,aspect}=reference;
  const points=wall.map(([x,y],i)=>({u:(x-.5)*aspect,v:y-.5,
    x:i===0||i===3?-width/2:width/2,y:i<2?height/2:-height/2}));
  const meanU=points.reduce((a,p)=>a+p.u,0)/4;
  const meanV=points.reduce((a,p)=>a+p.v,0)/4;
  const side=reference.view==="left"?1:reference.view==="right"?-1:0;
  const unit=Math.max(width,height);
  let best;
  function sample(yaw,pitch,range) {
    if((side?yaw*side<0||yaw*side>78:Math.abs(yaw)>22) ||
       pitch< -17 || pitch>35 || range<.65 || range>10)return;
    const angle=yaw*Math.PI/180, tilt=pitch*Math.PI/180, distance=unit*range;
    const s=Math.sin(angle),c=Math.cos(angle),sp=Math.sin(tilt),cp=Math.cos(tilt);
    if(distance*c*cp<offset+.2 || height/2+distance*sp<.1)return;
    let a=0,b=0;
    for(const p of points) {
      const along=p.x*s+offset*c;
      const depth=distance-along*cp-p.y*sp;
      if(depth<.4)return;
      p.a=(p.x*c-offset*s)/depth;
      p.b=(along*sp-p.y*cp)/depth;
      a+=p.a/4;b+=p.b/4;
    }
    let dot=0,norm=0;
    for(const p of points) {
      dot+=(p.a-a)*(p.u-meanU)+(p.b-b)*(p.v-meanV);
      norm+=(p.a-a)**2+(p.b-b)**2;
    }
    const f=Math.max(.44,Math.min(12,dot/norm));
    const dx=meanU-f*a,dy=meanV-f*b;
    const error=points.reduce((e,p)=>e+(p.a*f+dx-p.u)**2+(p.b*f+dy-p.v)**2,0);
    if(!best || error<best.error-1e-14)best={yaw,pitch,range,angle,tilt,distance,f,dx,dy,error};
  }
  const [tl,tr,br,bl]=wall;
  // Near-parallel edges provide no reliable estimate of viewing distance.
  // Constrain these views to the elevation so aspect errors remain visible.
  if(Math.max(Math.abs(tl[0]-bl[0]),Math.abs(tr[0]-br[0]),
              Math.abs(tl[1]-tr[1]),Math.abs(bl[1]-br[1]))<.012) {
    sample(0,0,2);
    return best;
  }
  const yaws=side?[0,12,24,36,48,60,72]:[0,10,-10,20,-20];
  for(const yaw of yaws)for(const pitch of [0,8,-8,16,-16,24,32])
    for(const r of [2,1,1.5,3,5,8,.7])sample(yaw*(side||1),pitch,r);
  for(let step=5;step>.005;step/=2) {
    for(let i=0;i<6;i++) {
      const old=best;
      for(const sign of [-1,1]) {
        sample(best.yaw+sign*step,best.pitch,best.range);
        sample(best.yaw,best.pitch+sign*step,best.range);
        sample(best.yaw,best.pitch,best.range*(1+sign*step/24));
      }
      if(old===best)break;
    }
  }
  return best;
}

const caseFaces={
  front:{side:"south",yaw:0},rear:{side:"north",yaw:180},
  left:{side:"west",yaw:-90},right:{side:"east",yaw:90}
};

function caseFrame(camera,controls,reference,floors,mode) {
  const {w,d,h}=caseSize(floors), cut=mode!=="whole";
  const x=w/2-.12,z=d/2-.12;
  const face=caseFaces[reference?.view];
  const base=(face?.yaw??28)*Math.PI/180;
  camera.clearViewOffset();
  camera.far=500;
  controls.maxDistance=240;
  controls.minDistance=3;
  controls.maxPolarAngle=Math.PI*.60;
  let yaw=base,pitch=16*Math.PI/180,distance=0;
  if(!cut && face && reference.wall?.length===4 && reference.aspect>0) {
    const lateral=Math.abs(face.yaw)===90;
    const fit=caseFit(reference,lateral?d:w,h,(lateral?w:d)/2);
    controls.target.set(x,h/2,z);
    yaw+=fit.angle;
    pitch=fit.tilt;
    distance=fit.distance;
    const scale=Math.min(1,camera.aspect/reference.aspect);
    camera.fov=2*Math.atan(.5/(fit.f*scale))*180/Math.PI;
    camera.setViewOffset(camera.aspect,1,-fit.dx*scale,-fit.dy*scale,camera.aspect,1);
  } else {
    if(cut){yaw=-16*Math.PI/180;pitch=62*Math.PI/180;}
    const front=cut?caseFront(floors[Number(mode)].plan).depth/1000:
      Math.max(...floors.map(m=>caseFront(m.plan).depth/1000));
    const top=cut?1.18:h+(floors[0].plan.roof==="hip"?Math.min(w,d)*.245+.25:.7);
    controls.target.set(x,(top-.36)/2,z+front/2);
    camera.fov=30;
    const margin=cut ? .12 : 1;
    // Fit the bounds to the actual canvas aspect, including the balcony.
    for(const a of [-1,1])for(const b of [-1,1])for(const c of [-1,1]) {
      const px=a*(w/2+margin),py=b*(top+.36)/2,pz=c*((d+front)/2+margin);
      const across=Math.abs(px*Math.cos(yaw)-pz*Math.sin(yaw));
      const along=px*Math.sin(yaw)+pz*Math.cos(yaw);
      const up=Math.abs(py*Math.cos(pitch)-along*Math.sin(pitch));
      const near=py*Math.sin(pitch)+along*Math.cos(pitch);
      distance=Math.max(distance,near+1.09*Math.max(across/camera.aspect,up)/Math.tan(Math.PI/12));
    }
  }
  camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
    .multiplyScalar(distance).add(controls.target);
  camera.lookAt(controls.target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

function caseProject(floors,reference) {
  const camera=new T.Camera(30,reference.aspect,.1,500);
  caseFrame(camera,{target:new T.Vector()},reference,floors,"whole");
  let base=0;
  const points=[];
  for(const [i,{geo,plan}] of floors.entries()) {
    const wall=geo.walls.get(caseFaces[reference.view].side);
    for(const {o} of wall.ops) {
      const center=ke(wall,o.pos);
      const p=new T.Vector(center.x/1000,(base+(o.sill+o.head)/2)/1000,center.y/1000).project(camera);
      points.push({id:o.id,level:i+1,x:(p.x+1)/2,y:(1-p.y)/2});
    }
    base+=plan.height+180;
  }
  return points;
}

function caseViewer(canvas,onOrbit=()=>{}) {
  return villaViewer(canvas,onOrbit,{
    build:caseBuilding,frame:caseFrame,frameCut:caseFrame
  });
}
