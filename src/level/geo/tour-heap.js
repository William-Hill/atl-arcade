// #827. After Rapier has copied the colliders, only the tile IDs and the
// count are read from the worker result. The view keeps its own attributes.
export function releaseTileData(tiles, { root, byId }) {
  for (const tile of tiles) tile.mesh = null;
  // The original tile handles still supply bounds and local indices. Share
  // immutable vertex storage with their packed copy, never the dynamic index.
  let bytes = 0;
  for (const family of ["surface", "building"]) {
    const batch = root.children.find(o => o.name === family + "-drawpack");
    if (!batch) continue;
    let offset = 0;
    for (const o of byId.values()) {
      if (o.parent || !o.name.startsWith(family + "-")) continue;
      const attrs = o.geometry.attributes;
      for (const key of ["position", "normal", "color", "facade", "uv"]) {
        const src = attrs[key]?.array;
        const dest = batch.geometry.attributes[key]?.array;
        if (!(src instanceof Float32Array && dest instanceof Float32Array)) continue;
        const start = offset * attrs[key].itemSize;
        const view = dest.subarray(start, start + src.length);
        // Fail closed on a different pack order or attribute layout.
        if (view.length !== src.length) continue;
        const a = new Uint32Array(src.buffer, src.byteOffset, src.length);
        const b = new Uint32Array(view.buffer, view.byteOffset, view.length);
        let i = 0;
        while (i < a.length && a[i] === b[i]) i++;
        if (i !== a.length) continue;
        attrs[key].array = view;
        bytes += src.byteLength;
      }
      offset += attrs.position.count;
    }
  }
  return bytes;
}
