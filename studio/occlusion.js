// Only the interactive bird's-eye view may change the appearance of walls.
// Meshes share materials with unrelated walls, so keep the originals intact.
let studioFadeDirty=true, studioAutoFade=true, studioFadeAvailable=false;
const studioFadedRoots=new Map(), studioGhostMaterials=new Map();
let studioHiddenCore=null, studioFadeAspect, studioFadeFov;

function studioGhost(material) {
  if (!studioGhostMaterials.has(material)) {
    const ghost=material.clone();
    ghost.transparent=true;
    ghost.opacity=material.opacity*.28;
    ghost.depthWrite=false;
    studioGhostMaterials.set(material,ghost);
  }
  return studioGhostMaterials.get(material);
}

function studioFadeRoot(root) {
  const originals=[];
  root.traverse(mesh=>{
    if (!mesh.isMesh) return;
    const {material,castShadow}=mesh;
    originals.push({mesh,material,castShadow});
    mesh.material=Array.isArray(material)?material.map(studioGhost):studioGhost(material);
    mesh.castShadow=false;
  });
  root.userData.studioFaded=true;
  studioFadedRoots.set(root,originals);
}

function studioApplyOcclusion(ids) {
  for (const [root,originals] of studioFadedRoots) {
    if (ids.has(root.userData.studioWallId)) continue;
    for (const {mesh,material,castShadow} of originals) {
      mesh.material=material;
      mesh.castShadow=castShadow;
    }
    delete root.userData.studioFaded;
    studioFadedRoots.delete(root);
  }
  // TS also creates a single opaque seam filler just inside all the walls.
  // It has no per-wall IDs. The actual shells of all other walls remain solid.
  if (ids.size) {
    for (const root of cn.children) {
      if (ids.has(root.userData.studioWallId) && !studioFadedRoots.has(root)) studioFadeRoot(root);
      if (root.userData.core && root.visible) {
        root.visible=false;
        studioHiddenCore=root;
      }
    }
  } else if (studioHiddenCore) {
    studioHiddenCore.visible=true;
    studioHiddenCore=null;
  }
}

function studioResetOcclusion() {
  studioApplyOcclusion(new Set());
  for (const material of studioGhostMaterials.values()) material.dispose();
  studioGhostMaterials.clear();
  studioFadeDirty=true;
}

// Sample the centre, each side and the corners in local furniture coordinates.
// Stop each ray at the target. This handles windows, open passages, low walls,
// rotated sofas and several partitions between the furniture and the camera.
function studioOccludingWalls() {
  const ids=new Set();
  if (!cn.visible || !Yn.visible || !k.plan.furniture.length) return ids;
  lt.updateMatrixWorld();
  cn.updateWorldMatrix(true,true);
  // Test one bounding box per wall group before raycasting its many meshes.
  // Refit on each update so moving doors are included at their current angle.
  const walls=cn.children.filter(child=>child.userData.studioWallId!=null && child.visible)
    .map(root=>({root,id:root.userData.studioWallId,box:new M0().setFromObject(root)}));
  const ray=new Ch(), point=new B(), screen=new B();
  ray.ray.origin.copy(lt.position);
  const samples=[
    [0,0,.5],[-.4,0,.35],[.4,0,.35],[0,-.4,.35],[0,.4,.35],
    [-.4,-.4,.35],[.4,-.4,.35],[-.4,.4,.35],[.4,.4,.35]
  ];
  for (const item of k.plan.furniture) {
    const group=vo.get(item.id)?.g;
    if (!group?.visible || (DS(item) && !studioShowCeiling(item))) continue;
    const floor=item.opt?.land || ["lawn","rug","rugRound"].includes(item.type);
    if (floor && !(k.sel.kind==="furn" && k.sel.id===item.id)) continue;
    group.updateWorldMatrix(true,false);
    for (const [x,z,y] of samples) {
      // Item sizes already include the axis scaling of a fixed-size symbol.
      point.set(x*item.w/1000,y*item.h/1000,z*item.d/1000)
        .divide(group.scale).applyMatrix4(group.matrixWorld);
      screen.copy(point).project(lt);
      if (Math.abs(screen.x)>1 || Math.abs(screen.y)>1 || Math.abs(screen.z)>1) continue;
      const direction=ray.ray.direction.subVectors(point,lt.position);
      ray.far=direction.length()-.001;
      direction.normalize();
      for (const {root,id,box} of walls) {
        if (ids.has(id) || !ray.ray.intersectsBox(box)) continue;
        if (ray.intersectObject(root,true).some(cm)) ids.add(id);
      }
    }
  }
  return ids;
}

function studioUpdateOcclusion() {
  const available=!studioTop && !he.active && !Tn() && !ot() && !bo.on && !wl.on && !G2;
  // Changing pane width or interpolating out of walk mode can bring new
  // furniture into view without dispatching an OrbitControls change event.
  if (!studioFadeDirty && available===studioFadeAvailable &&
      lt.aspect===studioFadeAspect && lt.fov===studioFadeFov) return;
  studioFadeAspect=lt.aspect;
  studioFadeFov=lt.fov;
  studioFadeAvailable=available;
  studioFadeDirty=false;
  ye("#studioAutoFade").disabled=!available;
  studioApplyOcclusion(available && studioAutoFade ? studioOccludingWalls() : new Set());
}

function studioBindOcclusion() {
  const button=ye("#studioAutoFade");
  button.setAttribute("aria-pressed",String(studioAutoFade));
  button.onclick=()=>{
    studioAutoFade=!studioAutoFade;
    button.setAttribute("aria-pressed",String(studioAutoFade));
    studioFadeDirty=true;
    studioUpdateOcclusion();
  };
  zt.addEventListener("change",()=>{studioFadeDirty=true;});
}

function studioSolidSnapshot() {
  // Canvas.toBlob captures the pixels synchronously before its callback runs.
  studioApplyOcclusion(new Set());
  try {
    return studioExportPNG();
  } finally {
    studioFadeDirty=true;
    studioUpdateOcclusion();
  }
}
