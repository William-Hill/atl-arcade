import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../docs/characters/clip-scorecard");
const evidence = resolve(root, "../../art-loop/reports/pass-19-clip-scorecard");
const read = (name) => readFileSync(join(root, name), "utf8");
const raw = read("scores.json");
const scores = JSON.parse(raw);
const provenance = JSON.parse(readFileSync(join(evidence, "provenance.json"), "utf8"));
const table = (name) => read(name).split("\n")
  .filter((line) => name === "README.md" ? /^\| \d+ \|/.test(line) : line.startsWith("|"))
  .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
const baseline = table("README.md");
const rows = table("follow-ups.md").slice(2); // skip column labels and separator
const drafts = readdirSync(join(root, "drafts")).filter((name) => name.endsWith(".md"));
const { clipIssues } = provenance.github;
const owners = {
  dance_jamgroove: 621, dance_jamstep: 623, dance_swagsurf: 626,
  dance_crisscross: 627, dance_spin: 629, dance_sitspin: 630,
};
const pulls = { dance_swagsurf: 632, dance_spin: 653, dance_sitspin: 654 };
const issueIds = [...provenance.github.issues, ...Object.values(clipIssues)];
const github = "https://github.com/William-Hill/atl-arcade";
const link = (kind, n) => `[#${n}](${github}/${kind}/${n})`;

// Rebuild the expected set independently of the follow-up table and #510.
// Per-criterion minima may sum to less than the lower total.
function source() {
  const pairs = new Map();
  const anchors = [];
  for (const [id, { skater, clip, set }] of Object.entries(scores.key)) {
    const judges = ["A", "B"].map((letter) => {
      const matches = scores.judges[`${set}-${letter}`].filter((j) => j.id === id);
      expect(matches, id).toHaveLength(1);
      const [judge] = matches;
      const values = [judge.c1, judge.c2, judge.c3, judge.c4, judge.c5];
      for (const value of values) expect([0, 1, 2], id).toContain(value);
      expect(judge.total, id).toBe(values.reduce((a, b) => a + b));
      return judge;
    });
    const [a, b] = judges.map((j) => j.total);
    if (skater === "anchor") {
      anchors.push(a, b);
      continue;
    }
    expect(["nia", "marcus"], id).toContain(skater);
    const player = skater === "nia" ? "Nia" : "Marcus";
    const pair = `${player} \`${clip}\``;
    expect(pairs.has(pair), pair).toBe(false);
    const criteria = [1, 2, 3, 4, 5].map((n) => Math.min(...judges.map((j) => j["c" + n])));
    pairs.set(pair, { id, set, a, b, lower: Math.min(a, b), criteria: criteria.join("-"),
      key: skater + "-" + clip, clip, cells: judges.map((j) => j.cell) });
  }
  expect(anchors).toHaveLength(14);
  expect([Math.min(...anchors), Math.max(...anchors)]).toEqual([3, 4]);
  expect(pairs.size).toBe(45);
  return pairs;
}

