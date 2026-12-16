// Player feedback shares the unlocked BeatClock context. A single sample of
// rough pavement drives both contact sounds. No timing or scoring lives here.
import { SKATE } from "../sim/skate/constants.js";

// The existing SFX and chimes own impacts and musical cues.

function pavement(ctx) {
  const rate = 24000;
  const buffer = ctx.createBuffer(1, rate * 2, rate);
  const data = buffer.getChannelData(0);
  // Irregular short rattles over the continuous grain. The rear axle hits
  // the same seams about 18 ms after the front one at cruising speed.
  const axle = Math.round(rate * 0.018);
  let rattle = 0;
  for (let i = 0; i < data.length; i++) {
    if (Math.random() < 0.0004) rattle = 0.4;
    data[i] = (Math.random() * 2 - 1) * (0.35 + rattle) + (i >= axle ? data[i - axle] * 0.25 : 0);
    rattle *= 0.994;
  }
  return buffer;
}

function createMix(ctx, texture) {
  const output = ctx.createGain();
  output.connect(ctx.destination);
  const loop = ctx.createBufferSource();
  loop.buffer = texture;
  loop.loop = true;

  function contact(type, hz, q) {
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = hz;
    filter.Q.value = q;
    const level = ctx.createGain();
    level.gain.value = 0;
    loop.connect(filter).connect(level).connect(output);
    return { gain: level.gain, hz: filter.frequency };
  }

  const wheels = contact("lowpass", 230, 4);
  const rail = contact("bandpass", 1720, 3);
  loop.start();
  let prevSpeed = -1;
  let prevRoll = 0;
  let prevSlide = 0;

  // Short attacks avoid clicks. All one-shots, including delayed notes,
  // end on the audio clock and share the same fade on pause.
  function play(source, when, peak, duration) {
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0, when);
    envelope.gain.linearRampToValueAtTime(peak, when + 0.003);
    envelope.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    source.connect(envelope).connect(output);
    source.start(when);
    source.stop(when + duration);
  }

  function tone(when, hz, peak, duration, endHz = hz) {
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(hz, when);
    if (hz !== endHz) osc.frequency.exponentialRampToValueAtTime(endHz, when + duration * 0.6);
    play(osc, when, peak, duration);
  }

  function tap(when, rate, peak) {
    const source = ctx.createBufferSource();
    source.buffer = texture;
    source.playbackRate.value = rate;
    play(source, when, peak, 0.065);
  }

  function update(skater) {
    const now = ctx.currentTime;
    const speed = Math.min(Math.abs(skater.speed) / SKATE.maxSpeed, 1);
    const stroke = skater.pushing ? Math.sin(Math.PI * skater.pushCooldown / SKATE.pushCooldown) : 0;
    const roll = skater.state === "rolling" ? Math.sqrt(speed) * (0.28 + 0.08 * stroke) : 0;
    const slide = skater.state === "grind" ? 0.18 + 0.15 * speed : 0;
    if (speed !== prevSpeed) {
      loop.playbackRate.setTargetAtTime(0.46 + speed, now, 0.035);
      wheels.hz.setTargetAtTime(230 + 540 * speed, now, 0.035);
      prevSpeed = speed;
    }
    if (roll !== prevRoll) wheels.gain.setTargetAtTime(roll, now, 0.014);
    if (slide !== prevSlide) rail.gain.setTargetAtTime(slide, now, 0.012);
    prevRoll = roll;
    prevSlide = slide;

    if (skater.justSnapped) {
      tap(now, 0.94, 0.33);
      tone(now, 820, 0.075, 0.19, 780);
      tone(now, 1940, 0.04, 0.11, 1890);
    } else if (skater.justJumped || skater.exitReason === "jump") {
      tap(now, 0.58, 0.23);
      tone(now, 180, 0.08, 0.09, 340);
    }
  }

  function pause() {
    if (ctx.state === "closed") return;
    output.gain.setTargetAtTime(0, ctx.currentTime, 0.004);
    loop.stop(ctx.currentTime + 0.04);
  }

  return { ctx, update, pause };
}

export function createSkateAudio(beat) {
  let texture = null;
  let mix = null;
  let lastActive = 0;

  function pause() {
    mix?.pause();
    mix = null;
  }

  // Call once per stepRun to catch even a one-tick event in a slow frame.
  function update(skater) {
    if (!beat.running || beat.muted) return pause();
    if (mix && mix.ctx !== beat.ctx) pause();
    // Leave enough time for a rail or jump cue to ring out, then
    // stop the source so even the two filters go idle.
    if (skater.speed || skater.justJumped) lastActive = beat.ctx.currentTime;
    else if (!mix || beat.ctx.currentTime - lastActive > 0.6) return pause();
    if (!mix) {
      texture ??= pavement(beat.ctx);
      mix = createMix(beat.ctx, texture);
    }
    mix.update(skater);
  }

  return { update, pause };
}
