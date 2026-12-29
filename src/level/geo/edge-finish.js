// #825. The final segment of each 2 m sidewalk is stored south to north.
// Leave room beyond the finish to brake and turn before the fence hint.
const walks = { "7-auburn": "w1390892439", "7-euclid": "w1384906432" };

export function edgeFinishes(level, env, params) {
  if (params.get("edgefinish") !== "1" || level.name !== "beltline-eastside" || !env.fence) return [];
  return Object.entries(walks).map(([name, id]) => {
    const [[x, z], [nx, nz]] = level.strips.find(s => s.id === id).points;
    const length = Math.hypot(x - nx, z - nz);
    const dx = (x - nx) / length, dz = (z - nz) / length;
    const gz = env.fence.maxZ - 8;
    const gx = x + (gz - z) * dx / dz;
    return { name, id, dx, dz, goal: [gx, env.sampleGround(gx, gz).height, gz] };
  });
}
