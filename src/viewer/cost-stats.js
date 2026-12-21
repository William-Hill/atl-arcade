// The statistics of a cost measurement (ms for each frame), pure.
//
// The mean follows each stop of the page by the scheduler: on a computer
// with a high load, some frames wait for the CPU, and the mean of 300 frames
// goes up with them. The median does not: it is the cost of a typical
// frame. A test with a limit on the cost of the code uses the median (#714).

// { count, mean, median, max } of the finite numbers in `samples`.
export function costStats(samples) {
  const values = samples.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const count = values.length;
  if (count === 0) return { count: 0, mean: 0, median: 0, max: 0 };
  const mid = Math.floor(count / 2);
  const median = count % 2 === 1 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
  return { count, mean: values.reduce((a, b) => a + b, 0) / count, median, max: values[count - 1] };
}
