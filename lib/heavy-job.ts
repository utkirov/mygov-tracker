// Chrome and OCR each need a few hundred MB. On a 2 GB server they must never
// run together, so every such job waits for the previous one to finish.
// The queue lives on globalThis: the build keeps several copies of a module.
const g = globalThis as typeof globalThis & { __mgHeavyJob?: Promise<unknown> };

export function runHeavyJob<T>(job: () => Promise<T>): Promise<T> {
  const result = (g.__mgHeavyJob ?? Promise.resolve()).then(job);
  g.__mgHeavyJob = result.catch(() => {});
  return result;
}
