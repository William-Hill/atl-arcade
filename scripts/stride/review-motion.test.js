import { expect, test } from "vitest";
import { checkMotion } from "./review-motion.js";

const grind = { clip: "grind_soul", hold: 2, script: [{ frames: 6 }] };
const rows = [
  { clip: "push" },
  { clip: grind.clip, state: "grind", grindTime: 0 },
  { clip: grind.clip, state: "grind", grindTime: 0.36 },
  { clip: "jump" },
  { clip: "land" },
  { clip: "coast" },
];

test("the grind sample needs a settled approach and the right recovery", () => {
  expect(checkMotion("nia", grind, rows, 3).ticks).toBe(2);
  expect(() => checkMotion("nia", { ...grind, hold: 1 }, rows, 2)).toThrow();
  expect(() => checkMotion("marcus", grind, rows, 3)).toThrow();
  expect(() => checkMotion("nia", grind, rows.with(3, { clip: "bail" }), 3)).toThrow();
});

test("the trace includes scoring and the full entry", () => {
  const digest = input => checkMotion("nia", grind, input, 3).traceSha256;
  expect(digest(rows)).not.toBe(digest(rows.with(0, { ...rows[0], pending: 10 })));
  expect(() => digest(rows.with(0, { clip: "coast" }))).toThrow();
});

test("a manual needs two uninterrupted cycles followed by a clean exit", () => {
  const manual = { clip: "manual", hold: 35, script: [{ frames: 122 }] };
  const trace = [{ clip: "push" }, ...Array(120).fill({ clip: "manual", state: "rolling" }),
    { clip: "coast", manualExit: "clean" }];
  expect(checkMotion("nia", manual, trace, 36).ticks).toBe(120);
  expect(() => checkMotion("nia", manual, trace.with(80, { clip: "coast" }), 36)).toThrow();
  expect(() => checkMotion("nia", manual, trace.with(-1, { clip: "coast" }), 36)).toThrow();
});
