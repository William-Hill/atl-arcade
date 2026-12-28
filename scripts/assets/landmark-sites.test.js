import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { expect, it } from "vitest";

const sites = "assets/landmarks/sites.json";

// An isolated checkout without Git history. The prebuild must never generate files.
it("checks the archived sites and the live projection independently without overwriting either", () => {
  const cwd = mkdtempSync(join(tmpdir(), "site-check-"));
  try {
    // Copy the loader and its zone modules so a grade can change without
    // touching level.json or modifying the game checkout.
    cpSync("src", join(cwd, "src"), { recursive: true });
    for (const dir of ["levels", "node_modules", "assets/skate-features"]) {
      mkdirSync(dirname(join(cwd, dir)), { recursive: true });
      symlinkSync(resolve(dir), join(cwd, dir), "junction");
    }
    for (const file of [sites, "package.json", "scripts/assets/landmark-sites.mjs", "scripts/assets/landmark-projection.mjs"]) {
      mkdirSync(join(cwd, dirname(file)), { recursive: true });
      copyFileSync(file, join(cwd, file));
    }
    const check = () => spawnSync(process.execPath, ["scripts/assets/landmark-sites.mjs", "--check"], { cwd, encoding: "utf8" });
    expect(check().status).toBe(0);
    writeFileSync(join(cwd, sites), "{}");
    const authored = check();
    expect(authored.status).toBe(1);
    expect(authored.stderr).toContain("differs from the authored model recipe");
    expect(readFileSync(join(cwd, sites), "utf8")).toBe("{}");
    copyFileSync(sites, join(cwd, sites));
    const zone = join(cwd, "src/level/geo/eastside-zone-1.js");
    const source = readFileSync(zone, "utf8");
    const changed = source.replace("northAvenueRoadbed(level.terrain)", "level.terrain");
    expect(changed).not.toBe(source);
    writeFileSync(zone, changed);
    const projection = check();
    expect(projection.status).toBe(1);
    expect(projection.stderr).toContain("Live terrain or landmark inputs changed");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

it("starts the archive rebuild without the live loader, assets or node_modules", () => {
  const cwd = mkdtempSync(join(tmpdir(), "site-archive-"));
  try {
    copyFileSync("scripts/assets/landmark-sites.mjs", join(cwd, "rebuild.mjs"));
    mkdirSync(join(cwd, dirname(sites)), { recursive: true });
    const output = join(cwd, sites);
    writeFileSync(output, "unchanged");
    const git = spawnSync("git", ["rev-parse", "--absolute-git-dir"], { encoding: "utf8" });
    const env = { ...process.env, GIT_DIR: git.stdout?.trim() || join(cwd, "missing") };
    const history = spawnSync("git", ["cat-file", "-e", "7291ad4c6fe6f1fc62defab4516086e2e2f6eb48^{commit}"], { cwd, env });
    const result = spawnSync(process.execPath, ["rebuild.mjs"], { cwd, env, encoding: "utf8" });
    if (history.status === 0) {
      expect(result.status, result.stderr).toBe(0);
      expect(readFileSync(output, "utf8")).toBe(readFileSync(sites, "utf8"));
    } else {
      // Shallow CI clones can verify the failure path without fetching history.
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("archive rebuild requires local Git history");
      expect(readFileSync(output, "utf8")).toBe("unchanged");
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
