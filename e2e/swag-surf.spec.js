import { expect, test } from "@playwright/test";

const surf = "dance_swagsurf";
const span = values => Math.max(...values) - Math.min(...values);
const midpoint = (frame, part) => (frame.limbs[0][part].z + frame.limbs[1][part].z) / 2;
const support = frame => Math.min(...frame.limbs.map(limb => limb.gap));

// Central differences at 60 Hz, in the moving skater's frame. Take the worse
// wrist so one smooth arm cannot hide a pop in the other.
function acceleration(frames, index) {
  return Math.max(...[0, 1].map(side => {
    const hand = i => frames[i].limbs[side].hand;
    const change = axis => hand(index + 1)[axis] - 2 * hand(index)[axis] + hand(index - 1)[axis];
    return Math.hypot(change("x"), change("y"), change("z")) * 60 ** 2;
  }));
}

function measure(frames, beatsPerSide) {
  const cycle = frames.filter(f => f.phase >= 2 && f.phase < 6);
  const hip = f => f.hips.z - midpoint(f, "foot");
  const shoulder = f => midpoint(f, "shoulder") - midpoint(f, "foot");
  const turns = [];
  for (let beat = 2; beat < 6; beat += beatsPerSide) {
    const side = cycle.filter(f => f.phase >= beat && f.phase < beat + beatsPerSide);
    const low = side.reduce((a, b) => a.hips.y < b.hips.y ? a : b);
    const peak = side.reduce((a, b) => Math.abs(hip(a)) > Math.abs(hip(b)) ? a : b);
    const reversal = side.filter(f => Math.abs(f.phase - peak.phase) <= 0.1);
    turns.push({
      dip: low.phase - beat, hip: hip(peak), shoulder: shoulder(peak),
      acceleration: Math.max(...reversal.map(f => acceleration(frames, frames.indexOf(f)))),
    });
  }
  return { hips: span(cycle.map(hip)), shoulders: span(cycle.map(shoulder)), turns };
}

function checkStep(sweep, beat, sign, crest) {
  const lead = sign === 1 ? 1 : 0;
  const opening = sweep.filter(f => f.phase < beat + 0.6);
  const lift = Math.max(...opening.map(f => f.limbs[lead].gap));
  // The first step blends out of Push or Coast, sometimes already wide.
  expect(lift).toBeGreaterThan(beat === 0 ? 0.06 : 0.10);
  const reach = sign * crest.limbs[lead].foot.z;
  expect(reach).toBeGreaterThan(0.34);
  expect(reach - sign * sweep.at(-1).limbs[lead].foot.z).toBeGreaterThan(0.24);
  expect(sign * crest.hips.z).toBeGreaterThan(0.23);
  expect(sign * midpoint(crest, "shoulder")).toBeGreaterThan(0.34);
  const planted = sweep.filter(f => f.phase >= beat + 0.6).flatMap(f => f.limbs);
  expect(Math.max(...planted.map(l => l.gap))).toBeLessThan(0.005);
  if (beat > 0) expect(Math.max(...opening.map(f => f.limbs[1 - lead].gap))).toBeLessThan(0.005);
}

// The fingers point up during the rise, then fold over the crest while
// the elbow is still rising. Check each arm on both sides of the sway.
function checkWave(sweep, beat) {
  const rising = sweep.find(frame => frame.phase >= beat + 0.45);
  const falling = sweep.find(frame => frame.phase >= beat + 1.25);
  for (const [side, arm] of rising.limbs.entries()) {
    const down = falling.limbs[side];
    expect(arm.tipHeight - arm.hand.y).toBeGreaterThan(0.075);
    expect(down.hand.y - down.tipHeight).toBeGreaterThan(0.065);
    const peak = height => sweep.reduce((a, b) =>
      height(a.limbs[side]) > height(b.limbs[side]) ? a : b).phase;
    const wrist = peak(limb => limb.hand.y);
    expect(wrist - peak(limb => limb.tipHeight)).toBeGreaterThan(0.03);
    expect(peak(limb => limb.elbow.y)).toBeGreaterThan(wrist);
  }
}

