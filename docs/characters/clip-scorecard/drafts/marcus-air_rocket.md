# Lift Marcus’s chest in Rocket Grab

Filed as [#664](https://github.com/William-Hill/atl-arcade/issues/664) under [#510](https://github.com/William-Hill/atl-arcade/issues/510) · Marcus `air_rocket` · [#451](https://github.com/William-Hill/atl-arcade/issues/451) baseline S2/C7 · 2 / 3 → 2 · original check C

[close 0.10 s](../../../art-loop/reports/pass-19-clip-scorecard/marcus-air_rocket.png) · [Both views](../strips/marcus-air_rocket.jpg) · [Close-ups](../close/marcus-air_rocket.jpg)

The chest folds onto the thighs and the head drops between the knees, hiding the reach.

## Test

Reproduce first on the current desktop and compact rigs. Film jump, held grab and landing at 30 fps from the chase and fixed cameras. Measure the head-to-knee gap and both palms against the toe boxes in profile. Check right ankle rotation frame by frame, including the old flip near frame 9. Keep the impact recovery from [#606](https://github.com/William-Hill/atl-arcade/pull/606).

## Acceptance

- [ ] Both legs extend forward nearly straight. The head clears the knees, the chest stays up and both hands hold the toe boxes. Report maximum palm-to-target distance through the hold (≤1 cm under [#329](https://github.com/William-Hill/atl-arcade/issues/329)).
- [ ] Attach matched before and after views, [joint and flip](../../joint-gate/README.md) passes and [stretch and crush](../../skin-strain/README.md) results against the [#447](https://github.com/William-Hill/atl-arcade/issues/447) baseline. Coordinate any weight work with [#459](https://github.com/William-Hill/atl-arcade/issues/459).
- [ ] Link two fresh independent [blind reviews](../judge-prompt.md) with an anchor to [#510](https://github.com/William-Hill/atl-arcade/issues/510). Record both totals, the worst frame and a lower total of at least 5/10. Include the move in real Atlanta skater review under [#22](https://github.com/William-Hill/atl-arcade/issues/22) before release.
