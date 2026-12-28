# Made on the Eastside

[Play the 30-second aerial film](made-on-the-eastside.mp4) · [Camera coordinates and credit](provenance.json) · [Capture script](../../scripts/eastside-storyboard.mjs)

This silent City pitch study uses the playable Eastside level and the game's daylight renderer. Three camera moves follow the trail south. Each shot lasts ten seconds. No paid services or generative models were used. The estimated and actual external cost was $0.

| Shot | Opening | Midpoint | Last frame |
|---|---|---|---|
| 0–10 s · Ponce City Market | ![Approach](shot-1-0.jpg) | ![Tower](shot-1-5.jpg) | ![Roofline](shot-1-10.jpg) |
| 10–20 s · Telephone Factory Lofts | ![North approach](shot-2-0.jpg) | ![Window bays](shot-2-5.jpg) | ![Trail side](shot-2-10.jpg) |
| 20–30 s · Krog Street Market | ![Approach](shot-3-0.jpg) | ![Market front](shot-3-5.jpg) | ![Entrance](shot-3-10.jpg) |

## Review

The master contains 900 distinct 1920 × 1080 game frames at 30 fps. The camera follows a shallow arc, updating its position once per fixed step. Every camera position was checked during capture. Locations and geometry came directly from build `main-7-nH06Kx.js`. Only the camera and a fading location title vary by shot. Street and market placement use the existing game data, with all its approximations.

The video keeps the OSM credit visible. Cars, traffic and competing skaters were turned off. The film uses the game's murals and introduces no extra scenery. I reviewed the nine source frames and a decoded one-second contact sheet. The Ponce tower stays on its roof, the Telephone window bays track the factory's trail frontage and the Krog sign faces the camera on the final approach. The edge of the modeled city remains visible as haze beyond Ponce. The view is an illustration of the game.

All 900 encoded master frames were compared to the corresponding game screenshots. Structural similarity (SSIM) averaged 0.9831, with a minimum of 0.9761. The smaller 1280 × 720 copy here also has 900 unique frames. Against a scaled master, its mean SSIM was 0.9782 and its minimum was 0.9659. This checks encoding fidelity. It does not independently survey the city.

## Reproduce

The nine published JPEG hashes apply only to the original recording with `main-7-nH06Kx.js`. The source revision for that bundle was not recorded. Browser and GPU differences may also change pixels. The later review used `main-x8XqbTlJ.js` to check the camera path. It left the original images and film intact.

From the repository root, use `grep -o 'main-[[:alnum:]_-]*\.js' dist/index.html` to identify the local bundle. Use the archived build for a historical comparison. To test the same shots on current code run `npm run build` and retain the new bundle name with the results. Serve the chosen build on localhost. In a second terminal, use an empty directory for the master. This requires Playwright Chromium and FFmpeg with libx264. Set `CHROME` to use a local Chromium executable. The script uses Metal on macOS and enables SwiftShader fallback elsewhere. Software rendering may time out on these full-size shots. The opening shot waits for the trail and both approach models at Ponce.

```sh
node scripts/zones/serve-dist.mjs dist 5837
```

```sh
out="$(mktemp -d)"
STORYBOARD_OUT="$out" node scripts/eastside-storyboard.mjs --film
node scripts/eastside-preview.mjs "$out" "$out-preview"
```

Omit `--film` for a nine-image camera check and skip the preview command in that case. The second script needs the 1080p master and its capture record. The repository contains only the 720p delivery copy. With FFmpeg 9.0.1 the original master reproduced the committed copy byte for byte.

The new directory contains the nine source images, the 720p film and a combined provenance record. The top-level `video` and `checks` describe the master. Its filename is omitted from the delivery record because the master stays in the capture directory. `preview.video` and `preview.checks` describe the included film and compare every frame to a Lanczos reduction of its matching master frame. The script refuses an existing output directory.

Map data © OpenStreetMap contributors, ODbL. Heights from Overture Maps Foundation. [Source credits](../../docs/sources.md).

## Optional treatment estimate

On December 28, 2026, the Higgsfield price estimator quoted one credit per 16:9 image edit (Seedream 5.5) and 70 credits per ten-second 16:9 clip (Seedance 2.6). Six endpoint images and three clips would use an estimated **216 credits** for one pass. Each additional clip would add an estimated 70 credits at those rates.

This was a price check without media. The estimate excludes retries, upscaling and any change in price or model required for two reference frames. Confirm the actual configuration and total with the owner before uploading frames or spending credits. Compare the three shots to the nine views above before accepting any output. Reject changed landmarks, city layout or unsafe content. Keep attribution and a separate provenance record for each result.
