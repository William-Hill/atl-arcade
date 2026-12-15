// Downloads start together. GLTFLoader's beforeRoot hook lets the CPU
// work (accessor copies, materials and node construction) share time with
// geometry and texture uploads instead of competing in one microtask burst.
let active = false;
const scenery = [];
const models = [];
const assembly = [];
let turns = 0;

export function enableStreamBudget() {
  active = true;
}

function drain(timestamp, skipped = false) {
  // A first draw can already have spent a full frame on buffer uploads.
  // Leave that draw alone, but make progress even on a slow device.
  if (!skipped && performance.now() - timestamp > 32) {
    requestAnimationFrame((time) => drain(time, true));
    return;
  }
  // A task boundary includes the loader's chained Promise callbacks in
  // the budget. Assembly gets first pick so that decoded art can appear.
  const start = performance.now();
  function step() {
    // Prioritize the serial tree bake and the two mural uploads.
    // Reserve every third remaining turn for another model parse.
    let queue = scenery;
    if (!scenery.length) {
      const assemble = assembly.length && (!models.length || turns++ % 3 !== 2);
      queue = assemble ? assembly : models;
    }
    const resolve = queue[0];
    resolve();
    setTimeout(() => {
      queue.shift();
      if (!scenery.length && !models.length && !assembly.length) return;
      if (performance.now() - start < 8) step();
      else requestAnimationFrame(drain);
    }, 0);
  }
  step();
}

function enqueue(queue) {
  if (!active) return;
  return new Promise((resolve) => {
    if (!scenery.length && !models.length && !assembly.length) requestAnimationFrame(drain);
    queue.push(resolve);
  });
}

export function sceneryTurn() {
  return enqueue(scenery);
}

export function streamTurn() {
  return enqueue(assembly);
}

export function assemblyPlugin() {
  return { name: "ATL_landmark", beforeRoot: streamTurn };
}

export function budgetPlugin() {
  return { name: "ATL_stream", beforeRoot: () => enqueue(models) };
}
