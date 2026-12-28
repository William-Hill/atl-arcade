import { expect, it, vi } from "vitest";
import { LeaderboardClient } from "./client.js";

function localStorageStub() {
  const data = new Map();
  return { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) };
}

const level = "beltline-eastside";
const base = "https://scores.invalid/";
const response = (fields) => ({ ok: true, json: async () => ({ level, ...fields }) });

it("stores ten scores per level and breaks ties in run order, including equal timestamps", async () => {
  const storage = localStorageStub();
  const fetcher = vi.fn();
  const client = new LeaderboardClient({ level, storage, fetcher, base: "" });
  for (let score = 0; score < 11; score++) await client.submit("NIA", score);
  expect(await client.submit("MAR", 10)).toEqual({ rank: 2, qualifiedForBoard: true, offline: true });
  expect(await client.submit("NIA", 0)).toEqual({ rank: null, qualifiedForBoard: false, offline: true });
  const { entries } = await new LeaderboardClient({ level, storage, fetcher, base: "" }).fetchTop();
  expect(entries.map((e) => e.score)).toEqual([10, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  expect(entries[0].initials).toBe("NIA");
  expect(entries[1].initials).toBe("MAR");
  expect(JSON.parse(storage.getItem(client.key))).toHaveLength(10);
  expect(new LeaderboardClient({ level: "greybox", storage }).readLocal()).toEqual([]);
  expect(fetcher).not.toHaveBeenCalled();
});

it("recovers from corrupt or unavailable storage and keeps the session playable", async () => {
  const storage = localStorageStub();
  storage.setItem("atl.leaderboard.greybox", "bad json");
  const client = new LeaderboardClient({ level: "greybox", storage, base: "" });
  await client.submit("NIA", 120);
  storage.setItem = () => { throw new Error("quota"); };
  await client.submit("MAR", 130);
  await client.submit("NIA", 125);
  expect((await client.fetchTop()).entries.map((e) => e.score)).toEqual([130, 125, 120]);
  expect(client.storage).toBeNull();
});

it("rejects invalid scores or initials and filters malformed stored rows", async () => {
  const storage = localStorageStub();
  const fetcher = vi.fn();
  const client = new LeaderboardClient({ level, storage, base, fetcher });
  storage.setItem(client.key, JSON.stringify([{}, null, { initials: "<b>", score: 21, createdAt: "2026-01-01" }]));
  expect(client.readLocal()).toEqual([]);
  for (const score of [-1, 0.5, Infinity, NaN, "10", 2 ** 53]) await expect(client.submit("NIA", score)).rejects.toThrow();
  await expect(client.submit("exploit", 50)).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});

it("opts in to the Rush POST and GET shape with level isolation and no identity", async () => {
  const entries = [{ initials: "MAR", score: 3000, createdAt: "2026-12-26T01:00:00Z" }];
  const fetcher = vi.fn().mockResolvedValueOnce(response({ rank: 1 })).mockResolvedValueOnce(response({ entries }));
  const client = new LeaderboardClient({ level, base, fetcher });
  const submitted = client.submit("MAR", 3000);
  expect(client.local[0].score).toBe(3000);
  expect(await submitted).toEqual({ rank: 1, qualifiedForBoard: true, offline: false });
  expect(await client.fetchTop()).toEqual({ entries: [{ ...entries[0], rank: 1 }], offline: false });
  const [post, get] = fetcher.mock.calls;
  expect(post[0]).toBe(base + "api/leaderboard?level=beltline-eastside");
  expect(post[1]).toMatchObject({ method: "POST", credentials: "omit", referrerPolicy: "no-referrer" });
  expect(JSON.parse(post[1].body)).toEqual({ initials: "MAR", score: 3000, source: "skate-atl", consent: false });
  expect(get[0]).toBe(base + "api/leaderboard?level=beltline-eastside&limit=10");
  expect(get[1].method).toBe("GET");
});

it.each([
  ["offline", () => Promise.reject(new Error("no network"))],
  ["HTTP failure", () => ({ ok: false })],
  ["malformed response", () => response({ rank: -1, entries: [{}] })],
  ["different level", () => response({ level: "greybox", rank: 2, entries: [] })],
])("uses the local board on %s without duplicating the score", async (_, fetcher) => {
  const client = new LeaderboardClient({ level, base, fetcher });
  expect((await client.submit("MAR", 500)).offline).toBe(true);
  const top = await client.fetchTop();
  expect(top.offline).toBe(true);
  expect(top.entries).toHaveLength(1);
  expect(top.entries[0].score).toBe(500);
});

it.each(["0", "2026-02-30T00:00:00Z"])("rejects malformed date %s locally and online", async (createdAt) => {
  const entries = [{ initials: "NIA", score: 99, createdAt }];
  const storage = localStorageStub();
  const client = new LeaderboardClient({ level, storage, base, fetcher: async () => response({ entries }) });
  storage.setItem(client.key, JSON.stringify(entries));
  expect(client.readLocal()).toEqual([]);
  expect(await client.fetchTop()).toEqual({ offline: true, entries: [] });
});

it("keeps the saved score when a rank outside the top ten returns an incomplete board", async () => {
  const client = new LeaderboardClient({ level, base, fetcher: async () => response({ rank: 11, entries: [] }) });
  const receipt = await client.submit("MAR", 50);
  expect(await client.fetchTop(receipt.rank)).toMatchObject({ offline: true, entries: [{ score: 50 }] });
});

it("keeps each receipt's offline rank if requests resolve out of order", async () => {
  const waiting = [];
  const client = new LeaderboardClient({level, base, fetcher: () => new Promise(resolve => waiting.push(resolve))});
  const first = client.submit("NIA", 100);
  const second = client.submit("MAR", 90);
  waiting[1]({ok:false});
  waiting[0]({ok:false});
  expect((await first).rank).toBe(1);
  expect((await second).rank).toBe(2);
});
