// All geometry stays in the source image, including the boxes in oblique views.
// This is a light-wall / dark-frame heuristic. Missing evidence stays unknown.
function detectElevation(imageData, view, manualWall = null) {
  const { width: W, height: H, data } = imageData;
  const side = view === 'left' || view === 'right';
  const warnings = [];
  const gray = new Uint8Array(W * H);
  const light = new Uint8Array(W * H);
  for (let i = 0; i < gray.length; i++) {
    const p = 4 * i, r = data[p], g = data[p + 1], b = data[p + 2];
    const opacity = data[p + 3] / 255;
    gray[i] = Math.round((.299*r + .587*g + .114*b)*opacity + 255*(1-opacity));
    light[i] = opacity > .8 && g > 144 && r-b > -18 && r-b < 55 &&
      Math.abs(g-b) < 38 && Math.min(r,g,b) < 251;
  }
  function percentile(values, fraction = .5) {
    return values.sort((a,b) => a-b)[Math.floor((values.length - 1) * fraction)];
  }
  // Continuous runs of pale masonry vote for the eaves and the plinth.
  function findWall() {
    const columns = [];
    const minRun = Math.max(3, Math.round(.01*H));
    for (let x = 0; x < W; x++) {
      let run = 0, n = 0, top = H, bottom = 0;
      for (let y = 0; y < H*.86; y++) {
        run = light[y*W+x] ? run+1 : 0;
        if (run < minRun) continue;
        if (y > .14*H) n += run === minRun ? minRun : 1;
        top = Math.min(top, y-run+1);
        bottom = y+1;
      }
      if (n > H*.24) columns.push({x, top, bottom});
    }
    if (columns.length < Math.max(8, W*.04)) return null;
    const dense = columns.filter(({x}, i) => columns[i+3]?.x === x+3 || columns[i-3]?.x === x-3);
    if (dense.length < 8) return null;
    const first = dense[0].x, last = dense[dense.length-1].x;
    if (last-first < .1*W) return null;
    const corner = (x, group) => {
      const eave = percentile(group.map(c => c.top), .2);
      const base = percentile(group.map(c => c.bottom), side ? .3 : .8);
      return [[x/W, Math.max(0, eave/H-.012)], [x/W, Math.min(1, base/H+(side ? .003 : .008))]];
    };
    let l = corner(first, dense), r = corner(last+1, dense);
    if (side) {
      // On an oblique view the highest eave marks the corner with the front.
      const fromLeft = view === 'left';
      const outer = fromLeft ? first : last;
      const half = dense.filter(c => Math.abs(c.x-outer) < (last-first)*.5);
      const near = x => half.filter(c => Math.abs(c.x-x) < Math.max(5,.01*W));
      const peak = half.reduce((a,b) => a.top <= b.top ? a : b);
      const a = corner(outer, near(outer)), b = corner(peak.x, near(peak.x));
      if (Math.abs(peak.x-outer) > W*.075 && a[0][1]-b[0][1] > .045) {
        [l,r] = fromLeft ? [a,b] : [b,a];
      } else {
        warnings.push('未分清侧墙与正墙，请圈定侧墙四角后重测。');
      }
    }
    return [l[0],r[0],r[1],l[1]];
  }
  const estimated = manualWall || findWall();
  const wall = estimated || [[0,0],[1,0],[1,1],[0,1]];
  if (!estimated) warnings.push('未定位到浅色墙面，暂按全图查找，请手动校准墙角。');
  const [tl,tr,br,bl] = wall.map(([x,y]) => [x*W,y*H]);
  function interpolate(a,b,x) {
    return a[1] + (b[1]-a[1]) * (x-a[0]) / (b[0]-a[0] || 1);
  }
  function roofType() {
    if (!estimated || side) return null;
    const samples = [[],[],[]];
    for (let x = Math.ceil(tl[0]); x < tr[0]; x++) {
      const u = (x-tl[0]) / (tr[0]-tl[0]);
      if (u < .05 || u > .95 || (.2 < u && u < .36) || (.64 < u && u < .8)) continue;
      let run = 0;
      for (let y = 0; y < interpolate(tl,tr,x); y++) {
        run = gray[y*W+x] < 115 ? run+1 : 0;
        if (run > .018*H) {
          samples[u < .3 ? 0 : u > .7 ? 2 : 1].push(y-run+1);
          break;
        }
      }
    }
    if (samples.some(s => s.length < .08*(tr[0]-tl[0]))) return null;
    const [left,middle,right] = samples.map(s => percentile(s));
    if (Math.min(left,right)-middle > H*.025) return 'hip';
    if (Math.max(left,middle,right)-Math.min(left,middle,right) < .018*H) return 'flat';
    return null;
  }
  // Clip to the calibrated polygon before closing small gaps in dark frames.
  const mask = new Uint8Array(W*H);
  for (let y = 0; y < H; y++) {
    const xs = [];
    for (const [a,b] of [[tl,tr],[tr,br],[br,bl],[bl,tl]]) {
      if (Math.min(a[1],b[1]) <= y && y < Math.max(a[1],b[1]))
        xs.push(a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]));
    }
    if (xs.length !== 2) continue;
    for (let x = Math.ceil(Math.min(...xs)); x < Math.max(...xs); x++)
      mask[y*W+x] = gray[y*W+x] < (side ? 98 : 72);
  }
  const deltas = [-W-1,-W,-W+1,-1,1,W-1,W,W+1];
  const expanded = new Uint8Array(W*H);
  for (let i = W+1; i < mask.length-W-1; i++) {
    if (mask[i]) {
      expanded[i] = 1;
      for (const d of deltas) expanded[i+d] = 1;
    }
  }
  for (let i = 0; i < mask.length; i++) {
    mask[i] = 0;
    if (!expanded[i] || i%W === 0 || i%W === W-1) continue;
    mask[i] = 1;
    for (const d of deltas) if (!expanded[i+d]) { mask[i] = 0; break; }
  }
  const boxes = [], stack = new Int32Array(mask.length);
  const rowMin = new Int32Array(H).fill(W), rowMax = new Int32Array(H).fill(-1);
  for (let seed = 0; seed < mask.length; seed++) {
    if (!mask[seed]) continue;
    let n = 1, x = W, y = H, right = 0, bottom = 0;
    stack[0] = seed;
    mask[seed] = 0;
    while (n) {
      const p = stack[--n], col = p%W, row = (p-col)/W;
      x = Math.min(x,col); y = Math.min(y,row);
      right = Math.max(right,col+1); bottom = Math.max(bottom,row+1);
      rowMin[row] = Math.min(rowMin[row], col);
      rowMax[row] = Math.max(rowMax[row], col);
      for (const d of deltas) if (mask[p+d]) {
        mask[p+d] = 0;
        stack[n++] = p+d;
      }
    }
    // Count spans, including glazing enclosed by a dark window frame.
    let area = 0;
    for (let j = y; j < bottom; j++) {
      area += rowMax[j]-rowMin[j]+1;
      rowMin[j] = W; rowMax[j] = -1;
    }
    const w = right-x, h = bottom-y, cx = x+w/2;
    const top = interpolate(tl,tr,cx), height = interpolate(bl,br,cx)-top;
    const width = (tr[0]-tl[0]+br[0]-bl[0])/2;
    if (y-top < .01*height || w < .07*width || w > .65*width || h < .13*height || h > .8*height ||
        area < .55*w*h || w < .13*h || w > 3.8*h) continue;
    boxes.push({x,y,w,h,cy:(y+h/2-top)/height, sill:(bottom-top)/height});
  }
  let balcony = null, railFraction = null, timber = false;
  // Wood-coloured strips must flank the railing and continue over both floors.
  function woodAt(edge, span) {
    const margin = Math.ceil(span*.13);
    let run = 0;
    for (let x = Math.max(0, edge-margin); x <= Math.min(W-1, edge+margin); x++) {
      const top = Math.ceil(interpolate(tl,tr,x)), bottom = interpolate(bl,br,x);
      let warm = 0;
      for (let y = top; y < bottom; y++) {
        const p = (y*W+x)*4;
        if (data[p]-data[p+2] > 38 && data[p]-data[p+1] > 15) warm++;
      }
      run = warm > (bottom-top)*.57 ? run+1 : 0;
      if (run >= Math.max(2,span*.015)) return true;
    }
    return false;
  }
  function kind(box) {
    const {x,y,w,h,cy,sill} = box;
    let warm = 0, rails = [];
    for (let j = 0; j < h; j++) {
      let count = 0;
      for (let i = 0; i < w; i++) {
        const p = (y+j)*W+x+i;
        warm += data[p*4]-data[p*4+2];
        if (gray[p] < 120) count++;
      }
      if (count > .96*w && j > h*.38) rails.push(j);
    }
    if (cy > .6 && sill > .92 && warm > 25*w*h) return 'door';
    // A projecting railing spans more width than the persistent glazing jambs.
    if (cy < .6 && rails.length && rails[rails.length-1]-rails[0] > h*.23) {
      const jambs = [];
      let run = 0;
      for (let i = 0; i <= w; i++) {
        let dark = 0;
        for (let j = 0; j < rails[0]; j++) if (gray[(y+j)*W+x+i] < 75) dark++;
        if (i < w && dark > .88*rails[0]) run++;
        else {
          if (run >= w*.008) jambs.push([i-run,i]);
          run = 0;
        }
      }
      if (jambs.length >= 3) {
        const left = jambs[0][0], span = jambs[jambs.length-1][1]-left;
        if (span > .4*w && span < .86*w) {
          box.x += left; box.w = span;
          balcony = true;
          // The connected dark mask often ends inside a brown post. Follow
          // the horizontal rail beyond it, stopping at the first light gap.
          const spans = rails.map(j => {
            const row = (y+j)*W;
            let a = x, b = x+w;
            while (a > x-w*.22 && a > 0 && gray[row+a-1] < 126) a--;
            while (b < x+w*1.22 && b < W && gray[row+b] < 126) b++;
            return b-a;
          });
          railFraction = percentile(spans,.85)/(tr[0]-tl[0]);
          timber = woodAt(x,w) && woodAt(x+w,w);
          return 'sliding';
        }
      }
    }
    return 'window';
  }
  const openings = [];
  let rows = 0, previous = Infinity;
  for (const box of boxes.sort((a,b) => b.cy-a.cy)) {
    if (boxes.some(b => b !== box && b.x <= box.x && b.y <= box.y &&
      b.x+b.w >= box.x+box.w && b.y+b.h >= box.y+box.h)) continue;
    if (previous-box.cy > .18) { rows++; previous = box.cy; }
    const type = kind(box);
    openings.push({x:box.x/W,y:box.y/H,w:box.w/W,h:box.h/H,level:rows,type});
  }
  const levels = rows && rows <= 3 ? rows : null;
  if (!levels) warnings.push('无法从开口行可靠判断楼层，请手动标注门窗和层数。');
  else warnings.push('按可见开口行估计楼层，深色阴影、遮挡和反光可能影响门窗分类。');
  if (rows > 3) openings.length = 0;
  openings.sort((a,b) => a.level-b.level || a.x-b.x);
  const roof = roofType();
  if (roof) warnings.push('屋顶按暗色轮廓估计，需结合其他角度复核。');
  if (!side && balcony === null) warnings.push('未分辨出阳台栏杆，请人工确认是否有阳台。');
  return {levels,roof,balcony,railFraction,timber,wall,openings,warnings};
}
