// Rectified facade ratios -> millimetres from the north-west wall axis.
// Pool both storeys and opposite wings, then fit to a 50 mm design grid.
function courtyardDimensions(views){
  const average=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
  const snap=x=>50*Math.round(x/50);
  const positions=key=>views[key].openings;
  function facade(key){
    const row=positions(key);
    const wings=row.filter(o=>Math.abs(o.center_ratio-.5)>.1);
    const offset=average(wings.map(o=>Math.min(o.center_ratio,1-o.center_ratio)));
    const span=12000*average(wings.map(o=>o.width_ratio));
    // Round rear windows down to leave space for the bathroom partitions.
    const width=key==="rear"?50*Math.floor(span/50):snap(span);
    return [snap(12000*offset-120),width];
  }
  const sides=[...positions("left"),...positions("right")];
  const y=sides.map(o=>11000*(1-o.front_to_rear_ratio)-120);
  const door=kind=>snap(12000*positions("front").find(o=>o.kind===kind).width_ratio);
  return {
    south:facade("front"),north:facade("rear"),
    backCenter:snap(12000*average(positions("rear").filter(o=>Math.abs(o.center_ratio-.5)<.1).map(o=>o.width_ratio))),
    sides:[snap(average(y.filter(v=>v<5380))),snap(average(y.filter(v=>v>5380))),
      snap(11000*average(sides.map(o=>o.width_ratio)))],
    entry:door("entry_candidate"),balcony:door("balcony_opening_candidate")
  };
}

// The checked dimensions double as the fixture for geometry-only regressions.
// A different facade needs a new spatial fit before it can share these layouts.
function courtyardShell(views){
  const checked={south:[1900,2800],north:[2050,2450],backCenter:1950,
    sides:[2850,8500,1450],entry:2100,balcony:3100};
  const dims=views?courtyardDimensions(views):checked;
  if(JSON.stringify(dims)!==JSON.stringify(checked))
    throw Error("图像测量与溪庭样例不符，需重新核验立面和室内隔墙。");
  return villaFloors("yun",11000,true).map(({plan})=>{
    plan.height=plan.level===1?2960:3110;
    plan.openings=[];
    plan.porch={x:1910,y:940,height:320};
    function add(wall,pos,width,sill,head,type="window"){
      plan.openings.push({id:wall+"-"+pos,wall,pos,width,sill,head,type});
    }
    const [x,w]=dims.south,[rx,rw]=dims.north,[y1,y2,sw]=dims.sides;
    for(const pos of [x,11760-x])add("south",pos,w,plan.level===1?420:460,plan.level===1?2510:2430);
    if(plan.level===1)add("south",5880,dims.entry,0,2480,"double");
    else add("south",5880,dims.balcony,0,2430,"sliding");
    for(const pos of [rx,11760-rx])add("north",pos,rw,600,2440);
    add("north",5880,dims.backCenter,600,2440);
    for(const face of ["west","east"])for(const y of [y1,y2])add(face,y,sw,850,2550);
    return {plan,geo:K1(plan)};
  });
}
