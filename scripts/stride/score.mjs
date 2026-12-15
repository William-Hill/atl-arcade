const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
const p95 = values => values.toSorted((a, b) => a - b)[Math.ceil(0.95 * values.length) - 1];
const planted = foot => foot.gap <= 0.005;
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

export function score(runs, reference) {
  const slip = [];
  const live = [];
  const hip = [];
  const swivel = [];
  const sway = [];
  const cost = [];
  let missed = 0;
  let worstGap = 0;
  for (const [j, frames] of runs.entries()) {
    const baseline = reference[j];
    if (frames.length !== baseline.length) throw Error("Mismatched replay lengths");
    for (let i = 2; i < frames.length; i++) {
      const frame = frames[i];
      const prev = frames[i - 1];
      hip.push(Math.abs(frame.hip - 2 * prev.hip + frames[i - 2].hip) * 3600);
      sway.push(frame.hip ** 2);
      cost.push(frame.cost ?? 0);
      worstGap = Math.max(worstGap, Math.abs(Math.min(...frame.feet.map(foot => foot.gap))));
      for (const [side, foot] of frame.feet.entries()) {
        const last = prev.feet[side];
        const angle = wrap(foot.yaw - last.yaw);
        swivel.push(Math.abs(angle) * 60);
        const axis = last.yaw + angle / 2;
        // Project the truck velocity onto the horizontal axle at mid-tick.
        const lateral = 60 * Math.abs((foot.x - last.x) * Math.sin(axis) + (foot.z - last.z) * Math.cos(axis));
        const contact = planted(foot) && planted(last);
        if (contact) live.push(lateral);
        // Keep the comparison paired even if a treatment loses contact.
        if (planted(baseline[i].feet[side]) && planted(baseline[i - 1].feet[side])) {
          slip.push(lateral);
          if (!contact) missed++;
        }
      }
    }
  }
  const result = {
    slip: mean(slip), liveSlip: mean(live), slip95: p95(slip), hip95: p95(hip),
    swivel95: p95(swivel), peakHip: Math.max(...hip), peakYaw: Math.max(...swivel),
    sway: Math.sqrt(mean(sway)), lost: missed / slip.length,
    supportMm: worstGap * 1000, meanMs: mean(cost), p95Ms: p95(cost),
    contacts: slip.length, frames: hip.length,
  };
  if (!Object.values(result).every(Number.isFinite)) throw Error("Invalid score or no contacts");
  return result;
}

// A win requires incremental value over the hand corrections on each
// rig. Guard against damping away the stride or just lifting a wheel.
export function gates({ original, manual, model }) {
  return {
    slip: model.slip <= 0.9 * manual.slip && model.slip <= 0.75 * original.slip,
    liveSlip: model.liveSlip < manual.liveSlip && model.liveSlip < original.liveSlip,
    tailSlip: model.slip95 <= 1.1 * manual.slip95,
    hip: model.hip95 < original.hip95 && model.hip95 <= 1.02 * manual.hip95,
    sway: Math.abs(model.sway / original.sway - 1) < 0.1,
    swivel: model.swivel95 <= 1.2 * original.swivel95,
    peak: model.peakYaw <= 1.2 * original.peakYaw && model.peakHip <= original.peakHip,
    support: model.lost < 0.01 && model.supportMm < 2,
    budget: model.p95Ms <= 0.5,
  };
}
