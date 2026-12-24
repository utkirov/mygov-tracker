// Two copies of the module (as in the production build) must share one timer.
jest.mock('../local-db', () => ({
  readSettings: jest.fn(async () => ({ auto_check: { enabled: true, interval_minutes: 30, concurrency_limit: 1, delay_between_checks_ms: 0 } })),
  listApplications: jest.fn(async () => []),
}));
jest.mock('node:fs/promises', () => ({ ...jest.requireActual('node:fs/promises'), mkdir: jest.fn(async () => undefined), writeFile: jest.fn(async () => undefined) }));

type Scheduler = typeof import('../server-scheduler');
function load(): Scheduler {
  let mod!: Scheduler;
  jest.isolateModules(() => { mod = jest.requireActual('../server-scheduler'); });
  return mod;
}
const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

describe('scheduler shared between bundles', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('keeps a single timer after «check now» and settings changes from other bundles', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const a = load();
    const b = load();
    expect(a).not.toBe(b);
    a.reschedule();
    await settle();
    expect(jest.getTimerCount()).toBe(1);
    await b.triggerImmediateCycle();
    b.reschedule();
    a.reschedule();
    await settle();
    expect(jest.getTimerCount()).toBe(1);
    a.stopServerScheduler();
    expect(jest.getTimerCount()).toBe(0);
  });
});
