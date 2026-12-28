# Desktop skin preview for #458 and #459

Add `skinpreview=1` to the game, skater viewer or animation lab. Try
`/?level=beltline-eastside&skater=nia&quality=high&skinpreview=1` and switch to Marcus.
Removing the flag restores the original transfers. The phone tier, the viewer's
`small=1` option and NPCs keep their existing models.

The offline fit smooths weights at the cuff, knee, shoulder and shorts hem.
The preview also adjusts the response poses and reduces Marcus's axial leg
twist in push, relaxed push and mute. It keeps the geometry and clip timing.
Marcus's shorts lost precision with eight-bit weights, so his preview uses
16-bit weights. Nia keeps eight-bit weights. Both use 14-bit positions.
[Provenance and hashes](../../../../assets/skaters/repair-preview/provenance.json)
cover the fitted and decoded players and the two transfers.

## Results

Peak p99 stretch is the largest frame value across both sides where applicable.

| Check | Authored | Decoded | Limit |
| --- | ---: | ---: | ---: |
| Nia shins, coast | 1.5691 | 1.5681 | 2.00 |
| Nia shins, push | 1.6747 | 1.6725 | 2.00 |
| Nia shins, carve left | 1.6985 | 1.6981 | 2.00 |
| Nia shins, carve right | 1.6857 | 1.6914 | 2.00 |
| Nia shins, ride back | 1.5564 | 1.5529 | 2.00 |
| Marcus shorts, coast | 1.1860 | 1.1866 | 1.25 |
| Marcus shorts, push | 1.2332 | 1.2330 | 1.25 |
| Marcus shoulders, idle | 1.3870 | 1.3851 | 2.00 |
| Marcus shoulders, coast | 1.4109 | 1.4118 | 2.00 |
| Marcus shoulders, push | 1.5127 | 1.5171 | 2.00 |

The joint checks pass for all 41 Nia and 45 Marcus clips before and after
packing. The strain audit samples 1,827 Nia and 2,200 Marcus frames per pass.
Both players pass separation, coast foot motion and the unchanged [#447
baseline comparison](../README.md) with zero regressions. The four candidate
JSON files retain each region's extrema and frame numbers for subsequent
comparisons. The original ceilings remain in the parent directory.

**Marcus still exceeds 20° of leg twist in 21 clips.** His absolute
`deformation.pass` remains false under the existing baseline exception.
Decoded peaks are 16.124° in sit spin, 51.973° in rocket, 58.010° in tuck knee,
73.788° in Japan and 86.378° in frontside grind. Keep the feature opt-in
pending independent visual checks, physical device tests and real skater review.

## Reproduce

Use repository history including `3021d0e66e493858fdc10e5c042fe2c9007f9fa9`,
project dependencies, Node 26.5, sharp 0.35.5, a C++17 compiler and Python 3
with NumPy and SciPy. The two Blender paths below match the recorded run.

```sh
BLENDER="/Applications/Blender 5.3.app/Contents/MacOS/Blender" \
RIG_BLENDER="/Applications/Blender.app/Contents/MacOS/Blender" \
bash scripts/blender/skin-preview.sh --reproduce-20261227

E2E_PORT=5873 node_modules/.bin/playwright test -c playwright.metal.config.js --workers=1 e2e/skin-preview.spec.js
```

The December 27 fitter interpolated STEP keys between poses. The reproduction
option preserves that historical input to the solver. Playback and Blender
validation use the original clip interpolation. Omit the option for new fits
to hold each STEP key until its successor. Audit those new weights separately
before replacing a transfer or its recorded hashes.

The script prints its temporary directory. Inspect `fitted/<player>/strain.json`
and `fitted/<player>/decoded/strain.json` there. It writes the transfers
under `repair-preview/` only after the Blender checks pass. Compare their
SHA-256 hashes to the provenance record. The Playwright tests exercise the
checked-in transfers and capture matched push and coast views in Eastside.
Use `skater.html?skater=marcus&skinpreview=1` or
`anim-lab.html?skater=nia&skinpreview=1` for individual poses.
