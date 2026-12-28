import { realpathSync } from "node:fs";
import { isAbsolute, relative, sep } from "node:path";

// Callers canonicalize existing directories first, including symlink parents.
export function outsideDirectory(root, candidate) {
  const path = relative(root, candidate);
  return path === ".." || path.startsWith(".." + sep) || isAbsolute(path);
}

export function previewDirectory(dir) {
  const root = realpathSync(new URL("../../", import.meta.url));
  const stage = realpathSync(dir);
  if (!outsideDirectory(root, stage)) throw new Error("Build skin previews in a scratch directory outside the project");
  return stage;
}
