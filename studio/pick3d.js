function studioTagOpening(wall, masonry, parts, id) {
  for (let i = masonry; i < wall.children.length; i++) {
    const data = wall.children[i].userData;
    // In a vertical view the lintel completely covers the frame and leaf.
    if (i < parts) data.studioCapOpeningId = id;
    else data.studioOpeningId = id;
  }
}

function studioPick3D(event) {
  Nl.setFromCamera(Of(event), lt);
  const roots = [cn, Jn, Yn];
  if (W0.visible) roots.push(W0);
  // Keep the nearest faded surface as a fallback. Only furniture can win
  // through it, and the drag must start on the furniture's own hit point.
  let foreground = null;
  for (const hit of Nl.intersectObjects(roots, true)) {
    if (!cm(hit)) continue;
    const {object, point} = hit;
    const material = Array.isArray(object.material)
      ? object.material[hit.face?.materialIndex] : object.material;
    if (material?.visible === false || (material?.transparent && material.opacity === 0)) continue;
    let surface = null, faded = false;
    for (let node = object; node; node = node.parent) {
      const data = node.userData;
      if (data.fid != null) return {kind:"furn", id:data.fid, point};
      const opening = data.studioOpeningId ?? (studioTop ? data.studioCapOpeningId : null);
      if (opening != null) surface = {kind:"opening", id:opening, point};
      if (data.studioWallId != null) {
        surface ??= {kind:"wall", id:data.studioWallId, point};
        faded = data.studioFaded;
        break;
      }
    }
    // Untagged beams, columns and ordinary glazing still block the ray.
    foreground ??= surface;
    if (!faded || studioTop || event.altKey) return foreground;
  }
  return foreground;
}
