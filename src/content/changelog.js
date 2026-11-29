// The changelog (#453): the one source of the version that the player sees.
// Pure data and pure helpers. No DOM.
//
// One entry for each player release (v0.9.0, v1.0.0, v1.1.0), not for each
// commit or deploy. The newest entry comes first. The newest released entry
// gives the version on screen: vite.config.js reads it at build time
// (__GAME_VERSION__), so the first download holds only the version text. The
// "What is new" dialog (src/ui/whats-new.js) loads this list when it opens.
//
// An entry:
// - version: "major.minor.patch", with no "v".
// - date: the release date, "YYYY-MM-DD". null while the entry is pending.
// - title: a short name for the release.
// - notes: what changed, for the player. No issue numbers, no commit ids,
//   no code words. The banned word list (src/content/banned-words.js) applies.
// - revision: the source revision of the release (a commit id). The player
//   does not see it. null while the entry is pending.
// - pending: true for a release that is not out yet. A pending entry stays
//   off the screen, and it does not give the version. The release routine
//   (README.md, "Release") removes the mark on the day of the release.
//
// Do not add older releases than v0.9.0: there were none.

export const CHANGELOG = Object.freeze([
  Object.freeze({
    version: "0.9.0",
    date: "2026-11-25",
    title: "The first release",
    revision: "d855dc03",
    pending: false,
    notes: Object.freeze([
      "An intro and a title screen before the first ride.",
      "A new logo and new key art.",
      "Landmark story cards, a results row, and Reset progress.",
      "Claim effects: a burst, petals, a golden-hour rim, and a map pulse.",
      "Tour mode: no timer, reach warnings, and a soft round end.",
      "Grind claims: the game highlights the rail or the curb, and a goal line follows the challenge.",
      "Find banners: the game never drops a find, and it finds large spots near their icon.",
      "Animated text callouts for the round start, a claimed spot, a combo, and the round end.",
      "Camera effects: a wider view at speed, a landing dip, shake, a grind lean, a zoom, and a flash.",
      "The game teaches the moves in the world in the first 30 seconds.",
      "Skatepark fixes: the ledge bonk, the quarter pipe launch, the grind score, and clipping.",
      "The round goals and their progress on the HUD, and clearer HUD text.",
      "Dance fixes: a wider stance and clear poses.",
      "Stopped cars do not hold the skater.",
      "A load screen and a smaller first download.",
      "Layout fixes for phone portrait and landscape.",
      "Phones use the toon look, because it runs faster.",
    ]),
  }),
]);

const VERSION_RE = /^\d+\.\d+\.\d+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// [major, minor, patch] of "1.2.3", or null.
export function parseVersion(text) {
  if (typeof text !== "string" || !VERSION_RE.test(text)) return null;
  return text.split(".").map(Number);
}

// < 0 when a is older than b, 0 when equal, > 0 when a is newer.
export function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

// True for a real calendar date "YYYY-MM-DD" ("2026-02-30" is false).
export function isIsoDate(text) {
  if (typeof text !== "string" || !DATE_RE.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

// The entries that a player can see: the released ones, newest first.
export function releasedEntries(list = CHANGELOG) {
  return list.filter((e) => e.pending !== true);
}

// The version on screen: the newest released entry, or null.
export function shownVersion(list = CHANGELOG) {
  return releasedEntries(list)[0]?.version ?? null;
}

// Words for the team, not the player: an issue number, a commit id, a file
// name, code, or a tool name.
const DEV_TEXT = [
  [/#\d/, "an issue number"],
  [/\b(?=[0-9a-f]*\d)[0-9a-f]{7,40}\b/, "a commit id"],
  [/`/, "code"],
  [/\b\w+\.(js|mjs|json|md|glb|html|css)\b/i, "a file name"],
  [/\b[a-z]+[A-Z]\w*\b/, "a code word"],
  [/\w_\w/, "a code word"],
  [/\b(PR|commit|merge|merged|repo|branch|issue|Vitest|Playwright|Vercel|deploy|refactor|epic)\b/i, "a team word"],
];

// The problems of a changelog list, as text. Empty when the list is valid.
// bannedIn: src/content/banned-words.js (passed in, so this module stays
// small for the dialog).
export function changelogProblems(list, bannedIn = () => []) {
  const problems = [];
  const seen = new Set();
  let prev = null;
  list.forEach((e, i) => {
    const at = `entry ${i} (${e?.version})`;
    if (!parseVersion(e?.version)) {
      problems.push(`${at}: the version is not "major.minor.patch"`);
      return;
    }
    if (seen.has(e.version)) problems.push(`${at}: the version is not unique`);
    seen.add(e.version);
    if (prev && compareVersions(e.version, prev.version) >= 0) problems.push(`${at}: not newer-first after ${prev.version}`);
    if (typeof e.pending !== "boolean") problems.push(`${at}: pending is not true or false`);
    if (e.pending === false) {
      if (!isIsoDate(e.date)) problems.push(`${at}: the date is not a valid YYYY-MM-DD`);
      if (typeof e.revision !== "string" || !/^[0-9a-f]{7,40}$/.test(e.revision)) problems.push(`${at}: the revision is not a commit id`);
      if (prev && prev.pending === false && isIsoDate(prev.date) && isIsoDate(e.date) && e.date > prev.date) problems.push(`${at}: the date is after the date of the newer entry`);
    } else if (e.pending === true) {
      if (e.date !== null && !isIsoDate(e.date)) problems.push(`${at}: the date is not null or a valid YYYY-MM-DD`);
      if (prev && prev.pending === false) problems.push(`${at}: a pending entry is older than a released entry`);
    }
    const texts = [["title", e.title], ...(Array.isArray(e.notes) ? e.notes.map((n, j) => [`note ${j}`, n]) : [])];
    if (!Array.isArray(e.notes) || e.notes.length === 0) problems.push(`${at}: no notes`);
    for (const [name, text] of texts) {
      if (typeof text !== "string" || !text.trim()) {
        problems.push(`${at}: the ${name} is empty`);
        continue;
      }
      const banned = bannedIn(text);
      if (banned.length) problems.push(`${at}: the ${name} has a banned word (${banned.join(", ")})`);
      for (const [re, what] of DEV_TEXT) if (re.test(text)) problems.push(`${at}: the ${name} has ${what}`);
    }
    prev = e;
  });
  return problems;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// "2026-11-25" -> "25 November 2026". The same text in every locale.
export function formatDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
