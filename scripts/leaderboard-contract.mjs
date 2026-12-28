// #21. Exercise the real HTTP client over loopback with disposable in-memory
// storage. No score or credentials leave this computer. No service is deployed.
import { createServer } from "node:http";
import { once } from "node:events";
import assert from "node:assert/strict";
import { LeaderboardClient } from "../src/leaderboard/client.js";

const tables = new Map(), calls = [], errors = [];
let fault = false;
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://localhost");
    assert.equal(url.pathname, "/api/leaderboard");
    const level = url.searchParams.get("level");
    assert.ok(["rink", "beltline-eastside"].includes(level));
    assert.ok(!request.headers.authorization && !request.headers.cookie && !request.headers.referer);
    calls.push([level, request.method]);
    if (!tables.has(level)) tables.set(level, []);
    const scores = tables.get(level);
    let result;
    if (request.method === "POST") {
      let raw = "";
      for await (const part of request) raw += part;
      const body = JSON.parse(raw);
      assert.deepEqual(Object.keys(body).sort(), ["consent","initials","score","source"]);
      assert.equal(body.source, "skate-atl");
      assert.equal(body.consent, false);
      const entry = {score:body.score, initials:body.initials, createdAt:new Date().toISOString()};
      scores.push(entry);
      scores.sort((a,b)=>b.score-a.score);
      result = {level,rank:scores.indexOf(entry)+1};
    } else {
      assert.equal(request.method,"GET");
      assert.equal(url.searchParams.get("limit"),"10");
      result = {level,entries:scores.slice(0,10)};
    }
    // Simulate the server committing a result but losing its response.
    if (fault) return response.destroy();
    response.writeHead(200, {"Content-Type":"application/json"});
    response.end(JSON.stringify(result));
  } catch (e) {
    errors.push(e.message);
    response.writeHead(400);
    response.end();
  }
});
server.listen(0,"127.0.0.1");
await once(server, "listening");
try {
  const base = "http://127.0.0.1:" + server.address().port;
  const board = (level) => new LeaderboardClient({level,base});
  const street = board("beltline-eastside"), rink = board("rink");
  for (let i=0;i<12;i++) assert.deepEqual(await street.submit("NIA", 100*i), {offline:false,rank:1,qualifiedForBoard:true});
  const receipt = await street.submit("MAR", 30);
  assert.equal(receipt.qualifiedForBoard,false);
  assert.equal(receipt.rank,12);
  const other = await board("beltline-eastside").fetchTop();
  assert.equal(other.offline,false);
  assert.deepEqual(other.entries.map(r=>r.score), Array.from({length:10},(_,i)=>1100-i*100));
  assert.deepEqual(await rink.fetchTop(),{offline:false,entries:[]});
  assert.equal((await rink.submit("MAR",500)).offline,false);
  fault=true;
  assert.equal((await rink.submit("NIA",600)).offline,true);
  const local = await rink.fetchTop();
  assert.ok(local.offline);
  assert.deepEqual(local.entries.map(r=>r.score),[600,500]);
  fault=false;
  const back = await board("rink").fetchTop();
  assert.equal(back.offline,false);
  assert.deepEqual(back.entries,local.entries.map((r,i)=>({...r,createdAt:back.entries[i].createdAt})));
  assert.equal(calls.filter(([id,method])=>id==="rink" && method==="POST").length,2);
  assert.deepEqual(errors,[]);
  console.log("PASS. Two levels, 15 POSTs, 10 ranked results, offline fallback, reconnect and no duplicate submission.");
} finally {
  server.close();
  server.closeAllConnections();
}
