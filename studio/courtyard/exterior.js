// Camera poses fitted to the pictured masonry corners at 1536 × 1024.
// yaw, radius, focal length in pixels, eye height, lateral shift, vertical shift
const courtyardPoses=[
  [0,20.62,1500,3.56,0,0],
  [-30.802,26.078,1982,1.497,-.656,195],
  [30.647,30.217,2312,1,.804,250],
  [180,20.62,1500,3.62,.025,0]
];

function courtyardFrame(camera,controls,index){
  const [yaw,r,f,y,dx,dy]=courtyardPoses[index], a=yaw*Math.PI/180;
  const c=Math.cos(a), s=Math.sin(a);
  controls.target.set(5.88-dx*c,y,5.38+dx*s);
  camera.position.set(r*s,0,r*c).add(controls.target);
  camera.fov=2*Math.atan(512/f)*180/Math.PI;
  camera.setViewOffset(1536,1024,0,-dy,1536,1024);
}

function courtyardOpening(g,o,side){
  const w=o.width/1000,h=(o.head-o.sill)/1000;
  const sign=side==="north"||side==="east"?-1:1;
  const steel="#272729", wood="#643b29";
  if(o.type==="double"){
    box(g,w,h,.12,0,0,0,"#42291e");
    for(const s of [-1,1]){
      box(g,.89,h-.16,.045,s*.46,.04,.078,wood);
      box(g,.73,h-.37,.038,s*.46,.14,.11,"#714530");
      box(g,.1,.42,.05,s*.102,.86,.13,"#ac804e");
      box(g,.025,.25,.08,s*.102,.94,.155,"#e8ba71");
      box(g,.22,.66,.145,s*1.39,1.45,.16,steel);
      box(g,.18,.54,.14,s*1.39,1.51,.19,"#ffe0ad");
      for(const t of [-1,1])box(g,.013,.56,.012,s*1.39+t*.066,1.5,.263,steel);
    }
    return;
  }
  box(g,w,h,.04,0,0,0,glass());
  const vertical=x=>box(g,.068,h,.12,x,0,0,steel);
  for(const s of [-1,1])vertical(s*(w-.068)/2);
  for(const y of [0,h-.068])box(g,w,.068,.13,0,y,0,steel);
  if(o.type==="sliding"){
    for(const x of [-w/4,0,w/4])vertical(x);
  }else{
    if(w>2 || side==="north"){
      for(const s of [-1,1]){
        vertical(s*w/4);
        if(side==="south")for(const y of [.39,h-.51])box(g,w/4,.053,.116,s*w*.375,y,0,steel);
      }
    }else{
      vertical(0);
      box(g,w,.055,.125,0,h-.46,0,steel);
    }
    box(g,w+.14,.075,.26,0,-.072,sign*.089,stone);
  }
  box(g,w+.15,.065,.26,0,h,sign*.09,stone);
}

function courtyardBuilding(floors,view){
  const root=new T.Group(),cut=view!=="whole",d=10.76;
  const upper=floors[0].plan.height/1000+.18;
  const eave=upper+floors[1].plan.height/1000;
  for(const [i,model] of floors.entries()){
    if(cut && String(i)!==view)continue;
    const storey=part(root,"level-"+i,0,cut?0:i*upper);
    box(storey,12,.18,11,5.88,-.18,d/2,paper);
    walls(storey,model,i,cut,courtyardOpening);
    if(i===1)balcony(storey,d,true);
    else porch(storey,d,true,model.plan.porch);
    if(cut)courtyardInterior(storey,model,i);
  }
  if(cut)return root;
  roof(root,d,true,{eave,rise:2.72,ridge:3.48});
  const base=part(root,"foundation",5.88,0,d/2);
  box(base,12.09,.36,11.09,0,-.36,0,"#8d8a85");
  box(base,12.09,.23,10.85,0,0,-.12,"#8d8a85");
  const posts=floors[0].plan.porch;
  box(base,12.12,.17,11.12,0,upper-.23,0,"#716f6d");
  box(base,12.15,.04,11.15,0,upper-.26,0,slate);
  box(base,4.56,.33,1.57,0,upper-.36,6.28,plaster);
  box(base,12.2,.18,11.21,0,eave-.36,0,"#63402d");
  box(base,4.34,.15,1.21,0,eave-.21,6.04,"#744529");
  for(const s of [-1,1]){
    const post=part(base,s<0?"post-west":"post-east",s*posts.x/1000,0,5.5+posts.y/1000);
    box(post,.285,eave-.15,.285,0,0,0,"#8b5435");
    box(base,4.99,.23,.24,s*3.55,0,5.425,"#8d8a85");
    for(let i=-23;i<=23;i++)box(base,.09,.106,.85,i*.278,eave-.25,s*5.83,timber);
    for(let i=-19;i<=19;i++)box(base,.85,.106,.09,s*6.28,eave-.25,i*.278,timber);
  }
  box(base,38,.1,38,0,-.48,0,"#d0cabe");
  for(const s of [-1,1]){
    box(base,3.6,.07,1.3,s*4.58,-.38,6.32,"#8a936a");
    for(let i=0;i<22;i++)sphere(base,.19+.04*Math.cos(i),s*(.13+i*.27),-.24,-5.95,"#899553");
    for(let i=0;i<17;i++){
      const r=.175+.075*Math.sin(i*2.4);
      sphere(base,r,s*(2.94+i*.202),-.245,6.13+.22*Math.cos(i),i%2?"#7c884c":"#909d58");
    }
  }
  return root;
}

// Compare one wall per image so an oblique reappearance of the front door
// is not counted twice. Points are actual opening centres in the wall plane.
function courtyardProjections(floors,index){
  const camera=new T.Camera(30,1.5,.1,160);
  const target=new T.Vector();
  courtyardFrame(camera,{target},index);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const side=["south","west","east","north"][index];
  return floors.flatMap(({geo},i)=>{
    const wall=geo.walls.get(side);
    return wall.ops.map(({o})=>{
      const p=ke(wall,o.pos);
      const h=(o.sill+o.head)/2000+(i?floors[0].plan.height/1000+.18:0);
      const q=new T.Vector(p.x/1000,h,p.y/1000).project(camera);
      return {floor:i+1,id:o.id,x:(q.x+1)*768,y:(1-q.y)*512};
    }).sort((a,b)=>a.x-b.x);
  });
}

function courtyardCompare(floors,index,view){
  const matches=courtyardProjections(floors,index).map((p,i)=>{
    const {floor,bbox_px}=view.openings[i];
    if(floor!==p.floor)throw Error("立面楼层无法对应。");
    const [l,t,r,b]=bbox_px, x=(l+r)/2,y=(t+b)/2;
    return {...p,sourceX:x,sourceY:y,distance:Math.hypot(p.x-x,p.y-y)};
  });
  return {matches,mean:matches.reduce((sum,p)=>sum+p.distance,0)/matches.length,
    max:Math.max(...matches.map(p=>p.distance))};
}
