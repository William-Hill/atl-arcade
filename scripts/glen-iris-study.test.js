import { expect, it } from "vitest";
import { checkBudget } from "./perf-lib.mjs";
import { completeRide, frameTail, packageMismatch, studyMismatch, studyReport } from "./glen-iris-study.mjs";

function runs() {
  const zones = () => Object.fromEntries([2, 3, 4, 5, 6, 7].map(i => [i, i === 3
    ? { corridor: "ready", skatepark: "ready", freedom: "ready", "south-join": "ready" }
    : { corridor: "idle" }]));
  return [null, "w208170013", "w208170013", null].map(building => ({
    finished: true, errors: [], frame: { frames: 896 },
    calls: 142, triangles: building ? 466535 : 415891,
    drawSplit: { rows: [{ pass: "main", kind: "batched:ped-crowd-jogger", calls: 1, triangles: 100 }] },
    study: {
      crowd: { "ped-crowd-jogger": [300] },
      building, startPackages: zones(), packages: zones(),
      landmarks: { loaded: true, failed: 0 },
      visible: ["surface-3,-1", "tree"], gpu: "test",
      tiles: ["building-1,-3", "surface-3,-1"],
      finish: { position: [325, 23, -117], ground: "w83291377" },
    },
  }));
}

it("keeps a real cost difference when route and streaming match", () => {
  expect(studyMismatch(runs())).toBeNull();
});

it.each([
  ["incomplete", rows => rows.pop()],
  ["wrong study build", rows => delete rows[0].study.building],
  ["wrong order", rows => rows[1].study.building = null],
  ["timeout", rows => rows[2].finished = false],
  ["browser error", rows => rows[3].errors.push("asset error")],
  ["no frames", rows => rows[0].frame.frames = 0],
  ["failed landmark", rows => rows[2].study.landmarks.failed++],
  ["different start", rows => rows[0].study.startPackages[2].corridor = "ready"],
  ["different end", rows => rows[1].study.packages[3].corridor = "idle"],
  ["pending", rows => rows.forEach(r => r.study.packages[3].corridor = "loading")],
  ["failed", rows => rows.forEach(r => r.study.startPackages[3].corridor = "failed")],
  ["missing zone", rows => rows.forEach(r => delete r.study.packages[7])],
  ["missing art", rows => rows.forEach(r => r.study.packages[3].freedom = "idle")],
  ["different visible meshes", rows => rows[2].study.visible.pop()],
  ["different tile", rows => rows[1].study.tiles[0] = "building-2,-3"],
  ["different walker counts", rows => rows[1].study.crowd["ped-crowd-jogger"].push(300)],
  ["different walker detail", rows => rows[1].study.crowd["ped-crowd-jogger"][0] = 30],
  ["different submitted crowds", rows => rows[2].drawSplit.rows[0].triangles++],
  ["missing crowd data", rows => rows.forEach(r => delete r.drawSplit)],
  ["missing tiles", rows => rows.forEach(r => r.study.tiles = [])],
  ["different position", rows => rows[2].study.finish.position[0]++],
])("rejects %s comparisons", (_, change) => {
  const rows = runs();
  change(rows);
  expect(studyMismatch(rows)).toBeTruthy();
});

it("retains the raw intervals and uses the profiler warmup and percentile rule", () => {
  const intervals = [70, 80, 90, 100, 110, 10, 0, 25, 30, 40];
  expect(frameTail(intervals)).toEqual({ p99Ms: 30, worstMs: 40, over25: 2, intervals });
});

it.each(["failed", "loading", null, undefined])("rejects a matched fallback with status %s", state => {
  const packages = runs()[0].study.packages;
  expect(packageMismatch(packages)).toBeNull();
  packages[2] = state === null ? {} : { corridor: state };
  expect(packageMismatch(packages)).toContain("zone 2");
});

it.each([
  ["missing ride", controls => controls.pop()],
  ["timeout", controls => controls[0].finished = false],
  ["error", controls => controls[1].errors.push("failed")],
  ["empty frames", controls => controls[2].frame.frames = 0],
])("rejects a toon control with %s", (_, change) => {
  const controls = runs();
  expect(studyMismatch(runs(), controls)).toBeNull();
  change(controls);
  expect(studyMismatch(runs(), controls)).toContain("toon");
});

it("preserves absolute failures without dividing by an interrupted toon control", () => {
  const measured = runs().map((row, run) => ({ ...row, run, quality: "phone", look: "pbr" }));
  const controls = measured.map(row => ({ ...row, look: "toon" }));
  controls[0].finished = false;
  expect(studyMismatch(measured, controls)).toContain("toon");
  const failures = checkBudget([...measured, ...controls].filter(completeRide), {
    tiers: { "phone/pbr": { calls: 125, vsToon: { calls: 1.3 } } },
  });
  expect(failures).toContain("phone/pbr calls 142 > 125");
  expect(failures).toContain("phone/pbr vsToon: no phone/toon run to compare with (run both looks)");
});

it("rejects a thrown ride even after four matching PBR rows and keeps completed costs", () => {
  const rows = runs().map(row => ({ ...row, quality: "phone", look: "pbr" }));
  const reason = "phone/toon run 4: readiness timeout";
  expect(studyReport([], reason)).toEqual({ mismatch: reason, measured: [] });
  expect(studyReport(rows, null).mismatch).toBeNull();
  const { mismatch, measured } = studyReport(rows, reason);
  expect(mismatch).toBe(reason);
  expect(checkBudget(measured, { tiers: { "phone/pbr": { calls: 125 } } }))
    .toContain("phone/pbr calls 142 > 125");
});
