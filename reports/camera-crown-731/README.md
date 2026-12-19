# The camera in a tree on the side path `1-comparison` (#731)

The ride `1-comparison` of the Ponce to Krog continuity check (#477) goes west on a graded path in the first Ponce block. The path is 3.3 m over the foot of the tree at (-43.25, -722.43), so the skater goes through the crown of that tree at head height.

| | Before (`main` at `3021d0e`) | After (this change) |
| --- | --- | --- |
| Picture `1-comparison-middle`, game time 5.42 s, skater at (-48.14, 14.26, -724.73) | ![before](1-comparison-middle-before.jpg) | ![after](1-comparison-middle-after.jpg) |
| Size of the JPEG (less than 8,000 bytes: one object fills the view) | 6,354 bytes | 41,654 bytes |
| Result of the spec with no line in `KNOWN_VIEWS` | Fail: "one object fills the view" | Pass |

How the pictures were made:

```bash
CONTINUITY_ONLY='^1-' npx playwright test e2e/ponce-krog-continuity.spec.js --project chromium --trace off -g "zone 1"
```

Headless Chromium with the SwiftShader software renderer (the cloud machine has no real GPU), quality `phone`, look `pbr`, skater Nia, a 640 x 360 picture. The "before" picture is from the same command with `CONTINUITY_ONLY='^1-comparison'` and the camera code of `main`.

After the change, the 6 side rides of zone 1 are clean and no picture is hidden. The cause and the rule are in `docs/decisions.md` (2026-12-19, #731).
