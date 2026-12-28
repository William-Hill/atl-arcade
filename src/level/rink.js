// An original Atlanta rink finale (#19). The sampler, camera colliders and
// rendered boards all use the same chords of this oval, in metres.
const oval = { rx: 24, rz: 14, panels: 64 };
const edge = (i) => {
  const t = i * 2 * Math.PI / oval.panels;
  return [oval.rx * Math.cos(t), oval.rz * Math.sin(t)];
};
const boards = Array.from({ length: oval.panels }, (_, i) => {
  const [x, z] = edge(i);
  const [u, v] = edge(i + 1);
  const angleY = Math.atan2(z - v, u - x);
  return {
    id: "rink-board-" + i, kind: "barrier", angleY,
    size: [Math.hypot(u - x, v - z) + 0.06, 1.3, 0.32],
    position: [(x + u) / 2, 0.65, (z + v) / 2],
  };
});

export const RINK = {
  name: "rink",
  title: "Atlanta • Rink finale",
  rink: oval,
  styleMultiplier: 2,
  spawn: { position: [-13, 0, 0], yaw: 0 },
  bounds: { minX: -25, minZ: -15, maxX: 25, maxZ: 15 },
  objects: [
    { id: "maple", kind: "ground", size: [50, 0.5, 30], position: [0, -0.25, 0] },
    ...boards,
  ],
};