describe("#451 historical clip coverage", () => {
  it("matches both raw judges, the printed baseline and the #510 checklist snapshot", () => {
    expect(createHash("sha256").update(raw.replaceAll("\r\n", "\n")).digest("hex")).toBe(provenance.scoresSha256);
    const pairs = source();
    expect([...pairs.values()].reduce((sum, s) => sum + Math.abs(s.a - s.b), 0)).toBe(20);
    const low = [];
    for (const [, player, clip, , a, b, lower, criteria, , frame] of baseline) {
      const pair = player + " " + clip;
      const s = pairs.get(pair);
      expect(s, pair).toBeDefined();
      expect([a, b, lower, criteria], pair).toEqual([String(s.a), String(s.b), `**${s.lower}**`, s.criteria]);
      pairs.delete(pair);
      if (s.lower < 5) {
        expect(s.cells, pair).toContain(frame);
        low.push(`- [ ] ${pair} (${s.lower}/10)`);
      }
    }
    expect(pairs.size).toBe(0);
    expect(low).toHaveLength(26);
    const snapshot = readFileSync(join(evidence, "510.md"), "utf8").split(/\r?\n/).filter((l) => l.startsWith("- ["));
    expect(snapshot.sort()).toEqual(low.sort());
  });

  it("routes every sub-5 pair exactly once, with its own verified frame and owner", () => {
    const pairs = source();
    const expected = [...pairs.keys()].filter((k) => pairs.get(k).lower < 5);
    expect(rows.map(([pair]) => pair).sort()).toEqual(expected.sort());
    const draftsByPair = [];
    for (const row of rows) {
      expect(row).toHaveLength(8);
      const [pair, ref, totals, images, verdict, observation, owner, work] = row;
      const { set, id, a, b, lower, key, clip } = pairs.get(pair);
      const record = baseline.find((r) => r[1] + " " + r[2] === pair);
      const frame = record[9];
      expect([ref, totals, verdict], pair).toEqual([set + "/" + id, `${a} / ${b} → ${lower}`, record[10]]);
      expect(observation, pair).not.toBe("");
      expect(work, pair).toMatch(/\]\(.+\)/);
      expect(images, pair).toBe(`[${frame}](../../art-loop/reports/pass-19-clip-scorecard/${key}.png) · [strip](strips/${key}.jpg) · [close](close/${key}.jpg)`);
      const png = readFileSync(join(evidence, key + ".png"));
      expect(createHash("sha256").update(png).digest("hex"), key).toBe(provenance.frames[key].sha256);
      expect(provenance.frames[key].cell).toBe(frame);
      if (owners[clip]) {
        expect(owner, pair).toBe(link("issues", owners[clip]));
      } else {
        draftsByPair.push(key + ".md");
        const path = `drafts/${key}.md`;
        const issue = link("issues", clipIssues[key]);
        expect(owner, pair).toBe(`${issue} · [Draft](${path})`);
        const body = read(path);
        for (const part of [
          `Filed as ${issue}`, pair, `baseline ${ref} · ${totals} ·`,
          `[Both views](../strips/${key}.jpg)`, `[Close-ups](../close/${key}.jpg)`,
          `[${frame}](../../../art-loop/reports/pass-19-clip-scorecard/${key}.png)`,
          observation, "## Test", "## Acceptance", "5/10", link("issues", 510),
        ]) {
          expect(body, key).toContain(part);
        }
      }
      if (pulls[clip]) expect(work, pair).toContain(link("pull", pulls[clip]));
      if (key.startsWith("nia-air_") || /^nia-dance_(sit)?spin$/.test(key)) {
        expect(work, pair).toContain(link("pull", 644));
      }
    }
    expect(draftsByPair).toHaveLength(18);
    expect(Object.keys(clipIssues).map((key) => key + ".md").sort()).toEqual(draftsByPair.sort());
    expect(new Set([...Object.values(owners), ...Object.values(clipIssues)]).size).toBe(24);
    expect(drafts.sort()).toEqual(draftsByPair);
  });

  it("resolves the handoff, evidence and draft links against local files and the GitHub inventory", () => {
    const files = [join(root, "README.md"), join(root, "follow-ups.md"), join(evidence, "README.md"), join(evidence, "510.md"),
      ...drafts.map((name) => join(root, "drafts", name))];
    for (const file of files) {
      for (const [, label, target] of readFileSync(file, "utf8").matchAll(/\[([^\]]*)\]\(([^)]+)\)/g)) {
        if (target.startsWith("https://")) {
          const match = target.match(/^https:\/\/github\.com\/William-Hill\/atl-arcade\/(issues|pull)\/(\d+)$/);
          expect(match, target).toBeTruthy();
          expect(label.match(/^#(\d+)/)?.[1], target).toBe(match[2]);
          const allowed = match[1] === "issues" ? issueIds : provenance.github.pull;
          expect(allowed, target).toContain(Number(match[2]));
        } else {
          const path = resolve(dirname(file), target);
          const stat = statSync(path);
          expect(stat.isFile() && stat.size > 0, target).toBe(true);
        }
      }
    }
  });
});
