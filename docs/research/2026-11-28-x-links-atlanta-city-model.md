# Research: 7 links on city models, and a plan for an Atlanta model

- Date: 2026-11-28
- Asked by: William
- Method:
  - Claude read the 5 X posts through the public fxtwitter API.
  - Claude sampled 4 post videos as frame grids with ffmpeg.
  - Claude read the 2 GitHub repos through `gh api`: READMEs, licenses, docs, and building files.
  - Claude ran 2 web searches for Atlanta data sources.
- Not done: Claude did not run Earth Online, MapAnything, or the NYC game. Claude did not open the Fulton County parcel field list.

## Correction (2026-11-28)

Claude compared the first text with `feat/realistic-nia-wheels`, which was 820 commits behind `main`. `main` already had part of the plan. The text below has these corrections:

- LiDAR heights are done on `main` (`docs/research/2026-11-27-lidar-heights-spike.md`). Issue #434 is a duplicate of that work.
- `docs/research/2026-11-28-fulton-parcel-data.md` and the closed issue #406 cover the Fulton County parcels.
- MapAnything does not require CUDA. Its README example uses the CPU when CUDA is not available. Nobody tested the speed.
- The video grids cover approximately the first 24 s of each video. Nobody sampled the unity3dvfx video. One of the 4 videos is in a quoted post.
- Nobody saw police content in Earth Online.
- Some Earth Online statements are inferences from the docs and one building: the height source order, and that an agent writes the building files.

## Summary

| # | Link | What it is | Verdict |
|---|---|---|---|
| 1 | duolahypercho/earthonline | The San Francisco recreation: a Rust/wgpu open-world city from open data | **Copy the method.** Copy no code |
| 2 | facebookresearch/map-anything | Meta research model: photos to a metric 3D point cloud and camera poses | Watch. Possible landmark tool |
| 3 | isaacbratzel post | Gameable: a photo to a gaussian-splat character in a World Labs splat scene | Skip |
| 4 | mindblown_ai post | Teleoperator mod for New York City: OSM + AI models, 1,000 players | Already covered |
| 5 | unity3dvfx post | An Unreal Blueprint asset for anime impact frames | Skip |
| 6 | nokonoko_1203 post | Kyoto aerial video: PLATEAU 3D city → Blender → image AI → video AI → ffmpeg | **Spike for a trailer**, not for the game |
| 7 | gauravxupta post | Quotes a "digital twin" dashboard preview (a mine site with risk panels) | Skip |

Main result: our pipeline already has the same architecture as Earth Online. We bake OSM, Overture heights, USGS 3DEP, and City of Atlanta GIS into `levels/*/level.json`. Earth Online is ahead in 3 areas: per-building specs, measured roof colors, and provenance per data file. See "Plan for Atlanta".

## 1. Earth Online (the San Francisco recreation)

- Source: https://github.com/duolahypercho/earthonline. Created 2026-11-18. About 1,040 commits. 13 stars.
- License: FSL-1.1-ALv2. It forbids a "competing use", that is, a commercial product with "substantially similar functionality". An open-world city game can be a competing use. **Copy no code.** Copy only the method. Earlier versions were MIT, but do not depend on that.
- Status: the README says "Early and in active development". Its own visual gate verdict is **REJECT**: "procedural city prototype quality, not AAA-level realism".

### Data sources (San Francisco)

| Layer | Source | License |
|---|---|---|
| Streets, footprints, parks, names | OpenStreetMap (Geofabrik extract, not Overpass) | ODbL 1.0 |
| Footprints with LiDAR heights, shoreline, signals, street trees | DataSF | PDDL 1.0 |
| Storeys, year built, use | SF assessor roll | PDDL 1.0 |
| Terrain | USGS 3DEP | Public domain |
| Land cover | ESA WorldCover 2021 | CC BY 4.0 |
| Roof colors, ground green | Measured from USDA NAIP aerial images. The images do not ship | Public domain |
| Street dimensions | California MUTCD, Caltrans, and SF standards, cited per value | Public documents |

