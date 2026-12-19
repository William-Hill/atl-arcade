import * as THREE from "three";

// A family of static tiles with one material as one BatchedMesh (#494): one
// draw call for all the tiles with WEBGL_multi_draw. Each tile is one
// geometry and one instance, so a tile stays a spatial group: three.js culls
// each instance against the view, and the box view test (ground-cull.js)
// hides each instance by its own box. The vertices, the triangles and the
// material of a tile do not change.
//
// A tile draws only when it is shown (the choice of the level view, for
// example the far level of detail) and seen (the box view test).

// Pure: the key of the attribute set of a geometry. A BatchedMesh takes only
// geometries with the same attributes, so each key gets its own batch.
export function attributeKey(geometry) {
  return Object.keys(geometry.attributes)
    .sort()
    .map((name) => `${name}:${geometry.attributes[name].itemSize}`)
    .join(",");
}

// Pure: the tiles in groups for the batches. tiles: [{ attributes, vertices,
// indices }] (attributes is the attributeKey). Returns one group for each
// attribute set: { key, tiles: [index in `tiles`], vertices, indices }.
export function tileBatchGroups(tiles) {
  const groups = new Map();
  tiles.forEach((t, i) => {
    const g = groups.get(t.attributes) ?? { key: t.attributes, tiles: [], vertices: 0, indices: 0 };
    g.tiles.push(i);
    g.vertices += t.vertices;
    g.indices += t.indices;
    groups.set(t.attributes, g);
  });
  return [...groups.values()];
}

// Pure: the draw state of a tile.
export function tileDraws(shown, seen) {
  return shown && seen;
}

// tiles: [{ id, geometry }]. Each geometry has an index and is in world
// space (the instance matrix is the identity). The batch copies the
// geometries: the caller can dispose them. `shown` is the first state of
// each tile.
export function createTileBatch(tiles, material, { name = "tiles", shown = true, receiveShadow = true } = {}) {
  const groups = tileBatchGroups(tiles.map(({ geometry }) => ({ attributes: attributeKey(geometry), vertices: geometry.attributes.position.count, indices: geometry.index.count })));
  // The batch and the instance of each tile.
  const batchOf = new Array(tiles.length);
  const instanceOf = new Int32Array(tiles.length);
  const boxes = new Array(tiles.length);
  const identity = new THREE.Matrix4();
  const meshes = groups.map((group) => {
    const mesh = new THREE.BatchedMesh(group.tiles.length, group.vertices, group.indices, material);
    mesh.name = name;
    mesh.receiveShadow = receiveShadow;
    mesh.matrixAutoUpdate = false;
    for (const i of group.tiles) {
      const { geometry } = tiles[i];
      const id = mesh.addInstance(mesh.addGeometry(geometry));
      mesh.setMatrixAt(id, identity);
      mesh.setVisibleAt(id, shown);
      batchOf[i] = mesh;
      instanceOf[i] = id;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      boxes[i] = geometry.boundingBox.clone();
    }
    // The bounds of the whole batch, for the culling of the batch itself.
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    return mesh;
  });
  const shownState = new Uint8Array(tiles.length).fill(shown ? 1 : 0);
  const seenState = new Uint8Array(tiles.length).fill(1);
  const drawn = new Uint8Array(tiles.length).fill(shown ? 1 : 0);
  const info = { tiles: tiles.length, batches: meshes.length, drawn: shown ? tiles.length : 0 };
  // Only a changed instance is written.
  const apply = (i) => {
    const on = tileDraws(shownState[i] === 1, seenState[i] === 1) ? 1 : 0;
    if (on === drawn[i]) return;
    drawn[i] = on;
    info.drawn += on ? 1 : -1;
    batchOf[i].setVisibleAt(instanceOf[i], on === 1);
  };
  return {
    meshes,
    info,
    ids: tiles.map((t) => t.id),
    // The box of tile `i` in world space (for the box view test).
    box: (i) => boxes[i],
    // The choice of the level view: tile `i` is in use or not.
    setShown(i, on) {
      shownState[i] = on ? 1 : 0;
      apply(i);
    },
    // The result of the box view test of tile `i`.
    setSeen(i, on) {
      seenState[i] = on ? 1 : 0;
      apply(i);
    },
    draws: (i) => drawn[i] === 1,
  };
}