// Each visible fingertip moves relative to its own wrist. A rotating
// palm with rigid fingers would still pass the hand-height checks.
function checkFingers(crest, second) {
  for (const [side, arm] of crest.limbs.entries()) {
    for (const [index, tip] of arm.fingers.entries()) {
      const travel = second.map(frame => {
        const end = frame.limbs[side].fingers[index];
        return Math.hypot(end.x - tip.x, end.y - tip.y, end.z - tip.z);
      });
      expect(Math.max(...travel)).toBeGreaterThan(0.015);
    }
  }
}

function checkFollowThrough(sweep, crest, dip, sign) {
  const peak = part => sweep.reduce((a, b) => sign * a[part] > sign * b[part] ? a : b);
  const head = peak("headTilt");
  const lag = head.phase - peak("chestTilt").phase;
  expect(lag).toBeGreaterThan(0.12);
  expect(lag).toBeLessThan(0.4);
  expect(head.chin - dip.chin).toBeGreaterThan(0.38);
  expect(crest.expression - dip.expression).toBeGreaterThan(0.16);
  const top = Math.max(...sweep.flatMap(f => f.limbs.map(arm => arm.tipHeight - f.headHeight)));
  if (sign > 0) expect(top).toBeLessThan(0.20);
  else expect(top).toBeGreaterThan(0.20);
}

function checkSweep(frames, beat, sign) {
  const sweep = frames.filter(f => f.phase >= beat && f.phase < beat + 2);
  const height = f => (f.limbs[0].hand.y + f.limbs[1].hand.y) / 2;
  const crest = sweep.reduce((a, b) => height(a) > height(b) ? a : b);
  // The hands can start below the dip in the incoming Coast pose.
  const second = sweep.filter(f => f.phase >= beat + 1);
  const dip = second.reduce((a, b) => height(a) < height(b) ? a : b);
  const low = second.reduce((a, b) => a.hips.y < b.hips.y ? a : b);
  checkStep(sweep, beat, sign, crest);
  checkWave(sweep, beat);
  checkFingers(crest, second);
  checkFollowThrough(sweep, crest, dip, sign);
  // The shoulders keep descending as the hips rise through center.
  const shoulders = f => (f.limbs[0].shoulder.y + f.limbs[1].shoulder.y) / 2;
  const fold = second.reduce((a, b) => shoulders(a) < shoulders(b) ? a : b);
  expect(low.phase - beat).toBeCloseTo(1.62, 1);
  expect(crest.phase - beat).toBeGreaterThan(0.7);
  expect(crest.phase - beat).toBeLessThan(0.9);
  expect(crest.hips.y - low.hips.y).toBeGreaterThan(0.24);
  expect(shoulders(crest) - shoulders(fold)).toBeGreaterThan(0.28);
  expect(Math.abs(low.hips.z)).toBeLessThan(0.04);
  expect(fold.phase - low.phase).toBeGreaterThan(0.05);
  expect(fold.phase - low.phase).toBeLessThan(0.15);
  expect(dip.phase - fold.phase).toBeGreaterThan(0.05);
  expect(dip.phase - fold.phase).toBeLessThan(0.17);
  expect(height(crest) - height(dip)).toBeGreaterThan(0.6);
  expect(sign * midpoint(crest, "hand")).toBeGreaterThan(0.55);
  expect(Math.abs(midpoint(dip, "hand"))).toBeLessThan(0.10);
  for (const arm of crest.limbs) expect(arm.hand.y - arm.shoulder.y).toBeGreaterThan(sign > 0 ? 0.10 : 0.15);
  for (const arm of dip.limbs) expect(arm.hand.y - arm.shoulder.y).toBeLessThan(-0.24);
  return { crest: crest.phase - beat, dip: dip.phase - beat, wristDrop: height(crest) - height(dip) };
}

