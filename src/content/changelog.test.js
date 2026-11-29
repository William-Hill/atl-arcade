import { describe, expect, it } from "vitest";
import { bannedIn } from "./banned-words.js";
import { CHANGELOG, changelogProblems, compareVersions, formatDate, isIsoDate, releasedEntries, shownVersion } from "./changelog.js";

const entry = (version, extra = {}) => ({ version, date: "2026-11-25", title: "A release", revision: "d855dc03", pending: false, notes: ["A new park."], ...extra });

describe("the changelog (#453)", () => {
  it("is valid: unique versions, newest first, valid dates, non-empty notes, clean words", () => {
    expect(changelogProblems(CHANGELOG, bannedIn)).toEqual([]);
  });

  it("has unique versions", () => {
    const versions = CHANGELOG.map((e) => e.version);
    expect(new Set(versions).size).toBe(versions.length);
  });

  it("lists the newest entry first", () => {
    for (let i = 1; i < CHANGELOG.length; i++) expect(compareVersions(CHANGELOG[i - 1].version, CHANGELOG[i].version)).toBeGreaterThan(0);
  });

  it("gives each released entry a valid date and notes", () => {
    for (const e of releasedEntries()) {
      expect(isIsoDate(e.date), e.version).toBe(true);
      expect(e.notes.length, e.version).toBeGreaterThan(0);
      for (const n of e.notes) expect(n.trim(), e.version).not.toBe("");
    }
  });

  it("shows the version of the newest released entry", () => {
    expect(shownVersion()).toBe(releasedEntries()[0].version);
    expect(shownVersion()).toBe(CHANGELOG.find((e) => !e.pending).version);
  });

  it("starts at v0.9.0, the first GitHub release, on its release date", () => {
    const first = CHANGELOG[CHANGELOG.length - 1];
    expect(first).toMatchObject({ version: "0.9.0", date: "2026-11-25", revision: "d855dc03", pending: false });
  });
});

describe("a pending entry", () => {
  const list = [entry("1.0.0", { pending: true, date: null, revision: null }), entry("0.9.0")];

  it("is valid and stays off the screen", () => {
    expect(changelogProblems(list)).toEqual([]);
    expect(releasedEntries(list).map((e) => e.version)).toEqual(["0.9.0"]);
  });

  it("does not give the version", () => {
    expect(shownVersion(list)).toBe("0.9.0");
  });

  it("must be newer than every released entry", () => {
    expect(changelogProblems([entry("1.0.0"), entry("0.9.0", { pending: true, date: null, revision: null })])).toContainEqual(expect.stringMatching(/pending entry is older/));
  });

  it("leaves no version when nothing is released", () => {
    expect(shownVersion([entry("0.9.0", { pending: true })])).toBe(null);
  });
});

describe("the checks find each problem", () => {
  const one = (list) => changelogProblems(list, bannedIn).join("\n");

  it("a version that is not unique", () => expect(one([entry("0.9.0"), entry("0.9.0")])).toMatch(/not unique/));
  it("an old entry first", () => expect(one([entry("0.9.0"), entry("1.0.0", { date: "2026-11-20" })])).toMatch(/newer-first/));
  it("a bad version", () => expect(one([entry("v0.9")])).toMatch(/major\.minor\.patch/));
  it("a date that is not real", () => expect(one([entry("0.9.0", { date: "2026-02-30" })])).toMatch(/date/));
  it("a released entry with no date", () => expect(one([entry("0.9.0", { date: null })])).toMatch(/date/));
  it("dates out of order", () => expect(one([entry("1.0.0", { date: "2026-11-01" }), entry("0.9.0", { date: "2026-11-25" })])).toMatch(/after the date/));
  it("no notes", () => expect(one([entry("0.9.0", { notes: [] })])).toMatch(/no notes/));
  it("an empty note", () => expect(one([entry("0.9.0", { notes: ["  "] })])).toMatch(/empty/));
  it("an empty title", () => expect(one([entry("0.9.0", { title: "" })])).toMatch(/title is empty/));
  it("a banned word", () => expect(one([entry("0.9.0", { notes: ["No more crash landings."] })])).toMatch(/banned word \(crash\)/));
  it("an issue number", () => expect(one([entry("0.9.0", { notes: ["Story cards (#220)."] })])).toMatch(/issue number/));
  it("a commit id", () => expect(one([entry("0.9.0", { notes: ["Built from d855dc03."] })])).toMatch(/commit id/));
  it("a file name", () => expect(one([entry("0.9.0", { notes: ["A new settings-menu.js."] })])).toMatch(/file name/));
  it("a code word", () => expect(one([entry("0.9.0", { notes: ["The showModal dialog."] })])).toMatch(/code word/));
  it("a team word", () => expect(one([entry("0.9.0", { notes: ["Merged the epic."] })])).toMatch(/team word/));
  it("a pending mark that is not true or false", () => expect(one([entry("0.9.0", { pending: undefined })])).toMatch(/pending/));
});

describe("dates", () => {
  it("checks real calendar dates", () => {
    expect(isIsoDate("2026-11-25")).toBe(true);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2026-13-01")).toBe(false);
    expect(isIsoDate("25 Nov 2026")).toBe(false);
    expect(isIsoDate(null)).toBe(false);
  });

  it("formats a date the same way in every locale", () => {
    expect(formatDate("2026-11-25")).toBe("25 November 2026");
    expect(formatDate("2027-01-02")).toBe("2 January 2027");
  });
});
