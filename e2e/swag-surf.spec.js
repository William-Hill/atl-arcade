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

function measure(frames) {
  const cycle = frames.filter(f => f.phase >= 2 && f.phase < 6);
  const hip = f => f.hips.z - midpoint(f, "foot");
  const shoulder = f => midpoint(f, "shoulder") - midpoint(f, "foot");
  const turns = [2, 3, 4, 5].map(beat => {
    const side = cycle.filter(f => Math.floor(f.phase) === beat);
    const low = side.reduce((a, b) => a.hips.y < b.hips.y ? a : b);
    const peak = side.reduce((a, b) => Math.abs(hip(a)) > Math.abs(hip(b)) ? a : b);
    const reversal = side.filter(f => Math.abs(f.phase - peak.phase) <= 0.1);
    return {
      dip: low.phase - beat, hip: hip(peak), shoulder: shoulder(peak),
      acceleration: Math.max(...reversal.map(f => acceleration(frames, frames.indexOf(f)))),
    };
  });
  return { hips: span(cycle.map(hip)), shoulders: span(cycle.map(shoulder)), turns };
}

async function replay(page, options) {
  return page.evaluate(async params => {
    const { surfReplay } = await import("/scripts/stride/surf-replay.js");
    return surfReplay(params);
  }, options);
}

function checkTransitions(frames, push, exit) {
  const interrupt = exit === "jump";
  const start = frames.findIndex(f => f.clip === surf);
  const end = frames.findIndex(f => f.phase > 0 && f.clip !== surf);
  expect(frames[start - 1].clip).toBe(push ? "push" : "coast");
  expect(frames[end].clip).toBe(exit);
  expect(frames.filter(f => f.points).map(f => f.points)).toEqual(interrupt ? [] : [150, 150, 150]);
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
        const before = measure(await replay(page, { ...options, original: true }));
        for (const push of [false, true]) {
          const frames = await replay(page, { ...options, push });
          checkTransitions(frames, push, "coast");
          checkTransitions(await replay(page, { ...options, push, interrupt: true }), push, "jump");
          const after = measure(frames);
          if (!push) {
            const rounded = (_, value) => typeof value === "number" ? Number(value.toFixed(3)) : value;
            console.log(skater, small, bpm, JSON.stringify({ before, after }, rounded));
          }
          expect(after.hips).toBeGreaterThan(0.22);
          expect(after.shoulders).toBeGreaterThan(0.40);
          for (const [index, turn] of after.turns.entries()) {
            const sign = index % 2 === 0 ? 1 : -1;
            expect(turn.hip * sign).toBeGreaterThan(0.10);
            expect(turn.shoulder * sign).toBeGreaterThan(0.18);
            expect(turn.dip).toBeCloseTo(0.4, 1);
            expect(turn.acceleration).toBeLessThan(before.turns[index].acceleration);
          }
          const steady = frames.filter(f => f.phase >= 1 && f.phase < 6);
          const limbs = steady.flatMap(f => f.limbs);
          expect(Math.max(...limbs.map(l => l.gap))).toBeLessThan(0.005);
          expect(limbs.every(l => l.kneeBend > 40 && l.kneeBend < 100)).toBe(true);
          expect(limbs.every(l => l.elbowBend > 45 && l.elbowBend < 105)).toBe(true);
          expect(Math.max(...limbs.map(l => Math.abs(l.elbow.y - l.shoulder.y)))).toBeLessThan(0.10);
          expect(Math.min(...limbs.map(l => l.elbow.y - l.hand.y))).toBeGreaterThan(0.05);
          // Include both repeat seams. Express acceleration in metres per beat squared.
          const peak = Math.max(...steady.slice(1, -1).map((_, i) => acceleration(steady, i + 1)));
          expect(peak * (60 / bpm) ** 2).toBeLessThan(10);
        }
      }
    });
  }
}
