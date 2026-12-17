// One overlay, independent of the model's materials, shadows and picking.
// Geometry and materials are shared across segments and reused during drags.
let studioBox, studioWire, studioFill, studioOutline;
function studioMarker() {
  if (!studioBox) {
    studioBox = new tt(1, 1, 1);
    const corners = Array.from({length: 8}, (_, i) =>
      new B((i & 1) - .5, ((i >> 1) & 1) - .5, ((i >> 2) & 1) - .5));
    const points = [];
    for (let i = 0; i < 8; i++)
      for (const bit of [1, 2, 4])
        if (!(i & bit)) points.push(corners[i], corners[i + bit]);
    studioWire = new _t().setFromPoints(points);
    const common = {transparent: true, toneMapped: false, depthTest: false, depthWrite: false};
    studioFill = new Mn({...common, color: "#1684ff", opacity: .29});
    studioOutline = new za({...common, color: "#005fe8", opacity: .98});
  }
  const marker = new bt();
  const fill = new fe(studioBox, studioFill), outline = new mp(studioWire, studioOutline);
  fill.raycast = outline.raycast = () => {};
  marker.renderOrder = fill.renderOrder = 1000;
  outline.renderOrder = 1001;
  marker.add(fill, outline);
  return marker;
}

// Called by the original select event and at the end of every scene rebuild.
function t6(){
  if (!L0) return;
  if (oo) {
    oo.visible = false;
    oo.userData.kind = oo.userData.id = null;
  }
  const {kind, id} = k.sel;
  if (!kind || G2) return;
  if (!oo) {
    oo = new bt();
    oo.name = "studio-selection";
    kt.add(oo);
  }
  oo.scale.y = kind === "furn" || kind === "room" ? 1 : cn.scale.y;
  let used = 0;
  const box = (x, y, base, width, depth, height, angle = 0) => {
    if (!(width > 0 && depth > 0 && height > 0)) return;
    if (!oo.children[used]) oo.add(studioMarker());
    const marker = oo.children[used++];
    marker.visible = true;
    marker.position.set(x / 1000, (base + height / 2) / 1000, y / 1000);
    marker.scale.set(width / 1000, height / 1000, depth / 1000);
    marker.rotation.y = angle;
  };
  const plan = k.plan, height = plan.height;
  if (kind === "wall" || kind === "opening") {
    const opening = kind === "opening" && plan.openings.find(o => o.id === id);
    const wall = k.geo.walls.get(kind === "wall" ? id : opening?.wall);
    if (wall && wall.w.status !== "removed") {
      const angle = Math.atan2(-wall.u.y, wall.u.x);
      const segment = (start, end, lower, upper) => {
        const p = ke(wall, (start + end) / 2);
        box(p.x, p.y, lower, end - start, wall.w.t, upper - lower, angle);
      };
      if (kind === "wall") {
        // Mirror the viewer's trimmed wall endpoints and leave openings clear.
        const from = wall.mA ?? -wall.e3A, to = wall.mB ?? wall.len + wall.e3B;
        const lowWall = wall.ops.length &&
          wall.ops.every(({o}) => o.type === "hole" && o.head >= height - 1) &&
          wall.ops.some(({o}) => o.sill > 0) &&
          wall.ops.reduce((sum, op) => sum + op.s1 - op.s0, 0) >= wall.len * .7;
        const top = lowWall ? Math.max(...wall.ops.map(({o}) => o.sill)) : height;
        for (const {s0, s1} of wall.solids)
          segment(Math.max(s0, from), Math.min(s1, to), 0, top);
        for (const {s0, s1, o} of wall.ops) {
          segment(s0, s1, 0, Math.min(o.sill, o.head, height));
          segment(s0, s1, Math.min(o.head, height), height);
        }
      } else {
        const op = wall.ops.find(op => op.o.id === id);
        if (op) segment(op.s0, op.s1, op.o.sill, Math.min(op.o.head, height));
      }
    }
  } else if (kind === "furn") {
    const item = plan.furniture.find(item => item.id === id), group = vo.get(id)?.g;
    if (group && item) {
      const p = group.position;
      box(p.x * 1000, p.z * 1000, p.y * 1000, item.w, item.d, item.h, group.rotation.y);
    }
  } else if (kind === "room") {
    const region = k.rooms.regions.find(r => r.labels.some(label => label.id === id));
    if (region) for (const r of I3(region.rects, fS(plan)))
      box(r.x + r.w / 2, r.y + r.h / 2, 0, r.w, r.h, 15);
  } else if (kind === "elec") {
    // Electrical fixtures with a model ID live in either the wall or ceiling group.
    for (const root of [Jn, W0]) {
      const fixture = root.children.find(child => child.userData.elecId === id);
      if (!fixture) continue;
      fixture.updateWorldMatrix(true, false);
      const bounds = new M0().setFromObject(fixture);
      const p = bounds.getCenter(new B()), size = bounds.getSize(new B());
      oo.scale.y = 1;
      box(p.x * 1000, p.z * 1000, bounds.min.y * 1000, size.x * 1000, size.z * 1000, size.y * 1000);
    }
  } else if (kind === "struct") {
    const s = plan.structs.find(item => item.id === id);
    if (s) box(s.x, s.y, 0, s.w, s.d,
      s.kind === "sewer" ? 30 : s.kind === "drain" ? 6 : height, -s.rot * Ke);
  } else if (kind === "beam") {
    const beam = plan.beams.find(item => item.id === id);
    if (beam) {
      const {a, b, w, depth} = beam, dx = b.x - a.x, dy = b.y - a.y;
      box((a.x + b.x) / 2, (a.y + b.y) / 2, height - depth,
        Math.hypot(dx, dy), w, depth, Math.atan2(-dy, dx));
    }
  } else if (kind === "node") {
    const point = plan.nodes.find(item => item.id === id);
    if (point) box(point.x, point.y, 0, 110, 110, height);
  }
  for (let i = used; i < oo.children.length; i++) oo.children[i].visible = false;
  if (used) {
    oo.userData.kind = kind;
    oo.userData.id = id;
    oo.visible = true;
  }
}

function studioExportPNG() {
  const visible = oo?.visible;
  if (oo) oo.visible = false;
  try {
    ic();
    return new Promise(resolve => ln.toBlob(resolve));
  } finally {
    if (oo) oo.visible = visible;
  }
}
