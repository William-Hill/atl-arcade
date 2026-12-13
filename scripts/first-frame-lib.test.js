import { describe, expect, it } from "vitest";
import { FIRST_FRAME_PATHS, fileName, firstFrameMiB, firstFrameRows, overBudget, pathUrl, renderFirstFrameTable } from "./first-frame-lib.mjs";

const MiB = 1048576;

describe("first-frame bytes (#561)", () => {
  it("names a file without the build hash", () => {
    expect(fileName("https://x.app/assets/skater-AbC12_9z.glb")).toBe("skater.glb");
    expect(fileName("https://x.app/assets/rapier_wasm3d_bg-D3k9aQ1x.wasm?v=1")).toBe("rapier_wasm3d_bg.wasm");
    expect(fileName("https://x.app/")).toBe("/");
    expect(fileName("https://x.app/brand/loader-art.svg")).toBe("loader-art.svg");
  });

  it("counts only the requests that started before the first frame", () => {
    const files = [
      { url: "https://x.app/", bytes: 2000 },
      { url: "https://x.app/assets/main-AAAAAAAA.js", bytes: MiB },
      { url: "https://x.app/assets/skater-BBBBBBBB.glb", bytes: 4 * MiB },
    ];
    const started = [
      ["https://x.app/assets/main-AAAAAAAA.js", 20],
      ["https://x.app/assets/skater-BBBBBBBB.glb", 3001],
    ];
    const rows = firstFrameRows(files, started, 3000, "https://x.app/");
    expect(rows.map((r) => [r.file, r.before])).toEqual([
      ["/", true],
      ["main.js", true],
      ["skater.glb", false],
    ]);
    expect(firstFrameMiB(rows)).toBe(1);
    // A request with no timing entry counts as before (the safe side).
    expect(firstFrameRows([{ url: "https://x.app/a.bin", bytes: 1 }], [], 3000)[0].before).toBe(true);
    // No first frame: nothing counts as before.
    expect(firstFrameRows(files, started, null)[1].before).toBe(false);
  });

  it("keeps the start of each request when one URL loads two times", () => {
    const url = "https://x.app/assets/a.bin";
    const rows = firstFrameRows([{ url, bytes: 10 }, { url, bytes: 10 }], [[url, 100], [url, 5000]], 3000);
    expect(rows.map((r) => r.before)).toEqual([true, false]);
  });

  it("fails a path over its firstDownloadMB cap", () => {
    const budget = { tiers: { "high/pbr": { firstDownloadMB: 5 }, "low/pbr": { firstDownloadMB: 4.8 } } };
    const row = (mib) => [{ file: "x", bytes: mib * MiB, before: true }];
    expect(overBudget([{ id: "high-nia-free", rows: row(4.9) }, { id: "low-nia-free", rows: row(4.8) }], budget)).toEqual([]);
    expect(overBudget([{ id: "high-marcus-free", rows: row(7.98) }, { id: "low-nia-free", rows: row(4.81) }], budget)).toEqual(["high-marcus-free 7.98 MiB > 5 MiB", "low-nia-free 4.81 MiB > 4.8 MiB"]);
    // A path with no cap is not checked.
    expect(overBudget([{ id: "other", rows: row(99) }], budget)).toEqual([]);
  });

  it("covers the paths of the issue, each with a cap", async () => {
    const { readFileSync } = await import("node:fs");
    const budget = JSON.parse(readFileSync(new URL("../docs/perf/budget.json", import.meta.url), "utf8"));
    for (const id of ["high-nia-free", "high-nia-intro", "high-marcus-free", "low-nia-free", "phone-nia-free"]) {
      const path = FIRST_FRAME_PATHS.find((p) => p.id === id);
      expect(path, id).toBeTruthy();
      expect(budget.tiers[path.tier].firstDownloadMB, id).toBeGreaterThan(0);
      expect(pathUrl(path)).toMatch(/^\?level=beltline-eastside&look=pbr&mute=1&quality=(high|low|phone)&skater=(nia|marcus)&(run=free|intro=1)$/);
    }
  });

  it("writes a summary row and a request table for each run", () => {
    const md = renderFirstFrameTable({
      date: "2026-12-13T00:00:00Z",
      base: "https://x.app",
      runs: [{ id: "high-nia-free", firstFrameMs: 3000, loaderGoneMs: 3010, skaterMs: 4000, rows: [{ file: "main.js", bytes: 0.5 * MiB, startMs: 20, before: true }, { file: "skater.glb", bytes: 4 * MiB, startMs: 3001, before: false }] }],
    });
    expect(md).toContain("| high-nia-free | 0.5 | 1 | 3000 | 3010 | 4000 |");
    expect(md).toContain("| main.js | 524288 | 20 |");
    expect(md).not.toContain("| skater.glb |");
  });
});
