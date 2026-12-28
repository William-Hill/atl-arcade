# Texture audit of the Eastside pilot packages (#491)

## Current audit · 2026-12-28

The [tables](audit.md) cover 35 packages at `866b4089` with 841 primitive draws and 175 distinct images. After excluding 39 shared images, 134 of the remaining 136 repeat on their meshes. Packing the two nonrepeating images into a conventional atlas would save **zero draws**. All 54 sign-letter draws use flat colors.

Keep the existing materials. The physical phone profile (#476) is still outstanding. The audit counts primitives and inspects UVs. It cannot measure frame time or identify a phone bottleneck.

## Original audit and follow-up

> 2026-12-20, #477: `audit.md` and `audit.json` were made again after `scripts/assets/pack-eastside.mjs` removed the hidden meshes of zone 4 from the ride packages (841 draws, from 863). The numbers in this text are those of the first audit. The result does not change.

Date: 2026-12-19. Source: the 35 GLB files in `assets/eastside` that the zone views load (the output of `scripts/assets/pack-eastside.mjs`, #620), which include the Ralph McGill bridge package and the three zone 3 packages.

### Original result

**No atlas was made.** The audit found no compatible texture family to pack, and #476 has no device result that shows a texture cost.

## How to make the tables again

```
node scripts/texture-audit.mjs           # writes audit.md and audit.json in this folder
node scripts/texture-audit.mjs --check   # fails if the tables are old
```

The pure part is `src/perf/texture-audit.js` (Vitest: `src/perf/texture-audit.test.js`). The script reads each GLB with glTF Transform, decodes the Draco streams, and records each image (hash, size, bytes), each material (its maps) and each primitive (its material, triangles and UV box). The full tables are in `audit.md`: one line for each package and one line for each distinct image, with its uses, bytes, materials and draws.

## Prerequisites (read on 2026-12-19)

| Issue | State | Effect on #491 |
|---|---|---|
| #473 Ralph McGill south landing | Closed. The triage check of 2026-12-08 gave PARTIAL: the geometry checks of acceptance item 2 have no record. | The packages of the area are on `main`, so the audit can read them. |
| #476 Phone bottleneck profile | Open, labels `ready-for-human` and `deferred`, no comment, no trace. | No device result shows a texture cost. Thus this work is the audit only. |
| #620 Shared Eastside maps | Merged on 2026-12-15. | Its 41 shared maps are subtracted below. |
| #106 Neighborhood material sets | Open. | No conflict: this change adds or changes no texture. |
| #435 Per-building style files | Open. | No conflict: this change touches no building or kit file. |

## Numbers

| Item | Value |
|---|---:|
| Packages | 35 (22.47 MB of GLB) |
| Draws (one for each primitive) | 863 |
| Materials in use | 815 |
| Flat materials (a color, no map) | 618, on 665 draws |
| Materials with a map | 197, on 198 draws |
| Texture uses in the packages | 327 |
| Different images | 182 (5,120.4 KB of WebP) |
| Shared maps of #620 | 41 (765.3 KB), 184 uses |
| Images after the shared maps are subtracted | 141 (4,355.1 KB) |
| ... in more than one package | 0 |
| ... that repeat on the mesh (UV outside 0..1) | 139 |
| ... that do not repeat | 2 (26.0 KB), 1 draw each, in 2 packages |
| Draws of sign letters | 54, on 16 materials, 0 with a map |
| Most draws that an atlas can remove | 0 |

The Ralph McGill area:

| Package | Draws | Flat draws | Draws with a map | Sign letter draws | Embedded texture KB |
|---|---:|---:|---:|---:|---:|
| `ponce-trial/ralph-mcgill/ralph-mcgill-bridge.glb` | 41 | 34 | 7 | 0 | 899.5 |
| `eastside-zone3/corridor.glb` | 15 | 12 | 3 | 0 | 41.3 |
| `eastside-zone3/skatepark.glb` | 21 | 17 | 4 | 12 | 6.7 |
| `eastside-zone3/south-join.glb` | 9 | 6 | 3 | 0 | 0.0 |

## Why there is no family to pack

1. **Repeated textures.** After #620, no image is in more than one package. One image is 3 times in `eastside-zone-2/gateway.glb` (2 extra copies, 26 KB): the pack script shares an image only between packages.
2. **Surfaces.** 139 of the 141 remaining images repeat on their meshes (pavement, concrete, brick, lawn). A texture that repeats cannot go into an atlas cell, because the repeat reads the adjacent cell. An atlas needs a new UV layout and more triangles or more pixels for each of these surfaces. The 2 images that do not repeat are two bakes of one fence pad, in two packages, with one draw each: an atlas removes no draw.
3. **Signs.** Each sign in the packages is letter geometry with a flat color (54 draws, for example "MEMORIAL SKATEPARK", "FREEDOM PKWY", "PONCE CITY MARKET"). There is no sign texture, so there are no mips and no padding to check. The street name signs, the shop boards and the shop names of the level are already one canvas atlas and one material each (`src/render/street-signs.js`, `shop-signs-view.js`, `shop-names.js`), and the kit props are one batch (#494).
4. **Material changes.** 618 of the 815 materials are flat colors. They cause 665 of the 863 draws. A texture atlas does not change them.
5. **Device cost.** #476 has no trace. No measurement shows that the textures or the draws of these packages cost frame time on a phone.

## Findings that an atlas does not remove

No device measured these. The owner decided on 2026-12-20 to record them only, with no new issue until #476 ranks the costs.

- **GPU copies of the shared maps.** #620 shares the download of a map, but each loaded package makes its own GPU texture. If all 35 packages are loaded, the textures take 522.7 MB (RGBA8 with mips, a calculation), and 198.7 MB of that is the second and later copies of the 41 shared maps. The game loads only the packages near the skater, so the real number is smaller. This audit did not measure it.
- **Flat-color materials.** A merge of the flat-color meshes of each package (a color for each vertex, one material) can remove at most 635 of the 863 draws. A merge of the meshes that already have one material can remove 48 draws with no change of a material. The game shows and hides some meshes by name, which makes the real number smaller.
- **Bytes.** Three packages hold 62 % of the 4,355 KB: `ponce-trail` (1,196.5 KB), `ralph-mcgill-bridge` (899.5 KB) and `freedom-spawn` (597.4 KB). The 19 images of 1024 x 1024 are 2,648 KB. A smaller size for the ground maps is a look decision (#487 owns the lighter phone representation).
- **Bakes with one name.** `audit.md` lists the surfaces that have more than one bake with the same name and size but other bytes (for example 5 Cotton Docks surfaces, each with 2 bakes in 2 packages). One bake for each surface makes #620 share them. That is a change of the Blender exports.

## The draw family tool of #494

`scripts/draw-families.mjs` was not used. It measures the first 15 s of the trail ride from the spawn, which does not go through all the packages, and its family is the name of a mesh, which is different for each mesh of a package. The static count of primitives gives the draws of a package that is in view. The measured families of that ride are in `docs/perf/494/README.md`.

## Not verified

- A phone or a real GPU: none. No frame time and no GPU memory was measured.
- A browser run: none. This change adds a script, a pure module, a test and reports. It changes no game code and no asset, so no Playwright spec was added or touched and no screenshot was made.
- The legibility of the signs on a phone and on a desktop: not checked, because no texture changed.
- The number of packages that are loaded at one time, and thus the real GPU memory.
- The low tier and the toon look: the audit reads the files, not what each tier does with the maps at run time.
- The level textures outside the 35 packages (ground sets, facade kit, murals, storefronts, props, vehicles): not in this audit.
- No person played the game for this change.
