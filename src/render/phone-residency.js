import { Box3, TextureSource } from "three";

// Phone only. Keep decoded textures in the existing materials, not hidden
// full-size copies in a second scene. Reload from compressed bytes locally.
const MiB = 1024 * 1024;
const PREVIEW = 48;
const BUDGET = 50 * MiB;
const MAX_PENDING = 3;

const cost = (size) => Math.ceil((size * size * 16) / 3); // RGBA8 + mip chain

// Score in world metres. Keep the most detailed pixels at the trail and
// facade nearest the camera. Allow a few metres of overlap on the way out.
export function planSizes(rows, limit = BUDGET) {
  let free = limit - rows.length * cost(PREVIEW);
  const sorted = rows.slice().sort((a, b) => a.distance - b.distance || b.color - a.color);
  for (const r of sorted) r.target = PREVIEW;
  for (const [size, range] of [
    [128, 225],
    [256, 110],
    [512, 60],
    [1024, 18],
  ]) {
    for (const r of sorted) {
      if (r.max < size || r.distance > range + (r.size >= size ? 8 : 0)) continue;
      const extra = cost(size) - cost(r.target);
      if (extra > free) continue;
      r.target = size;
      free -= extra;
    }
  }
  return sorted;
}

// GLTFLoader already applied the UV transform and sampler. A matching file
// alone is insufficient to share a Three texture (normal vs sRGB, wrap, UV).
function signature(t) {
  return [
    t.colorSpace,
    t.channel,
    t.flipY,
    t.wrapS,
    t.wrapT,
    t.magFilter,
    t.minFilter,
    t.anisotropy,
    t.generateMipmaps,
    t.offset.x,
    t.offset.y,
    t.repeat.x,
    t.repeat.y,
    t.center.x,
    t.center.y,
    t.rotation,
  ].join("/");
}

async function bitmap(input, width, height) {
  const image = await createImageBitmap(input, {
    resizeWidth: width,
    resizeHeight: height,
    resizeQuality: "high",
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  if (image.width !== width || image.height !== height) {
    image.close?.();
    throw new Error("Bitmap resizing unavailable");
  }
  return image;
}

function collect(root) {
  const maps = new Map();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    let box;
    for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const [key, t] of Object.entries(mat)) {
        if (!t?.isTexture || !t.image?.width) continue;
        if (!box) {
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          box = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
        }
        if (!maps.has(t)) maps.set(t, { box: new Box3(), bindings: [], color: false });
        const ref = maps.get(t);
        ref.box.union(box);
        ref.bindings.push([mat, key]);
        ref.color ||= key === "map";
      }
    }
  });
  return maps;
}

// Small instanced street accessories are scattered across the entire level.
// Bound their permanent maps once before either LOD is instanced. Keep UVs,
// shading, the player's textures, street labels and murals unchanged.
export async function phonePropMaps(root, failed = () => {}) {
  const maps = collect(root);
  const originals = new Set(),
    retained = new Set();
  for (const [t, ref] of maps) {
    const scale = Math.min(1, (ref.color ? 512 : 256) / Math.max(t.image.width, t.image.height));
    if (scale === 1) {
      retained.add(t.image);
      continue;
    }
    const image = t.image;
    let small;
    try {
      small = await bitmap(
        image,
        Math.max(1, Math.round(image.width * scale)),
        Math.max(1, Math.round(image.height * scale)),
      );
    } catch {
      // An unsupported resize must not make an entire street prop disappear.
      retained.add(image);
      failed();
      continue;
    }
    originals.add(image);
    t.source = new TextureSource(small);
    t.needsUpdate = true;
  }
  for (const image of originals) if (!retained.has(image)) image.close?.();
}

