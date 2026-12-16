// Original mono synthesis at 16 kHz. Reuse the same samples across both
// balconies with a phase offset. No per-bird or per-spectator audio nodes.
const RATE = 16000;
const TAU = 2 * Math.PI;

export function placeBuffer(ctx, crowd) {
  const buffer = ctx.createBuffer(1, 6 * RATE, RATE);
  const data = buffer.getChannelData(0);
  let low = 0;
  let mid = 0;
  for (let i = 0; i < data.length; i++) {
    // Wind in leaves or a low wash of voices, with slow fluctuations.
    const white = Math.random() * 2 - 1;
    low += 0.09 * (white - low);
    mid += (crowd ? 0.36 : 0.62) * (white - mid);
    data[i] = (mid - low) * (0.28 + 0.09 * Math.sin(TAU * i / RATE * 2 / 3));
  }
  function call(at, duration, hz, sweep, volume) {
    let phase = 0;
    for (let j = 0; j < duration * RATE; j++) {
      const t = j / (duration * RATE);
      phase += TAU * (hz + sweep * Math.sin(Math.PI * t) - sweep * t) / RATE;
      const voice = crowd
        ? Math.sin(phase) + 0.6 * Math.sin(phase * 2) + 0.35 * Math.sin(phase * 3)
        : Math.sin(phase);
      data[Math.round(at * RATE) + j] += volume * voice * Math.sin(Math.PI * t) ** 2;
    }
  }
  if (crowd) {
    // Overlapping, independently pitched syllables.
    for (let i = 0; i < 72; i++) {
      call(5.6 * Math.random(), 0.14 + 0.23 * Math.random(), 145 + 180 * Math.random(), 30, 0.08);
    }
  } else {
    for (const at of [0.25, 2.72, 4.1]) {
      call(at, 0.16, 2430, 560, 0.22);
      call(at + 0.19, 0.1, 2850, 390, 0.15);
    }
  }
  return buffer;
}

// A short syncopated handclap answer. Several palms, one buffer and one
// playback per bank. Keep the tail well inside the next combo window.
export function applause(ctx) {
  const buffer = ctx.createBuffer(1, RATE * 0.42, RATE);
  const data = buffer.getChannelData(0);
  for (const at of [0, 0.012, 0.048, 0.145, 0.166, 0.23, 0.255]) {
    let low = 0;
    for (let i = 0; i < RATE * 0.14; i++) {
      const white = Math.random() * 2 - 1;
      low += 0.38 * (white - low);
      data[Math.round(at * RATE) + i] += (white - low) * Math.exp(-i / (RATE * 0.018));
    }
  }
  return buffer;
}
