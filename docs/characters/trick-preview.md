# Trick motion trials

Try `/?level=greybox&quality=high&skater=nia&trickpreview=1`, then change the skater to Marcus and the quality to `phone`. For desktop controls use `skinpreview=1` alone. For phone controls omit both flags. The four [animation-only GLBs](../../assets/skaters/trick-preview/provenance.json) supply rotations for the selected player. The full models still supply the complete clip table, including dances, jump and landing. Each desktop stumble remains the original. Each compact stumble gets a new support pose.

## Reproduce

Run from the checkout with its locked dependencies and Blender 5.2.4. The block creates and prints a new temporary workspace outside the checkout. Its fit subdirectory must be absent when the generator starts. Blender takes two threads. The command fits one rig at a time, writes scratch GLBs, then reimports the encoded rotations on the matching decoded mesh. It exits nonzero on joint or flip failures, floor penetration, a palm residual over 10 mm, or a regression against #447. Set `RIG=marcus-compact` before running the block to generate and compare just that rig. Use `unset RIG` for all four.

```sh
(
  case "${RIG:-}" in
    "") set -- nia-desktop nia-compact marcus-desktop marcus-compact ;;
    nia-desktop|nia-compact|marcus-desktop|marcus-compact) set -- "$RIG" ;;
    *) echo "Unknown RIG: $RIG" >&2; exit 1 ;;
  esac
  work=$(mktemp -d /tmp/atl-tricks.XXXXXXXX) || exit 1
  printf 'Trick fit workspace: %s\n' "$work"
  RIG="${RIG:-}" node scripts/stride/trick-preview.mjs "$work/fit" || exit 1
  for rig in "$@"; do
    cmp "assets/skaters/trick-preview/$rig.glb" "$work/fit/trick-preview/$rig.glb" || exit 1
  done
)
```

Inspect each `fit.json` before and after IK and `check.json` after reimport. World points use Blender axes in millimetres. Each sampled action includes its terminal key. The solver uses the physics pass's mirrored skate boxes and shin capsules. Nia's Manual uses 36° lead and 11° loaded pitch corrections. The heel and toe traces use the lowest tire vertex per axle. Marcus's compact Tuck shares the reach with the forearm to reduce shoulder stretch. His compact Rocket uses the desktop pose on the common bind skeleton, including the torso and wrists. Finger contact, toe-stop clearance, and actual bearing load still require inspection.

## Matched gameplay

Set `work` to the existing directory that contains the independent #510 recorder’s `desktop` and `phone` baseline folders. Run each command serially with port 5911 free. The replay consumes its scripts and trace digests. Use Chromium with Metal on macOS. On a Linux cloud worker set `METAL=0` for SwiftShader. Use a fresh output directory for every recording.

```sh
for tier in desktop phone; do
  for player in nia marcus; do
    for camera in chase fixed; do
      node scripts/stride/trick-replay.mjs "$work/$tier" "$work/$player-$tier-$camera" "$player" "$camera" || exit 1
    done
  done
done
```

Each recording verifies the actual GLB response hashes and compares controller, clip, manual exit and score data against #510 at 60 Hz. Starting at tick 50, every second tick saves the game canvas without the DOM HUD. Compare the matched frames at 30 fps and then 7.5 fps. The fixed camera follows the skater at a constant angle. The pose traces record mixer weights, bones and plate centers relative to the controller, in millimetres. Rigid foot vertex minima use absolute world height. They cannot certify individual wheel loads. On the straight Greybox bar the centered transverse target after entry is 50 mm up, 0 mm sideways. Inspect both contacts in Frontside, the support only in Makio and the transverse boot in Soul and Royale. Check the free foot, edge angle and release separately.

## Status

These are local review candidates. Compact Marcus Rocket failed its first reimport at 91.03 mm after limb-only export. The revision carries over the donor's torso and wrists. The revised compact Rocket measured 0.1331 mm maximum palm error on local Blender 4.3.2 reimport and 0.1381 mm or less in Three.js using the same targets. The four candidate reimports passed 46 scoped checks on that fallback. Its regenerated binaries differ from the checked-in files. Reproduction with Blender 5.2.4 is still pending.

In Greybox, check SPIN up, then force a manual balance-out and check for `land_stumble`. Check palms at maximum grab weight separately from release. The secondary arm and torso rotations fade during preview grabs. On the wide bar, Unity can widen its stance to keep the boots apart. Rigid foot vertices still intersect the tube in some holds even when both plate targets line up. Keep physical clearance open.

No historical rating transfers to these files. Obtain matched full-speed and slow reviews, two fresh independent blind scores with an anchor under #510 and real Atlanta skater review under #22 before release. Physical phone testing is pending.

## Combined player switches

Run `e2e/player-preview.spec.js` against Vite on its own or with the skin cases. It switches from Nia to Marcus and back on phone and high quality. With both flags omitted, the preview files must stay unloaded. With `trickpreview=1&dancetrial=1`, desktop should load the repaired body and the desktop rotations. Phone should keep the compact body and use the compact rotations. Both should load the dance module once.

The lengthwise correction is limited to straight, level two-point bars. Kinked, curved and sloped rails retain the authored lengthwise pose. The synchronized rail follow-up compared 40 cases before and after the lengthwise adjustment. Seven Soul or Royale holds on the 50 mm radius rail reduced measured penetration to at most 0.072 mm. Marcus desktop Royale remained clear. The transverse boot still intersects the bar in some holds by up to 46.194 mm. The narrow control was unchanged. Older recordings predate this adjustment.
