# Landing reads (#481)

Evidence from `e2e/landing-reads.spec.js` (headless Chromium, SwiftShader, high tier, toon look, 960 x 540).

| File | Content |
|---|---|
| `cases.json` | The 3 matched cases in 3 runs: effects on, reduced motion, `?fx=0`. Event ticks, particle counts, sound counts, end score. |
| `sounds.json` | The numbers of the 3 sounds from an offline render. |
| `clean.wav`, `hard.wav`, `bail.wav` | The 3 sounds (see `provenance.json`). |
| `e2e/__screenshots__/landing-reads-*-motion.jpg` | The pictures with the effects, 6 ticks after each event. |
| `e2e/__screenshots__/landing-reads-*-reduced.jpg` | The same ticks with prefers-reduced-motion. |

The camera is 0.35 m above the ground and 3.2 m to the side of the skater.

## The cue that tells the three apart

| Read | Sound | Particles (off with reduced motion and on the low tier) | Pose (exists) |
|---|---|---|---|
| Clean | 2 bright clacks, 60 ms apart. Length 0.09 s. Peak 0.34. | A small dust puff (exists, #105). | `land` |
| Hard | 1 low hit with a dull noise. No clack. Length 0.17 s. Peak 0.57. Bright part 0.006 (clean: 0.16). | A large dust puff and the impact frame (exist), and a flat ring on the ground (new). | `land` |
| Bail | No hit. A noise band and a tone that fall for 0.34 s. | A skid: a line of low puffs behind the skater (new). | `bail` |

The sound is the cue that stays in each condition. With reduced motion and no sound, the clean landing and the hard landing show the same `land` pose: the pictures `landing-reads-clean-touchdown-reduced.jpg` and `landing-reads-hard-touchdown-reduced.jpg` differ only in the place. The bail has its own pose and the bank number on the HUD.

Clip note for #107: a hard landing needs a deeper leg compression and a slower extension than the `land` clip, so the pose is a cue when the sound is off and motion is reduced.

## Not verified

- No person heard the sounds. The numbers are from a render, not from an ear.
- No person played. No physical phone.
- The pbr look and the phone tier did not run in this spec. Vitest covers the tier rows.
