const caseViews={
  front:{label:"正立面",wall:"south"},left:{label:"左侧面",wall:"west"},
  right:{label:"右侧面",wall:"east"},rear:{label:"背立面",wall:"north"}
};
function caseWallValid(points){
  return points?.length===4 && points.every(([x,y],i)=>{
    const [u,v]=points[(i+1)%4],[p,q]=points[(i+2)%4];
    return x>=0 && x<=1 && y>=0 && y<=1 && (u-x)*(q-v)-(v-y)*(p-u)>.003;
  });
}

// Invert the unit-square to image homography. Window widths are measured
// at the midpoints of their jambs, not as a fraction of the whole photo.
function caseRectify(wall,x,y){
  const [[a,b],[c,d],[e,f],[g,h]]=wall;
  const dx=a-c+e-g,dy=b-d+f-h,den=(c-e)*(h-f)-(g-e)*(d-f);
  const u=(dx*(h-f)-dy*(g-e))/den, v=(dy*(c-e)-dx*(d-f))/den;
  const A=c-a+u*(c-x),B=g-a+v*(g-x);
  const C=d-b+u*(d-y),D=h-b+v*(h-y);
  return {x:((x-a)*D-(y-b)*B)/(A*D-B*C),y:((y-b)*A-(x-a)*C)/(A*D-B*C)};
}

function caseCheckBrief(b){
  const fields=[
    ["width","面宽",10000,18000],["depth","进深",9000,16000],["height","净高",2600,4500],
    ["levels","楼层",1,3],["bedrooms","卧室",1,8],["baths","卫生间",1,6],["halls","厅",1,2],
    ["balcony","阳台所在层",0,b.levels]
  ];
  if(b.balcony){
    fields.push(["balconyCenter","阳台中心",0,100],["balconyWidth","阳台宽度",1000,b.width],
      ["balconyDepth","阳台出挑",500,3500]);
  }
  for(const [key,name,lo,hi] of fields){
    if(!Number.isInteger(b[key])||b[key]<lo||b[key]>hi)
      throw Error(name+"需在 "+lo+" 至 "+hi+" 之间"+(lo>=500?"（毫米）":"，按整数填写")+"。");
  }
  if(!["flat","hip"].includes(b.roof))throw Error("请选择屋顶形式。");
  const centre=b.width*b.balconyCenter/100;
  if(b.balcony===1 || b.balcony && Math.min(centre,b.width-centre)<b.balconyWidth/2)
    throw Error("请核对阳台楼层、位置和宽度，阳台需位于正面墙宽以内的二层或三层。");
}

function caseOpening(brief,ref,o,i){
  const {view,wall}=ref,side=caseViews[view].wall;
  const label=caseViews[view].label+" 第 "+(i+1)+" 框";
  if(!Number.isInteger(o.level)||o.level<1||o.level>brief.levels)
    throw Error(label+"的楼层与客户条件不符，请校正或删除。");
  const {x,y,w,h}=o,cx=x+w/2,cy=y+h/2;
  const mid=caseRectify(wall,cx,cy);
  const span=caseRectify(wall,x+w,cy).x-caseRectify(wall,x,cy).x;
  if(![mid.x,mid.y,span].every(Number.isFinite) || mid.x<0 || mid.x>1 || mid.y<-.03 || mid.y>1.03 || span<=0)
    throw Error(label+"不在有效墙面内，请检查墙角和识别框。");
  const length=side==="south"||side==="north"?brief.width:brief.depth;
  const reverse=side==="north"||side==="east";
  const pos=Math.round(length*(reverse?1-mid.x:mid.x))-120;
  const width=Math.round(span*length);
  if(width<300 || pos-width/2<120 || pos+width/2>length-360)
    throw Error(label+"过小或触及墙角，请把框贴合门窗并保留两侧墙垛。");
  const storey=brief.height+180,total=brief.levels*storey-180;
  const altitude=py=>Math.round(total*(1-caseRectify(wall,cx,py).y)-(o.level-1)*storey);
  const type=o.type==="door"?"double":o.type;
  const sill=type==="window"?Math.max(50,Math.min(brief.height-450,altitude(y+h))):0;
  const head=Math.min(brief.height-50,Math.max(type==="window"?sill+350:1900,altitude(y)));
  return {id:view+"-"+i,wall:side,type,pos,width,sill,head};
}

function caseShell(brief,refs){
  caseCheckBrief(brief);
  const {width,depth,levels,height,roof,paint,tiles}=brief;
  const seen=new Set();
  const plans=Array.from({length:levels},(_,i)=>{
    const level=i+1;
    const nodes=[[0,0],[width-240,0],[width-240,depth-240],[0,depth-240]]
      .map(([x,y],j)=>({id:"c"+j,x,y}));
    const walls=[["north",0,1],["south",3,2],["west",0,3],["east",1,2]]
      .map(([id,a,b])=>({id,a:"c"+a,b:"c"+b,t:240,status:"existing",exterior:id}));
    const balcony=level===brief.balcony?{width:brief.balconyWidth,depth:brief.balconyDepth,timber:brief.timber,
      pos:Math.round(brief.balconyCenter*width/100)-120}:null;
    return {level,width,depth,height,roof,paint,tiles,balcony,phase:"original",style:roof==="hip"?"yun":"qing",
      nodes,walls,openings:[],rooms:[],structs:[],furniture:[],editable:[]};
  });
  for(const ref of refs){
    const label=caseViews[ref.view].label;
    if(seen.has(ref.view))throw Error(label+"重复，请为图片分配不同的方向。");
    seen.add(ref.view);
    if(!caseWallValid(ref.wall))throw Error(label+"的四角顺序或范围不正确，请重新标定。");
    for(const [i,o] of ref.openings.entries()){
      const item=caseOpening(brief,ref,o,i);
      const plan=plans[o.level-1];
      const overlap=plan.openings.find(p=>p.wall===item.wall&&Math.abs(p.pos-item.pos)<(p.width+item.width)/2+30);
      if(overlap)throw Error(label+"第 "+(Number(overlap.id.split("-")[1])+1)+"、"+(i+1)+" 框重叠或间隔过小，请检查楼层与边界。");
      plan.openings.push(item);
    }
  }
  if(!plans[0].openings.some(o=>o.wall==="south"&&o.type!=="window"))
    throw Error("请在正立面标出首层入户门。可以选中现有框改为门，或点击「补画门窗」。");
  return plans.map(plan=>({plan,geo:K1(plan)}));
}

// Uploaded cases lock depth and visible finishes in addition to openings.
function caseSignature(floors){
  const exterior=floors.map(({plan,geo})=>[geo.bounds.h,plan.roof,plan.balcony,plan.paint,plan.tiles]);
  return JSON.stringify([villaSignature(floors),exterior]);
}
