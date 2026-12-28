import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { expect, it } from "vitest";

const script = resolve("scripts/assets/landmark-sites.mjs");
const level = "levels/beltline-eastside/level.json";
const sites = "assets/landmarks/sites.json";

// An isolated checkout without Git history. The prebuild must never generate files.
it("checks the archived sites and the live projection independently without overwriting either", () => {
  const cwd = mkdtempSync(join(tmpdir(), "site-check-"));
  try {
    for (const file of [sites, level]) {
      mkdirSync(join(cwd, dirname(file)), { recursive: true });
      copyFileSync(file, join(cwd, file));
    }
    const check = () => spawnSync(process.execPath, [script, "--check"], { cwd, encoding: "utf8" });
    expect(check().status).toBe(0);
    writeFileSync(join(cwd, sites), "{}");
    const authored = check();
    expect(authored.status).toBe(1);
    expect(authored.stderr).toContain("differs from the authored model recipe");
    expect(readFileSync(join(cwd, sites), "utf8")).toBe("{}");
    copyFileSync(sites, join(cwd, sites));
    const live = JSON.parse(readFileSync(level, "utf8"));
    live.name = "other-level";
    writeFileSync(join(cwd, level), JSON.stringify(live));
    const projection = check();
    expect(projection.status).toBe(1);
    expect(projection.stderr).toContain("Live terrain or landmark inputs changed");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
