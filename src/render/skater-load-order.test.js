import { describe, expect, it } from "vitest";
import { SKATER_FETCH, skaterFetchPlan, startSkaterFetch } from "./skater-load-order.js";

describe("skater download start (#561)", () => {
  it("starts the detailed desktop model at the first frame and the phone model at once", () => {
    expect(skaterFetchPlan({ small: false })).toBe(SKATER_FETCH.firstFrame);
    expect(skaterFetchPlan()).toBe(SKATER_FETCH.firstFrame);
    expect(skaterFetchPlan({ small: true })).toBe(SKATER_FETCH.now);
  });

  it("lets ?skaterfetch= pick the order", () => {
    expect(skaterFetchPlan({ small: false, param: "now" })).toBe("now");
    expect(skaterFetchPlan({ small: true, param: " First-Frame " })).toBe("first-frame");
    expect(skaterFetchPlan({ small: false, param: "later" })).toBe("first-frame");
    expect(skaterFetchPlan({ small: true, param: "" })).toBe("now");
  });

  it("starts the download only when the first frame resolves", async () => {
    let done;
    const firstFrame = new Promise((r) => (done = r));
    const calls = [];
    const p = startSkaterFetch("first-frame", firstFrame, () => (calls.push("skater"), Promise.resolve("bytes")));
    // A later late load registers after the skater.
    firstFrame.then(() => calls.push("late load"));
    await Promise.resolve();
    expect(calls).toEqual([]);
    done();
    expect(await p).toBe("bytes");
    expect(calls).toEqual(["skater", "late load"]);
  });

  it("starts at once with the plan now", async () => {
    const calls = [];
    const p = startSkaterFetch("now", new Promise(() => {}), () => (calls.push("skater"), Promise.resolve(1)));
    expect(calls).toEqual(["skater"]);
    expect(await p).toBe(1);
  });
});