### Methods that apply to us

1. **Per-building spec and style files.** `artifacts/buildings/<id>/` holds 345 buildings. Each has:
   - `spec.json`: the footprint, the height source, storeys, floor heights, year built, use, and the role of each edge (street, party, rear).
   - `style.json`: wall material and tint, window size, cornice, storefront layout, fire escape, and notes for each review round.
   - `hand.py` (89 of 345): a short script with a kit API, for example `kit.box(...)` for lintels and `kit.gable(...)` for a pediment.
   An agent writes these files from street photos. A kit builds the mesh. This is a scale-up of our open issue #318 (facade rule file).
2. **Measured heights.** They use the LiDAR median height per footprint, then the assessor storeys, then an archetype default. Each building records its height source.
3. **Measured roof colors.** A tool reads NAIP tiles and measures one roof color per footprint. It refuses tiles that sit more than 4 m (13 ft) off the footprints. Roofs are most of the view from above.
4. **Street standards table.** Every lane, sidewalk, and marking value comes from a cited table, never from a literal in the code.
5. **Provenance per file.** Each data file has a `*.NOTICE.txt` with the source, the retrieval date, the digest, and the license. The in-game credits come from that metadata.
6. **Stable seeds.** Procedural details use the source ID as the seed, so a rebuild does not move the props.
7. **Tiles.** 128 m (420 ft) tiles for streets, buildings, and collision. 256 m (840 ft) tiles for terrain. Positions are relative to each tile origin.
8. **No Google data.** Their policy forbids Google Maps, Earth, and Street View in the pipeline. This matches our decision on Google 3D Tiles (`docs/research/2026-11-02-stage-accuracy-and-characters.md`).

### Not for us

- Rust and wgpu. We stay on Three.js and Vite.
- Traffic simulation as a danger. Our political rules forbid traffic danger.
- The "AAA realism" target. Our style is cel-shaded.

## 2. MapAnything (Meta and CMU)

- Source: https://github.com/facebookresearch/map-anything. Code license Apache-2.0. About 4.0k stars.
- It takes 1 to about 2,000 photos and gives metric depth, camera poses, and 3D points. It exports COLMAP and feeds gaussian splats.
- The README names a separate Apache-2.0 model, `facebook/map-anything-apache`. The license of the default model `facebook/map-anything` was not verified. Use only the Apache model.
- A GPU is preferred. The README example can also use the CPU. Nobody tested it on a Mac.
- Use for Skate ATL: a landmark tool. Take our own photos of a landmark, for example the Krog Street Tunnel. Get metric proportions. Then model a clean, cel-shaded version by hand. The point cloud is a reference, not a game mesh. Photogrammetry surfaces are too rough for a skater.

## 6. PLATEAU Kyoto video (nokonoko_1203)

- The pipeline: PLATEAU LOD3 buildings with photo textures → PLATEAU GIS Converter to glTF → Blender render → image AI ("keep the layout, make it look like drone video") → video AI clips (about 10 s each) → ffmpeg to 30 s.
- The layout stays true to the map. Only the surface changes.
- Atlanta has no PLATEAU equivalent. Our own baked level can replace step 1.
- Use: an aerial trailer of the BeltLine for the City pitch. This tool is connected in this workspace: the Higgsfield MCP (image and video generation). It is not game content. Each output needs a `provenance.json`. The political rules still apply to every frame.
- Cost: the author warns that many video generations cost a lot.

## 3, 4, 5, 7: Skip

