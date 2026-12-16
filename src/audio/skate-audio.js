// Player feedback shares the unlocked BeatClock context. A single sample of
// rough pavement drives both contact sounds. The sim owns event timing and scoring.
import { SKATE } from "../sim/skate/constants.js";
import { placement, skateWorld } from "./skate-world.js";
import { applause, placeBuffer } from "./places.js";

// Base cutoff and speed sweep (Hz), playback ratio, body and grit levels.
// The two filtered paths share the grain but have independent envelopes.
const SURFACES = {
  pavement: { hz: 230, sweep: 540, rate: 1, body: 0.28, grit: 0 },
  concrete: { hz: 165, sweep: 345, rate: 0.86, body: 0.26, grit: 0.01 },
  asphalt: { hz: 325, sweep: 710, rate: 0.82, body: 0.22, grit: 0.14 },
  slabs: { hz: 440, sweep: 900, rate: 1.14, body: 0.24, grit: 0.035 },
  turf: { hz: 105, sweep: 215, rate: 0.68, body: 0.15, grit: 0.04 },
};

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

// Schedule only changes. Smooth both ends of a surface or distance change.
function smooth(param, initial, seconds = 0.035) {
  let previous = initial;
  param.value = initial;
  return (value, now) => {
    if (value === previous) return;
    param.setTargetAtTime(value, now, seconds);
    previous = value;
  };
}

function createMix(ctx, world, samples) {
  const output = ctx.createGain();
  output.connect(ctx.destination);
  const loops = [];
  function repeat(buffer, offset = 0) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.start(ctx.currentTime, offset);
    loops.push(source);
    return source;
  }
  const loop = repeat(samples.texture);
  const rate = smooth(loop.playbackRate, 1);
  function contact(type, hz, q) {
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    const level = ctx.createGain();
    loop.connect(filter).connect(level).connect(output);
    return { gain: smooth(level.gain, 0, 0.012), hz: smooth(filter.frequency, hz) };
  }
  const wheels = contact("lowpass", 230, 4);
  const grit = contact("bandpass", 2100, 1.3);
  const rail = contact("bandpass", 1720, 3);
  const places = world.places.map((place, i) => {
    const level = ctx.createGain();
    const stereo = ctx.createStereoPanner();
    repeat(samples.place, i * 2.3).connect(stereo).connect(level).connect(output);
    return { place, gain: smooth(level.gain, 0, 0.06), pan: smooth(stereo.pan, 0) };
  });
  const crowdPan = ctx.createStereoPanner();
  const answerLevel = ctx.createGain();
  crowdPan.connect(answerLevel).connect(output);
  const answerGain = smooth(answerLevel.gain, 1, 0.008);

  // One voice per part. Even when multiple simulation ticks catch up at
  // once, a retrigger replaces its predecessor and never stacks a tail.
  const voices = new Map();
  function play(part, source, peak, duration, destination = output) {
    const now = ctx.currentTime;
    voices.get(part)?.stop(now);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(peak, now + 0.003);
    // Each clap already decays inside the sample. Preserve the backbeat.
    if (part === "bank") envelope.gain.setValueAtTime(peak * 0.7, now + 0.27);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(envelope).connect(destination);
    voices.set(part, source);
    source.onended = () => {
      if (voices.get(part) === source) voices.delete(part);
    };
    source.start(now);
    source.stop(now + duration);
  }

  function tone(hz, endHz, peak, duration) {
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(hz, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(endHz, ctx.currentTime + duration * 0.6);
    play(hz, osc, peak, duration);
  }

  function tap(speed, peak) {
    const source = ctx.createBufferSource();
    source.buffer = samples.texture;
    source.playbackRate.value = speed;
    play("tap", source, peak, 0.065);
  }

  // Gate the existing noise through a second, brief axle envelope. Joints
  // never allocate a source and cannot keep ticking after leaving ground.
  const click = ctx.createGain();
  click.gain.value = 0;
  loop.connect(click).connect(output);
  let previousId, previousPanel;
  let lastClick = -Infinity;
  let lastBank = -Infinity;
  let duckUntil = -Infinity;
  let paused = false;

  function updateJoint(skater, panel, roll, now) {
    const crossed = previousId === skater.groundId && panel != null && previousPanel != null && Math.abs(panel - previousPanel) === 1;
    if (crossed && now - lastClick > 0.08 && now >= duckUntil) {
      lastClick = now;
      click.gain.cancelScheduledValues(now);
      for (const gap of [0, Math.min(0.04, 0.15 / Math.abs(skater.speed))]) {
        const at = now + gap;
        click.gain.setValueAtTime(0, at);
        click.gain.linearRampToValueAtTime((gap ? 0.14 : 0.22) * roll, at + 0.001);
        click.gain.exponentialRampToValueAtTime(0.0001, at + 0.011);
      }
      click.gain.setValueAtTime(0, now + 0.052);
    } else if (panel == null && previousPanel != null) {
      click.gain.cancelScheduledValues(now);
      click.gain.setTargetAtTime(0, now, 0.002);
    }
    previousId = skater.groundId;
    previousPanel = panel;
  }

  function update(skater, banked) {
    const now = ctx.currentTime;
    if (paused) {
      output.gain.setTargetAtTime(1, now, 0.008);
      paused = false;
    }
    const speed = Math.min(Math.abs(skater.speed) / SKATE.maxSpeed, 1);
    const rolling = skater.state === "rolling" && speed > 0;
    const material = SURFACES[world.surface(skater.groundId)];
    const stroke = skater.pushing ? Math.sin(Math.PI * skater.pushCooldown / SKATE.pushCooldown) : 0;
    if (skater.justLanded || skater.justFell || skater.justSnapped || skater.justJumped || skater.exitReason === "jump") duckUntil = now + 0.14;
    const duck = now < duckUntil ? 0.38 : 1;
    const roll = rolling ? Math.sqrt(speed) * (1 + 0.28 * stroke) * duck : 0;
    rate((0.46 + speed) * (rolling ? material.rate : 1), now);
    wheels.hz(material.hz + material.sweep * speed, now);
    wheels.gain(roll * material.body, now);
    grit.gain(roll * material.grit, now);
    rail.gain(skater.state === "grind" ? 0.18 + 0.15 * speed : 0, now);

    const panel = rolling ? world.panel(skater.groundId, skater.position) : null;
    updateJoint(skater, panel, roll, now);
    answerGain(duck, now);

    let nearest = 0, pan = 0;
    for (const voice of places) {
      const local = placement(voice.place, skater.position, skater.yaw);
      voice.gain(0.16 * local.gain * duck, now);
      voice.pan(local.pan * 0.85, now);
      if (world.crowd && local.gain > nearest) {
        nearest = local.gain;
        pan = local.pan;
      }
    }
    // run.banked is a one-tick payout. Ignore the persistent score and
    // the partial payout from a bail. Never queue applause across a pause.
    if (banked > 0 && now - lastBank >= 0.42) {
      lastBank = now;
      const answer = ctx.createBufferSource();
      answer.buffer = samples.applause ??= applause(ctx);
      crowdPan.pan.setValueAtTime(0.75 * pan * nearest, now);
      play("bank", answer, 0.095 + 0.075 * nearest, 0.42, crowdPan);
    }

    if (skater.justSnapped) {
      tap(0.94, 0.33);
      tone(820, 780, 0.075, 0.19);
      tone(1940, 1890, 0.04, 0.11);
    } else if (skater.justJumped || skater.exitReason === "jump") {
      tap(0.58, 0.23);
      tone(180, 340, 0.08, 0.09);
    }
  }

  function pause() {
    if (paused || ctx.state === "closed") return;
    paused = true;
    const now = ctx.currentTime;
    output.gain.setTargetAtTime(0, now, 0.004);
    for (const source of voices.values()) source.stop(now);
    voices.clear();
    click.gain.cancelScheduledValues(now);
    click.gain.setValueAtTime(0, now);
    previousPanel = null;
    lastClick = lastBank = duckUntil = -Infinity;
    wheels.gain(0, now);
    grit.gain(0, now);
    rail.gain(0, now);
    for (const voice of places) voice.gain(0, now);
  }

  function stop() {
    if (ctx.state !== "closed") for (const loop of loops) loop.stop();
    output.disconnect();
  }
  return { ctx, update, pause, stop };
}

