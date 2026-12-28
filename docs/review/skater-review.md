# Real skater review (M2-05, #22)

- **Status: open, v1.0.0.** Owner decision on #22 (2026-11-23): the real skater review stays open for Version 1. The agent content checklist (`docs/review/content-checklist.md`) covers the pitch.
- **Rule (`AGENTS.md`):** real skaters review the move set before release.
- **Goal:** real Atlanta roller skaters check that each move name, each animation and the rink feel are correct and respectful. Record each reviewer and each result.

## v1.0.0 session status · 2026-12-28

Move inventory at `10917229`. The rink and results are available at `46faf8df`. No consented Atlanta skater or dancer verdict is recorded. Reuse #595 and #116 sessions only within their permissions. Record the tested SHA, flags, date, consented handle or anonymous session ID and outcome per reviewer. Keep recording permissions separate from credit. Link each concern to a fix and retest or record why it remains open.

Compare both skaters on default settings first. Log `?dancetrial=1` and `?trickpreview=1` separately if used. See [rolling trials](dance-trials.md) and [eight-count review](marcus-atl-rydin.md). Ask about the six entries without sources in `src/content/dance-origins.js` (Toe Spin, Smooth Quad, Sit Spin, Drumline Count, Jam Step and Jam Groove).

## Reviewers

| Name (or handle, with consent) | Skate style and home rink | Years on skates | Date | Build or URL | Consent to credit (yes / no) |
|---|---|---|---|---|---|
| | | | | | |
| | | | | | |
| | | | | | |

## How to run a session

1. Open the build with a clear day: `/?level=beltline-eastside&weather=clear&time=14`.
2. Let the reviewer play 10 minutes with no help. Then show each move below.
3. For each move, ask: Is the name correct? Does the motion look right on skates? Is it respectful? Would you change it?
4. Write the result in the table: **OK**, **Change** (with the change), or **Remove**.
5. Record any new move the reviewer wants, with its name and a source (a video or a rink).

## Move list

Use T for the current trick list. Default controls come from `src/input/bindings.js`, `src/sim/skate/tricks.js` and `src/input/one-button.js`. For one-button dances, tap TRICK on the ground away from rails to cycle the set. Record each variant separately.

### Skating

| Move | Input (keyboard) | Notes for the reviewer | Result | Reviewer notes |
|---|---|---|---|---|
| Push and stride | W or Shift | ATL stride with the carve step on beat 2 (Nia), crossover carves (Marcus) | | |
| Carve and turn | A / D or arrows | Lean into the turn | | |
| Skate backward | R | Switch between forward and backward | | |
| Brake | S or Down | Toe-stop drag (Marcus) | | |
| Idle | none | Nia: hand on the hip, toe tap, head nod. Marcus: drum count | | |

### Air and grind

| Move | Input | Points | Notes for the reviewer | Result | Reviewer notes |
|---|---|---|---|---|---|
| Hop | Space | 50 | Jump on flat ground or off a grind | | |
| Ramp Air | Space at a kicker | 100 | Launch off a kicker or a ramp | | |
| Vert Air | Ride up a quarter pipe | 200 | Air over the quarter pipe lip | | |
| Rail Grind | Hold F near a rail | 100 + 35 per meter + stance bonus | Is a grind on roller skates named and shown correctly? | | |
| Ledge Grind | Hold F near a ledge or curb | 100 + 35 per meter + stance bonus | Same question | | |
| Long Rail Grind / Long Ledge Grind | A grind of 10 m or more | | The "Long" name | | |
| Grabs | Q in air | varies | Mute, Japan, Side, Rocket and Tuck Knee | | |
| Stances | F at snap | varies | Neutral, Soul, Unity, Makio and Royale | | |
| Manual / Toe Roll | Hold F away from rails, neutral / fresh Up | varies | Balance, links and exits | | |

### Style moves · Q (TRICK) and E (SPIN)

| Move | Button | Skaters | Atlanta source | Result | Reviewer notes |
|---|---|---|---|---|---|
| Bankhead Bounce | Q (Nia), one-button (Marcus) | Nia, Marcus | Wikipedia, AJC, STEEZY | | |
| Walk It Out | Left + Q | Nia, Marcus | KAXE, AJC, STEEZY, Howcast | | |
| The Prep | Right + Q | Nia, Marcus | USA Roller Sports | | |
| Swag Surf | Up + Q (Nia), Q (Marcus) | Nia, Marcus | Wikipedia, uDiscover, HAS Dance University | | |
| Snap Lean | Down + Q (Nia), one-button (Marcus) | Nia, Marcus | Wikipedia, AJC (text only, no video) | | |
| Crisscross (Cross Step) | E | Nia, Marcus | USA Roller Sports (name only, no steps) | | |
| Smooth Quad | Right + E | Nia, Marcus | No Atlanta source | | |
| Jam Groove | One-button | Marcus | No Atlanta source (Tripo motion) | | |
| Drumline Count | Up + Q | Marcus | No Atlanta source (Meshy text to motion) | | |
| Jam Step | Down + Q | Marcus | No Atlanta source (Meshy text to motion) | | |
| Toe Spin | Left + E | Nia, Marcus | Rink move | | |
| Sit Spin | Down + E (Spin) | Nia, Marcus | Rink move | | |
| A-Town Stomp | One-button | Marcus | See `src/content/dance-origins.js` | | |
| ATL Rydin | Up + E (Spin) | Nia, Marcus | USA Roller Sports (name), [Marcus eight-count review](marcus-atl-rydin.md) | | |

Moves that are not in the game, by decision: Whoop Rico (no source for the steps), Nae Nae (clip exists, not in `STYLE`), and the moves with a content flag in `docs/characters/atl-dance-references.md`. Ask the reviewers which ATL moves are missing (for example the snake walk).

### The rink and the run

| Item | Question | Result | Reviewer notes |
|---|---|---|---|
| Opt-in Rink #19 | Try `?level=rink` and a timed Eastside finish with `?level=beltline&rink=1`. Record the build and entry option. Do the floor, crowd, callouts, accents and timing feel right together? | | |
| Contact responses | Check wall slides, glances, bonks, hard landings and missed rails on both skaters (#107). | | |
| Beat bonus | Does landing moves on the beat feel like rink skating? | | |
| Music | Do the four tracks in `assets/music/tracks.json` and the beat accents (#503) fit the rink and trail? | | |
| Skaters | Do Nia and Marcus look and move like Atlanta skaters (outfit, skates, stance)? | | |
| Words | Are the HUD words ("SKATE!", "NICE COMBO" to "ATL LEGEND", "SPOT CLAIMED") right for skaters? | | |
| Goals | Are the targets (6,000 score, 1,000 combo, 2 gaps) fair for a new player? | | |

## Outcome

| Date | Reviewers | Moves OK | Moves to change | Moves to remove | Issues opened |
|---|---|---|---|---|---|
| | | | | | |

Open an issue with the labels `review` and `P1` for each change or removal, and link it here. #22 closes when every flagged item is fixed or recorded with a reason.
