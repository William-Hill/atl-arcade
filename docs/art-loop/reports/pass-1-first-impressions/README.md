# Skate ATL · First impressions · #633

A first-time rider sees the push cue while the count runs. Discovery still happens on arrival. The Freedom Parkway Bridge banner waits for the count, the initial movement lesson and any higher priority message. If the player stays still for six seconds of play, the banner takes its turn, then the push cue returns. The claim replaces an obsolete pending find if the rider completes the challenge first.

## Matched openings

In each pair the left link shows ca379814 and the right link shows this pass. Coverage is the intersection of the bridge banner and the push prompt divided by the area of the visible prompt. Each fresh browser context used the title at `?level=beltline&intro=1` with `&run=free` for the untimed run. The matched capture adds `&quality=phone&governor=0&weather=clear&time=14` or `&quality=high&governor=0&weather=clear&time=14` on desktop. The regression test also checks the unmodified opening URLs. Skip the flight with Space, then tap or click Start. Sample at the first opportunity at least 800 ms after pointer down, freeze the game frame and take a screenshot. The [measurements](measurements.json) include actual timestamps, load times and rectangles in CSS pixels.

| View | Timed run | Free run | Coverage in both modes |
| --- | --- | --- | --- |
| Touch landscape · 844 × 390 | [Before](base-landscape-timed.jpg) · [After](after-landscape-timed.jpg) | [Before](base-landscape-free.jpg) · [After](after-landscape-free.jpg) | 100% → 0% |
| Touch portrait · 390 × 844 | [Before](base-portrait-timed.jpg) · [After](after-portrait-timed.jpg) | [Before](base-portrait-free.jpg) · [After](after-portrait-free.jpg) | 74.16% → 0% |
| Desktop · 1280 × 720 | [Before](base-desktop-timed.jpg) · [After](after-desktop-timed.jpg) | [Before](base-desktop-free.jpg) · [After](after-desktop-free.jpg) | 0% → 0% |

The regression also checks the countdown, the [portrait](cue-find-390.jpg) and [landscape](cue-find-844.jpg) find, the restored cue, event counts and the timed and free challenge text. A separate ride hops through the actual bridge gap. It checks one discovery, one claim, the run gap, the bank and the 200-point medal credit.

## Practice park

Compare the [original title](base-portrait-title.jpg) with the new lesson button in [portrait](after-portrait-title.jpg) and [landscape](after-landscape-title.jpg). Settings offers both a location switch and the combo lesson. The lesson uses free skate, faces the existing straight rail from eight metres away and reads the normal scoring events. Retry resets the run. Skip and Free skate leave the player on the course.

| Scripted checkpoint | Tick at 60 Hz | Game time |
| --- | ---: | ---: |
| First push registered | 1 | 0.017 s |
| First positive speed | 4 | 0.067 s |
| Snap onto rail | 88 | 1.467 s |
| Jump off | 116 | 1.933 s |
| Touchdown | 152 | 2.533 s |
| Dance input | 166 | 2.767 s |
| Third scored link | 242 | 4.033 s |
| [Bank 1,338 points](cue-done-1280.jpg) | 289 | 4.817 s |

The [simulation test](../../../../src/ui/practice.test.js) and [browser spec](../../../../e2e/first-impressions.spec.js) use the same route. Push through tick 115, hold grind on ticks 81–115, jump for one tick, coast for 49, tap the first dance for one and coast for 150. Nia registers the push at tick 1 and starts moving at tick 4. Marcus reaches the rail one tick later than Nia at tick 89. The browser recorded three links worth 446 before the normal ×3 multiplier. The time origin is the start of scripted input, excluding loading and menus.

A second ride sends Chromium touch events to the actual stick and buttons. It stops the game clock between inputs to inspect the screen and remove driver latency. Beat timing and scores can differ from the fixed script. See [push](touch-push-390.jpg), [approach](touch-grind-667.jpg), [rail exit cue](touch-jump-844.jpg), [rollout](touch-dance-390.jpg), [third link](touch-linked-360.jpg) and [bank](touch-done-390.jpg).

## Visual review and iteration

