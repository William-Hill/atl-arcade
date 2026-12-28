// #510. Check a complete, uninterrupted hold and its exit. The sampled
// clip is the one the game actually played, including its blend choices.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

export function checkMotion(player, test, rows, sample) {
  const { clip, hold, script } = test;
  const transitions = rows.flatMap((row, i) => rows[i - 1]?.clip === row.clip ? [] : [[i + 1, row.clip]]);
  const target = transitions.findIndex(t => t[1] === clip);
  assert.equal(rows.length, script.reduce((n, e) => n + e.frames, 0));
  assert(rows.slice(0, sample).some(r => r.clip === "push" || r.clip === "push_relaxed"));
  assert(target > 0 && target < transitions.length - 1, clip + " must enter and leave");
  const ticks = transitions[target + 1][0] - transitions[target][0];
  assert(ticks >= hold && sample === transitions[target][0] + hold - 1);
  assert.equal(rows[sample - 1].clip, clip);
  assert.equal(rows.at(-1).clip, "coast");
  assert(!rows.some(r => ["bail", "land_stumble", "bonk"].includes(r.clip)), "unclean exit from " + clip);
  if (clip.startsWith("manual")) {
    assert.equal(rows[sample - 1].state, "rolling");
    assert(ticks >= 120, "two consecutive manual cycles required");
    assert(rows.slice(sample).some(r => r.manualExit === "clean"));
  } else {
    const grind = clip.startsWith("grind_");
    assert.equal(rows[sample - 1].state, grind ? "grind" : "air");
    if (grind) {
      assert(rows[sample - 1].grindTime >= 0.35);
      assert.equal(transitions[target + 1][1], "jump");
    }
    const landing = player === "marcus" && grind ? "land_hard" : "land";
    assert(rows.slice(sample).some(r => r.clip === landing), clip + " needs " + landing);
  }
  return { ticks, transitions, sample, traceSha256: createHash("sha256").update(JSON.stringify(rows)).digest("hex") };
}
