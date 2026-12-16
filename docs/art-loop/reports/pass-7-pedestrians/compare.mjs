// From any directory with both sets of JSON beside this file.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = file => JSON.parse(readFileSync(new URL(file+".json", import.meta.url)));
const stats = (run,revision) => {
  const dt = run.rides.flatMap(r=>r.intervals).sort((a,b)=>a-b);
  const percentile = p => dt[Math.ceil(dt.length*p)-1];
  return {
    revision, quality:run.quality, ready:Math.round(run.ready), loaded:Math.round(run.loaded),
    intervals:dt.length, fps:+(1000*dt.length/dt.reduce((a,b)=>a+b)).toFixed(2),
    p95:percentile(0.95), p99:percentile(0.99), max:dt.at(-1), over25:dt.filter(x=>x>25).length,
  };
};
const start = ride => Object.entries(ride.people).map(([id,p])=>[id,p.dx,p.dz,p.role,p.poses[0]]);
for (const batch of ["rides","repeat"]) {
  const before = read("before/"+batch);
  const after = read("after/"+batch);
  const rows = [];
  for (const [i,run] of before.entries()) {
    const next = after[i];
    for (const key of ["version","quality","query","viewport","gpu","count","frames","verts"]) assert.deepEqual(next[key],run[key]);
    assert.equal(run.errors.length+next.errors.length,0);
    for (const [j,a] of run.rides.entries()) {
      const b = next.rides[j];
      assert.equal(a.trace,b.trace);
      assert.equal(a.bumps+b.bumps,0);
      if (batch==="rides") {
        assert.equal(a.shotTrace,b.shotTrace);
        assert.deepEqual(start(a),start(b));
        assert.equal(a.shotBumps+b.shotBumps,0);
        for (const p of Object.values(b.people)) {
          assert.notEqual(p.poses.at(-1)[1],2);
          if (p.poses[0][1]===1) assert(p.poses.every(([,pose])=>pose===1));
        }
      }
    }
    rows.push(stats(run,"before"),stats(next,"after"));
  }
  console.table(rows);
}
assert.deepEqual(read("before/control"),read("after/control"));
const before = read("before/passes"), after = read("after/passes");
assert.equal(after.length,24);
for (const [i,p] of after.entries()) {
  const old = before[i];
  for (const key of ["tier","name","seed","decision"]) assert.equal(old[key],p[key]);
  assert.equal(p.overlaps+p.bumps+p.seatPops,0);
  assert(p.gap>=old.gap && p.stops<=old.stops && p.bankStops<=old.bankStops && p.maxStep<=old.maxStep);
  assert(p.starts[0]===0 && p.starts.at(-1)>0);
}
for(const rows of [before,after]){
  const sum = key => rows.reduce((n,p)=>n+p[key],0);
  console.log(Object.fromEntries(["cheers","overlaps","bumps","bankStops","stops","seats","seatPops"].map(k=>[k,sum(k)])),
    {minGap:Math.min(...rows.map(p=>p.gap)),maxYaw:Math.max(...rows.map(p=>p.maxYaw)),lastCue:Math.max(...rows.flatMap(p=>p.starts))});
}
