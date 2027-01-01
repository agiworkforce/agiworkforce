import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as HandoffConfigModule from '@/lib/support/handoff/config';

const mocks = vi.hoisted(() => ({
  verifyCronRequest: vi.fn(),
  runHealthChecks: vi.fn(),
  sendSupportEmail: vi.fn(),
  getHandoffConfig: vi.fn(),
  getKeyValueStore: vi.fn(),
  reportMissingMigrations: vi.fn(),
  renewPublicReadings: vi.fn(async () => undefined),
}));

vi.mock('@/lib/server/schema-version', () => ({
  reportMissingMigrations: mocks.reportMissingMigrations,
}));
vi.mock('@/lib/server/cron-auth', () => ({ verifyCronRequest: mocks.verifyCronRequest }));
vi.mock('@/lib/server/published-readings', () => ({
  renewPublicReadings: mocks.renewPublicReadings,
}));
vi.mock('@/lib/server/health-check', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  runHealthChecks: mocks.runHealthChecks,
}));
vi.mock('@/lib/support/handoff/resend-client', () => ({
  sendSupportEmail: mocks.sendSupportEmail,
}));
vi.mock('@/lib/support/handoff/config', async (importOriginal) => ({
  ...(await importOriginal<typeof HandoffConfigModule>()),
  getHandoffConfig: mocks.getHandoffConfig,
  isValidEmail: vi.fn(() => true),
  supportMailboxConfigured: vi.fn(() => true),
}));
vi.mock('@/lib/server/key-value', () => ({ getKeyValueStore: mocks.getKeyValueStore }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { GET } from './route';

function req() {
  return new Request('http://localhost/api/cron/health-probe') as never;
}

function health(status: 'healthy' | 'degraded' | 'unhealthy') {
  return {
    status,
    timestamp: '2026-08-09T06:15:00.000Z',
    checks: {
      database: {
        status: status === 'unhealthy' ? 'unhealthy' : 'healthy',
        message: 'unavailable',
      },
      stripe: { status: status === 'healthy' ? 'healthy' : 'unhealthy', message: 'unavailable' },
      environment: { status: 'healthy' },
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.verifyCronRequest.mockReturnValue(true);
  mocks.runHealthChecks.mockResolvedValue(health('healthy'));
  mocks.sendSupportEmail.mockResolvedValue({ delivered: true, providerMessageId: 'msg_1' });
  mocks.getHandoffConfig.mockReturnValue({ fallbackEmail: 'support@agiworkforce.com' });
  mocks.getKeyValueStore.mockReturnValue(null);
});

describe('health probe schedule', () => {
  const crons = (
    JSON.parse(readFileSync(resolve(process.cwd(), '../../vercel.json'), 'utf8')) as {
      crons?: Array<{ path: string; schedule: string }>;
    }
  ).crons;

  it('registers the probe on the ten-minute cadence the Pro plan accepts', () => {
    const entry = crons?.find((cron) => cron.path === '/api/cron/health-probe');
    expect(entry).toBeDefined();
    expect(entry?.schedule).toBe('*/10 * * * *');
  });
});

describe('GET /api/cron/health-probe', () => {
  it('401s and probes NOTHING without cron authorization', async () => {
    mocks.verifyCronRequest.mockReturnValue(false);

    const response = await GET(req());

    expect(response.status).toBe(401);
    expect(mocks.runHealthChecks).not.toHaveBeenCalled();
    expect(mocks.sendSupportEmail).not.toHaveBeenCalled();
  });

  it('stays silent while the platform is healthy', async () => {
    const response = await GET(req());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 'healthy',
      alerted: false,
      delivery: 'not_needed',
    });
    expect(mocks.sendSupportEmail).not.toHaveBeenCalled();
  });

  it('pages a monitored mailbox when the platform cannot serve', async () => {
    mocks.runHealthChecks.mockResolvedValue(health('unhealthy'));

    const response = await GET(req());

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      status: 'unhealthy',
      alerted: true,
      delivery: 'delivered',
      severity: 'critical',
    });
    expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(1);
    expect(mocks.sendSupportEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'support@agiworkforce.com',
        subject: expect.stringContaining('CRITICAL'),
        text: expect.stringContaining('database'),
      }),
    );
    expect(mocks.sendSupportEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining('docs/runbooks/incident-response.md'),
      }),
    );
  });

  it('puts an outage nobody could be told about on the public mirror, without its details', async () => {
    vi.stubEnv('AGI_STATUS_MIRROR_WRITE_URL', 'https://mirror.example.test/status.json');
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response('', { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    mocks.runHealthChecks.mockResolvedValue(health('unhealthy'));
    mocks.sendSupportEmail.mockResolvedValue({ delivered: false, reason: 'not_configured' });

    try {
      await GET(req());
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }

    const published = fetchMock.mock.calls.find(
      ([url]) => url === 'https://mirror.example.test/status.json',
    );
    const body = String(published?.[1]?.body);
    expect(JSON.parse(body)).toMatchObject({ status: 'disrupted' });
    expect(body).not.toContain('database');
  });

  it('notifies at WARNING for a Stripe-only degradation, not as an outage', async () => {
    mocks.runHealthChecks.mockResolvedValue(health('degraded'));

    const response = await GET(req());

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ severity: 'warning', delivery: 'delivered' });
    expect(mocks.sendSupportEmail).toHaveBeenCalledWith(
      expect.objectContaining({ subject: expect.stringContaining('WARNING') }),
    );
  });

  it('mails once while payments stay down, and again when another check that recovered fails again', async () => {
    const values = new Map<string, unknown>();
    mocks.getKeyValueStore.mockReturnValue({
      get: async (key: string) => values.get(key) ?? null,
      set: async (key: string, value: unknown) => Boolean(values.set(key, value)),
      delete: async (key: string) => (values.delete(key) ? 1 : 0),
      increment: async () => 2,
      expire: async () => true,
    });
    const search = (status: string) => {
      const result = health('degraded');
      return {
        ...result,
        checks: { ...result.checks, search: { status, message: 'unavailable' } },
      };
    };
    vi.useFakeTimers({ toFake: ['Date'] });
    const mailed: number[] = [];
    try {
      for (let run = 0; run < 24; run += 1) {
        vi.setSystemTime(Date.parse('2027-01-02T00:00:00.000Z') + run * 10 * 60_000);
        const failing = run < 2 || run >= 14;
        mocks.runHealthChecks.mockResolvedValue(search(failing ? 'unhealthy' : 'healthy'));
        mocks.sendSupportEmail.mockClear();
        await GET(req());
        if (mocks.sendSupportEmail.mock.calls.length > 0) mailed.push(run);
      }
    } finally {
      vi.useRealTimers();
    }

    expect(mailed).toEqual([0, 14]);
  });

  it('describes a WARNING by the checks that failed, not as a billing-only outage', async () => {
    mocks.runHealthChecks.mockResolvedValue({
      status: 'degraded',
      timestamp: '2026-08-09T06:15:00.000Z',
      checks: {
        database: { status: 'healthy' },
        stripe: { status: 'healthy' },
        environment: { status: 'healthy' },
        chat: { status: 'unhealthy', message: 'every route degraded' },
      },
    });

    await GET(req());

    const [{ text }] = mocks.sendSupportEmail.mock.calls[0] as [{ text: string }];
    expect(text).toContain('WARNING means the core checks passed and these did not: chat.');
    expect(text).not.toMatch(/billing is degraded|chat keeps working/);
  });

  it('fails the cron run when an owed alert could not be delivered', async () => {
    mocks.runHealthChecks.mockResolvedValue(health('unhealthy'));
    mocks.sendSupportEmail.mockResolvedValue({
      delivered: false,
      reason: 'not_configured',
      detail: 'RESEND_API_KEY missing',
    });

    const response = await GET(req());

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      alerted: true,
      delivery: 'undeliverable',
      reason: 'not_configured',
    });
  });

  it('pages when a dependency hangs instead of stalling until the platform kills it', async () => {
    vi.useFakeTimers();
    try {
      mocks.runHealthChecks.mockImplementation(() => new Promise(() => {}));

      const pending = GET(req());
      await vi.advanceTimersByTimeAsync(8_001);
      const response = await pending;

      expect(response.status).toBe(500);
      expect(await response.json()).toMatchObject({ status: 'probe_failed', alerted: true });
      expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(1);
      expect(mocks.sendSupportEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          subject: expect.stringContaining('CRITICAL'),
          text: expect.stringContaining('timed out'),
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('surfaces the missing-variable count when the environment check fails', async () => {
    mocks.runHealthChecks.mockResolvedValue({
      status: 'unhealthy',
      timestamp: '2026-08-09T06:15:00.000Z',
      checks: {
        database: { status: 'healthy' },
        stripe: { status: 'healthy' },
        environment: { status: 'unhealthy', missingCount: 2 },
      },
    });

    await GET(req());

    expect(mocks.sendSupportEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining(
          'environment: unhealthy (2 core dependency configuration gap(s)',
        ),
      }),
    );
  });

  it('pages when the health checks themselves cannot run', async () => {
    mocks.runHealthChecks.mockRejectedValue(new Error('neon client exploded'));

    const response = await GET(req());

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ status: 'probe_failed', alerted: true });
    expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(1);
    expect(mocks.sendSupportEmail).toHaveBeenCalledWith(
      expect.objectContaining({ subject: expect.stringContaining('CRITICAL') }),
    );
  });
});

