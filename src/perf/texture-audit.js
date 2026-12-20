// Pure: the texture and material audit of the Eastside packages (#491).
// scripts/texture-audit.mjs reads each packed GLB into a plain record, and
// auditTextures() makes the tables from the records. No file and no GPU.
//
// A package record:
//   { file, bytes,
//     textures: [{ id, name, bytes, width, height, shared }],
//     materials: [{ name, maps: { base, normal, orm, occlusion, emissive }, alphaMode, doubleSided }],
//     draws: [{ mesh, material, triangles, uv: [minU, minV, maxU, maxV] | null }] }
// `id` is the hash of the image bytes, so one id in two packages is one
// image. `shared` is true for a map in assets/eastside/shared (#620): the
// browser downloads it one time. `maps` and `material` are indexes into the
// lists of the same package (null for no map). One draw is one primitive: the
// loader makes one mesh, and thus one draw call, for each.

const ROLES = ["base", "normal", "orm", "occlusion", "emissive"];
// A UV this far outside 0..1 means that the texture repeats on the mesh.
const UV_SLACK = 0.01;

// The GPU bytes of an RGBA8 texture with a full mip chain.
export function gpuBytes(width, height) {
  return Math.round((width * height * 4 * 4) / 3);
}

// True if the UV box of a draw goes outside 0..1. A texture that repeats
// cannot go into an atlas cell: the repeat reads the next cell.
export function tiles(uv) {
  if (!uv) return false;
  return uv[0] < -UV_SLACK || uv[1] < -UV_SLACK || uv[2] > 1 + UV_SLACK || uv[3] > 1 + UV_SLACK;
}

// The key of the family of a flat material: two flat materials with one key
// can become one material with a color for each vertex.
function flatKey(m) {
  return `${m.alphaMode ?? "OPAQUE"}|${m.doubleSided ? "double" : "single"}`;
}

