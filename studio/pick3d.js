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
  // Keep the closest visible hit, including transparent panes. The selection
  // overlay is a sibling of these groups and never participates in picking.
  for (const hit of Nl.intersectObjects(roots, true)) {
    if (!cm(hit)) continue;
    const {object, point} = hit;
    const material = Array.isArray(object.material)
      ? object.material[hit.face?.materialIndex] : object.material;
    if (material?.visible === false || (material?.transparent && material.opacity === 0)) continue;
    for (let node = object; node; node = node.parent) {
      const data = node.userData;
      const opening = data.studioOpeningId ?? (studioTop ? data.studioCapOpeningId : null);
      if (opening != null) return {kind:"opening", id:opening, point};
      if (data.studioWallId != null) return {kind:"wall", id:data.studioWallId, point};
      if (data.fid != null) return {kind:"furn", id:data.fid, point};
    }
    // A visible beam or column must not select a piece of furniture behind it.
    return null;
  }
  return null;
}
