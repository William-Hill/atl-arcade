# Atlanta dance and rink move references

Date: 2026-10-31. Purpose: hand-key short loop clips on Nia (Mixamo rig, quad skates).

## How to read this file

- "Verified" means a cited source states the fact.
- "Animator spec" means a keyable spec that we wrote from the verified description. No source gives these exact counts. Check each spec against a video before you ship it.
- BPM values are estimates. No source in this file states a BPM. Measure the tempo from the track that the game licenses.
- Count in beats. "&" is the half beat. A loop is 2 bars (8 beats) unless stated.
- Mixamo bone names: Hips, Spine/Spine1/Spine2, LeftShoulder/RightShoulder, LeftArm/RightArm, LeftForeArm/RightForeArm, LeftUpLeg/RightUpLeg, LeftLeg/RightLeg, LeftFoot/RightFoot, LeftToeBase/RightToeBase, Head.

## Ranked list for the game

| Rank | Move | Type | On skates | Content flag |
|---|---|---|---|---|
| 1 | ATL Rydin | Rink | Rolling | None |
| 2 | The Prep | Rink | Rolling forward | None |
| 3 | Cross Step | Rink | Rolling | None |
| 4 | Bankhead Bounce | Dance | Rolling glide or standing | None for the move. Do not use the song without a lyric check. |
| 5 | Walk It Out | Dance | Standing on toe stops, or slow glide | Low. Lyric check on the song. |
| 6 | Swag Surf | Dance | Glide | None |
| 7 | Lean wit It, Rock wit It (snap lean) | Dance | Glide or standing | Low. Lyric check on the song. |
| 8 | Nae Nae | Dance | Glide | Low. Credit We Are Toonz, not Silentó. |

Hold: Whoop Rico. The dance exists, but we found no description of its body mechanics.

---

## 1. ATL Rydin (rink, signature move)

**Origin.** USA Roller Sports names "ATL RYDIN" as the signature move of ATL style, and says that it is similar to the Columbus, Ohio Stride "with a different Style & Swag". Source: https://www.usarollersports.org/culture-roll

Other sources describe ATL style as "swaggy, ryding" with leg crosses, claps, and stomps on the beat, and say skaters often skate backward to hip-hop and Southern rap. Sources: https://chat.skool.com/rollerskate/skate-styles-2?p=c964faa3 and https://www.rollaskateclub.com/rolla-blog/rolling-in-rhythm-black-culture-and-the-heart-of-skate