// True for the name of a mesh that is the letters of a sign. The Blender
// exports name each line of sign text by its words in capital letters
// ("MEMORIAL SKATEPARK", "FREEDOM PKWY.001").
export function isLettering(mesh) {
  const name = String(mesh ?? "").replace(/\.\d{3}$/, "");
  return /^[A-Z0-9][A-Z0-9 &'.-]*$/.test(name) && /[A-Z]/.test(name);
}

// The name of a material without the number that Blender adds to a copy.
function surfaceName(name) {
  return String(name || "(no name)").replace(/\.\d{3}$/, "");
}

function mapIds(pkg, material) {
  return ROLES.map((role) => material.maps?.[role]).filter((i) => i != null).map((i) => pkg.textures[i].id);
}

export function auditTextures(packages) {
  const textures = new Map();
  const names = new Map();
  const rows = [];
  const perPackage = [];
  for (const pkg of packages) {
    const uses = pkg.materials.map(() => ({ draws: 0, triangles: 0, tiles: false }));
    for (const d of pkg.draws) {
      if (d.material == null) continue;
      const u = uses[d.material];
      u.draws += 1;
      u.triangles += d.triangles;
      u.tiles ||= tiles(d.uv);
    }
    for (const [i, t] of pkg.textures.entries()) {
      const row = textures.get(t.id) ?? {
        id: t.id, names: new Set(), width: t.width, height: t.height, bytes: t.bytes, gpuBytes: gpuBytes(t.width, t.height),
        shared: false, copies: 0, packages: new Set(), roles: new Set(), materials: 0, draws: 0, triangles: 0, tiles: false,
      };
      row.names.add(t.name || "(no name)");
      row.shared ||= t.shared;
      row.copies += 1;
      row.packages.add(pkg.file);
      for (const [mi, m] of pkg.materials.entries()) {
        const roles = ROLES.filter((role) => m.maps?.[role] === i);
        if (!roles.length) continue;
        for (const role of roles) row.roles.add(role);
        row.materials += 1;
        row.draws += uses[mi].draws;
        row.triangles += uses[mi].triangles;
        row.tiles ||= uses[mi].tiles;
      }
      textures.set(t.id, row);
    }
    // One surface (the name of a material), one role and one size with other
    // bytes: a second bake, which #620 cannot share because the bytes
    // differ. The name of an image is not used: Blender names many images
    // by their role ("normal", "rough").
    for (const m of pkg.materials) {
      for (const role of ROLES) {
        const t = pkg.textures[m.maps?.[role]];
        if (!t) continue;
        const key = `${surfaceName(m.name)}|${role}|${t.width}x${t.height}`;
        const same = names.get(key) ?? { ids: new Set(), packages: new Set() };
        same.ids.add(t.id);
        same.packages.add(pkg.file);
        names.set(key, same);
      }
    }

    perPackage.push({ pkg, uses });
  }

  // The second pass: an image repeats if one of its uses in a package
  // repeats, so a material is packable only if none of its images repeat.
  for (const { pkg, uses } of perPackage) {
    const used = pkg.materials.map((m, i) => ({ m, u: uses[i] })).filter(({ u }) => u.draws > 0);
    const flat = used.filter(({ m }) => mapIds(pkg, m).length === 0);
    const textured = used.filter(({ m }) => mapIds(pkg, m).length > 0);
    const flatFamilies = new Set(flat.map(({ m }) => flatKey(m)));
    // The textured materials whose maps do not repeat: the only ones that
    // an atlas can hold with no new UV layout.
    const packable = textured.filter(({ m }) => mapIds(pkg, m).every((id) => !textures.get(id).tiles));
    const letters = pkg.draws.filter((d) => isLettering(d.mesh));
    const letterMaterials = new Set(letters.map((d) => d.material));
    const ids = pkg.textures.map((t) => t.id);
    const sum = (list) => list.reduce((n, { u }) => n + u.draws, 0);
    rows.push({
      file: pkg.file,
      bytes: pkg.bytes,
      draws: pkg.draws.length,
      triangles: pkg.draws.reduce((n, d) => n + d.triangles, 0),
      materials: used.length,
      // The draws that a merge of the meshes with one material can remove,
      // with no change of a material or a texture.
      sameMaterialSaves: pkg.draws.length - used.length,
      letteringDraws: letters.length,
      letteringMaterials: letterMaterials.size,
      letteringWithMap: [...letterMaterials].filter((i) => i != null && mapIds(pkg, pkg.materials[i]).length > 0).length,
      // An image that the package holds more than one time.
      duplicateImages: ids.length - new Set(ids).size,
      flatMaterials: flat.length,
      flatDraws: sum(flat),
      // The draws that a merge of the flat materials can remove at most: all
      // but one mesh for each family. It ignores the meshes that the game
      // shows and hides by name.
      flatMergeSaves: sum(flat) - flatFamilies.size,
      texturedMaterials: textured.length,
      texturedDraws: sum(textured),
      tilingMaterials: textured.length - packable.length,
      packableMaterials: packable.length,
      packableDraws: sum(packable),
      packableSaves: Math.max(0, sum(packable) - 1),
      textures: pkg.textures.length,
      sharedTextures: pkg.textures.filter((t) => t.shared).length,
      embeddedBytes: pkg.textures.filter((t) => !t.shared).reduce((n, t) => n + t.bytes, 0),
      gpuBytes: pkg.textures.reduce((n, t) => n + gpuBytes(t.width, t.height), 0),
    });
  }

  const list = [...textures.values()]
    .map((t) => ({ ...t, names: [...t.names].sort(), packages: [...t.packages].sort(), roles: ROLES.filter((r) => t.roles.has(r)) }))
    .sort((a, b) => b.bytes - a.bytes || a.id.localeCompare(b.id));
  const total = (pick, filter = () => true) => list.filter(filter).reduce((n, t) => n + pick(t), 0);
  const isShared = (t) => t.shared;
  const rest = (t) => !t.shared;
  const rebakes = [...names.entries()]
    .filter(([, { ids }]) => ids.size > 1)
    .map(([key, { ids, packages: files }]) => {
      const group = [...ids].map((id) => list.find((t) => t.id === id));
      return {
        name: key.split("|")[0],
        role: key.split("|")[1],
        size: key.split("|")[2],
        variants: group.length,
        notShared: group.filter(rest).length,
        bytes: group.reduce((n, t) => n + t.bytes, 0),
        // The packages in which this material has this map.
        packages: files.size,
      };
    })
    .sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));

  const add = (key) => rows.reduce((n, r) => n + r[key], 0);
  return {
    packages: rows,
    textures: list,
    rebakes,
    totals: {
      packages: rows.length,
      packageBytes: add("bytes"),
      draws: add("draws"),
      triangles: add("triangles"),
      materials: add("materials"),
      flatMaterials: add("flatMaterials"),
      sameMaterialSaves: add("sameMaterialSaves"),
      letteringDraws: add("letteringDraws"),
      letteringMaterials: add("letteringMaterials"),
      letteringWithMap: add("letteringWithMap"),
      duplicateImages: add("duplicateImages"),
      flatDraws: add("flatDraws"),
      flatMergeSaves: add("flatMergeSaves"),
      texturedMaterials: add("texturedMaterials"),
      texturedDraws: add("texturedDraws"),
      tilingMaterials: add("tilingMaterials"),
      packableMaterials: add("packableMaterials"),
      packableDraws: add("packableDraws"),
      packableSaves: add("packableSaves"),
      // Each use of an image in a package, before #620 shared the maps.
      textureCopies: total((t) => t.copies),
      textures: list.length,
      textureBytes: total((t) => t.bytes),
      sharedTextures: total(() => 1, isShared),
      sharedBytes: total((t) => t.bytes, isShared),
      sharedCopies: total((t) => t.copies, isShared),
      // What stays after the shared maps of #620 are subtracted.
      restTextures: total(() => 1, rest),
      restBytes: total((t) => t.bytes, rest),
      restRepeated: total(() => 1, (t) => rest(t) && t.packages.length > 1),
      restTiling: total(() => 1, (t) => rest(t) && t.tiles),
      restPackable: total(() => 1, (t) => rest(t) && !t.tiles && t.draws > 0),
      restPackableBytes: total((t) => t.bytes, (t) => rest(t) && !t.tiles && t.draws > 0),
      restUnused: total(() => 1, (t) => rest(t) && t.draws === 0),
      // Each package makes its own GPU texture from a shared map (#620).
      gpuBytes: add("gpuBytes"),
      // The part of it that is a second or later copy of a shared map.
      sharedGpuCopyBytes: total((t) => (t.copies - 1) * t.gpuBytes, isShared),
    },
  };
}

// The decision that the numbers allow. `measured` is true only when #476 has
// a device result that shows a texture or draw cost.
export function verdict(totals, { measured = false } = {}) {
  const reasons = [];
  if (!measured) reasons.push("no-device-result");
  if (totals.restRepeated === 0) reasons.push("no-repeated-texture-after-620");
  if (totals.packableSaves === 0) reasons.push("no-draw-saved-by-an-atlas");
  return { pack: reasons.length === 0, reasons };
}
