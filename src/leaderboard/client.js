// #21. Rush's score-only contract, scoped to a Skate ATL level. The default
// build never connects to a service. A deployment can opt in to a compatible
// server without pointing at the unrelated Rush prize board.
const LIMIT = 10;
const validScore = (score) => Number.isSafeInteger(score) && score >= 0;
function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)) return false;
  // Date.parse silently rolls February 30 into March. Compare the calendar
  // part separately so a valid timezone offset can still cross midnight.
  const day = value.slice(0, 10);
  return Number.isFinite(Date.parse(value)) && new Date(day).toISOString().startsWith(day);
}
const validEntry = (e) => e && typeof e.initials === "string" && /^[A-Z]{3}$/.test(e.initials) && validScore(e.score) &&
  validDate(e.createdAt);
const byScore = (a, b) => b.score - a.score || Date.parse(a.createdAt) - Date.parse(b.createdAt);
const ranked = (entries) => entries.slice(0, LIMIT).map(({ initials, score, createdAt }, i) => ({ initials, score, createdAt, rank: i + 1 }));

export class LeaderboardClient {
  constructor({ level, storage, base = import.meta.env?.VITE_SKATE_LEADERBOARD_API_BASE ?? "", fetcher = globalThis.fetch }) {
    this.level = level;
    this.key = "atl.leaderboard." + level;
    this.storage = storage;
    this.local = [];
    this.fetcher = fetcher;
    this.base = base.trim().replace(/\/+$/, "");
  }

  readLocal() {
    if (!this.storage) return this.local;
    try {
      const rows = JSON.parse(this.storage.getItem(this.key) ?? "[]");
      return Array.isArray(rows) ? ranked(rows.filter(validEntry).sort(byScore)) : [];
    } catch {
      return this.local;
    }
  }

  async request(method, body) {
    const query = new URLSearchParams({ level: this.level });
    if (method === "GET") query.set("limit", String(LIMIT));
    const response = await this.fetcher(this.base + "/api/leaderboard?" + query, {
      method,
      ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error("Leaderboard unavailable");
    const data = await response.json();
    if (data.level !== this.level) throw new Error("Leaderboard level mismatch");
    return data;
  }

  // Save first, even when online. The 11th-place sentinel means outside the
  // top ten. Discard older off-board runs instead of inventing an exact rank.
  async submit(initials, score) {
    const entry = { initials, score, createdAt: new Date().toISOString() };
    if (!validEntry(entry)) throw new TypeError("Invalid score or skater tag");
    const entries = [...this.readLocal(), entry].sort(byScore);
    const rank = entries.indexOf(entry) + 1;
    this.local = ranked(entries);
    const localRank = rank <= LIMIT ? rank : null;
    this.localRank = localRank;
    try {
      this.storage?.setItem(this.key, JSON.stringify(this.local));
    } catch {
      this.storage = null; // keep all subsequent results in memory this session
    }
    if (this.base) {
      try {
        const data = await this.request("POST", { initials, score, consent: false, source: "skate-atl" });
        if (Number.isSafeInteger(data.rank) && data.rank > 0) {
          return { rank: data.rank, qualifiedForBoard: data.rank <= LIMIT, offline: false };
        }
      } catch { /* Keep the local result. Never retry a possibly accepted POST. */ }
    }
    return { rank: localRank, qualifiedForBoard: rank <= LIMIT, offline: true };
  }

  async fetchTop(submittedRank = 0) {
    if (this.base) {
      try {
        const { entries } = await this.request("GET");
        // An outside-top-ten receipt requires a full board, even when the
        // GET is served by a stale replica. Keep the local board otherwise.
        if (Array.isArray(entries) && entries.length >= Math.min(submittedRank, LIMIT) &&
            entries.length <= LIMIT && entries.every(validEntry)) {
          return { entries: ranked(entries.sort(byScore)), offline: false };
        }
      } catch { /* Fall back to the device's board. */ }
    }
    return { entries: this.readLocal(), offline: true };
  }
}