// All packages use the same cache. A retry that loses the race releases
// only its own references. Offscreen boxes do not keep full-size bitmaps.
export function createResidency() {
  const byFile = new WeakMap(),
    packages = new WeakMap(),
    entries = new Set();
  let dirty = true,
    lastX = Infinity,
    lastZ = Infinity,
    pending = 0,
    queue = [];
  const stats = { promoted: 0, demoted: 0, shared: 0, errors: 0, unmanaged: 0, peakBytes: 0 };

  async function register(root, parser, blobs) {
    const materials = collect(root);
    const owned = new Set(),
      originals = new Set(),
      retained = new Set();
    const embedded = new Map();
    for (const [texture, ref] of materials) {
      const index = parser.associations.get(texture)?.textures;
      const def = parser.json.textures?.[index];
      const image = parser.json.images?.[def?.extensions?.EXT_texture_webp?.source ?? def?.source];
      const source = texture.image;
      let file = blobs.get(image);
      if (!file && image?.bufferView !== undefined) {
        if (!embedded.has(image)) {
          try {
            const data = await parser.getDependency("bufferView", image.bufferView);
            embedded.set(image, new Blob([data], { type: image.mimeType }));
          } catch {
            // Keep this binding intact and finish registering the other owners.
            stats.errors++;
            retained.add(source);
            continue;
          }
        }
        file = embedded.get(image);
      }
      if (!file || source.width !== source.height || source.width < PREVIEW) {
        retained.add(source);
        stats.unmanaged++;
        continue;
      }
      if (!byFile.has(file)) byFile.set(file, new Map());
      const cache = byFile.get(file),
        key = signature(texture);
      // Await before checking the cache so concurrently parsed packages
      // cannot both publish a copy.
      let preview;
      try {
        preview = cache.has(key) ? null : await bitmap(source, PREVIEW, PREVIEW);
      } catch {
        // A partial registration must still be releasable on a late retry.
        stats.errors++;
        retained.add(source);
        continue;
      }
      let r = cache.get(key);
      if (r) {
        preview?.close();
        for (const [mat, slot] of ref.bindings) mat[slot] = r.texture;
        stats.shared++;
      } else {
        texture.source = new TextureSource(preview);
        texture.needsUpdate = true;
        r = {
          texture,
          file,
          cache,
          key,
          owners: new Map(),
          color: ref.color,
          max: source.width,
          size: PREVIEW,
          target: PREVIEW,
          busy: false,
        };
        cache.set(key, r);
        entries.add(r);
      }
      originals.add(source);
      if (r.owners.has(root)) r.owners.get(root).union(ref.box);
      else r.owners.set(root, ref.box);
      owned.add(r);
    }
    for (const img of originals) if (!retained.has(img)) img.close?.();
    packages.set(root, owned);
    dirty = true;
  }

  function release(root) {
    const managed = new Set();
    for (const r of packages.get(root) ?? []) {
      managed.add(r.texture);
      r.owners.delete(root);
      if (r.owners.size) continue;
      entries.delete(r);
      r.cache.delete(r.key);
      r.texture.dispose();
      r.texture.image.close?.();
    }
    packages.delete(root);
    dirty = true;
    return managed;
  }

  async function change(r, size) {
    pending++;
    r.busy = true;
    r.reserved = Math.max(0, cost(size) - cost(r.size));
    try {
      const next = await bitmap(r.file, size, size);
      if (!entries.has(r) || size !== r.target) {
        next.close();
        dirty = true;
        return;
      }
      const t = r.texture,
        old = t.image;
      // Immutable WebGL storage must be freed before the new dimensions
      // upload. Materials keep the same texture and shader bindings.
      t.dispose();
      t.image = next;
      t.needsUpdate = true;
      old.close?.();
      stats[size > r.size ? "promoted" : "demoted"]++;
      r.size = size;
    } catch {
      stats.errors++;
      // Keep the current bitmap. Retry only on the next movement or ownership change.
    } finally {
      pending--;
      r.busy = false;
      r.reserved = 0;
    }
  }

  function bytes() {
    let total = 0;
    for (const r of entries) total += cost(r.size) + (r.reserved || 0);
    return total;
  }
  return {
    register,
    release,
    phonePropMaps: (root) =>
      phonePropMaps(root, () => {
        stats.errors++;
      }),
    get info() {
      return { ...stats, unique: entries.size, pending, queued: queue.length, bytes: bytes() };
    },
    update(camera) {
      if (dirty || Math.hypot(camera.x - lastX, camera.z - lastZ) > 5) {
        dirty = false;
        lastX = camera.x;
        lastZ = camera.z;
        for (const r of entries) {
          r.distance = Infinity;
          for (const box of r.owners.values()) r.distance = Math.min(r.distance, box.distanceToPoint(camera));
        }
        queue = planSizes([...entries]).filter((r) => !r.busy && r.target !== r.size);
        queue.sort((a, b) => Number(a.target > a.size) - Number(b.target > b.size));
      }
      if (!queue.length) return;
      let used = bytes();
      while (queue.length && pending < MAX_PENDING) {
        const r = queue[0];
        const extra = Math.max(0, cost(r.target) - cost(r.size));
        if (extra && used + extra > BUDGET) {
          if (!pending) queue = [];
          break;
        }
        queue.shift();
        used += extra;
        change(r, r.target);
      }
      stats.peakBytes = Math.max(stats.peakBytes, used);
    },
  };
}