**Choreography and credit (#586).** The game uses an original stride interpretation. Stills from [DJ Yoga’s Skate Towne footage](https://www.youtube.com/watch?v=oAk30CzZ1TE) informed the soft knees, staggered skates, upright chest and relaxed hands. The timed steps below follow the game’s beat sheet. Atlanta rink skaters still need to review the foot pattern and timing before release ([#116](https://github.com/William-Hill/atl-arcade/issues/116)).

**Animator spec (2 bars, rolling forward).** The counts below follow Nia. Marcus swaps left and right for the skate and shoulder directions.
- Base: knees bent about 30 degrees, Hips low, Spine1 leans forward about 10 degrees, chest up.
- Beat 1: push with the RightFoot to the side and back. The weight goes on the LeftFoot. Hips drop about 4 cm.
- Beat 2: recover the RightFoot under the Hips. Hips rise. Shoulders roll a small amount to the left.
- Beat 3: push with the LeftFoot. Hips drop.
- Beat 4: recover the LeftFoot. Shoulders roll to the right.
- Beats 5 to 8: repeat.
- Arms: loose. Each arm swings opposite to the push leg. Hands relaxed, near hip height.
- Head: level. A small nod down on each push beat.
- Style: the push lands on the beat. The body bob is the "swag". Keep it smooth, not athletic.

**Skates.** Native skate move. The root moves forward. Use it as the default "cruise with style" loop.

**Content.** No flag.

### Playable variations and rebuild

On count 1, Nia glides on her left skate and pushes out and back with her right. Her hips travel across the gliding foot, the shoulders follow a fraction of a beat later and the second bar sinks a little deeper. Marcus glides on his right skate and pushes out and back with his left on [count 1](../review/marcus-atl-rydin.md#game-playback). His wider stance and sharper arm accents come from the [Marcus-Entry Unreal solve](marcus-portrait.md#atl-rydin-shoulder-and-entry-check). Both reach maximum extension on counts 1, 3, 5 and 7. On the even counts both skates roll back underneath the hips.

In a scratch checkout, use the five input GLBs from `04f687fa` listed under `atlRydin` in the adjacent provenance files. Run `node scripts/assets/atl-rydin.mjs` from the project root with the project dependencies installed. The script uses Nia’s Coast pose on each skeleton and solves the legs at twelve intervals per beat. It shifts Marcus’s original loop by two beats. Both clips close on the opening key. Check the resulting SHA-256 values against the provenance entries.

Play SPIN up at 100 BPM. Check that the 6.4-second source runs in 4.8 seconds and that holding the input carries the recovery into the next push. Compare both lead feet at 0.6 seconds and again at 1.8 seconds. On one-button controls the ninth ground tap selects the stride and the tenth selects Sit Spin.

## 2. The Prep (rink)

**Origin.** USA Roller Sports describes The Prep as a "Repetitive Studder-Step Move going forward", with the left leg crossed behind the right, and a clap to keep the move going. Source: https://www.usarollersports.org/culture-roll

**Verified.** Forward, repetitive stutter step. Left leg crosses behind the right. A clap.

**Animator spec (1 bar loop, rolling forward).**
- Beat 1: RightFoot steps short and forward. Knees bend.
- Beat &: LeftFoot crosses behind the RightFoot. LeftToeBase touches behind and to the right of the RightFoot heel.
- Beat 2: hands clap in front of the chest. Hips dip about 3 cm.
- Beat &: LeftFoot uncrosses and steps forward.
- Beats 3 and 4: repeat beats 1 and 2. The lead foot stays the same (the left always crosses behind).
- Torso: upright. Small twist toward the clap.
- Head: looks forward. A small nod on the clap.

**Skates.** Native skate move. The stutter steps are short pushes. The root keeps a slow forward roll.

**Content.** No flag.

## 3. Cross Step (rink)

**Origin.** USA Roller Sports lists the Cross Step as the key move of ATL style. Source: https://www.usarollersports.org/culture-roll

**Not verified.** The source names the move but does not describe it. The spec below uses a standard skate cross step (one foot crosses over the other in front).

**Animator spec (2 bars, rolling).**
- Beat 1: RightFoot lifts and crosses in front of the LeftFoot. It lands on the left side of the LeftFoot.
- Beat 2: LeftFoot lifts out from behind and steps to the left. The feet are now open.
- Beat 3: LeftFoot crosses in front of the RightFoot.
- Beat 4: RightFoot steps out to the right.
- Beats 5 to 8: repeat. Add a stomp (a hard plant of the foot) on beat 8.
- Knees: bend on each landing.
- Arms: out to the sides at about 45 degrees for balance. Hands open.
- Torso: square to the travel direction. Hips turn a small amount toward each crossing foot.

**Skates.** Native skate move. Works forward and backward. The source "skool" post also lists leg crosses, claps, and stomps for ATL style.

**Content.** No flag.

## 4. Bankhead Bounce (dance)

**Origin.** From Bankhead, a neighborhood on the west side of Atlanta. Popularized in 1995 by "Wassup Wassup" (A-Town Players, with L. "Diamond" Atkins and D-Roc). D-Roc does it in the OutKast "Benz or Beamer" video (1995). Michael Jackson did it at the 1995 MTV VMAs. Sources: https://en.wikipedia.org/wiki/Bankhead_Bounce and https://www.ajc.com/life/arts-culture/hip-hop-50/evolution-of-atlantas-hip-hop-dance-crazes/BOICXZM72JD5PF4TQI4D4SWL24/

**Movement reference.** Watch how both hands travel side to side across the shirt in [Kia Barnes’s loop](https://tenor.com/view/bankhead-bounce-kia-barnes-its-a404thing-dancing-grooving-gif-19095592). The torso rocks with them while the shoulders bounce faster. For the low, bent elbows and compact pose, see the dancer in white in [Diamond ft. D-Roc, Bankhead Bounce at 0:28](https://www.youtube.com/watch?v=4qXcDfmjLIY&t=28s) and the [short loop](https://tenor.com/view/bankhead-bounce-dancing-gif-15379323).

**BPM.** Estimate 90 to 100. Not verified.

**Animator spec (1 bar loop).**
- Feet: shoulder width, weight even. A small knee bounce down on each beat.
- Shoulders: rise through center on each sweep. For Marcus, add a smaller second lift as the hands change direction. Let the fists follow the shoulders slightly later.
- Arms: keep both elbows close to the ribs and below the wrists. Curl the fingers into fists with the thumbs resting outside. Sweep both fists together in front of the chest a little farther than the torso travels. Keep each forearm on its own side of the moving chest.
- Torso: rock from one side to the other each beat. Draw the chest back over the hips on the rise, then hinge forward with the fists on the dip. Use a smaller version of [Link’s rock at 0:41–0:45](https://www.youtube.com/watch?v=D_kJjBnDMuo&t=41s).
- Head: a small nod in time with the shoulder lift.

**Skates.** Upper-body only, so it works in a straight glide. Lock the legs in a slight bend and let the root roll. Also works standing on toe stops.

**Content.** The move is clean and ties to a real neighborhood. The song "Wassup Wassup" lyrics are not checked. Do not license the song without a lyric check.

## 5. Walk It Out (dance)

**Origin.** "Walk It Out" by DJ Unk, 2006, a snap-era hit. The song took inspiration from the "Poole Palace" dance. DJ Montay produced it. Sources: https://www.kaxe.org/news/2025-01-29/unks-walk-it-out-defined-a-fun-hyperlocal-moment-in-atlanta-rap-history and https://www.ajc.com/life/arts-culture/hip-hop-50/evolution-of-atlantas-hip-hop-dance-crazes/BOICXZM72JD5PF4TQI4D4SWL24/

**Video check (2026-11-01, second pass).** The Howcast lesson by Randy Connor (https://www.youtube.com/watch?v=K60wXXSJOsg) and the STEEZY photo show the real form. The stance is wide and low, like a walk in a lunge position. Both knees turn to one side ("legs inward and outwards"), then to the other side. Both forearms stay level in front of the chest with closed fists, and the arm on the side of the turn pushes out a small amount. The first clip had one straight arm out to the side, which was wrong.

**Verified (STEEZY).** A knee bounce on each beat, then a double-time bounce. Step right: right toes, right knee, and hips point right; the left toes and knee follow. Then twist the same way to the left. On the right step, the right arm shoots out to the side and the left arm stays near the chest. Switch on the left step. Source: https://steezy.co/posts/how-to-walk-it-out

**BPM.** Estimate 75 to 80, felt at double time. Not verified.

**Animator spec (1 bar loop).**
- Double bounce: knees dip on each beat and each "&".
- Beat 1: twist both feet, both knees, and the Hips about 30 degrees to the right. Both forearms stay level in front of the chest with closed fists; the RightForeArm pushes out a small amount to the right (the video check: no straight arm out to the side).
- Beat 2: hold the right twist. Bounce.
- Beat 3: twist to the left. The LeftForeArm pushes out a small amount; the RightForeArm comes back level in front of the chest.
- Beat 4: hold the left twist. Bounce.
- Head: faces the way of the twist.

**Skates.** The foot twist needs grip. Do it on toe stops (heels up, the toe stops pivot), or do it in a slow glide where the skates turn toward each side in small heel swivels. On rolling wheels, keep the twist small (about 15 degrees).

**Content.** Low risk. DJ Unk died in January 2025 (NPR). Do a lyric check before you license the song.

## 6. Swag Surf (dance)

**Origin.** "Swag Surfin'" by Fast Life Yungstaz (F.L.Y.), from Stone Mountain, Georgia, 2009. The group says the dance came from "some guys on the southside of Atlanta". Now an anthem at HBCU homecomings, weddings, and pro sports games. Sources: https://en.wikipedia.org/wiki/Swag_Surfin and https://www.udiscovermusic.com/stories/fast-life-yungstaz-swag-surfin/

**Verified.** People link arms and sway from side to side in a wave-like sway and dip. A crowd does it together.

**Video check (2026-11-01, second pass).** The HAS Dance University lesson "Beginner Dance Moves: The Swag Surf" (https://www.youtube.com/watch?v=tUE5PJgSmiI) gives the steps. Each side takes one count: stand up with the arms up, turn 30 to 45 degrees to the side, then drop down and bend forward. Pivot on the balls of the feet on each rise. The hand on the side of the turn leads a "wave over", and the hands trace an infinity sign. The upper body and the head follow the hands.

**Video check (2026-11-01, first pass).** Frames of "Hip-Hop Social Dances | Swag Surfin'" (https://www.youtube.com/watch?v=GsCgfAfk_hg) show the dancers with their arms over the shoulders of the dancers beside them. The arms are near shoulder height, the elbows bend, and the forearms hang down. The knees bend deep, and the group leans to one side, then to the other.

**BPM.** Estimate 70 to 80. Not verified.

**Atlanta crowd reference (#626).** At 0:02.6–0:04.4 the linked row dips forward, comes up and sways together. The elbows ride near the neighboring shoulders and the forearms hang loose. [Atlanta Hawks crowd, Renee Montgomery](https://giphy.com/gifs/reneemontgomery-atlanta-hawks-state-farm-areba-b6wgPEF88UUnodLEkR)

**Free arms (#626).** Watch the yellow sleeves in the risers at 0:01.4, 0:02.4 and 0:03.4. Arms rise above the shoulders, sweep down with the forward bend and rise across the body. The bleacher view shows both hands moving together across the torso at 0:00.3–0:01.3. [Stage performance](https://tenor.com/view/beyonce-swag-surf-gif-11665069) · [Loyola crowd](https://tenor.com/view/swag-surfin-loyola-ramblers-fans-basketball-gif-150450794796590370)

**Weight shift (#626).** Watch the shoulders and hips from 0:03.9 to 0:05.2. The dancers sink into the knees, then push up and across together. [Clemson Swag Surfin’](https://tenor.com/view/clemson-football-swag-surfin-gif-10121113)

**Arm timing (#626).** The Nets crowd shows the sweep with both arms free. For the solo hand detail, watch the isolated arm at 0:00.8–0:01.3. The fingertips turn up above a low wrist, then point down as the wrist rises. Steps 3 and 4 of the arm wave demonstration show the elbow following the wrist. [Nets crowd](https://tenor.com/view/swag-surfin-swagsurfing-brooklynnets-nets-nbafans-gif-25316978) · [Arm close-up](https://tenor.com/view/arm-wave-out-wave-waving-world-xm-gif-16263855) · [Arm wave demonstration](https://www.wikihow.com/Do-an-Arm-Wave)

**Solo player adaptation (two beats per sweep).** Step out on the side of the lean, transfer the hips over the stepping skate and let the shoulders follow. Lead the rise with the fingertips, roll the palms over and let the elbows crest last. Open the trailing arm away from the face and save the higher reach for the return sweep. Let the head follow the shoulders into the lean as the smile opens.

Turn the skate back in and gather the feet while bending the knees and folding forward through center. Sit back into the knees first. Keep the shoulders sinking as the hips start to rise, then let the wrists finish the dip. Nod through the bottom and soften the smile. The step, fingertip timing, lower opening reach and expression are adaptations from owner feedback.

**Skates.** Works in a straight glide. The side sway on skates reads as a slow carve. Good for a group of NPC skaters in a line.

**Content.** No flag. Strong positive meaning (community, HBCU culture).

## 7. Lean wit It, Rock wit It and the snap lean (dance)

**Origin.** "Lean wit It, Rock wit It" by Dem Franchize Boyz (Atlanta), 2005 to 2006. Snap music started in Bankhead in the early 2000s. Sources: https://en.wikipedia.org/wiki/Lean_wit_It,_Rock_wit_It and https://en.wikipedia.org/wiki/Snap_music

**Verified.** AJC: the snap dance sways left to right and snaps the fingers at the peak of each lean. Wikipedia (snap music): a lean-back with a finger snap. Source: https://www.ajc.com/life/arts-culture/hip-hop-50/evolution-of-atlantas-hip-hop-dance-crazes/BOICXZM72JD5PF4TQI4D4SWL24/

**BPM.** Estimate 75 to 80. Not verified.

**Not found (2026-11-01).** No tutorial or video in a search gave counts for this dance. The clip follows the AJC and Wikipedia text only: a lean back to the side, a finger snap at the peak beside the hips, and a rock of the knees.

**Animator spec (1 bar loop).**
- Beat 1: lean the Spine back about 15 degrees and to the left. Weight on the LeftFoot. Knees bend.
- Beat 2: snap the fingers of both hands at the peak. Hands at about hip height, elbows bent. Shoulders drop.
- Beat 3: lean back and to the right.
- Beat 4: snap.
- "Rock": between leans, a small forward rock of the Hips.
- Head: tilts back with the lean. A cool, relaxed face.

**Skates.** Works in a glide. Do not lean back more than about 15 degrees, because a quad skater falls backward past that. Add a small forward knee bend to counter the lean.

**Content.** Low risk for the move. The song lyrics are not checked.

## 8. Nae Nae (dance)

**Origin.** Created in Atlanta by We Are Toonz (2013). The AJC lists it. Famous2Most members also claim a part in it. Sources: https://www.ajc.com/life/arts-culture/hip-hop-50/evolution-of-atlantas-hip-hop-dance-crazes/BOICXZM72JD5PF4TQI4D4SWL24/ and https://en.wikipedia.org/wiki/Nae_Nae

**Not verified in this research.** No source in this file describes the body mechanics. The spec below is the common form: one arm up, a side-to-side sway.

**Animator spec (1 bar loop).**
- RightArm: raised above the head, hand open, palm forward. A small wave side to side.
- LeftArm: relaxed at the side, or the hand on the stomach.
- Beats 1 and 2: Hips and shoulders sway to the left. Knees bend.
- Beats 3 and 4: sway to the right.
- Head: a small bob on each beat.

**Skates.** Upper body plus sway, so it works in a glide.

**Content.** Low risk. Silentó used the Nae Nae in "Watch Me (Whip/Nae Nae)" (2015). Silentó was later charged with the murder of his cousin (Business Insider: https://www.businessinsider.nl/rapper-silento-known-for-viral-dance-song-watch-me-whip-nae-nae-charged-with-murdering-his-cousin/). Do not use that song. Do not name Silentó. Credit We Are Toonz.

---

## Moves on hold or not recommended

### Whoop Rico (the user's name: "Whoop Rico")

- **Exists.** The Atlanta duo Famous2Most (Hasani Buchanan and PJ, with Jalen Bear and Rari) say they created the "Whoop Rico", the "Nae Nae", and the "Whip". Sources: https://thesource.com/?p=256488 and https://audibletreats.com/?p=29967
- **Not verified.** We found no description of the body mechanics, no song title, and no year. Do not key it until someone finds a video reference.
- **Content.** No flag found.

### Motorcycle

- "It's Goin' Down" by Yung Joc, 2006. Lean left to right, bounce the shoulders, hands crank like motorcycle handles. Source: AJC (above).
- **Skates.** Very good on skates. Handle crank plus a lean reads as "rev and go".
- **Content.** Lyric check needed. Not checked. The move itself is clean. Good candidate for a 9th slot.

### Laffy Taffy

- D4L, 2005, number 1 on the Billboard Hot 100 in January 2006. Secondhand sources describe hip shakes and air punches. Source: https://www.xxlmag.com/d4l-laffy-taffy-no-1-billboard-hot-100/
- **Content flag.** The lyrics are sexual. "D4L" means "Down 4 Life". Do not use the song or the name. A generic hip-shake plus punch is acceptable.

### Rock Yo Hips

- Crime Mob featuring Lil Scrappy, released August 29, 2006. Source: https://en.wikipedia.org/wiki/Rock_Yo_Hips
- **Content flag.** The group name contains "Crime". The song is sexual. Do not use the song, the group name, or the move name. A generic hip rock is acceptable.

### Hit Dem Folks

- Bankroll Fresh, 2015. Source: AJC (above).
- **Content flag: exclude.** "Folks" is a common term for the Folk Nation gang alliance. The name and the hand gestures can read as gang signs. Bankroll Fresh died from gunfire in 2016 (from general knowledge; not verified in this research). A city government would not accept it.

### Dab

- Migos, 2015. Source: AJC (above).
- **Content flag.** "Dab" is also slang for a cannabis concentrate. Low to medium risk. Not recommended for official content.

### Crank That (Soulja Boy)

- Soulja Boy, late 2007, Atlanta scene. Source: https://en.wikipedia.org/wiki/Snap_music
- **Content flag.** A lyric in the song has a sexual slang meaning. Do not use the song or the "Superman" name.

### Not Atlanta

- **Stanky Legg.** GS Boyz, from Arlington, Texas (2008). Not Atlanta. From general knowledge; not verified in this research.
- **Dougie.** Popularized in Dallas ("My Dougie" by Lil Wil, 2007), named after Doug E. Fresh. Not Atlanta. From general knowledge; not verified in this research.

### The Yank

- Not verified. One blog mentions "Crank Dat Yank" by Camp22 as one of many local Atlanta "crank that" dances. No mechanics found. Source: https://snobhop.substack.com/p/the-snap-effect-when-atlanta-took

### Rink terms that we could not verify

- **Snake walk.** Atlanta Magazine says Usher and Jermaine Dupri do "the snake walk" at Cascade. No mechanics found. Source: https://www.atlantamagazine.com/50bestthingstodo/roll-soul-cascade-skating-rink/
- **The Chicken, "chicken scratch", "Jackknife".** No source ties these names to Atlanta rink skating. Do not use them as ATL moves. (Note: the "Jack Leg" is an Ohio stride move, not an ATL move. Source: https://www.usarollersports.org/culture-roll)
- **Golden Glide and Skate-Town.** We found no move lists from these rinks. Golden Glide (Decatur) news only: https://www.ajc.com/arts-entertainment/2026/09/atlanta-roller-derby-tries-to-save-decaturs-legendary-golden-glide/

## Open items

1. Find a video reference for ATL Rydin, the Cross Step, and the snake walk. Ask the real skaters in the move-set review (AGENTS.md rule).
2. Find a video reference for the Whoop Rico.
3. Do a lyric check on any song before the game licenses it.
4. Measure the BPM of each licensed track. Set the clip loop length to 2 bars at that BPM.
