# Marcus · ATL Rydin rink review

**Awaiting an Atlanta rink skater.** [#595](https://github.com/William-Hill/atl-arcade/issues/595) stays open through permission, a two-camera recording, comparison and the skater’s final review. [USA Roller Sports](https://www.usarollersports.org/culture-roll) identifies the move. [DJ Yoga’s Skate Towne stills](https://www.youtube.com/watch?v=oAk30CzZ1TE) informed the stance. The [game choreography](../characters/atl-dance-references.md#playable-variations-and-rebuild) supplies the counts below.

## Game playback

Use the [front, right-side and paired game clips and fillable sheet](https://app.devin.ai/sessions/e90a736ab24448308e99893625e6be63) at 1×. Each count ends on the click. Left and right belong to Marcus. In the front view his right appears on screen left. Watch the hips and skates there, then use the side view for reach and shoulder turn.

| Count | End (s) | Support | Push and recovery | Shoulder opposite the pushing skate |
| --- | ---: | --- | --- | --- |
| 1 | 0.60 | Right | Left extends left and back | Right trails left, maximum turn just after 1 |
| 2 | 1.20 | Both, shifting left | Left rolls in and forward to meet the line of the right | Right comes forward, left still slightly ahead |
| 3 | 1.80 | Left | Right extends right and back | Left trails right, maximum turn just after 3 |
| 4 | 2.40 | Both, shifting right | Right rolls in and forward | Left comes forward, right still slightly ahead |
| 5 | 3.00 | Right | Left pushes out and back again | Right trails left, maximum turn just after 5 |
| 6 | 3.60 | Both, shifting left | Left returns level with right | Right comes forward, left still slightly ahead |
| 7 | 4.20 | Left | Right pushes out and back again | Left trails right, maximum turn just after 7 |
| 8 | 4.80 | Both, shifting right | Right returns level with left | Left comes forward, right still slightly ahead at the finish |

## Compare with the skater

1. Obtain written permission for filming and the intended uses under [#116](https://github.com/William-Hill/atl-arcade/issues/116). Agree on the exact credit. Keep a private record of the agreement, allowed uses, skater ID, date, take IDs and credit.
2. Let the skater demonstrate their version first. Film one eight-count from the front and right side together, unmirrored, shoulders through wheels in frame. Include a visible sync clap, a count-in and room on either side. Record tempo, lead skate and the skater’s count convention.
3. Match cameras by the clap and compare first accents at normal speed. For different tempos, compare corresponding counts at each take’s own speed. Record the skater’s words and distinguish an accepted variation from a requested change.

| Count | Rink timecode | Support and push | Recovery | Opposite shoulder | Skater verdict and requested change |
| --- | --- | --- | --- | --- | --- |
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |
| 4 | | | | | |
| 5 | | | | | |
| 6 | | | | | |
| 7 | | | | | |
| 8 | | | | | |

For agreed corrections, edit the [Marcus-Entry solve](../characters/marcus-portrait.md#atl-rydin-shoulder-and-entry-check), accounting for the two-beat shift in the [export](../characters/atl-dance-references.md#playable-variations-and-rebuild). Follow the [Marcus rebuild order](../../assets/skaters/marcus/provenance.json), refresh provenance, verify both players and flag any model change for a [performance retest](https://github.com/William-Hill/atl-arcade/issues/613).

Show the same skater the final game footage at 1×. Record the approved credit, feedback, changes by count, build, clip, reviewer, date and **OK / Change / Remove** outcome in the [move review](skater-review.md) within the agreed scope.

## Reproduce the game comparison

On `d4d94e2b`, use headless Chromium on BeltLine Eastside with `?capture=1&view=fixed&level=beltline-eastside&skater=marcus&quality=low&weather=clear&time=14&npcs=0&peds=0&cars=0`. Hold `__atl.capture` at 30 fps. From spawn, give `__atl.runScript` 84 ticks of Push, one tick of `{ style2: true, flick: { style2: "u" } }`, then 305 empty ticks. Advance two simulation ticks per frame. Skip the 42 Push frames. Save frames 1 through 144 of the move (ticks 86 through 372 inclusive), rendering both angles before each step. Check the award on the next step at tick 374. Set the right camera near plane at 1.18 m to clear foreground grass. The capture adds count labels and a metronome in editing.

Sample the animated skeleton in player space after each view update. Infer support from the lateral distance between hips and ankles. Both skates can be on the pavement. Measure shoulder turn by the forward separation of the upper arm joints at the ends of the clavicles.

On both desktop and compact Marcus, the hips were about 2.5 cm to the inside of the supporting ankle at each odd count. The pushing ankle trailed the other by 29 cm. On even counts the ankles lined up fore and aft. In the 144-frame take, the shoulder separation peaked at 8.6–8.7 cm on frames 20, 56, 92 and 128, two frames (67 ms) after the corresponding extensions. Frames start at 1. The lead changed on frames 39, 75 and 111.

Repeating the input for desktop and compact Nia gave left support on 1 and 5 and right support on 3 and 7, the reverse of Marcus. All four runs played `dance_atlrydin` for eight beats at 100 BPM (4.8 s) and awarded 600 base points.
