# MANIFEST: build films from one input (Kaiven, 2026-11-28)

Source: <https://x.com/Kaiven_official/status/2126678103913287963> (an X article).
Code: <https://github.com/Kaivenofficial/manifest>, MIT, 20 stars, created 2026-11-28.
Commit read: `f4ab8f3bbe038f7ddcd50bf8f47952eca7f25b67`.

## What it is

MANIFEST is a Claude Code skill. It turns one input (a map pin, a sketch, or a parts list) into a 24 s Blender Cycles film.
The parts land one by one with a counter. Then a "switch" turns the build on, and the camera goes inside.

- Before any geometry, the skill writes `plan.json`: 5 acts, the part groups, and the landing second of each part.
- The scene writes `manifest.json`. The HUD, the captions, the sound, and the checks all read that one file.
- `tools/manifest_check.py` grades the film before the render (14 rules, for example "no stretch over 3.0 s with nothing new").
- `tools/film_check.py` grades the mp4: dark share (luma under 16), blown share, jumps, duplicate frames, and loudness.
- HOMETOWN builds lower Manhattan from OpenStreetMap: 33,974 buildings, fetched layer by layer from Overpass.

It is an offline film tool. It is not a real-time engine, and it does not export to glTF or Three.js.

## Fit with Skate ATL

| Use | Value | Cost | Verdict |
|---|---|---|---|
| A launch film: "the Eastside Trail builds itself" | High for the City of Atlanta pitch | Blender 5.x and a GPU render; 1 to 2 days | Do it before the pitch |
| An in-game build-in when a level loads | Medium | Small: one vertex attribute and one uniform | Try it on Eastside |
| The method rules (below) | Medium | Very small | Copy now, as notes |
| Its OSM fetch for our levels | Low | | Skip: `scripts/build-block.mjs` already fetches OSM |

### 1. A launch film

Use the 5 acts on an Atlanta level:

1. INPUT: a phone with a pin on the Eastside Trail.
2. BUILD: the level buildings land on the map, with a counter. Use our level data, not a new OSM fetch.
3. SWITCH: dusk falls from Ponce City Market, and the windows and the murals light.
4. DIVE: the camera follows Nia down the trail.
5. PROOF: numbers from open data only, for example the trail length and the count of buildings.

The proof rule ("every number on screen is in the facts") matches our fact-card rule. Keep the OSM credit on screen.
Keep the political rules: no traffic danger in the dive. Murals, not graffiti.

### 2. An in-game build-in

The `Swarm` idea ports to Three.js with little code:

- Store one landing second per building as a vertex attribute on the merged mesh.
- Add one time uniform. The vertex shader scales each building from 15% to 100% as it lands.
- Use it once per level load, or when the player unlocks a neighborhood.

This keeps the draw calls at the current number. It costs one attribute (4 bytes per vertex).

### 3. Rules to copy now

- **Camera paths:** use a monotone cubic, not Catmull-Rom. Catmull-Rom overshoots its keys and put the HOMETOWN camera inside towers. Apply this to photo mode, replays, and any attract-mode camera.
- **Camera clearance:** cast rays from the camera along the whole path, and fail at a set gap. This fits the Autopilot gate.
- **Big parts grow in:** a part that appears at full size reads as a pop. Start it at 15% of its size.
- **Night windows:** light 27% to 40% of the windows, at an emission of 1.7 to 3.6. All windows lit reads as noise.
- **Emission ceiling:** above about 3.5, colors go white in AgX. Our looks use Neutral tone mapping (`src/render/look.js`). Measure the ceiling for Neutral before we use the number.
- **Two surfaces never share a height:** separate them by a small offset. This is the same fix as our z-fight work.
- **Film check metrics:** the dark share and the blown share are cheap. Add them to `scripts/scorecard-inspect.mjs`.
- **Overpass:** one big query returns 504. Fetch by layer.

## Risks

- The repo is 2 weeks old, with 1 author and 20 stars. Read each script before you run it.
- Blender 5.x is necessary. Our Blender MCP work uses the user's Blender; check the version.
- Cycles film renders need a GPU. The repo offers Modal; that is a paid cloud service.

## Not verified

- I did not run the skill or render a frame.
- I did not check the claim that the 3 films pass 14 of 14 checks.

## Done on 2026-12-12

The in-game build-in is in (`src/render/build-in.js`). See `docs/decisions.md`, 2026-12-12, and `docs/art-loop/reports/2026-12-12-build-in/`.
