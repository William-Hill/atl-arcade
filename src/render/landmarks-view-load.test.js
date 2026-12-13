import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { landmarkPlacements } from "../level/geo/landmarks.js";
import { LANDMARK_LOAD_MARGIN, createLandmarksView, inLoadRange } from "./landmarks-view.js";
import { QUALITY } from "./quality.js";

const LEVEL = JSON.parse(readFileSync(new URL("../../levels/beltline-eastside/level.json", import.meta.url), "utf8"));
const MODELS = landmarkPlacements(LEVEL).filter((p) => p.model);
const SPAWN = { x: LEVEL.spawn.position[0], y: LEVEL.spawn.position[1], z: LEVEL.spawn.position[2] };
const tick = () => new Promise((r) => setTimeout(r, 50));
const settle = async (view) => {
  for (let i = 0; i < 100 && !view.settled(); i += 1) await tick();
};

// The sign cards draw on a canvas. Node has none, so a stub 2D context
// takes the calls and does nothing.
function stubCanvas() {
  const ctx = new Proxy({}, { get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : () => {}), set: () => true });
  return { width: 0, height: 0, style: {}, getContext: () => ctx };
}
beforeAll(() => vi.stubGlobal("document", { createElement: stubCanvas }));
afterAll(() => vi.unstubAllGlobals());

describe("landmark template loads by distance (#431)", () => {
  it("the BeltLine Eastside spawn is out of load range of both models on every tier", () => {
    expect(MODELS.length).toBe(2);
    // The high tier has the longest far plane (650 m, src/render/quality.js).
    for (const p of MODELS) expect(inLoadRange(p.model, SPAWN.x, SPAWN.z, QUALITY.high.far + LANDMARK_LOAD_MARGIN)).toBe(false);
  });

  it("loads no template at the spawn, and settles", async () => {
    const view = createLandmarksView(LEVEL, { loadDistance: 620 });
    expect(view.settled()).toBe(false);
    view.update(SPAWN);
    await tick();
    expect(view.info).toMatchObject({ towers: 0, loading: 0, failed: 0 });
    expect(view.settled()).toBe(true);
  });

  it("loads only the model in range when the camera comes near it", async () => {
    const view = createLandmarksView(LEVEL, { loadDistance: 620 });
    const [a] = MODELS;
    view.update({ x: a.model.x + 400, y: 0, z: a.model.z });
    expect(view.info.loading).toBe(1);
    expect(view.settled()).toBe(false);
    await settle(view);
    expect(view.info.towers).toBe(1);
    expect(view.root.getObjectByName(`landmark-${a.id}`)).toBeTruthy();
    // A second update in range does not load the model again.
    view.update({ x: a.model.x, y: 0, z: a.model.z });
    expect(view.info.loading).toBe(0);
  });

  it("`ready` resolves when every model is placed", async () => {
    const view = createLandmarksView(LEVEL, { loadDistance: 620 });
    for (const p of MODELS) view.update({ x: p.model.x, y: 0, z: p.model.z });
    await view.ready;
    expect(view.info.towers).toBe(2);
  });

  it("`ready` rejects when a load in range fails, while another model is out of range", async () => {
    // A renderer with no WebGL makes the reflection map, and so the load, fail.
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const view = createLandmarksView(LEVEL, { renderer: {}, loadDistance: 620 });
    const [a] = MODELS;
    view.update({ x: a.model.x, y: 0, z: a.model.z });
    const outcome = await Promise.race([view.ready.then(() => "resolved", () => "rejected"), new Promise((r) => setTimeout(() => r("pending"), 2000))]);
    expect(outcome).toBe("rejected");
    expect(view.info.failed).toBe(1);
    errors.mockRestore();
  });

  it("loads every template at once with no loadDistance", async () => {
    const view = createLandmarksView(LEVEL);
    expect(view.info.loading).toBe(2);
    await view.ready;
    expect(view.info.towers).toBe(2);
    expect(view.settled()).toBe(true);
  });
});
