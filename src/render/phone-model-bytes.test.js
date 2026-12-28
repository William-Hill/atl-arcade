import { afterEach, describe, expect, it, vi } from "vitest";
import { gzipSync } from "node:zlib";
import { phoneModelBytes } from "./phone-model-bytes.js";
afterEach(() => vi.unstubAllGlobals());
describe("compressed phone models", () => {
  it("restores the input bytes and counts compressed bytes for progress", async () => {
    const bytes = Uint8Array.of(103, 108, 84, 70, 2, 0, 0, 0, 12, 0, 0, 0);
    const gzip = gzipSync(bytes);
    const fetch = vi.fn(async () => new Response(gzip, { headers: { "content-length": String(gzip.length) } }));
    vi.stubGlobal("fetch", fetch);
    const progress = vi.fn(),
      fallback = vi.fn();
    const result = await phoneModelBytes("/a.glb", fallback, progress);
    expect(fetch).toHaveBeenCalledWith("/a.glb.gz.bin");
    expect(new Uint8Array(result)).toEqual(bytes);
    expect(progress).toHaveBeenLastCalledWith(gzip.length, gzip.length);
    expect(fallback).not.toHaveBeenCalled();
  });
  it.each([
    new Response(null, { status: 404 }),
    new Response("missing"),
    new Response(gzipSync("html")),
    new Response(gzipSync(Uint8Array.of(103, 108, 84, 70, 1, 0, 0, 0, 12, 0, 0, 0))),
    new Response(gzipSync(Uint8Array.of(103, 108, 84, 70, 2, 0, 0, 0, 24, 0, 0, 0))),
  ])(
    "uses the original model on a missing or invalid stream",
    async (res) => {
      vi.stubGlobal("fetch", async () => res);
      const fallback = vi.fn(() => 17);
      expect(await phoneModelBytes("/a.glb", fallback)).toBe(17);
      expect(fallback).toHaveBeenCalledTimes(1);
    },
  );
  it("skips the compressed request if native decompression is unavailable", async () => {
    vi.stubGlobal("DecompressionStream", undefined);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await phoneModelBytes("/a.glb", () => 8)).toBe(8);
    expect(fetch).not.toHaveBeenCalled();
  });
});
