import { runHeavyJob } from '../heavy-job';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

it('runs one job at a time, even from two copies of the module', async () => {
  let copy!: typeof import('../heavy-job');
  jest.isolateModules(() => { copy = jest.requireActual('../heavy-job'); });
  expect(copy.runHeavyJob).not.toBe(runHeavyJob);

  let running = 0;
  let most = 0;
  const job = async () => { most = Math.max(most, ++running); await wait(15); running--; };
  await Promise.all([runHeavyJob(job), copy.runHeavyJob(job), runHeavyJob(job)]);
  expect(most).toBe(1);
});

it('a failed job does not block the next one', async () => {
  await expect(runHeavyJob(async () => { throw new Error('x'); })).rejects.toThrow('x');
  await expect(runHeavyJob(async () => 7)).resolves.toBe(7);
});
