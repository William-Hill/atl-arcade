// Pure: the draw split of many frames (src/perf/draw-split.js report())
// as one table. For each pass and family it gives the mean and the maximum
// draw calls and triangles for each frame (#494). A family with no draw in a
// frame counts as 0 in that frame.
export function familyTable(frames) {
  const n = frames.length;
  const round = (v) => Math.round(v * 10) / 10;
  const rows = new Map();
  let calls = 0;
  let triangles = 0;
  let maxCalls = 0;
  let maxTriangles = 0;
  for (const f of frames) {
    calls += f.total.calls;
    triangles += f.total.triangles;
    maxCalls = Math.max(maxCalls, f.total.calls);
    maxTriangles = Math.max(maxTriangles, f.total.triangles);
    for (const r of f.rows) {
      const key = `${r.pass}|${r.kind}`;
      const row = rows.get(key) ?? { pass: r.pass, kind: r.kind, calls: 0, triangles: 0, maxCalls: 0, maxTriangles: 0 };
      row.calls += r.calls;
      row.triangles += r.triangles;
      row.maxCalls = Math.max(row.maxCalls, r.calls);
      row.maxTriangles = Math.max(row.maxTriangles, r.triangles);
      rows.set(key, row);
    }
  }
  const families = [...rows.values()]
    .map((r) => ({ pass: r.pass, kind: r.kind, meanCalls: round(r.calls / n), maxCalls: r.maxCalls, meanTriangles: Math.round(r.triangles / n), maxTriangles: r.maxTriangles }))
    .sort((a, b) => b.meanCalls - a.meanCalls || b.meanTriangles - a.meanTriangles);
  return {
    frames: n,
    total: n ? { meanCalls: round(calls / n), maxCalls, meanTriangles: Math.round(triangles / n), maxTriangles } : { meanCalls: 0, maxCalls: 0, meanTriangles: 0, maxTriangles: 0 },
    families,
  };
}