async function replay(page, options) {
  return page.evaluate(async params => {
    const { surfReplay } = await import("/scripts/stride/surf-replay.js");
    return surfReplay(params);
  }, options);
}

function checkTransitions(frames, push, exit, scores = 3) {
  const interrupt = exit === "jump";
  const start = frames.findIndex(f => f.clip === surf);
  const end = frames.findIndex(f => f.phase > 0 && f.clip !== surf);
  expect(frames[start - 1].clip).toBe(push ? "push" : "coast");
  expect(frames[end].clip).toBe(exit);
  expect(frames.filter(f => f.points).map(f => f.points)).toEqual(interrupt ? [] : Array(scores).fill(150));
  expect(Math.min(...frames.map(support))).toBeGreaterThanOrEqual(-0.005);
  const grounded = interrupt ? frames.slice(start, end) : frames.slice(start);
  expect(Math.max(...grounded.map(support))).toBeLessThan(0.005);
  if (interrupt) expect(frames.some(f => f.clip === "land")).toBe(true);
}

for (const skater of ["nia", "marcus"]) {
  for (const small of [false, true]) {
    test(`${skater} Swag Surf on the ${small ? "compact" : "desktop"} rig`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.route("**/blank.html", route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
      await page.goto("/blank.html");
      // A short coast after the final repeat reaches idle during the blend.
      const stop = await replay(page, { skater, small, bpm: 100, speed: 7 });
      checkTransitions(stop, false, "coast");
      expect(stop.at(-1).clip).toBe("idle");
      for (const bpm of [90, 115, 130]) {
        const options = { skater, small, bpm };
        const tap = await replay(page, { ...options, tap: true });
        checkTransitions(tap, false, "coast", 1);
        checkSweep(tap, 0, 1);
        const before = measure(await replay(page, { ...options, original: true }), 1);
        for (const push of [false, true]) {
          const frames = await replay(page, { ...options, push });
          checkTransitions(frames, push, "coast");
          checkTransitions(await replay(page, { ...options, push, interrupt: true }), push, "jump");
          const after = measure(frames, 2);
          const sweeps = [checkSweep(frames, 0, 1), checkSweep(frames, 2, -1), checkSweep(frames, 4, 1)];
          if (!push) {
            const rounded = (_, value) => typeof value === "number" ? Number(value.toFixed(3)) : value;
            console.log(skater, small, bpm, JSON.stringify({ before, after, sweeps }, rounded));
          }
          expect(after.hips).toBeGreaterThan(0.22);
          expect(after.shoulders).toBeGreaterThan(0.40);
          for (const [index, turn] of after.turns.entries()) {
            const sign = index === 0 ? -1 : 1;
            const sameSide = before.turns.filter(original => original.hip * sign > 0);
            expect(turn.hip * sign).toBeGreaterThan(0.10);
            expect(turn.shoulder * sign).toBeGreaterThan(0.18);
            expect(turn.acceleration).toBeLessThan(Math.max(...sameSide.map(original => original.acceleration)));
          }
          const steady = frames.filter(f => f.phase >= 1 && f.phase < 6);
          const nod = steady.slice(1).map((frame, i) => Math.abs(frame.chin - steady[i].chin));
          expect(Math.max(...nod) * 3600 / bpm).toBeLessThan(1.5);
          const limbs = steady.flatMap(f => f.limbs);
          expect(limbs.every(l => l.kneeBend > 30 && l.kneeBend < 105)).toBe(true);
          expect(limbs.every(l => l.elbowBend > 25 && l.elbowBend < 105)).toBe(true);
          // Include both repeat seams. Express acceleration in metres per beat squared.
          const peak = Math.max(...steady.slice(1, -1).map((_, i) => acceleration(steady, i + 1)));
          expect(peak * (60 / bpm) ** 2).toBeLessThan(10);
        }
      }
    });
  }
}
