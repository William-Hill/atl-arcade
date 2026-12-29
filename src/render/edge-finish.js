import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshBasicMaterial } from "three";
import { edgeFinishes } from "../level/geo/edge-finish.js";

// Render-only finish markings. One mesh per walk so the distant one culls.
export function edgeFinishCues(level, env, params) {
  return edgeFinishes(level, env, params).map(({ name, dx, dz, goal }) => {
    const positions = [], colors = [];
    // Local coordinates across the sidewalk and along the southbound ride.
    function face(color, ...corners) {
      const tint = new Color(color);
      for (const i of corners.length === 3 ? [0, 2, 1] : [0, 2, 1, 0, 3, 2]) {
        const [u, v, height = 0] = corners[i];
        const x = goal[0] + u * dz + v * dx;
        const z = goal[2] - u * dx + v * dz;
        positions.push(x, env.sampleGround(x, z).height + 0.035 + height, z);
        colors.push(tint.r, tint.g, tint.b);
      }
    }
    // Twin signs just beyond the line keep the turn visible on either
    // side of the rider, below the top buttons. Face the approach only
    // so the camera can pass through them on the return.
    const navy = 0x142035, gold = 0xffc442, cream = 0xfff9e8;
    for (const center of [-0.56, 0.56]) {
      function panel(color, left, bottom, right, top, v) {
        face(color, [center + left, v, bottom], [center + right, v, bottom],
          [center + right, v, top], [center + left, v, top]);
      }
      panel(navy, -0.06, 0, 0.06, 0.85, 1.5);
      panel(gold, -0.41, 0.85, 0.41, 1.85, 1.5);
      panel(navy, -0.37, 0.89, 0.37, 1.81, 1.49);
      // Positive u is the skater's left (brake + positive steer).
      panel(gold, -0.28, 1.08, -0.13, 1.74, 1.48);
      panel(gold, -0.13, 1.59, 0.24, 1.74, 1.48);
      panel(gold, 0.09, 1.4, 0.24, 1.59, 1.48);
      face(gold, [center - 0.02, 1.48, 1.4], [center + 0.165, 1.48, 1.08],
        [center + 0.35, 1.48, 1.4]);
      for (let i = -3; i < 3; i++) {
        panel(i % 2 ? cream : navy, i * 0.12, 0.9, (i + 1) * 0.12, 1.02, 1.48);
      }
    }
    for (let i = -4; i < 4; i++) {
      for (let j = -1; j < 1; j++) {
        const u = i * 0.21, v = j * 0.21;
        face((i + j) % 2 ? cream : navy, [u, v], [u + 0.21, v],
          [u + 0.21, v + 0.21], [u, v + 0.21]);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    mesh.name = name + "-edge-finish";
    return mesh;
  });
}