import {
  createUpstashKeyValueStore,
  type KeyValueStore,
  type UpstashRedisLike,
} from '@agiworkforce/key-value';

function asKeyValueStore(client: unknown): KeyValueStore {
  return createUpstashKeyValueStore(client as UpstashRedisLike);
}

function fakeStreakRedis() {
  const store = new Map<string, number>();
  return {
    incrby: vi.fn(async (key: string, amount: number) => {
      const next = (store.get(key) ?? 0) + amount;
      store.set(key, next);
      return next;
    }),
    expire: vi.fn(async () => 1),
    del: vi.fn(async (key: string) => {
      store.delete(key);
      return 1;
    }),
  };
}

describe('health probe consecutive-failure debounce', () => {
  it('holds the page on the first miss and pages on the second consecutive miss', async () => {
    const redis = fakeStreakRedis();
    mocks.getKeyValueStore.mockReturnValue(asKeyValueStore(redis));
    mocks.runHealthChecks.mockResolvedValue(health('unhealthy'));

    const first = await GET(req());
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({
      status: 'unhealthy',
      alerted: false,
      delivery: 'not_needed',
    });
    expect(mocks.sendSupportEmail).not.toHaveBeenCalled();

    const second = await GET(req());
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({
      status: 'unhealthy',
      alerted: true,
      delivery: 'delivered',
    });
    expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(1);
  });

  it('resets the streak once the platform recovers, so the next miss holds again', async () => {
    const redis = fakeStreakRedis();
    mocks.getKeyValueStore.mockReturnValue(asKeyValueStore(redis));
    mocks.runHealthChecks.mockResolvedValue(health('unhealthy'));
    await GET(req());

    mocks.runHealthChecks.mockResolvedValue(health('healthy'));
    await GET(req());
    expect(redis.del).toHaveBeenCalledWith('agi-health-probe:consecutive-failures');

    mocks.runHealthChecks.mockResolvedValue(health('unhealthy'));
    const afterRecovery = await GET(req());
    expect(await afterRecovery.json()).toMatchObject({ alerted: false });
    expect(mocks.sendSupportEmail).not.toHaveBeenCalled();
  });

  it('fails open and pages on the first miss when redis is unavailable', async () => {
    mocks.getKeyValueStore.mockReturnValue(null);
    mocks.runHealthChecks.mockResolvedValue(health('unhealthy'));

    const response = await GET(req());

    expect(await response.json()).toMatchObject({ alerted: true, delivery: 'delivered' });
    expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(1);
  });

  it('fails open and pages immediately when the streak tracker throws', async () => {
    const redis = fakeStreakRedis();
    redis.incrby.mockRejectedValue(new Error('redis unavailable'));
    mocks.getKeyValueStore.mockReturnValue(asKeyValueStore(redis));
    mocks.runHealthChecks.mockResolvedValue(health('unhealthy'));

    const response = await GET(req());

    expect(await response.json()).toMatchObject({ alerted: true, delivery: 'delivered' });
  });
});

