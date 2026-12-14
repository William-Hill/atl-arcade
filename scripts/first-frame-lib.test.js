import { describe, expect, it } from "vitest";
import { FIRST_FRAME_PATHS, documentWindow, fileName, firstFrameBytes, firstFrameMiB, firstFrameRows, overBudget, parseRepeat, pathUrl, optionValue, parseBudget, pendingBeforeFirstFrame, renderFirstFrameTable, selectPaths, unknownBytesBeforeFirstFrame, workerEstimateTargets } from "./first-frame-lib.mjs";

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
      { url: "https://x.app/", bytes: 2000, startMs: -5 },
      { url: "https://x.app/assets/main-AAAAAAAA.js", bytes: MiB, startMs: 20 },
      { url: "https://x.app/assets/skater-BBBBBBBB.glb", bytes: 4 * MiB, startMs: 3001 },
    ];
    const rows = firstFrameRows(files, 3000);
    expect(rows.map((r) => [r.file, r.before])).toEqual([
      ["/", true],
      ["main.js", true],
      ["skater.glb", false],
    ]);
    expect(firstFrameMiB(rows)).toBe(1);
    // A worker script size from a second load keeps its estimate flag.
    expect(firstFrameRows([{ url: "https://x.app/assets/w-AAAAAAAA.js", bytes: 9, startMs: 5, estimated: true }], 3000)[0]).toMatchObject({ file: "w.js", before: true, estimated: true });
    // A request with no start time counts as before (the safe side).
    expect(firstFrameRows([{ url: "https://x.app/a.bin", bytes: 1 }], 3000)[0].before).toBe(true);
    // No first frame: nothing counts as before.
    expect(firstFrameRows(files, null).some((r) => r.before)).toBe(false);
  });

  it("keeps the start of each request when one URL loads two times", () => {
    const url = "https://x.app/assets/a.bin";
    // A late copy of a URL that also loaded early does not count as before.
    const rows = firstFrameRows([{ url, bytes: 10, startMs: 100 }, { url, bytes: 10, startMs: 5000 }], 3000);
    expect(rows.map((r) => r.before)).toEqual([true, false]);
  });

  it("fails a path over its firstDownloadMB cap, on the raw bytes", () => {
    const budget = { tiers: { "high/pbr": { firstDownloadMB: 5 }, "low/pbr": { firstDownloadMB: 4.8 } } };
    const row = (bytes) => [{ file: "x", bytes, before: true }];
    expect(overBudget([{ id: "high-nia-free", rows: row(4.9 * MiB) }, { id: "low-nia-free", rows: row(4.8 * MiB) }], budget)).toEqual([]);
    expect(overBudget([{ id: "high-marcus-free", rows: row(7.98 * MiB) }, { id: "low-nia-free", rows: row(4.81 * MiB) }], budget)).toEqual(["high-marcus-free 7.98 MiB > 5 MiB", "low-nia-free 4.81 MiB > 4.8 MiB"]);
    // A total equal to the cap passes; one byte more fails, though it rounds to 5.
    expect(overBudget([{ id: "high-nia-free", rows: row(5 * MiB) }], budget)).toEqual([]);
    expect(overBudget([{ id: "high-nia-free", rows: row(5 * MiB + 1) }], budget)).toEqual(["high-nia-free 5 MiB > 5 MiB"]);
    expect(firstFrameBytes(row(5 * MiB + 1))).toBe(5 * MiB + 1);
  });

  it("fails a run with no cap or with open requests before the first frame", () => {
    const row = [{ file: "x", bytes: 1, before: true }];
    expect(overBudget([{ id: "high-nia-free", rows: row }], { tiers: {} })).toEqual(["high-nia-free has no firstDownloadMB cap for high/pbr"]);
    expect(overBudget([{ id: "high-nia-free", rows: row }], { tiers: { "high/pbr": { firstDownloadMB: 0 } } })).toEqual(["high-nia-free has no firstDownloadMB cap for high/pbr"]);
    expect(overBudget([{ id: "other", rows: row }], { tiers: {} })).toEqual(["other has no firstDownloadMB cap"]);
    expect(overBudget([{ id: "high-nia-free", rows: row, incomplete: ["https://x.app/a.glb"] }], { tiers: { "high/pbr": { firstDownloadMB: 5 } } })).toEqual(["high-nia-free is not complete: 1 request(s) before the first frame did not end"]);
  });

  it("finds the open requests that started before the first frame", () => {
    const reqs = [
      { url: "a", startMs: 10 },
      { url: "b", startMs: 10, bytes: 5 },
      { url: "c", startMs: 10, failed: true },
      { url: "d", startMs: 4000 },
    ];
    expect(pendingBeforeFirstFrame(reqs, 3000).map((r) => r.url)).toEqual(["a"]);
  });

  it("keeps a failure after a response as an unknown byte count", () => {
    const reqs = [
      { url: "open", startMs: 10 },
      { url: "no-response", startMs: 10, failed: true },
      { url: "cut", startMs: 10, failed: true, responded: true },
      { url: "done", startMs: 10, bytes: 5, responded: true },
      { url: "late-cut", startMs: 4000, failed: true, responded: true },
    ];
    expect(unknownBytesBeforeFirstFrame(reqs, 3000).map((r) => r.url)).toEqual(["open", "cut"]);
  });

  it("rejects a budget file that cannot check the caps", () => {
    const paths = [{ id: "high-nia-free", tier: "high/pbr" }];
    const good = { tiers: { "high/pbr": { firstDownloadMB: 5 } } };
    expect(parseBudget(JSON.stringify(good), paths)).toEqual(good);
    for (const bad of ["null", "false", "0", "[]", "{}", '{"tiers":null}']) expect(() => parseBudget(bad, paths), bad).toThrow(/must be an object/);
    expect(() => parseBudget('{"tiers":{"high/pbr":{"firstDownloadMB":0}}}', paths)).toThrow(/No firstDownloadMB cap .*high-nia-free/);
    expect(() => parseBudget('{"tiers":{}}', paths)).toThrow(/No firstDownloadMB cap/);
  });

  it("rejects a value option with no value", () => {
    expect(optionValue([], "budget")).toBe(null);
    expect(optionValue([], "repeat", "1")).toBe("1");
    expect(optionValue(["--repeat", "3"], "repeat", "1")).toBe("3");
    expect(optionValue(["--extra", "&skaterfetch=now"], "extra", "")).toBe("&skaterfetch=now");
    expect(() => optionValue(["--preview", "--budget"], "budget")).toThrow(/--budget needs a value/);
    expect(() => optionValue(["--paths", "--preview"], "paths", "all")).toThrow(/--paths needs a value/);
  });

  it("keeps the bytes of one document when the page reloads", () => {
    // The first page made the mark (time origin 1000); a reload started at 9000.
    expect(documentWindow([9000, 1001], 1000)).toEqual({ start: 1001, end: 9000, documents: 2 });
    // The mark came from the second page.
    expect(documentWindow([1001, 9000], 9002)).toEqual({ start: 9000, end: Infinity, documents: 2 });
    expect(documentWindow([], 5)).toEqual({ start: -Infinity, end: Infinity, documents: 0 });
  });

  it("gives an estimate only to worker scripts", () => {
    const open = [{ url: "https://x.app/assets/geo-mesh-worker-AAAAAAAA.js" }, { url: "https://x.app/assets/big.glb" }];
    expect(workerEstimateTargets(open, ["https://x.app/assets/geo-mesh-worker-AAAAAAAA.js"]).map((r) => r.url)).toEqual(["https://x.app/assets/geo-mesh-worker-AAAAAAAA.js"]);
    expect(workerEstimateTargets(open, [])).toEqual([]);
  });

  it("rejects an unknown path id and a bad --repeat", () => {
    expect(selectPaths("all")).toBe(FIRST_FRAME_PATHS);
    expect(selectPaths(null)).toBe(FIRST_FRAME_PATHS);
    expect(selectPaths("high-nia-free, low-nia-free").map((p) => p.id)).toEqual(["high-nia-free", "low-nia-free"]);
    expect(() => selectPaths("high-nai-free")).toThrow(/Unknown path id: high-nai-free/);
    expect(() => selectPaths("all,high-nai-free")).toThrow(/Unknown path id: high-nai-free/);
    expect(parseRepeat("2")).toBe(2);
    expect(parseRepeat(null)).toBe(1);
    for (const bad of ["0", "-1", "1.5", "x", "Infinity"]) expect(() => parseRepeat(bad), bad).toThrow(/positive integer/);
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
    // A skater load error shows as a failure, not as a load time.
    const failed = renderFirstFrameTable({ date: "d", base: "b", runs: [{ id: "high-nia-free", firstFrameMs: 1, loaderGoneMs: 2, skaterMs: 3, skaterError: "HTTP 404", incomplete: ["u"], rows: [] }] });
    expect(failed).toContain("| high-nia-free | 0 (not complete) | 0 | 1 | 2 | failed |");
  });
});
