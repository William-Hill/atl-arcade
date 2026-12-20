# Texture audit of the Eastside packages (#491)

`node scripts/texture-audit.mjs` makes this file from the GLB files in `assets/eastside`. Do not edit it.

## Totals

| Item | Value |
|---|---:|
| Packages | 35 (22.47 MB of GLB) |
| Draws (one for each primitive) | 863 |
| Triangles | 2,286,541 |
| Materials in use | 815 |
| Draws of sign letters (meshes named in capital letters) | 54, on 16 materials, 0 with a map |
| Flat materials (a color, no map) | 618, on 665 draws |
| Materials with a map | 197, on 198 draws |
| Materials with a map that repeats (UV outside 0..1) | 197 |
| Materials with a map that does not repeat | 0, on 0 draws |
| Texture uses in the packages | 327 |
| Different images | 182 (5120.4 KB of WebP) |
| Shared maps of #620 | 41 (765.3 KB), 184 uses |
| Images after the shared maps are subtracted | 141 (4355.1 KB) |
| ... in more than one package | 0 |
| ... more than one time in one package | 2 extra copies |
| ... that repeat on the mesh | 139 |
| ... that do not repeat (an atlas can hold them) | 2 (26.0 KB) |
| ... with no draw | 0 |
| GPU memory if all packages are loaded (RGBA8 with mips) | 522.71 MB |
| ... of which second and later GPU copies of shared maps | 198.67 MB |
| Draws that a merge of meshes with one material can remove | 48 |
| Most draws that an atlas of the maps that do not repeat can remove | 0 |
| Most draws that a merge of the flat materials can remove | 635 |

Verdict of the script: do not pack (no-device-result, no-repeated-texture-after-620, no-draw-saved-by-an-atlas).

## Packages

| Package | KB | Draws | Flat materials / draws | Map materials / draws | Maps that repeat | Textures (shared) | Embedded KB | GPU MB | Atlas saves at most | Flat merge saves at most |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `eastside-zone-1/north-approaches.glb` | 311.7 | 23 | 21 / 21 | 2 / 2 | 2 | 3 (2) | 6.9 | 8.00 | 0 | 20 |
| `eastside-zone-1/ponce-approaches.glb` | 196.1 | 11 | 9 / 10 | 1 / 1 | 1 | 2 (2) | 0.0 | 6.67 | 0 | 9 |
| `eastside-zone-2/east.glb` | 243.7 | 10 | 7 / 7 | 3 / 3 | 3 | 5 (3) | 12.0 | 6.67 | 0 | 6 |
| `eastside-zone-2/gateway.glb` | 209.5 | 35 | 28 / 30 | 5 / 5 | 5 | 6 (3) | 39.3 | 8.00 | 0 | 29 |
| `eastside-zone-2/legacy-angier.glb` | 624.8 | 28 | 20 / 20 | 8 / 8 | 8 | 9 (7) | 9.8 | 12.00 | 0 | 19 |
| `eastside-zone-2/legacy-common-ground.glb` | 564.9 | 31 | 23 / 25 | 6 / 6 | 6 | 7 (6) | 13.1 | 9.33 | 0 | 24 |
| `eastside-zone-2/legacy-factory.glb` | 613.6 | 28 | 21 / 21 | 7 / 7 | 7 | 9 (7) | 15.9 | 12.00 | 0 | 20 |
| `eastside-zone-2/legacy-junction.glb` | 673.5 | 26 | 19 / 19 | 7 / 7 | 7 | 7 (6) | 11.9 | 9.33 | 0 | 18 |
| `eastside-zone-2/park.glb` | 413.5 | 27 | 21 / 21 | 6 / 6 | 6 | 8 (4) | 44.7 | 9.38 | 0 | 20 |
| `eastside-zone-2/west.glb` | 262.0 | 2 | 1 / 1 | 1 / 1 | 1 | 2 (2) | 0.0 | 2.67 | 0 | 0 |
| `eastside-zone-5/dobbs.glb` | 750.7 | 23 | 14 / 14 | 9 / 9 | 9 | 17 (12) | 60.8 | 22.67 | 0 | 13 |
| `eastside-zone-5/west-blocks.glb` | 150.6 | 3 | 1 / 1 | 2 / 2 | 2 | 6 (6) | 0.0 | 8.00 | 0 | 0 |
| `eastside-zone-6/inman-village.glb` | 1047.0 | 40 | 25 / 25 | 15 / 15 | 15 | 25 (12) | 71.9 | 33.33 | 0 | 24 |
| `eastside-zone-6/ladybird-grove.glb` | 237.6 | 17 | 10 / 10 | 7 / 7 | 7 | 13 (6) | 142.4 | 17.33 | 0 | 9 |
| `eastside-zone-6/lake-avenue-east.glb` | 133.3 | 2 | 0 / 0 | 2 / 2 | 2 | 6 (6) | 0.0 | 8.00 | 0 | 0 |
| `eastside-zone-6/lake-avenue-mid.glb` | 125.8 | 2 | 0 / 0 | 2 / 2 | 2 | 6 (6) | 0.0 | 8.00 | 0 | 0 |
| `eastside-zone-6/mariposa.glb` | 1499.5 | 31 | 21 / 21 | 10 / 10 | 10 | 18 (1) | 214.3 | 24.00 | 0 | 20 |
| `eastside-zone3/corridor.glb` | 498.3 | 15 | 12 / 12 | 3 / 3 | 3 | 7 (5) | 41.3 | 9.33 | 0 | 11 |
| `eastside-zone3/skatepark.glb` | 200.4 | 21 | 6 / 17 | 3 / 4 | 3 | 7 (6) | 6.7 | 9.33 | 0 | 16 |
| `eastside-zone3/south-join.glb` | 83.7 | 9 | 6 / 6 | 3 / 3 | 3 | 7 (7) | 0.0 | 9.33 | 0 | 5 |
| `eastside-zone4/bernina-south.glb` | 293.7 | 13 | 10 / 10 | 3 / 3 | 3 | 9 (7) | 70.5 | 12.00 | 0 | 9 |
| `eastside-zone4/freedom-west.glb` | 20.3 | 1 | 0 / 0 | 1 / 1 | 1 | 3 (2) | 3.1 | 4.00 | 0 | 0 |
| `eastside-zone4/highland-current.glb` | 537.0 | 27 | 19 / 19 | 8 / 8 | 8 | 18 (6) | 211.3 | 24.00 | 0 | 18 |
| `eastside-zone4/highland-landings.glb` | 55.8 | 6 | 4 / 4 | 2 / 2 | 2 | 6 (5) | 2.7 | 8.00 | 0 | 3 |
| `eastside-zone4/south-trail.glb` | 49.8 | 3 | 1 / 1 | 2 / 2 | 2 | 6 (5) | 27.6 | 8.00 | 0 | 0 |
| `freedom-south/freedom-south-pbr.glb` | 1298.9 | 27 | 21 / 24 | 3 / 3 | 3 | 9 (7) | 69.7 | 12.00 | 0 | 23 |
| `freedom-spawn/freedom-spawn.glb` | 1229.6 | 37 | 24 / 34 | 3 / 3 | 3 | 5 (0) | 597.4 | 26.67 | 0 | 33 |
| `highland-steel/highland-steel-pbr.glb` | 914.8 | 29 | 23 / 24 | 5 / 5 | 5 | 13 (9) | 82.6 | 17.33 | 0 | 23 |
| `mcgruder/mcgruder-pbr.glb` | 1149.6 | 65 | 48 / 50 | 15 / 15 | 15 | 23 (8) | 231.1 | 30.67 | 0 | 49 |
| `painted-park/painted-park-pbr.glb` | 1211.1 | 42 | 21 / 32 | 10 / 10 | 10 | 22 (11) | 170.9 | 29.33 | 0 | 31 |
| `ponce-trial/ponce-trail.glb` | 3904.9 | 148 | 122 / 123 | 25 / 25 | 25 | 13 (0) | 1196.5 | 49.33 | 0 | 122 |
| `ponce-trial/ralph-mcgill/ralph-mcgill-bridge.glb` | 1909.8 | 41 | 34 / 34 | 7 / 7 | 7 | 9 (2) | 899.5 | 40.00 | 0 | 33 |
| `zone7/east-sidewalks.glb` | 35.6 | 1 | 0 / 0 | 1 / 1 | 1 | 3 (3) | 0.0 | 4.00 | 0 | 0 |
| `zone7/irwin-krog.glb` | 1543.3 | 38 | 26 / 29 | 9 / 9 | 9 | 15 (6) | 127.7 | 20.00 | 0 | 28 |
| `zone7/west-sidewalks.glb` | 17.0 | 1 | 0 / 0 | 1 / 1 | 1 | 3 (3) | 0.0 | 4.00 | 0 | 0 |

