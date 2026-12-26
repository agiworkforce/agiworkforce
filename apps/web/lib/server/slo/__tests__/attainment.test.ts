import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => ({ query: vi.fn() }) }));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  burnRateOf,
  evaluateBurnRates,
  measureSlo,
  measureSloBySegment,
  measureSloCatalogue,
  BURN_RATE_MIN_SAMPLES,
  BURN_RATE_THRESHOLDS,
} from '../attainment';
import { findSlo, measuredSlos } from '../catalogue';

const NOW = new Date('2026-09-17T00:00:00.000Z');

interface Captured {
  sql: string;
  params: unknown[];
}

function fakeDb(answer: (sql: string, params: unknown[]) => Record<string, unknown>): {
  db: DatabaseAdapter;
  calls: Captured[];
} {
  const calls: Captured[] = [];
  const db = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      return [answer(sql, params)];
    }),
  } as unknown as DatabaseAdapter;
  return { db, calls };
}

const CHAT = findSlo('chat')!;
const FIRST_TOKEN = findSlo('first-token')!;

beforeEach(() => {
  vi.clearAllMocks();
});

function fakeRows(rows: Record<string, unknown>[]): { db: DatabaseAdapter; calls: Captured[] } {
  const calls: Captured[] = [];
  const db = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      return rows;
    }),
  } as unknown as DatabaseAdapter;
  return { db, calls };
}

