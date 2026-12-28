// The fitting pass visits frames in increasing time order.
export function poseTrack(object, times, values, mode) {
  if (mode !== "LINEAR" && mode !== "STEP") throw new Error("Unsupported skin interpolation: " + mode);
  const key = i => object.clone().fromArray(values.getElement(i, []));
  let index = 0;
  return {
    times,
    apply(t) {
      while (index + 1 < times.length && times[index + 1] <= t) index++;
      object.copy(key(index));
      if (object.isQuaternion) object.normalize();
      if (mode === "STEP" || index + 1 >= times.length || t <= times[index]) return;
      const alpha = (t - times[index]) / (times[index + 1] - times[index]);
      if (object.isQuaternion) object.slerp(key(index + 1).normalize(), alpha);
      else object.lerp(key(index + 1), alpha);
    },
  };
}
