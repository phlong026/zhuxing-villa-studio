{
  const check=require("node:assert/strict");
  const ref=(view,level=1,type="window")=>({view,wall:[[0,0],[1,0],[1,1],[0,1]],
    openings:[{x:.15,y:.61,w:.2,h:.27,level,type}]});
  const options={width:13000,depth:10800,levels:2,height:3100,bedrooms:4,baths:3,halls:2,senior:true,
    roof:"flat",balcony:2,timber:true,balconyWidth:3400,balconyDepth:1400,balconyCenter:45,paint:"#ffffff",tiles:"#8b7265"};
  const refs=[ref("front",1,"door"),ref("left"),ref("right"),ref("rear")];
  const copy=JSON.stringify(refs);
  const [main,top]=caseShell(options,refs);
  check.equal(JSON.stringify(refs),copy);
  check.deepEqual([main.geo.bounds.w,main.geo.bounds.h],[13000,10800]);
  check.equal(main.plan.roof,"flat");
  check.deepEqual(top.plan.balcony,{pos:5730,width:3400,depth:1400,timber:true});
  check.equal(main.plan.balcony,null);
  const original=caseSignature([main,top]);
  for (const change of [{roof:"hip"},{balconyWidth:4000},{timber:false},{depth:11300}])
    check.notEqual(original,caseSignature(caseShell({...options,...change},refs)));
  check.deepEqual(main.plan.openings.map(o=>[o.wall,o.pos,o.width]),[
    ["south",3130,2600],["west",2580,2160],["east",7980,2160],["north",9630,2600]]);
  check.equal(main.plan.openings[0].type,"double");
  check.equal(main.plan.openings[0].sill,0);
  check.equal(top.plan.openings.length,0);
  const wall=[[.2,.2],[.8,.1],[.8,.9],[.2,.8]];
  for(const [i,q] of [[0,0],[1,0],[1,1],[0,1]].entries()){
    const p=caseRectify(wall,...wall[i]);
    check.ok(Math.hypot(p.x-q[0],p.y-q[1])<1e-6);
  }
  const projective=caseRectify(wall,.2+.6*3/7,.5);
  check.ok(Math.abs(projective.x-.5)<1e-6);
  check.throws(()=>caseShell(options,[ref("front")]),/入户/);
  check.throws(()=>caseShell(options,[{...refs[0],wall:[[0,0],[1,1],[0,1],[1,0]]}]),/四角/);
  check.throws(()=>caseShell(options,[...refs,ref("right")]),/重复/);
  check.throws(()=>caseShell(options,[{...refs[0],openings:refs[0].openings.concat(ref("front").openings)}]),/重叠/);
  check.throws(()=>caseShell(options,[refs[0],ref("left",3)]),/楼层/);
  check.throws(()=>caseShell({...options,depth:0},refs),/进深/);
  check.throws(()=>caseShell({...options,balconyWidth:12000,balconyCenter:25},refs),/阳台/);
  check.throws(()=>caseShell({...options,bedrooms:2.5},refs),/卧室/);
  const six=caseShell({...options,levels:3},refs);
  check.equal(six.length,3);
  const front=structuredClone(refs[0]);
  front.openings[0].x=.4;
  check.equal(caseShell(options,[front])[0].plan.openings[0].pos,6380);
}
