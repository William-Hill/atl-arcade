export function skaterGaze(movement) {
  // Pauses between small fixations, with a longer lead into a carve.
  const targets = [
    [0, 0],
    [0.57, 0.21],
    [0.38, 0.17],
    [-0.66, -0.22],
    [-0.5, -0.13],
    [0, 0.09],
  ];
  let elapsed = 0;
  let focus = 0;
  let cheerLift = 0;
  return {
    reset() {
      elapsed = 0;
      focus = 0;
      cheerLift = 0;
      movement.value.fill(0);
    },
    setCheerLift(mm) {
      cheerLift = mm;
    },
    step(yawRate, speed, dt) {
      if (!(dt > 0)) return;
      elapsed += dt;
      const [x, y] = targets[Math.floor(elapsed / 0.71) % targets.length];
      const turn = Math.tanh(yawRate * 1.15);
      const down = Math.min(1, Math.abs(speed) / 7);
      focus += (Math.abs(turn) * down - focus) * (1 - Math.exp(-dt / 0.108));
      const aim = movement.value;
      aim[0] += ((2.6 * turn + x) * 0.001 - aim[0]) * (1 - Math.exp(-dt / 0.046));
      aim[1] += ((0.47 * down + y - cheerLift) * 0.001 - aim[1]) * (1 - Math.exp(-dt / 0.067));
    },
    get focus() {
      return focus;
    },
    get lidDrop() {
      return 0.015 + 0.08 * focus + 40 * movement.value[1];
    },
    get mm() {
      return movement.value.map((n) => n * 1000);
    },
  };
}
