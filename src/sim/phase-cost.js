// The CPU time of a sim step by phase (#496). Pure: the clock is passed in,
// so Vitest can test it with a fake clock.
//
// A step function that gets a probe calls begin() one time, then mark(phase)
// after each piece of work. mark() adds the time since the last call to that
// phase. With no probe, a step function reads no clock.
//
//   decide     what the agent wants: give way, the lane, the speed, a talk,
//              a goal, a pause
//   proximity  the search for neighbors, the overlap tests and the contact
//   move       the new position on the line, the ground height, the grid
//   other      the far-step test, the state copy, a walker that spawns again
//
// rows() gives one row for each step: { decide, proximity, move, other } in
// the unit of the clock (ms with performance.now()).

export const PHASES = ["decide", "proximity", "move", "other"];

export function createPhaseCost(now) {
  const rows = [];
  let row = null;
  let last = 0;
  return {
    begin() {
      row = { decide: 0, proximity: 0, move: 0, other: 0 };
      rows.push(row);
      last = now();
    },
    mark(phase) {
      const t = now();
      row[phase] += t - last;
      last = t;
    },
    rows: () => rows,
  };
}

// The mean and the 95th percentile of each phase and of their sum, over
// `rows`. The first `skip` rows (the warm-up) are left out.
export function phaseSummary(rows, skip = 0) {
  const used = rows.slice(skip);
  const out = {};
  const stat = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const mean = sorted.reduce((sum, v) => sum + v, 0) / Math.max(1, sorted.length);
    const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * 0.95))] : 0;
    return { mean, p95 };
  };
  for (const phase of PHASES) out[phase] = stat(used.map((r) => r[phase]));
  out.sum = stat(used.map((r) => PHASES.reduce((sum, phase) => sum + r[phase], 0)));
  return out;
}
