import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Mail {
  subject: string;
  text: string;
}

interface Row {
  table: string;
  status: 'succeeded' | 'completed' | 'failed' | 'terminal' | 'interrupted' | 'dead';
  created_at: number;
  completed_at?: number;
}

const world = vi.hoisted(() => ({
  mail: vi.fn(async (_mail: { subject: string; text: string }) => ({ delivered: true })),
  store: null as unknown,
  rows: [] as unknown[],
  unreadable: '',
  unreadSeries: [] as { id: string; error: string }[],
}));

type ResendModule = typeof import('@/lib/support/handoff/resend-client');
type HandoffConfigModule = typeof import('@/lib/support/handoff/config');
type KeyValueModule = typeof import('@/lib/server/key-value');
type LoggerModule = typeof import('@/lib/logger');
type CronAuthModule = typeof import('@/lib/server/cron-auth');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type LowPowerModule = typeof import('@/lib/server/cron-low-power');
type AnomalyModule = typeof import('@/lib/server/slo/anomaly');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/support/handoff/resend-client', async (importOriginal) => ({
  ...(await importOriginal<ResendModule>()),
  sendSupportEmail: world.mail,
}));
vi.mock('@/lib/support/handoff/config', async (importOriginal) => ({
  ...(await importOriginal<HandoffConfigModule>()),
  getHandoffConfig: () => ({ fallbackEmail: 'support@agiworkforce.com' }),
}));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => world.store,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/cron-auth', async (importOriginal) => ({
  ...(await importOriginal<CronAuthModule>()),
  verifyCronRequest: () => true,
}));
vi.mock('@/lib/server/cron-low-power', async (importOriginal) => ({
  ...(await importOriginal<LowPowerModule>()),
  lowPowerCronSkip: () => null,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({ query: answer }),
}));
vi.mock('@/lib/server/slo/anomaly', async (importOriginal) => ({
  ...(await importOriginal<AnomalyModule>()),
  ANOMALY_SERIES: [],
  describeAnomaly: vi.fn(),
  evaluateAnomalies: async () => ({ alerts: [], failed: world.unreadSeries }),
}));

import { GET } from './route';

const HOUR_MS = 60 * 60 * 1_000;
const START = Date.parse('2027-01-02T08:05:00.000Z');
const CHAT = 'routing_decision_traces';

/** Answers an objective's own query from rows, by the time column and the statuses it names. */
async function answer(sql: string, parameters: unknown[]) {
  if (world.unreadable && sql.includes(`public.${world.unreadable}`)) {
    throw new Error('permission denied');
  }
  const column = /where (\w+) >= \$1/.exec(sql)?.[1] as 'created_at' | 'completed_at';
  const [from, to] = [Date.parse(String(parameters[0])), Date.parse(String(parameters[1]))];
  const latency = /(?:ttft_ms|duration_ms) (?:is not null|<=)/.test(sql.split(' as eligible')[0]!);
  const isGood = (row: Row) => row.status === 'succeeded' || row.status === 'completed';
  const rows = (latency ? [] : (world.rows as Row[])).filter((row) => {
    const at = row[column];
    const named = sql.includes(`'${row.status}'`) || row.table === CHAT;
    return (
      sql.includes(`public.${row.table}`) && named && at !== undefined && at >= from && at < to
    );
  });
  const failures = rows.filter((row) => !isGood(row)).map((row) => row[column] ?? 0);
  return [
    {
      eligible: rows.length,
      good: rows.length - failures.length,
      latency_p95_ms: null,
      latest_failure_at: failures.length ? new Date(Math.max(...failures)) : null,
    },
  ];
}

function memoryStore() {
  const values = new Map<string, { value: unknown; until: number }>();
  const live = (key: string) => {
    const entry = values.get(key);
    return entry && entry.until > Date.now() ? entry : undefined;
  };
  return {
    get: async (key: string) => live(key)?.value ?? null,
    set: async (key: string, value: unknown, options: { ttlSeconds: number }) => {
      values.set(key, { value, until: Date.now() + options.ttlSeconds * 1_000 });
      return true;
    },
    delete: async (key: string) => (values.delete(key) ? 1 : 0),
  };
}

function rows(count: number, row: Omit<Row, 'created_at'>, at: number): Row[] {
  return Array.from({ length: count }, (_, index) => ({ ...row, created_at: at - index * 1_000 }));
}

/** Runs the hourly job; what an hour brings is added before its run. */
async function hourly(hours: number, during: (hour: number, at: number) => void = () => {}) {
  const mails: (Mail | null)[] = [];
  for (let hour = 0; hour < hours; hour += 1) {
    const at = START + hour * HOUR_MS;
    vi.setSystemTime(at);
    during(hour, at - 60_000);
    world.mail.mockClear();
    await GET({} as never);
    mails.push(world.mail.mock.calls[0]?.[0] ?? null);
  }
  return mails;
}

const hoursWithMail = (mails: (Mail | null)[]) =>
  mails.flatMap((mail, hour) => (mail === null ? [] : [hour]));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  world.store = memoryStore();
  world.rows = [];
  world.unreadable = '';
  world.unreadSeries = [];
});

