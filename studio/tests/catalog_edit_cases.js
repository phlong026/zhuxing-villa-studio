const assert=require("node:assert/strict");
const kt=new Ra(),cn=new bt(),Yn=new bt(),Jn=new bt(),W0=new bt(),lt=new Pn(45,1.4,.01,300),vo=new Map(),Nl=new Ch();
const k={sel:{},layer:"layout",view:"split",plan:{height:3200,nodes:[],walls:[],furniture:[]},
  geo:{bounds:{x:0,y:0,w:5000,h:5000}}};
const he={active:false},bo={on:false},wl={on:false},Tn=()=>false,ot=()=>false,L0=true;
let studioTop=false,G2=0,oo=null,Fr=false;
const ln={getBoundingClientRect:()=>({left:0,top:0,width:1400,height:1000})};
const rA=()=>null,ii=()=>({}),Oa=()=>null,va=()=>{},k3=()=>{},Dh=()=>k.plan.height;
const fU=e=>C(e.color),x8=()=>"",document={createElement(){
  return {getContext:()=>new Proxy({},{get:()=>()=>({addColorStop(){}})})};
}};
kt.add(cn,Yn,Jn,W0);
W0.visible=false;

function symbol(item) {
  const ops=[];
  const ctx=new Proxy({}, {get:(_,key)=>(...args)=>ops.push([key,...args])});
  sh(ctx,item,1);
  return JSON.stringify(ops);
}

const occluder=new fe(new tt(12,12,.12),new Mn());
occluder.position.set(0,5,5);
occluder.userData.studioWallId="front";

function hit3D(item,group) {
  const box=new M0().setFromObject(group),center=box.getCenter(new B());
  lt.position.copy(center).add(new B(-4,6,9));
  lt.lookAt(center);
  lt.updateMatrixWorld();
  cn.add(occluder);
  const ids=studioOccludingWalls();
  assert(ids.has("front"),item.key+" occluder");
  studioApplyOcclusion(ids);
  function cast(point) {
    const p=point.project(lt);
    return studioPick3D({clientX:(p.x+1)*700,clientY:(1-p.y)*500});
  }
  let hit=cast(center);
  // Frames and heating coils have empty centres. Try real triangle centres
  // instead of equating their bounding box with an editable surface.
  group.traverseVisible(mesh=>{
    if (hit?.kind==="furn" || !mesh.isMesh) return;
    const {index,attributes}=mesh.geometry;
    const point=new B();
    for (let i=0;i<3;i++) {
      point.add(new B().fromBufferAttribute(attributes.position,index?index.getX(i):i));
    }
    hit=cast(point.divideScalar(3).applyMatrix4(mesh.matrixWorld));
  });
  studioResetOcclusion();
  cn.remove(occluder);
  return hit;
}

function hit2D(item) {
  for (const y of [0,-.4,.4,-.3,.3]) {
    const p=Bt(0,item.d*y,item.rot*Ke);
    if (pm({x:item.x+p.x,y:item.y+p.y})?.id===item.id) return true;
  }
  return false;
}

const entries=Object.keys(Ht);
assert.equal(entries.length,325);
for (const key of entries) {
  const item=X1(key,500,400,90);
  k.plan.furniture=[item];
  k.layer=Ht[key].ceil?"ceiling":"layout";
  assert(hit2D(item),key+" 2D pick");
  k.sel={kind:"furn",id:item.id};
  To();
  const group=vo.get(item.id).g;
  assert.equal(oo.userData.id,item.id,key+" 3D marker");
  const hit=hit3D(item,group);
  assert(hit?.kind==="furn" && hit.id===item.id,key+" 3D pick");
  const size=new M0().setFromObject(group).getSize(new B());
  const initial=symbol(item),base={geo:k.geo,plan:k.plan};
  const delta=studioDragPatch({base,sel:hit,field:null},151,-118);
  k.plan=studioTransform3D(base,hit,delta).plan;
  To();
  const moved=k.plan.furniture[0];
  assert.deepEqual([moved.x,moved.y,moved.rot],[650,280,90],key);
  assert.equal(vo.get(item.id).g,group,key+" reuse on move");
  assert.deepEqual(group.position.toArray(),[.65,group.position.y,.28],key);
  assert(hit2D(moved),key+" moved 2D pick");
  // 90° rotation maps local width to world Z and depth to world X.
  for (const [field,axis] of [["w","z"],["d","x"],["h","y"]]) {
    const value=Math.ceil(item[field]*1.25);
    k.plan=studioTransform3D(base,hit,{[field]:value}).plan;
    To();
    const next=k.plan.furniture[0];
    assert.equal(next[field],value,key+" "+field);
    if (field!=="h") assert.notEqual(symbol(next),initial,key+" 2D "+field);
    const updated=new M0().setFromObject(vo.get(item.id).g).getSize(new B());
    assert(updated[axis]>size[axis]+1e-6,key+" 3D "+field);
    assert.equal(oo.userData.id,item.id);
  }
}

// A single hover or click must not bring the whole ceiling into a furnished
// room. Selecting a fixture or entering the ceiling layer reveals it.
const lamp=X1("ceilLamp",0,0),vent=X1("supplyVent",1900,0);
k.plan.furniture=[lamp,vent];k.layer="layout";k.sel={};
To();
function visible(item) {
  let count=0;
  vo.get(item.id).g.traverseVisible(part=>{if(part.isMesh)count++});
  return count>0;
}
assert(!visible(lamp) && !visible(vent));
k.sel={kind:"furn",id:lamp.id};
studioSyncCeiling();
assert(visible(lamp) && !visible(vent));
k.layer="ceiling";
studioSyncCeiling();
assert(visible(lamp) && visible(vent));
k.layer="layout";k.sel={};studioSyncCeiling();
assert(!visible(lamp) && !visible(vent));

const chair=X1("chair",-2000,0),table=X1("roundTable",2000,0);
k.plan.furniture=[chair,table];
To();
lt.position.set(0,7,9);lt.lookAt(0,.4,0);lt.updateMatrixWorld();
for(const x of [-1.55,1.55]) {
  const wall=new fe(new tt(1.65,3.2,.2),new Mn());
  wall.position.set(x,1.6,1.6);wall.userData.studioWallId=x<0?"left":"right";
  cn.add(wall);
}
const occluders=()=>[...studioOccludingWalls()].sort();
assert.deepEqual(occluders(),["left","right"]);
k.plan=studioTransform3D(k,{kind:"furn",id:chair.id},{y:3300}).plan;
To();
assert.deepEqual(occluders(),["right"]);
k.plan.furniture[1].y=3700;
To();
assert.deepEqual(occluders(),[]);
