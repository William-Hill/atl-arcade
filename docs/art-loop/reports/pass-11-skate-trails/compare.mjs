// Run from the worktree root. Pass the absolute directory containing before/ and after/.
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const distance = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
const round = x => +x.toFixed(4);

// Reconstruct both outside corners from the instance attributes. The old
// shader uses a separate horizontal normal per quad. Ignore zero-area tips.
function end(row, head) {
  const { center, axis, edges, params, orient } = row;
  const point = edges ? (head ? axis : center) : center.map((x, i) => x + (head ? 1 : -1) * axis[i]);
  const w = params[0] * orient[+head] / (Math.hypot(axis[0], axis[2]) || 1);
  const [x, z] = edges ? edges.slice(head ? 2 : 0) : [axis[2] * w, -axis[0] * w];
  return { point, corners: [-1, 1].map(s => [point[0] + s * x, point[1], point[2] + s * z]) };
}

function inspect(frame, revised) {
  const { ribbons, tick, state, pos, cam, draws, clipped } = frame;
  const misses = [], tips = [], lengths = [];
  let previous;
  for (const row of ribbons) {
    assert.equal(Boolean(row.edges), revised);
    const head = end(row, true), tail = end(row, false);
    const length = distance(head.point, tail.point);
    if (length < 1e-6) continue;
    if (previous && distance(previous.point, head.point) < 0.001) {
      misses.push(Math.max(...head.corners.map((p, i) => distance(p, previous.corners[i]))));
    } else {
      tips.push(head.point);
      lengths.push(0);
    }
    lengths[lengths.length - 1] += length;
    previous = tail;
  }
  const maxEdgeMismatchMm = round(1000 * Math.max(0, ...misses));
  if (revised) assert.equal(maxEdgeMismatchMm, 0);
  return { tick, state, pos, cam, draws, clipped, instances: ribbons.length, joints: misses.length,
    maxEdgeMismatchMm, lengths: lengths.map(round), tips, alpha: round(ribbons[0]?.params[1] ?? 0) };
}

function summarize({ samples, ...rest }) {
  const sorted = samples.toSorted((a, b) => a - b);
  const p = q => sorted[Math.ceil(q * sorted.length) - 1];
  return { ...rest, fps: round(1000 * samples.length / samples.reduce((a, b) => a + b, 0)),
    p95: p(.95), p99: p(.99), worst: p(1), over25: samples.filter(t => t > 25).length, samples };
}

const dir = process.argv[2];
const results = {};
for (const quality of ["high", "phone"]) for (const look of ["pbr", "toon"]) {
  for (const view of quality === "high" ? ["follow", "fixed"] : ["follow"]) {
    const key = [quality, look, view].join("-");
    const pair = results[key] = {};
    for (const version of ["before", "after"]) {
      const { frames, timing, ...meta } = JSON.parse(readFileSync(dir + "/" + version + "/" + key + ".json"));
      assert.deepEqual(meta.errors, []);
      const data = frames.map(f => inspect(f, version === "after"));
      const stats = timing && summarize(timing);
      pair[version] = { ...meta, frames: data, timing: stats };
      const turn = data.find(f => f.tick === 200);
      assert.equal(turn.tips.length, 2);
      if (version === "after") {
        for (const tick of [201, 207, 214]) {
          const air = data.find(f => f.tick === tick);
          assert.equal(air.state, "air");
          assert.deepEqual(air.tips, turn.tips);
          assert.ok(air.alpha < turn.alpha);
        }
        assert.equal(data.find(f => f.tick === 229).instances, 0);
      }
      console.log(key, version, turn.joints, turn.maxEdgeMismatchMm, turn.lengths, meta.ready, meta.loaded,
        stats && [stats.fps, stats.p95, stats.p99, stats.worst, stats.over25]);
    }
    const match = r => [r.query, r.viewport, r.gpu, r.frames.map(f => [f.tick, f.state, f.pos, f.cam]),
      r.timing && [r.timing.start, r.timing.end, r.timing.cam, r.timing.tick]];
    assert.deepEqual(match(pair.before), match(pair.after));
  }
}
writeFileSync(dir + "/rides.json", JSON.stringify(results));
