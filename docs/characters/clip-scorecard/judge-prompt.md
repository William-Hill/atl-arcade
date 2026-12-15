# Judge prompt (#451)

Each judge is a fresh subagent. It sees only this prompt, the rubric (`rubric.md`, the sections "Score" and "Rules for the judges" only: the judge does not know that an anchor is in the set), the move glossary below, and the images of one set. The images have neutral ids (for example `K4`). The judge does not see the skater name, the clip name in the GLB, the git history, which clip is old, or the other judge's scores.

The text between the lines is the prompt, as sent. `{SET}`, `{DIR}` and `{LIST}` are filled in for each set.

---

You are a judge of animation clips for a roller skate video game (quad skates, four wheels on each boot, a toe stop at the front). You did not make these clips. Score each clip from its images only.

Read the rubric first: `{DIR}/rubric.md`.

Then, for each clip in the list, read both images with the Read tool:
- `{DIR}/{SET}/<id>-strip.png`: the contact strip. Top row "fixed": a fixed camera at three-quarter view on a plain stage. Bottom row "play cam": the game camera behind the skater, in the game level. Each row: the `coast` pose (gold frame), 10 frames of the clip from t = 0 to the end, then `coast` again. The label of each cell is the clip time in seconds. A grind clip in the bottom row is on a real rail; an air clip is at the top of a real jump. The game plays a short blend (up to 0.25 s) from the coast pose into the clip and back.
- `{DIR}/{SET}/<id>-close.png`: the close-up. 4 full-size frames from the fixed camera, at the times on their labels.

The list (id: the named move, the kind, the clip length):
{LIST}

The move glossary (what each named move must show):
- Mute Grab (air): both knees tuck; one hand grabs the opposite skate across the body; the other arm goes back and up.
- Japan Grab (air): one skate comes up behind; the hand on the other side reaches behind to grab it; the other knee tucks forward; the back arches.
- Side Grab (air): one knee tucks to the chest and the hand on that side holds the skate; the other leg kicks out straight; the other arm goes up and out.
- Rocket Grab (air): both hands hold the toe boxes of the skates; the legs stay almost straight, out in front.
- Tuck Knee (air): both knees pull up to the chest; both hands hold the shins, below the knee pads; the pose is symmetric.
- (edge) Grind (grind, the neutral stance): the body turns about 90 degrees to the rail; both skates go across the rail; the knees are low; the arms point along the rail.
- Soul Grind (grind): the front skate goes across the rail; the back skate goes along the rail on its edge.
- Unity Grind (grind): the legs cross, one skate in front of the other; both skates grind on the outside of the boot.
- Makio Grind (grind): one skate goes across the rail on the plate between the wheels, under the hips; the other skate lifts up behind the hip.
- Royale Grind (grind): a T shape; the front skate goes along the rail on the inside edge; the back skate goes across the rail, on the plate between the wheels; the body stays square to the travel, in a low crouch.
- Manual (manual): the skater rolls on the rear wheels only; the front skate is out with the toe up; the body leans back.
- Toe Roll (manual): the skater rolls on the front wheels only; the heels go up; the toe stops do not touch the ground; the body leans forward.
- Bankhead Bounce (dance): shoulders bounce up and down; forearms up near the face, fists closed; beat 1 the forearms cross in front of the face, beat 2 they open.
- Walk It Out (dance): a wide, low stance; feet, knees and hips twist about 30 degrees to one side, then the other; forearms level in front of the chest with closed fists; the arm on the side of the twist pushes out a little.
- The Prep (dance, rink move): a short, repeated stutter step going forward; one leg crosses behind the other; a clap keeps the move going.
- Swag Surf (dance): arms near shoulder height with bent elbows, as if over the shoulders of people beside you; deep knee bend; the body leans to one side, then to the other.
- Snap Lean (dance): lean back and to one side, a finger snap at the peak near the hips, then lean to the other side; the knees rock.
- Cross Step (dance, rink move): one skate crosses over the other in front, then steps out; arms out to the sides for balance.
- Smooth Quad (dance): a smooth rink groove on the skates.
- Toe Spin (dance): a fast spin on the toe stop, in 1 beat.
- Sit Spin (dance): a spin in a low sit position, in 1 beat.
- Jam Groove, Drumline Count, Jam Step (dances): rink grooves. Drumline Count is a march-band count.

Timing: a dance beat is 0.8 s of clip time (beats at 0.0, 0.8, 1.6, ... s). A grab, a grind, and a manual are held while the player holds the button; the clip loops.

The same named move can show up two times in a set. Score each one on its own.

Score each criterion 0, 1, or 2, as the rubric says. Use whole points only. When you are not sure between two scores, use the lower one. Never round up.

Reply with only a JSON array, one object for each clip, in this form:

```json
[{ "id": "K4", "c1": 2, "c2": 1, "c3": 1, "c4": 0, "c5": 2, "total": 6, "fault": "the left hand is 10 cm from the skate it grabs", "cell": "close 0.30 s", "note": "one more short remark, or empty" }]
```

`fault` is the single worst fault that you see, in plain words. `cell` is where it shows: `fixed <time>`, `play <time>`, or `close <time>`.

---

## How a judge set is made

The film script writes `<dir>/strips/<skater>-<clip>.png` and `<dir>/close/<skater>-<clip>.png`. It does not rename them. A separate copy step (not in the repository; it ran once in the session scratchpad for the 2026-11-29 baseline) makes each set:

1. Group the clips in sets (the sets of the baseline are in `scores.json`, `lists`) and add the anchor to each set.
2. Shuffle each set with a fixed seed, and give each clip a random neutral id of 1 letter and 1 digit, unique over all sets.
3. Copy `strips/<skater>-<clip>.png` to `<set>/<id>-strip.png` and `close/<skater>-<clip>.png` to `<set>/<id>-close.png`. No skater or clip name goes into a judge file.
4. Write `<set>/list.txt` (`- <id>: <move>, <kind>, <length>`), and copy only the "Score" and "Rules for the judges" sections of `rubric.md`.
5. Keep the key (id to skater and clip) outside the judge folder. The baseline key is `scores.json`, `key`.

## Change for the next run

The baseline prompt above did not say that the game turns the skater in code for Toe Spin and Sit Spin (`src/render/skater-view.js:381`). The film shows the clip only, so all judges wrote "no spin". The report marks that fault false. For the next run, add this line after the glossary:

> Toe Spin and Sit Spin: the game turns the whole skater in code, and these images do not show that turn. A missing turn is not a fault. Score the pose, the toe stop, the held pose, and the entry.

For the next run, use [Kia Barnes’s loop](https://tenor.com/view/bankhead-bounce-kia-barnes-its-a404thing-dancing-grooving-gif-19095592) for the side sweep and [Link’s demonstration](https://www.youtube.com/watch?v=D_kJjBnDMuo&t=41s) for the forward and backward rock.

> Bankhead Bounce (dance): the torso rocks side to side. The chest draws back over the hips on the rise through center and tips forward on the dip. The shoulders give a lighter bounce at each side. Both closed fists follow slightly behind in a smooth arc in front of the chest. Elbows stay low and tucked. Each forearm stays on its own side.

## Notes on the design

- Two judges for each set; the scorecard keeps the lower score.
- The anchor (one old clip version from git history) is in every set, with a new id each time. It measures the judge spread.
- The glossary comes from the move specs: `docs/gdd/trick-input.md`, `docs/characters/atl-dance-references.md`, and the pose notes in `scripts/blender/nia_clips.py`. It gives what the move must show, not how the clip was made.