- **3 (Gameable).** Photo to splat character in a World Labs splat scene, in the browser. The demo character is a police officer. Splats do not fit our cel-shaded style. The local research of 2026-11-27 (not committed) already gave this tool "Skip. Watch".
- **4 (Teleoperator NYC).** The same engine as the Teleoperator SF game (local research of 2026-11-04, not committed). The frames show extruded boxes with window textures. Nothing new.
- **5 (impact frames).** An Unreal asset. Our camera effects (#253) already have the flash and zoom punch.
- **7 (digital twin).** A dashboard UI over a 3D terrain of a mine site. No city, no code.

## Plan for Atlanta

The order is by value for the game. Each step uses open data and keeps our current architecture.

1. **LiDAR heights.** Done on `main`: `scripts/lidar-fetch.py`, `scripts/lidar-heights.py`, and `buildingHeight()` in `scripts/build-block.mjs`. The Eastside level on `main` has 681 `lidar` and 26 `lidar-capped` heights, and 87 defaults. Do not build this step again. The spike measured 724 of 1,042 buildings, and its points cannot give a height to all of the others. Only these gaps remain:
   - Ponce City Market: one box cannot show the main mass and the tower. Use the roof points for building parts.
   - The Kroger override at 725 Ponce: 7 m (23 ft), but the LiDAR measures 11.2 m (37 ft). Review it.
   - The buildings from after 2018 have no valid LiDAR. Overture can also predate them, so each low height needs a `heights.json` override with a source.
   - Keep the canopy safeguards: single-return class 6 points only, and the `OVERTURE_CAP` type cap.
   - Keep the date safeguard: a building with a year built after `LIDAR_YEAR` (2018) skips the LiDAR. The `heights.json` overrides stay first.
2. **Per-building spec and style files.** Extend #318 to the Earth Online shape: a rule file for most buildings, plus a per-building `style.json` and a short kit script for the hero streets (Ponce, North Ave, Edgewood, Krog). Agents write them from our own photos or from cleared Wikimedia photos.
3. **Measured roof colors.** Measure one roof color per footprint from USDA NAIP for Georgia (public domain). Keep the images out of the repo. Ship only the color table.
4. **Fulton County data.** Already covered on `main` (#406, closed). See `docs/research/2026-11-28-fulton-parcel-data.md`. The approved source is Structure Footprints. `scripts/fulton-structures.mjs` fetches it, and it gives the land use, the year built, and the stories. Use this source for more county data. Do not use Tax Parcels: the owner excluded it (`docs/decisions.md`, 2026-11-28, #406), because it is CC BY-SA and `level.json` is ODbL. Consider it again only if the owner changes that decision.
5. **NOTICE files and credits.** Add a NOTICE file next to each file in `levels/*/raw/` and `data/`. Generate the credits screen from them.
6. **Street table.** Make a cited table for Atlanta street values (City of Atlanta and GDOT standards) before #319 (street cross-sections).
7. **Tiles for the whole city.** Only after M2. Use 128 m tiles when a second neighborhood joins the first.
8. **Trailer spike.** Render our Eastside level from above, then run the image-AI and video-AI steps for a 30 s pitch video.

## Not verified

- The license of the default MapAnything model.
- The NAIP year and resolution for Fulton County.
- Whether the FSL "competing use" clause applies to Skate ATL. We copy no code, so the risk is low.

## Sources

- https://github.com/duolahypercho/earthonline (README, `Docs/CITY_DATA_PIPELINE.md`, `Docs/VISUAL_QUALITY_GATE.md`, `artifacts/buildings/`)
- https://github.com/facebookresearch/map-anything
- https://gismaps.fultoncountyga.gov/arcgispub/rest/services/OpenData/Tax_Parcels/MapServer (cited in the first text, field list not opened; not an approved source, see plan step 4)
- https://www.fisheries.noaa.gov/inport/item/75831 (2018–2019 USGS Lidar DEM: GA Statewide)
- https://www.fisheries.noaa.gov/inport/item/70012 (2019–2020 USGS Lidar: Central Georgia)
- X posts: isaacbratzel 2126699990898921503, mindblown_ai 2126396189922742754, unity3dvfx 2126206036075806942, nokonoko_1203 2126521367264989557, gauravxupta 2126406639217692770

## Issues created (2026-11-28, milestone M2)

- #434: LiDAR heights (plan step 1). Duplicate: `main` already has this work.
- #435: Per-building style files and kit scripts (plan step 2, extends #318).
- #436: Measured roof colors from NAIP (plan step 3).
- #437: Trailer spike (plan step 8).
