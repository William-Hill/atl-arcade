import { describe, expect, it } from "vitest";
import { APPROACH_RETRY, approachAttempts, attemptUrl, createApproachLoader, distanceToBounds, retryDelay } from "./approach-loader.js";

const tick = () => new Promise((r) => setTimeout(r, 0));

// A load that the test settles by hand: calls[i].resolve(art) or .reject(error).
function manualLoad() {
  const calls = [];
  const load = (entry, info, ...args) => new Promise((resolve, reject) => {
    calls.push({ id: entry.id, info, args, resolve, reject });
  });
  return { calls, load };
}

// A loader with a hand clock and a record of each attach, discard and warning.
function setup(entries, retry = { timeoutMs: 1000, delaysMs: [100, 300], maxAttempts: 3 }) {
  const clock = { t: 0 };
  const { calls, load } = manualLoad();
  const attached = [];
  const discarded = [];
  const warnings = [];
  const loader = createApproachLoader(entries, {
    load,
    attach: (entry, art) => attached.push([entry.id, art]),
    discard: (entry, art) => discarded.push([entry.id, art]),
    warn: (message) => warnings.push(message),
    now: () => clock.t,
    retry,
    label: "Test zone",
  });
  return { clock, calls, loader, attached, discarded, warnings };
}

const PARK = { id: "park", bounds: [0, 10, 0, 10], prefetch: 50 };

describe("distanceToBounds", () => {
  it("is zero inside and flat distance outside", () => {
    expect(distanceToBounds(5, 5, [0, 10, 0, 10])).toBe(0);
    expect(distanceToBounds(13, 14, [0, 10, 0, 10])).toBe(5);
    expect(distanceToBounds(-3, 5, [0, 10, 0, 10])).toBe(3);
  });

  it("makes a half-plane with infinite bounds", () => {
    const south = [-Infinity, Infinity, -Infinity, 100];
    expect(distanceToBounds(1e6, -1e6, south)).toBe(0);
    expect(distanceToBounds(0, 130, south)).toBe(30);
  });
});

describe("retryDelay", () => {
  it("waits longer after each failure and stops at the attempt limit", () => {
    const retry = { delaysMs: [100, 300], maxAttempts: 4 };
    expect(retryDelay(1, retry)).toBe(100);
    expect(retryDelay(2, retry)).toBe(300);
    expect(retryDelay(3, retry)).toBe(300);
    expect(retryDelay(4, retry)).toBe(null);
  });

  it("gives the default policy a retry for each failure but the last", () => {
    for (let n = 1; n < APPROACH_RETRY.maxAttempts; n += 1) expect(retryDelay(n)).toBeGreaterThan(0);
    expect(retryDelay(APPROACH_RETRY.maxAttempts)).toBe(null);
  });
});

describe("attemptUrl", () => {
  it("keeps the URL unless an older attempt is still in flight", () => {
    expect(attemptUrl("/a.glb", { attempt: 2, inFlight: 0 })).toBe("/a.glb");
    expect(attemptUrl("/a.glb", { attempt: 2, inFlight: 1 })).toBe("/a.glb?retry=2");
    expect(attemptUrl("/a.glb?v=1", { attempt: 3, inFlight: 1 })).toBe("/a.glb?v=1&retry=3");
  });
});