The [design audit](../../../../production/audits/2026-11-13-design-audit/REPORT.md) identified the risk of asking players to dance in midair. The lesson previews the dance during the jump and asks for it after touchdown. The [trick HUD guide](../../../ux/trick-hud.md) and existing stage and scoring tests informed the chip, multiplier, remapping and one-button cues.

The initial landscape adjustment cleared the banner but left a cramped rail label beside Retry at 667 × 375. The portrait combo reached the skater selector, and Switch was too close to the rider at 360 × 640. Moving the controls revealed a three-pixel intersection between the Switch and Grind boxes. The revised card has more space in landscape. The short portrait layout separates the controls and gives the active combo its own space. During the lesson, the extra stance diagram yields to the instruction, leaving the flick ring and Full Screen visible. A longer beat grade exposed a further collision with the style meter. In portrait practice the meter now uses the empty space below the skater picker.

The browser checks visible message and control rectangles plus a projected central region covering 84% of the rider’s height. Screenshots complement that approximation, particularly for arms, skates and animation edges.

## Matched ride performance

Headless Chromium via Playwright 1.63.0 with `channel: "chromium"`, `--use-angle=metal` and `--autoplay-policy=no-user-gesture-required` on Apple M4 Max with ANGLE Metal, DPR 1, Vite on localhost port 5211, clear weather, 14:00 and the governor off. The phone tier used touch emulation and lite PBR. Desktop used high quality and full PBR. The comparison used the shared exclusive verification lock for each capture batch. A preliminary after-capture coincided with follow-up touch checks, so the full after-capture was repeated with no other pass 1 browser work. The table uses that repeat.

Load time runs from navigation to game ready, model loaded and more than four game frames. After the opening capture, wait 8.5 seconds, reset to spawn and hold push for 360 fixed simulation ticks in the timed run. Measure consecutive animation-frame timestamps inside that ride. Percentiles use nearest rank. The four rides ended at the same position, rounded to (343.981, 24.060, −58.545).

To repeat the steady sample in the loaded game, invoke this in the page after settling. The last simulation tick can fall between two animation frames.

```js
const dt = []
let last
let running = true
function measure(now) {
  if (last !== undefined) dt.push(now - last)
  last = now
  if (running) requestAnimationFrame(measure)
}
requestAnimationFrame(measure)
const end = await window.__atl.runScript([{ frames: 360, input: { push: true } }])
running = false
const sorted = dt.slice().sort((a, b) => a - b)
const percentile = p => sorted[Math.ceil(p * dt.length) - 1]
console.log(end.position, dt.length, 1000 * dt.length / dt.reduce((a, b) => a + b, 0),
  percentile(0.95), percentile(0.99), percentile(1), dt.filter(t => t > 25).length)
```

| Tier and revision | Load (s) | Intervals | Mean FPS | p95 (ms) | p99 (ms) | Worst (ms) | Over 25 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| High desktop · base | 8.58 | 359 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |
| High desktop · after | 3.30 | 359 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |
| Emulated phone · base | 5.92 | 355 | 59.33 | 16.8 | 16.8 | 83.2 | 1 |
| Emulated phone · after | 2.81 | 355 | 59.01 | 16.8 | 16.8 | 116.6 | 1 |

Both hardware averages cleared 55 FPS. Desktop reached the 60 FPS target. The emulated phone had one long interval in each ride and the worst interval increased by 33.4 ms. One short ride per tier cannot establish a performance trend. Loading was measured separately and cache state was uncontrolled.

The separate software diagnostic ran the baseline landscape route with SwiftShader. Its 71 intervals all exceeded 25 ms, averaging 1.03 FPS with p95 1,349.9 ms and p99 and maximum 6,199.8 ms. The software run stopped after that case. All paired figures above use the hardware renderer.

## Verification and limits

The full Vitest run passed 3,274 tests across 241 files with three workers and a 30-second timeout. The production build succeeded with Vite’s warning about chunks above 500 kB. Only the new Playwright spec ran. All 12 tests passed in headless Chromium, followed by the three affected touch checks after the last meter adjustment. The full Playwright suite was intentionally excluded.

No external judge or human playtester participated in this local review. These scripted runs measure the route and UI. Whether a new player learns the line in three minutes remains open for #266. The short Mac samples cannot establish sustained frame rates, physical phone usability or thermal behaviour. Those checks remain with #597. The controller test injects a standard gamepad.