describe('SLO segmentation', () => {
  it('reads one attainment per region without losing the aggregate query shape', async () => {
    const { db, calls } = fakeRows([
      { segment_value: 'iad1', eligible: '100', good: '99', latency_p95_ms: '820' },
      { segment_value: 'sfo1', eligible: '100', good: '80', latency_p95_ms: '2100' },
    ]);

    const segments = await measureSloBySegment(
      CHAT,
      'region',
      new Date('2026-08-18T00:00:00.000Z'),
      NOW,
      db,
    );

    expect(calls[0]?.sql).toContain('group by 1');
    expect(calls[0]?.sql).toContain('coalesce(region');
    expect(segments.map((entry) => entry.value)).toEqual(['iad1', 'sfo1']);
    expect(segments[0]?.attainment).toBeCloseTo(0.99, 6);
    expect(segments[1]?.attainment).toBeCloseTo(0.8, 6);
  });

  it('splits by the model column, not by a column name it invented', async () => {
    const { db, calls } = fakeRows([
      { segment_value: 'a/b', eligible: '10', good: '10', latency_p95_ms: null },
    ]);

    await measureSloBySegment(CHAT, 'model', new Date('2026-08-18T00:00:00.000Z'), NOW, db);

    expect(calls[0]?.sql).toContain('coalesce(model_key');
  });

  it('passes the latency threshold through for a latency indicator', async () => {
    const { db, calls } = fakeRows([
      { segment_value: 'openai', eligible: '10', good: '9', latency_p95_ms: '900' },
    ]);

    const segments = await measureSloBySegment(
      FIRST_TOKEN,
      'provider',
      new Date('2026-08-18T00:00:00.000Z'),
      NOW,
      db,
    );

    expect(calls[0]?.params).toHaveLength(3);
    expect(segments[0]?.latencyP95Ms).toBe(900);
  });

  it('returns nothing, and runs no query, for a segment the indicator does not carry', async () => {
    const { db, calls } = fakeRows([]);

    const segments = await measureSloBySegment(
      findSlo('work')!,
      'model',
      new Date('2026-08-18T00:00:00.000Z'),
      NOW,
      db,
    );

    expect(segments).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it('drops a bucket with no sample instead of reporting it as a zero-percent outage', async () => {
    const { db } = fakeRows([
      { segment_value: 'iad1', eligible: '0', good: '0', latency_p95_ms: null },
      { segment_value: 'sfo1', eligible: '5', good: '5', latency_p95_ms: null },
    ]);

    const segments = await measureSloBySegment(
      CHAT,
      'region',
      new Date('2026-08-18T00:00:00.000Z'),
      NOW,
      db,
    );

    expect(segments.map((entry) => entry.value)).toEqual(['sfo1']);
  });
});

describe('SLO attainment', () => {
  it('computes attainment and the remaining error budget from the counted rows', async () => {
    const { db } = fakeDb(() => ({ eligible: '1000', good: '995', latency_p95_ms: null }));

    const measured = await measureSlo(CHAT, new Date('2026-08-18T00:00:00.000Z'), NOW, db);

    expect(measured.samples).toBe(1_000);
    expect(measured.good).toBe(995);
    expect(measured.attainment).toBeCloseTo(0.995, 6);
    expect(measured.errorBudgetRemaining).toBeCloseTo(0.5, 6);
  });

  it('reports no attainment rather than zero when the window holds no sample', async () => {
    const { db } = fakeDb(() => ({ eligible: '0', good: '0', latency_p95_ms: null }));

    const measured = await measureSlo(CHAT, new Date('2026-08-18T00:00:00.000Z'), NOW, db);

    expect(measured.samples).toBe(0);
    expect(measured.attainment).toBeNull();
    expect(measured.errorBudgetRemaining).toBeNull();
  });

  it('bounds the reported error budget at zero once the objective is blown through', async () => {
    const { db } = fakeDb(() => ({ eligible: '100', good: '50', latency_p95_ms: null }));

    const measured = await measureSlo(CHAT, new Date('2026-08-18T00:00:00.000Z'), NOW, db);

    expect(measured.errorBudgetRemaining).toBe(0);
  });

  it('passes the latency deadline as a bound parameter, never as inlined text', async () => {
    const { db, calls } = fakeDb(() => ({ eligible: '10', good: '9', latency_p95_ms: '2500.4' }));

    const measured = await measureSlo(FIRST_TOKEN, new Date('2026-09-16T00:00:00.000Z'), NOW, db);

    expect(calls[0]?.params).toEqual([
      '2026-09-16T00:00:00.000Z',
      '2026-09-17T00:00:00.000Z',
      FIRST_TOKEN.thresholdMs,
    ]);
    expect(calls[0]?.sql).toContain('ttft_ms <= $3');
    expect(measured.latencyP95Ms).toBe(2_500);
  });

  it('reads each indicator from the table its definition names', async () => {
    const { db, calls } = fakeDb(() => ({ eligible: '0', good: '0', latency_p95_ms: null }));

    await measureSloCatalogue(NOW, db);

    expect(calls).toHaveLength(measuredSlos().length);
    for (const [index, slo] of measuredSlos().entries()) {
      expect(calls[index]?.sql).toContain(`from public.${slo.source?.table}`);
    }
  });

  it('turns a failure ratio into multiples of the error budget', () => {
    const attainment = {
      id: 'chat',
      domain: 'Chat',
      kind: 'availability' as const,
      objective: 0.99,
      windowDays: 30,
      windowStart: NOW.toISOString(),
      windowEnd: NOW.toISOString(),
      samples: 100,
      good: 90,
      attainment: 0.9,
      errorBudgetRemaining: 0,
      latencyP95Ms: null,
      latestFailureAtMs: null,
    };

    expect(burnRateOf(attainment, 0.99)).toBeCloseTo(10, 6);
    expect(burnRateOf({ ...attainment, attainment: null }, 0.99)).toBeNull();
  });

  it('alerts once per objective and says which windows fired', async () => {
    const { db } = fakeDb(() => ({ eligible: '500', good: '400', latency_p95_ms: null }));

    const { alerts } = await evaluateBurnRates(NOW, db);

    const chat = alerts.filter((alert) => alert.id === 'chat');
    expect(chat).toHaveLength(1);
    expect(chat[0]?.window).toBe('fast');
    expect(chat[0]?.windows).toEqual(['fast', 'slow']);
    expect(chat[0]?.severity).toBe('critical');
    expect(chat[0]?.burnRate).toBeCloseTo(20, 6);
  });

  it('gives one page per objective rather than one per window', async () => {
    const { db } = fakeDb(() => ({ eligible: '500', good: '400', latency_p95_ms: null }));

    const { alerts } = await evaluateBurnRates(NOW, db);

    expect(new Set(alerts.map((alert) => alert.id)).size).toBe(alerts.length);
    expect(new Set(alerts.map((alert) => alert.dedupeKey)).size).toBe(alerts.length);
  });

  it('names the runbook, the dashboard and the switch for every objective it alerts on', async () => {
    const { db } = fakeDb(() => ({ eligible: '500', good: '400', latency_p95_ms: null }));

    const { alerts } = await evaluateBurnRates(NOW, db);

    expect(alerts.length).toBeGreaterThan(0);
    for (const alert of alerts) {
      expect(alert.owner, `${alert.id} has no operational owner`).not.toBeNull();
      expect(alert.owner?.runbook).toMatch(/^docs\/runbooks\/.+\.md$/);
      expect(alert.owner?.dashboardId.length).toBeGreaterThan(0);
    }
  });

  describe('with too few samples for a burn rate', () => {
    const only = (table: string, eligible: number, good: number) =>
      fakeDb((sql) => {
        const [samples, successes] = sql.includes(`public.${table}`) ? [eligible, good] : [0, 0];
        return { eligible: String(samples), good: String(successes), latency_p95_ms: null };
      }).db;

    it('warns when every one of a few chat turns failed', async () => {
      const { alerts } = await evaluateBurnRates(NOW, only('routing_decision_traces', 5, 0));

      expect(alerts).toMatchObject([
        { id: 'chat', severity: 'warning', window: 'slow', samples: 5, fewSamples: true },
      ]);
    });

    it('warns just below the floor, where a burn rate stays silent', async () => {
      const { alerts } = await evaluateBurnRates(
        NOW,
        only('routing_decision_traces', BURN_RATE_MIN_SAMPLES - 1, 0),
      );

      expect(alerts.map((alert) => alert.id)).toEqual(['chat']);
    });

    it.each([
      ['one of them worked', 5, 1],
      ['there were only two', 2, 0],
      ['nobody used it', 0, 0],
    ])('stays silent about chat when %s', async (_label, eligible, good) => {
      await expect(
        evaluateBurnRates(NOW, only('routing_decision_traces', eligible, good)),
      ).resolves.toEqual({ alerts: [], failed: [] });
    });

    it.each([
      ['billing-events', 'processed_stripe_events'],
      ['billing-usage', 'managed_usage_requests'],
      ['entitlement-activation', 'credit_settlement_jobs'],
    ])("warns about a single failure of %s, which is somebody's money", async (id, table) => {
      const { alerts } = await evaluateBurnRates(NOW, only(table, 4, 3));

      expect(alerts).toMatchObject([{ id, severity: 'warning', samples: 4, fewSamples: true }]);
    });
  });

  it('counts no billing work that is still in progress as a failure', () => {
    const eligible = (id: string) => findSlo(id)?.source?.eligible;

    expect(eligible('billing-usage')).not.toContain('is not null');
    expect(eligible('billing-usage')).not.toContain('pending');
    expect(eligible('billing-events')).toContain(
      `status = 'processing' and locked_at < now() - interval '10 minutes'`,
    );
  });

  it('stays silent while every measured domain is inside its budget', async () => {
    const { db } = fakeDb(() => ({ eligible: '1000', good: '1000', latency_p95_ms: null }));

    await expect(evaluateBurnRates(NOW, db)).resolves.toEqual({ alerts: [], failed: [] });
  });

  it('still reports a burning objective when another one cannot be read', async () => {
    const { db } = fakeDb((sql) => {
      if (sql.includes('public.background_jobs')) throw new Error('permission denied');
      return { eligible: '500', good: '400', latency_p95_ms: null };
    });

    const { alerts, failed } = await evaluateBurnRates(NOW, db);

    expect(alerts.map((alert) => alert.id)).toContain('chat');
    expect(alerts.map((alert) => alert.id)).not.toContain('work');
    expect(failed).toEqual([{ id: 'work', error: 'permission denied' }]);
  });

  it('evaluates a short and a long window so a sharp outage and a slow bleed both surface', () => {
    expect(BURN_RATE_THRESHOLDS.map((threshold) => threshold.hours)).toEqual([1, 6]);
    expect(BURN_RATE_THRESHOLDS.every((threshold) => threshold.burnRate > 1)).toBe(true);
  });
});