export function createSkateAudio(beat, level, { spectators = true } = {}) {
  const world = skateWorld(level, spectators);
  const samples = {};
  let mix = null;
  let lastActive = 0;
  let teardown = null;

  function pause() {
    if (!mix || teardown !== null) return;
    mix.pause();
    // Let the fade finish. A quick reset can reuse the graph, even if many
    // resets arrive before the audio clock advances.
    teardown = setTimeout(() => {
      mix.stop();
      mix = teardown = null;
    }, 50);
  }

  // Called once per stepRun, including single-tick events in slow frames.
  function update(skater, banked = 0) {
    if (!beat.running || beat.muted) return pause();
    const ctx = beat.ctx;
    if (mix && mix.ctx !== ctx) {
      clearTimeout(teardown);
      teardown = null;
      mix.pause();
      mix.stop();
      mix = null;
    }
    const active = skater.speed || skater.justJumped || banked || world.places.some(
      p => Math.hypot(skater.position[0] - p.x, skater.position[2] - p.z) < p.radius
    );
    if (active) lastActive = ctx.currentTime;
    else if (!mix || teardown !== null || ctx.currentTime - lastActive > 0.6) return pause();
    if (teardown !== null) {
      clearTimeout(teardown);
      teardown = null;
    }
    if (!mix) {
      samples.texture ??= pavement(ctx);
      if (world.places.length) samples.place ??= placeBuffer(ctx, world.crowd);
      mix = createMix(ctx, world, samples);
    }
    mix.update(skater, banked);
  }

  return { update, pause };
}
