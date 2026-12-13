// The opening camera of the build-in (build-in.js): it starts high over
// the city, behind the skater, while the buildings land. Then it flies down
// in one smooth move to the follow camera, and keeps the skater in the
// center of the view. A key, a click, or a touch makes it fly down fast.
// It reads the build-in clock, so a held clock holds it too.
//
// The blend has no overshoot: each part is a smoothstep from 0 to 1
// (MANIFEST: a camera spline that swings past its keys goes into
// buildings). The height comes down later than the rest (weight squared),
// so the camera comes to the skater from above. At the spawn a tree canopy
// hangs over the follow camera, so the props on the line from the camera to
// the skater dissolve while the camera flies (sight-cut.js).

// back, up: the start position in meters (back from the skater along the
// follow camera, and up over the skater). ahead: the start look point,
// ahead of the skater. head: the height of the look point on the skater.
// hold: the seconds at the start. fly: the seconds of the flight. skipFly:
// the seconds of the flight after a key, click, or touch. aimEnd: the part
// of the flight in which the look point moves to the skater. settleFrom:
// the part of the flight after which the view turns to the follow camera.
// cutFade: the seconds in which the sight cut goes away after the flight.
export const INTRO = { back: 150, up: 110, ahead: 30, head: 1.0, hold: 1.0, fly: 3.6, skipFly: 0.8, aimEnd: 0.6, settleFrom: 0.88, cutFade: 0.8 };

function smoothstep(e0, e1, x) {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
}

// The flight weight at second `t`: 0 is the start, 1 the follow camera.
// `skipAt`: the second of the first key, click, or touch (null for none).
export function introWeight(t, skipAt = null, { hold = INTRO.hold, fly = INTRO.fly, skipFly = INTRO.skipFly } = {}) {
  const base = smoothstep(hold, hold + fly, t);
  if (skipAt === null) return base;
  const w0 = smoothstep(hold, hold + fly, skipAt);
  return Math.max(base, w0 + (1 - w0) * smoothstep(skipAt, skipAt + skipFly, t));
}

// The start from the skater and the follow camera positions ([x, y, z]):
// far back along the follow camera, high up, and the look point ahead of
// the skater. Returns { position, target }.
export function introStart(skater, follow, { back = INTRO.back, up = INTRO.up, ahead = INTRO.ahead } = {}) {
  let dx = follow[0] - skater[0];
  let dz = follow[2] - skater[2];
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) {
    dx = 0;
    dz = 1;
  } else {
    dx /= len;
    dz /= len;
  }
  return {
    position: [skater[0] + dx * back, skater[1] + up, skater[2] + dz * back],
    target: [skater[0] - dx * ahead, skater[1], skater[2] - dz * ahead],
  };
}

function lerp3(a, b, w) {
  return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
}

// The camera at weight `w`, from `start` to the follow camera position
// `follow` and the skater position `skater`. Returns { position, target,
// settle }: the camera looks at `target`, and then turns to the follow
// camera view by `settle` (0 to 1).
export function introAt(start, follow, skater, w, { head = INTRO.head, aimEnd = INTRO.aimEnd, settleFrom = INTRO.settleFrom } = {}) {
  const h = w * w;
  const position = [start.position[0] + (follow[0] - start.position[0]) * w, start.position[1] + (follow[1] - start.position[1]) * h, start.position[2] + (follow[2] - start.position[2]) * w];
  const target = lerp3(start.target, [skater[0], skater[1] + head, skater[2]], smoothstep(0, aimEnd, w));
  return { position, target, settle: smoothstep(settleFrom, 1, w) };
}

// The strength of the sight cut at second `t`: 1 in the flight, then down
// to 0 in `cutFade` seconds after `doneAt` (the second the flight ended).
export function introCutStrength(t, doneAt, { cutFade = INTRO.cutFade } = {}) {
  if (doneAt === null) return 1;
  return 1 - smoothstep(doneAt, doneAt + cutFade, t);
}
