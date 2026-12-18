if (typeof detectElevation === "undefined") {
  const source = require("node:fs").readFileSync(require.resolve("../cases/detect.js"), "utf8");
  require("node:vm").runInThisContext(source);
}
const assert=require("node:assert/strict");
function sheet(width=640,height=480) {
  return {width,height,data:new Uint8ClampedArray(width*height*4).fill(255)};
}
function rectangle(image,x,y,w,h,color=[46,52,60]) {
  for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){
    const offset=(j*image.width+i)*4;
    image.data.set(color,offset);
  }
}
for (const view of ["front","left","right","rear"]){
  const blank=detectElevation(sheet(),view);
  assert.deepEqual(blank.openings,[]);
  assert.equal(blank.levels,null);
  assert.equal(blank.roof,null);
  assert.equal(blank.balcony,null);
  assert.ok(blank.warnings.length);
}
const quad=[[.1,.20],[.9,.20],[.9,.9],[.1,.9]];
for (const rows of [1,2,3]) {
  const img=sheet();
  rectangle(img,64,96,512,336,[230,220,219]);
  rectangle(img,46,74,548,22);
  const spacing=Math.round(336/rows);
  for(let i=0;i<rows;i++)for(const x of [125,380]){
    rectangle(img,x,116+i*spacing,115,Math.round(spacing*.61));
  }
  const r=detectElevation(img,"rear",quad);
  assert.equal(r.levels,rows);
  assert.equal(r.openings.length,2*rows);
  assert.equal(r.roof,"flat");
  assert.deepEqual(r.wall,quad);
  const cropped=detectElevation(img,"rear",[[.1,.2],[.5,.2],[.5,.9],[.1,.9]]);
  assert.equal(cropped.openings.length,rows);
  assert.ok(cropped.openings.every(o=>o.x<.5));
}
{
  const im=sheet();
  rectangle(im,64,96,512,336,[202,200,210]);
  for(const x of [96,430]){
    rectangle(im,x,134,106,90);
    rectangle(im,x,300,106,90);
  }
  rectangle(im,244,280,94,150,[94,54,42]);
  const r=detectElevation(im,"front");
  assert.equal(r.levels,2);
  assert.equal(r.openings.length,5);
  assert.equal(r.openings.filter(o=>o.type==="door").length,1);
  assert.notEqual(r.balcony,true);
  assert.ok(r.openings.some(o=>Math.abs(o.x-244/640)<.01));
  // Removing a single opening from the image must change the output.
  rectangle(im,96,134,106,90,[202,200,210]);
  assert.equal(detectElevation(im,"front").openings.length,4);
}
