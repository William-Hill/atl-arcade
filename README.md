# Raw evidence for the #477 desktop recheck at `8bf87b25`

Provisional run of 2026-12-17 to 2026-12-18 UTC on a local production build with a software renderer (llvmpipe), 640 × 360, 12 Hz. The report and the compressed sheets are on `codex/eastside-integration` in `reports/eastside-continuity/8bf87b25/README.md` (PR #683). This branch holds only the raw files and is not for merging.

- `continuity-raw-8bf87b25.tar.xz`: per-ride manifests, per-frame sample traces, the station and fault screenshots, the pass 7 outputs and the run logs for Nia and Marcus (streamed, fallback, side paths, turnbacks). Extract with `tar -xJf`.
- `nia-south-uninterrupted-full.mp4`: Nia southbound, 2,782 consecutive stage frames, 231.8 s at 12 Hz.

The 2,782 film frames as separate JPEG files are not kept; the film holds them. Summarize a ride folder with `node reports/eastside-continuity/8bf87b25/analyze.mjs <folder>` from the integration branch.
