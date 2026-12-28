# Cycles bake timing on the cloud T4

Date 2026-12-13. Test revision `e556c717`. Blender 5.3.0, NVIDIA Tesla T4 with driver 580.196.07, and 8 CPU threads. Inputs were [Lake Avenue East](../../../assets/landmarks/eastside-zone-6/lake-avenue-east.glb) and [desktop Nia](../../../assets/skaters/nia/hero/skater.glb). Their provenance is stored with each asset. The zone uses CC0 ground textures. This test used repository assets and required no external model or dataset.

## Method

Import each GLB in Blender and use the rest pose. Join the source meshes and decimate a copy to 55% of the source face count. Give the copy new UV islands with a 0.004 margin. Bake diffuse color, tangent-space normal, and ambient occlusion with Cycles selected-to-active, a 1024 × 1024 output per map, 16 samples, and an 8-pixel margin. Use ray limits of 0.08 m for the zone and 0.025 m for Nia with cage extrusion at half that distance.

Use one Blender process per case. Run CPU, CUDA, and OptiX in that order for each fixture and use only the T4 for the GPU cases. Query the Blender device list before each GPU bake. Time each bake from the bake call until it returns. Measure process wall time separately so that startup, scene load, and PNG writes count too.

## Results

One run per case. Times are in seconds.

| Fixture | Backend | Base color | Normal | Ambient occlusion | Process wall time |
| --- | --- | ---: | ---: | ---: | ---: |
| Lake Avenue East | CPU | 3.88 | 3.29 | 4.28 | 13.17 |
| Lake Avenue East | CUDA | 1.96 | 1.58 | 2.03 | 7.41 |
| Lake Avenue East | OptiX | 6.05 | 2.17 | 2.28 | 12.49 |
| Nia | CPU | 9.43 | 6.99 | 12.08 | 31.18 |
| Nia | CUDA | 4.91 | 3.01 | 4.09 | 14.79 |
| Nia | OptiX | 4.34 | 3.23 | 3.76 | 14.29 |

The zone went from 4,674 to 2,570 triangles. Nia went from 196,286 to 107,957. CUDA cut the end-to-end time by 44% for the zone and 53% for Nia. OptiX took 6.05 seconds on the first zone pass, nearly the time of the full CUDA zone bake. The run does not isolate the cause of that first-pass cost. Blender logged a HIP library initialization warning during device discovery and completed all four NVIDIA bakes on the T4.

At WebP quality 85, the three CUDA outputs total 549,090 bytes for the zone and 876,688 bytes for Nia. Three uncompressed RGBA8 maps with full mip chains use about 16 MiB of texture memory per asset before channel packing. This is a sizing estimate for the maps alone. The test did not load the outputs in the game or measure the first-frame cap, and the simple decimation and UV unwrap do not qualify the assets for production.

The six Blender processes took 93.41 seconds wall time, including 48.98 seconds across the four GPU processes (0.0136 GPU-hours of process time). That excludes fixture preparation and WebP size checks. No per-test dollar cost was available from Devin session insights.

## Recommendation

**ADOPT** CUDA as an opt-in backend for offline bake iteration on the cloud T4. Keep the CPU path for repeatable comparisons. Treat the near-tie between CUDA and OptiX on Nia as one sample. Check art quality and the game texture and transfer budgets separately before replacing any packaged maps. Follow-up [#568](https://github.com/William-Hill/atl-arcade/issues/568).

## Repeating the fixture bakes (#568)

Run from the repository root with Blender 5.3.0 and its bundled glTF importer. Each case runs in a separate background process. This example uses eight CPU threads and a private temporary directory.

```sh
export BLENDER="${BLENDER:-blender}"
out="$(mktemp -d)"
for fixture in lake nia
do
  "$BLENDER" -b --factory-startup -t 8 --python-exit-code 1 \
    --python scripts/blender/cycles_fixture.py -- \
    --fixture "$fixture" --backend cpu --out "$out" || exit 1
done
```

On a machine with one NVIDIA T4 visible to Cycles, run the following in the same shell to add the CUDA cases.

```sh
for fixture in lake nia
do
  "$BLENDER" -b --factory-startup -t 8 --python-exit-code 1 \
    --python scripts/blender/cycles_fixture.py -- \
    --fixture "$fixture" --backend cuda --out "$out" || exit 1
done
```

CPU is the default. A CUDA request enables just the T4, checks the selected device ID and GPU mode, and fails if CUDA or a unique T4 is unavailable. Use the explicit CPU invocation for fallback. Each case prints its selection before baking and records it in `$out/<fixture>-<backend>/provenance.json` alongside input and output hashes, triangle counts, and bake times. A new run needs a fresh case directory outside the repository. Use the same source hashes and Blender version for a timing comparison.

The script reloads `diffuse.png`, `normal.png` and `ao.png` and checks dimensions and pixel variation. It also checks the normal map's blue channel and grayscale occlusion. Inspect the maps at native resolution for projection gaps, color bleed and seams before drawing any art-quality conclusions.

### Local check on 2026-12-27

Blender 5.3.0 selected CPU for both fixtures on the M4 Max. All six saved maps passed at 1024 × 1024. Lake Avenue East went from 4,674 to 2,570 triangles. The current Nia export has 172,904 triangles and its proxy has 95,096, so the historical Nia timings use a different input. Lake's normal map is nearly flat, as expected for the paving. Nia's automatic unwrap produces many tiny islands and abrupt normal changes. Keep these outputs for offline timing only. No new T4 bake or in-game asset replacement was performed.