describe('health probe external heartbeat', () => {
  const HEARTBEAT = 'https://heartbeat.monitor.test/api/v1/heartbeat/drill-token';
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubEnv('AGI_UPTIME_HEARTBEAT_URL', HEARTBEAT);
    fetchMock = vi.fn(async () => new Response('OK', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  function pinged(): string[] {
    return fetchMock.mock.calls.map(([url]) => String(url));
  }

  it('reports alive after a healthy run, with no body', async () => {
    const response = await GET(req());

    expect(response.status).toBe(200);
    expect(pinged()).toEqual([HEARTBEAT]);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBeUndefined();
  });

  it('reports failing when the platform cannot serve, even after the email went out', async () => {
    mocks.runHealthChecks.mockResolvedValue(health('unhealthy'));

    const response = await GET(req());

    expect(response.status).toBe(200);
    expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(1);
    expect(pinged()).toEqual([`${HEARTBEAT}/fail`]);
  });

  it('fails the heartbeat for a critical page while the alert email is still pending, once', async () => {
    mocks.runHealthChecks.mockResolvedValue(health('unhealthy'));
    let deliver: (value: { delivered: boolean; providerMessageId: string }) => void = () => {};
    mocks.sendSupportEmail.mockImplementation(
      () =>
        new Promise((resolve) => {
          deliver = resolve;
        }),
    );

    const run = GET(req());
    await vi.waitFor(() => expect(pinged()).toEqual([`${HEARTBEAT}/fail`]));
    expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(1);

    deliver({ delivered: true, providerMessageId: 'msg_late' });
    expect((await run).status).toBe(200);
    expect(pinged()).toEqual([`${HEARTBEAT}/fail`]);
  });

  it('stays alive for a delivered warning, which the probe does not treat as an outage', async () => {
    mocks.runHealthChecks.mockResolvedValue(health('degraded'));

    await GET(req());

    expect(pinged()).toEqual([HEARTBEAT]);
  });

  it('reports failing when an owed warning reached nobody', async () => {
    mocks.runHealthChecks.mockResolvedValue(health('degraded'));
    mocks.sendSupportEmail.mockResolvedValue({ delivered: false, reason: 'not_configured' });

    const response = await GET(req());

    expect(response.status).toBe(500);
    expect(pinged()).toEqual([`${HEARTBEAT}/fail`]);
  });

  it('reports failing when the checks could not run', async () => {
    mocks.runHealthChecks.mockRejectedValue(new Error('harness broke'));

    const response = await GET(req());

    expect(response.status).toBe(500);
    expect(pinged()).toEqual([`${HEARTBEAT}/fail`]);
  });

  it('sends nothing while the first miss is held, then fails on the page', async () => {
    const redis = fakeStreakRedis();
    mocks.getKeyValueStore.mockReturnValue(asKeyValueStore(redis));
    mocks.runHealthChecks.mockResolvedValue(health('unhealthy'));

    await GET(req());
    expect(mocks.sendSupportEmail).not.toHaveBeenCalled();
    expect(pinged()).toEqual([]);

    await GET(req());
    expect(pinged()).toEqual([`${HEARTBEAT}/fail`]);
  });

  it('takes the public readings of the hour in low power, when the database is up anyway', async () => {
    await GET(req());
    expect(mocks.renewPublicReadings).not.toHaveBeenCalled();

    vi.stubEnv('AGI_DB_LOW_POWER', '1');
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-04T10:00:00.000Z'));
      expect((await GET(req())).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
    expect(mocks.renewPublicReadings).toHaveBeenCalledTimes(1);
  });

  it('makes the migration check a server start leaves out in low power', async () => {
    await GET(req());
    expect(mocks.reportMissingMigrations).not.toHaveBeenCalled();

    vi.stubEnv('AGI_DB_LOW_POWER', '1');
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-04T10:00:00.000Z'));
      expect((await GET(req())).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
    expect(mocks.reportMissingMigrations).toHaveBeenCalledTimes(1);
  });

  it('sends nothing for a run that measured nothing', async () => {
    mocks.verifyCronRequest.mockReturnValue(false);
    expect((await GET(req())).status).toBe(401);

    mocks.verifyCronRequest.mockReturnValue(true);
    vi.stubEnv('AGI_DB_LOW_POWER', '1');
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-04T10:30:00.000Z'));
      expect(await (await GET(req())).json()).toEqual({ skipped: 'db_low_power' });
    } finally {
      vi.useRealTimers();
    }

    expect(mocks.runHealthChecks).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('looks again ten minutes after a first miss in low power, and not after the page', async () => {
    const values = new Map<string, unknown>();
    mocks.getKeyValueStore.mockReturnValue({
      get: async (key: string) => values.get(key) ?? null,
      set: async (key: string, value: unknown) => Boolean(values.set(key, value)),
      delete: async (key: string) => (values.delete(key) ? 1 : 0),
      increment: async (key: string) => {
        const next = Number(values.get(key) ?? 0) + 1;
        values.set(key, next);
        return next;
      },
      expire: async () => true,
    });
    mocks.runHealthChecks.mockResolvedValue(health('unhealthy'));
    vi.stubEnv('AGI_DB_LOW_POWER', '1');
    vi.useFakeTimers({ toFake: ['Date'] });
    const probeAt = async (minute: string) => {
      vi.setSystemTime(new Date(`2026-12-04T10:${minute}:00.000Z`));
      return (await GET(req())).json();
    };
    try {
      expect(await probeAt('00')).toMatchObject({ status: 'unhealthy', alerted: false });
      expect(await probeAt('10')).toMatchObject({ status: 'unhealthy', alerted: true });
      expect(await probeAt('20')).toEqual({ skipped: 'db_low_power' });
    } finally {
      vi.useRealTimers();
    }
    expect(mocks.runHealthChecks).toHaveBeenCalledTimes(2);
  });

  it('keeps the probe answer when the monitor is unreachable', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    const response = await GET(req());

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'healthy', alerted: false });
  });
});

type ImportedModule0 = typeof import('@/lib/server/health-check');