## Textures

One line for each different image, largest first. "Uses" is the number of packages that hold or name the image.

| Image | Name | Size | KB | Roles | Shared (#620) | Uses | Materials | Draws | Repeats | Packages |
|---|---|---|---:|---|---|---:|---:|---:|---|---|
| `9b72681659` | normal | 1024x1024 | 329.7 | normal | no | 1 | 2 | 2 | yes | `ponce-trial/ponce-trail` |
| `06b7c9c09e` | normal | 1024x1024 | 329.5 | normal | no | 1 | 1 | 1 | yes | `ponce-trial/ralph-mcgill/ralph-mcgill-bridge` |
| `25ec565749` | normal | 1024x1024 | 196.5 | normal | no | 1 | 11 | 11 | yes | `ponce-trial/ponce-trail` |
| `d3dc59eaf9` | normal | 1024x1024 | 192.5 | normal | yes | 3 | 6 | 6 | yes | `eastside-zone-1/north-approaches`, `eastside-zone-1/ponce-approaches`, `ponce-trial/ralph-mcgill/ralph-mcgill-bridge` |
| `2ea28b3fc1` | normal | 1024x1024 | 191.8 | normal | no | 1 | 2 | 2 | yes | `freedom-spawn/freedom-spawn` |
| `005989d851` | normal | 1024x1024 | 169.5 | normal | no | 1 | 1 | 1 | yes | `freedom-spawn/freedom-spawn` |
| `b3cb1f0ce3` | normal | 1024x1024 | 169.1 | normal | no | 1 | 1 | 1 | yes | `ponce-trial/ponce-trail` |
| `fe202f7ca4` | normal | 1024x1024 | 167.1 | normal | no | 1 | 1 | 1 | yes | `ponce-trial/ralph-mcgill/ralph-mcgill-bridge` |
| `e97fa78f11` | Trail_Angier_Bank | 1024x1024 | 139.5 | base | no | 1 | 1 | 1 | yes | `ponce-trial/ralph-mcgill/ralph-mcgill-bridge` |
| `adc9719d30` | Trail_Porch_Lawn | 1024x1024 | 133.4 | base | no | 1 | 1 | 1 | yes | `ponce-trial/ponce-trail` |
| `4e9555968a` | Trail_Angier_Porous_Shoulder | 1024x1024 | 130.2 | base | no | 1 | 1 | 1 | yes | `ponce-trial/ralph-mcgill/ralph-mcgill-bridge` |
| `88ec8d2ed1` | Trail_Gravel_Shoulder | 1024x1024 | 117.6 | base | no | 1 | 1 | 1 | yes | `ponce-trial/ponce-trail` |
| `81ea29bf5c` | Trail_Freedom gravel apron | 1024x1024 | 114.4 | base | no | 1 | 1 | 1 | yes | `freedom-spawn/freedom-spawn` |
| `ab0df029a8` | Trail_Planting_Beds | 1024x1024 | 114.0 | base | no | 1 | 1 | 1 | yes | `ponce-trial/ponce-trail` |
| `8a95429f6a` | normal | 512x512 | 70.2 | normal | no | 1 | 1 | 1 | yes | `eastside-zone-6/mariposa` |
| `1ad3c9975f` | Trail_Angier_Concrete | 1024x1024 | 70.0 | base | no | 1 | 1 | 1 | yes | `ponce-trial/ralph-mcgill/ralph-mcgill-bridge` |
| `5cb91f4ce6` | normal, normal.001, normal.002 | 512x512 | 68.5 | normal | yes | 8 | 9 | 9 | yes | `eastside-zone-2/legacy-angier`, `eastside-zone-2/legacy-common-ground`, `eastside-zone-2/legacy-factory`, `eastside-zone-2/legacy-junction`, `eastside-zone4/bernina-south`, `freedom-south/freedom-south-pbr`, `highland-steel/highland-steel-pbr`, `painted-park/painted-park-pbr` |
| `18a61db359` | normal | 512x512 | 67.7 | normal | no | 1 | 1 | 1 | yes | `eastside-zone4/highland-current` |
| `03dbe030ae` | Trail_Freedom scored concrete | 1024x1024 | 61.3 | base | no | 1 | 1 | 1 | yes | `freedom-spawn/freedom-spawn` |
| `4963743b20` | Freedom abutments and girders | 1024x1024 | 60.3 | base | no | 1 | 1 | 1 | yes | `freedom-spawn/freedom-spawn` |
| `44002e4933` | Ralph McGill concrete | 1024x1024 | 59.6 | base | no | 1 | 3 | 3 | yes | `ponce-trial/ralph-mcgill/ralph-mcgill-bridge` |
| `d96abf6cd1` | Trail_Concrete | 1024x1024 | 55.4 | base | no | 1 | 1 | 1 | yes | `ponce-trial/ponce-trail` |
| `146973a7b1` | Trail_Highland planted bank PBR | 512x512 | 42.2 | base | no | 1 | 1 | 1 | yes | `eastside-zone4/highland-current` |
| `029c842612` | Trail_Painted planted verge PBR | 512x512 | 41.9 | base | no | 1 | 1 | 1 | yes | `painted-park/painted-park-pbr` |
| `648a7a632f` | Trail_South meadow ground PBR | 512x512 | 41.9 | base | no | 1 | 1 | 1 | yes | `freedom-south/freedom-south-pbr` |
| `a9290bb01e` | Trail_Montag planted bank PBR | 512x512 | 40.2 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/mariposa` |
| `23dca0337a` | Trail_Bernina woodland floor PBR | 512x512 | 39.8 | base | no | 1 | 1 | 1 | yes | `eastside-zone4/bernina-south` |
| `89d0a30ae6` | Trail_Painted courtyard turf PBR | 512x512 | 39.6 | base | no | 1 | 1 | 1 | yes | `painted-park/painted-park-pbr` |
| `f3586f9270` | Trail_McGruder Bicycle Barn yard gravel PBR | 512x512 | 39.1 | base | no | 1 | 1 | 1 | yes | `mcgruder/mcgruder-pbr` |
| `f9b28977bb` | Light gray site concrete | 1024x1024 | 39.0 | base | no | 1 | 13 | 13 | yes | `ponce-trial/ponce-trail` |
| `c804643772` | Trail_Angier_Bank | 512x512 | 38.8 | base | yes | 4 | 4 | 4 | yes | `eastside-zone-2/legacy-angier`, `eastside-zone-2/legacy-common-ground`, `eastside-zone-2/legacy-factory`, `eastside-zone-2/legacy-junction` |
| `24f17ecb8f` | Trail_Highland meadow floor PBR | 512x512 | 37.0 | base | no | 1 | 1 | 1 | yes | `highland-steel/highland-steel-pbr` |
| `189983ef96` | Trail_Z7 packed aggregate | 512x512 | 36.4 | base | no | 1 | 1 | 1 | yes | `zone7/irwin-krog` |
| `931d48a9f9` | Trail_McGruder packed trail shoulders PBR | 512x512 | 36.3 | base | no | 1 | 1 | 1 | yes | `mcgruder/mcgruder-pbr` |
| `49e1cdc6a4` | Trail_Zone5 aggregate shoulder, Trail_Zone6 aggregate shoulder | 512x512 | 34.1 | base | yes | 2 | 2 | 2 | yes | `eastside-zone-5/dobbs`, `eastside-zone-6/inman-village` |
| `5075d25454` | Trail_Zone6 Ladybird patio gravel | 512x512 | 33.5 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/ladybird-grove` |
| `6f05674b44` | normal | 512x512 | 30.9 | normal | yes | 5 | 12 | 12 | yes | `eastside-zone-2/east`, `eastside-zone-5/dobbs`, `eastside-zone-6/inman-village`, `eastside-zone-6/ladybird-grove`, `eastside-zone-6/mariposa` |
| `3fa353a9aa` | Ladybird stained timber fence PBR | 512x512 | 30.9 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/ladybird-grove` |
| `3d7e1ffc1c` | Trail_Painted aggregate shoulder PBR | 512x512 | 30.9 | base | no | 1 | 1 | 1 | yes | `painted-park/painted-park-pbr` |
| `e96cb265cf` | Trail_Bernina granite aggregate PBR | 512x512 | 30.7 | base | no | 1 | 1 | 1 | yes | `eastside-zone4/bernina-south` |
| `31b94e80fd` | normal | 512x512 | 29.8 | normal | yes | 12 | 21 | 21 | yes | `eastside-zone-2/east`, `eastside-zone-2/west`, `eastside-zone-5/dobbs`, `eastside-zone-5/west-blocks`, `eastside-zone-6/inman-village`, `eastside-zone-6/ladybird-grove`, `eastside-zone-6/lake-avenue-east`, `eastside-zone-6/lake-avenue-mid`, `eastside-zone4/highland-landings`, `eastside-zone4/south-trail`, `zone7/east-sidewalks`, `zone7/west-sidewalks` |
| `a1123d9091` | Trail_Highland fine aggregate PBR | 512x512 | 29.6 | base | no | 1 | 1 | 1 | yes | `eastside-zone4/highland-current` |
| `8fd4cc1031` | normal | 512x512 | 29.5 | normal | no | 1 | 5 | 5 | yes | `eastside-zone-6/mariposa` |
| `5cf01fea09` | Trail_Angier_Porous_Shoulder | 512x512 | 29.3 | base | yes | 4 | 4 | 4 | yes | `eastside-zone-2/legacy-angier`, `eastside-zone-2/legacy-common-ground`, `eastside-zone-2/legacy-factory`, `eastside-zone-2/legacy-junction` |
| `4de086e41f` | Trail_Highland gravel shoulder PBR | 512x512 | 29.0 | base | no | 1 | 1 | 1 | yes | `highland-steel/highland-steel-pbr` |
| `3e1578c4a3` | normal | 512x512 | 28.6 | normal | no | 1 | 4 | 4 | yes | `ponce-trial/ponce-trail` |
| `6b5ae60cca` | normal, normal.001 | 512x512 | 28.2 | normal | yes | 6 | 9 | 9 | yes | `eastside-zone-2/legacy-angier`, `eastside-zone-2/legacy-factory`, `eastside-zone-2/park`, `highland-steel/highland-steel-pbr`, `mcgruder/mcgruder-pbr`, `painted-park/painted-park-pbr` |
| `4db119d86e` | Trail_Zone6 Ladybird weathered deck | 512x512 | 28.2 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/ladybird-grove` |
| `0dd78c4235` | Trail_South aggregate shoulder PBR | 512x512 | 27.8 | base | no | 1 | 1 | 1 | yes | `freedom-south/freedom-south-pbr` |
| `217e3506b9` | Trail_Zone4 aggregate | 512x512 | 27.6 | base | no | 1 | 1 | 1 | yes | `eastside-zone4/south-trail` |
| `6efd982105` | normal, normal.001 | 512x512 | 27.5 | normal | yes | 13 | 40 | 41 | yes | `eastside-zone-2/gateway`, `eastside-zone-2/legacy-angier`, `eastside-zone-2/legacy-common-ground`, `eastside-zone-2/legacy-factory`, `eastside-zone-2/legacy-junction`, `eastside-zone-2/park`, `eastside-zone3/skatepark`, `eastside-zone3/south-join`, `eastside-zone4/bernina-south`, `freedom-south/freedom-south-pbr`, `highland-steel/highland-steel-pbr`, `mcgruder/mcgruder-pbr`, `painted-park/painted-park-pbr` |
| `49bf68c8e1` | normal | 512x512 | 27.3 | normal | yes | 3 | 4 | 4 | yes | `eastside-zone4/highland-current`, `ponce-trial/ralph-mcgill/ralph-mcgill-bridge`, `zone7/irwin-krog` |
| `c0a1f6cfa9` | Trail_Zone3 aggregate | 512x512 | 26.8 | base | yes | 3 | 3 | 3 | yes | `eastside-zone3/corridor`, `eastside-zone3/skatepark`, `eastside-zone3/south-join` |
| `fb343643d4` | normal | 512x512 | 26.4 | normal | no | 1 | 2 | 2 | yes | `eastside-zone3/corridor` |
| `a201e17112` | normal | 512x512 | 26.3 | normal | yes | 2 | 10 | 10 | yes | `eastside-zone4/highland-current`, `zone7/irwin-krog` |
| `e834c8e1d7` | Painted Park dark slate PBR | 512x512 | 24.5 | base | no | 1 | 1 | 1 | yes | `painted-park/painted-park-pbr` |
| `78e5cf4b52` | Ladybird weathered picnic wood PBR | 512x512 | 24.0 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/ladybird-grove` |
| `bb9fc47d46` | Cotton Docks stone loading platform PBR | 512x512 | 20.8 | base | no | 1 | 1 | 1 | yes | `mcgruder/mcgruder-pbr` |
| `d407fd3194` | Trail_Clear Creek wet slate gravel | 512x512 | 18.9 | base | no | 1 | 1 | 1 | yes | `eastside-zone-2/park` |
| `06e423e744` | Clear Creek muted granite coping | 512x512 | 18.6 | base | no | 1 | 1 | 1 | yes | `eastside-zone-2/park` |
| `dea968a74e` | Cotton Docks stone loading platform PBR | 512x512 | 18.0 | base | no | 1 | 1 | 1 | yes | `eastside-zone-5/dobbs` |
| `8099f0ab4f` | Cotton Docks pale warehouse roof PBR | 512x512 | 17.6 | base | no | 1 | 1 | 1 | yes | `mcgruder/mcgruder-pbr` |
| `32c78d6f8e` | normal | 512x512 | 17.6 | normal | yes | 4 | 7 | 7 | yes | `eastside-zone-5/dobbs`, `eastside-zone-6/inman-village`, `eastside-zone-6/ladybird-grove`, `eastside-zone4/south-trail` |
| `e4c069b7c2` | Highland dark concrete parapet PBR | 512x512 | 17.4 | base | no | 1 | 1 | 1 | yes | `eastside-zone4/highland-current` |
| `d4c5c7423f` | Highland weathered cast concrete PBR | 512x512 | 16.7 | base | no | 1 | 1 | 1 | yes | `eastside-zone4/highland-current` |
| `46ccf09f1d` | Bicycle Barn painted olive siding PBR | 512x512 | 16.2 | base | no | 1 | 1 | 1 | yes | `mcgruder/mcgruder-pbr` |
| `085d77c89a` | Cotton Docks concrete platform cap PBR | 512x512 | 15.7 | base | no | 1 | 1 | 1 | yes | `mcgruder/mcgruder-pbr` |
| `547f398fe3` | 130 Krog pale coated roof PBR | 512x512 | 15.6 | base | no | 1 | 1 | 1 | yes | `mcgruder/mcgruder-pbr` |
| `69b5017c16` | Cotton Docks pale warehouse roof PBR | 512x512 | 15.5 | base | no | 1 | 1 | 1 | yes | `eastside-zone-5/dobbs` |
| `d741351920` | normal, normal.002, normal.003 | 512x512 | 15.5 | normal | yes | 11 | 13 | 13 | yes | `eastside-zone-2/legacy-angier`, `eastside-zone-2/legacy-common-ground`, `eastside-zone-2/legacy-factory`, `eastside-zone-2/legacy-junction`, `eastside-zone3/skatepark`, `eastside-zone3/south-join`, `eastside-zone4/bernina-south`, `freedom-south/freedom-south-pbr`, `highland-steel/highland-steel-pbr`, `mcgruder/mcgruder-pbr`, `painted-park/painted-park-pbr` |
| `fc84406193` | normal | 512x512 | 14.9 | normal | no | 1 | 1 | 1 | yes | `eastside-zone3/corridor` |
| `244af4429f` | Trail_Z7 crossing table | 512x512 | 14.8 | base | no | 1 | 1 | 1 | yes | `zone7/irwin-krog` |
| `602929cec8` | normal | 512x512 | 14.4 | normal | yes | 2 | 2 | 2 | yes | `eastside-zone4/highland-current`, `zone7/irwin-krog` |
| `6fd0ff930f` | Bicycle Barn concrete footing PBR | 512x512 | 14.2 | base | no | 1 | 1 | 1 | yes | `mcgruder/mcgruder-pbr` |
| `77dbcaab4c` | Trail_Angier_Concrete | 512x512 | 14.1 | base | yes | 4 | 4 | 4 | yes | `eastside-zone-2/legacy-angier`, `eastside-zone-2/legacy-common-ground`, `eastside-zone-2/legacy-factory`, `eastside-zone-2/legacy-junction` |
| `4406b6d85d` | Trail_Z7 market and Stockyard hardscape | 512x512 | 14.0 | base | no | 1 | 1 | 1 | yes | `zone7/irwin-krog` |
| `5145b6eb2e` | Trail_Highland sidewalk concrete PBR | 512x512 | 13.9 | base | no | 1 | 1 | 1 | yes | `eastside-zone4/highland-current` |
| `aa97ac31f6` | rough | 512x512 | 13.5 | orm | yes | 4 | 7 | 7 | yes | `eastside-zone-5/dobbs`, `eastside-zone-6/inman-village`, `eastside-zone-6/ladybird-grove`, `eastside-zone4/south-trail` |
| `fe7455c92d` | Cotton Docks concrete platform cap PBR | 512x512 | 13.4 | base | no | 1 | 1 | 1 | yes | `eastside-zone-5/dobbs` |
| `d5e6b9b703` | Trail_Z7 McGruder concrete | 512x512 | 13.3 | base | no | 1 | 1 | 1 | yes | `zone7/irwin-krog` |
| `e6749baea6` | Common Ground concrete | 512x512 | 13.1 | base | no | 1 | 3 | 3 | yes | `eastside-zone-2/legacy-common-ground` |
| `f940902568` | Angier brewery street frontage, Angier office street frontage, Angier office street frontage.001 | 512x512 | 13.1 | base | no | 3 | 3 | 3 | yes | `eastside-zone-2/gateway` |
| `eed7926497` | Montag concrete fence pads PBR | 512x512 | 13.0 | base | no | 1 | 1 | 1 | no | `eastside-zone-6/inman-village` |
| `afde5d2176` | Montag concrete fence pads PBR | 512x512 | 13.0 | base | no | 1 | 1 | 1 | no | `eastside-zone-6/mariposa` |
| `9e6b114570` | Zone7 cast stone | 512x512 | 12.9 | base | no | 1 | 1 | 1 | yes | `zone7/irwin-krog` |
| `4c3c5b96a7` | Trail_McGruder scored trail concrete PBR | 512x512 | 12.9 | base | no | 1 | 1 | 1 | yes | `mcgruder/mcgruder-pbr` |
| `5d5f2f5545` | Trail_Painted sidewalk and ramps PBR | 512x512 | 12.7 | base | no | 1 | 1 | 1 | yes | `painted-park/painted-park-pbr` |
| `991fa44ad7` | Trail_Zone6 warm courtyard walk | 512x512 | 12.5 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/inman-village` |
| `b8fc8d44b9` | Trail_McGruder sidewalk concrete PBR | 512x512 | 12.3 | base | no | 1 | 1 | 1 | yes | `mcgruder/mcgruder-pbr` |
| `59c967b163` | Trail_Montag sidewalk PBR | 512x512 | 12.2 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/mariposa` |
| `0006060c57` | Ladybird standing-seam roof PBR | 512x512 | 12.1 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/ladybird-grove` |
| `1d96367b35` | Zone7 pale rolled roofing | 512x512 | 12.0 | base | no | 1 | 1 | 1 | yes | `zone7/irwin-krog` |
| `c32016e4b6` | Junction concrete | 512x512 | 11.9 | base | no | 1 | 4 | 4 | yes | `eastside-zone-2/legacy-junction` |
| `6f4b9e9cf6` | Trail_Z7 east sidewalk, Trail_Z7 west sidewalk, Trail_Zone5 cast sidewalk, Trail_Zone5 cast sidewalk.001, Trail_Zone6 cast sidewalk, Trail_Zone6 cast sidewalk.001, Trail_Zone6 cast sidewalk.002 | 512x512 | 11.7 | base | yes | 7 | 7 | 7 | yes | `eastside-zone-5/dobbs`, `eastside-zone-5/west-blocks`, `eastside-zone-6/inman-village`, `eastside-zone-6/lake-avenue-east`, `eastside-zone-6/lake-avenue-mid`, `zone7/east-sidewalks`, `zone7/west-sidewalks` |
| `0eb3234087` | Trail_Z7 cast sidewalk | 512x512 | 11.6 | base | no | 1 | 1 | 1 | yes | `zone7/irwin-krog` |
| `cff004dcf8` | Factory and south warehouse concrete | 512x512 | 11.4 | base | no | 1 | 3 | 3 | yes | `eastside-zone-2/legacy-factory` |
| `74b10fd87d` | Highland Steel cast base PBR | 512x512 | 11.4 | base | no | 1 | 1 | 1 | yes | `highland-steel/highland-steel-pbr` |
| `2afb4fb090` | Park path concrete | 512x512 | 10.9 | base | yes | 3 | 3 | 3 | yes | `eastside-zone3/corridor`, `eastside-zone3/skatepark`, `eastside-zone3/south-join` |
| `33c11f857b` | Trail_Bernina scored concrete PBR, Trail_Highland scored concrete PBR, Trail_Painted scored concrete PBR, Trail_South scored concrete PBR | 512x512 | 10.6 | base | yes | 4 | 4 | 4 | yes | `eastside-zone4/bernina-south`, `freedom-south/freedom-south-pbr`, `highland-steel/highland-steel-pbr`, `painted-park/painted-park-pbr` |
| `641c21b97e` | Trail_Highland scored trail concrete PBR | 512x512 | 10.5 | base | no | 1 | 1 | 1 | yes | `eastside-zone4/highland-current` |
| `3050e54b59` | rough | 512x512 | 10.2 | orm | yes | 2 | 2 | 2 | yes | `eastside-zone4/highland-current`, `zone7/irwin-krog` |
| `46e3a6e18b` | rough | 512x512 | 10.2 | orm | yes | 8 | 10 | 10 | yes | `eastside-zone3/corridor`, `eastside-zone3/skatepark`, `eastside-zone3/south-join`, `eastside-zone4/bernina-south`, `freedom-south/freedom-south-pbr`, `highland-steel/highland-steel-pbr`, `mcgruder/mcgruder-pbr`, `painted-park/painted-park-pbr` |
| `17ab31368a` | Mariposa pool structure stucco PBR | 512x512 | 10.1 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/mariposa` |
| `e32b1bd7e5` | Trail_Zone5 Dobbs weathered concrete, Trail_Zone6 Inman weathered concrete | 512x512 | 9.4 | base | yes | 2 | 2 | 2 | yes | `eastside-zone-5/dobbs`, `eastside-zone-6/inman-village` |
| `861d20e624` | Trail_Zone3 brushed concrete | 512x512 | 9.1 | base | yes | 2 | 2 | 2 | yes | `eastside-zone3/corridor`, `eastside-zone3/south-join` |
| `332c01f836` | Trail_Zone4 brushed concrete | 512x512 | 9.1 | base | yes | 2 | 2 | 2 | yes | `eastside-zone4/highland-landings`, `eastside-zone4/south-trail` |
| `7e5004ca63` | Inman Curve flat white roof PBR | 512x512 | 9.0 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/inman-village` |
| `7c5d610344` | Angier architectural cast concrete | 512x512 | 8.4 | base | yes | 2 | 2 | 2 | yes | `eastside-zone-2/gateway`, `eastside-zone-2/park` |
| `d12d3dbb69` | Ladybird brick foundation PBR | 512x512 | 7.8 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/ladybird-grove` |
| `1d51050498` | Mariposa sand stucco PBR | 512x512 | 7.6 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/mariposa` |
| `59a5991a02` | Mariposa upper trim PBR | 512x512 | 7.4 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/mariposa` |
| `70c3483518` | Trail_Zone1 pale brushed concrete | 512x512 | 7.2 | base | yes | 2 | 2 | 2 | yes | `eastside-zone-1/north-approaches`, `eastside-zone-1/ponce-approaches` |
| `5e0d314f05` | Angier facade concrete | 512x512 | 7.2 | base | no | 1 | 4 | 4 | yes | `eastside-zone-2/legacy-angier` |
| `e07e1c72a8` | Cotton Docks brick piers PBR | 512x512 | 7.2 | base | no | 1 | 1 | 1 | yes | `eastside-zone-5/dobbs` |
| `a322f774b8` | 725 Ponce street-facing cast-in-place concrete | 512x512 | 6.9 | base | no | 1 | 1 | 1 | yes | `eastside-zone-1/north-approaches` |
| `5a1a20410f` | Trail_Angier brushed pale concrete | 512x512 | 6.9 | base | yes | 2 | 2 | 2 | yes | `eastside-zone-2/gateway`, `eastside-zone-2/park` |
| `b2bc7f0913` | Trail_Painted street asphalt PBR | 512x512 | 6.7 | base | no | 1 | 1 | 1 | yes | `painted-park/painted-park-pbr` |
| `2be920c84f` | Cotton Docks warm red common brick PBR | 512x512 | 6.7 | base | no | 1 | 1 | 1 | yes | `eastside-zone-5/dobbs` |
| `4783c1f77b` | Inman village red brick PBR | 512x512 | 6.7 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/inman-village` |
| `c0b3c7933b` | Park_Deck cast concrete | 512x512 | 6.7 | base | no | 1 | 1 | 2 | yes | `eastside-zone3/skatepark` |
| `f4004e18cf` | Zone7 Stockyard red brick | 512x512 | 6.6 | base | no | 1 | 1 | 1 | yes | `zone7/irwin-krog` |
| `02f046ce03` | Cotton Docks warm red common brick PBR | 512x512 | 6.5 | base | no | 1 | 1 | 1 | yes | `mcgruder/mcgruder-pbr` |
| `4c37825c99` | Trail_Clear Creek warm clay unit pavers | 512x512 | 6.5 | base | no | 1 | 1 | 1 | yes | `eastside-zone-2/park` |
| `5d0f85a92e` | 130 Krog warm brick PBR | 512x512 | 6.5 | base | no | 1 | 1 | 1 | yes | `mcgruder/mcgruder-pbr` |
| `65c1d92eca` | Mariposa base brick PBR | 512x512 | 6.5 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/mariposa` |
| `f7d796525a` | Angier architectural cast concrete | 512x512 | 6.5 | base | no | 1 | 1 | 1 | yes | `eastside-zone-2/east` |
| `5f0687f785` | Inman Curve mottled pale brick PBR | 512x512 | 6.4 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/inman-village` |
| `317ed38c8b` | Trail_Angier brushed pale concrete | 512x512 | 6.3 | base | yes | 2 | 2 | 2 | yes | `eastside-zone-2/east`, `eastside-zone-2/west` |
| `5f800ec0c7` | Inman village buff brick PBR | 512x512 | 6.2 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/inman-village` |
| `f0f0060bee` | Trail_Painted unmarked service pavement PBR | 512x512 | 6.2 | base | no | 1 | 1 | 1 | yes | `painted-park/painted-park-pbr` |
| `888f452067` | Trail_McGruder mottled parking asphalt PBR | 512x512 | 6.1 | base | no | 1 | 1 | 1 | yes | `mcgruder/mcgruder-pbr` |
| `de264859b2` | Zone7 common red brick | 512x512 | 6.1 | base | no | 1 | 1 | 1 | yes | `zone7/irwin-krog` |
| `5f0362d4ae` | Inman Curve warm red brick detail PBR | 512x512 | 6.0 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/inman-village` |
| `b176300196` | Inman village foundation masonry PBR | 512x512 | 6.0 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/inman-village` |
| `9a69a0d70b` | Cotton Docks brick piers PBR | 512x512 | 6.0 | base | no | 1 | 1 | 1 | yes | `mcgruder/mcgruder-pbr` |
| `bd27e31c3f` | Ladybird painted industrial brick PBR | 512x512 | 5.9 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/ladybird-grove` |
| `fb86ff946e` | Angier factory street frontage | 512x512 | 5.6 | base | no | 1 | 1 | 1 | yes | `eastside-zone-2/east` |
| `5746662192` | Ford Factory red brick | 512x512 | 5.3 | base | no | 1 | 1 | 1 | yes | `ponce-trial/ponce-trail` |
| `ab5409e236` | 130 Krog painted masonry PBR | 512x512 | 5.2 | base | no | 1 | 1 | 1 | yes | `mcgruder/mcgruder-pbr` |
| `2063890e3a` | Highland Steel terracotta brick PBR | 512x512 | 5.2 | base | no | 1 | 1 | 1 | yes | `highland-steel/highland-steel-pbr` |
| `b908db5a29` | Trail_Highland roadway asphalt PBR | 512x512 | 5.2 | base | no | 1 | 1 | 1 | yes | `eastside-zone4/highland-current` |
| `40334518d8` | Painted Park masonry PBR | 512x512 | 5.1 | base | no | 1 | 1 | 1 | yes | `painted-park/painted-park-pbr` |
| `9450fb3c8e` | Mariposa fired red brick PBR | 512x512 | 4.5 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/mariposa` |
| `ff923e537f` | Telephone Factory buff brick | 512x512 | 4.5 | base | no | 1 | 1 | 1 | yes | `eastside-zone-2/legacy-factory` |
| `1709187388` | Trail_Zone5 neutral asphalt, Trail_Zone5 neutral asphalt.001, Trail_Zone6 neutral asphalt, Trail_Zone6 neutral asphalt.001, Trail_Zone6 neutral asphalt.002 | 512x512 | 4.5 | base | yes | 5 | 5 | 5 | yes | `eastside-zone-5/dobbs`, `eastside-zone-5/west-blocks`, `eastside-zone-6/inman-village`, `eastside-zone-6/lake-avenue-east`, `eastside-zone-6/lake-avenue-mid` |
| `547eb56a92` | Highland rusticated abutments PBR | 512x512 | 4.4 | base | no | 1 | 1 | 1 | yes | `eastside-zone4/highland-current` |
| `618173f011` | Ponce rose brick | 512x512 | 4.4 | base | no | 1 | 1 | 1 | yes | `ponce-trial/ponce-trail` |
| `1f29009dc6` | Trail_Montag unmarked asphalt PBR | 512x512 | 4.3 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/mariposa` |
| `7d724defbf` | Ralph McGill buff brick | 512x512 | 3.6 | base | no | 1 | 1 | 1 | yes | `ponce-trial/ralph-mcgill/ralph-mcgill-bridge` |
| `e14a34d74a` | Trail_Zone4 Stone Mountain asphalt | 512x512 | 3.1 | base | no | 1 | 1 | 1 | yes | `eastside-zone4/freedom-west` |
| `cf865c1490` | Trail_Zone4 Highland asphalt | 512x512 | 2.7 | base | no | 1 | 1 | 1 | yes | `eastside-zone4/highland-landings` |
| `c005a9c19d` | 755 North warm brick | 512x512 | 2.6 | base | no | 1 | 1 | 1 | yes | `ponce-trial/ponce-trail` |
| `7eebb0390f` | 755 North warm brick | 512x512 | 2.6 | base | no | 1 | 1 | 1 | yes | `eastside-zone-2/legacy-angier` |
| `700ffb2869` | normal | 512x512 | 2.1 | normal | no | 1 | 2 | 2 | yes | `eastside-zone-6/mariposa` |
| `ee29e14298` | normal | 512x512 | 2.1 | normal | yes | 7 | 8 | 8 | yes | `eastside-zone-5/dobbs`, `eastside-zone-5/west-blocks`, `eastside-zone-6/inman-village`, `eastside-zone-6/lake-avenue-east`, `eastside-zone-6/lake-avenue-mid`, `eastside-zone4/freedom-west`, `eastside-zone4/highland-landings` |
| `17ba9ca4bf` | rough | 512x512 | 2.1 | orm | no | 1 | 2 | 2 | yes | `eastside-zone-6/mariposa` |
| `1ce196006d` | rough | 512x512 | 2.0 | orm | yes | 3 | 9 | 9 | yes | `eastside-zone-5/dobbs`, `eastside-zone-6/inman-village`, `eastside-zone-6/ladybird-grove` |
| `f12c2e1a05` | normal | 512x512 | 1.9 | normal | yes | 2 | 3 | 3 | yes | `mcgruder/mcgruder-pbr`, `painted-park/painted-park-pbr` |
| `a17e52a376` | Inman village flat roof PBR | 512x512 | 1.9 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/inman-village` |
| `48ffe655ab` | normal | 512x512 | 1.8 | normal | no | 1 | 1 | 1 | yes | `eastside-zone4/highland-current` |
| `04696100c6` | rough | 512x512 | 1.8 | orm | yes | 3 | 6 | 6 | yes | `highland-steel/highland-steel-pbr`, `mcgruder/mcgruder-pbr`, `painted-park/painted-park-pbr` |
| `52525b35e6` | rough | 512x512 | 1.8 | orm | yes | 2 | 3 | 3 | yes | `eastside-zone4/highland-current`, `zone7/irwin-krog` |
| `dd3c58dd2d` | Mariposa pool structure roof PBR | 512x512 | 1.8 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/mariposa` |
| `7e6ade35d5` | normal | 512x512 | 1.4 | normal | no | 1 | 1 | 1 | yes | `painted-park/painted-park-pbr` |
| `6ae48cab94` | normal | 512x512 | 1.4 | normal | no | 1 | 2 | 2 | yes | `eastside-zone-6/inman-village` |
| `b851c7cb56` | rough | 512x512 | 1.3 | orm | no | 1 | 1 | 1 | yes | `eastside-zone4/highland-current` |
| `66942f383e` | rough | 512x512 | 1.3 | orm | no | 1 | 2 | 2 | yes | `eastside-zone-6/inman-village` |
| `5b037f22ac` | rough | 512x512 | 1.3 | orm | yes | 8 | 20 | 21 | yes | `eastside-zone3/corridor`, `eastside-zone3/skatepark`, `eastside-zone3/south-join`, `eastside-zone4/bernina-south`, `freedom-south/freedom-south-pbr`, `highland-steel/highland-steel-pbr`, `mcgruder/mcgruder-pbr`, `painted-park/painted-park-pbr` |
| `61b91b0451` | rough | 512x512 | 1.3 | orm | no | 1 | 1 | 1 | yes | `eastside-zone-6/mariposa` |
| `5297a1657b` | rough | 512x512 | 1.2 | orm | yes | 2 | 10 | 10 | yes | `eastside-zone4/highland-current`, `zone7/irwin-krog` |
| `75f6576cd7` | rough | 512x512 | 1.2 | orm | yes | 4 | 5 | 5 | yes | `eastside-zone4/bernina-south`, `freedom-south/freedom-south-pbr`, `highland-steel/highland-steel-pbr`, `painted-park/painted-park-pbr` |
| `64f7543cc7` | rough | 512x512 | 1.2 | orm | no | 1 | 1 | 1 | yes | `painted-park/painted-park-pbr` |
| `81009a3144` | rough | 512x512 | 1.2 | orm | no | 1 | 5 | 5 | yes | `eastside-zone-6/mariposa` |
| `75efff277b` | rough | 512x512 | 1.1 | orm | yes | 10 | 18 | 18 | yes | `eastside-zone-5/dobbs`, `eastside-zone-5/west-blocks`, `eastside-zone-6/inman-village`, `eastside-zone-6/ladybird-grove`, `eastside-zone-6/lake-avenue-east`, `eastside-zone-6/lake-avenue-mid`, `eastside-zone4/highland-landings`, `eastside-zone4/south-trail`, `zone7/east-sidewalks`, `zone7/west-sidewalks` |
| `72554855b9` | Ford Factory south return | 512x512 | 0.9 | base | no | 1 | 1 | 1 | yes | `ponce-trial/ponce-trail` |
| `eb9951bc36` | Painted Park limestone PBR | 512x512 | 0.8 | base | no | 1 | 1 | 1 | yes | `painted-park/painted-park-pbr` |
| `6d5c82509f` | Inman village light stone PBR | 512x512 | 0.8 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/inman-village` |
| `f41e1f605d` | Inman Curve limestone surrounds PBR | 512x512 | 0.8 | base | no | 1 | 1 | 1 | yes | `eastside-zone-6/inman-village` |
| `9061f21bfa` | Clear Creek tileable ripple normal | 96x96 | 0.7 | normal | no | 1 | 1 | 1 | yes | `eastside-zone-2/park` |
| `0bcb2ae687` | rough | 512x512 | 0.7 | orm | yes | 2 | 3 | 3 | yes | `mcgruder/mcgruder-pbr`, `painted-park/painted-park-pbr` |
| `a86d7e3b22` | rough | 512x512 | 0.7 | orm | no | 1 | 1 | 1 | yes | `eastside-zone4/highland-current` |
| `422ba7a5ef` | rough | 512x512 | 0.6 | orm | yes | 8 | 10 | 10 | yes | `eastside-zone-5/dobbs`, `eastside-zone-5/west-blocks`, `eastside-zone-6/inman-village`, `eastside-zone-6/lake-avenue-east`, `eastside-zone-6/lake-avenue-mid`, `eastside-zone-6/mariposa`, `eastside-zone4/freedom-west`, `eastside-zone4/highland-landings` |

## Surfaces with more than one bake

One material name, one role and one size, but other bytes. #620 shares only equal bytes.

| Material | Role | Size | Variants | Not shared | KB (all variants) | Packages |
|---|---|---|---:|---:|---:|---:|
| Montag concrete fence pads PBR | normal | 512x512 | 2 | 1 | 59.3 | 2 |
| Cotton Docks brick piers PBR | normal | 512x512 | 2 | 0 | 59.1 | 2 |
| Cotton Docks warm red common brick PBR | normal | 512x512 | 2 | 0 | 59.1 | 2 |
| Angier architectural cast concrete | normal | 512x512 | 2 | 0 | 57.2 | 3 |
| Cotton Docks concrete platform cap PBR | normal | 512x512 | 2 | 0 | 57.2 | 2 |
| Cotton Docks pale warehouse roof PBR | normal | 512x512 | 2 | 0 | 57.2 | 2 |
| Cotton Docks stone loading platform PBR | normal | 512x512 | 2 | 0 | 57.2 | 2 |
| Trail_Angier brushed pale concrete | normal | 512x512 | 2 | 0 | 57.2 | 4 |
| 755 North warm brick | normal | 512x512 | 2 | 1 | 56.8 | 2 |
| Park path concrete | normal | 512x512 | 2 | 1 | 53.9 | 3 |
| Trail_Zone3 brushed concrete | normal | 512x512 | 2 | 1 | 53.9 | 2 |
| Cotton Docks stone loading platform PBR | base | 512x512 | 2 | 2 | 38.8 | 2 |
| Cotton Docks pale warehouse roof PBR | base | 512x512 | 2 | 2 | 33.1 | 2 |
| Trail_Zone3 aggregate | normal | 512x512 | 2 | 1 | 30.4 | 3 |
| Cotton Docks concrete platform cap PBR | base | 512x512 | 2 | 2 | 29.1 | 2 |
| Montag concrete fence pads PBR | base | 512x512 | 2 | 2 | 26.0 | 2 |
| Angier architectural cast concrete | base | 512x512 | 2 | 1 | 14.9 | 3 |
| Cotton Docks warm red common brick PBR | base | 512x512 | 2 | 2 | 13.3 | 2 |
| Trail_Angier brushed pale concrete | base | 512x512 | 2 | 0 | 13.2 | 4 |
| Cotton Docks brick piers PBR | base | 512x512 | 2 | 2 | 13.2 | 2 |
| 755 North warm brick | base | 512x512 | 2 | 2 | 5.2 | 2 |
| Cotton Docks brick piers PBR | orm | 512x512 | 2 | 0 | 3.8 | 2 |
| Cotton Docks warm red common brick PBR | orm | 512x512 | 2 | 0 | 3.8 | 2 |
| Cotton Docks concrete platform cap PBR | orm | 512x512 | 2 | 0 | 2.4 | 2 |
| Cotton Docks pale warehouse roof PBR | orm | 512x512 | 2 | 0 | 2.4 | 2 |
| Cotton Docks stone loading platform PBR | orm | 512x512 | 2 | 0 | 2.4 | 2 |
| Montag concrete fence pads PBR | orm | 512x512 | 2 | 1 | 2.3 | 2 |
