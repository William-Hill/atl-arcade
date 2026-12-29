import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial } from "three";
import { edgeFinishes } from "../level/geo/edge-finish.js";

// Render-only pavement markings. One mesh per walk so the distant one culls.
export function edgeFinishCues(level, env, params) {
  return edgeFinishes(level, env, params).map(({ name, dx, dz, goal }) => {
    const positions = [], colors = [];
    // Local coordinates across the sidewalk and along the southbound ride.
    function quad(color, ...corners) {
      const tint = new Color(color);
      for (const i of [0, 1, 2, 0, 2, 3]) {
        const [u, v] = corners[i];
        const x = goal[0] + u * dz + v * dx;
        const z = goal[2] - u * dx + v * dz;
        positions.push(x, env.sampleGround(x, z).height + 0.035, z);
        colors.push(tint.r, tint.g, tint.b);
      }
    }
    // Leave the center clear of the rider's silhouette. Short arrows
    // on the shoulders point along the walk, then back at the turn.
    for (const v of [-9, -5, 1.7, 2.6]) {
      const sign = Math.sign(-v);
      for (const center of [-0.74, 0.74]) {
        for (const side of [-0.18, 0.18]) {
          quad(sign > 0 ? 0xe7a737 : 0x158481,
            [center + side, v], [center, v + sign * 0.25],
            [center, v + sign * 0.42], [center + side, v + sign * 0.17]);
        }
      }
    }
    for (let i = -4; i < 4; i++) {
      for (let j = -1; j < 1; j++) {
        const u = i * 0.21, v = j * 0.21;
        quad((i + j) % 2 ? 0xfff9e8 : 0x142035, [u, v], [u + 0.21, v],
          [u + 0.21, v + 0.21], [u, v + 0.21]);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, toneMapped: false }));
    mesh.name = name + "-edge-finish";
    return mesh;
  });
}