describe("createApproachLoader", () => {
  it("loads a package only when the view comes within its prefetch distance", async () => {
    const { calls, loader, attached } = setup([PARK]);
    loader.update(100, 5);
    expect(loader.status).toEqual({ park: "idle" });
    expect(calls).toHaveLength(0);
    loader.update(55, 5, "prewarm");
    expect(loader.status).toEqual({ park: "loading" });
    expect(calls).toHaveLength(1);
    expect(calls[0].args).toEqual(["prewarm"]);
    expect(calls[0].info).toMatchObject({ attempt: 1, inFlight: 0 });
    // More updates do not ask again while the attempt is in flight.
    loader.update(54, 5);
    expect(calls).toHaveLength(1);
    calls[0].resolve("art");
    await tick();
    expect(loader.status).toEqual({ park: "ready" });
    expect(loader.get("park").art).toBe("art");
    expect(attached).toEqual([["park", "art"]]);
    expect(loader.get("park").distance).toBe(44);
  });

  it("keeps the fallback after a failure and retries after the wait while near", async () => {
    const { clock, calls, loader, attached, warnings } = setup([PARK]);
    loader.update(5, 5);
    calls[0].reject(new Error("net::ERR_FAILED"));
    await tick();
    expect(loader.status).toEqual({ park: "failed" });
    expect(loader.get("park").art).toBe(null);
    expect(attached).toEqual([]);
    expect(warnings).toEqual(["Test zone park could not load (attempt 1, retry in 100 ms)"]);

    // No retry before the wait ends.
    clock.t = 99;
    loader.update(5, 5);
    expect(calls).toHaveLength(1);
    // No retry when the view is far away. The retry waits for the approach.
    clock.t = 500;
    loader.update(500, 500);
    expect(calls).toHaveLength(1);
    expect(loader.status).toEqual({ park: "failed" });
    loader.update(5, 5);
    expect(calls).toHaveLength(2);
    // A retry after a plain failure keeps the URL: nothing is in flight.
    expect(calls[1].info).toMatchObject({ attempt: 2, inFlight: 0 });
    calls[1].resolve("art");
    await tick();
    expect(loader.status).toEqual({ park: "ready" });
    expect(attached).toEqual([["park", "art"]]);
    expect(loader.attempts).toEqual({ park: { attempts: 2, failures: 1, inFlight: 0 } });
  });

  it("fails a stalled download, retries with a new URL, and keeps one copy", async () => {
    const { clock, calls, loader, attached, discarded, warnings } = setup([PARK]);
    loader.update(5, 5);
    clock.t = 1001;
    loader.update(5, 5);
    expect(loader.status).toEqual({ park: "failed" });
    expect(warnings[0]).toBe("Test zone park got no bytes for 1000 ms (attempt 1, retry in 100 ms)");
    clock.t = 1101;
    loader.update(5, 5);
    expect(loader.status).toEqual({ park: "loading" });
    // The slow attempt is still in flight, so the retry asks for a new URL.
    expect(calls[1].info).toMatchObject({ attempt: 2, inFlight: 1 });

    // The slow first attempt arrives first: the loader uses it.
    calls[0].resolve("slow art");
    await tick();
    expect(loader.status).toEqual({ park: "ready" });
    expect(attached).toEqual([["park", "slow art"]]);
    // Then the retry arrives: it is freed, not added.
    calls[1].resolve("retry art");
    await tick();
    expect(attached).toEqual([["park", "slow art"]]);
    expect(discarded).toEqual([["park", "retry art"]]);
    expect(loader.get("park").art).toBe("slow art");
    expect(loader.attempts.park.inFlight).toBe(0);
  });

  it("does not fail a download that still gets bytes, or a long decode", async () => {
    const { clock, calls, loader, warnings } = setup([PARK]);
    loader.update(5, 5);
    // Bytes come every 900 ms: under the 1000 ms limit each time.
    for (let n = 0; n < 5; n += 1) {
      clock.t += 900;
      calls[0].info.alive();
      loader.update(5, 5);
    }
    expect(loader.status).toEqual({ park: "loading" });
    // The download ends; the decode then takes 10 s with no limit.
    calls[0].info.fetched();
    clock.t += 10000;
    loader.update(5, 5);
    expect(loader.status).toEqual({ park: "loading" });
    expect(warnings).toEqual([]);
    calls[0].resolve("art");
    await tick();
    expect(loader.status).toEqual({ park: "ready" });
  });

  it("ignores the bytes of an older attempt", () => {
    const { clock, calls, loader } = setup([PARK]);
    loader.update(5, 5);
    clock.t = 1001;
    loader.update(5, 5);
    clock.t = 1101;
    loader.update(5, 5);
    // The stalled attempt 1 gets bytes and ends its download. The clock of
    // attempt 2 does not change, so attempt 2 can still stall.
    calls[0].info.alive();
    calls[0].info.fetched();
    clock.t = 2102;
    loader.update(5, 5);
    expect(loader.status).toEqual({ park: "failed" });
    expect(loader.get("park").failures).toBe(2);
  });

  it("ignores a late failure of an attempt that stalled", async () => {
    const { clock, calls, loader, warnings } = setup([PARK]);
    loader.update(5, 5);
    clock.t = 1001;
    loader.update(5, 5);
    clock.t = 1101;
    loader.update(5, 5);
    calls[0].reject(new Error("late"));
    await tick();
    // The retry is still the attempt in flight, and only the timeout counted.
    expect(loader.status).toEqual({ park: "loading" });
    expect(loader.get("park").failures).toBe(1);
    expect(warnings).toHaveLength(1);
    calls[1].resolve("art");
    await tick();
    expect(loader.status).toEqual({ park: "ready" });
  });

  it("stops after the attempt limit and keeps the fallback", async () => {
    const { clock, calls, loader, attached, warnings } = setup([PARK]);
    for (let n = 0; n < 3; n += 1) {
      clock.t += 1000;
      loader.update(5, 5);
      calls[n].reject(new Error("404"));
      await tick();
    }
    expect(loader.status).toEqual({ park: "failed" });
    expect(warnings.at(-1)).toBe("Test zone park could not load (attempt 3, the fallback stays)");
    clock.t += 1e6;
    loader.update(5, 5);
    expect(calls).toHaveLength(3);
    expect(attached).toEqual([]);
    expect(loader.get("park").retryAt).toBe(null);
  });

  it("counts a load that throws at once as a failure", async () => {
    const { loader, warnings } = setup([PARK]);
    const throwing = createApproachLoader([PARK], {
      load: () => { throw new Error("bad url"); },
      attach: () => {},
      warn: (message) => warnings.push(message),
      now: () => 0,
    });
    throwing.update(5, 5);
    await tick();
    expect(throwing.status).toEqual({ park: "failed" });
    expect(loader.status).toEqual({ park: "idle" });
  });

  it("never loads a disabled package and keeps each package apart", async () => {
    const { calls, loader, attached } = setup([
      PARK,
      { id: "far", bounds: [500, 600, 0, 10], prefetch: 50 },
      { id: "off", bounds: [0, 10, 0, 10], prefetch: 50, enabled: false },
    ]);
    loader.update(5, 5);
    expect(loader.status).toEqual({ park: "loading", far: "idle", off: "disabled" });
    expect(calls.map(({ id }) => id)).toEqual(["park"]);
    calls[0].reject(new Error("blocked"));
    await tick();
    loader.update(480, 5);
    expect(calls.map(({ id }) => id)).toEqual(["park", "far"]);
    calls[1].resolve("far art");
    await tick();
    expect(loader.status).toEqual({ park: "failed", far: "ready", off: "disabled" });
    expect(attached).toEqual([["far", "far art"]]);
  });

  it("lists the attempts of each loader by its label", async () => {
    const { calls, load } = manualLoad();
    const loader = createApproachLoader([PARK], { load, attach: () => {}, warn: () => {}, now: () => 0, label: "Listed zone" });
    loader.update(5, 5);
    expect(approachAttempts()["Listed zone"]).toEqual({ park: { attempts: 1, failures: 0, inFlight: 1 } });
    calls[0].resolve("art");
    await tick();
    expect(approachAttempts()["Listed zone"]).toEqual({ park: { attempts: 1, failures: 0, inFlight: 0 } });
  });

  it("reads the shared policy on each update, so a test can shorten it", () => {
    const retry = { timeoutMs: 1000, delaysMs: [100], maxAttempts: 2 };
    const { clock, loader } = setup([PARK], retry);
    loader.update(5, 5);
    retry.timeoutMs = 10;
    clock.t = 11;
    loader.update(5, 5);
    expect(loader.status).toEqual({ park: "failed" });
  });
});