describe('what the founder is mailed about the service levels', () => {
  it('hears again when a small failure rate becomes a total failure', async () => {
    const mails = await hourly(20, (hour, at) => {
      if (hour === 0) {
        for (let past = 0; past < 6; past += 1) {
          world.rows.push(...rows(12, { table: CHAT, status: 'succeeded' }, at - past * HOUR_MS));
          world.rows.push(...rows(2, { table: CHAT, status: 'failed' }, at - past * HOUR_MS));
        }
      } else if (hour < 4) {
        world.rows.push(...rows(12, { table: CHAT, status: 'succeeded' }, at));
        world.rows.push(...rows(2, { table: CHAT, status: 'failed' }, at));
      } else {
        world.rows.push(...rows(14, { table: CHAT, status: 'failed' }, at));
      }
    });

    expect(hoursWithMail(mails).length).toBeLessThanOrEqual(4);
    expect(hoursWithMail(mails)[1]).toBeLessThanOrEqual(6);
    expect(mails[hoursWithMail(mails).at(-1)!]?.subject).toMatch(/Chat \((most|all) failing\)/);
  });

  it('hears once about a failure rate that does not change', async () => {
    const steady = (hour: number, at: number) => {
      world.rows.push(...rows(12, { table: CHAT, status: 'succeeded' }, at));
      world.rows.push(...rows(3 + (hour % 2), { table: CHAT, status: 'failed' }, at));
    };

    expect(hoursWithMail(await hourly(24, steady))).toHaveLength(1);
  });

  it('hears when a level that had recovered fails again while another one still burns', async () => {
    const mails = await hourly(16, (hour, at) => {
      world.rows.push(...rows(5, { table: 'background_jobs', status: 'dead' }, at));
      if (hour === 0 || hour === 12) {
        world.rows.push(...rows(4, { table: CHAT, status: 'failed' }, at));
      }
    });

    expect(hoursWithMail(mails)).toEqual([0, 12]);
  });

  it('hears once about one payment that failed, and at once about the next one', async () => {
    const table = 'credit_settlement_jobs';
    const mails = await hourly(12, (hour, at) => {
      for (const row of rows(2, { table, status: 'succeeded' }, at)) {
        world.rows.push({ ...row, completed_at: row.created_at });
      }
      if (hour === 0 || hour === 5) {
        world.rows.push({ table, status: 'terminal', created_at: at, completed_at: at });
      }
    });

    expect(hoursWithMail(mails)).toEqual([0, 5]);
    expect(mails[0]?.subject).toContain('WARNING');
    expect(mails[0]?.subject).toContain('Entitlement activation (1 failed)');
    expect(mails[5]?.subject).toContain('Entitlement activation (2 failed)');
  });

  it('hears about the next failed payment when the first one leaves the window that hour', async () => {
    const table = 'credit_settlement_jobs';
    const mails = await hourly(8, (hour, at) => {
      if (hour === 0 || hour === 6) {
        world.rows.push({ table, status: 'terminal', created_at: at, completed_at: at });
      }
    });

    expect(hoursWithMail(mails)).toEqual([0, 6]);
  });

  it('hears about a settlement that gave up long after it was queued', async () => {
    const table = 'credit_settlement_jobs';
    const mails = await hourly(1, (_hour, at) => {
      world.rows.push({
        table,
        status: 'terminal',
        created_at: at - 11 * HOUR_MS,
        completed_at: at - 5 * 60_000,
      });
    });

    expect(mails[0]?.subject).toContain('Entitlement activation');
  });

  it('does not hear about research a person stopped, and hears when research fails', async () => {
    const stopped = await hourly(2, (_hour, at) => {
      world.rows.push(...rows(3, { table: 'research_reports', status: 'interrupted' }, at));
    });
    expect(hoursWithMail(stopped)).toEqual([]);

    const failed = await hourly(1, (_hour, at) => {
      world.rows.push(...rows(3, { table: 'research_reports', status: 'failed' }, at));
    });
    expect(failed[0]?.subject).toContain('Research (all failing)');
  });

  it('hears once that a service level or a cost series cannot be read', async () => {
    world.unreadable = 'processed_stripe_events';
    world.unreadSeries = [{ id: 'turn-cost', error: 'permission denied' }];

    const mails = await hourly(24);

    expect(hoursWithMail(mails)).toEqual([0]);
    expect(mails[0]?.subject).toContain('could not be read');
    expect(mails[0]?.text).toContain('billing-events');
    expect(mails[0]?.text).toContain('turn-cost');
    expect(mails[0]?.text).not.toContain('permission denied');
  });

  it('does not hear each time a query times out now and then', async () => {
    const mails = await hourly(12, (hour) => {
      world.unreadable = hour % 2 === 0 ? 'processed_stripe_events' : '';
    });

    expect(hoursWithMail(mails)).toEqual([0]);
  });

  it('hears when another service level cannot be read either', async () => {
    const mails = await hourly(4, (hour) => {
      world.unreadable = hour < 2 ? 'processed_stripe_events' : 'credit_settlement_jobs';
    });

    expect(hoursWithMail(mails)).toEqual([0, 2]);
  });
});
