import { expect, it } from "vitest";
import { join, resolve } from "node:path";
import { outsideDirectory, previewDirectory } from "./preview-directory.js";

it("accepts similarly named siblings but blocks the project and its descendants", () => {
  const root = resolve("atl-arcade");
  expect(outsideDirectory(root, root + "-preview")).toBe(true);
  expect(outsideDirectory(root, root)).toBe(false);
  expect(outsideDirectory(root, join(root, "assets"))).toBe(false);
  expect(outsideDirectory(root, join(root, "..scratch"))).toBe(false);
  expect(() => previewDirectory(new URL("../../", import.meta.url))).toThrow(/outside the project/);
  expect(() => previewDirectory(new URL("./", import.meta.url))).toThrow(/outside the project/);
});
